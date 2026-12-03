import { useEffect } from "preact/hooks";
import { activeProfile, activeProfileId, myMeasurements, myPlans, mySessions, myWellness, settings, data, put } from "../../data/store.js";
import { open, openIn, openSheet, paletteOpen, toast } from "../../app/router.js";
import { addWater, syncMesocycles, waterTotal } from "../../app/actions.js";
import { Icon } from "../../ui/icons.jsx";
import { Row, Section, Tile, TopBar } from "../../ui/kit.jsx";
import { localDate, longDate, relativeDay, startOfWeek } from "../../core/dates.js";
import { formatKg, num1, plural } from "../../core/numbers.js";
import { slotLabel } from "../../domain/programs.js";
import { weekDots, sortDesc, sessionTime } from "../../domain/stats.js";
import { exerciseName, getExercise } from "../../catalog/catalog.js";
import { RECORD_LABELS, recordsBroken } from "../../domain/records.js";
import { WeightSheet } from "../profile/WeightSheet.jsx";
import { HealthTodayCard } from "../health/HomeCard.jsx";
import { CoachQuiet } from "../coach/CoachCard.jsx";
import { TipItem } from "../coach/Tips.jsx";
import { FatigueNote } from "../coach/FatigueNote.jsx";
import { fatigueFor } from "../coach/state.js";
import { capitalize, readyText } from "../coach/logic.js";
import { activeMesocycles, clock, coachTips, recovery, refreshClock, sessionCount } from "../coach/state.js";
import { mesoOf, nextWorkout, startNext } from "./next.js";
import { TemplateChips, maybeWelcome } from "./start.jsx";
import "../coach/coach.css";
import "./home.css";

export { nextWorkout };

const LETTERS = ["S", "T", "Q", "Q", "S", "S", "D"];
const DAY_NAMES = ["segunda", "terça", "quarta", "quinta", "sexta", "sábado", "domingo"];

// Recordes de carga e 1RM batidos nesta semana (no máximo 3, um por exercício).
function weekRecords(sessions, now) {
  const from = startOfWeek(now);
  const sorted = sortDesc(sessions);
  const out = [];
  for (let i = 0; i < sorted.length && out.length < 3; i++) {
    if (sessionTime(sorted[i]) < from) break;
    const broken = recordsBroken(sorted[i], sorted.slice(i + 1));
    for (const r of broken.filter((b) => b.kind === "maxWeight" || b.kind === "best1rm")) {
      if (out.some((o) => o.exerciseId === r.exerciseId)) continue;
      out.push({ ...r, session: sorted[i] });
      if (out.length >= 3) break;
    }
  }
  return out;
}

// Última sessão da ficha (pelo planId gravado ou pelo nome, para sessões antigas).
const lastOf = (sessions, plan) => plan && sortDesc(sessions).find((s) => s.planId === plan.id || s.name === plan.name);

// "Peito pronto · Costas em 18 h": os grupos principais da ficha, os menos recuperados primeiro.
function recoveryLine(plan, now) {
  const list = recovery.value || [];
  const muscles = new Set(plan.exercises.flatMap((e) => getExercise(e.id)?.primaryMuscles || []));
  const mine = list.filter((item) => muscles.has(item.muscle) || muscles.has(item.name));
  const pick = (mine.length ? mine : list.filter((i) => i.state !== "fresca")).slice(0, 2);
  if (!pick.length) return null;
  return pick.map((item) => {
    const when = readyText(item, now);
    return `${capitalize(item.name)} ${when === "pronto" ? "pronto" : when.replace("pronto em ", "em ")}`;
  }).join(" · ");
}

function WeekStrip({ sessions, now, goal }) {
  const dots = weekDots(sessions, now);
  const trained = dots.filter((d) => d.trained).length;
  return (
    <div class="hm-week">
      <div class="hm-week-head">
        <span class="label">Semana</span>
        <span class="small muted num">{trained >= goal ? `Meta batida · ${trained} de ${goal}` : `${trained} de ${goal} treinos`}</span>
      </div>
      <div class="week">
        {dots.map((d, i) => (
          <button type="button" key={d.key} class={`d${d.today ? " today" : ""}`} onClick={() => open("day", { day: d.key })}
            aria-label={`${capitalize(DAY_NAMES[i])}${d.today ? ", hoje" : ""}${d.trained ? ", treinou" : ""}`}>
            <span class="small muted" aria-hidden="true">{LETTERS[i]}</span><span class={`dot${d.trained ? " on" : ""}`} aria-hidden="true" />
          </button>
        ))}
      </div>
    </div>
  );
}

function NextCard({ next, sessions, now, goal }) {
  // Sem rotina, mas com mesociclo ativo: o próximo treino é a ficha periodizada.
  const lone = !next?.plan && activeMesocycles.value[0];
  const plan = next?.plan || (lone && data.value.plans.find((p) => p.id === lone.planId)) || null;
  const hasPlans = myPlans.value.length > 0;
  if (!plan) {
    return (
      <section class="next" aria-labelledby="next-title">
        <WeekStrip sessions={sessions} now={now} goal={goal} />
        <div class="hm-body">
          <h2 id="next-title">{hasPlans ? "Escolha o próximo treino" : "Monte sua primeira ficha"}</h2>
          <p class="small muted">{hasPlans ? "Junte suas fichas numa rotina e o app sugere qual vem agora." : "Comece por um modelo pronto ou escolha você mesmo os exercícios, as séries e as cargas."}</p>
        </div>
        {hasPlans
          ? <button class="btn primary wide" type="button" onClick={() => openIn("train", "train")}><Icon name="dumbbell" /> Ver fichas</button>
          : <>
            <TemplateChips />
            <button class="btn wide" type="button" onClick={() => openIn("train", "plan-edit", {})}><Icon name="plus" /> Criar ficha do zero</button>
          </>}
      </section>
    );
  }
  const meso = mesoOf(plan);
  const week = meso?.weekPlan?.[meso.currentWeek - 1];
  const last = lastOf(sessions, plan);
  const tired = sessionCount.value > 0 && Boolean(fatigueFor(plan));
  const rec = sessionCount.value > 0 && !tired ? recoveryLine(plan, clock.value) : null;
  return (
    <section class="next" aria-labelledby="next-title">
      <WeekStrip sessions={sessions} now={now} goal={goal} />
      <div class="hm-body">
        <div class="section-head"><span class="label">Próximo treino{next?.program ? ` · ${next.program.name}` : " · Mesociclo"}</span>{next?.program && <span class="tag">{slotLabel(next.program.mode, next.index)}</span>}</div>
        <h2 id="next-title">{plan.name}</h2>
        {meso && (
          <button type="button" class="co-meso-line" style="min-height:44px" onClick={() => open("mesocycle", { id: meso.id })}>
            <Icon name="cycle" /><span><strong>Semana {meso.currentWeek} de {meso.weeks}</strong>{week ? ` · ${week.label}` : ""}</span><Icon name="right" class="chev" />
          </button>
        )}
        <p class="small muted">{plural(plan.exercises.length, "exercício", "exercícios")}{last ? ` · última vez ${relativeDay(sessionTime(last), now)}` : " · ainda não feito"}</p>
      </div>
      {plan.exercises.length > 0 && <div class="exlist small muted">{plan.exercises.slice(0, 4).map((e, i) => <span key={i}>{e.sets} × {exerciseName(e.id)}</span>)}{plan.exercises.length > 4 && <span>e mais {plan.exercises.length - 4}</span>}</div>}
      {tired && <FatigueNote plan={plan} />}
      {rec && (
        <button type="button" class="hm-rec" onClick={() => open("recovery")} aria-label={`Recuperação: ${rec}. Ver mapa`}>
          <Icon name="battery" /><span class="grow small">{rec}</span><Icon name="right" class="chev" />
        </button>
      )}
      <button class="btn primary wide" type="button" onClick={() => startNext(next?.plan ? next : { plan, program: null })}><Icon name="play" /> {meso ? `Iniciar semana ${meso.currentWeek}` : "Iniciar treino"}</button>
      <button class="ghost" type="button" onClick={() => openIn("train", "train")}>Escolher outra ficha</button>
    </section>
  );
}

// Treinador enxuto: a dica mais importante e o atalho para as outras.
function CoachMini() {
  const tips = coachTips.value;
  const top = tips[0];
  return (
    <section class="section" aria-labelledby="coach-mini-title">
      <div class="section-head">
        <h2 class="label" id="coach-mini-title">Treinador</h2>
        {top && <button type="button" class="ghost" onClick={() => open("coach")}>{tips.length > 1 ? `Ver todas (${tips.length})` : "Ver detalhes"}</button>}
      </div>
      {top ? <div class="group co-tips"><TipItem tip={top} compact /></div> : <CoachQuiet sessions={sessionCount.value} />}
    </section>
  );
}

async function addWaterWithUndo(ml) {
  const profileId = activeProfileId.value;
  const before = myWellness.value;
  await addWater(ml);
  toast(`${ml} ml de água`, () => put("wellness", { profileId, data: before }));
}

export function HomeScreen() {
  useEffect(() => { refreshClock(); syncMesocycles().catch(() => {}); maybeWelcome(); }, []);
  const now = Date.now();
  const sessions = mySessions.value;
  const next = nextWorkout();
  const goal = activeProfile.value?.trainingHabits?.weeklyGoal || settings.value.weeklyGoal || 3;
  const today = localDate(now);
  const weight = myMeasurements.value.find((m) => m.date === today && m.weight);
  const wellness = myWellness.value;
  const water = waterTotal(wellness.water?.[today]);
  const waterGoal = wellness.waterTargets?.[today] || wellness.waterGoal || 2000;
  const note = settings.value.dayNotes?.[today];
  const records = weekRecords(sessions, now);
  const showWater = settings.value.modules?.water !== false;
  const trained = sessionCount.value > 0;

  return (
    <div class="view">
      <TopBar root title={<span class="hello"><span class="small muted">{longDate(now)}</span><span>Olá, {activeProfile.value?.name || "você"}</span></span>} />

      <NextCard next={next} sessions={sessions} now={now} goal={goal} />
      <HealthTodayCard />
      {trained && <CoachMini />}

      <Section label="Hoje">
        <div class="group">
          <Row lead={<Tile icon="scale" />} title={weight ? formatKg(weight.weight) : "Registrar peso"} meta={weight ? "Peso de hoje" : "Manual ou pela balança"}
            onClick={() => openSheet((close) => <WeightSheet onDone={close} />, "Registrar peso")} />
          {showWater && <div class="row hm-water">
            <Tile icon="drop" tone="health" />
            <div class="body"><h3 class="num">{num1(water / 1000)} L <span class="small muted">de {num1(waterGoal / 1000)} L de água</span></h3>
              <div class="meter health" role="progressbar" aria-label="Água de hoje" aria-valuemin="0" aria-valuemax={waterGoal} aria-valuenow={Math.min(water, waterGoal)}><i style={`width:${Math.min(100, (water / waterGoal) * 100)}%`} /></div></div>
            <button class="btn sm health-outline" type="button" aria-label="Adicionar 250 ml de água" onClick={() => addWaterWithUndo(250)}>+250 ml</button>
          </div>}
          <Row lead={<Tile icon="note" />} title={note ? note.split("\n")[0] : "Nota do dia"} meta={note ? "Toque para abrir o dia" : "Como foi o treino, o sono, a energia"} onClick={() => open("day", { day: today })} />
        </div>
      </Section>

      {records.length > 0 && (
        <Section label="Recordes da semana">
          <div class="group">
            {records.map((r) => (
              <Row key={r.exerciseId} lead={<Tile icon="trophy" tone="record" />} title={exerciseName(r.exerciseId)}
                meta={`${RECORD_LABELS[r.kind]} · ${relativeDay(sessionTime(r.session), now)}`} end={<span class="num">{formatKg(Math.round(r.value * 10) / 10)}</span>}
                onClick={() => open("exercise", { id: r.exerciseId })} />
            ))}
          </div>
        </Section>
      )}

      <button class="ghost" type="button" onClick={() => { paletteOpen.value = true; }}><Icon name="search" /> Buscar exercício, ficha ou dia</button>
    </div>
  );
}
