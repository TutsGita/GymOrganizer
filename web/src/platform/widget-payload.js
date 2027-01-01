// Dados dos widgets "Próximo treino" e "Hoje" (formato de WidgetData.sanitize no Android). Função pura.
import { dueToday } from "../domain/reminders.js";
import { localDateOf } from "../domain/calendar.js";

const clip = (text, max) => String(text ?? "").replace(/\s+/g, " ").trim().slice(0, max);
const waterSum = (entries) => (Array.isArray(entries) ? entries.reduce((s, e) => s + (Number(e?.ml) || 0), 0) : Number(entries) || 0);

// { workout: { title, detail } | null, reminders: { pending, next: { name, time } | null } | null,
//   water: { ml, goal } | null, updatedAt }
// - workout: treino em andamento, senão a próxima ficha da rotina (`next` = nextWorkout() da Início).
// - reminders: doses de hoje de todos os perfis (as notificações também são de todos), null sem doses hoje.
//   pending conta pendentes e atrasadas; next é a primeira delas.
// - water: do perfil ativo; null se o módulo de água estiver desligado.
export function widgetPayload({ reminders = [], logs = [], next = null, active = null, wellness = {}, showWater = true, now = Date.now() } = {}) {
  let workout = null;
  if (active) {
    workout = { title: clip(active.plan?.name || "Treino livre", 80), detail: "Treino em andamento · toque para voltar" };
  } else if (next?.plan) {
    const count = next.plan.exercises?.length || 0;
    const parts = [next.program?.name, count ? `${count} ${count === 1 ? "exercício" : "exercícios"}` : ""].filter(Boolean);
    workout = { title: clip(next.plan.name, 80), detail: clip(parts.join(" · "), 140) };
  }

  const dues = dueToday(reminders, logs, now);
  const open = dues.filter((d) => d.status === "pendente" || d.status === "atrasado");
  const reminderInfo = dues.length
    ? { pending: open.length, next: open[0] ? { name: clip(open[0].name, 60), time: open[0].time } : null }
    : null;

  let water = null;
  if (showWater) {
    const today = localDateOf(now);
    const goal = Number(wellness?.waterTargets?.[today] || wellness?.waterGoal || 2000);
    water = { ml: Math.round(waterSum(wellness?.water?.[today])), goal: Math.round(goal) };
  }

  return { workout, reminders: reminderInfo, water, updatedAt: now };
}
