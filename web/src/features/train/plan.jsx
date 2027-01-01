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
import { exportPlanPdf, sharePlan } from "../../platform/bridge.js";
import { activeMesoFor, modelLabel } from "../coach/logic.js";
import { groupBlocks, repRange } from "../../domain/workout.js";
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
    title: `Excluir "${plan.name}"?`, text: "A ficha sai das rotinas. O histórico de treinos continua salvo.", action: "Excluir ficha", danger: true,
    onConfirm: async () => { await deletePlan(plan.id); back(); toast("Ficha excluída"); }
  });
  const blocks = groupBlocks(plan.exercises);
  const blockAt = (i) => blocks.find((b) => i >= b.start && i <= b.end);
  const repsOf = (item) => { const r = repRange(item); return r ? `${r.min}–${r.max}` : String(item.reps); };
  // Para o PDF: rótulo do grupo ("Bi-set A"), faixa e descanso de cada exercício.
  const pdfPlan = () => ({ ...plan, exercises: plan.exercises.map((item, i) => {
    const b = blockAt(i);
    return { ...item, groupLabel: b ? `${b.name} ${b.letter}` : "", repsText: repsOf(item) };
  }) });
  return (
    <div class="view">
      <TopBar title={plan.name} action={<button class="iconbtn" type="button" aria-label="Editar ficha" onClick={() => open("plan-edit", { id })}><Icon name="edit" /></button>} />
      <div>
        <p class="small muted">{[planMuscles(plan), plural(plan.exercises.length, "exercício", "exercícios"), last ? `última vez ${relativeDay(sessionTime(last))}` : "ainda não treinada"].filter(Boolean).join(" · ")}</p>
      </div>
      {!activeWorkout.value && (meso
        ? <>
          <button class="btn primary wide" type="button" onClick={() => startMesoWeek(meso, { planId: plan.id })}><Icon name="play" /> Iniciar semana {meso.currentWeek} de {meso.weeks}</button>
          <button class="ghost" type="button" onClick={() => startPlan(plan)}>Iniciar a ficha sem periodização</button>
        </>
        : <button class="btn primary wide" type="button" onClick={() => startPlan(plan)}><Icon name="play" /> Iniciar treino</button>)}
      {plan.note && <div class="note"><NoteText text={plan.note} /></div>}
      <Section label="Exercícios">
        <div class="group">
          {plan.exercises.map((item, i) => {
            const prev = previousSets(sessions, item.id);
            const work = prev.filter((s) => s.kind !== "warmup");
            const top = work.length ? Math.max(...work.map((s) => Number(s.weight) || 0)) : null;
            const b = blockAt(i);
            const meta = [b ? `${b.name} ${b.letter}` : null, `${item.sets} × ${repsOf(item)}`, formatKg(item.weight || 0),
              item.rest !== undefined && item.rest !== null && item.rest !== "" ? `descanso ${item.rest} s` : null, item.note || null].filter(Boolean).join(" · ");
            return <Row key={i} class="ex-row" lead={<Thumb id={item.id} />} title={exerciseName(item.id)}
              meta={meta}
              end={top !== null ? <span class="row-last"><span class="small muted">última</span><span class="num">{formatKg(top)}</span></span> : undefined} onClick={() => open("exercise", { id: item.id })} />;
          })}
        </div>
      </Section>
      <div class="group">
        {meso
          ? <Row lead={<Tile icon="cycle" tone="accent" />} title="Mesociclo" meta={`Semana ${meso.currentWeek} de ${meso.weeks} · ${modelLabel(meso.model)}`} onClick={() => open("mesocycle", { id: meso.id })} />
          : <Row lead={<Tile icon="cycle" />} title="Periodizar" meta="Linear, ondulatória ou em blocos, com deload" onClick={() => openPeriodize(plan)} />}
        <Row lead={<Tile icon="copy" />} title="Duplicar" onClick={duplicate} />
        <Row lead={<Tile icon="share" />} title="Compartilhar ficha" meta="Arquivo que abre no Gym Organizer de outra pessoa" onClick={() => { if (!sharePlan(plan, { nameOf: exerciseName })) toast("Não foi possível compartilhar a ficha."); }} />
        <Row lead={<Tile icon="download" />} title="Exportar PDF" meta="Exercícios, séries, cargas e notas" onClick={() => exportPlanPdf(pdfPlan(), exerciseName)} />
        <Row lead={<Tile icon="trash" />} title={<span class="danger">Excluir ficha</span>} onClick={remove} chevron={false} />
      </div>
      {routines.length > 0 && <Section label="Aparece em"><div class="group">{routines.map((r) => <Row key={r.id} lead={<Tile icon="folder" />} title={r.name} meta="Rotina" onClick={() => open("program-edit", { id: r.id })} />)}</div></Section>}
    </div>
  );
}
