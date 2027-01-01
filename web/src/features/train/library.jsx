import { useEffect, useRef, useState } from "preact/hooks";
import { open, replace, toast } from "../../app/router.js";
import { Icon } from "../../ui/icons.jsx";
import { Chips, Empty, Field, Row, Thumb, TopBar, fieldProps } from "../../ui/kit.jsx";
import { catalogState, catalogVersion, exerciseName, loadCatalog, muscleLabel, searchCatalog, setCustomExercises, equipmentLabel } from "../../catalog/catalog.js";
import { MUSCLE_NAMES } from "../../domain/muscles.js";
import { put, data } from "../../data/store.js";
import { newId } from "../../core/ids.js";

const MUSCLES = [["", "Todos"], ...["chest", "lats", "middle back", "shoulders", "biceps", "triceps", "quadriceps", "hamstrings", "glutes", "calves", "abdominals", "forearms", "lower back", "traps"].map((k) => [k, MUSCLE_NAMES[k]])];

function useCatalog() {
  catalogVersion.value; // re-renderiza quando o catálogo carrega
  useEffect(() => { loadCatalog(data.value?.customExercises || []).catch(() => {}); }, []);
  return catalogState.value;
}

function Results({ query, muscle, clip = false, onPick, picked, exclude = [], onCreate }) {
  const state = useCatalog();
  if (state === "error") return <p class="small muted">Não foi possível carregar o catálogo.</p>;
  if (state !== "ready") return <p class="small muted">Carregando exercícios…</p>;
  const found = searchCatalog(query, { muscle, clip });
  return (
    <>
      <p class="small muted">{query || muscle || clip ? `${found.length >= 60 ? "60+" : found.length} resultados` : "Seus exercícios e os mais usados"}</p>
      <div class="group">
        {found.map((item) => {
          const added = exclude.includes(item.id), on = picked?.includes(item.id);
          return <Row key={item.id} class="ex-row" lead={<Thumb id={item.id} clip />} title={exerciseName(item.id)}
            meta={[(item.primaryMuscles || []).map(muscleLabel).join(", "), equipmentLabel(item.equipment)].filter(Boolean).join(" · ")}
            end={picked ? <span class={`check-sq${on || added ? " on" : ""}`}><Icon name={added ? "check" : on ? "check" : "plus"} size={18} /></span> : undefined}
            chevron={!picked} onClick={added ? undefined : () => onPick(item.id)} />;
        })}
      </div>
      {!found.length && (query.trim() && onCreate
        ? <Empty title={`Nenhum exercício com "${query.trim()}"`} text="Crie o seu com esse nome. Ele entra na biblioteca e no histórico como os outros."
          action={<button class="btn primary" type="button" onClick={() => onCreate(query.trim())}><Icon name="plus" /> Criar "{query.trim()}"</button>} />
        : <p class="small muted">Nenhum exercício encontrado.</p>)}
    </>
  );
}

export function LibraryScreen() {
  const [query, setQuery] = useState("");
  const [muscle, setMuscle] = useState("");
  const [clip, setClip] = useState(false);
  return (
    <div class="view library">
      <TopBar root title="Exercícios" search={false} action={<button class="iconbtn" type="button" aria-label="Criar exercício" onClick={() => open("custom-exercise")}><Icon name="plus" /></button>} />
      <input class="field-in" type="search" aria-label="Buscar exercício" placeholder="Nome, músculo ou equipamento" value={query} onInput={(e) => setQuery(e.currentTarget.value)} />
      <Chips scroll label="Filtros" options={MUSCLES} value={muscle} onChange={setMuscle}>
        <button type="button" class="chip" aria-pressed={clip} onClick={() => setClip(!clip)}><Icon name="video" size={18} /> Com vídeo</button>
      </Chips>
      <Results query={query} muscle={muscle} clip={clip} onPick={(id) => open("exercise", { id })} onCreate={(name) => open("custom-exercise", { name })} />
    </div>
  );
}

// autoFocus = false quando o seletor fica abaixo de outro conteúdo (ex.: sugestões do "Trocar exercício"),
// para o teclado não abrir e rolar a folha.
export function ExercisePicker({ onPick, exclude = [], single = false, autoFocus = true }) {
  const [query, setQuery] = useState("");
  const [muscle, setMuscle] = useState("");
  const [picked, setPicked] = useState([]);
  const [creating, setCreating] = useState(null); // nome do exercício novo sendo criado dentro da folha
  const input = useRef();
  useEffect(() => { if (autoFocus) setTimeout(() => input.current?.focus(), 50); }, []);
  const toggle = (id) => {
    if (single) { onPick([id]); return; }
    setPicked(picked.includes(id) ? picked.filter((x) => x !== id) : [...picked, id]);
  };
  // Criado aqui, o exercício já entra (no treino, na ficha) junto com os marcados.
  if (creating !== null) {
    return <CustomExerciseForm initialName={creating} submitLabel="Criar e adicionar" onCancel={() => setCreating(null)}
      onSaved={(item) => onPick(single ? [item.id] : [...picked, item.id])} />;
  }
  return (
    <div class="section">
      <input ref={input} class="field-in" type="search" aria-label="Buscar exercício" placeholder="Ex.: supino, peito, halteres" value={query} onInput={(e) => setQuery(e.currentTarget.value)} />
      <Chips scroll label="Músculo" options={MUSCLES} value={muscle} onChange={setMuscle} />
      <Results query={query} muscle={muscle} onPick={toggle} picked={single ? undefined : picked} exclude={exclude} onCreate={setCreating} />
      {!single && <div class="sheet-foot"><button class="btn primary wide" type="button" disabled={!picked.length} onClick={() => onPick(picked)}>
        {picked.length ? `Adicionar ${picked.length}` : "Escolha os exercícios"}</button></div>}
    </div>
  );
}

const CUSTOM_ORDER = ["name", "muscles"];

// Formulário de exercício próprio: página "custom-exercise" e, dentro do seletor, folha que cria e adiciona.
export function CustomExerciseForm({ initialName = "", onSaved, onCancel, submitLabel = "Salvar exercício" }) {
  const [name, setName] = useState(initialName || "");
  const [equipment, setEquipment] = useState("");
  const [muscles, setMuscles] = useState([]);
  const [shown, setShown] = useState(() => new Set());
  const formRef = useRef();
  const errors = {};
  if (!name.trim()) errors.name = "Informe o nome do exercício.";
  if (!muscles.length) errors.muscles = "Escolha pelo menos um grupo muscular.";
  const err = (f) => (shown.has(f) ? errors[f] : undefined);
  const show = (f) => setShown((s) => new Set(s).add(f));
  const save = async (event) => {
    event.preventDefault();
    if (Object.keys(errors).length) {
      setShown(new Set(Object.keys(errors)));
      const first = CUSTOM_ORDER.find((f) => errors[f]);
      const el = formRef.current?.querySelector(`#cx-${first}`);
      el?.focus?.();
      el?.scrollIntoView?.({ block: "center" });
      return;
    }
    const list = data.value.customExercises;
    const item = { id: newId("custom"), name: name.trim(), equipment: equipment.trim(), primaryMuscles: muscles, secondaryMuscles: [], instructions: [], images: [], custom: true, order: list.length };
    await put("customExercises", item);
    setCustomExercises([item]);
    toast("Exercício criado");
    onSaved(item);
  };
  return (
    <form class="form" ref={formRef} noValidate onSubmit={save}>
      <Field id="cx-name" label="Nome" error={err("name")}>
        <input class="field-in" {...fieldProps("cx-name", err("name"))} maxLength={80} value={name} placeholder="Ex.: Remada no banco inclinado" autoComplete="off"
          onInput={(e) => { setName(e.currentTarget.value); setShown((s) => { const n = new Set(s); n.delete("name"); return n; }); }} onBlur={() => show("name")} />
      </Field>
      <Field id="cx-equipment" label="Equipamento (opcional)">
        <input class="field-in" {...fieldProps("cx-equipment")} maxLength={60} value={equipment} placeholder="Ex.: halteres" autoComplete="off" onInput={(e) => setEquipment(e.currentTarget.value)} />
      </Field>
      <Field as="fieldset" id="cx-muscles" label="Grupos musculares" error={err("muscles")}>
        <div class="chips" role="group" aria-labelledby="cx-muscles-label" aria-describedby={err("muscles") ? "cx-muscles-msg" : undefined}>
          {Object.entries(MUSCLE_NAMES).map(([key, label], i) => (
            <button type="button" key={key} id={i === 0 ? "cx-muscles" : undefined} class="chip" aria-pressed={muscles.includes(key)}
              onClick={() => { setMuscles(muscles.includes(key) ? muscles.filter((m) => m !== key) : [...muscles, key]); show("muscles"); }}>{label}</button>
          ))}
        </div>
      </Field>
      <div class="form-actions">
        <button class="btn primary wide" type="submit"><Icon name="check" /> {submitLabel}</button>
        {onCancel && <button class="btn wide" type="button" onClick={onCancel}>Voltar para a busca</button>}
      </div>
    </form>
  );
}

// Página "custom-exercise". `name` vem da busca sem resultado (biblioteca, busca geral).
export function CustomExercise({ name }) {
  return (
    <div class="view">
      <TopBar title="Criar exercício" search={false} />
      <CustomExerciseForm initialName={name || ""} onSaved={(item) => replace("exercise", { id: item.id })} />
    </div>
  );
}
