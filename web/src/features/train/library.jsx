import { useEffect, useRef, useState } from "preact/hooks";
import { open, replace, toast } from "../../app/router.js";
import { Icon } from "../../ui/icons.jsx";
import { Chips, Row, Thumb, TopBar } from "../../ui/kit.jsx";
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

function Results({ query, muscle, onPick, picked, exclude = [] }) {
  const state = useCatalog();
  if (state === "error") return <p class="small muted">Não foi possível carregar o catálogo.</p>;
  if (state !== "ready") return <p class="small muted">Carregando exercícios…</p>;
  const found = searchCatalog(query, { muscle });
  return (
    <>
      <p class="small muted">{query || muscle ? `${found.length >= 60 ? "60+" : found.length} resultados` : "Seus exercícios e os mais usados"}</p>
      <div class="group">
        {found.map((item) => {
          const added = exclude.includes(item.id), on = picked?.includes(item.id);
          return <Row key={item.id} lead={<Thumb id={item.id} />} title={exerciseName(item.id)}
            meta={[(item.primaryMuscles || []).map(muscleLabel).join(", "), equipmentLabel(item.equipment)].filter(Boolean).join(" · ")}
            end={picked ? <span class={`check-sq${on || added ? " on" : ""}`}><Icon name={added ? "check" : on ? "check" : "plus"} size={18} /></span> : undefined}
            chevron={!picked} onClick={added ? undefined : () => onPick(item.id)} />;
        })}
      </div>
      {!found.length && <p class="small muted">Nenhum exercício encontrado.</p>}
    </>
  );
}

export function LibraryScreen() {
  const [query, setQuery] = useState("");
  const [muscle, setMuscle] = useState("");
  return (
    <div class="view">
      <TopBar title="Exercícios" search={false} action={<button class="iconbtn" type="button" aria-label="Criar exercício" onClick={() => open("custom-exercise")}><Icon name="plus" /></button>} />
      <input class="field-in" type="search" aria-label="Buscar exercício" placeholder="Nome, músculo ou equipamento" value={query} onInput={(e) => setQuery(e.currentTarget.value)} />
      <Chips scroll label="Músculo" options={MUSCLES} value={muscle} onChange={setMuscle} />
      <Results query={query} muscle={muscle} onPick={(id) => open("exercise", { id })} />
    </div>
  );
}

// autoFocus = false quando o seletor fica abaixo de outro conteúdo (ex.: sugestões do "Trocar exercício"),
// para o teclado não abrir e rolar a folha.
export function ExercisePicker({ onPick, exclude = [], single = false, autoFocus = true }) {
  const [query, setQuery] = useState("");
  const [muscle, setMuscle] = useState("");
  const [picked, setPicked] = useState([]);
  const input = useRef();
  useEffect(() => { if (autoFocus) setTimeout(() => input.current?.focus(), 50); }, []);
  const toggle = (id) => {
    if (single) { onPick([id]); return; }
    setPicked(picked.includes(id) ? picked.filter((x) => x !== id) : [...picked, id]);
  };
  return (
    <div class="section">
      <input ref={input} class="field-in" type="search" aria-label="Buscar exercício" placeholder="Ex.: supino, peito, halteres" value={query} onInput={(e) => setQuery(e.currentTarget.value)} />
      <Chips scroll label="Músculo" options={MUSCLES} value={muscle} onChange={setMuscle} />
      <Results query={query} muscle={muscle} onPick={toggle} picked={single ? undefined : picked} exclude={exclude} />
      {!single && <div class="sheet-foot"><button class="btn primary wide" type="button" disabled={!picked.length} onClick={() => onPick(picked)}>
        {picked.length ? `Adicionar ${picked.length}` : "Escolha os exercícios"}</button></div>}
    </div>
  );
}

export function CustomExercise() {
  const [name, setName] = useState("");
  const [equipment, setEquipment] = useState("");
  const [muscles, setMuscles] = useState([]);
  const save = async (event) => {
    event.preventDefault();
    if (!name.trim()) { toast("Informe o nome do exercício."); return; }
    if (!muscles.length) { toast("Escolha pelo menos um grupo muscular."); return; }
    const list = data.value.customExercises;
    const item = { id: newId("custom"), name: name.trim(), equipment: equipment.trim(), primaryMuscles: muscles, secondaryMuscles: [], instructions: [], images: [], custom: true, order: list.length };
    await put("customExercises", item);
    setCustomExercises([item]);
    toast("Exercício criado");
    replace("exercise", { id: item.id });
  };
  return (
    <form class="view" onSubmit={save}>
      <TopBar title="Criar exercício" search={false} />
      <label class="section"><span class="label">Nome</span><input class="field-in" maxLength={80} value={name} onInput={(e) => setName(e.currentTarget.value)} /></label>
      <label class="section"><span class="label">Equipamento</span><input class="field-in" maxLength={60} value={equipment} onInput={(e) => setEquipment(e.currentTarget.value)} /></label>
      <div class="section"><span class="label">Grupos musculares</span>
        <div class="chips">{Object.entries(MUSCLE_NAMES).map(([key, label]) => (
          <button type="button" key={key} class="chip" aria-pressed={muscles.includes(key)} onClick={() => setMuscles(muscles.includes(key) ? muscles.filter((m) => m !== key) : [...muscles, key])}>{label}</button>
        ))}</div>
      </div>
      <button class="btn primary wide" type="submit"><Icon name="check" /> Salvar exercício</button>
    </form>
  );
}
