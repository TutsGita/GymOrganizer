// Aba Treinar (tela inicial): a semana, o próximo treino, doses abertas, rotinas, fichas e o treinador.
import { useEffect } from "preact/hooks";
import { activeProfile, activeWorkout, data, myMeasurements, myPlans, myPrograms, mySessions, settings } from "../../data/store.js";
import { open, openSheet, workoutOpen } from "../../app/router.js";
import { startEmpty, startPlan, syncMesocycles } from "../../app/actions.js";
import { Icon } from "../../ui/icons.jsx";
import { Empty, Row, Section, Thumb, Tile, TopBar } from "../../ui/kit.jsx";
import { localDate } from "../../core/dates.js";
import { formatKg, plural } from "../../core/numbers.js";
import { nextSlot, resolvePlan, slotLabel } from "../../domain/programs.js";
import { catalogVersion, exercisePhoto, getExercise, muscleLabel } from "../../catalog/catalog.js";
import { PlateSheet } from "../workout/plates.jsx";
import { WeightSheet } from "../profile/WeightSheet.jsx";
import { OpenDoses } from "../health/HomeCard.jsx";
import { refreshClock, sessionCount } from "../coach/state.js";
import { nextWorkout } from "../home/next.js";
import { maybeWelcome } from "../home/start.jsx";
import { CoachMini, NextCard, WeekStrip } from "./next-card.jsx";
import { EvolutionCard } from "./evolution-card.jsx";
import "./train.css";

export const planMuscles = (plan) => {
  const set = new Set(plan.exercises.flatMap((e) => getExercise(e.id)?.primaryMuscles || []));
  return [...set].slice(0, 3).map(muscleLabel).join(", ");
};

function PlanRow({ plan, program, index, isNext }) {
  catalogVersion.value;
  const slot = program && slotLabel(program.mode, index);
  const meta = [slot, planMuscles(plan) || null, plural(plan.exercises.length, "exercício", "exercícios")].filter(Boolean).join(" · ");
  const cover = plan.exercises.find((e) => exercisePhoto(e.id)) || plan.exercises[0];
  return (
    <div class="row plan-row">
      <button type="button" class="plan-open" onClick={() => open("plan", { id: plan.id })}>
        {cover ? <Thumb id={cover.id} /> : <Tile icon="list" />}
        <span class="body"><h3>{plan.name}</h3><div class="small muted meta">{isNext && <><span class="tag">Próxima</span> </>}{meta}</div></span>
      </button>
      {!activeWorkout.value && <button type="button" class="playbtn" onClick={() => startPlan(plan, program ? { id: program.id, mode: program.mode, index, slots: [...program.slots] } : null)} aria-label={`Iniciar ${plan.name}`}><Icon name="play" /></button>}
    </div>
  );
}

function Routine({ program }) {
  const next = nextSlot(program);
  return (
    <details class="group folder" open>
      <summary class="row"><div class="body"><h3>{program.name}</h3><div class="small muted">{program.mode === "weekly" ? "Dias da semana" : "Sequência"} · {plural(program.slots.filter(Boolean).length, "ficha", "fichas")}</div></div>
        <button type="button" class="iconbtn" aria-label={`Editar ${program.name}`} onClick={(e) => { e.preventDefault(); open("program-edit", { id: program.id }); }}><Icon name="edit" /></button>
        <Icon name="right" class="chev fold-ic" /></summary>
      {program.slots.map((slot, index) => {
        const plan = resolvePlan(data.value.plans, slot, program.profileId);
        if (!plan) return program.mode === "weekly" ? <div class="row" key={index}><Tile icon="moon" /><div class="body small muted">{slotLabel(program.mode, index)} · descanso</div></div> : null;
        return <PlanRow key={index} plan={plan} program={program} index={index} isNext={index === next} />;
      })}
    </details>
  );
}

export function TrainScreen() {
  useEffect(() => { refreshClock(); syncMesocycles().catch(() => {}); maybeWelcome(); }, []);
  const now = Date.now();
  const sessions = mySessions.value;
  const plans = myPlans.value;
  const programs = myPrograms.value;
  const inPrograms = new Set(programs.flatMap((p) => p.slots || []));
  const loose = plans.filter((p) => !inPrograms.has(p.id) && !inPrograms.has(p.copiedFrom || ""));
  const goal = activeProfile.value?.trainingHabits?.weeklyGoal || settings.value.weeklyGoal || 3;
  const today = localDate(now);
  const weight = myMeasurements.value.find((m) => m.date === today && m.weight);
  const live = activeWorkout.value;
  const next = nextWorkout();
  return (
    <div class="view">
      <TopBar root title="Treinar" />
      <WeekStrip sessions={sessions} now={now} goal={goal} />
      {live
        ? <button class="btn primary wide" type="button" onClick={() => { workoutOpen.value = true; }}><Icon name="play" /> Retomar {live.plan.name}</button>
        : <NextCard next={next} sessions={sessions} now={now} />}
      <EvolutionCard sessions={sessions} now={now} prefer={next?.plan?.exercises.map((e) => e.id)} />
      <OpenDoses />

      <Section label="Rotinas" end={<button class="ghost" type="button" onClick={() => open("program-edit", {})}><Icon name="plus" /> Nova rotina</button>}>
        {programs.length ? programs.map((program) => <Routine key={program.id} program={program} />)
          : <p class="small muted">Agrupe fichas numa rotina (A/B/C ou dias da semana) para o app sugerir o próximo treino.</p>}
      </Section>

      <Section label="Fichas" end={<button class="ghost" type="button" onClick={() => open("plan-edit", {})}><Icon name="plus" /> Nova ficha</button>}>
        {plans.length ? (loose.length ? <div class="group">{loose.map((plan) => <PlanRow key={plan.id} plan={plan} />)}</div> : <p class="small muted">Todas as fichas estão em rotinas.</p>)
          : <Empty text="Nenhuma ficha ainda. Monte a primeira com os exercícios que você faz." action={<button class="btn" type="button" onClick={() => open("plan-edit", {})}>Criar ficha</button>} />}
      </Section>

      {!live && <button class="btn wide" type="button" onClick={startEmpty}><Icon name="plus" /> Treino vazio</button>}

      {sessionCount.value > 0 && <CoachMini />}

      <Section label="Atalhos">
        <div class="group">
          <Row lead={<Tile icon="scale" />} title={weight ? formatKg(weight.weight) : "Registrar peso"} meta={weight ? "Peso de hoje" : "Manual ou pela balança"}
            onClick={() => openSheet((close) => <WeightSheet onDone={close} />, "Registrar peso")} />
          <Row lead={<Tile icon="note" />} title="Nota do dia" meta={settings.value.dayNotes?.[today]?.split("\n")[0] || "Como foi o treino, o sono, a energia"} onClick={() => open("day", { day: today })} />
          <Row lead={<Tile icon="layers" />} title="Calculadora de anilhas" meta="Quais anilhas pôr em cada lado da barra"
            onClick={() => openSheet(() => <PlateSheet />, "Calculadora de anilhas")} />
        </div>
      </Section>
    </div>
  );
}
