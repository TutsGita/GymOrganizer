import { activeWorkout, data, myPlans, myPrograms, mySessions } from "../../data/store.js";
import { open, openSheet, workoutOpen } from "../../app/router.js";
import { PlateSheet } from "../workout/plates.jsx";
import { startEmpty, startPlan } from "../../app/actions.js";
import { Icon } from "../../ui/icons.jsx";
import { Empty, Row, Section, Tile, TopBar } from "../../ui/kit.jsx";
import { nextSlot, resolvePlan, slotLabel } from "../../domain/programs.js";
import { exerciseName, getExercise, muscleLabel, catalogSize, catalogState } from "../../catalog/catalog.js";
import { plural, num0 } from "../../core/numbers.js";

export const planMuscles = (plan) => {
  const set = new Set(plan.exercises.flatMap((e) => getExercise(e.id)?.primaryMuscles || []));
  return [...set].slice(0, 3).map(muscleLabel).join(", ");
};
const totalSets = (plan) => plan.exercises.reduce((s, e) => s + Number(e.sets || 0), 0);

function PlanRow({ plan, program, index, isNext }) {
  const meta = [planMuscles(plan), plural(plan.exercises.length, "exercício", "exercícios")].filter(Boolean).join(" · ");
  return (
    <div class="row">
      {program ? <span class="tile accent num">{slotLabel(program.mode, index).slice(0, 3)}</span> : <Tile icon="list" />}
      <button type="button" class="body" style="text-align:left" onClick={() => open("plan", { id: plan.id })}>
        <h3>{plan.name}</h3><div class="small muted">{isNext && <span class="tag">Próxima</span>} {meta}</div>
      </button>
      {!activeWorkout.value && <button type="button" class="btn sm" onClick={() => startPlan(plan, program ? { id: program.id, mode: program.mode, index, slots: [...program.slots] } : null)} aria-label={`Iniciar ${plan.name}`}><Icon name="play" /></button>}
    </div>
  );
}

export function TrainScreen() {
  const plans = myPlans.value;
  const programs = myPrograms.value;
  const inPrograms = new Set(programs.flatMap((p) => p.slots || []));
  const loose = plans.filter((p) => !inPrograms.has(p.id) && !inPrograms.has(p.copiedFrom || ""));
  return (
    <div class="view">
      <TopBar root title="Treino" />
      {activeWorkout.value
        ? <button class="btn primary wide" type="button" onClick={() => { workoutOpen.value = true; }}><Icon name="play" /> Retomar treino em andamento</button>
        : <button class="btn wide" type="button" onClick={startEmpty}><Icon name="plus" /> Iniciar treino vazio</button>}

      <Section label="Rotinas" end={<button class="ghost" type="button" onClick={() => open("program-edit", {})}><Icon name="plus" /> Nova rotina</button>}>
        {programs.length ? programs.map((program) => {
          const next = nextSlot(program);
          return (
            <details class="group folder" open key={program.id}>
              <summary class="row"><Tile icon="folder" tone="accent" /><div class="body"><h3>{program.name}</h3><div class="small muted">{program.mode === "weekly" ? "Dias da semana" : "Sequência"} · {plural(program.slots.filter(Boolean).length, "ficha", "fichas")}</div></div>
                <button type="button" class="iconbtn" aria-label={`Editar ${program.name}`} onClick={(e) => { e.preventDefault(); open("program-edit", { id: program.id }); }}><Icon name="edit" /></button>
                <Icon name="right" class="chev fold-ic" /></summary>
              {program.slots.map((slot, index) => {
                const plan = resolvePlan(data.value.plans, slot, program.profileId);
                if (!plan) return program.mode === "weekly" ? <div class="row" key={index}><span class="tile num">{slotLabel(program.mode, index).slice(0, 3)}</span><div class="body small muted">Descanso</div></div> : null;
                return <PlanRow key={index} plan={plan} program={program} index={index} isNext={index === next} />;
              })}
            </details>
          );
        }) : <p class="small muted">Agrupe fichas numa rotina (A/B/C ou dias da semana) para o app sugerir o próximo treino.</p>}
      </Section>

      <Section label="Fichas" end={<button class="ghost" type="button" onClick={() => open("plan-edit", {})}><Icon name="plus" /> Nova ficha</button>}>
        {plans.length ? (loose.length ? <div class="group">{loose.map((plan) => <PlanRow key={plan.id} plan={plan} />)}</div> : <p class="small muted">Todas as fichas estão em rotinas.</p>)
          : <Empty text="Nenhuma ficha ainda. Monte a primeira com os exercícios que você faz." action={<button class="btn primary" type="button" onClick={() => open("plan-edit", {})}>Criar ficha</button>} />}
      </Section>

      <Section label="Exercícios">
        <div class="group">
          <Row lead={<Tile icon="dumbbell" />} title="Biblioteca de exercícios" meta={catalogState.value === "ready" ? `${num0(catalogSize())} exercícios com instruções em português` : "Carregando catálogo…"} onClick={() => open("library")} />
          <Row lead={<Tile icon="layers" />} title="Calculadora de anilhas" meta="Quais anilhas pôr em cada lado da barra"
            onClick={() => openSheet(() => <PlateSheet />, "Calculadora de anilhas")} />
        </div>
      </Section>
      {mySessions.value.length === 0 && plans.length > 0 && <p class="small faint">Dica: o primeiro treino registrado alimenta a coluna “Anterior” e os recordes.</p>}
    </div>
  );
}
