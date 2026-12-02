import { data, mySessions, activeWorkout, myPrograms, myMesocycles } from "../../data/store.js";
import { back, confirm, open, toast } from "../../app/router.js";
import { deletePlan, savePlan, startMesoWeek, startPlan } from "../../app/actions.js";
import { Icon } from "../../ui/icons.jsx";
import { Row, Section, Thumb, Tile, TopBar, Empty } from "../../ui/kit.jsx";
import { exerciseName } from "../../catalog/catalog.js";
import { formatKg, plural } from "../../core/numbers.js";
import { previousSets } from "../../domain/workout.js";
import { relativeDay } from "../../core/dates.js";
import { sortDesc, sessionTime } from "../../domain/stats.js";
import { NoteText } from "../../ui/notes.jsx";
import { planMuscles } from "./screen.jsx";
import { exportPlanPdf } from "../../platform/bridge.js";
import { activeMesoFor, modelLabel } from "../coach/logic.js";
import { openPeriodize } from "../coach/PeriodizeSheet.jsx";

export function PlanPage({ id }) {
  const plan = data.value.plans.find((p) => p.id === id);
  if (!plan) return <div class="view"><TopBar title="Ficha" /><Empty text="Esta ficha não existe mais." /></div>;
  const sessions = mySessions.value;
  const last = sortDesc(sessions).find((s) => s.planId === plan.id || s.name === plan.name);
  const meso = activeMesoFor(myMesocycles.value, plan.id);
  const routines = myPrograms.value.filter((p) => p.slots.includes(plan.id) || p.slots.includes(plan.copiedFrom));
  const duplicate = async () => {
    const copy = await savePlan({ ...plan, id: undefined, copiedFrom: undefined, name: `${plan.name} (cópia)`, order: undefined });
    toast("Ficha duplicada");
    open("plan", { id: copy.id });
  };
  const remove = () => confirm({
    title: "Excluir ficha?", text: "O histórico de treinos continua salvo.", action: "Excluir ficha", danger: true,
    onConfirm: async () => { await deletePlan(plan.id); back(); toast("Ficha excluída"); }
  });
  return (
    <div class="view">
      <TopBar title={plan.name} action={<button class="iconbtn" type="button" aria-label="Editar ficha" onClick={() => open("plan-edit", { id })}><Icon name="edit" /></button>} />
      <div>
        <p class="small muted">{[planMuscles(plan), plural(plan.exercises.length, "exercício", "exercícios"), last ? `última vez ${relativeDay(sessionTime(last))}` : "ainda não treinada"].filter(Boolean).join(" · ")}</p>
      </div>
      {!activeWorkout.value && (meso
        ? <>
          <button class="btn primary wide" type="button" onClick={() => startMesoWeek(meso)}><Icon name="play" /> Iniciar semana {meso.currentWeek} de {meso.weeks}</button>
          <button class="ghost" type="button" onClick={() => startPlan(plan)}>Iniciar a ficha sem periodização</button>
        </>
        : <button class="btn primary wide" type="button" onClick={() => startPlan(plan)}><Icon name="play" /> Iniciar treino</button>)}
      {plan.note && <div class="note"><NoteText text={plan.note} /></div>}
      <Section label="Exercícios">
        <div class="group">
          {plan.exercises.map((item, i) => {
            const prev = previousSets(sessions, item.id);
            const top = prev.length ? Math.max(...prev.filter((s) => s.kind !== "warmup").map((s) => Number(s.weight) || 0)) : null;
            return <Row key={i} lead={<Thumb id={item.id} />} title={exerciseName(item.id)}
              meta={`${item.sets} × ${item.reps} · ${formatKg(item.weight || 0)}${item.note ? " · " + item.note : ""}`}
              end={top !== null ? <span class="num">{formatKg(top)}</span> : undefined} onClick={() => open("exercise", { id: item.id })} />;
          })}
        </div>
      </Section>
      <div class="group">
        {meso
          ? <Row lead={<Tile icon="cycle" tone="accent" />} title="Mesociclo" meta={`Semana ${meso.currentWeek} de ${meso.weeks} · ${modelLabel(meso.model)}`} onClick={() => open("mesocycle", { id: meso.id })} />
          : <Row lead={<Tile icon="cycle" />} title="Periodizar" meta="Linear, ondulatória ou em blocos, com deload" onClick={() => openPeriodize(plan)} />}
        <Row lead={<Tile icon="copy" />} title="Duplicar" onClick={duplicate} />
        <Row lead={<Tile icon="download" />} title="Exportar PDF" meta="Exercícios, séries, cargas e notas" onClick={() => exportPlanPdf(plan, exerciseName)} />
        <Row lead={<Tile icon="trash" />} title={<span class="danger">Excluir ficha</span>} onClick={remove} chevron={false} />
      </div>
      {routines.length > 0 && <Section label="Aparece em"><div class="group">{routines.map((r) => <Row key={r.id} lead={<Tile icon="folder" />} title={r.name} meta="Rotina" onClick={() => open("program-edit", { id: r.id })} />)}</div></Section>}
    </div>
  );
}
