// Treino em andamento (camada por cima das abas) e as peças de séries que o editor de sessão salva
// (edit-session.jsx) reaproveita. `ctx` liga as peças ao estado:
// { mode: "live" | "edit", unit, sessions, get(), apply(fn), infoOf(id), next, expanded, toggle(key), onDone(saved, isRecord), announce(text) }
// apply(fn) recebe o estado atual e devolve o próximo, para nunca gravar um estado velho.
import { useEffect, useRef, useState } from "preact/hooks";
import { activeWorkout, mySessions, settings } from "../../data/store.js";
import { confirm, openSheet, toast, workoutOpen, openIn } from "../../app/router.js";
import { feedbackOn, vibrate } from "../../app/feedback.js";
import { discardWorkout, finishActive, saveWorkout, setNote } from "../../app/actions.js";
import * as W from "../../domain/workout.js";
import { Icon } from "../../ui/icons.jsx";
import { Field, Thumb, fieldProps } from "../../ui/kit.jsx";
import { exerciseName, getExercise } from "../../catalog/catalog.js";
import { clock, relativeDay } from "../../core/dates.js";
import { formatLoad, fromKg, loadNumber, num0, num1, parseDecimal, toKg } from "../../core/numbers.js";
import { ExercisePicker } from "../train/library.jsx";
import { RECORD_LABELS, beatsBest, bestsOf, exerciseTimeline } from "../../domain/records.js";
import { warmupPlan } from "../../domain/plates.js";
import { NoteText } from "../../ui/notes.jsx";
import { Clip } from "../../ui/Clip.jsx";
import { SwapSheet } from "../coach/Substitutes.jsx";
import { targetText } from "../coach/logic.js";
import "../coach/coach.css";
import { PlateSheet, fmtPlate, perSideText, savedSetup } from "./plates.jsx";
import { currentUnit } from "./unit.js";
import "./workout.css";

const KIND_CLASS = { warmup: "A", drop: "D", failure: "F" };
const RPE_VALUES = [6, 6.5, 7, 7.5, 8, 8.5, 9, 9.5, 10];

function useTick(active) {
  const [, setNow] = useState(0);
  useEffect(() => {
    if (!active) return undefined;
    const timer = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(timer);
  }, [active]);
}

const reducedMotion = () => { try { return window.matchMedia("(prefers-reduced-motion: reduce)").matches; } catch { return false; } };

// Rola até a série destacada como próxima (depois que a gravação redesenha a tela).
export function scrollToNext() {
  setTimeout(() => {
    const el = document.querySelector(".workout .set.next");
    el?.scrollIntoView?.({ block: "center", behavior: reducedMotion() ? "auto" : "smooth" });
  }, 80);
}

export const infoFor = (unit) => (id) => {
  const item = getExercise(id);
  return { mechanic: item?.mechanic, equipment: item?.equipment, unit };
};

// Rótulo da série: A (aquecimento), D (drop), F (falha) ou o número entre as séries de trabalho.
export function setLabel(sets, set) {
  const kind = sets[set]?.kind;
  if (KIND_CLASS[kind]) return KIND_CLASS[kind];
  return String(sets.slice(0, set + 1).filter((s) => !s.kind || s.kind === "normal" || s.kind === "failure").length);
}

const fmtPrev = (s, unit) => (s ? `${loadNumber(Number(s.weight) || 0, unit)} × ${s.reps}` : "–");

// Toque longo (abre a calculadora de anilhas pelo campo de carga).
function useLongPress(onLong, ms = 550) {
  const timer = useRef(0);
  const fired = useRef(false);
  const clear = () => clearTimeout(timer.current);
  return {
    onPointerDown: () => {
      fired.current = false;
      clear();
      timer.current = setTimeout(() => { fired.current = true; document.activeElement?.blur?.(); onLong(); }, ms);
    },
    onPointerUp: clear, onPointerCancel: clear, onPointerLeave: clear,
    onContextMenu: (e) => { if (fired.current) e.preventDefault(); }
  };
}

// "Próxima: Supino · 2ª · 60 kg × 10"
export function nextLine(state, ctx) {
  const pos = W.nextPending(state);
  if (!pos) return "";
  const item = state.plan.exercises[pos.index];
  const sets = state.log[pos.index].sets;
  const entry = sets[pos.set] || {};
  const previous = W.previousSets(ctx.sessions, item.id);
  const hint = W.suggestion(state, pos.index, pos.set, item.target ? [] : previous, ctx.infoOf(item.id));
  const w = entry.weight ?? hint.weight, r = entry.reps ?? hint.reps;
  const label = entry.kind === "warmup" ? "aquecimento" : entry.kind === "drop" ? "drop" : `${setLabel(sets, pos.set)}ª`;
  return [exerciseName(item.id), label, w !== null && w !== undefined && r ? `${formatLoad(w, ctx.unit)} × ${r}` : null].filter(Boolean).join(" · ");
}

// Tipo, RPE e nota da série (folha aberta ao tocar no número).
function SetSheet({ ctx, index, set, close }) {
  const entry = ctx.get()?.log[index]?.sets[set] || {};
  const [kind, setKind] = useState(entry.kind || "normal");
  const [rpe, setRpe] = useState(entry.rpe ?? null);
  const [note, setNoteText] = useState(entry.note || "");
  const save = () => {
    ctx.apply((a) => W.updateSet(a, index, set, { kind, rpe: rpe ?? undefined, note: note.trim() ? note.trim().slice(0, 140) : undefined }));
    close();
  };
  const remove = () => {
    const before = ctx.get();
    ctx.apply((a) => W.removeSet(a, index, set));
    close();
    toast("Série apagada", () => ctx.apply(() => before));
  };
  return (
    <div class="section wk-setsheet">
      <div class="field">
        <span class="field-label" id="wk-kind-label">Tipo</span>
        <div class="chips" role="group" aria-labelledby="wk-kind-label">
          {Object.entries(W.SET_KIND_NAMES).map(([key, name]) => (
            <button type="button" class="chip" key={key} aria-pressed={kind === key} onClick={() => setKind(key)}>
              <span class={`wk-kind ${KIND_CLASS[key] || ""}`} aria-hidden="true">{W.SET_KINDS[key] || "1"}</span>{name}
            </button>
          ))}
        </div>
      </div>
      <div class="field">
        <span class="field-label" id="wk-rpe-label">Esforço (RPE)</span>
        <div class="chips scroll" role="group" aria-labelledby="wk-rpe-label" aria-describedby="wk-rpe-msg">
          <button type="button" class="chip" aria-pressed={rpe === null} onClick={() => setRpe(null)}>Sem</button>
          {RPE_VALUES.map((v) => <button type="button" class="chip num" key={v} aria-pressed={rpe === v} onClick={() => setRpe(v)}>{num1(v)}</button>)}
        </div>
        <p class="field-msg" id="wk-rpe-msg">10 = no limite; 8 = sobrariam 2 repetições.</p>
      </div>
      <Field id="wk-set-note" label="Nota da série (opcional)">
        <input class="field-in" {...fieldProps("wk-set-note")} maxLength={140} value={note} placeholder="Ex.: pegada fechada"
          autoComplete="off" onInput={(e) => setNoteText(e.currentTarget.value)} />
      </Field>
      <button class="btn primary wide" type="button" onClick={save}><Icon name="check" /> Salvar série</button>
      <button class="btn wide quiet-danger" type="button" onClick={remove}><Icon name="trash" /> Apagar série</button>
    </div>
  );
}

function SetRow({ state, index, set, previous, hintFrom, ctx, best, isNext, info }) {
  const unit = ctx.unit;
  const live = ctx.mode === "live";
  const entry = state.log[index].sets[set];
  const done = live && state.checked[index][set];
  const hint = live ? W.suggestion(state, index, set, hintFrom, info) : { weight: null, reps: null };
  const prev = previous[set];
  const kind = entry.kind && entry.kind !== "normal" ? entry.kind : null;
  const label = setLabel(state.log[index].sets, set);
  const record = done && beatsBest(entry, best);
  const [filled, setFilled] = useState(false); // só a série concluída agora anima, não as que já estavam feitas
  const plates = useLongPress(() => openSheet(() => <PlateSheet initial={Number(entry.weight ?? hint.weight) || 0} />, "Calculadora de anilhas"));
  const openSet = () => openSheet((close) => <SetSheet ctx={ctx} index={index} set={set} close={close} />, `Série ${label}`);
  const field = (name) => {
    const isWeight = name === "weight";
    const value = entry[name], placeholder = hint[name];
    const shown = (v) => (v === null || v === undefined ? "" : isWeight ? loadNumber(v, unit) : String(v));
    return (
      <input class="num" inputmode={isWeight ? "decimal" : "numeric"} aria-label={isWeight ? `Carga em ${unit}, série ${label}` : `Repetições, série ${label}`}
        value={shown(value)} placeholder={shown(placeholder)} {...(isWeight ? plates : {})}
        onChange={(e) => {
          const text = e.currentTarget.value.trim();
          const parsed = text === "" ? null : parseDecimal(text);
          if (text !== "" && (parsed === null || parsed < 0)) { toast("Número inválido"); e.currentTarget.value = shown(value); return; }
          const stored = parsed === null ? null : isWeight ? toKg(parsed, unit) : Math.round(parsed);
          ctx.apply((a) => W.updateSet(a, index, set, { [name]: stored }));
        }} />
    );
  };
  const toggle = () => {
    const willBeDone = !state.checked[index][set];
    const saved = ctx.apply((a) => W.toggleSet(a, index, set, hintFrom, Date.now(), info));
    setFilled(willBeDone);
    if (willBeDone) ctx.onDone(saved, () => beatsBest(ctx.get()?.log[index]?.sets[set] || {}, best));
  };
  return (
    <>
      <div class={`set${done ? " done" : ""}${isNext ? " next" : ""}`} aria-current={isNext ? "step" : undefined}>
        <button type="button" class={`n ${KIND_CLASS[kind] || ""}`} onClick={openSet}
          aria-label={`Série ${label}${entry.rpe ? `, RPE ${num1(entry.rpe)}` : ""}: tipo, esforço e nota`}>
          <span>{label}</span>{entry.rpe ? <small class="num">@{num1(entry.rpe)}</small> : null}
        </button>
        {record
          ? <span class="wk-pr" role="status"><Icon name="trophy" size={16} /> Recorde</span>
          : <button type="button" class="prev" onClick={() => prev && ctx.apply((a) => W.updateSet(a, index, set, { weight: Number(prev.weight) || 0, reps: Number(prev.reps) || 0 }))}
            aria-label={prev ? `Copiar a última vez: ${fmtPrev(prev, unit)}` : "Sem registro anterior"}>{fmtPrev(prev, unit)}</button>}
        {field("weight")}
        {field("reps")}
        {live && <button type="button" class={`check${record ? " ring" : ""}${filled && feedbackOn() ? " fill" : ""}`} aria-pressed={done} aria-label={done ? `Desmarcar série ${label}` : `Concluir série ${label}`} onClick={toggle}><Icon name="check" /></button>}
      </div>
      {entry.note && <p class="wk-set-note">{entry.note}</p>}
    </>
  );
}

function ExerciseSummary({ id, ctx, close }) {
  const timeline = exerciseTimeline(ctx.sessions, id);
  const best = bestsOf(timeline);
  const last = timeline.at(-1);
  const pinned = settings.value.exerciseNotes?.[id];
  const lastSets = last ? (last.session.records || []).filter((r) => r.id === id).flatMap((r) => r.sets || []) : [];
  const records = [["maxWeight", (v) => formatLoad(v, ctx.unit)], ["best1rm", (v) => formatLoad(v, ctx.unit)], ["maxReps", (v) => `${num0(v)} reps`]];
  return (
    <div class="section wk-summary">
      <Clip id={id} name={exerciseName(id)} />
      {last ? (
        <div class="field">
          <h3 class="label">Última vez · {relativeDay(last.time)}</h3>
          <ul class="group" role="list">
            {lastSets.map((s, i) => (
              <li class="row wk-sum-row" key={i}>
                <span class={`wk-kind ${KIND_CLASS[s.kind] || ""}`}>{setLabel(lastSets, i)}</span>
                <span class="grow num">{loadNumber(Number(s.weight) || 0, ctx.unit)} {ctx.unit} × {s.reps}</span>
                {s.rpe ? <span class="small muted num">RPE {num1(s.rpe)}</span> : null}
              </li>
            ))}
          </ul>
        </div>
      ) : <p class="muted">Primeira vez com este exercício. Os recordes aparecem depois deste treino.</p>}
      {best.maxWeight && (
        <div class="field">
          <h3 class="label">Recordes</h3>
          <ul class="group" role="list">
            {records.map(([key, fmt]) => best[key] && (
              <li class="row wk-sum-row" key={key}><Icon name="trophy" class="wk-trophy" /><span class="grow">{RECORD_LABELS[key]}</span><strong class="num">{fmt(best[key].value)}</strong></li>
            ))}
          </ul>
        </div>
      )}
      {pinned && <div class="pinned"><NoteText text={pinned} /></div>}
      {ctx.mode === "live" && <button class="btn wide" type="button" onClick={() => { close(); workoutOpen.value = false; openIn("train", "exercise", { id }); }}>Ver página do exercício</button>}
    </div>
  );
}

function NoteEditor({ id, onDone }) {
  const [text, setText] = useState(settings.value.exerciseNotes?.[id] || "");
  return (
    <div class="section">
      <Field id="wk-pin-note" label="Nota fixada">
        <textarea class="field-in" {...fieldProps("wk-pin-note")} rows={4} maxLength={1000} value={text} placeholder="Ex.: banco no furo 4, pegada no anel" onInput={(e) => setText(e.currentTarget.value)} />
      </Field>
      <button class="btn primary wide" type="button" onClick={async () => { await setNote("exerciseNotes", id, text); onDone(); toast("Nota salva"); }}>Salvar nota</button>
    </div>
  );
}

function WarmupSheet({ plan, setup, unit, close, undo }) {
  return (
    <div class="section">
      <p class="muted">Séries de aquecimento antes da primeira de trabalho, montadas com as anilhas que você marcou.</p>
      <ul class="group" role="list">
        {plan.map((s, i) => (
          <li class="row wk-sum-row" key={i}>
            <span class="wk-kind A" aria-hidden="true">A</span>
            <span class="grow"><strong class="num">{fmtPlate(s.weight)} {unit} × {s.reps}</strong>
              <span class="small muted"> · {s.perSide.length ? `cada lado: ${perSideText(s.perSide, unit)}` : setup.bar ? "só a barra" : "sem anilhas"}</span></span>
          </li>
        ))}
      </ul>
      <button class="btn primary wide" type="button" onClick={close}>Começar aquecimento</button>
      <button class="btn wide" type="button" onClick={() => { undo(); close(); }}>Tirar aquecimento</button>
    </div>
  );
}

const FOLD_DELAY_MS = 900;

function ExerciseBlock({ state, index, ctx }) {
  const item = state.plan.exercises[index];
  const name = exerciseName(item.id);
  const previous = W.previousSets(ctx.sessions, item.id);
  // Semana de mesociclo: a sugestão vem do alvo da semana, não da última vez (que continua em "Anterior").
  const hintFrom = item.target ? [] : previous;
  const best = bestsOf(exerciseTimeline(ctx.sessions, item.id));
  const info = ctx.infoOf(item.id);
  const key = `${item.id}-${index}`;
  const row = state.checked[index];
  const doneCount = row.filter(Boolean).length;
  const complete = ctx.mode === "live" && row.length > 0 && doneCount === row.length;
  const pinned = settings.value.exerciseNotes?.[item.id];
  // Recolhe um instante depois da última série, para o bloco encher e o anel de recorde aparecerem.
  const [folded, setFolded] = useState(complete);
  useEffect(() => {
    if (!complete || !feedbackOn()) { setFolded(complete); return undefined; }
    const timer = setTimeout(() => setFolded(true), FOLD_DELAY_MS);
    return () => clearTimeout(timer);
  }, [complete]);

  if (complete && folded && !ctx.expanded.has(key)) {
    return (
      <button type="button" class="wk-folded" aria-expanded="false" onClick={() => ctx.toggle(key)} aria-label={`${name} · ${doneCount}/${row.length}, concluído. Mostrar séries`}>
        <span class="wk-folded-ic"><Icon name="check" size={18} /></span>
        <span class="grow">{name} <span class="muted">·</span> <span class="num">{doneCount}/{row.length}</span></span>
        <Icon name="down" class="chev" />
      </button>
    );
  }

  const loadOf = (set) => {
    const s = ctx.get();
    const entry = s.log[index].sets[set] || {};
    return Number(entry.weight ?? W.suggestion(s, index, set, hintFrom, info).weight ?? item.weight) || 0;
  };
  const swap = (id) => ctx.apply((a) => {
    const next = W.replaceExercise(a, index, id);
    delete next.plan.exercises[index].target; // o alvo era do exercício anterior
    return next;
  });
  const warmup = () => {
    const s = ctx.get();
    const sets = s.log[index].sets;
    const first = sets.findIndex((x) => x.kind !== "warmup");
    const work = first >= 0 ? loadOf(first) : Number(item.weight) || 0;
    if (!(work > 0)) { toast("Informe a carga da primeira série de trabalho."); return; }
    const setup = savedSetup(ctx.unit);
    const plan = warmupPlan(fromKg(work, ctx.unit), setup);
    if (!plan.length) { toast("Carga leve demais para montar aquecimento com essas anilhas."); return; }
    const before = s;
    ctx.apply((a) => W.setWarmup(a, index, plan.map((p) => ({ weight: toKg(p.weight, ctx.unit), reps: p.reps }))));
    openSheet((close) => <WarmupSheet plan={plan} setup={setup} unit={ctx.unit} close={close} undo={() => ctx.apply(() => before)} />, `Aquecimento · ${name}`);
  };
  const plates = () => {
    const s = ctx.get();
    const pending = s.checked[index].findIndex((d) => !d);
    openSheet(() => <PlateSheet initial={loadOf(pending >= 0 ? pending : 0)} />, "Calculadora de anilhas");
  };
  const count = state.plan.exercises.length;
  const menu = () => openSheet((close) => (
    <div class="section">
      <button type="button" class="opt" onClick={() => { close(); openSheet((c) => <SwapSheet exerciseId={item.id} exclude={ctx.get().plan.exercises.map((e) => e.id)} onPick={(id) => { swap(id); c(); }} />, "Trocar exercício"); }}><Icon name="swap" /> Trocar exercício</button>
      {ctx.mode === "live" && <button type="button" class="opt" onClick={() => { close(); warmup(); }}><Icon name="flame" /> Gerar aquecimento</button>}
      <button type="button" class="opt" onClick={() => { close(); plates(); }}><Icon name="dumbbell" /> Calculadora de anilhas</button>
      {index > 0 && <button type="button" class="opt" onClick={() => { ctx.apply((a) => W.moveExercise(a, index, -1)); close(); }}><Icon name="up" /> Subir</button>}
      {index < count - 1 && <button type="button" class="opt" onClick={() => { ctx.apply((a) => W.moveExercise(a, index, 1)); close(); }}><Icon name="down" /> Descer</button>}
      <button type="button" class="opt" onClick={() => { close(); openSheet((c) => <NoteEditor id={item.id} onDone={c} />, "Nota do exercício"); }}><Icon name="note" /> {pinned ? "Editar nota fixada" : "Fixar nota"}</button>
      <button type="button" class="opt danger" onClick={() => { const before = ctx.get(); ctx.apply((a) => W.removeExercise(a, index)); close(); toast("Exercício removido", () => ctx.apply(() => before)); }}><Icon name="trash" /> Remover do treino</button>
    </div>
  ), name);
  const target = item.target ? targetText({ ...item.target, sets: item.sets, weight: item.weight }, (v) => formatLoad(v, ctx.unit)) : null;
  const range = W.repRange(item);
  const showSummary = () => openSheet((close) => <ExerciseSummary id={item.id} ctx={ctx} close={close} />, name);
  return (
    <section class="block" aria-label={name}>
      <div class="block-head">
        <button type="button" class="wk-thumb" onClick={showSummary} aria-label={`Ver execução e recordes: ${name}`}><Thumb id={item.id} clip /></button>
        <div class="body">
          <h2><button type="button" class="wk-name" onClick={showSummary}>{name}</button></h2>
          {target && <div class="co-target"><b>Alvo</b> {target}</div>}
          {!target && range && <div class="small muted num">Faixa {range.min}–{range.max} reps</div>}
          {item.note && <div class="small muted">{item.note}</div>}
        </div>
        {complete && <button type="button" class="iconbtn" aria-label={`Recolher ${name}`} aria-expanded="true" onClick={() => ctx.toggle(key)}><Icon name="up" /></button>}
        <button type="button" class="iconbtn" aria-label={`Opções de ${name}`} onClick={menu}><Icon name="more" /></button>
      </div>
      {pinned && <div class="pinned"><NoteText text={pinned} /></div>}
      <div class={`sets wk${ctx.mode === "edit" ? " edit" : ""}`}>
        <div class="set head" aria-hidden="true"><span>Série</span><span>Anterior</span><span>{ctx.unit}</span><span>Reps</span>{ctx.mode === "live" && <span><Icon name="check" size={14} /></span>}</div>
        {row.map((_, set) => <SetRow key={set} state={state} index={index} set={set} previous={previous} hintFrom={hintFrom} ctx={ctx} best={best} info={info}
          isNext={ctx.next?.index === index && ctx.next?.set === set} />)}
      </div>
      <button type="button" class="btn sm wide" onClick={() => ctx.apply((a) => W.addSet(a, index))}><Icon name="plus" /> Adicionar série</button>
    </section>
  );
}

// Exercícios do treino, com bi-set/tri-set/circuito juntos num bloco rotulado.
export function WorkoutBody({ state, ctx }) {
  const exercises = state.plan.exercises;
  const blocks = W.groupBlocks(exercises);
  const out = [];
  let i = 0;
  while (i < exercises.length) {
    const block = blocks.find((b) => b.start === i);
    if (block) {
      const members = [];
      for (let k = block.start; k <= block.end; k++) members.push(<ExerciseBlock key={`${exercises[k].id}-${k}`} state={state} index={k} ctx={ctx} />);
      out.push(
        <div class="wk-group" key={`g-${block.letter}-${i}`} role="group" aria-label={`${block.name}: ${exercises.slice(block.start, block.end + 1).map((e) => exerciseName(e.id)).join(", ")}`}>
          <div class="wk-group-head"><span class="tag">{block.name}</span><span class="small muted">Alterne as séries; descanso no fim da rodada</span></div>
          {members}
        </div>
      );
      i = block.end + 1;
    } else {
      out.push(<ExerciseBlock key={`${exercises[i].id}-${i}`} state={state} index={i} ctx={ctx} />);
      i++;
    }
  }
  return <>{out}</>;
}

function RestBar({ active, ctx }) {
  const left = Math.max(0, Math.ceil((active.restUntil - Date.now()) / 1000));
  const [announced, setAnnounced] = useState(false);
  useEffect(() => { setAnnounced(false); }, [active.restUntil]);
  useEffect(() => {
    if (left === 0 && active.restUntil && !announced) {
      setAnnounced(true);
      vibrate([200, 100, 200]);
      const next = nextLine(active, ctx);
      ctx.announce(next ? `Descanso concluído. Próxima: ${next}` : "Descanso concluído.");
      toast("Descanso concluído");
      Promise.resolve(ctx.apply((a) => ({ ...a, restUntil: 0 }))).then(scrollToNext);
    }
  }, [left]);
  if (!left) return null;
  const total = active.restTotal || active.rest || 1;
  const shift = (delta) => ctx.apply((a) => ({ ...a, restUntil: Math.max(Date.now(), a.restUntil + delta * 1000), restTotal: Math.max(1, (a.restTotal || a.rest || 1) + delta) }));
  const next = nextLine(active, ctx);
  return (
    <div class="restbar wk-rest" role="timer" aria-label="Descanso">
      <div class="meter" aria-hidden="true"><i style={`width:${Math.min(100, (left / total) * 100)}%`} /></div>
      <div class="wk-rest-top">
        <button type="button" class="btn sm num" onClick={() => shift(-15)} aria-label="Menos 15 segundos">−15</button>
        <span class="wk-rest-time num">{clock(left)}</span>
        <button type="button" class="btn sm num" onClick={() => shift(15)} aria-label="Mais 15 segundos">+15</button>
        <button type="button" class="btn sm primary" onClick={() => { Promise.resolve(ctx.apply((a) => ({ ...a, restUntil: 0 }))).then(scrollToNext); }}>Pular</button>
      </div>
      {next && <p class="wk-rest-next">Próxima: <b>{next}</b></p>}
    </div>
  );
}

function FinishSheet({ active, close, unit }) {
  const [note, setNoteText] = useState("");
  const canUpdatePlan = Boolean(active.plan.id) && !active.plan.mesocycleId; // a semana do mesociclo não muda a ficha
  const [updatePlan, setUpdatePlan] = useState(canUpdatePlan);
  const stats = W.workoutStats(active);
  const pending = stats.total - stats.done;
  const finish = async () => {
    if (!stats.done) { toast("Conclua pelo menos uma série ou descarte o treino."); return; }
    const { session } = await finishActive({ note, updatePlan });
    close();
    openIn("train", "workout-done", { id: session.id });
  };
  return (
    <div class="section">
      <div class="stats">
        <div><span class="small muted">Duração</span><strong class="num">{clock((Date.now() - active.started) / 1000)}</strong></div>
        <div><span class="small muted">Volume</span><strong class="num">{num0(fromKg(stats.volume, unit))} {unit}</strong></div>
        <div><span class="small muted">Séries</span><strong class="num">{stats.done}</strong></div>
      </div>
      {pending > 0 && <p class="small muted">{pending} {pending === 1 ? "série não concluída fica" : "séries não concluídas ficam"} de fora do histórico.</p>}
      <Field id="wk-finish-note" label="Nota do treino (opcional)">
        <textarea class="field-in" {...fieldProps("wk-finish-note")} rows={3} maxLength={1000} placeholder="Ex.: dormi mal, carga mais leve" value={note} onInput={(e) => setNoteText(e.currentTarget.value)} />
      </Field>
      {canUpdatePlan && <label class="row" style="padding:0;min-height:44px"><div class="body"><h3>Atualizar ficha com as cargas de hoje</h3></div>
        <input type="checkbox" checked={updatePlan} onChange={(e) => setUpdatePlan(e.currentTarget.checked)} /></label>}
      <button class="btn primary wide" type="button" onClick={finish}><Icon name="check" /> Salvar treino</button>
      <button class="ghost danger" type="button" onClick={() => { close(); confirm({ title: `Descartar "${active.plan.name}"?`, text: "As séries deste treino não serão salvas.", action: "Descartar treino", danger: true, onConfirm: discardWorkout }); }}>Descartar treino</button>
    </div>
  );
}

export function WorkoutScreen() {
  const active = activeWorkout.value;
  useTick(Boolean(active));
  const [expanded, setExpanded] = useState(() => new Set());
  const [said, setSaid] = useState("");
  if (!active) return null;
  const unit = currentUnit();
  const sessions = mySessions.value;
  const apply = (fn) => {
    const current = activeWorkout.value;
    if (!current) return Promise.resolve();
    return saveWorkout(fn(current)).catch(() => toast("Não foi possível salvar a série."));
  };
  const ctx = {
    mode: "live", unit, sessions, apply, get: () => activeWorkout.value, infoOf: infoFor(unit),
    next: W.nextPending(active), expanded,
    toggle: (key) => setExpanded((s) => { const n = new Set(s); if (n.has(key)) n.delete(key); else n.add(key); return n; }),
    onDone: (saved, isRecord) => Promise.resolve(saved).then(() => {
      vibrate(isRecord() ? [40, 70, 90] : 30);
      scrollToNext();
    }),
    announce: setSaid
  };
  const stats = W.workoutStats(active);
  const add = () => openSheet((close) => <ExercisePicker exclude={active.plan.exercises.map((e) => e.id)} onPick={(ids) => {
    apply((a) => ids.reduce((next, id) => W.addExercise(next, id), a));
    close();
  }} />, "Adicionar exercícios");
  return (
    <div class="workout" role="dialog" aria-label="Treino em andamento">
      <div class="inner">
        <header class="topbar">
          <button class="iconbtn" type="button" aria-label="Minimizar treino" onClick={() => { workoutOpen.value = false; }}><Icon name="min" /></button>
          <div class="grow"><h1 class="page">{active.plan.name}</h1></div>
          <button class="btn sm primary" type="button" onClick={() => openSheet((close) => <FinishSheet active={activeWorkout.value || active} close={close} unit={unit} />, "Finalizar treino")}>Finalizar</button>
        </header>
        <div class="wsum">
          <div><span class="small muted">Duração</span><strong class="num live">{clock((Date.now() - active.started) / 1000)}</strong></div>
          <div><span class="small muted">Volume</span><strong class="num">{num0(fromKg(stats.volume, unit))} {unit}</strong></div>
          <div><span class="small muted">Séries</span><strong class="num">{stats.done} de {stats.total}</strong></div>
        </div>
        {active.plan.note && <div class="pinned"><NoteText text={active.plan.note} /></div>}
        <WorkoutBody state={active} ctx={ctx} />
        {!active.plan.exercises.length && <p class="small muted">Treino livre: adicione os exercícios conforme for fazendo.</p>}
        <button class="btn wide" type="button" onClick={add}><Icon name="plus" /> Adicionar exercício</button>
      </div>
      <RestBar active={active} ctx={ctx} />
      <div class="sr-only" aria-live="assertive" role="status">{said}</div>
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
