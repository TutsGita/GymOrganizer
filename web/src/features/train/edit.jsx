import { useEffect, useRef, useState } from "preact/hooks";
import { data, myPlans } from "../../data/store.js";
import { back, confirm, open, openSheet, toast, replace, currentPage, setLeaveGuard } from "../../app/router.js";
import { deletePlan, restDefault, savePlan, saveProgram } from "../../app/actions.js";
import { Icon } from "../../ui/icons.jsx";
import { Field, Section, Thumb, TopBar, Seg, fieldProps } from "../../ui/kit.jsx";
import { exerciseName } from "../../catalog/catalog.js";
import { loadNumber, parseDecimal, toKg } from "../../core/numbers.js";
import { ExercisePicker } from "./library.jsx";
import { WEEK_DAYS, slotLabel } from "../../domain/programs.js";
import { assignGroups, groupBlocks, repRange } from "../../domain/workout.js";
import { remove as removeRecord } from "../../data/store.js";
import { currentUnit } from "../workout/unit.js";
import "../workout/workout.css";

const copy = (v) => JSON.parse(JSON.stringify(v));

// "10" -> { reps: 10 }; "8-12", "8–12" ou "8 a 12" -> { reps: 12, repsMin: 8, repsMax: 12 }; inválido -> null.
export function parseReps(text) {
  const t = String(text ?? "").trim();
  let m = t.match(/^(\d{1,3})$/);
  if (m) { const n = Number(m[1]); return n >= 1 ? { reps: n } : null; }
  m = t.match(/^(\d{1,3})\s*(?:-|–|—|a|até)\s*(\d{1,3})$/i);
  if (!m) return null;
  const a = Number(m[1]), b = Number(m[2]);
  if (a < 1 || b < a) return null;
  return a === b ? { reps: a } : { reps: b, repsMin: a, repsMax: b };
}

// Pergunta "Descartar alterações?" ao voltar com mudanças não salvas. Devolve a ref para liberar a saída.
export function useLeaveGuard(dirty, text) {
  const dirtyRef = useRef(dirty);
  dirtyRef.current = dirty;
  useEffect(() => setLeaveGuard(() => {
    if (!dirtyRef.current) return false;
    confirm({ title: "Descartar alterações?", text, action: "Descartar alterações", danger: true, onConfirm: () => { dirtyRef.current = false; back(); } });
    return true;
  }), []);
  return dirtyRef;
}

let keySeq = 0;
const rowFrom = (item, unit) => {
  const range = repRange(item);
  return {
    ...copy(item), _key: ++keySeq,
    setsText: String(item.sets ?? 3),
    repsText: range ? `${range.min}–${range.max}` : String(item.reps ?? ""),
    weightText: item.weight === null || item.weight === undefined || item.weight === "" ? "" : loadNumber(item.weight, unit),
    restText: item.rest === null || item.rest === undefined || item.rest === "" ? "" : String(item.rest),
    note: item.note || ""
  };
};
// Reagrupa depois de mover/remover: só continuam juntos os vizinhos com a mesma letra.
const regroup = (rows) => assignGroups(rows, rows.map((r, i) => i > 0 && Boolean(r.group) && r.group === rows[i - 1].group));

const FIELDS = ["sets", "reps", "weight", "rest"];

function validatePlan(draft) {
  const errors = {};
  if (!draft.name.trim()) errors.name = "Informe o nome da ficha.";
  if (!draft.exercises.length) errors.exercises = "Adicione pelo menos um exercício.";
  for (const row of draft.exercises) {
    const k = row._key;
    const sets = Number(row.setsText);
    if (!/^\d+$/.test(String(row.setsText).trim()) || sets < 1 || sets > 30) errors[`${k}-sets`] = "De 1 a 30.";
    if (!parseReps(row.repsText)) errors[`${k}-reps`] = "Ex.: 10 ou 8–12.";
    const w = String(row.weightText).trim() === "" ? 0 : parseDecimal(String(row.weightText));
    if (w === null || w < 0 || w > 9999) errors[`${k}-weight`] = "Ex.: 40.";
    const rest = String(row.restText).trim();
    if (rest && (!/^\d+$/.test(rest) || Number(rest) > 900)) errors[`${k}-rest`] = "0 a 900 s.";
  }
  return errors;
}

export function PlanEditor({ id }) {
  const unit = currentUnit();
  const existing = data.value.plans.find((p) => p.id === id);
  const [draft, setDraft] = useState(() => {
    const base = existing ? copy(existing) : { name: "", note: "", exercises: [] };
    return { ...base, note: base.note || "", exercises: base.exercises.map((e) => rowFrom(e, unit)) };
  });
  const initial = useRef(null);
  if (initial.current === null) initial.current = JSON.stringify(draft);
  const dirty = JSON.stringify(draft) !== initial.current;
  const leave = useLeaveGuard(dirty, "As mudanças nesta ficha não foram salvas.");
  const [shown, setShown] = useState(() => new Set());
  const formRef = useRef();
  const errors = validatePlan(draft);
  const err = (f) => (shown.has(f) ? errors[f] : undefined);
  const show = (f) => setShown((s) => new Set(s).add(f));
  const hide = (f) => { if (shown.has(f)) setShown((s) => { const n = new Set(s); n.delete(f); return n; }); };

  const set = (patch) => setDraft((d) => ({ ...d, ...patch }));
  const setRow = (index, patch, field) => {
    setDraft((d) => ({ ...d, exercises: d.exercises.map((row, i) => (i === index ? { ...row, ...patch } : row)) }));
    if (field) hide(field);
  };
  const move = (index, delta) => setDraft((d) => {
    const rows = [...d.exercises];
    const [row] = rows.splice(index, 1);
    rows.splice(index + delta, 0, { ...row, group: undefined });
    return { ...d, exercises: regroup(rows) };
  });
  const removeRow = (index) => {
    const before = draft;
    setDraft((d) => ({ ...d, exercises: regroup(d.exercises.filter((_, i) => i !== index)) }));
    toast("Exercício removido", () => setDraft(before));
  };
  const linkedAt = (rows, i) => i > 0 && Boolean(rows[i].group) && rows[i].group === rows[i - 1].group;
  const toggleLink = (index) => setDraft((d) => {
    const linked = d.exercises.map((_, i) => linkedAt(d.exercises, i));
    linked[index] = !linked[index];
    return { ...d, exercises: assignGroups(d.exercises, linked) };
  });
  const add = () => openSheet((close) => <ExercisePicker exclude={draft.exercises.map((e) => e.id)} onPick={(ids) => {
    setDraft((d) => ({ ...d, exercises: [...d.exercises, ...ids.map((eid) => rowFrom({ id: eid, sets: 3, reps: 10, weight: 0, note: "" }, unit))] }));
    hide("exercises");
    close();
  }} />, "Adicionar exercícios");

  const save = async (event) => {
    event.preventDefault();
    if (Object.keys(errors).length) {
      setShown(new Set(Object.keys(errors)));
      const order = ["name", ...draft.exercises.flatMap((r) => FIELDS.map((f) => `${r._key}-${f}`)), "exercises"];
      const first = order.find((f) => errors[f]);
      const el = formRef.current?.querySelector(first === "exercises" ? "#pe-add" : `#pe-${first}`);
      el?.focus?.();
      el?.scrollIntoView?.({ block: "center" });
      return;
    }
    const rows = draft.exercises.map((row) => {
      const { _key, setsText, repsText, weightText, restText, ...rest } = row;
      const reps = parseReps(repsText);
      const weight = String(weightText).trim() === "" ? 0 : toKg(parseDecimal(String(weightText)), unit) ?? 0;
      const out = { ...rest, sets: Number(setsText), reps: reps.reps, weight, note: (row.note || "").trim() };
      if (reps.repsMin) { out.repsMin = reps.repsMin; out.repsMax = reps.repsMax; } else { delete out.repsMin; delete out.repsMax; }
      if (String(restText).trim()) out.rest = Number(restText); else delete out.rest;
      if (!out.group) delete out.group;
      return out;
    });
    const saved = await savePlan({ ...draft, name: draft.name.trim(), note: (draft.note || "").trim(), exercises: rows });
    leave.current = false;
    toast("Ficha salva");
    // Editando a partir da página da ficha, volta para ela; ficha nova abre a página no lugar do editor.
    if (existing) back(); else replace("plan", { id: saved.id });
  };
  const askDelete = () => confirm({
    title: `Excluir "${existing.name}"?`, text: "A ficha sai das rotinas. O histórico de treinos continua salvo.", action: "Excluir ficha", danger: true,
    onConfirm: async () => { leave.current = false; await deletePlan(existing.id); back(); if (currentPage()?.name === "plan") back(); toast("Ficha excluída"); }
  });

  const blocks = groupBlocks(draft.exercises);
  const blockAt = (i) => blocks.find((b) => i >= b.start && i <= b.end);
  const num = (row, index, field, label, props) => {
    const fid = `pe-${row._key}-${field}`, e = err(`${row._key}-${field}`);
    return (
      <Field id={fid} label={label} error={e}>
        <input class="field-in num" {...fieldProps(fid, e)} autoComplete="off" {...props}
          value={row[`${field}Text`]} onInput={(ev) => setRow(index, { [`${field}Text`]: ev.currentTarget.value }, `${row._key}-${field}`)} onBlur={() => show(`${row._key}-${field}`)} />
      </Field>
    );
  };
  return (
    <div class="view">
      <TopBar title={existing ? "Editar ficha" : "Nova ficha"} search={false} action={<button class="ghost" type="button" onClick={save}>Salvar</button>} />
      <form class="form" ref={formRef} noValidate onSubmit={save}>
        <Field id="pe-name" label="Nome" error={err("name")}>
          <input class="field-in" {...fieldProps("pe-name", err("name"))} maxLength={65} placeholder="Ex.: Treino A · Peito e tríceps" autoComplete="off"
            value={draft.name} onInput={(e) => { set({ name: e.currentTarget.value }); hide("name"); }} onBlur={() => show("name")} />
        </Field>
        <Field id="pe-note" label="Nota da ficha (opcional)" hint="Use [[Nome do exercício]] para criar um link.">
          <textarea class="field-in" {...fieldProps("pe-note", undefined, true)} maxLength={500} rows={2} value={draft.note} onInput={(e) => set({ note: e.currentTarget.value })} />
        </Field>
        <Section label={`Exercícios · ${draft.exercises.length}`}>
          <div class="pe-list">
            {draft.exercises.map((row, index) => {
              const name = exerciseName(row.id);
              const block = blockAt(index);
              const linked = linkedAt(draft.exercises, index);
              return [
                index > 0 && <button type="button" key={`l-${row._key}`} class="ghost pe-link" aria-pressed={linked}
                  aria-label={linked ? `Separar ${name} do exercício de cima` : `Agrupar ${name} com o exercício de cima`} onClick={() => toggleLink(index)}>
                  <Icon name="layers" /> {linked ? "Separar do de cima" : "Agrupar com o de cima"}</button>,
                <div class={`group edit-ex${block ? " grouped" : ""}`} key={row._key}>
                  <div class="row"><Thumb id={row.id} /><div class="body"><h3>{name}</h3>{block && <span class="tag">{block.name} {block.letter}</span>}</div>
                    <button type="button" class="iconbtn" aria-label={`Subir ${name}`} disabled={index === 0} onClick={() => move(index, -1)}><Icon name="up" /></button>
                    <button type="button" class="iconbtn" aria-label={`Descer ${name}`} disabled={index === draft.exercises.length - 1} onClick={() => move(index, 1)}><Icon name="down" /></button>
                    <button type="button" class="iconbtn danger" aria-label={`Remover ${name}`} onClick={() => removeRow(index)}><Icon name="trash" /></button>
                  </div>
                  <div class="pe-grid">
                    {num(row, index, "sets", "Séries", { type: "text", inputMode: "numeric", maxLength: 2 })}
                    {num(row, index, "reps", "Reps", { type: "text", inputMode: "text", maxLength: 9, placeholder: "8–12" })}
                    {num(row, index, "weight", unit, { type: "text", inputMode: "decimal", maxLength: 7 })}
                    {num(row, index, "rest", "Descanso", { type: "text", inputMode: "numeric", maxLength: 3, placeholder: `${restDefault()} s` })}
                  </div>
                  <div class="pe-note">
                    <Field id={`pe-${row._key}-note`} label="Nota (opcional)">
                      <input class="field-in" {...fieldProps(`pe-${row._key}-note`)} maxLength={500} placeholder="Ex.: pegada aberta" value={row.note || ""}
                        onInput={(e) => setRow(index, { note: e.currentTarget.value })} />
                    </Field>
                  </div>
                </div>
              ];
            })}
          </div>
          {draft.exercises.length > 0 && <p class="small muted">Reps aceita faixa (8–12): o treino sobe a carga quando você fecha o topo em todas as séries. Descanso em segundos; vazio usa o padrão.</p>}
          {err("exercises") && <p class="field-msg error" role="alert"><Icon name="alert" size={16} /> {err("exercises")}</p>}
          <button class="btn wide" type="button" id="pe-add" onClick={add}><Icon name="plus" /> Adicionar exercício</button>
        </Section>
        <div class="form-actions">
          <button class="btn primary wide" type="submit"><Icon name="check" /> Salvar ficha</button>
          {existing && <button class="btn wide quiet-danger" type="button" onClick={askDelete}><Icon name="trash" /> Excluir ficha</button>}
        </div>
      </form>
    </div>
  );
}

export function ProgramEditor({ id }) {
  const existing = data.value.programs.find((p) => p.id === id);
  const plans = myPlans.value;
  const [name, setName] = useState(existing?.name || "");
  const [mode, setMode] = useState(existing?.mode || "sequence");
  const [sequence, setSequence] = useState(existing?.mode === "sequence" ? [...existing.slots] : [plans[0]?.id || ""]);
  const [weekly, setWeekly] = useState(existing?.mode === "weekly" ? [...existing.slots] : Array(7).fill(""));
  const [shown, setShown] = useState(() => new Set());
  const formRef = useRef();
  const initial = useRef(null);
  const snapshot = JSON.stringify([name, mode, sequence, weekly]);
  if (initial.current === null) initial.current = snapshot;
  const leave = useLeaveGuard(snapshot !== initial.current, "As mudanças nesta rotina não foram salvas.");
  const slots = mode === "weekly" ? weekly : sequence;
  const setSlots = (next) => { (mode === "weekly" ? setWeekly : setSequence)(next); hideErr("slots"); };
  const options = [...plans];
  for (const sid of slots) if (sid && !options.some((p) => p.id === sid)) { const p = data.value.plans.find((x) => x.id === sid); if (p) options.push(p); }
  const errors = {};
  if (!name.trim()) errors.name = "Informe o nome da rotina.";
  if (!slots.some(Boolean)) errors.slots = "Escolha pelo menos uma ficha.";
  const err = (f) => (shown.has(f) ? errors[f] : undefined);
  const hideErr = (f) => { if (shown.has(f)) setShown((s) => { const n = new Set(s); n.delete(f); return n; }); };
  const save = async (event) => {
    event.preventDefault();
    if (Object.keys(errors).length) {
      setShown(new Set(Object.keys(errors)));
      const el = formRef.current?.querySelector(errors.name ? "#prog-name" : "#prog-slot-0");
      el?.focus?.();
      el?.scrollIntoView?.({ block: "center" });
      return;
    }
    await saveProgram({ ...existing, id: existing?.id, name: name.trim(), mode, slots: [...slots] });
    leave.current = false;
    toast("Rotina salva");
    back();
  };
  const askDelete = () => confirm({
    title: `Excluir "${existing.name}"?`, text: "As fichas da rotina continuam salvas.", action: "Excluir rotina", danger: true,
    onConfirm: async () => { leave.current = false; await removeRecord("programs", existing.id); back(); toast("Rotina excluída"); }
  });
  return (
    <div class="view">
      <TopBar title={existing ? "Editar rotina" : "Nova rotina"} search={false} action={<button class="ghost" type="button" onClick={save}>Salvar</button>} />
      <form class="form" ref={formRef} noValidate onSubmit={save}>
        <Field id="prog-name" label="Nome" error={err("name")}>
          <input class="field-in" {...fieldProps("prog-name", err("name"))} maxLength={65} placeholder="Ex.: Hipertrofia ABC" autoComplete="off" value={name}
            onInput={(e) => { setName(e.currentTarget.value); hideErr("name"); }} onBlur={() => setShown((s) => new Set(s).add("name"))} />
        </Field>
        <Field as="fieldset" id="prog-mode" label="Organização" hint={mode === "weekly" ? "A Início sugere a ficha do dia da semana." : "Ao terminar um treino, a rotina passa para a próxima ficha."}>
          <Seg labelledby="prog-mode-label" value={mode} onChange={setMode} options={[["sequence", "Sequência A/B/C"], ["weekly", "Dias da semana"]]} />
        </Field>
        <Section label="Fichas">
          <div class="group">
            {slots.map((value, index) => (
              <div class="row" key={index}>
                <span class="tile accent num">{slotLabel(mode, index).slice(0, 3)}</span>
                <select class="field-in grow" id={index === 0 ? "prog-slot-0" : undefined} aria-label={mode === "weekly" ? WEEK_DAYS[index] : `Etapa ${slotLabel(mode, index)}`}
                  aria-invalid={err("slots") ? "true" : undefined} aria-describedby={err("slots") ? "prog-slots-msg" : undefined}
                  value={value} onChange={(e) => setSlots(slots.map((s, i) => (i === index ? e.currentTarget.value : s)))}>
                  <option value="">{mode === "weekly" ? "Descanso" : "Escolha uma ficha"}</option>
                  {options.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                </select>
                {mode === "sequence" && slots.length > 1 && <button type="button" class="iconbtn" aria-label={`Remover a etapa ${slotLabel(mode, index)}`} onClick={() => setSlots(slots.filter((_, i) => i !== index))}><Icon name="x" /></button>}
              </div>
            ))}
          </div>
          {err("slots") && <p class="field-msg error" id="prog-slots-msg" role="alert"><Icon name="alert" size={16} /> {err("slots")}</p>}
          {mode === "sequence" && slots.length < 26 && <button class="ghost" type="button" onClick={() => setSlots([...slots, ""])}><Icon name="plus" /> Adicionar etapa</button>}
        </Section>
        {!plans.length && <p class="small muted">Crie uma ficha antes de montar a rotina. <a href="#" onClick={(e) => { e.preventDefault(); open("plan-edit", {}); }}>Criar ficha</a></p>}
        <div class="form-actions">
          <button class="btn primary wide" type="submit"><Icon name="check" /> Salvar rotina</button>
          {existing && <button class="btn wide quiet-danger" type="button" onClick={askDelete}><Icon name="trash" /> Excluir rotina</button>}
        </div>
      </form>
    </div>
  );
}
