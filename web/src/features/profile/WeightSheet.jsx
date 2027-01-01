import { useState } from "preact/hooks";
import { localDate, longDate, fromKey } from "../../core/dates.js";
import { parseDecimal, num1 } from "../../core/numbers.js";
import { myMeasurements, settings } from "../../data/store.js";
import { saveWeight } from "../../app/actions.js";
import { currentPage, open, toast } from "../../app/router.js";
import { Icon } from "../../ui/icons.jsx";
import { Field, fieldProps } from "../../ui/kit.jsx";
import "./profile.css";

// Tudo é gravado em kg; em "lb" a pessoa digita e vê libras (1 lb = 0,45359237 kg).
const LB = 0.45359237;
const LIMITS = { kg: [20, 400], lb: [44, 880] };

export function WeightSheet({ onDone, day: initial }) {
  const unit = settings.value.unit === "lb" ? "lb" : "kg";
  const today = localDate(Date.now());
  const last = myMeasurements.value.filter((m) => m.weight).at(-1);
  const shown = (kg) => (unit === "lb" ? kg / LB : kg);
  const [day, setDay] = useState(initial || today);
  const [otherDay, setOtherDay] = useState(Boolean(initial && initial !== today));
  const [value, setValue] = useState(last ? num1(shown(last.weight)) : "");
  const [error, setError] = useState("");
  const [min, max] = LIMITS[unit];

  const check = (text) => {
    const n = parseDecimal(text);
    if (text.trim() === "") return "Digite o peso.";
    if (n === null) return "Use só números, como 72,5.";
    if (n < min || n > max) return `Informe um peso entre ${min} e ${max} ${unit}.`;
    return "";
  };
  const step = (delta) => {
    const n = parseDecimal(value) ?? (last ? shown(last.weight) : unit === "lb" ? 150 : 70);
    setValue(num1(Math.min(max, Math.max(min, Math.round((n + delta) * 10) / 10))));
    setError("");
  };
  const submit = async (event) => {
    event.preventDefault();
    const problem = check(value);
    if (problem) { setError(problem); document.getElementById("weight-in")?.focus(); return; }
    const n = parseDecimal(value);
    const kg = unit === "lb" ? n * LB : n;
    await saveWeight(day, Math.round(kg * 100) / 100);
    toast(day === today ? "Peso registrado" : `Peso de ${longDate(fromKey(day))} registrado`);
    onDone();
  };

  return (
    <form class="section weight-sheet" onSubmit={submit} noValidate>
      <Field id="weight-in" label={`Peso (${unit})`} error={error} hint={last ? `Última pesagem: ${num1(shown(last.weight))} ${unit}` : undefined}>
        <div class="ws-row">
          <button type="button" class="iconbtn" aria-label="Menos 0,1" onClick={() => step(-0.1)}><Icon name="minus" /></button>
          <input class="field-in big-in num" inputmode="decimal" autocomplete="off" {...fieldProps("weight-in", error, last ? "hint" : undefined)}
            value={value} onInput={(e) => { setValue(e.currentTarget.value); if (error) setError(""); }}
            onBlur={() => { if (value.trim()) setError(check(value)); }} autofocus />
          <button type="button" class="iconbtn" aria-label="Mais 0,1" onClick={() => step(0.1)}><Icon name="plus" /></button>
        </div>
      </Field>

      {otherDay ? (
        <Field id="weight-day" label="Dia da pesagem">
          <input class="field-in" id="weight-day" type="date" value={day} max={today} onInput={(e) => setDay(e.currentTarget.value || today)} />
        </Field>
      ) : (
        <button type="button" class="ghost ws-day" onClick={() => setOtherDay(true)}><Icon name="calendar" /> Outro dia</button>
      )}

      <button class="btn primary wide" type="submit"><Icon name="check" /> Salvar peso</button>
      <div class="ws-scale">
        {/* Frente C2 (0.7): a balança abre na interface nova. */}
        <button class="btn wide" type="button" onClick={() => { onDone(); if (currentPage()?.name !== "scale") open("scale"); }}><Icon name="scale" /> Usar balança Bluetooth</button>
      </div>
    </form>
  );
}
