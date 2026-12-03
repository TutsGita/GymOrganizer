import { useEffect, useState } from "preact/hooks";
import { activeWorkout, mySessions } from "../../data/store.js";
import { closeSheet, confirm, open, openSheet, toast, workoutOpen, openIn } from "../../app/router.js";
import { discardWorkout, finishActive, saveWorkout } from "../../app/actions.js";
import * as W from "../../domain/workout.js";
import { Icon } from "../../ui/icons.jsx";
import { Thumb } from "../../ui/kit.jsx";
import { exerciseName } from "../../catalog/catalog.js";
import { clock } from "../../core/dates.js";
import { num0, num1, num2, parseDecimal, formatKg } from "../../core/numbers.js";
import { ExercisePicker } from "../train/library.jsx";
import { RECORD_LABELS } from "../../domain/records.js";
import { settings } from "../../data/store.js";
import { setNote } from "../../app/actions.js";
import { NoteText } from "../../ui/notes.jsx";
import { SwapSheet } from "../coach/Substitutes.jsx";
import { targetText } from "../coach/logic.js";
import "../coach/coach.css";
import { PlateSheet } from "./plates.jsx";

const KIND_CLASS = { warmup: "A", drop: "D", failure: "F" };

function useTick(active) {
  const [, setNow] = useState(0);
  useEffect(() => {
    if (!active) return undefined;
    const timer = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(timer);
  }, [active]);
}

const fmtPrev = (s) => (s ? `${num2(Number(s.weight) || 0)} × ${s.reps}` : "–");

function SetRow({ active, index, set, previous, hintFrom = previous, update }) {
  const entry = active.log[index].sets[set];
  const done = active.checked[index][set];
  const hint = W.suggestion(active, index, set, hintFrom);
  const prev = previous[set];
  const kind = entry.kind && entry.kind !== "normal" ? entry.kind : null;
  const workNumber = active.log[index].sets.slice(0, set + 1).filter((s) => !s.kind || s.kind === "normal" || s.kind === "failure").length;
  const label = kind === "warmup" ? "A" : kind === "drop" ? "D" : kind === "failure" ? "F" : String(workNumber);
  const chooseKind = () => openSheet((close) => (
    <div class="section">
      {Object.entries(W.SET_KIND_NAMES).map(([key, name]) => (
        <button type="button" class="opt" key={key} onClick={() => { update(W.updateSet(active, index, set, { kind: key })); close(); }}>
          <span class={`n ${KIND_CLASS[key] || ""}`} style="width:28px;text-align:center;font-weight:650">{W.SET_KINDS[key] || "1"}</span>{name}
          {(entry.kind || "normal") === key && <Icon name="check" class="done-ic" />}
        </button>
      ))}
      <button type="button" class="opt danger" onClick={() => {
        const before = active;
        update(W.removeSet(active, index, set)); close();
        toast("Série apagada", () => update(before));
      }}><Icon name="trash" /> Apagar série</button>
    </div>
  ), `Série ${label}`);
  const field = (name, value, placeholder) => (
    <input class="num" inputmode={name === "weight" ? "decimal" : "numeric"} aria-label={name === "weight" ? "Quilos" : "Repetições"}
      value={value === null || value === undefined ? "" : name === "weight" ? num2(value) : value}
      placeholder={placeholder === null || placeholder === undefined ? "" : name === "weight" ? num2(placeholder) : String(placeholder)}
      onChange={(e) => {
        const text = e.currentTarget.value.trim();
        const parsed = text === "" ? null : parseDecimal(text);
        if (text !== "" && (parsed === null || parsed < 0)) { toast("Número inválido"); e.currentTarget.value = value ?? ""; return; }
        update(W.updateSet(active, index, set, { [name]: name === "reps" && parsed !== null ? Math.round(parsed) : parsed }));
      }} />
  );
  return (
    <div class={`set${done ? " done" : ""}`} aria-label={`Série ${label}, anterior ${fmtPrev(prev)}`}>
      <button type="button" class={`n ${KIND_CLASS[kind] || ""}`} onClick={chooseKind} aria-label={`Tipo da série ${label}`}>{label}</button>
      <button type="button" class="prev" onClick={() => prev && update(W.updateSet(active, index, set, { weight: Number(prev.weight) || 0, reps: Number(prev.reps) || 0 }))} aria-label="Copiar valores anteriores">{fmtPrev(prev)}</button>
      {field("weight", entry.weight, hint.weight)}
      {field("reps", entry.reps, hint.reps)}
      <button type="button" class="check" aria-pressed={done} aria-label={done ? "Desmarcar série" : "Concluir série"} onClick={() => update(W.toggleSet(active, index, set, hintFrom))}><Icon name="check" /></button>
    </div>
  );
}

function ExerciseBlock({ active, index, sessions, update }) {
  const item = active.plan.exercises[index];
  const previous = W.previousSets(sessions, item.id);
  // Semana de mesociclo: a sugestão vem do alvo da semana, não da última vez (que continua em "Anterior").
  const hintFrom = item.target ? [] : previous;
  const swap = (id) => {
    const next = W.replaceExercise(active, index, id);
    delete next.plan.exercises[index].target; // o alvo era do exercício anterior
    update(next);
  };
  const pinned = settings.value.exerciseNotes?.[item.id];
  const menu = () => openSheet((close) => (
    <div class="section">
      <button type="button" class="opt" onClick={() => { close(); openSheet((c) => <SwapSheet exerciseId={item.id} exclude={active.plan.exercises.map((e) => e.id)} onPick={(id) => { swap(id); c(); }} />, "Trocar exercício"); }}><Icon name="swap" /> Trocar exercício</button>
      <button type="button" class="opt" onClick={() => { close(); openSheet(() => <PlateSheet initial={Number(item.weight) || Number(previous[0]?.weight) || 0} />, "Calculadora de anilhas"); }}><Icon name="dumbbell" /> Calculadora de anilhas</button>
      {index > 0 && <button type="button" class="opt" onClick={() => { update(W.moveExercise(active, index, -1)); close(); }}><Icon name="up" /> Subir</button>}
      {index < active.plan.exercises.length - 1 && <button type="button" class="opt" onClick={() => { update(W.moveExercise(active, index, 1)); close(); }}><Icon name="down" /> Descer</button>}
      <button type="button" class="opt" onClick={() => { close(); openSheet((c) => <NoteEditor id={item.id} onDone={c} />, "Nota do exercício"); }}><Icon name="note" /> {pinned ? "Editar nota fixada" : "Fixar nota"}</button>
      <button type="button" class="opt danger" onClick={() => { const before = active; update(W.removeExercise(active, index)); close(); toast("Exercício removido", () => update(before)); }}><Icon name="trash" /> Remover do treino</button>
    </div>
  ), exerciseName(item.id));
  return (
    <section class="block">
      <div class="block-head">
        <Thumb id={item.id} />
        <div class="body"><h2 onClick={() => { workoutOpen.value = false; openIn("train", "exercise", { id: item.id }); }}>{exerciseName(item.id)}</h2>
          {item.target && <div class="co-target"><b>Alvo</b> {targetText({ ...item.target, sets: item.sets, weight: item.weight }, formatKg)}</div>}
          {item.note && <div class="small muted">{item.note}</div>}</div>
        <button type="button" class="iconbtn" aria-label="Opções do exercício" onClick={menu}><Icon name="more" /></button>
      </div>
      {pinned && <div class="pinned"><NoteText text={pinned} /></div>}
      <div class="sets">
        <div class="set head" aria-hidden="true"><span>Série</span><span>Anterior</span><span>kg</span><span>Reps</span><span><Icon name="check" size={14} /></span></div>
        {active.checked[index].map((_, set) => <SetRow key={set} active={active} index={index} set={set} previous={previous} hintFrom={hintFrom} update={update} />)}
      </div>
      <button type="button" class="ghost" onClick={() => update(W.addSet(active, index))}><Icon name="plus" /> Adicionar série</button>
    </section>
  );
}

function NoteEditor({ id, onDone }) {
  const [text, setText] = useState(settings.value.exerciseNotes?.[id] || "");
  return (
    <div class="section">
      <textarea class="field-in" rows={4} maxLength={1000} value={text} placeholder="Ex.: banco no furo 4, pegada no anel" onInput={(e) => setText(e.currentTarget.value)} />
      <button class="btn primary wide" type="button" onClick={async () => { await setNote("exerciseNotes", id, text); onDone(); toast("Nota salva"); }}>Salvar nota</button>
    </div>
  );
}

function RestBar({ active, update }) {
  const left = Math.max(0, Math.ceil((active.restUntil - Date.now()) / 1000));
  const [announced, setAnnounced] = useState(false);
  useEffect(() => { setAnnounced(false); }, [active.restUntil]);
  useEffect(() => {
    if (left === 0 && active.restUntil && !announced) {
      setAnnounced(true);
      try { navigator.vibrate?.([200, 100, 200]); } catch { /* sem vibração */ }
      toast("Descanso concluído");
      update({ ...active, restUntil: 0 });
    }
  }, [left]);
  if (!left) return null;
  const total = active.restTotal || active.rest || 1;
  const shift = (delta) => update({ ...active, restUntil: Math.max(Date.now(), active.restUntil + delta * 1000), restTotal: Math.max(1, total + delta) });
  return (
    <div class="restbar" role="timer" aria-label="Descanso">
      <div class="line">
        <Icon name="timer" /><span class="time num">{clock(left)}</span>
        <button type="button" class="btn sm" onClick={() => shift(-15)}>−15 s</button>
        <button type="button" class="btn sm" onClick={() => shift(15)}>+15 s</button>
        <button type="button" class="btn sm" onClick={() => update({ ...active, restUntil: 0 })}>Pular</button>
      </div>
      <div class="meter"><i style={`width:${Math.min(100, (left / total) * 100)}%`} /></div>
    </div>
  );
}

function FinishSheet({ active, close }) {
  const [note, setNoteText] = useState("");
  const canUpdatePlan = Boolean(active.plan.id) && !active.plan.mesocycleId; // a semana do mesociclo não muda a ficha
  const [updatePlan, setUpdatePlan] = useState(canUpdatePlan);
  const stats = W.workoutStats(active);
  const pending = stats.total - stats.done;
  const finish = async () => {
    if (!stats.done) { toast("Conclua pelo menos uma série ou descarte o treino."); return; }
    const { session, records } = await finishActive({ note, updatePlan });
    close();
    openIn("history", "session", { id: session.id, fresh: true });
    toast(records.length ? `Treino salvo · ${records.length} ${records.length === 1 ? "recorde" : "recordes"}` : "Treino salvo");
  };
  return (
    <div class="section">
      <div class="stats">
        <div><span class="small muted">Duração</span><strong class="num">{clock((Date.now() - active.started) / 1000)}</strong></div>
        <div><span class="small muted">Volume</span><strong class="num">{num0(stats.volume)} kg</strong></div>
        <div><span class="small muted">Séries</span><strong class="num">{stats.done}</strong></div>
      </div>
      {pending > 0 && <p class="small muted">{pending} {pending === 1 ? "série não concluída fica" : "séries não concluídas ficam"} de fora do histórico.</p>}
      <textarea class="field-in" rows={3} maxLength={1000} placeholder="Nota do treino (opcional)" value={note} onInput={(e) => setNoteText(e.currentTarget.value)} />
      {canUpdatePlan && <label class="row" style="padding:0;min-height:44px"><div class="body"><h3>Atualizar ficha com as cargas de hoje</h3></div>
        <input type="checkbox" checked={updatePlan} onChange={(e) => setUpdatePlan(e.currentTarget.checked)} /></label>}
      <button class="btn primary wide" type="button" onClick={finish}><Icon name="check" /> Salvar treino</button>
      <button class="ghost danger" type="button" onClick={() => { close(); confirm({ title: "Descartar treino?", text: "As séries deste treino não serão salvas.", action: "Descartar", danger: true, onConfirm: discardWorkout }); }}>Descartar treino</button>
    </div>
  );
}

export function WorkoutScreen() {
  const active = activeWorkout.value;
  useTick(Boolean(active));
  if (!active) return null;
  const sessions = mySessions.value;
  const update = (next) => saveWorkout(next).catch(() => toast("Não foi possível salvar a série."));
  const stats = W.workoutStats(active);
  const add = () => openSheet((close) => <ExercisePicker exclude={active.plan.exercises.map((e) => e.id)} onPick={(ids) => {
    let next = active;
    for (const id of ids) next = W.addExercise(next, id);
    update(next); close();
  }} />, "Adicionar exercícios");
  return (
    <div class="workout" role="dialog" aria-label="Treino em andamento">
      <div class="inner">
        <header class="topbar">
          <button class="iconbtn" type="button" aria-label="Minimizar treino" onClick={() => { workoutOpen.value = false; }}><Icon name="min" /></button>
          <div class="grow"><h1 class="page">{active.plan.name}</h1><div class="small muted num">{clock((Date.now() - active.started) / 1000)}</div></div>
          <button class="ghost done" type="button" onClick={() => openSheet((close) => <FinishSheet active={active} close={close} />, "Finalizar treino")}>Finalizar</button>
        </header>
        <div class="wsum">
          <div><span class="small muted">Volume</span><strong class="num">{num0(stats.volume)} kg</strong></div>
          <div><span class="small muted">Séries</span><strong class="num">{stats.done} / {stats.total}</strong></div>
        </div>
        {active.plan.note && <div class="pinned"><NoteText text={active.plan.note} /></div>}
        {active.plan.exercises.map((_, index) => <ExerciseBlock key={`${active.plan.exercises[index].id}-${index}`} active={active} index={index} sessions={sessions} update={update} />)}
        {!active.plan.exercises.length && <p class="small muted">Treino livre: adicione os exercícios conforme for fazendo.</p>}
        <button class="btn wide" type="button" onClick={add}><Icon name="plus" /> Adicionar exercício</button>
      </div>
      <RestBar active={active} update={update} />
    </div>
  );
}

export function LiveBar() {
  const active = activeWorkout.value;
  useTick(Boolean(active));
  if (!active || workoutOpen.value) return null;
  return (
    <button type="button" class="livebar" onClick={() => { workoutOpen.value = true; }}>
      <span class="pulse" /><span class="grow" style="text-align:left"><strong>{active.plan.name}</strong> <span class="small muted num">{clock((Date.now() - active.started) / 1000)}</span></span>
      <span class="ghost">Retomar</span>
    </button>
  );
}
