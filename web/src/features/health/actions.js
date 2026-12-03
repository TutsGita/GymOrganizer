// Ações da aba Saúde: doses, lembretes e sono. As regras estão em domain/reminders.js e domain/sleep.js.
import { signal } from "@preact/signals";
import { activeProfileId, data, put, remove, removeReminder, setSetting, settings } from "../../data/store.js";
import { logId, makeLog } from "../../domain/reminders.js";
import { SLEEP_DEFAULTS, normalizeSleep } from "../../domain/sleep.js";
import { restock } from "../../domain/stock.js";
import { reminderBridge } from "../../platform/bridge.js";
import { dismissHc } from "../health-connect/sync.js";

// Situação das notificações no Android: null = sem ponte (navegador), true/false = permitido ou não.
// `denied` fica true depois que a pessoa recusou o pedido: aí só as configurações do sistema resolvem.
export const notifyState = signal({ allowed: null, denied: false });

export function refreshNotifyState() {
  const allowed = reminderBridge.canNotify();
  notifyState.value = { allowed, denied: allowed === false && notifyState.value.denied };
}

export const requestNotifications = () => reminderBridge.requestNotifications();

export function onNotificationsResult(granted) {
  notifyState.value = { allowed: Boolean(granted), denied: !granted };
}

// "Tomei" ou "Pular" numa dose de `dueToday`. O Android só precisa saber que a dose foi resolvida
// (cancela a notificação e não avisa de novo), então os dois casos chamam markTaken.
export async function markDose(due, status, now = Date.now()) {
  const reminder = due.reminder || data.value.reminders.find((r) => r.id === due.reminderId);
  if (!reminder) return;
  await put("reminderLog", makeLog(reminder, due.date, due.time, status, now));
  reminderBridge.markTaken(reminder.id, due.date, due.time);
}

// Desfaz o registro da dose (volta a pendente ou atrasada).
export async function undoDose(due) {
  await remove("reminderLog", logId(due.reminderId, due.date, due.time));
  reminderBridge.unmarkTaken(due.reminderId, due.date, due.time);
}

export async function saveReminder(record) {
  await put("reminders", record);
}

// Repor estoque: o que resta hoje + o que chegou, contando a partir de agora.
export async function restockReminder(reminder, added) {
  const stock = restock(reminder, data.value.reminderLog, added);
  if (!stock || !Number.isFinite(stock.amount)) return false;
  await put("reminders", { ...reminder, stock });
  return true;
}

export async function setReminderActive(reminder, active) {
  await put("reminders", { ...reminder, active });
}

export async function deleteReminder(id) {
  await removeReminder(id);
}

// Meta de sono em horas (ajuste do perfil ativo, chave "sleepGoalHours"; padrão 8 h).
export const SLEEP_GOAL_KEY = "sleepGoalHours";
export function sleepGoalHours() {
  const goals = settings.value[SLEEP_GOAL_KEY];
  const value = typeof goals === "object" && goals ? goals[activeProfileId.value] : goals;
  return Number(value) >= 4 && Number(value) <= 12 ? Number(value) : SLEEP_DEFAULTS.goalHours;
}
export async function setSleepGoalHours(hours) {
  const current = settings.value[SLEEP_GOAL_KEY];
  const map = typeof current === "object" && current ? { ...current } : {};
  map[activeProfileId.value] = hours;
  await setSetting(SLEEP_GOAL_KEY, map);
}

// Grava a noite. Se a data mudou durante a edição, o registro antigo sai (o id é "<perfil>:<data>").
export async function saveSleep(form, previousId) {
  const record = normalizeSleep(form);
  await put("sleep", record);
  if (previousId && previousId !== record.id) await remove("sleep", previousId);
  return record;
}

export async function deleteSleep(id) {
  const night = (data.value.sleep || []).find((e) => e.id === id);
  if (night?.source === "health-connect") await dismissHc("sleep", night.date).catch(() => {});
  await remove("sleep", id);
}
