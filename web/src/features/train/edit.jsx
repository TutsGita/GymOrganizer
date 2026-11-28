import { useState } from "preact/hooks";
import { data, myPlans } from "../../data/store.js";
import { back, confirm, open, openSheet, toast, replace, currentPage } from "../../app/router.js";
import { deletePlan, savePlan, saveProgram } from "../../app/actions.js";
import { Icon } from "../../ui/icons.jsx";
import { Section, Thumb, TopBar, Seg } from "../../ui/kit.jsx";
import { exerciseName } from "../../catalog/catalog.js";
import { parseDecimal, num2 } from "../../core/numbers.js";
import { ExercisePicker } from "./library.jsx";
import { WEEK_DAYS, slotLabel } from "../../domain/programs.js";
import { remove as removeRecord } from "../../data/store.js";

const copy = (v) => JSON.parse(JSON.stringify(v));

export function PlanEditor({ id }) {
  const existing = data.value.plans.find((p) => p.id === id);
  const [draft, setDraft] = useState(() => existing ? copy(existing) : { name: "", note: "", exercises: [] });
  const set = (patch) => setDraft({ ...draft, ...patch });
  const setRow = (index, patch) => set({ exercises: draft.exercises.map((row, i) => (i === index ? { ...row, ...patch } : row)) });
  const move = (index, delta) => {
    const rows = [...draft.exercises];
    const [row] = rows.splice(index, 1);
    rows.splice(index + delta, 0, row);
    set({ exercises: rows });
  };
  const add = () => openSheet((close) => <ExercisePicker exclude={draft.exercises.map((e) => e.id)} onPick={(ids) => {
    setDraft((d) => ({ ...d, exercises: [...d.exercises, ...ids.map((eid) => ({ id: eid, sets: 3, reps: 10, weight: 0, note: "" }))] }));
    close();
  }} />, "Adicionar exercícios");
  const save = async (event) => {
    event.preventDefault();
    const name = draft.name.trim();
    if (!name) { toast("Informe o nome da ficha."); return; }
    if (!draft.exercises.length) { toast("Adicione pelo menos um exercício."); return; }
    const rows = [];
    for (const row of draft.exercises) {
      const weight = parseDecimal(String(row.weight ?? 0));
      const sets = Number(row.sets), reps = Number(row.reps);
      if (weight === null || weight < 0 || weight > 9999) { toast(`Carga inválida em ${exerciseName(row.id)}.`); return; }
      if (!(sets >= 1 && sets <= 30) || !(reps >= 1 && reps <= 999)) { toast(`Séries ou repetições inválidas em ${exerciseName(row.id)}.`); return; }
      rows.push({ ...row, weight: Math.round(weight * 100) / 100, sets, reps, note: (row.note || "").trim() });
    }
    const saved = await savePlan({ ...draft, name, note: (draft.note || "").trim(), exercises: rows });
    toast("Ficha salva");
    // Editando a partir da página da ficha, volta para ela; ficha nova abre a página no lugar do editor.
    if (existing) back(); else replace("plan", { id: saved.id });
  };
  return (
    <form class="view" onSubmit={save}>
      <TopBar title={existing ? "Editar ficha" : "Nova ficha"} search={false} action={<button class="ghost" type="submit">Salvar</button>} />
      <label class="section"><span class="label">Nome</span><input class="field-in" maxLength={65} placeholder="Ex.: Treino A · Peito e tríceps" value={draft.name} onInput={(e) => set({ name: e.currentTarget.value })} /></label>
      <label class="section"><span class="label">Nota da ficha</span><textarea class="field-in" maxLength={500} rows={2} placeholder="Use [[Nome do exercício]] para criar um link" value={draft.note} onInput={(e) => set({ note: e.currentTarget.value })} /></label>
      <Section label={`Exercícios · ${draft.exercises.length}`}>
        {draft.exercises.map((row, index) => (
          <div class="group edit-ex" key={`${row.id}-${index}`}>
            <div class="row"><Thumb id={row.id} /><div class="body"><h3>{exerciseName(row.id)}</h3></div>
              <button type="button" class="iconbtn" aria-label="Subir" disabled={index === 0} onClick={() => move(index, -1)}><Icon name="up" /></button>
              <button type="button" class="iconbtn" aria-label="Descer" disabled={index === draft.exercises.length - 1} onClick={() => move(index, 1)}><Icon name="down" /></button>
              <button type="button" class="iconbtn danger" aria-label={`Remover ${exerciseName(row.id)}`} onClick={() => set({ exercises: draft.exercises.filter((_, i) => i !== index) })}><Icon name="trash" /></button>
            </div>
            <div class="fields3">
              <label><span class="label">Séries</span><input class="field-in num" type="number" inputmode="numeric" min="1" max="30" value={row.sets} onInput={(e) => setRow(index, { sets: e.currentTarget.value })} /></label>
              <label><span class="label">Reps</span><input class="field-in num" type="number" inputmode="numeric" min="1" max="999" value={row.reps} onInput={(e) => setRow(index, { reps: e.currentTarget.value })} /></label>
              <label><span class="label">kg</span><input class="field-in num" inputmode="decimal" value={typeof row.weight === "number" ? num2(row.weight) : row.weight} onInput={(e) => setRow(index, { weight: e.currentTarget.value })} /></label>
            </div>
            <input class="field-in note-in" maxLength={500} placeholder="Nota do exercício (opcional)" value={row.note || ""} onInput={(e) => setRow(index, { note: e.currentTarget.value })} />
          </div>
        ))}
        <button class="btn wide" type="button" onClick={add}><Icon name="plus" /> Adicionar exercício</button>
      </Section>
      <button class="btn primary wide" type="submit"><Icon name="check" /> Salvar ficha</button>
      {existing && <button class="ghost danger" type="button" onClick={() => confirm({ title: "Excluir ficha?", text: "O histórico continua salvo.", action: "Excluir ficha", danger: true, onConfirm: async () => { await deletePlan(existing.id); back(); if (currentPage()?.name === "plan") back(); toast("Ficha excluída"); } })}><Icon name="trash" /> Excluir ficha</button>}
    </form>
  );
}

export function ProgramEditor({ id }) {
  const existing = data.value.programs.find((p) => p.id === id);
  const plans = myPlans.value;
  const [name, setName] = useState(existing?.name || "");
  const [mode, setMode] = useState(existing?.mode || "sequence");
  const [sequence, setSequence] = useState(existing?.mode === "sequence" ? [...existing.slots] : [plans[0]?.id || ""]);
  const [weekly, setWeekly] = useState(existing?.mode === "weekly" ? [...existing.slots] : Array(7).fill(""));
  const slots = mode === "weekly" ? weekly : sequence;
  const setSlots = mode === "weekly" ? setWeekly : setSequence;
  const options = [...plans];
  for (const sid of slots) if (sid && !options.some((p) => p.id === sid)) { const p = data.value.plans.find((x) => x.id === sid); if (p) options.push(p); }
  const save = async (event) => {
    event.preventDefault();
    if (!name.trim() || !slots.some(Boolean)) { toast("Informe um nome e escolha pelo menos uma ficha."); return; }
    await saveProgram({ ...existing, id: existing?.id, name: name.trim(), mode, slots: [...slots] });
    toast("Rotina salva");
    back();
  };
  return (
    <form class="view" onSubmit={save}>
      <TopBar title={existing ? "Editar rotina" : "Nova rotina"} search={false} action={<button class="ghost" type="submit">Salvar</button>} />
      <label class="section"><span class="label">Nome</span><input class="field-in" maxLength={65} placeholder="Ex.: Hipertrofia ABC" value={name} onInput={(e) => setName(e.currentTarget.value)} /></label>
      <Seg label="Organização" value={mode} onChange={setMode} options={[["sequence", "Sequência A/B/C"], ["weekly", "Dias da semana"]]} />
      <p class="small muted">{mode === "weekly" ? "A Início sugere a ficha do dia da semana." : "Ao terminar um treino, a rotina passa para a próxima ficha."}</p>
      <Section label="Fichas">
        <div class="group">
          {slots.map((value, index) => (
            <div class="row" key={index}>
              <span class="tile accent num">{slotLabel(mode, index).slice(0, 3)}</span>
              <select class="field-in grow" aria-label={mode === "weekly" ? WEEK_DAYS[index] : `Etapa ${slotLabel(mode, index)}`} value={value} onChange={(e) => setSlots(slots.map((s, i) => (i === index ? e.currentTarget.value : s)))}>
                <option value="">{mode === "weekly" ? "Descanso" : "Escolha uma ficha"}</option>
                {options.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select>
              {mode === "sequence" && slots.length > 1 && <button type="button" class="iconbtn" aria-label="Remover etapa" onClick={() => setSlots(slots.filter((_, i) => i !== index))}><Icon name="x" /></button>}
            </div>
          ))}
        </div>
        {mode === "sequence" && slots.length < 26 && <button class="ghost" type="button" onClick={() => setSlots([...slots, ""])}><Icon name="plus" /> Adicionar etapa</button>}
      </Section>
      {!plans.length && <p class="small muted">Crie uma ficha antes de montar a rotina. <a href="#" onClick={(e) => { e.preventDefault(); open("plan-edit", {}); }}>Nova ficha</a></p>}
      <button class="btn primary wide" type="submit"><Icon name="check" /> Salvar rotina</button>
      {existing && <button class="ghost danger" type="button" onClick={() => confirm({ title: "Excluir rotina?", text: "As fichas continuam salvas.", action: "Excluir rotina", danger: true, onConfirm: async () => { await removeRecord("programs", existing.id); back(); toast("Rotina excluída"); } })}><Icon name="trash" /> Excluir rotina</button>}
    </form>
  );
}
