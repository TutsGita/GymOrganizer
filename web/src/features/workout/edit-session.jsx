// Editar uma sessão salva e registrar um treino esquecido. Usa as mesmas peças de séries do treino ativo
// (WorkoutBody em modo "edit": sem cronômetro, descanso, destaque nem botão de concluir), com data, início
// e duração editáveis. Salvar substitui a sessão inteira; os recordes são recalculados na leitura (e `prs`,
// a contagem gravada, é refeita contra os treinos anteriores a ela).
//
// API para o Histórico (frente A2): openSessionEditor(sessionId) e openPastSession().
import { useRef, useState } from "preact/hooks";
import { activeProfileId, data, myPlans, mySessions, put } from "../../data/store.js";
import { back, open, openSheet, toast } from "../../app/router.js";
import * as W from "../../domain/workout.js";
import { exerciseName, getExercise } from "../../catalog/catalog.js";
import { newId } from "../../core/ids.js";
import { isValidDate, isValidTime, localDateOf, localEpoch, localTimeOf } from "../../domain/calendar.js";
import { sessionTime } from "../../domain/stats.js";
import { Icon } from "../../ui/icons.jsx";
import { Empty, Field, Section, TopBar, fieldProps } from "../../ui/kit.jsx";
import { ExercisePicker } from "../train/library.jsx";
import { useLeaveGuard } from "../train/edit.jsx";
import { WorkoutBody, infoFor } from "./screen.jsx";
import { currentUnit } from "./unit.js";
import "./workout.css";

export const openSessionEditor = (sessionId) => open("session-edit", { id: sessionId });
export const openPastSession = () => open("session-edit", { past: true });

const num = (v) => (v === null || v === undefined || v === "" ? null : Number(v));
// No editor toda série conta como feita; na hora de salvar saem as que ficaram sem repetições.
const checkAll = (s) => ({ ...s, restUntil: 0, restTotal: 0, checked: s.log.map((l) => l.sets.map(() => true)) });

function stateFromSession(session) {
  const records = session.records || [];
  return checkAll({
    key: "edit",
    plan: { id: session.planId ?? null, name: session.name || "Treino", note: "", exercises: records.map((r) => {
      const work = (r.sets || []).filter((s) => s.kind !== "warmup");
      const top = work.at(-1) || r.sets?.[0] || {};
      return { id: r.id, sets: (r.sets || []).length, reps: num(top.reps) ?? 10, weight: num(top.weight) ?? 0 };
    }) },
    profileId: session.profileId, program: session.program ?? null, mode: "edit", rest: 0, started: session.started,
    checked: [],
    log: records.map((r) => ({ method: r.method || "normal", note: r.note || "", sets: (r.sets || []).map(({ number, ...rest }) => ({ ...rest })) }))
  });
}

function stateFromPlan(plan, profileId) {
  const active = W.normalizeActive(W.startWorkout(plan, { profileId, rest: 0, now: Date.now() }));
  active.log.forEach((log, i) => {
    const item = active.plan.exercises[i];
    log.sets.forEach((s) => { s.weight = num(item.weight); s.reps = num(item.reps); });
  });
  return checkAll({ ...active, key: "edit" });
}

const emptyState = (profileId) => checkAll({ ...W.startWorkout({ id: null, name: "Treino", exercises: [] }, { profileId, rest: 0 }), key: "edit" });

function validateForm(form, now = Date.now()) {
  const errors = {};
  if (!form.name.trim()) errors.name = "Informe o nome do treino.";
  if (!isValidDate(form.date)) errors.date = "Escolha a data.";
  if (!isValidTime(form.time)) errors.time = "Escolha o horário.";
  const minutes = Number(form.minutes);
  if (!/^\d+$/.test(String(form.minutes).trim()) || minutes < 1 || minutes > 600) errors.minutes = "De 1 a 600 minutos.";
  if (!errors.date && !errors.time && localEpoch(form.date, form.time) > now) errors.time = "Use um horário que já passou.";
  return errors;
}
const FORM_ORDER = ["name", "date", "time", "minutes"];

export function SessionEditor({ id }) {
  const unit = currentUnit();
  const session = id ? data.value.sessions.find((s) => s.id === id) : null;
  const [form, setForm] = useState(() => {
    if (session) {
      const start = session.started ?? sessionTime(session);
      const seconds = session.seconds ?? Math.max(60, Math.round(((session.ended ?? start) - start) / 1000));
      return { name: session.name || "Treino", date: localDateOf(start), time: localTimeOf(start), minutes: String(Math.max(1, Math.round(seconds / 60))), note: session.note || "" };
    }
    const start = Date.now() - 60 * 60 * 1000;
    return { name: "", date: localDateOf(start), time: localTimeOf(start), minutes: "60", note: "" };
  });
  const [state, setState] = useState(() => (session ? stateFromSession(session) : emptyState(activeProfileId.value)));
  const [shown, setShown] = useState(() => new Set());
  const [saving, setSaving] = useState(false);
  const stateRef = useRef(state);
  stateRef.current = state;
  const formRef = useRef();
  const initial = useRef(null);
  const snapshot = JSON.stringify([form, state]);
  if (initial.current === null) initial.current = snapshot;
  const leave = useLeaveGuard(snapshot !== initial.current, session ? "As mudanças neste treino não foram salvas." : "Este treino ainda não foi registrado.");

  if (id && !session) return <div class="view"><TopBar title="Treino" search={false} /><Empty title="Treino não encontrado" text="Ele foi excluído ou pertence a outro perfil." /></div>;

  const errors = validateForm(form);
  const err = (f) => (shown.has(f) ? errors[f] : undefined);
  const show = (f) => setShown((s) => new Set(s).add(f));
  const setField = (f, value) => {
    setForm((x) => ({ ...x, [f]: value }));
    if (shown.has(f)) setShown((s) => { const n = new Set(s); n.delete(f); return n; });
  };
  const startedAt = !errors.date && !errors.time ? localEpoch(form.date, form.time) : Date.now();
  const ctx = {
    mode: "edit", unit, get: () => stateRef.current, infoOf: infoFor(unit),
    apply: (fn) => setState((s) => checkAll(fn(s))),
    sessions: mySessions.value.filter((s) => s.id !== id && sessionTime(s) < startedAt),
    next: null, expanded: new Set(), toggle: () => {}, onDone: () => {}, announce: () => {}
  };
  const add = () => openSheet((close) => <ExercisePicker exclude={state.plan.exercises.map((e) => e.id)} onPick={(ids) => {
    ctx.apply((a) => ids.reduce((next, eid) => W.addExercise(next, eid), a));
    close();
  }} />, "Adicionar exercícios");
  const applyPlan = (plan) => {
    const before = { state, form };
    setState(stateFromPlan(plan, activeProfileId.value));
    setField("name", plan.name);
    toast(`Exercícios de "${plan.name}"`, () => { setState(before.state); setForm(before.form); });
  };

  const save = async (event) => {
    event?.preventDefault?.();
    if (Object.keys(errors).length) {
      setShown(new Set(Object.keys(errors)));
      const first = FORM_ORDER.find((f) => errors[f]);
      const el = formRef.current?.querySelector(`#se-${first}`);
      el?.focus?.();
      el?.scrollIntoView?.({ block: "center" });
      return;
    }
    const checked = state.log.map((l) => l.sets.map((s) => Number(s.reps) > 0));
    if (!checked.flat().some(Boolean)) { toast("Preencha as repetições de pelo menos uma série."); return; }
    setSaving(true);
    try {
      const started = localEpoch(form.date, form.time);
      const ended = started + Number(form.minutes) * 60000;
      const built = W.finishWorkout({ ...state, started, plan: { ...state.plan, name: form.name.trim() }, checked }, {
        id: session?.id || newId("sessao"), note: form.note,
        nameOf: (eid) => exerciseName(eid), musclesOf: (eid) => getExercise(eid)?.primaryMuscles || [], now: ended
      });
      const record = { ...(session || {}), ...built, profileId: session?.profileId ?? activeProfileId.value, order: session?.order ?? -started };
      if (!form.note.trim()) delete record.note;
      const prior = mySessions.value.filter((s) => s.id !== record.id && sessionTime(s) < ended);
      const { records } = W.summarize(record, prior);
      if (records.length) record.prs = records.length; else delete record.prs;
      await put("sessions", record);
      leave.current = false;
      back();
      toast(session ? "Treino atualizado" : "Treino registrado");
    } catch (error) {
      setSaving(false);
      toast("Não foi possível salvar: " + (error?.message || error));
    }
  };

  const plans = myPlans.value;
  return (
    <div class="view">
      <TopBar title={session ? "Editar treino" : "Registrar treino"} search={false} action={<button class="ghost" type="button" onClick={save}>Salvar</button>} />
      <form class="form" ref={formRef} noValidate onSubmit={save}>
        {!session && plans.length > 0 && (
          <div class="field">
            <span class="field-label" id="se-plan-label">Começar de uma ficha (opcional)</span>
            <div class="chips scroll" role="group" aria-labelledby="se-plan-label">
              {plans.map((p) => <button type="button" class="chip" key={p.id} aria-pressed={state.plan.id === p.id} onClick={() => applyPlan(p)}>{p.name}</button>)}
            </div>
          </div>
        )}
        <Field id="se-name" label="Nome" error={err("name")}>
          <input class="field-in" {...fieldProps("se-name", err("name"))} maxLength={65} placeholder="Ex.: Treino A" autoComplete="off"
            value={form.name} onInput={(e) => setField("name", e.currentTarget.value)} onBlur={() => show("name")} />
        </Field>
        <div class="field-pair">
          <Field id="se-date" label="Data" error={err("date")}>
            <input class="field-in num" type="date" {...fieldProps("se-date", err("date"))} max={localDateOf(Date.now())} value={form.date}
              onInput={(e) => setField("date", e.currentTarget.value)} onBlur={() => show("date")} />
          </Field>
          <Field id="se-time" label="Início" error={err("time")}>
            <input class="field-in num" type="time" {...fieldProps("se-time", err("time"))} value={form.time}
              onInput={(e) => setField("time", e.currentTarget.value)} onBlur={() => show("time")} />
          </Field>
        </div>
        <Field id="se-minutes" label="Duração (min)" error={err("minutes")}>
          <input class="field-in num short" type="text" inputMode="numeric" maxLength={3} {...fieldProps("se-minutes", err("minutes"))} value={form.minutes}
            onInput={(e) => setField("minutes", e.currentTarget.value)} onBlur={() => show("minutes")} />
        </Field>
        <Section label={`Exercícios · ${state.plan.exercises.length}`}>
          <div class="wk-edit-list">
            <WorkoutBody state={state} ctx={ctx} />
          </div>
          {!state.plan.exercises.length && <p class="small muted">Adicione os exercícios que você fez. Séries sem repetições ficam de fora.</p>}
          <button class="btn wide" type="button" onClick={add}><Icon name="plus" /> Adicionar exercício</button>
        </Section>
        <Field id="se-note" label="Nota do treino (opcional)">
          <textarea class="field-in" {...fieldProps("se-note")} rows={3} maxLength={1000} value={form.note} onInput={(e) => setField("note", e.currentTarget.value)} />
        </Field>
        <div class="form-actions">
          <button class="btn primary wide" type="submit" aria-busy={saving ? "true" : undefined}><Icon name="check" /> {saving ? "Salvando…" : session ? "Salvar alterações" : "Registrar treino"}</button>
        </div>
      </form>
    </div>
  );
}
