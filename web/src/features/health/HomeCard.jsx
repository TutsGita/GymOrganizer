// Doses abertas de hoje na aba Treinar, com "Tomei" num toque. Sem dose aberta, não aparece.
import { myReminderLog, myReminders } from "../../data/store.js";
import { openIn, toast } from "../../app/router.js";
import { dueToday } from "../../domain/reminders.js";
import { Icon } from "../../ui/icons.jsx";
import { markDose, undoDose } from "./actions.js";
import { isOpenDose, relativeMinutes, useNow } from "./util.js";

const SHOWN = 3;

export function OpenDoses() {
  const now = useNow();
  const open = dueToday(myReminders.value, myReminderLog.value, now).filter(isOpenDose);
  if (!open.length) return null;
  const take = async (due) => {
    await markDose(due, "taken");
    toast(`${due.name}: tomado`, () => undoDose(due));
  };
  return (
    <section class="card health-card" aria-labelledby="health-today-title">
      <div class="card-head">
        <h2 id="health-today-title">Doses de hoje</h2>
        <button type="button" class="ghost health" onClick={() => openIn("health", "health")}>Abrir Saúde</button>
      </div>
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
    </section>
  );
}
