// Backup automático numa pasta do aparelho (frente D, 0.7). O Android guarda a pasta e a permissão
// (FilesBridge.java); aqui ficam a frequência e quantos manter em settings.autoBackup:
// { every: "workout" | "week" | "off", keep: 5, lastAt?, lastError?, folderName? }.
import { signal } from "@preact/signals";
import { backupJson, settings, setSetting } from "../../data/store.js";
import { fileBridge } from "../../platform/bridge.js";
import { APP_VERSION } from "../../app/version.js";

export const WEEK_MS = 7 * 24 * 60 * 60 * 1000;
export const KEEP_OPTIONS = [3, 5, 10, 20];
export const backupRunning = signal(false);
const RESULT_TIMEOUT = 90_000;
const RETRY_AFTER_ERROR = 6 * 60 * 60 * 1000;
let resultTimer = null;
let lastFailureAt = 0;

export function autoBackupSettings() {
  const raw = settings.value.autoBackup || {};
  const keep = Number(raw.keep);
  return { ...raw, every: ["workout", "week", "off"].includes(raw.every) ? raw.every : "off", keep: Number.isFinite(keep) && keep >= 1 ? Math.min(30, Math.round(keep)) : 5 };
}

export const saveAutoBackup = (patch) => setSetting("autoBackup", { ...autoBackupSettings(), ...patch });

// "hoje", "há 1 dia", "há N dias" ou null.
export function lastBackupLabel(lastAt, now = Date.now()) {
  if (!lastAt) return null;
  const days = Math.floor((now - lastAt) / (24 * 60 * 60 * 1000));
  if (days <= 0) return "hoje";
  return days === 1 ? "há 1 dia" : `há ${days} dias`;
}

// Semanal: vence quando o último backup tem 7 dias ou mais (ou nunca houve).
export const weeklyDue = (config, now = Date.now()) => config.every === "week" && (!config.lastAt || now - config.lastAt >= WEEK_MS);

// Gera o JSON (mesmo formato do backup manual) e manda o Android gravar. O resultado chega no evento
// "gymautobackup", tratado em startAutoBackup. Devolve false se não deu para começar.
export async function runAutoBackup() {
  if (backupRunning.value || !fileBridge.available || !fileBridge.backupFolder()) return false;
  backupRunning.value = true;
  try {
    const json = await backupJson(APP_VERSION);
    if (fileBridge.writeAutoBackup(json, autoBackupSettings().keep)) {
      // O resultado chega por evento; se ele se perder (WebView recriado), destrava depois de um tempo.
      clearTimeout(resultTimer);
      resultTimer = setTimeout(() => { if (backupRunning.value) { backupRunning.value = false; lastFailureAt = Date.now(); } }, RESULT_TIMEOUT);
      return true;
    }
    backupRunning.value = false;
    return false;
  } catch (error) {
    backupRunning.value = false;
    await saveAutoBackup({ lastError: "Não foi possível gerar o backup." }).catch(() => {});
    console.warn("backup automático", error);
    return false;
  }
}

async function onResult(event) {
  backupRunning.value = false;
  clearTimeout(resultTimer);
  if (!event?.detail?.ok) lastFailureAt = Date.now();
  const detail = event?.detail || {};
  if (detail.ok) await saveAutoBackup({ lastAt: Date.now(), lastError: undefined });
  else await saveAutoBackup({ lastError: typeof detail.error === "string" ? detail.error.slice(0, 140) : "O backup automático falhou." });
}

// Liga os gatilhos: ao terminar um treino (sessão nova com `ended` recente) e na abertura/volta ao app
// quando o semanal venceu. Chamado uma vez por startNative (app/native.js).
export function startAutoBackup({ data, effect }) {
  if (typeof window === "undefined" || !fileBridge.available) return () => {};
  const onEvent = (event) => { onResult(event).catch((error) => console.warn("backup automático", error)); };
  window.addEventListener("gymautobackup", onEvent);

  let known = null;
  const dispose = effect(() => {
    const sessions = data.value?.sessions || [];
    const ids = new Set(sessions.map((s) => s.id));
    if (known === null) { known = ids; return; }
    const now = Date.now();
    const finished = sessions.some((s) => !known.has(s.id) && !s.importedFrom && (s.ended ?? 0) >= now - 5 * 60 * 1000);
    known = ids;
    if (finished && autoBackupSettings().every === "workout") setTimeout(() => runAutoBackup(), 1500);
  });

  // Depois de uma falha (pasta perdida), o semanal espera algumas horas antes de tentar de novo.
  const checkWeekly = () => {
    if (!document.hidden && weeklyDue(autoBackupSettings()) && Date.now() - lastFailureAt > RETRY_AFTER_ERROR) runAutoBackup();
  };
  document.addEventListener("visibilitychange", checkWeekly);
  setTimeout(checkWeekly, 3000);

  return () => {
    dispose();
    window.removeEventListener("gymautobackup", onEvent);
    document.removeEventListener("visibilitychange", checkWeekly);
  };
}
