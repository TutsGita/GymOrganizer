import { Fragment } from "preact";
import { useState } from "preact/hooks";
import { data, mySessions, myPlans, settings } from "../../data/store.js";
import { open, openSheet, toast } from "../../app/router.js";
import { setNote } from "../../app/actions.js";
import { Icon } from "../../ui/icons.jsx";
import { Empty, Row, Section, Seg, Tile, TopBar } from "../../ui/kit.jsx";
import { LineChart } from "../../ui/charts.jsx";
import { NoteText } from "../../ui/notes.jsx";
import { Clip } from "../../ui/Clip.jsx";
import { catalogVersion, equipmentLabel, exerciseName, getExercise, muscleLabel, videoPage } from "../../catalog/catalog.js";
import { E1RM_MAX_REPS, bestsOf, e1rmEstimate, exerciseTimeline, isBodyweightTimeline, round1 } from "../../domain/records.js";
import { DAY_MS, relativeDay, shortDate } from "../../core/dates.js";
import { formatKg, num0, num1 } from "../../core/numbers.js";
import { Alternatives } from "../coach/Substitutes.jsx";
import { ExerciseGoals } from "../coach/goals.jsx";

const METRICS = [["best1rm", "1RM"], ["maxWeight", "Carga"], ["volume", "Volume"]];
// Exercício sem carga (peso 0): o gráfico é de repetições.
const REP_METRICS = [["maxReps", "Melhor série"], ["totalReps", "Reps no treino"]];
const isRepMetric = (metric) => metric === "maxReps" || metric === "totalReps";
const PERIODS = [["90", "3 m"], ["180", "6 m"], ["all", "Tudo"]];

// Valor de recorde com data, ou traço quando ainda não há (1RM só de séries longas, carga de exercício sem carga).
function Best({ label, best, text }) {
  return <div><span class="small muted">{label}</span><strong class="num">{best ? text(best.value) : "—"}</strong><span class="small faint">{best ? shortDate(best.time) : "sem registro"}</span></div>;
}

function Summary({ id, timeline }) {
  const bodyweight = isBodyweightTimeline(timeline);
  const [chosen, setMetric] = useState(null);
  const metric = chosen || (bodyweight ? "maxReps" : "best1rm");
  const [period, setPeriod] = useState("all");
  const since = period === "all" ? -Infinity : Date.now() - Number(period) * DAY_MS;
  // 1RM: só sessões com série de até 12 reps; carga: só sessões com carga.
  const rows = timeline.filter((r) => r.time >= since && (isRepMetric(metric) || r[metric] > 0));
  const points = rows.map((r) => ({ x: r.time, y: round1(r[metric]) }));
  const best = bestsOf(timeline);
  const repsUnit = isRepMetric(metric);
  const recIndex = points.length ? points.reduce((bi, p, i) => (p.y > points[bi].y ? i : bi), 0) : -1;
  const first = rows[0], last = rows.at(-1);
  const gain = first && last && rows.length > 1 ? last[metric] - first[metric] : null;
  const weeks = first && last ? Math.max(1, Math.round((last.time - first.time) / (7 * DAY_MS))) : 0;
  const note = settings.value.exerciseNotes?.[id];
  return (
    <>
      {timeline.length ? (
        <>
          {best[metric] && <p class="hero-line"><strong>{repsUnit ? `${num0(best[metric].value)} reps` : metric === "volume" ? `${num0(best[metric].value)} kg` : formatKg(round1(best[metric].value))}</strong>
            {gain !== null && <span class={`small num ${gain > 0 ? "up" : "muted"}`}>{gain > 0 ? "+" : gain < 0 ? "−" : ""}{num1(Math.abs(gain))} {repsUnit ? "reps" : "kg"} em {weeks} {weeks === 1 ? "semana" : "semanas"}</span>}</p>}
          <Seg label="Métrica" value={metric} onChange={setMetric} options={bodyweight ? REP_METRICS : [...METRICS, ["maxReps", "Reps"]]} />
          <LineChart points={points} recordIndex={recIndex} unit={repsUnit ? "reps" : "kg"} fmt={metric === "volume" || repsUnit ? num0 : num1}
            empty={metric === "best1rm" && timeline.length > 1 ? `O 1RM estimado usa séries de até ${E1RM_MAX_REPS} repetições. Registre mais sessões assim para ver o gráfico.` : undefined} />
          <Seg label="Período" value={period} onChange={setPeriod} options={PERIODS} />
          {bodyweight ? (
            <div class="stats two">
              <Best label="Mais repetições" best={best.maxReps} text={(v) => `${v} reps`} />
              <Best label="Reps num treino" best={best.totalReps} text={(v) => `${num0(v)} reps`} />
            </div>
          ) : (
            <div class="stats two">
              <Best label="Maior carga" best={best.maxWeight} text={formatKg} />
              <Best label="Melhor 1RM" best={best.best1rm} text={(v) => formatKg(round1(v))} />
              <Best label="Maior volume" best={best.volume} text={(v) => `${num0(v)} kg`} />
              <Best label="Mais repetições" best={best.maxReps} text={(v) => String(v)} />
            </div>
          )}
          {!bodyweight && !best.best1rm && <p class="small muted">Sem 1RM estimado: todas as séries passaram de {E1RM_MAX_REPS} repetições, e aí a conta fica imprecisa.</p>}
        </>
      ) : <Empty text="Você ainda não registrou este exercício. Os gráficos e recordes aparecem depois do primeiro treino." />}
      <ExerciseGoals exerciseId={id} bodyweight={bodyweight} />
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

// Resumo da sessão no histórico do exercício: 1RM (ou estimativa fraca com "~") ou reps se for sem carga.
function rowMeta(row) {
  if (row.bodyweight) return `${row.maxReps} reps na melhor série · ${row.totalReps} no total`;
  if (row.best1rm > 0) return `1RM ${formatKg(round1(row.best1rm))}`;
  return row.weak1rm > 0 ? `1RM ~${formatKg(round1(row.weak1rm))}` : `${formatKg(row.maxWeight)} × ${row.maxReps}`;
}

function setEstimate(s) {
  if (s.kind === "warmup" || !(Number(s.weight) > 0)) return "";
  const est = e1rmEstimate(s.weight, s.reps);
  return est.value > 0 ? `1RM ${est.weak ? "~" : ""}${num1(est.value)}` : "";
}

function HistoryTab({ timeline }) {
  if (!timeline.length) return <Empty text="Nenhuma sessão com este exercício." />;
  const weak = timeline.some((row) => row.sets.some((s) => Number(s.weight) > 0 && Number(s.reps) > E1RM_MAX_REPS));
  return [...[...timeline].reverse().map((row) => (
    <button type="button" class="group hist-card" key={row.session.id} onClick={() => open("session", { id: row.session.id })}>
      <div class="row" style="min-height:44px"><div class="body"><h3>{row.session.name}</h3><div class="small muted">{relativeDay(row.time)} · {rowMeta(row)}</div></div><Icon name="right" class="chev" /></div>
      <div class="hsets" style="padding:0 16px 12px">
        {allSets(row.session, row.exerciseId).map((s, i) => (
          <Fragment key={i}>
            <span class={`k ${s.kind === "warmup" ? "A" : s.kind === "drop" ? "D" : s.kind === "failure" ? "F" : ""}`}>{s.kind === "warmup" ? "A" : s.kind === "drop" ? "D" : s.kind === "failure" ? "F" : i + 1}</span>
            <span>{Number(s.weight) > 0 ? `${formatKg(Number(s.weight))} × ${s.reps}` : `${s.reps} reps`}{s.rpe ? <span class="muted small"> · RPE {num1(s.rpe)}</span> : null}</span>
            <span class="muted small">{setEstimate(s)}</span>
          </Fragment>
        ))}
      </div>
    </button>
  )), weak && <p class="small muted" key="weak">"~" marca estimativa fraca: séries com mais de {E1RM_MAX_REPS} repetições não entram nos recordes de 1RM.</p>];
}
const allSets = (session, id) => (session.records || []).filter((r) => r.id === id).flatMap((r) => r.sets || []);

function HowTo({ item }) {
  const steps = (item?.instructions || []).map((s) => s.trim()).filter(Boolean);
  return (
    <>
      {steps.length ? <ol class="steps">{steps.map((s, i) => <li key={i}>{s}</li>)}</ol> : <p class="small muted">Sem instruções para este exercício.</p>}
      {item?.machineTranslated && <p class="small faint">Instruções traduzidas automaticamente para português.</p>}
      {item?.credit && <p class="small faint">Texto: {item.credit.author} / wger · {item.credit.license}</p>}
      {item?.imageCredits?.map((c, i) => <p key={i} class="small faint">{item.clip && i === 0 ? "Vídeo e imagem" : item.drawing ? "Desenho" : "Imagem"}: {c.author} · {c.license} · {c.edit}</p>)}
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
  const name = exerciseName(id, timeline.at(-1)?.session.records.find((r) => r.id === id)?.name);
  const outside = item?.clip ? null : videoPage(item?.video); // sem vídeo no app: link para a página da obra
  const primary = item?.primaryMuscles || [];
  const secondary = (item?.secondaryMuscles || []).filter((m) => !primary.includes(m));
  return (
    <div class="view ex-page">
      <TopBar title={name} />
      <Clip id={id} name={name} />
      <div class="section">
        <div class="chips">
          {primary.map((m) => <span class="chip static on" key={m}>{muscleLabel(m)}</span>)}
          {secondary.map((m) => <span class="chip static" key={m}>{muscleLabel(m)}</span>)}
          {item?.equipment && <span class="chip static">{equipmentLabel(item.equipment)}</span>}
        </div>
        {outside && <a class="ghost" href={outside}><Icon name="video" /> Ver vídeo na internet</a>}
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
