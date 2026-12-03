// Calculadora de anilhas (folha aberta pelo menu do exercício no treino). A barra e as anilhas
// disponíveis ficam salvas no ajuste "plates" ({ bar, plates }).
import { useState } from "preact/hooks";
import { setSetting, settings } from "../../data/store.js";
import { BAR_OPTIONS, DEFAULT_PLATES, PLATE_CHOICES, groupPlates, platesFor } from "../../domain/plates.js";
import { num2, parseDecimal } from "../../core/numbers.js";
import { Field, fieldProps } from "../../ui/kit.jsx";

function savedSetup() {
  const saved = settings.value.plates;
  const bar = BAR_OPTIONS.includes(saved?.bar) ? saved.bar : 20;
  const plates = Array.isArray(saved?.plates) && saved.plates.length ? saved.plates.filter((p) => PLATE_CHOICES.includes(p)) : DEFAULT_PLATES;
  return { bar, plates: plates.length ? plates : DEFAULT_PLATES };
}

const fmt = (v) => num2(v).replace(/,00$/, "");
// Largura e altura do desenho da anilha conforme o peso (só ilustrativo).
const plateSize = (p) => ({ height: `${Math.round(28 + Math.min(p, 25) * 2.4)}px`, width: `${p >= 10 ? 14 : p >= 2.5 ? 10 : 8}px` });

export function PlateSheet({ initial }) {
  const [setup, setSetup] = useState(savedSetup);
  const [value, setValue] = useState(initial ? fmt(initial) : "");
  const total = parseDecimal(value);
  const result = total && total > 0 ? platesFor(total, setup) : null;
  const update = (next) => { setSetup(next); setSetting("plates", next).catch(() => {}); };
  const togglePlate = (p) => {
    const has = setup.plates.includes(p);
    if (has && setup.plates.length === 1) return;
    update({ ...setup, plates: has ? setup.plates.filter((x) => x !== p) : [...setup.plates, p].sort((a, b) => b - a) });
  };
  const error = value && !(total > 0) ? "Use um número, ex.: 82,5" : undefined;
  return (
    <div class="section plates">
      <Field id="plates-total" label="Carga total (kg)" error={error}>
        <input class="field-in num big-in" type="text" inputMode="decimal" {...fieldProps("plates-total", error)} value={value}
          placeholder="Ex.: 80" autoComplete="off" onInput={(e) => setValue(e.currentTarget.value)} />
      </Field>
      <div class="field">
        <span class="field-label" id="plates-bar-label">Barra</span>
        <div class="chips" role="group" aria-labelledby="plates-bar-label">
          {BAR_OPTIONS.map((b) => <button type="button" class="chip" key={b} aria-pressed={setup.bar === b} onClick={() => update({ ...setup, bar: b })}>{b ? `${b} kg` : "Sem barra"}</button>)}
        </div>
      </div>
      {result && (
        <div class="plate-result" aria-live="polite">
          {result.perSide.length ? (
            <>
              <div class="plate-bar" aria-hidden="true">
                <span class="sleeve" />
                {result.perSide.map((p, i) => <span class="plate" key={i} style={plateSize(p)} />)}
              </div>
              <p><strong>Em cada lado:</strong> {groupPlates(result.perSide).map(([p, n]) => `${n > 1 ? `${n} × ` : ""}${fmt(p)} kg`).join(" + ")}</p>
            </>
          ) : <p>{total <= setup.bar ? "Só a barra já dá essa carga." : "Nenhuma combinação com as anilhas marcadas."}</p>}
          {!result.exact && result.perSide.length > 0 && <p class="small stock-low">Não fecha exato: a mais próxima abaixo é {fmt(result.loaded)} kg (faltam {fmt(result.diff)} kg).</p>}
          {result.exact && <p class="small muted">Total: {fmt(result.loaded)} kg{setup.bar ? ` (barra de ${setup.bar} kg)` : ""}.</p>}
        </div>
      )}
      <div class="field">
        <span class="field-label" id="plates-have-label">Anilhas que tem na academia</span>
        <div class="chips" role="group" aria-labelledby="plates-have-label">
          {PLATE_CHOICES.map((p) => <button type="button" class="chip" key={p} aria-pressed={setup.plates.includes(p)} onClick={() => togglePlate(p)}>{fmt(p)}</button>)}
        </div>
      </div>
    </div>
  );
}
