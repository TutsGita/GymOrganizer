// Única porta para as interfaces Java (window.GymBackup, GymWellness, GymPlan, GymScreen, GymReminders, GymWidgets).
// No navegador e nos testes, as funções caem num fake que não faz nada.
import { formatKg } from "../core/numbers.js";

const native = (name) => (typeof window !== "undefined" ? window[name] : undefined);

// Chama um método nativo sem deixar exceção da ponte derrubar a interface.
function call(name, method, ...args) {
  const target = native(name);
  if (!target || typeof target[method] !== "function") return undefined;
  try { return target[method](...args); } catch (error) { console.warn(`${name}.${method}`, error); return undefined; }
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
  // Abre o seletor de arquivos. O Android responde em window.gymBackupLoaded(texto, erro).
  pickJson(onText) {
    window.gymBackupLoaded = (text, error) => onText(text, error);
    const backup = native("GymBackup");
    if (backup) { backup.pickJson(); return; }
    const input = document.createElement("input");
    input.type = "file";
    input.accept = "application/json,.json";
    input.onchange = async () => {
      const file = input.files?.[0];
      if (!file) return;
      if (file.size > 20_000_000) { onText(null, "O arquivo é grande demais para ser um backup."); return; }
      onText(await file.text(), null);
    };
    input.click();
  },
  // Cor da barra de status e de navegação do Android.
  screenColors(top, bottom) { native("GymScreen")?.apply(top, bottom); }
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
  unmarkTaken(id, date, time) { return Boolean(call("GymReminders", "unmarkTaken", id, date, time)); }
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
  clear() { call("GymWorkout", "clear"); }
};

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
      name: nameOf(row.id), sets: Number(row.sets) || 1, reps: Number(row.reps) || 1, load: formatKg(Number(row.weight) || 0), note: row.note || ""
    })) }]
  };
  if (pdf) { pdf.exportPdf(JSON.stringify(payload)); return true; }
  return false;
}
