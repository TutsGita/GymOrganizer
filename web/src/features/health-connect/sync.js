// Health Connect (frente E, 0.7): importação SÓ DE LEITURA de sono, peso, passos e FC de repouso.
//
// Ajustes: settings.healthConnect = { enabled, types: ["steps","sleep","weight","restingHr"], profileId, lastSync,
//   cache: { steps: { "AAAA-MM-DD": n }, restingHr: { "AAAA-MM-DD": bpm } } }
// - Sono vai para a store `sleep` (id "<perfil>:<data>", data = dia em que acordou) com `source: "health-connect"`.
//   Noite registrada à mão nunca é sobrescrita; noite importada antes é atualizada. Sem nota de qualidade.
// - Peso vai para `measurements` (id "<perfil>:<data>") com `source: "health-connect"`. Pesagem manual do dia não é
//   sobrescrita; mesmo peso não grava de novo. Vale a última pesagem do dia. `hcWeight` guarda o valor importado:
//   se a pessoa editar o peso depois (sem tirar `source`), a diferença marca o registro como manual.
// - Passos e FC de repouso ficam só no cache acima (últimos 60 dias), sem store nova.
// - Os dados vão para o perfil ativo no momento em que a pessoa ligou o recurso (`profileId`).
import { signal } from "@preact/signals";
import { activeProfileId, data, put, setSetting, settings } from "../../data/store.js";
import { healthBridge } from "../../platform/bridge.js";
import { addDays, isValidDate, isValidTime, localDateOf } from "../../domain/calendar.js";
import { SLEEP_LIMITS, sleepMinutes } from "../../domain/sleep.js";

export const HC_TYPES = [
  ["steps", "Passos"],
  ["sleep", "Sono"],
  ["weight", "Peso"],
  ["restingHr", "Frequência cardíaca em repouso"]
];
export const HC_SOURCE = "health-connect";
const DAY_MS = 86_400_000;
const FIRST_DAYS = 30;
const OVERLAP_MS = 2 * DAY_MS; // relê os 2 últimos dias: sono e passos chegam atrasados do relógio
const CACHE_DAYS = 60;
const READ_TIMEOUT_MS = 45_000;

// { busy, error, at, counts } da última sincronização desta sessão.
export const hcSync = signal({ busy: false, error: "", at: 0, counts: null });

export const hcSettings = () => settings.value.healthConnect || {};
export const hcActive = () => Boolean(hcSettings().enabled) && hcSettings().profileId === activeProfileId.value;

export async function saveHc(patch) {
  await setSetting("healthConnect", { ...hcSettings(), ...patch });
}

// Registro importado que a pessoa apagou: a data fica dispensada para a releitura não trazer de volta.
export async function dismissHc(kind, date) {
  const hc = hcSettings();
  const list = [...new Set([...(hc.dismissed?.[kind] || []), date])].sort().slice(-90);
  await saveHc({ dismissed: { ...hc.dismissed, [kind]: list } });
}

// Promessa do próximo evento da ponte, com prazo.
function nextEvent(name, ms) {
  return new Promise((resolve) => {
    const done = (detail) => { clearTimeout(timer); window.removeEventListener(name, on); resolve(detail); };
    const on = (event) => done(event?.detail || null);
    const timer = setTimeout(() => done(null), ms);
    window.addEventListener(name, on);
  });
}

// Pede as permissões e devolve a lista de tipos liberados.
export async function requestTypes(types) {
  const waiting = nextEvent("gymhealth", 5 * 60_000);
  if (!healthBridge.request(types)) return healthBridge.granted();
  const detail = await waiting;
  return Array.isArray(detail?.granted) ? detail.granted : healthBridge.granted();
}

const trimCache = (map, today) => {
  const from = addDays(today, -(CACHE_DAYS - 1));
  return Object.fromEntries(Object.entries(map || {}).filter(([date]) => date >= from && date <= today));
};

// Sessões de sono -> uma noite por dia de acordar (a mais longa; cochilos curtos ficam de fora).
export function sleepNights(sessions) {
  const best = new Map();
  for (const s of sessions || []) {
    if (!isValidDate(s?.date) || !isValidTime(s?.bedtime) || !isValidTime(s?.wake)) continue;
    const minutes = Number(s.minutes);
    if (!(minutes >= SLEEP_LIMITS.minMinutes && minutes <= SLEEP_LIMITS.maxMinutes)) continue;
    if (sleepMinutes(s) === null) continue;
    const prev = best.get(s.date);
    if (!prev || minutes > prev.minutes) best.set(s.date, { ...s, minutes });
  }
  return [...best.values()];
}

// Grava o resultado de uma leitura. Devolve quantos registros entraram de cada tipo.
export async function applyHealthData(detail, { profileId, now = Date.now() } = {}) {
  const counts = { sleep: 0, weight: 0, steps: 0, restingHr: 0 };
  const types = new Set(hcSettings().types || []);
  const dismissed = hcSettings().dismissed || {};
  const skip = (kind, date) => (dismissed[kind] || []).includes(date);
  const sleepById = new Map((data.value.sleep || []).map((e) => [e.id, e]));
  if (types.has("sleep")) {
    for (const night of sleepNights(detail.sleep)) {
      if (skip("sleep", night.date)) continue;
      const id = `${profileId}:${night.date}`;
      const existing = sleepById.get(id);
      if (existing && existing.source !== HC_SOURCE) continue; // registro manual manda
      if (existing && existing.bedtime === night.bedtime && existing.wake === night.wake) continue;
      await put("sleep", { id, profileId, date: night.date, bedtime: night.bedtime, wake: night.wake, source: HC_SOURCE });
      counts.sleep++;
    }
  }
  if (types.has("weight")) {
    const lastOfDay = new Map();
    for (const w of detail.weights || []) {
      const kg = Number(w?.kg);
      if (!isValidDate(w?.date) || !(kg > 0 && kg < 500)) continue;
      const prev = lastOfDay.get(w.date);
      if (!prev || (w.at ?? 0) >= (prev.at ?? 0)) lastOfDay.set(w.date, { ...w, kg: Math.round(kg * 10) / 10 });
    }
    const byId = new Map((data.value.measurements || []).map((m) => [m.id, m]));
    for (const w of lastOfDay.values()) {
      if (skip("weight", w.date)) continue;
      const id = `${profileId}:${w.date}`;
      const existing = byId.get(id);
      // Pesagem manual manda: registro de outra origem, ou importado e depois editado (peso ≠ hcWeight).
      const manual = existing && Number(existing.weight) > 0
        && (existing.source !== HC_SOURCE || Number(existing.weight) !== Number(existing.hcWeight));
      if (manual) continue;
      if (existing && Number(existing.weight) === w.kg) continue;
      await put("measurements", { ...existing, id, profileId, date: w.date, weight: w.kg, source: HC_SOURCE, hcWeight: w.kg });
      counts.weight++;
    }
  }
  const today = localDateOf(now);
  const cache = { ...(hcSettings().cache || {}) };
  if (types.has("steps") && Array.isArray(detail.steps)) {
    const steps = { ...cache.steps };
    for (const d of detail.steps) if (isValidDate(d?.date) && Number(d.count) >= 0) { steps[d.date] = Math.round(Number(d.count)); counts.steps++; }
    cache.steps = trimCache(steps, today);
  }
  if (types.has("restingHr") && Array.isArray(detail.restingHr)) {
    const hr = { ...cache.restingHr };
    for (const d of detail.restingHr) if (isValidDate(d?.date) && Number(d.bpm) > 0) { hr[d.date] = Math.round(Number(d.bpm)); counts.restingHr++; }
    cache.restingHr = trimCache(hr, today);
  }
  return { counts, cache };
}

// Lê desde a última sincronização (no máximo 30 dias) e grava. Sem efeito se desligado ou sem ponte.
export async function syncHealth({ now = Date.now() } = {}) {
  const hc = hcSettings();
  if (!hc.enabled || hcSync.value.busy || !data.value) return null;
  if (healthBridge.status() !== "ok") return null;
  const granted = healthBridge.granted();
  const types = (hc.types || []).filter((t) => granted.includes(t));
  if (!types.length) { hcSync.value = { ...hcSync.value, error: "Sem permissão de leitura. Toque em Permitir acesso." }; return null; }
  const from = hc.lastSync ? Math.max(hc.lastSync - OVERLAP_MS, now - FIRST_DAYS * DAY_MS) : now - FIRST_DAYS * DAY_MS;
  hcSync.value = { ...hcSync.value, busy: true, error: "" };
  try {
    const waiting = nextEvent("gymhealthdata", READ_TIMEOUT_MS);
    if (!healthBridge.read(from, now)) { hcSync.value = { ...hcSync.value, busy: false }; return null; }
    const detail = await waiting;
    if (!detail) throw new Error("O Health Connect não respondeu. Tente de novo.");
    if (!detail.ok) throw new Error(detail.error || "Não foi possível ler o Health Connect.");
    const { counts, cache } = await applyHealthData(detail, { profileId: hc.profileId || activeProfileId.value, now });
    const errors = detail.errors && typeof detail.errors === "object" ? Object.values(detail.errors) : [];
    // Leitura parcial (ex.: app foi para o fundo no meio): grava o que veio, mas não avança a data, para reler.
    await saveHc(errors.length ? { cache } : { lastSync: now, cache });
    hcSync.value = { busy: false, error: errors[0] || "", at: now, counts };
    return counts;
  } catch (error) {
    hcSync.value = { ...hcSync.value, busy: false, error: String(error?.message || error) };
    return null;
  }
}

// Ao abrir o app e ao voltar para ele (no máximo a cada 15 min).
export function startHealthSync() {
  if (typeof window === "undefined" || healthBridge.status() === null) return () => {};
  const tick = () => {
    const last = hcSettings().lastSync || 0;
    if (!document.hidden && Date.now() - last > 15 * 60_000) syncHealth().catch(() => {});
  };
  document.addEventListener("visibilitychange", tick);
  tick();
  return () => document.removeEventListener("visibilitychange", tick);
}
