import { useState } from "preact/hooks";
import { localDate } from "../../core/dates.js";
import { parseDecimal, num1 } from "../../core/numbers.js";
import { myMeasurements } from "../../data/store.js";
import { saveWeight, openLegacy } from "../../app/actions.js";
import { toast } from "../../app/router.js";
import { Icon } from "../../ui/icons.jsx";

export function WeightSheet({ onDone, day: initial }) {
  const last = myMeasurements.value.filter((m) => m.weight).at(-1);
  const [day, setDay] = useState(initial || localDate(Date.now()));
  const [value, setValue] = useState(last ? num1(last.weight) : "");
  const submit = async (event) => {
    event.preventDefault();
    const weight = parseDecimal(value);
    if (!weight || weight < 20 || weight > 400) { toast("Informe um peso entre 20 e 400 kg."); return; }
    await saveWeight(day, Math.round(weight * 100) / 100);
    toast("Peso registrado");
    onDone();
  };
  return (
    <form class="section" onSubmit={submit}>
      <input class="field-in big-in num" inputmode="decimal" aria-label="Peso em kg" value={value} onInput={(e) => setValue(e.currentTarget.value)} autofocus />
      <label class="small muted">Dia<input class="field-in" type="date" value={day} max={localDate(Date.now())} onInput={(e) => setDay(e.currentTarget.value)} /></label>
      <button class="btn primary wide" type="submit"><Icon name="check" /> Salvar peso</button>
      <button class="btn wide" type="button" onClick={() => openLegacy("profile")}><Icon name="scale" /> Usar balança Bluetooth</button>
    </form>
  );
}
