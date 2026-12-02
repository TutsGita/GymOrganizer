// Substituição inteligente: sugestões de suggestSubstitutes com o motivo curto, filtros rápidos e, abaixo,
// a busca completa do catálogo. Também a seção "Alternativas" da página do exercício.
import { useEffect, useState } from "preact/hooks";
import { data, mySessions } from "../../data/store.js";
import { open } from "../../app/router.js";
import { allExercises, catalogState, catalogVersion, exerciseName, loadCatalog } from "../../catalog/catalog.js";
import { suggestSubstitutes } from "../../domain/substitution.js";
import { Row, Section, Thumb } from "../../ui/kit.jsx";
import { ExercisePicker } from "../train/library.jsx";
import { SWAP_FILTERS, swapOptions, toggleKey } from "./logic.js";
import "./coach.css";

function useCatalogReady() {
  catalogVersion.value; // re-renderiza quando o catálogo carrega
  useEffect(() => { loadCatalog(data.value?.customExercises || []).catch(() => {}); }, []);
  return catalogState.value;
}

// Conteúdo da folha "Trocar exercício". onPick(id) recebe o exercício escolhido.
export function SwapSheet({ exerciseId, onPick, exclude = [] }) {
  const state = useCatalogReady();
  const [filters, setFilters] = useState([]);
  const ready = state === "ready";
  const found = ready
    ? suggestSubstitutes(exerciseId, allExercises(), { sessions: mySessions.value, ...swapOptions(filters), limit: 8 })
      .filter((s) => !exclude.includes(s.id)).slice(0, 6)
    : [];
  return (
    <div class="section" style="gap:var(--s5)">
      <section class="section" aria-labelledby="swap-suggest">
        <h3 class="label" id="swap-suggest">Sugestões para {exerciseName(exerciseId)}</h3>
        <div class="chips co-chips scroll" role="group" aria-label="Filtros das sugestões">
          {SWAP_FILTERS.map((f) => <button type="button" class="chip" key={f.key} aria-pressed={filters.includes(f.key)} onClick={() => setFilters(toggleKey(filters, f.key))}>{f.label}</button>)}
        </div>
        {state === "error" && <p class="small muted">Não foi possível carregar o catálogo. Use a busca abaixo com os exercícios já salvos.</p>}
        {!ready && state !== "error" && <p class="small muted" aria-live="polite">Carregando sugestões…</p>}
        {ready && found.length > 0 && (
          <div class="group">
            {found.map((s) => <Row key={s.id} lead={<Thumb id={s.id} />} title={exerciseName(s.id)} meta={s.reason} onClick={() => onPick(s.id)} label={`Trocar por ${exerciseName(s.id)}: ${s.reason}`} />)}
          </div>
        )}
        {ready && !found.length && (
          <div class="co-note">
            <span class="grow"><span>Nenhuma sugestão com esses filtros</span><span class="small muted">Tire um filtro ou busque abaixo.</span></span>
            {filters.length > 0 && <button type="button" class="ghost end" onClick={() => setFilters([])}>Limpar filtros</button>}
          </div>
        )}
      </section>
      <section class="section" aria-labelledby="swap-search">
        <h3 class="label" id="swap-search">Buscar no catálogo</h3>
        <ExercisePicker single autoFocus={false} onPick={([id]) => onPick(id)} />
      </section>
    </div>
  );
}

// Seção "Alternativas" da página do exercício: 3 substitutos com o motivo.
export function Alternatives({ id }) {
  const state = useCatalogReady();
  if (state !== "ready") return null;
  const found = suggestSubstitutes(id, allExercises(), { sessions: mySessions.value, limit: 3 });
  if (!found.length) return null;
  return (
    <Section label="Alternativas">
      <div class="group">
        {found.map((s) => <Row key={s.id} lead={<Thumb id={s.id} />} title={exerciseName(s.id)} meta={s.reason} onClick={() => open("exercise", { id: s.id })} />)}
      </div>
    </Section>
  );
}
