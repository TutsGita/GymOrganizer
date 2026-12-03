// Aba Saúde: Hoje (doses do dia, água e adesão), Nutrição (diário de alimentos), Lembretes e Sono.
// Cor da aba: verde-água (--health). Lima continua sendo só de treino.
import { signal } from "@preact/signals";
import { myReminderLog, myReminders } from "../../data/store.js";
import { open, toast } from "../../app/router.js";
import { adherence, dueToday, nextOccurrence, summarizeSchedule } from "../../domain/reminders.js";
import { formatDateBR, localTimeOf } from "../../domain/calendar.js";
import { plural } from "../../core/numbers.js";
import { Icon } from "../../ui/icons.jsx";
import { Empty, Section, Seg, Switch, Tile, TopBar } from "../../ui/kit.jsx";
import { markDose, setReminderActive, undoDose } from "./actions.js";
import { MedicalNote, NotifyNotice } from "./parts.jsx";
import { SleepView } from "./sleep.jsx";
import { RestockSection } from "./stock.jsx";
import { stockStatus, stockText } from "../../domain/stock.js";
import { isOpenDose, relativeMinutes, useNow } from "./util.js";
import { WaterSection } from "./water.jsx";
import { NutritionView, nutritionDay } from "../nutrition/screen.jsx";
import { useEffect, useState } from "preact/hooks";
import { reminderBridge } from "../../platform/bridge.js";
import { HealthConnectCard } from "../health-connect/HealthConnect.jsx"; // frente E

// Sub-vista escolhida; sobrevive à troca de aba.
export const healthView = signal("today");
const VIEWS = [["today", "Hoje"], ["nutrition", "Nutrição"], ["reminders", "Lembretes"], ["sleep", "Sono"]];

export function HealthScreen() {
  const now = useNow();
  const view = healthView.value;
  const add = view === "sleep"
    ? <button class="iconbtn" type="button" aria-label="Registrar sono" onClick={() => open("sleep-edit", {})}><Icon name="plus" /></button>
    : view === "nutrition"
    ? <button class="iconbtn" type="button" aria-label="Adicionar alimento" onClick={() => open("food", { day: nutritionDay.value || undefined })}><Icon name="plus" /></button>
    : <button class="iconbtn" type="button" aria-label="Novo lembrete" onClick={() => open("reminder-edit", {})}><Icon name="plus" /></button>;
  return (
    <div class="view health-view">
      <TopBar root title="Saúde" action={add} />
      <Seg label="Seção da Saúde" value={view} onChange={(v) => { healthView.value = v; window.scrollTo?.(0, 0); }} options={VIEWS} />
      {view === "today" && <TodayView now={now} />}
      {view === "nutrition" && <NutritionView now={now} />}
      {view === "reminders" && <RemindersView />}
      {view === "sleep" && <SleepView now={now} />}
      <MedicalNote />
    </div>
  );
}

const STATE_ICON = { tomado: "check", pulado: "minus", atrasado: "alert", pendente: "bell" };

function statusText(due) {
  if (due.status === "tomado") return due.log?.at ? `Tomado às ${localTimeOf(due.log.at)}` : "Tomado";
  if (due.status === "pulado") return "Pulado";
  if (due.snoozedUntil && due.status === "pendente") return `Adiado até ${localTimeOf(due.snoozedUntil)}`;
  if (due.status === "atrasado") return "Atrasado";
  return "Pendente";
}

function DoseRow({ due }) {
  const openDose = isOpenDose(due);
  const label = `${due.name}, ${due.time}`;
  const take = async () => { await markDose(due, "taken"); toast(`${due.name}: tomado`, () => undoDose(due)); };
  const skip = async () => { await markDose(due, "skipped"); toast(`${due.name}: pulado`, () => undoDose(due)); };
  return (
    <li class={`dose ${due.status}`}>
      <div class="dose-main">
        <span class={`dose-state ${due.status}`} aria-hidden="true"><Icon name={STATE_ICON[due.status]} size={18} /></span>
        <div class="body">
          <h3>{due.name}</h3>
          <div class="small"><span class="dose-status">{statusText(due)}</span>{due.dose && <span class="muted"> · {due.dose}</span>}</div>
        </div>
        {!openDose && <button type="button" class="ghost quiet" onClick={() => undoDose(due)} aria-label={`Desfazer: ${label}`}>Desfazer</button>}
      </div>
      {openDose && (
        <div class="dose-actions">
          <button type="button" class="btn sm health" onClick={take} aria-label={`Tomei: ${label}`}><Icon name="check" /> Tomei</button>
          <button type="button" class="btn sm" onClick={skip} aria-label={`Pular: ${label}`}>Pular</button>
        </div>
      )}
    </li>
  );
}

// Próxima dose entre todos os lembretes ativos (para o dia sem doses).
function upcoming(reminders, now) {
  return reminders.map((r) => ({ r, next: nextOccurrence(r, now) })).filter((x) => x.next).sort((a, b) => a.next.at - b.next.at)[0] || null;
}

function TodayView({ now }) {
  const reminders = myReminders.value;
  const logs = myReminderLog.value;
  const active = reminders.filter((r) => r.active !== false);
  if (!reminders.length) {
    return (
      <>
        <WaterSection now={now} />
        <HealthConnectCard now={now} onOpen={() => open("health-connect")} />
        <Empty tone="health" title="Nenhum lembrete ainda"
          text="Cadastre remédios e suplementos para receber o aviso na hora e saber o que já tomou."
          action={<button class="btn health" type="button" onClick={() => open("reminder-edit", {})}><Icon name="plus" /> Criar lembrete</button>} />
      </>
    );
  }
  const dues = dueToday(reminders, logs, now);
  const groups = [];
  for (const due of dues) {
    const last = groups.at(-1);
    if (last?.time === due.time) last.items.push(due); else groups.push({ time: due.time, minutes: due.minutesUntil, items: [due] });
  }
  const left = dues.filter(isOpenDose).length;
  const next = !dues.length && upcoming(active, now);
  return (
    <>
      {active.length > 0 && <NotifyNotice />}
      {active.length > 0 && <ExactNotice />}
      {dues.length > 0 ? (
        <section class="section" aria-labelledby="doses-title">
          <div class="section-head">
            <h2 class="label" id="doses-title">Doses de hoje</h2>
            <span class="small muted num">{left ? `${plural(left, "pendente", "pendentes")}` : "Tudo resolvido"}</span>
          </div>
          {groups.map((g) => (
            <div class="dose-group" key={g.time}>
              <div class="dose-time"><strong class="num">{g.time}</strong><span class="small muted">{g.items.some(isOpenDose) ? relativeMinutes(g.minutes) : ""}</span></div>
              <ul class="group doses" role="list">{g.items.map((due) => <DoseRow key={due.reminderId + due.time} due={due} />)}</ul>
            </div>
          ))}
        </section>
      ) : (
        <div class="card quiet-card">
          <h2>Nenhuma dose hoje</h2>
          <p class="small muted">{next ? `Próxima: ${next.r.name}, ${formatDateBR(next.next.date)} às ${next.next.time}.` : active.length ? "Nenhuma dose futura nos lembretes ativos." : "Todos os lembretes estão pausados."}</p>
        </div>
      )}
      <WaterSection now={now} />
      <HealthConnectCard now={now} onOpen={() => open("health-connect")} />
      <RestockSection reminders={active} logs={logs} />
      <Adherence reminders={active} logs={logs} now={now} />
    </>
  );
}

// Aviso discreto: sem "avisos pontuais" (alarme exato) o Android pode atrasar os lembretes alguns minutos.
// canExact() é null no navegador e true antes do Android 12. Relido ao voltar para o app.
function ExactNotice() {
  const [exact, setExact] = useState(() => reminderBridge.canExact());
  useEffect(() => {
    const onVisible = () => { if (!document.hidden) setExact(reminderBridge.canExact()); };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, []);
  if (exact !== false) return null;
  return (
    <div class="notice" role="region" aria-labelledby="exact-title">
      <span class="tile health"><Icon name="timer" /></span>
      <div class="grow">
        <h3 id="exact-title">Lembretes podem atrasar alguns minutos</h3>
        <p class="small muted">Libere o horário exato para receber cada dose na hora marcada.</p>
        <button type="button" class="btn sm health-outline" onClick={() => reminderBridge.requestExact()}>Permitir horário exato</button>
      </div>
    </div>
  );
}

function Adherence({ reminders, logs, now }) {
  const items = reminders.map((r) => ({ r, a: adherence(r, logs, 30, now) })).filter((x) => x.a.expected > 0);
  if (!items.length) return null;
  const expected = items.reduce((s, x) => s + x.a.expected, 0);
  const taken = items.reduce((s, x) => s + x.a.taken, 0);
  const pct = Math.round((taken / expected) * 100);
  return (
    <Section id="adherence-title" label="Adesão em 30 dias" end={<span class="small muted num">{taken} de {expected} doses · {pct}%</span>}>
      <ul class="group" role="list">
        {items.map(({ r, a }) => (
          <li class="row adherence" key={r.id}>
            <div class="body">
              <div class="line"><h3>{r.name}</h3><span class="num">{a.percent}%</span></div>
              <div class="meter health" role="img" aria-label={`${a.percent}% das doses tomadas`}><i style={`width:${a.percent}%`} /></div>
              <div class="small muted num">{plural(a.taken, "tomada", "tomadas")}{a.skipped ? ` · ${plural(a.skipped, "pulada", "puladas")}` : ""}{a.missed ? ` · ${plural(a.missed, "esquecida", "esquecidas")}` : ""}</div>
            </div>
          </li>
        ))}
      </ul>
      <p class="small faint">Conta desde a criação de cada lembrete. As doses de hoje entram depois de marcadas ou atrasadas.</p>
    </Section>
  );
}

function ReminderRow({ reminder, logs }) {
  const paused = reminder.active === false;
  const stock = stockStatus(reminder, logs);
  return (
    <li class={`row reminder${paused ? " paused" : ""}`}>
      <button type="button" class="row-link" onClick={() => open("reminder-edit", { id: reminder.id })} aria-label={`Editar ${reminder.name}`}>
        <Tile icon="pill" tone={paused ? "" : "health"} />
        <span class="body">
          <h3>{reminder.name}</h3>
          <span class="small muted">{paused ? "Pausado · " : ""}{summarizeSchedule(reminder.schedule)}{reminder.dose ? ` · ${reminder.dose}` : ""}</span>
          {stock && <span class={`small${stock.low && !paused ? " stock-low" : " muted"}`}>{stockText(stock)}</span>}
        </span>
      </button>
      <Switch tone="health" label={`${reminder.name}: ${paused ? "pausado" : "ativo"}`} checked={!paused}
        onChange={async (on) => { await setReminderActive(reminder, on); toast(on ? `${reminder.name} reativado` : `${reminder.name} pausado`); }} />
    </li>
  );
}

function RemindersView() {
  const reminders = myReminders.value;
  const logs = myReminderLog.value;
  if (!reminders.length) {
    return <Empty tone="health" title="Nenhum lembrete ainda"
      text="Um lembrete por remédio ou suplemento: todo dia, em dias da semana, uma vez por mês ou a cada N dias."
      action={<button class="btn health" type="button" onClick={() => open("reminder-edit", {})}><Icon name="plus" /> Criar lembrete</button>} />;
  }
  const medicine = reminders.filter((r) => r.kind === "medicine");
  const supplement = reminders.filter((r) => r.kind !== "medicine");
  return (
    <>
      {[["Remédios", medicine, "medicine"], ["Suplementos", supplement, "supplement"]].map(([label, list, kind]) => (
        <Section key={kind} id={`list-${kind}`} label={label} end={<button type="button" class="ghost health" onClick={() => open("reminder-edit", { kind })}><Icon name="plus" /> Adicionar</button>}>
          {list.length
            ? <ul class="group" role="list">{list.map((r) => <ReminderRow key={r.id} reminder={r} logs={logs} />)}</ul>
            : <p class="small muted empty-line">{kind === "medicine" ? "Nenhum remédio cadastrado." : "Nenhum suplemento cadastrado."}</p>}
        </Section>
      ))}
      <NotifyNotice />
    </>
  );
}
