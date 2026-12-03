// Página do mesociclo: linha do tempo das semanas, alvos da semana atual, avançar/voltar, iniciar e encerrar.
import { useEffect, useState } from "preact/hooks";
import { activeWorkout, data, mySessions } from "../../data/store.js";
import { confirm, open, toast, workoutOpen } from "../../app/router.js";
import { endMesocycle, startMesoWeek, stepMesoWeek, syncMesocycles } from "../../app/actions.js";
import { exerciseName } from "../../catalog/catalog.js";
import { formatDateBR, localDateOf } from "../../domain/calendar.js";
import { describeWeek, detectWeek, isProgramMeso, mesoPart, weekTargets } from "../../domain/periodization.js";
import { formatKg } from "../../core/numbers.js";
import { Icon } from "../../ui/icons.jsx";
import { Empty, Row, Section, Thumb, Tile, TopBar } from "../../ui/kit.jsx";
import { mesoNextDay, modelLabel, targetText } from "./logic.js";
import { openPeriodize } from "./PeriodizeSheet.jsx";
import "./coach.css";

function Timeline({ meso }) {
  const done = meso.status !== "active";
  return (
    <>
      <ol class="co-weeks" style={`--n:${meso.weeks}`} aria-label="Semanas do mesociclo">
        {meso.weekPlan.map((week) => {
          const current = !done && week.week === meso.currentWeek;
          const past = done || week.week < meso.currentWeek;
          return (
            <li key={week.week} class={`${past ? "past" : ""}${week.deload ? " deload" : ""}`} aria-current={current ? "step" : undefined}>
              <span aria-hidden="true">{week.week}</span>
              <span class="sr-only">Semana {week.week}, {week.label}{current ? ", atual" : past ? ", feita" : ""}</span>
            </li>
          );
        })}
      </ol>
      <div class="co-week-key small muted" aria-hidden="true">
        {!done && <span><i class="now" />Atual</span>}
        <span><i class="past" />{done ? "Feitas" : "Anteriores"}</span>
        <span><i class="deload" />Deload</span>
      </div>
    </>
  );
}

export function MesocyclePage({ id }) {
  const meso = (data.value.mesocycles || []).find((m) => m.id === id) || null;
  const sessions = mySessions.value;
  const [day, setDay] = useState(() => (meso ? mesoNextDay(meso, sessions) : 0));
  const [partId, setPartId] = useState(null);
  useEffect(() => { syncMesocycles().catch(() => {}); }, []);
  if (!meso) return <div class="view"><TopBar title="Mesociclo" /><Empty text="Este mesociclo não existe mais." /></div>;

  // Rotina inteira: escolhe uma das fichas para ver os alvos e iniciar.
  const isProgram = isProgramMeso(meso);
  const programPlans = isProgram ? meso.planIds.map((pid) => data.value.plans.find((p) => p.id === pid)).filter(Boolean) : [];
  const planId = isProgram ? (programPlans.some((p) => p.id === partId) ? partId : programPlans[0]?.id) : meso.planId;
  const part = (planId && mesoPart(meso, planId)) || meso;
  const plan = data.value.plans.find((p) => p.id === planId) || null;
  const program = isProgram ? data.value.programs.find((p) => p.id === meso.programId) : null;
  const active = meso.status === "active";
  const week = meso.weekPlan[meso.currentWeek - 1];
  const days = week.days.length > 1 ? week.days : null;
  const dayIndex = days ? Math.min(day, days.length - 1) : 0;
  const targets = weekTargets(part, meso.currentWeek, dayIndex);
  const found = detectWeek(meso, sessions);
  const [, ...details] = describeWeek(meso, meso.currentWeek).split(" · ");
  const name = isProgram ? (program?.name || meso.planName) : plan?.name || meso.planName;
  const unit = isProgram ? "da rotina" : "desta ficha";

  const end = () => confirm({
    title: `Encerrar o mesociclo de ${name}?`,
    text: "Os treinos feitos continuam no histórico e a ficha original não muda.",
    action: "Encerrar mesociclo", danger: true,
    onConfirm: async () => { await endMesocycle(meso); toast("Mesociclo encerrado"); }
  });
  const step = async (delta) => {
    const next = await stepMesoWeek(meso, delta);
    toast(`Semana ${next.currentWeek} de ${next.weeks}`);
  };

  return (
    <div class="view">
      <TopBar title={name} />
      <p class="small muted">{isProgram ? "Rotina inteira · " : ""}{modelLabel(meso.model)} · {meso.weeks} semanas · desde {formatDateBR(meso.startDate)}</p>

      <section class="section" aria-labelledby="meso-week">
        <Timeline meso={meso} />
        {active ? (
          <div>
            <h2 id="meso-week">Semana {meso.currentWeek} de {meso.weeks}</h2>
            <p class="small muted">{details.join(" · ")}</p>
            <p class="small muted">{found.sessionsThisWeek ? `${found.sessionsThisWeek} ${found.sessionsThisWeek === 1 ? "treino" : "treinos"} ${unit} nesta semana` : `Nenhum treino ${unit} nesta semana`}</p>
          </div>
        ) : (
          <div>
            <h2 id="meso-week">Mesociclo encerrado</h2>
            <p class="small muted">{meso.finishedAt ? `Em ${formatDateBR(localDateOf(meso.finishedAt))}. ` : ""}Os treinos continuam no histórico.</p>
          </div>
        )}
      </section>

      {active && !plan && <p class="note warn small"><Icon name="alert" /> {isProgram ? "As fichas desta rotina foram excluídas." : "A ficha deste mesociclo foi excluída."} Encerre o mesociclo ou crie a ficha de novo.</p>}

      {active && plan && (
        <>
          {isProgram && programPlans.length > 1 && (
            <div class="section" role="radiogroup" aria-labelledby="meso-plan">
              <h3 class="label" id="meso-plan">Ficha</h3>
              <div class="chips co-chips">
                {programPlans.map((p) => <button type="button" role="radio" class="chip" key={p.id} aria-checked={p.id === planId} onClick={() => setPartId(p.id)}>{p.name}</button>)}
              </div>
            </div>
          )}
          {days && (
            <div class="section" role="radiogroup" aria-labelledby="meso-day">
              <h3 class="label" id="meso-day">Treino do dia</h3>
              <div class="chips co-chips">
                {days.map((d, i) => <button type="button" role="radio" class="chip" key={d.label} aria-checked={dayIndex === i} onClick={() => setDay(i)}>{d.label} {d.repsMin}–{d.repsMax}</button>)}
              </div>
            </div>
          )}
          <Section label={week.deload ? "Alvos da semana de deload" : "Alvos da semana"}>
            <div class="group">
              {targets.map((t) => (
                <Row key={`${t.exerciseId}-${t.index}`} lead={<Thumb id={t.exerciseId} />} title={exerciseName(t.exerciseId)}
                  meta={`${targetText(t, formatKg)}${t.weight === null ? " · sem carga de referência" : ""}`}
                  end={t.weight !== null ? <span class="num">~{Math.round(t.pct * 100)}%</span> : undefined}
                  onClick={() => open("exercise", { id: t.exerciseId })} />
              ))}
            </div>
            {plan.exercises.some((e) => !part.exercises.some((m) => m.exerciseId === e.id)) && <p class="small muted">Exercícios adicionados à ficha depois de periodizar entram como estão.</p>}
          </Section>
          {activeWorkout.value
            ? <button type="button" class="btn primary wide" onClick={() => { workoutOpen.value = true; }}><Icon name="play" /> Retomar treino em andamento</button>
            : <button type="button" class="btn primary wide" onClick={() => startMesoWeek(meso, { day: dayIndex, planId })}><Icon name="play" /> Iniciar {isProgram ? `${plan.name} · ` : ""}semana {meso.currentWeek}{days ? ` · ${days[dayIndex].label}` : ""}</button>}
          <div class="co-weeknav">
            <button type="button" class="btn" disabled={meso.currentWeek <= 1} onClick={() => step(-1)}><Icon name="back" /> Semana anterior</button>
            <button type="button" class="btn" disabled={meso.currentWeek >= meso.weeks} onClick={() => step(1)}>Próxima semana <Icon name="right" /></button>
          </div>
          <p class="small muted">A semana avança sozinha quando você treina {isProgram ? "alguma ficha da rotina" : "esta ficha"} numa semana e a seguinte começa.{isProgram && days ? " O treino do dia segue a ordem dos treinos da rotina na semana." : ""}</p>
        </>
      )}

      <div class="group">
        {plan && <Row lead={<Tile icon="list" />} title="Ficha original" meta={plan.name} onClick={() => open("plan", { id: plan.id })} />}
        {!active && (isProgram ? program : plan) && <Row lead={<Tile icon="cycle" tone="accent" />} title="Periodizar de novo" meta="Novo mesociclo a partir das cargas atuais" onClick={() => openPeriodize(isProgram ? program : plan)} />}
        {active && <Row lead={<Tile icon="x" />} title={<span class="danger">Encerrar mesociclo</span>} onClick={end} chevron={false} />}
      </div>
    </div>
  );
}
