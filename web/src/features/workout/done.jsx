// Conclusão do treino: um bloco por série, o anel dourado no recorde e a comparação com a última vez.
import { useEffect } from "preact/hooks";
import { data, mySessions, activeProfile, settings } from "../../data/store.js";
import { back, open, openIn } from "../../app/router.js";
import { feedbackOn } from "../../app/feedback.js";
import { exerciseName } from "../../catalog/catalog.js";
import { duration } from "../../core/dates.js";
import { formatKg, fromKg, num0, plural } from "../../core/numbers.js";
import { setBlocks, workoutSummary } from "../../domain/evolution.js";
import { RECORD_LABELS } from "../../domain/records.js";
import { sessionTime, weekDots } from "../../domain/stats.js";
import { currentUnit } from "./unit.js";
import "./done.css";

const STEP_MS = 45; // intervalo entre um bloco e o seguinte
const MAX_DELAY_MS = 1200;

const plainReps = (value) => plural(value, "repetição", "repetições");
const recordValue = (kind, value) => (kind === "maxReps" ? plainReps(value) : formatKg(Math.round(value * 10) / 10));

// O número grande e a frase embaixo dele. A diferença é arredondada na unidade da tela antes de virar "a mais".
function headline(summary, unit) {
  if (!summary.metric) return { total: duration(summary.seconds), text: "Só séries de aquecimento" };
  const byWeight = summary.metric === "volume";
  const shown = (value) => (byWeight ? `${num0(fromKg(value, unit))} ${unit}` : plainReps(value));
  const total = shown(byWeight ? summary.volume : summary.reps);
  if (!summary.last) return { total, text: summary.number === 1 ? "Seu primeiro treino registrado" : `Treino número ${num0(summary.number)}` };
  const { diff } = summary.last;
  const size = Math.abs(diff);
  if (Math.round(byWeight ? fromKg(size, unit) : size) === 0) return { total, text: `${byWeight ? "O mesmo volume" : "As mesmas repetições"} da última vez` };
  return { total, text: `${shown(size)} a ${diff > 0 ? "mais" : "menos"} que na última vez`, up: diff > 0 };
}

function Blocks({ rows }) {
  let order = 0;
  const delay = () => `animation-delay:${Math.min(order++ * STEP_MS, MAX_DELAY_MS)}ms`;
  return (
    <ul class="done-rows" role="list">
      {rows.map((row) => (
        <li key={row.id}>
          <span class="done-name">{exerciseName(row.id)}</span>
          <span class="done-sets" role="img" aria-label={`${plural(row.sets.length, "série", "séries")}${row.sets.includes(true) ? ", com recorde" : ""}`}>
            {row.sets.map((record, i) => <i key={i} class={record ? "ring" : ""} style={delay()} />)}
          </span>
        </li>
      ))}
    </ul>
  );
}

export function WorkoutDone({ id }) {
  const unit = currentUnit();
  const session = data.value.sessions.find((s) => s.id === id);
  // Excluído em "Ver detalhes": não há mais conclusão para mostrar.
  useEffect(() => { if (!session) openIn("train", "train"); }, [session]);
  if (!session) return null;
  const summary = workoutSummary(session, mySessions.value);
  const { total, text, up } = headline(summary, unit);
  const goal = activeProfile.value?.trainingHabits?.weeklyGoal || settings.value.weeklyGoal || 3;
  const days = weekDots(mySessions.value, sessionTime(session)).filter((d) => d.trained).length;
  return (
    <div class={`view done-view${feedbackOn() ? " play" : ""}`}>
      <h1 class="display">{session.name} completo</h1>
      <Blocks rows={setBlocks(session, summary.records)} />
      <section class="done-total">
        <strong class="done-volume">{total}</strong>
        <p class={up ? "up" : "muted"}>{text}</p>
        <dl class="done-facts">
          {summary.metric && <div><dd>{duration(summary.seconds)}</dd><dt>duração</dt></div>}
          {summary.sets > 0 && <div><dd>{num0(summary.sets)}</dd><dt>{summary.sets === 1 ? "série" : "séries"}</dt></div>}
          <div><dd>{days} de {goal}</dd><dt>na semana</dt></div>
        </dl>
      </section>
      {summary.records.length > 0 && (
        <ul class="done-records" role="list" aria-label="Recordes">
          {summary.records.map((record) => (
            <li key={record.exerciseId}>
              <i class="ring" aria-hidden="true" />
              <span class="grow"><span>{exerciseName(record.exerciseId)}</span><span class="small muted">{RECORD_LABELS[record.kind]}, {recordValue(record.kind, record.previous)} antes</span></span>
              <strong>{recordValue(record.kind, record.value)}</strong>
            </li>
          ))}
        </ul>
      )}
      <div class="done-actions">
        <button class="btn" type="button" onClick={() => open("session", { id })}>Ver detalhes</button>
        <button class="btn primary" type="button" onClick={back}>Concluir</button>
      </div>
    </div>
  );
}
