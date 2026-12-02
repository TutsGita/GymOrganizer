import { useEffect } from "preact/hooks";
import { activeProfile, myMeasurements, myPlans, mySessions, myWellness, settings, data } from "../../data/store.js";
import { open, openIn, openSheet, paletteOpen } from "../../app/router.js";
import { addWater, syncMesocycles, waterTotal } from "../../app/actions.js";
import { Icon } from "../../ui/icons.jsx";
import { Row, Section, Tile, TopBar } from "../../ui/kit.jsx";
import { localDate, longDate, relativeDay } from "../../core/dates.js";
import { formatKg, num1, plural } from "../../core/numbers.js";
import { slotLabel } from "../../domain/programs.js";
import { weekDots, sortDesc, sessionTime } from "../../domain/stats.js";
import { exerciseName } from "../../catalog/catalog.js";
import { RECORD_LABELS, recordsBroken } from "../../domain/records.js";
import { WeightSheet } from "../profile/WeightSheet.jsx";
import { HealthTodayCard } from "../health/HomeCard.jsx";
import { CoachCard } from "../coach/CoachCard.jsx";
import { RecoveryStrip } from "../coach/Recovery.jsx";
import { activeMesocycles, refreshClock } from "../coach/state.js";
import { mesoOf, nextWorkout, startNext } from "./next.js";
import "../coach/coach.css";

export { nextWorkout };

const LETTERS = ["S", "T", "Q", "Q", "S", "S", "D"];

function recentRecords(sessions) {
  const sorted = sortDesc(sessions);
  const out = [];
  for (let i = 0; i < sorted.length && out.length < 3 && i < 12; i++) {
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

function NextCard({ next, sessions, now }) {
  // Sem rotina, mas com mesociclo ativo: o próximo treino é a ficha periodizada.
  const lone = !next?.plan && activeMesocycles.value[0];
  const plan = next?.plan || (lone && data.value.plans.find((p) => p.id === lone.planId)) || null;
  if (!plan) {
    return (
      <section class="next">
        <h2>{myPlans.value.length ? "Escolha um treino" : "Monte sua primeira ficha"}</h2>
        <p class="small muted">{myPlans.value.length ? "Crie uma rotina para o app sugerir a próxima ficha." : "Escolha os exercícios, as séries e as cargas. O resto o app acompanha."}</p>
        <button class="btn primary wide" type="button" onClick={() => (myPlans.value.length ? openIn("train", "train") : openIn("train", "plan-edit", {}))}>
          <Icon name={myPlans.value.length ? "dumbbell" : "plus"} /> {myPlans.value.length ? "Ver fichas" : "Criar ficha"}
        </button>
      </section>
    );
  }
  const meso = mesoOf(plan);
  const week = meso?.weekPlan?.[meso.currentWeek - 1];
  const last = lastOf(sessions, plan);
  return (
    <section class="next">
      <div class="section-head"><span class="label">Próximo treino{next?.program ? ` · ${next.program.name}` : " · Mesociclo"}</span>{next?.program && <span class="tag">{slotLabel(next.program.mode, next.index)}</span>}</div>
      <div>
        <h2>{plan.name}</h2>
        {meso && (
          <button type="button" class="co-meso-line" style="min-height:44px" onClick={() => open("mesocycle", { id: meso.id })}>
            <Icon name="cycle" /><span><strong>Semana {meso.currentWeek} de {meso.weeks}</strong>{week ? ` · ${week.label}` : ""}</span><Icon name="right" class="chev" />
          </button>
        )}
        <p class="small muted">{plural(plan.exercises.length, "exercício", "exercícios")}{last ? ` · última vez ${relativeDay(sessionTime(last), now)}` : ""}</p>
      </div>
      <div class="exlist small muted">{plan.exercises.slice(0, 4).map((e, i) => <span key={i}>{e.sets} × {exerciseName(e.id)}</span>)}{plan.exercises.length > 4 && <span>e mais {plan.exercises.length - 4}</span>}</div>
      <button class="btn primary wide" type="button" onClick={() => startNext(next?.plan ? next : { plan, program: null })}><Icon name="play" /> {meso ? `Iniciar semana ${meso.currentWeek}` : "Iniciar treino"}</button>
      <button class="ghost" type="button" onClick={() => openIn("train", "train")}>Escolher outra ficha</button>
    </section>
  );
}

export function HomeScreen() {
  useEffect(() => { refreshClock(); syncMesocycles().catch(() => {}); }, []);
  const now = Date.now();
  const sessions = mySessions.value;
  const next = nextWorkout();
  const dots = weekDots(sessions, now);
  const trained = dots.filter((d) => d.trained).length;
  const goal = activeProfile.value?.trainingHabits?.weeklyGoal || settings.value.weeklyGoal || 3;
  const today = localDate(now);
  const weight = myMeasurements.value.find((m) => m.date === today && m.weight);
  const wellness = myWellness.value;
  const water = waterTotal(wellness.water?.[today]);
  const waterGoal = wellness.waterTargets?.[today] || wellness.waterGoal || 2000;
  const note = settings.value.dayNotes?.[today];
  const records = recentRecords(sessions);
  const showWater = settings.value.modules?.water !== false;

  return (
    <div class="view">
      <TopBar root title={<span class="hello"><span class="small muted">{longDate(now)}</span><span>Olá, {activeProfile.value?.name || "você"}</span></span>} />

      <NextCard next={next} sessions={sessions} now={now} />
      <HealthTodayCard />
      <CoachCard />
      <RecoveryStrip />

      <Section label="Semana" end={<span class="small muted num">{trained} de {goal}</span>}>
        <div class="week">
          {dots.map((d, i) => (
            <button type="button" key={d.key} class={`d${d.today ? " today" : ""}`} onClick={() => open("day", { day: d.key })} aria-label={`${d.key}${d.trained ? ", treinou" : ""}`}>
              <span class="small muted">{LETTERS[i]}</span><span class={`dot${d.trained ? " on" : ""}`} />
            </button>
          ))}
        </div>
      </Section>

      <Section label="Hoje">
        <div class="group">
          <Row lead={<Tile icon="scale" />} title={weight ? formatKg(weight.weight) : "Registrar peso"} meta={weight ? "Peso de hoje" : "Manual ou pela balança"}
            onClick={() => openSheet((close) => <WeightSheet onDone={close} />, "Registrar peso")} />
          {showWater && <div class="row">
            <Tile icon="drop" />
            <div class="body"><h3 class="num">{num1(water / 1000)} L <span class="small muted">de {num1(waterGoal / 1000)} L</span></h3>
              <div class="meter"><i style={`width:${Math.min(100, (water / waterGoal) * 100)}%`} /></div></div>
            <button class="btn sm" type="button" onClick={() => addWater(250)}>+250 ml</button>
          </div>}
          <Row lead={<Tile icon="note" />} title={note ? note.split("\n")[0] : "Nota do dia"} meta={note ? "Toque para abrir o dia" : "Escreva como foi o dia"} onClick={() => open("day", { day: today })} />
        </div>
      </Section>

      {records.length > 0 && (
        <Section label="Recordes recentes">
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
