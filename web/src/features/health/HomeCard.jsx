// Cartão "Saúde hoje" da Início: doses abertas com "Tomei" num toque e o sono da última noite.
// Sem props; lê os sinais do perfil ativo. Exportado para features/home (agente de UI 2).
import { myReminderLog, myReminders, mySleep } from "../../data/store.js";
import { openIn, toast } from "../../app/router.js";
import { dueToday } from "../../domain/reminders.js";
import { formatDuration, sleepMinutes } from "../../domain/sleep.js";
import { Icon } from "../../ui/icons.jsx";
import { markDose, undoDose } from "./actions.js";
import { QUALITY_WORDS, isOpenDose, lastNightOf, relativeMinutes, useNow } from "./util.js";

const SHOWN = 3;

export function HealthTodayCard() {
  const now = useNow();
  const reminders = myReminders.value;
  const dues = dueToday(reminders, myReminderLog.value, now);
  const open = dues.filter(isOpenDose);
  const night = lastNightOf(mySleep.value, now);
  const hasReminders = reminders.some((r) => r.active !== false);
  const take = async (due) => {
    await markDose(due, "taken");
    toast(`${due.name}: tomado`, () => undoDose(due));
  };

  return (
    <section class="card health-card" aria-labelledby="health-today-title">
      <div class="card-head">
        <h2 id="health-today-title">Saúde hoje</h2>
        <button type="button" class="ghost health" onClick={() => openIn("health", "health")}>Abrir</button>
      </div>

      {open.length > 0 && (
        <ul class="dose-mini" role="list">
          {open.slice(0, SHOWN).map((due) => (
            <li key={`${due.reminderId}-${due.time}`}>
              <div class="grow">
                <div class="dose-name">{due.name}</div>
                <div class={`small ${due.status === "atrasado" ? "late" : "muted"} num`}>
                  {due.time}{due.dose ? ` · ${due.dose}` : ""}{due.status === "atrasado" ? ` · atrasado ${relativeMinutes(due.minutesUntil)}` : ` · ${relativeMinutes(due.minutesUntil)}`}
                </div>
              </div>
              <button type="button" class="btn sm health" onClick={() => take(due)} aria-label={`Tomei ${due.name} das ${due.time}`}><Icon name="check" /> Tomei</button>
            </li>
          ))}
          {open.length > SHOWN && <li><button type="button" class="ghost health" onClick={() => openIn("health", "health")}>Mais {open.length - SHOWN} {open.length - SHOWN === 1 ? "dose" : "doses"} hoje</button></li>}
        </ul>
      )}
      {open.length === 0 && dues.length > 0 && <p class="small done-line"><Icon name="check" size={16} /> Tudo tomado ou resolvido hoje.</p>}
      {dues.length === 0 && (hasReminders
        ? <p class="small muted">Nenhuma dose marcada para hoje.</p>
        : <button type="button" class="ghost health" onClick={() => openIn("health", "reminder-edit", {})}><Icon name="plus" /> Criar lembrete de remédio ou suplemento</button>)}

      <button type="button" class="sleep-line" onClick={() => openIn("health", "sleep-edit", night ? { id: night.id } : {})}>
        <span class="tile health"><Icon name="moon" /></span>
        {night ? (
          <span class="grow"><span class="num">{formatDuration(sleepMinutes(night))} de sono</span>
            <span class="small muted num">{night.bedtime}–{night.wake} · {QUALITY_WORDS[night.quality]?.toLowerCase() || "sem nota"}</span></span>
        ) : (
          <span class="grow"><span>Registrar a última noite</span><span class="small muted">Horários e como você dormiu</span></span>
        )}
        <Icon name="right" class="chev" />
      </button>
    </section>
  );
}
