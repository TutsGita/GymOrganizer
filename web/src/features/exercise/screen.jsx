import { Fragment } from "preact";
import { useState } from "preact/hooks";
import { data, mySessions, myPlans, settings } from "../../data/store.js";
import { open, openSheet, toast } from "../../app/router.js";
import { setNote } from "../../app/actions.js";
import { Icon } from "../../ui/icons.jsx";
import { Empty, Row, Section, Seg, Tile, TopBar } from "../../ui/kit.jsx";
import { LineChart } from "../../ui/charts.jsx";
import { NoteText } from "../../ui/notes.jsx";
import { catalogVersion, equipmentLabel, exerciseName, getExercise, muscleLabel, photoUrl } from "../../catalog/catalog.js";
import { bestsOf, exerciseTimeline, e1rm, round1 } from "../../domain/records.js";
import { DAY_MS, relativeDay, shortDate } from "../../core/dates.js";
import { formatKg, num0, num1, num2 } from "../../core/numbers.js";
import { Alternatives } from "../coach/Substitutes.jsx";

const METRICS = [["best1rm", "1RM estimado"], ["maxWeight", "Carga máxima"], ["volume", "Volume"]];
const PERIODS = [["90", "3 m"], ["180", "6 m"], ["all", "Tudo"]];

function Summary({ id, timeline }) {
  const [metric, setMetric] = useState("best1rm");
  const [period, setPeriod] = useState("all");
  const since = period === "all" ? -Infinity : Date.now() - Number(period) * DAY_MS;
  const rows = timeline.filter((r) => r.time >= since);
  const points = rows.map((r) => ({ x: r.time, y: round1(r[metric]) }));
  const best = bestsOf(timeline);
  const recIndex = points.length ? points.reduce((bi, p, i) => (p.y > points[bi].y ? i : bi), 0) : -1;
  const first = rows[0], last = rows.at(-1);
  const gain = first && last && rows.length > 1 ? last[metric] - first[metric] : null;
  const weeks = first && last ? Math.max(1, Math.round((last.time - first.time) / (7 * DAY_MS))) : 0;
  const note = settings.value.exerciseNotes?.[id];
  return (
    <>
      {timeline.length ? (
        <>
          <p class="small muted">{best.maxWeight ? `Recorde ${formatKg(best.maxWeight.value)}` : ""}{gain !== null ? ` · ${gain >= 0 ? "+" : ""}${num1(gain)} ${metric === "volume" ? "kg de volume" : "kg"} em ${weeks} ${weeks === 1 ? "semana" : "semanas"}` : ""}</p>
          <Seg label="Métrica" value={metric} onChange={setMetric} options={METRICS} />
          <LineChart points={points} recordIndex={recIndex} fmt={metric === "volume" ? num0 : num1} />
          <Seg label="Período" value={period} onChange={setPeriod} options={PERIODS} />
          <div class="prgrid">
            <div><span class="small muted">Maior carga</span><strong class="num">{formatKg(best.maxWeight.value)}</strong><span class="small faint">{shortDate(best.maxWeight.time)}</span></div>
            <div><span class="small muted">Melhor 1RM</span><strong class="num">{formatKg(round1(best.best1rm.value))}</strong><span class="small faint">{shortDate(best.best1rm.time)}</span></div>
            <div><span class="small muted">Maior volume</span><strong class="num">{num0(best.volume.value)} kg</strong><span class="small faint">{shortDate(best.volume.time)}</span></div>
            <div><span class="small muted">Mais repetições</span><strong class="num">{best.maxReps.value}</strong><span class="small faint">{shortDate(best.maxReps.time)}</span></div>
          </div>
        </>
      ) : <Empty text="Você ainda não registrou este exercício. Os gráficos e recordes aparecem depois do primeiro treino." />}
      <div class="note">
        <div class="section-head"><span class="label">Nota</span><button class="ghost" type="button" onClick={() => openSheet((close) => <NoteSheet id={id} onDone={close} />, "Nota do exercício")}>{note ? "Editar" : "Escrever"}</button></div>
        {note ? <NoteText text={note} /> : <p class="small muted">Ajustes da máquina, pegada, dicas. A nota aparece fixada no treino.</p>}
      </div>
    </>
  );
}

function NoteSheet({ id, onDone }) {
  const [text, setText] = useState(settings.value.exerciseNotes?.[id] || "");
  return (
    <div class="section">
      <textarea class="field-in" rows={5} maxLength={1000} value={text} placeholder="Use [[Nome do exercício]] para criar um link" onInput={(e) => setText(e.currentTarget.value)} />
      <button class="btn primary wide" type="button" onClick={async () => { await setNote("exerciseNotes", id, text); onDone(); toast("Nota salva"); }}>Salvar nota</button>
    </div>
  );
}

function HistoryTab({ timeline }) {
  if (!timeline.length) return <Empty text="Nenhuma sessão com este exercício." />;
  return [...timeline].reverse().map((row) => (
    <button type="button" class="group hist-card" key={row.session.id} onClick={() => open("session", { id: row.session.id })}>
      <div class="row" style="min-height:44px"><div class="body"><h3>{row.session.name}</h3><div class="small muted">{relativeDay(row.time)} · 1RM {formatKg(round1(row.best1rm))}</div></div><Icon name="right" class="chev" /></div>
      <div class="hsets" style="padding:0 16px 12px">
        {allSets(row.session, row.exerciseId).map((s, i) => (
          <Fragment key={i}>
            <span class={`k ${s.kind === "warmup" ? "A" : s.kind === "drop" ? "D" : s.kind === "failure" ? "F" : ""}`}>{s.kind === "warmup" ? "A" : s.kind === "drop" ? "D" : s.kind === "failure" ? "F" : i + 1}</span>
            <span>{num2(Number(s.weight) || 0)} kg × {s.reps}</span>
            <span class="muted small">{s.kind === "warmup" ? "" : `1RM ${num1(e1rm(Number(s.weight), Number(s.reps)))}`}</span>
          </Fragment>
        ))}
      </div>
    </button>
  ));
}
const allSets = (session, id) => (session.records || []).filter((r) => r.id === id).flatMap((r) => r.sets || []);

function HowTo({ item }) {
  const steps = (item?.instructions || []).map((s) => s.trim()).filter(Boolean);
  return (
    <>
      {steps.length ? <ol class="steps">{steps.map((s, i) => <li key={i}>{s}</li>)}</ol> : <p class="small muted">Sem instruções para este exercício.</p>}
      {item?.machineTranslated && <p class="small faint">Instruções traduzidas automaticamente para português.</p>}
      {item?.credit && <p class="small faint">Texto: {item.credit.author} / wger · {item.credit.license}</p>}
      {item?.imageCredits?.map((c, i) => <p key={i} class="small faint">Imagem: {c.author} · {c.license} · {c.edit}</p>)}
    </>
  );
}

export function ExercisePage({ id }) {
  catalogVersion.value;
  const [tab, setTab] = useState("summary");
  const item = getExercise(id);
  const sessions = mySessions.value;
  const timeline = exerciseTimeline(sessions, id).map((row) => ({ ...row, exerciseId: id }));
  const plans = myPlans.value.filter((p) => p.exercises.some((e) => e.id === id));
  const photo = item?.images?.[0];
  const primary = item?.primaryMuscles || [];
  const secondary = (item?.secondaryMuscles || []).filter((m) => !primary.includes(m));
  return (
    <div class="view">
      <TopBar title={exerciseName(id, timeline.at(-1)?.session.records.find((r) => r.id === id)?.name)} />
      {photo && <img class="hero-photo" src={photoUrl(photo)} alt="" />}
      <div class="section">
        <div class="chips">
          {primary.map((m) => <span class="chip static" key={m} style="color:var(--accent)">{muscleLabel(m)}</span>)}
          {secondary.map((m) => <span class="chip static" key={m}>{muscleLabel(m)}</span>)}
          {item?.equipment && <span class="chip static">{equipmentLabel(item.equipment)}</span>}
        </div>
        {item?.video && <a class="ghost" href={item.video.page || item.video.url}><Icon name="video" /> Ver vídeo</a>}
      </div>
      <div class="tabs" role="tablist">
        {[["summary", "Resumo"], ["history", "Histórico"], ["how", "Como fazer"]].map(([key, label]) => (
          <button type="button" role="tab" key={key} aria-selected={tab === key} onClick={() => setTab(key)}>{label}</button>
        ))}
      </div>
      {tab === "summary" && <Summary id={id} timeline={timeline} />}
      {tab === "history" && <div class="section"><HistoryTab timeline={timeline} /></div>}
      {tab === "how" && <HowTo item={item} />}
      <Alternatives id={id} />
      {(plans.length > 0 || timeline.length > 0) && (
        <Section label="Aparece em">
          <div class="group">
            {plans.map((p) => <Row key={p.id} lead={<Tile icon="list" />} title={p.name} meta="Ficha" onClick={() => open("plan", { id: p.id })} />)}
            {[...timeline].reverse().slice(0, 3).map((r) => <Row key={r.session.id} lead={<Tile icon="calendar" />} title={r.session.name} meta={`Sessão · ${relativeDay(r.time)}`} onClick={() => open("session", { id: r.session.id })} />)}
          </div>
        </Section>
      )}
    </div>
  );
}
