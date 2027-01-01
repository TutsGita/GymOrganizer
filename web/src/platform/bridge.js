// Única porta para as interfaces Java (window.GymBackup, GymWellness, GymPlan, GymScreen, GymReminders, GymWidgets).
// No navegador e nos testes, as funções caem num fake que não faz nada.
import { formatKg } from "../core/numbers.js";
import { buildPlanFile, planFilename } from "./plan-file.js";

const native = (name) => (typeof window !== "undefined" ? window[name] : undefined);

// Chama um método nativo sem deixar exceção da ponte derrubar a interface.
function call(name, method, ...args) {
  const target = native(name);
  if (!target || typeof target[method] !== "function") return undefined;
  try { return target[method](...args); } catch (error) { console.warn(`${name}.${method}`, error); return undefined; }
}

// Abre um endereço fora do app. No Android, quem decide é a lista de endereços aceitos da MainActivity.
export function openExternal(url) {
  if (native("GymBackup")) window.location.href = url;
  else window.open?.(url, "_blank", "noopener");
}

export const bridge = {
  get available() { return Boolean(native("GymBackup")); },
  exportJson(json, filename) {
    const backup = native("GymBackup");
    if (backup) { backup.exportJson(json, filename); return true; }
    if (typeof document === "undefined") return false;
    const link = document.createElement("a");
    link.href = URL.createObjectURL(new Blob([json], { type: "application/json" }));
    link.download = filename;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
    return true;
  },
  // Abre o seletor de arquivos e chama onText(texto, erro). No Android o texto (até 20 MB) não vem pela
  // evaluateJavascript: o Android avisa em window.gymBackupReady(erro) e o texto é buscado por
  // GymBackup.takeLoaded() (frente D, 0.7). A API para quem chama não mudou.
  pickJson(onText, accept = "application/json,.json") {
    const backup = native("GymBackup");
    if (backup) {
      window.gymBackupReady = (error) => {
        if (error) { onText(null, error); return; }
        const text = call("GymBackup", "takeLoaded");
        if (typeof text === "string" && text) onText(text, null);
        else onText(null, "Não foi possível ler o arquivo.");
      };
      backup.pickJson();
      return;
    }
    const input = document.createElement("input");
    input.type = "file";
    input.accept = accept;
    input.onchange = async () => {
      const file = input.files?.[0];
      if (!file) return;
      if (file.size > 20_000_000) { onText(null, "O arquivo é grande demais para ser um backup."); return; }
      onText(await file.text(), null);
    };
    input.click();
  },
  // Qualquer arquivo de texto (CSV): mesmo seletor e mesmo limite do backup.
  pickText(onText) { this.pickJson(onText, ".csv,text/csv,text/plain,text/comma-separated-values"); },
  // Cor da barra de status e de navegação do Android.
  screenColors(top, bottom) { native("GymScreen")?.apply(top, bottom); },
  // A interface pintou pela primeira vez: o Android marca o fim da abertura (reportFullyDrawn). Uma vez só.
  ready() { call("GymScreen", "ready"); }
};

// window.GymReminders: notificações de remédios e suplementos (Reminders.java).
export const reminderBridge = {
  get available() { return Boolean(native("GymReminders")); },
  // Substitui as regras agendadas no Android. Devolve quantas foram aceitas, ou null sem a ponte.
  sync(rules) {
    const accepted = call("GymReminders", "sync", JSON.stringify(rules));
    return accepted === undefined ? null : Number(accepted);
  },
  // true/false no Android; null no navegador (sem notificação nativa, não há o que pedir).
  canNotify() {
    const allowed = call("GymReminders", "canNotify");
    return allowed === undefined ? null : Boolean(allowed);
  },
  // A resposta chega em window.gymNotificationsResult(granted) e no evento "gymnotifications".
  requestNotifications() {
    if (!native("GymReminders")) return false;
    call("GymReminders", "requestNotifications");
    return true;
  },
  openAppNotificationSettings() { call("GymReminders", "openAppNotificationSettings"); },
  // Eventos dos botões da notificação ("Tomei", "Adiar 15 min"). O Android esvazia a fila a cada leitura.
  pullEvents() {
    const raw = call("GymReminders", "pullEvents");
    if (typeof raw !== "string" || !raw) return [];
    try { const list = JSON.parse(raw); return Array.isArray(list) ? list : []; } catch { return []; }
  },
  // Dose resolvida no app: o Android cancela a notificação e não avisa de novo.
  markTaken(id, date, time) { return Boolean(call("GymReminders", "markTaken", id, date, time)); },
  // "Desfazer" no app: a dose volta a pendente também no Android.
  unmarkTaken(id, date, time) { return Boolean(call("GymReminders", "unmarkTaken", id, date, time)); },
  // Avisos pontuais (alarme exato). true/false no Android (true antes do Android 12); null no navegador.
  canExact() {
    const allowed = call("GymReminders", "canExact");
    return allowed === undefined ? null : Boolean(allowed);
  },
  // Abre a tela "Alarmes e lembretes" do Android. Não há resposta direta: ao voltar para o app (visibilitychange),
  // consulte canExact() de novo; o Android já reagenda os lembretes sozinho.
  requestExact() {
    if (!native("GymReminders")) return false;
    call("GymReminders", "requestExact");
    return true;
  }
};

// Salva um PNG (data URL do canvas). No Android abre "salvar como" e depois o compartilhar; no navegador, baixa.
export function savePng(dataUrl, filename) {
  const base64 = String(dataUrl).replace(/^data:image\/png;base64,/, "");
  const share = native("GymShare");
  if (share) { call("GymShare", "savePng", base64, filename); return true; }
  if (typeof document === "undefined") return false;
  const link = document.createElement("a");
  link.href = dataUrl;
  link.download = filename;
  link.click();
  return true;
}

// window.GymWorkout: notificação fixa do treino em andamento (WorkoutNotice.java).
export const workoutBridge = {
  get available() { return Boolean(native("GymWorkout")); },
  update(payload) { return Boolean(call("GymWorkout", "update", JSON.stringify(payload))); },
  clear() { call("GymWorkout", "clear"); },
  // true uma vez se a pessoa dispensou a notificação do treino (o app a recria ao voltar à frente).
  consumeDismissed() { return Boolean(call("GymWorkout", "consumeDismissed")); }
};

// window.GymFiles (FilesBridge.java): backup automático em pasta, CSV e fichas como arquivo.
// Resultados assíncronos chegam como eventos na window: "gymbackupfolder" { ok, name?, error? },
// "gymautobackup" { ok, name?, error? } e "gymplanfile" (ficha recebida; leia com takeSharedPlan()).
export const fileBridge = {
  get available() { return Boolean(native("GymFiles")); },
  // Abre o seletor de pasta do Android; a escolha chega no evento "gymbackupfolder".
  pickBackupFolder() { if (!native("GymFiles")) return false; call("GymFiles", "pickBackupFolder"); return true; },
  // { name } da pasta com permissão válida, ou null.
  backupFolder() {
    const raw = call("GymFiles", "backupFolder");
    if (typeof raw !== "string" || !raw) return null;
    try { return JSON.parse(raw); } catch { return null; }
  },
  forgetBackupFolder() { call("GymFiles", "forgetBackupFolder"); },
  // Grava gym-organizer-AAAA-MM-DD.json na pasta e mantém os `keep` mais novos. false se nem começou.
  writeAutoBackup(json, keep) { return Boolean(call("GymFiles", "writeAutoBackup", json, Number(keep) || 5)); },
  // Ficha recebida de outro app: { plan } (já validada pelo Android), { error } ou null.
  takeSharedPlan() {
    const raw = call("GymFiles", "takeSharedPlan");
    if (typeof raw !== "string" || !raw) return null;
    try { return JSON.parse(raw); } catch { return null; }
  }
};

// Salva um CSV ("salvar como" no Android; download no navegador). O BOM faz o Excel ler acentos.
export function exportCsv(text, filename) {
  const content = text.startsWith("\uFEFF") ? text : "\uFEFF" + text;
  if (native("GymFiles")) return Boolean(call("GymFiles", "exportCsv", content, filename));
  return download(content, filename, "text/csv");
}

function download(content, filename, type) {
  if (typeof document === "undefined") return false;
  const link = document.createElement("a");
  link.href = URL.createObjectURL(new Blob([content], { type }));
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  return true;
}

// Compartilha uma ficha (ou as fichas de uma rotina) como arquivo .gymplan.json.
// plans: uma ficha ou uma lista; nameOf(id) dá o nome do exercício (vai junto para quem não tem o mesmo catálogo);
// program: { name, mode } opcional para recriar a rotina do outro lado.
export function sharePlan(plans, { nameOf, program } = {}) {
  const file = buildPlanFile(plans, { nameOf, program });
  const json = JSON.stringify(file);
  const filename = planFilename(program?.name || file.plans[0]?.name);
  if (native("GymFiles")) return Boolean(call("GymFiles", "sharePlan", json, program?.name || file.plans[0]?.name || ""));
  return download(json, filename, "application/json");
}

// window.GymWidgets: dados dos widgets "Próximo treino" e "Hoje" e a rota pedida por widget ou notificação.
export const widgetBridge = {
  get available() { return Boolean(native("GymWidgets")); },
  update(payload) { return Boolean(call("GymWidgets", "update", JSON.stringify(payload))); },
  // "health", "workout" ou "" (nada pendente). Ler consome a rota.
  consumeRoute() {
    const route = call("GymWidgets", "consumeRoute");
    return typeof route === "string" ? route : "";
  }
};

// window.GymHealth (HealthConnectBridge.java, frente E): LEITURA do Health Connect no Android 14+.
// Tipos: "steps", "sleep", "weight", "restingHr". Respostas assíncronas como eventos na window:
// "gymhealth" { granted } depois do pedido de permissão e "gymhealthdata" { ok, steps, sleep, weights, restingHr, errors? }.
export const healthBridge = {
  // "ok", "old" (Android antes do 14), "unavailable" (sem o serviço) ou null (navegador, sem ponte).
  status() {
    const s = call("GymHealth", "available");
    return typeof s === "string" ? s : null;
  },
  granted() {
    const raw = call("GymHealth", "granted");
    try { const list = JSON.parse(raw || "[]"); return Array.isArray(list) ? list : []; } catch { return []; }
  },
  request(types) { return Boolean(call("GymHealth", "request", JSON.stringify(types || []))); },
  // Até 30 dias por leitura (o Android corta o excesso). false se não começou (já há uma leitura em andamento).
  read(fromMs, toMs) { return Boolean(call("GymHealth", "read", Number(fromMs), Number(toMs))); },
  openSettings() { return Boolean(call("GymHealth", "openSettings")); }
};

export function backupFilename(now = new Date()) {
  const two = (v) => String(v).padStart(2, "0");
  return `gym-organizer-backup-${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}.json`;
}

// Mesmo formato que o app legado envia para PlanPdf.java (uma "etapa" com a ficha).
export function exportPlanPdf(plan, nameOf) {
  const pdf = native("GymPlan");
  const payload = {
    name: plan.name, mode: "Ficha de treino",
    slots: [{ label: "Ficha", name: plan.name, note: plan.note || "", exercises: plan.exercises.map((row) => ({
      name: nameOf(row.id), sets: Number(row.sets) || 1, reps: Number(row.reps) || 1, load: formatKg(Number(row.weight) || 0), note: row.note || "",
      // A1 (opcionais): faixa de reps, descanso e rótulo do bi-set ("Bi-set A"), montados pela página da ficha.
      repsText: row.repsText || "", rest: Number(row.rest) || 0, group: row.groupLabel || ""
    })) }]
  };
  if (pdf) { pdf.exportPdf(JSON.stringify(payload)); return true; }
  return false;
}
