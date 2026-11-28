import { activeProfile, myMeasurements, myPlans, myPrograms, mySessions, myWellness, settings, data } from "../../data/store.js";
import { open, openIn, openSheet, paletteOpen } from "../../app/router.js";
import { addWater, startPlan, waterTotal } from "../../app/actions.js";
import { Icon } from "../../ui/icons.jsx";
import { Row, Section, Tile, TopBar } from "../../ui/kit.jsx";
import { localDate, longDate, relativeDay } from "../../core/dates.js";
import { formatKg, num1, plural } from "../../core/numbers.js";
import { nextSlot, resolvePlan, slotLabel } from "../../domain/programs.js";
import { weekDots, sortDesc, sessionTime } from "../../domain/stats.js";
import { exerciseName } from "../../catalog/catalog.js";
import { RECORD_LABELS, recordsBroken } from "../../domain/records.js";
import { WeightSheet } from "../profile/WeightSheet.jsx";

const LETTERS = ["S", "T", "Q", "Q", "S", "S", "D"];

export function nextWorkout() {
  for (const program of myPrograms.value) {
    const index = nextSlot(program);
    const plan = resolvePlan(data.value.plans, program.slots?.[index], program.profileId);
    return { program, index, plan };
  }
  return null;
}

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

export function HomeScreen() {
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
  const lastOf = (plan) => plan && sortDesc(sessions).find((s) => s.name === plan.name);
  const showWater = settings.value.modules?.water !== false;

  return (
    <div class="view">
      <TopBar root title={<span class="hello"><span class="small muted">{longDate(now)}</span><span>Olá, {activeProfile.value?.name || "você"}</span></span>} />

      {next?.plan ? (
        <section class="next">
          <div class="section-head"><span class="label">Próximo treino · {next.program.name}</span><span class="tag">{slotLabel(next.program.mode, next.index)}</span></div>
          <div>
            <h2>{next.plan.name}</h2>
            <p class="small muted">{plural(next.plan.exercises.length, "exercício", "exercícios")}{lastOf(next.plan) ? ` · última vez ${relativeDay(sessionTime(lastOf(next.plan)), now)}` : ""}</p>
          </div>
          <div class="exlist small muted">{next.plan.exercises.slice(0, 4).map((e, i) => <span key={i}>{e.sets} × {exerciseName(e.id)}</span>)}{next.plan.exercises.length > 4 && <span>e mais {next.plan.exercises.length - 4}</span>}</div>
          <button class="btn primary wide" type="button" onClick={() => startPlan(next.plan, { id: next.program.id, mode: next.program.mode, index: next.index, slots: [...next.program.slots] })}><Icon name="play" /> Iniciar treino</button>
          <button class="ghost" type="button" onClick={() => openIn("train", "train")}>Escolher outra ficha</button>
        </section>
      ) : (
        <section class="next">
          <h2>{myPlans.value.length ? "Escolha um treino" : "Monte sua primeira ficha"}</h2>
          <p class="small muted">{myPlans.value.length ? "Crie uma rotina para o app sugerir a próxima ficha." : "Escolha os exercícios, as séries e as cargas. O resto o app acompanha."}</p>
          <button class="btn primary wide" type="button" onClick={() => (myPlans.value.length ? openIn("train", "train") : openIn("train", "plan-edit", {}))}>
            <Icon name={myPlans.value.length ? "dumbbell" : "plus"} /> {myPlans.value.length ? "Ver fichas" : "Criar ficha"}
          </button>
        </section>
      )}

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
