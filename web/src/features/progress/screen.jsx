// Aba Progresso: Resumo (números, músculos, frequência, recordes), Treinos (histórico), Corpo e Fotos.
import { signal } from "@preact/signals";
import { activeProfileId, mySessions } from "../../data/store.js";
import { open } from "../../app/router.js";
import { Icon } from "../../ui/icons.jsx";
import { Row, Section, Stats, Thumb, Tile, TopBar } from "../../ui/kit.jsx";
import { BarChart, Heatmap } from "../../ui/charts.jsx";
import { duration, relativeDay, shortDate, startOfWeek } from "../../core/dates.js";
import { formatKg, num0, plural } from "../../core/numbers.js";
import { catalogVersion, exerciseName, exercisePhoto, getExercise } from "../../catalog/catalog.js";
import { RECORD_LABELS, exerciseTimeline, recordsBroken, round1, sessionVolume } from "../../domain/records.js";
import { heatmap, sessionTime, sortDesc, weekStreak, weeklyVolume } from "../../domain/stats.js";
import { monthReport } from "../../domain/report.js";
import { activityTime, myActivities } from "../activities/logic.js";
import { BodyPage } from "../body/screen.jsx";
import { PhotosPage } from "../body/photos.jsx";
import { GoalsSection } from "../coach/goals.jsx";
import { HistoryList } from "../history/screen.jsx";
import { MuscleMapCard } from "../profile/MuscleMapCard.jsx";
import "./progress.css";

// Seção escolhida; sobrevive à troca de aba e à volta de uma página empilhada.
export const progressView = signal("summary");
const VIEWS = [["summary", "Resumo"], ["workouts", "Treinos"], ["body", "Corpo"], ["photos", "Fotos"]];
const show = (view) => { progressView.value = view; globalThis.scrollTo?.(0, 0); };

function bestLifts(sessions) {
  const ids = [...new Set(sessions.flatMap((s) => (s.records || []).map((r) => r.id)))];
  return ids.map((id) => {
    const timeline = exerciseTimeline(sessions, id);
    const best = timeline.reduce((b, r) => (!b || r.best1rm > b.best1rm ? r : b), null);
    return best && { id, value: best.best1rm, time: best.time, weight: best.maxWeight };
  }).filter(Boolean).sort((a, b) => b.value - a.value).slice(0, 6);
}

// Recordes de carga e 1RM batidos nesta semana (no máximo 3, um por exercício).
function weekRecords(sessions, now) {
  const from = startOfWeek(now);
  const sorted = sortDesc(sessions);
  const out = [];
  for (let i = 0; i < sorted.length && out.length < 3; i++) {
    if (sessionTime(sorted[i]) < from) break;
    for (const r of recordsBroken(sorted[i], sorted.slice(i + 1))) {
      if (r.kind !== "maxWeight" && r.kind !== "best1rm") continue;
      if (out.some((o) => o.exerciseId === r.exerciseId)) continue;
      out.push({ ...r, session: sorted[i] });
      if (out.length >= 3) break;
    }
  }
  return out;
}

function LastWorkouts({ sessions, now }) {
  const last = sortDesc(sessions).slice(0, 3);
  if (!last.length) return null;
  return (
    <Section label="Últimos treinos" end={<button type="button" class="ghost" onClick={() => show("workouts")}>Ver todos</button>}>
      <div class="group">
        {last.map((s) => {
          const cover = (s.records || []).find((r) => exercisePhoto(r.id)) || s.records?.[0];
          return <Row key={s.id} lead={cover ? <Thumb id={cover.id} /> : <Tile icon="dumbbell" />} title={s.name}
            meta={<span class="num">{relativeDay(sessionTime(s), now)} · {duration(s.seconds)} · {num0(sessionVolume(s))} kg</span>}
            end={s.prs ? <Icon name="trophy" class="record-ic" /> : undefined} onClick={() => open("session", { id: s.id })} />;
        })}
      </div>
    </Section>
  );
}

function Summary({ now }) {
  const sessions = mySessions.value;
  const today = new Date(now);
  const month = monthReport({ sessions }, { year: today.getFullYear(), month: today.getMonth() + 1 });
  const map = heatmap([...sessions, ...myActivities.value.map((a) => ({ ended: activityTime(a) }))], { weeks: 16 });
  const weeks = weeklyVolume(sessions, { weeks: 8, now }).map((w) => ({ y: w.volume, label: shortDate(w.from).split(" ")[0], tip: `semana de ${shortDate(w.from)}` }));
  const lifts = bestLifts(sessions);
  const records = weekRecords(sessions, now);
  return (
    <>
      <Stats items={[
        ["Treinos no mês", num0(month.sessions), month.previous.sessions ? `${month.previous.sessions} no anterior` : undefined],
        ["Volume", `${num0(month.volume)} kg`, "no mês"],
        ["Sequência", `${weekStreak(sessions, now)} sem.`]
      ]} />
      <MuscleMapCard sessions={sessions} profileId={activeProfileId.value} lookup={getExercise} now={now} />
      <LastWorkouts sessions={sessions} now={now} />
      {records.length > 0 && (
        <Section label="Recordes da semana">
          <div class="group">
            {records.map((r) => (
              <Row key={r.exerciseId} lead={<Tile icon="trophy" tone="record" />} title={exerciseName(r.exerciseId)}
                meta={`${RECORD_LABELS[r.kind]} · ${relativeDay(sessionTime(r.session), now)}`} end={<span class="num">{formatKg(round1(r.value))}</span>}
                onClick={() => open("exercise", { id: r.exerciseId })} />
            ))}
          </div>
        </Section>
      )}
      <Section label="Frequência" end={<span class="small muted num">{plural(map.total, "registro", "registros")} em 16 semanas</span>}>
        <Heatmap cells={map.cells} onDay={(day) => open("day", { day })} />
      </Section>
      <Section label="Volume por semana">
        <div class="card">{sessions.length ? <BarChart bars={weeks} /> : <p class="small muted">Os quilos levantados por semana aparecem aqui depois do primeiro treino.</p>}</div>
      </Section>
      {lifts.length > 0 && (
        <Section label="Melhores 1RM estimados">
          <div class="group">{lifts.map((l) => <Row key={l.id} lead={<Thumb id={l.id} />} title={exerciseName(l.id)} meta={`Carga máxima ${formatKg(l.weight)}`} end={<span class="num">{formatKg(round1(l.value))}</span>} onClick={() => open("exercise", { id: l.id })} />)}</div>
        </Section>
      )}
      <GoalsSection />
      <Section label="Mais">
        <div class="group">
          <Row lead={<Tile icon="chart" />} title="Relatório do mês" meta="Treinos, força, peso, sono e doses, com imagem para enviar" onClick={() => open("report", {})} />
          <Row lead={<Tile icon="run" />} title="Corridas e pedais" meta="Corrida, pedal, caminhada e outras atividades" onClick={() => open("activities")} />
          <Row lead={<Tile icon="trophy" />} title="Conquistas e missões" meta="Medalhas, nível e missões da semana" onClick={() => open("achievements")} />
        </div>
      </Section>
    </>
  );
}

export function ProgressScreen({ now = Date.now() }) {
  catalogVersion.value;
  const view = progressView.value;
  return (
    <div class="view">
      <TopBar root title="Progresso" />
      <div class="tabs" role="group" aria-label="Seção do progresso">
        {VIEWS.map(([key, label]) => <button type="button" key={key} aria-pressed={view === key} onClick={() => show(key)}>{label}</button>)}
      </div>
      {view === "summary" && <Summary now={now} />}
      {view === "workouts" && <HistoryList />}
      {view === "body" && <BodyPage embedded now={now} />}
      {view === "photos" && <PhotosPage embedded />}
    </div>
  );
}
