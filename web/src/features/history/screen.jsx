// Histórico: resumo do mês, mapa de frequência, filtros (mês e exercício), lista por semana, sessão e dia.
import { Fragment } from "preact";
import { useState } from "preact/hooks";
import { activeWorkout, data, myMeasurements, mySessions, mySleep, myWellness, settings } from "../../data/store.js";
import { formatDuration, sleepMinutes } from "../../domain/sleep.js";
import { QUALITY_WORDS } from "../health/util.js";
import { back, confirm, open, openIn, openSheet, toast, replace } from "../../app/router.js";
import { savePlan, setNote, startPlan, waterTotal } from "../../app/actions.js";
import { remove, put } from "../../data/store.js";
import { Icon } from "../../ui/icons.jsx";
import { Empty, Row, Section, Stats, Tile, TopBar, Chips, Field } from "../../ui/kit.jsx";
import { Heatmap } from "../../ui/charts.jsx";
import { NoteText } from "../../ui/notes.jsx";
import { exerciseName } from "../../catalog/catalog.js";
import { DAY_MS, duration, fromKey, localDate, longDate, monthLabel, relativeDay, shortDate, startOfWeek } from "../../core/dates.js";
import { formatKg, num0, num1, plural } from "../../core/numbers.js";
import { heatmap, sessionTime, sortDesc } from "../../domain/stats.js";
import { RECORD_LABELS, recordsBroken, sessionVolume, sessionSetCount } from "../../domain/records.js";
import { monthReport } from "../../domain/report.js";
import { WeightSheet } from "../profile/WeightSheet.jsx";
import { openPastSession, openSessionEditor } from "../workout/edit-session.jsx";
import "./history.css";
import { ActivityRow } from "../activities/screen.jsx"; // frente C2: corridas e pedais no Histórico
import { activityDay, activityTime, myActivities } from "../activities/logic.js";

const monthKey = (t) => localDate(t).slice(0, 7);
const dayNoteOf = (day) => settings.value.dayNotes?.[day] || "";
const ddmm = (time) => new Date(time).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" });

// Cartão de sessão. Com filtro de exercício, mostra as séries daquele exercício em vez da lista.
function SessionCard({ session, exerciseId = null, showNote = true }) {
  const records = session.records || [];
  const day = localDate(sessionTime(session));
  const note = showNote ? dayNoteOf(day) : "";
  const focus = exerciseId ? records.filter((r) => r.id === exerciseId) : null;
  return (
    <button type="button" class="group hist-card" onClick={() => open("session", { id: session.id })}>
      <div class="row" style="min-height:48px">
        <div class="body"><h3>{session.name}</h3>
          <div class="small muted num">{relativeDay(sessionTime(session))} · {duration(session.seconds)} · {num0(sessionVolume(session))} kg{session.prs ? ` · ${session.prs} ${session.prs === 1 ? "recorde" : "recordes"}` : ""}</div></div>
        {session.prs ? <Icon name="trophy" class="record-ic" /> : null}
      </div>
      <div class="small muted hist-lines">
        {focus
          ? focus.flatMap((r) => (r.sets || []).filter((s) => s.kind !== "warmup")).map((s, i) => <span key={i} class="num">{Number(s.weight) > 0 ? `${formatKg(Number(s.weight))} × ${s.reps}` : `${s.reps} reps`}{s.rpe ? ` · RPE ${num1(s.rpe)}` : ""}</span>)
          : <>
            {records.slice(0, 3).map((r, i) => <span key={i}>{r.sets.length} × {exerciseName(r.id, r.name)}</span>)}
            {records.length > 3 && <span class="faint">e mais {records.length - 3}</span>}
          </>}
      </div>
      {(note || session.note) && (
        <div class="hist-note small"><Icon name="note" size={16} /><span>{session.note || note}</span></div>
      )}
    </button>
  );
}

// Resumo do mês no topo (monthReport): treinos, volume e tempo, com atalho para o relatório completo.
function MonthSummary({ year, month }) {
  const r = monthReport({ sessions: mySessions.value }, { year, month });
  const today = new Date();
  const current = year === today.getFullYear() && month === today.getMonth() + 1;
  const title = r.label[0].toUpperCase() + r.label.slice(1);
  return (
    <section class="section" aria-labelledby="hist-month">
      <div class="section-head"><h2 class="label" id="hist-month">{title}{current ? " até hoje" : ""}</h2>
        <button type="button" class="ghost" onClick={() => open("report", { year, month })}>Ver relatório</button></div>
      <Stats items={[["Treinos", num0(r.sessions), r.previous.sessions ? `${r.previous.sessions} no mês anterior` : undefined], ["Volume", `${num0(r.volume)} kg`], ["Tempo", duration(r.minutes * 60)]]} />
    </section>
  );
}

// Semanas (segunda a domingo), da mais recente para a mais antiga. C2: as atividades entram na mesma semana.
function byWeek(sessions, activities = []) {
  const items = [...sessions.map((s) => ({ t: sessionTime(s), s })), ...activities.map((a) => ({ t: activityTime(a), a }))].sort((x, y) => y.t - x.t);
  const weeks = [];
  for (const item of items) {
    const start = startOfWeek(item.t);
    let last = weeks.at(-1);
    if (!last || last.start !== start) { last = { start, sessions: [], activities: [], items: [] }; weeks.push(last); }
    if (item.s) last.sessions.push(item.s); else last.activities.push(item.a);
    last.items.push(item);
  }
  return weeks;
}

function weekTitle(start, now = Date.now()) {
  const thisWeek = startOfWeek(now);
  if (start === thisWeek) return "Esta semana";
  if (start === startOfWeek(thisWeek - 3 * DAY_MS)) return "Semana passada";
  const end = start + 6 * DAY_MS;
  return `${shortDate(start)} a ${shortDate(end)}`;
}

function exerciseOptions(sessions) {
  const ids = new Map();
  for (const s of sessions) for (const r of s.records || []) if (!ids.has(r.id)) ids.set(r.id, exerciseName(r.id, r.name));
  return [...ids].sort((a, b) => a[1].localeCompare(b[1], "pt-BR"));
}

const LIMIT = 80;

export function HistoryScreen() {
  const sessions = sortDesc(mySessions.value);
  const [month, setMonth] = useState("all");
  const [exercise, setExercise] = useState("");
  const acts = myActivities.value; // C2: atividades contam no mapa e na lista
  const map = heatmap([...sessions, ...acts.map((a) => ({ ended: activityTime(a) }))], { weeks: 16 });
  const months = [...new Set(sessions.map((s) => monthKey(sessionTime(s))))].slice(0, 12);
  const exercises = exerciseOptions(sessions);
  const byMonth = month === "all" ? sessions : sessions.filter((s) => monthKey(sessionTime(s)) === month);
  const shown = exercise ? byMonth.filter((s) => (s.records || []).some((r) => r.id === exercise)) : byMonth;
  const today = new Date();
  const [sy, sm] = month === "all" ? [today.getFullYear(), today.getMonth() + 1] : month.split("-").map(Number);
  const shownActs = exercise ? [] : month === "all" ? acts : acts.filter((a) => activityDay(a).slice(0, 7) === month);
  const weeks = byWeek(shown.slice(0, LIMIT), shownActs.slice(0, LIMIT));
  const filtered = month !== "all" || exercise;
  const clear = () => { setMonth("all"); setExercise(""); };
  return (
    <div class="view">
      <TopBar root title="Histórico" />
      {sessions.length > 0 && <MonthSummary year={sy} month={sm} />}
      <Section label="Últimas 16 semanas" end={<span class="small muted num">{plural(map.total, "registro", "registros")}</span>}>
        <Heatmap cells={map.cells} onDay={(day) => open("day", { day })} />
      </Section>
      <button type="button" class="btn wide" onClick={() => openPastSession()}><Icon name="plus" /> Registrar treino passado</button>
      <button type="button" class="btn wide" onClick={() => open("activity-edit")}><Icon name="run" /> Registrar corrida ou pedal</button>
      {sessions.length > 0 && (
        <div class="section hist-filters">
          {months.length > 1 && <Chips scroll label="Mês" value={month} onChange={setMonth} options={[["all", "Tudo"], ...months.map((m) => [m, monthLabel(fromKey(m + "-01")).replace(/ de \d+$/, (x) => (m.slice(0, 4) === String(today.getFullYear()) ? "" : x))])]} />}
          {exercises.length > 1 && (
            <Field id="hist-exercise" label="Exercício">
              <select id="hist-exercise" class="field-in" value={exercise} onChange={(e) => setExercise(e.currentTarget.value)}>
                <option value="">Todos os exercícios</option>
                {exercises.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
              </select>
            </Field>
          )}
        </div>
      )}
      {weeks.length ? weeks.map((week) => (
        <section class="section" key={week.start} aria-labelledby={`hw-${week.start}`}>
          <div class="section-head"><h2 class="label" id={`hw-${week.start}`}>{weekTitle(week.start)}</h2>
            <span class="small muted num">{[week.sessions.length ? `${plural(week.sessions.length, "treino", "treinos")} · ${num0(week.sessions.reduce((sum, s) => sum + sessionVolume(s), 0))} kg` : "", week.activities.length ? plural(week.activities.length, "atividade", "atividades") : ""].filter(Boolean).join(" · ")}</span></div>
          {week.items.map((item) => item.s
            ? <SessionCard key={item.s.id} session={item.s} exerciseId={exercise || null} />
            : <div class="group" key={item.a.id}><ActivityRow activity={item.a} /></div>)}
        </section>
      ))
        : !filtered
          ? <Empty title="Nenhum treino concluído" text="Cada treino que você terminar entra aqui, com volume, duração e recordes. Esqueceu de registrar um? Use Registrar treino passado." action={<button class="btn primary" type="button" onClick={() => openIn("train", "train")}><Icon name="dumbbell" /> Escolher uma ficha</button>} />
          : <Empty mark={false} title={exercise ? "Nenhum treino com este exercício" : "Nenhum treino neste mês"} text="Mude o filtro ou veja tudo." action={<button class="btn" type="button" onClick={clear}>Ver todos os treinos</button>} />}
      {shown.length > LIMIT && <p class="small faint">Mostrando os {LIMIT} mais recentes. Filtre por mês ou exercício para ver os anteriores.</p>}
    </div>
  );
}

const KIND = { warmup: "A", drop: "D", failure: "F" };
const dropText = (d) => (typeof d === "object" && d ? `${formatKg(Number(d.weight) || 0)}${d.reps ? ` × ${d.reps}` : ""}` : formatKg(Number(d) || 0));

export function SessionPage({ id }) {
  const session = data.value.sessions.find((s) => s.id === id);
  if (!session) return <div class="view"><TopBar title="Sessão" /><Empty title="Sessão não encontrada" text="Ela foi excluída ou pertence a outro perfil." action={<button class="btn" type="button" onClick={back}>Voltar</button>} /></div>;
  const others = mySessions.value.filter((s) => s.id !== id && sessionTime(s) < sessionTime(session));
  const broken = recordsBroken(session, others);
  const day = localDate(sessionTime(session));
  const dayNote = dayNoteOf(day);
  const repeat = () => startPlan({ id: null, name: session.name, exercises: session.records.map((r) => {
    const work = r.sets.filter((s) => s.kind !== "warmup");
    const top = work.at(-1) || r.sets.at(-1);
    return { id: r.id, sets: r.sets.length, reps: Number(top?.reps) || 10, weight: Number(top?.weight) || 0 };
  }) });
  const saveAsPlan = async () => {
    const plan = await savePlan({ name: session.name, note: "", exercises: session.records.map((r) => {
      const top = r.sets.filter((s) => s.kind !== "warmup").at(-1) || r.sets.at(-1);
      return { id: r.id, sets: r.sets.length, reps: Number(top?.reps) || 10, weight: Number(top?.weight) || 0, note: "" };
    }) });
    toast("Ficha criada");
    open("plan", { id: plan.id });
  };
  const del = () => confirm({
    title: `Excluir o treino de ${ddmm(sessionTime(session))}?`,
    text: `"${session.name}" sai do histórico, dos gráficos e dos recordes.`,
    action: "Excluir treino", danger: true,
    onConfirm: async () => { const before = session; await remove("sessions", id); back(); toast("Treino excluído", () => put("sessions", before)); }
  });
  const value = (r) => (r.kind === "maxReps" ? `${r.value} reps` : r.kind === "volume" ? `${num0(r.value)} kg` : formatKg(Math.round(r.value * 10) / 10));
  return (
    <div class="view">
      <TopBar title={session.name} />
      <button type="button" class="ghost hist-date" onClick={() => open("day", { day })}><Icon name="calendar" size={18} /> {longDate(sessionTime(session))}</button>
      <Stats items={[["Duração", duration(session.seconds)], ["Volume", `${num0(sessionVolume(session))} kg`], ["Séries", String(sessionSetCount(session))]]} />
      {(session.note || dayNote) && (
        <div class="note hist-day-note">
          {session.note && <><span class="label">Nota do treino</span><NoteText text={session.note} /></>}
          {dayNote && <><span class="label">Nota do dia</span><NoteText text={dayNote} /></>}
        </div>
      )}
      {broken.length > 0 && (
        <div class="group">{broken.map((r, i) => <Row key={i} lead={<Tile icon="trophy" tone="record" />} title={exerciseName(r.exerciseId)} meta={RECORD_LABELS[r.kind]} end={<span class="num">{value(r)}</span>} />)}</div>
      )}
      {session.records.map((r, i) => (
        <section class="section" key={i}>
          <button type="button" class="ghost hist-ex" onClick={() => open("exercise", { id: r.id })}><h2>{exerciseName(r.id, r.name)}</h2><Icon name="right" class="chev" /></button>
          {r.note && <p class="small muted">{r.note}</p>}
          <div class="hsets">
            {r.sets.map((s, j) => (
              <Fragment key={j}>
                <span class={`k ${KIND[s.kind] || ""}`}>{KIND[s.kind] || s.number || j + 1}</span>
                <span class="num">{Number(s.weight) > 0 ? `${formatKg(Number(s.weight))} × ${s.reps}` : `${s.reps} reps`}{s.drops?.length ? ` → ${s.drops.map(dropText).join(" → ")}` : ""}
                  {s.note ? <span class="small muted hist-set-note">{s.note}</span> : null}</span>
                <span class="small muted num">{s.rpe ? `RPE ${num1(s.rpe)}` : ""}</span>
              </Fragment>
            ))}
          </div>
        </section>
      ))}
      <div class="group">
        <Row lead={<Tile icon="note" />} title="Editar sessão" meta="Séries, cargas, data e nota" onClick={() => openSessionEditor(session.id)} />
        {!activeWorkout.value && <Row lead={<Tile icon="refresh" />} title="Repetir este treino" onClick={repeat} />}
        <Row lead={<Tile icon="list" />} title="Salvar como ficha" onClick={saveAsPlan} />
        <Row lead={<Tile icon="trash" />} title={<span class="danger">Excluir treino</span>} onClick={del} chevron={false} />
      </div>
    </div>
  );
}

export function DayPage({ day }) {
  const [text, setText] = useState(settings.value.dayNotes?.[day] || "");
  const [editing, setEditing] = useState(false);
  const sessions = mySessions.value.filter((s) => localDate(sessionTime(s)) === day);
  const weight = myMeasurements.value.find((m) => m.date === day);
  const water = waterTotal(myWellness.value.water?.[day]);
  const time = fromKey(day).getTime();
  const go = (delta) => replace("day", { day: localDate(time + delta * DAY_MS + 3 * 3600e3) });
  const isFuture = time > Date.now();
  const night = mySleep.value.find((e) => e.date === day);
  const dayActs = myActivities.value.filter((a) => activityDay(a) === day); // C2
  return (
    <div class="view" key={day}>
      <TopBar title={new Date(time).toLocaleDateString("pt-BR", { weekday: "short", day: "numeric", month: "short" }).replace(/\./g, "")} action={<>
        <button class="iconbtn" type="button" aria-label="Dia anterior" onClick={() => go(-1)}><Icon name="back" /></button>
        <button class="iconbtn" type="button" aria-label="Dia seguinte" disabled={localDate(Date.now()) === day} onClick={() => go(1)}><Icon name="right" /></button>
      </>} />
      {/* Nota do dia no topo: é o que a pessoa mais escreve e relê. */}
      <div class="note hist-day-note">
        <div class="section-head"><span class="label">Nota do dia</span>{!editing && <button class="ghost" type="button" onClick={() => setEditing(true)}>{text ? "Editar" : "Escrever"}</button>}</div>
        {editing ? (
          <>
            <label class="sr-only" for="day-note">Nota do dia</label>
            <textarea id="day-note" class="field-in" rows={5} maxLength={2000} value={text} placeholder="Ex.: dormi mal, ombro incomodou no supino. [[Supino]] vira link." onInput={(e) => setText(e.currentTarget.value)} />
            <button class="btn primary" type="button" onClick={async () => { await setNote("dayNotes", day, text); setEditing(false); toast("Nota salva"); }}>Salvar nota</button>
          </>
        ) : text ? <NoteText text={text} /> : <p class="small muted">Sono, energia, dores, o que mudar no próximo treino.</p>}
      </div>
      <Section label="Treinos">
        {sessions.length ? <div class="section">{sessions.map((s) => <SessionCard key={s.id} session={s} showNote={false} />)}</div> : <p class="small muted">Nenhum treino neste dia.</p>}
      </Section>
      <Section label="Atividades" end={isFuture ? undefined : <button class="ghost" type="button" onClick={() => open("activity-edit", { date: day })}>Registrar</button>}>
        {dayActs.length ? <div class="group">{dayActs.map((a) => <ActivityRow key={a.id} activity={a} withDate={false} />)}</div> : <p class="small muted">Nenhuma corrida, pedal ou caminhada neste dia.</p>}
      </Section>
      <Section label="Corpo, sono e água">
        <div class="group">
          <Row lead={<Tile icon="scale" />} title={weight?.weight ? formatKg(weight.weight) : "Sem pesagem"} meta={weight?.impedance ? `Impedância ${num0(weight.impedance)} Ω` : "Peso"} onClick={isFuture ? undefined : () => openSheet((close) => <WeightSheet day={day} onDone={close} />, "Registrar peso")} />
          <Row lead={<Tile icon="moon" tone={night ? "health" : ""} />} title={night ? `${formatDuration(sleepMinutes(night))} de sono` : "Sem registro de sono"}
            meta={night ? `${night.bedtime} → ${night.wake} · ${QUALITY_WORDS[night.quality] || "sem nota"}` : "A noite que terminou neste dia"}
            onClick={isFuture ? undefined : () => open("sleep-edit", night ? { id: night.id } : { date: day })} />
          <Row lead={<Tile icon="drop" />} title={`${num1(water / 1000)} L de água`} />
        </div>
      </Section>
    </div>
  );
}
