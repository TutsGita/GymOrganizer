import { Fragment } from "preact";
import { useState } from "preact/hooks";
import { activeWorkout, data, myMeasurements, mySessions, mySleep, myWellness, settings } from "../../data/store.js";
import { formatDuration, sleepMinutes } from "../../domain/sleep.js";
import { QUALITY_WORDS } from "../health/util.js";
import { back, confirm, open, openIn, openSheet, toast, replace } from "../../app/router.js";
import { savePlan, setNote, startPlan, waterTotal } from "../../app/actions.js";
import { remove, put } from "../../data/store.js";
import { Icon } from "../../ui/icons.jsx";
import { Empty, Row, Section, Stats, Tile, TopBar, Chips } from "../../ui/kit.jsx";
import { Heatmap } from "../../ui/charts.jsx";
import { NoteText } from "../../ui/notes.jsx";
import { exerciseName } from "../../catalog/catalog.js";
import { DAY_MS, duration, fromKey, localDate, longDate, monthLabel, relativeDay } from "../../core/dates.js";
import { formatKg, num0, num1, num2, plural } from "../../core/numbers.js";
import { heatmap, sessionTime, sortDesc } from "../../domain/stats.js";
import { recordsBroken, sessionVolume, sessionSetCount } from "../../domain/records.js";
import { WeightSheet } from "../profile/WeightSheet.jsx";

const monthKey = (t) => localDate(t).slice(0, 7);

function SessionCard({ session }) {
  const records = session.records || [];
  return (
    <button type="button" class="group hist-card" onClick={() => open("session", { id: session.id })}>
      <div class="row" style="min-height:48px">
        <div class="body"><h3>{session.name}</h3>
          <div class="small muted num">{relativeDay(sessionTime(session))} · {duration(session.seconds)} · {num0(sessionVolume(session))} kg{session.prs ? ` · ${session.prs} ${session.prs === 1 ? "recorde" : "recordes"}` : ""}</div></div>
        {session.prs ? <Icon name="trophy" class="record-ic" /> : null}
      </div>
      <div class="small muted" style="padding:0 16px 12px;display:grid;gap:2px">
        {records.slice(0, 3).map((r, i) => <span key={i}>{r.sets.length} × {exerciseName(r.id, r.name)}</span>)}
        {records.length > 3 && <span class="faint">e mais {records.length - 3}</span>}
      </div>
    </button>
  );
}

export function HistoryScreen() {
  const sessions = sortDesc(mySessions.value);
  const [month, setMonth] = useState("all");
  const map = heatmap(sessions, { weeks: 16 });
  const months = [...new Set(sessions.map((s) => monthKey(sessionTime(s))))].slice(0, 12);
  const shown = month === "all" ? sessions : sessions.filter((s) => monthKey(sessionTime(s)) === month);
  return (
    <div class="view">
      <TopBar root title="Histórico" />
      <Section label="Últimas 16 semanas" end={<span class="small muted num">{plural(map.total, "treino", "treinos")}</span>}>
        <Heatmap cells={map.cells} onDay={(day) => open("day", { day })} />
      </Section>
      {months.length > 1 && <Chips scroll label="Mês" value={month} onChange={setMonth} options={[["all", "Tudo"], ...months.map((m) => [m, monthLabel(fromKey(m + "-01")).replace(/ de \d+$/, (x) => (m.slice(0, 4) === String(new Date().getFullYear()) ? "" : x))])]} />}
      {shown.length ? <div class="section">{shown.slice(0, 80).map((s) => <SessionCard key={s.id} session={s} />)}</div>
        : month === "all"
          ? <Empty title="Nenhum treino concluído" text="Cada treino que você terminar entra aqui, com volume, duração e recordes." action={<button class="btn primary" type="button" onClick={() => openIn("train", "train")}><Icon name="dumbbell" /> Escolher uma ficha</button>} />
          : <Empty mark={false} title="Nenhum treino neste mês" text="Escolha outro mês ou veja tudo." action={<button class="btn" type="button" onClick={() => setMonth("all")}>Ver todos os meses</button>} />}
      {shown.length > 80 && <p class="small faint">Mostrando os 80 mais recentes. Use o filtro por mês para ver os anteriores.</p>}
    </div>
  );
}

const KIND = { warmup: "A", drop: "D", failure: "F" };

export function SessionPage({ id }) {
  const session = data.value.sessions.find((s) => s.id === id);
  if (!session) return <div class="view"><TopBar title="Sessão" /><Empty title="Sessão não encontrada" text="Ela foi excluída ou pertence a outro perfil." action={<button class="btn" type="button" onClick={back}>Voltar</button>} /></div>;
  const others = mySessions.value.filter((s) => s.id !== id && sessionTime(s) < sessionTime(session));
  const broken = recordsBroken(session, others);
  const day = localDate(sessionTime(session));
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
  const del = () => confirm({ title: "Excluir sessão?", text: "Ela sai do histórico, dos gráficos e dos recordes.", action: "Excluir sessão", danger: true,
    onConfirm: async () => { const before = session; await remove("sessions", id); back(); toast("Sessão excluída", () => put("sessions", before)); } });
  return (
    <div class="view">
      <TopBar title={session.name} />
      <a class="small" href="#" onClick={(e) => { e.preventDefault(); open("day", { day }); }}>{longDate(sessionTime(session))}</a>
      <Stats items={[["Duração", duration(session.seconds)], ["Volume", `${num0(sessionVolume(session))} kg`], ["Séries", String(sessionSetCount(session))]]} />
      {broken.length > 0 && (
        <div class="group">{broken.map((r, i) => <Row key={i} lead={<Tile icon="trophy" tone="record" />} title={exerciseName(r.exerciseId)} meta={{ maxWeight: "Maior carga", best1rm: "Melhor 1RM", volume: "Maior volume" }[r.kind]} end={<span class="num">{r.kind === "volume" ? `${num0(r.value)} kg` : formatKg(Math.round(r.value * 10) / 10)}</span>} />)}</div>
      )}
      {session.records.map((r, i) => (
        <section class="section" key={i}>
          <a class="wl" href="#" onClick={(e) => { e.preventDefault(); open("exercise", { id: r.id }); }}><h2>{exerciseName(r.id, r.name)}</h2></a>
          {r.note && <p class="small muted">{r.note}</p>}
          <div class="hsets">
            {r.sets.map((s, j) => (
              <Fragment key={j}>
                <span class={`k ${KIND[s.kind] || ""}`}>{KIND[s.kind] || s.number || j + 1}</span>
                <span class="num">{num2(Number(s.weight) || 0)} kg × {s.reps}{s.drops?.length ? ` → ${s.drops.map((d) => num2(d)).join(" → ")}` : ""}</span>
                <span />
              </Fragment>
            ))}
          </div>
        </section>
      ))}
      {session.note && <div class="note"><span class="label">Nota</span><NoteText text={session.note} /></div>}
      <div class="group">
        {!activeWorkout.value && <Row lead={<Tile icon="refresh" />} title="Repetir este treino" onClick={repeat} />}
        <Row lead={<Tile icon="list" />} title="Salvar como ficha" onClick={saveAsPlan} />
        <Row lead={<Tile icon="trash" />} title={<span class="danger">Excluir sessão</span>} onClick={del} chevron={false} />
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
  return (
    <div class="view" key={day}>
      <TopBar title={new Date(time).toLocaleDateString("pt-BR", { weekday: "short", day: "numeric", month: "short" }).replace(/\./g, "")} action={<>
        <button class="iconbtn" type="button" aria-label="Dia anterior" onClick={() => go(-1)}><Icon name="back" /></button>
        <button class="iconbtn" type="button" aria-label="Dia seguinte" disabled={localDate(Date.now()) === day} onClick={() => go(1)}><Icon name="right" /></button>
      </>} />
      <Section label="Treinos">
        {sessions.length ? <div class="section">{sessions.map((s) => <SessionCard key={s.id} session={s} />)}</div> : <p class="small muted">Nenhum treino neste dia.</p>}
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
      <div class="note">
        <div class="section-head"><span class="label">Nota do dia</span>{!editing && <button class="ghost" type="button" onClick={() => setEditing(true)}>{text ? "Editar" : "Escrever"}</button>}</div>
        {editing ? (
          <>
            <textarea class="field-in" rows={5} maxLength={2000} value={text} placeholder="Como foi o dia? Use [[Nome do exercício]] para links." onInput={(e) => setText(e.currentTarget.value)} />
            <button class="btn primary" type="button" onClick={async () => { await setNote("dayNotes", day, text); setEditing(false); toast("Nota salva"); }}>Salvar nota</button>
          </>
        ) : text ? <NoteText text={text} /> : <p class="small muted">Sono, energia, dores, o que mudar no próximo treino.</p>}
      </div>
    </div>
  );
}
