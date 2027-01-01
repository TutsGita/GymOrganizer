// Calculadora de anilhas (folha aberta pelo menu do exercício, por toque longo no campo de carga da série
// e pelo atalho da aba Treino). A barra e as anilhas disponíveis ficam salvas por unidade: ajuste "plates"
// em kg e "platesLb" em lb ({ bar, plates }).
import { useState } from "preact/hooks";
import { setSetting, settings } from "../../data/store.js";
import { groupPlates, plateOptions, platesFor } from "../../domain/plates.js";
import { fromKg, num2, parseDecimal } from "../../core/numbers.js";
import { Field, fieldProps } from "../../ui/kit.jsx";
import { currentUnit } from "./unit.js";

// Barra e anilhas salvas para a unidade (ou o padrão dela).
export function savedSetup(unit = currentUnit()) {
  const options = plateOptions(unit);
  const saved = settings.value[options.key];
  const bar = options.bars.includes(saved?.bar) ? saved.bar : options.bar;
  const plates = Array.isArray(saved?.plates) ? saved.plates.filter((p) => options.choices.includes(p)) : [];
  return { bar, plates: plates.length ? plates : options.plates };
}

export const fmtPlate = (v) => num2(v).replace(/,00$/, "");
// "2 × 20 + 5 kg" por lado.
export const perSideText = (perSide, unit) => groupPlates(perSide).map(([p, n]) => `${n > 1 ? `${n} × ` : ""}${fmtPlate(p)}`).join(" + ") + ` ${unit}`;
// Largura e altura do desenho da anilha conforme o peso (só ilustrativo).
const plateSize = (p, unit) => {
  const kg = unit === "lb" ? p * 0.4536 : p;
  return { height: `${Math.round(28 + Math.min(kg, 25) * 2.4)}px`, width: `${kg >= 10 ? 14 : kg >= 2.5 ? 10 : 8}px` };
};

// initial: carga em kg (gravada); a folha mostra e calcula na unidade escolhida.
export function PlateSheet({ initial }) {
  const unit = currentUnit();
  const options = plateOptions(unit);
  const [setup, setSetup] = useState(() => savedSetup(unit));
  const start = initial ? fromKg(initial, unit) : null;
  const [value, setValue] = useState(start ? fmtPlate(unit === "lb" ? Math.round(start * 10) / 10 : start) : "");
  const total = parseDecimal(value);
  const result = total && total > 0 ? platesFor(total, setup) : null;
  const update = (next) => { setSetup(next); setSetting(options.key, next).catch(() => {}); };
  const togglePlate = (p) => {
    const has = setup.plates.includes(p);
    if (has && setup.plates.length === 1) return;
    update({ ...setup, plates: has ? setup.plates.filter((x) => x !== p) : [...setup.plates, p].sort((a, b) => b - a) });
  };
  const error = value && !(total > 0) ? `Use um número, ex.: ${unit === "lb" ? "185" : "82,5"}` : undefined;
  return (
    <div class="section plates">
      <Field id="plates-total" label={`Carga total (${unit})`} error={error}>
        <input class="field-in num big-in" type="text" inputMode="decimal" {...fieldProps("plates-total", error)} value={value}
          placeholder={unit === "lb" ? "Ex.: 185" : "Ex.: 80"} autoComplete="off" onInput={(e) => setValue(e.currentTarget.value)} />
      </Field>
      <div class="field">
        <span class="field-label" id="plates-bar-label">Barra</span>
        <div class="chips" role="group" aria-labelledby="plates-bar-label">
          {options.bars.map((b) => <button type="button" class="chip" key={b} aria-pressed={setup.bar === b} onClick={() => update({ ...setup, bar: b })}>{b ? `${b} ${unit}` : "Sem barra"}</button>)}
        </div>
      </div>
      {result && (
        <div class="plate-result" aria-live="polite">
          {result.perSide.length ? (
            <>
              <div class="plate-bar" aria-hidden="true">
                <span class="sleeve" />
                {result.perSide.map((p, i) => <span class="plate" key={i} style={plateSize(p, unit)} />)}
              </div>
              <p><strong>Em cada lado:</strong> {perSideText(result.perSide, unit)}</p>
            </>
          ) : <p>{total <= setup.bar ? "Só a barra já dá essa carga." : "Nenhuma combinação com as anilhas marcadas."}</p>}
          {!result.exact && result.perSide.length > 0 && <p class="small stock-low">Não fecha exato: a mais próxima abaixo é {fmtPlate(result.loaded)} {unit} (faltam {fmtPlate(result.diff)} {unit}).</p>}
          {result.exact && <p class="small muted">Total: {fmtPlate(result.loaded)} {unit}{setup.bar ? ` (barra de ${setup.bar} ${unit})` : ""}.</p>}
        </div>
      )}
      <div class="field">
        <span class="field-label" id="plates-have-label">Anilhas que tem na academia</span>
        <div class="chips" role="group" aria-labelledby="plates-have-label">
          {options.choices.map((p) => <button type="button" class="chip" key={p} aria-pressed={setup.plates.includes(p)} onClick={() => togglePlate(p)}>{fmtPlate(p)}</button>)}
        </div>
      </div>
    </div>
  );
}
