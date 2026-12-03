// Ligação com o Android depois do boot: lembretes agendados, eventos das notificações, widgets,
// rota pedida por widget/notificação e permissão de notificação. Sem window.GymReminders/GymWidgets
// (navegador, testes), as chamadas da ponte não fazem nada e nada aqui quebra.
import { effect } from "@preact/signals";
import { activeWorkout, data, myWellness, put, settings } from "../data/store.js";
import { logsFromNativeEvents, toNativeRules } from "../domain/reminders.js";
import { localDateOf } from "../domain/calendar.js";
import { reminderBridge, widgetBridge, workoutBridge } from "../platform/bridge.js";
import { exerciseName } from "../catalog/catalog.js";
import { blockOf, nextPending } from "../domain/workout.js"; // A1: ordem dos bi-sets na notificação
import { widgetPayload } from "../platform/widget-payload.js";
import { startAutoBackup } from "../features/import/auto-backup.js"; // frente D
import { startPlanFiles } from "../features/import/plan-files.js"; // frente D
import { nextWorkout } from "../features/home/next.js";
import { onNotificationsResult, refreshNotifyState } from "../features/health/actions.js";
import { healthView } from "../features/health/screen.jsx";
import { openIn, paletteOpen, sheet, confirmState, workoutOpen } from "./router.js";

const SYNC_DELAY = 500;
const WIDGET_DELAY = 800;

// Regras para GymReminders.sync: lembretes ativos de todos os perfis. Com mais de um perfil, a
// notificação leva o nome do perfil.
export function nativeRules(stores) {
  const profiles = stores?.profiles || [];
  const names = new Map(profiles.map((p) => [p.id, p.name]));
  return toNativeRules(stores?.reminders || [], { profileNameOf: profiles.length > 1 ? (id) => names.get(id) : undefined });
}

// Grava os toques em "Tomei"/"Adiar" feitos na notificação. Um registro mais novo do app não é sobrescrito.
export async function pullNativeEvents() {
  const events = reminderBridge.pullEvents();
  if (!events.length || !data.value) return 0;
  const logs = logsFromNativeEvents(events, data.value.reminders || []);
  const current = new Map((data.value.reminderLog || []).map((l) => [l.id, l]));
  let saved = 0;
  for (const log of logs) {
    const previous = current.get(log.id);
    if (previous && (previous.at ?? 0) > (log.at ?? 0)) continue;
    await put("reminderLog", log);
    saved++;
  }
  return saved;
}

// "health" abre a aba Saúde em Hoje; "workout" abre o treino ativo, ou a Início se não houver.
export function applyRoute(route) {
  if (route === "health") {
    confirmState.value = null;
    healthView.value = "today";
    openIn("health", "health");
  } else if (route === "workout") {
    confirmState.value = null;
    if (activeWorkout.value) { sheet.value = null; paletteOpen.value = false; workoutOpen.value = true; }
    else openIn("home", "home");
  } else if (route === "health-connect") {
    // Frente E: justificativa de privacidade aberta pelo Health Connect.
    confirmState.value = null;
    openIn("profile", "health-connect");
  }
}

// Texto da notificação do treino: a próxima série a fazer. null sem treino em andamento.
export function workoutNoticePayload(active) {
  if (!active?.plan) return null;
  const exercises = active.plan.exercises || [];
  let text = exercises.length ? "Todas as séries feitas · toque para finalizar" : "Treino livre";
  // A1: a próxima série segue a ordem do treino, alternando dentro de bi-set/tri-set/circuito.
  const pos = nextPending(active);
  if (pos) {
    let name = exercises[pos.index].id;
    try { name = exerciseName(exercises[pos.index].id); } catch { /* catálogo indisponível */ }
    const block = blockOf(exercises, pos.index);
    text = `Próximo: ${name} · série ${pos.set + 1} de ${active.checked?.[pos.index]?.length || 0}${block ? ` · ${block.name}` : ""}`;
  }
  return { title: active.plan.name || "Treino", text, started: active.started || Date.now(), restUntil: active.restUntil || 0 };
}

const safeNext = () => { try { return nextWorkout(); } catch { return null; } };

let stop = null;

export function startNative() {
  if (stop || typeof window === "undefined") return stop || (() => {});
  const disposers = [];
  const timers = {};
  let retryWorkout = () => {};

  // 1. Lembretes: no boot e a cada mudança em reminders ou profiles (com espera; só se mudou).
  let sentRules = null;
  if (reminderBridge.available) {
    disposers.push(effect(() => {
      const json = JSON.stringify(nativeRules({ reminders: data.value?.reminders, profiles: data.value?.profiles }));
      clearTimeout(timers.sync);
      timers.sync = setTimeout(() => {
        if (json === sentRules) return;
        sentRules = json;
        reminderBridge.sync(JSON.parse(json));
      }, sentRules === null ? 0 : SYNC_DELAY);
    }));
  }

  // 2. Widgets: quando treino, doses, água ou ajustes mudam, e na virada do dia.
  let sentWidget = null;
  const pushWidgets = () => {
    if (!data.value) return;
    const now = Date.now();
    const payload = widgetPayload({
      reminders: data.value.reminders, logs: data.value.reminderLog, next: safeNext(), active: activeWorkout.value,
      wellness: myWellness.value, showWater: settings.value.modules?.water !== false, now
    });
    const key = `${localDateOf(now)}|${JSON.stringify({ ...payload, updatedAt: 0 })}`;
    if (key === sentWidget) return;
    sentWidget = key;
    widgetBridge.update(payload);
  };
  if (widgetBridge.available) {
    disposers.push(effect(() => {
      data.value; activeWorkout.value; myWellness.value; settings.value; // dependências
      clearTimeout(timers.widget);
      timers.widget = setTimeout(pushWidgets, sentWidget === null ? 0 : WIDGET_DELAY);
    }));
    const atMidnight = () => {
      const next = new Date(); next.setHours(24, 0, 5, 0);
      timers.midnight = setTimeout(() => { pushWidgets(); atMidnight(); }, next.getTime() - Date.now());
    };
    atMidnight();
  }

  // 3. Notificação fixa do treino: a cada mudança do treino em andamento; some quando ele acaba.
  if (workoutBridge.available) {
    let sentWorkout = ""; // "" força um clear no boot: apaga notificação que sobrou de um processo anterior
    disposers.push(effect(() => {
      const payload = workoutNoticePayload(activeWorkout.value);
      const key = payload ? JSON.stringify(payload) : null;
      if (key === sentWorkout) return;
      if (payload) {
        // Sem permissão de notificação o Android recusa; fica sem marca para tentar de novo depois.
        sentWorkout = workoutBridge.update(payload) ? key : undefined;
      } else {
        if (sentWorkout !== null) workoutBridge.clear();
        sentWorkout = null;
      }
    }));
    // Ao voltar para o app (a permissão pode ter sido liberada), reenvia a notificação do treino.
    retryWorkout = () => {
      // Frente D: a pessoa dispensou a notificação (Android 14+ deixa arrastar); com treino em andamento, recria.
      if (workoutBridge.consumeDismissed()) sentWorkout = undefined;
      if (sentWorkout === undefined) {
        const payload = workoutNoticePayload(activeWorkout.value);
        if (payload && workoutBridge.update(payload)) sentWorkout = JSON.stringify(payload);
      }
    };
  }

  // 4. Permissão de notificação: o Android responde nas duas formas; tratar as duas é inofensivo.
  window.gymNotificationsResult = (granted) => onNotificationsResult(granted);
  const onPermission = (event) => onNotificationsResult(Boolean(event?.detail?.granted));
  window.addEventListener("gymnotifications", onPermission);
  window.addEventListener("gymnotifications", () => retryWorkout());

  // 5. Eventos das notificações, rota pendente e permissão: no boot e sempre que o app volta à frente.
  const route = () => applyRoute(widgetBridge.consumeRoute());
  const resume = () => {
    pullNativeEvents().catch((error) => console.warn("pullEvents", error));
    route();
    refreshNotifyState();
    retryWorkout();
    if (widgetBridge.available) pushWidgets();
  };
  const onVisible = () => { if (!document.hidden) resume(); };
  document.addEventListener("visibilitychange", onVisible);
  window.addEventListener("gymroute", route);
  resume();

  // 6. Frente D: backup automático em pasta (fim de treino / semanal) e ficha recebida de outro app.
  disposers.push(startAutoBackup({ data, effect }));
  disposers.push(startPlanFiles());

  stop = () => {
    disposers.forEach((dispose) => dispose());
    Object.values(timers).forEach(clearTimeout);
    document.removeEventListener("visibilitychange", onVisible);
    window.removeEventListener("gymroute", route);
    window.removeEventListener("gymnotifications", onPermission);
    stop = null;
  };
  return stop;
}
