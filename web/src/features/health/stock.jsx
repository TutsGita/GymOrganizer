// Estoque na aba Saúde: lista do que está acabando e a folha "Repor".
import { useState } from "preact/hooks";
import { sheet, toast } from "../../app/router.js";
import { parseAmount, stockStatus, stockText } from "../../domain/stock.js";
import { Icon } from "../../ui/icons.jsx";
import { Field, Section, Tile, fieldProps } from "../../ui/kit.jsx";
import { restockReminder } from "./actions.js";

function RestockForm({ reminder, status, close }) {
  const [value, setValue] = useState("");
  const [touched, setTouched] = useState(false);
  const added = parseAmount(value);
  const error = touched && !(added > 0 && added <= 100_000) ? "Informe quanto chegou (maior que zero)." : undefined;
  const submit = async (event) => {
    event.preventDefault();
    setTouched(true);
    if (!(added > 0 && added <= 100_000)) return;
    const ok = await restockReminder(reminder, added);
    close();
    toast(ok ? `${reminder.name}: estoque atualizado` : "Não foi possível atualizar o estoque.");
  };
  return (
    <form class="form health sheet-form" noValidate onSubmit={submit}>
      <p class="small muted">{stockText(status)}.</p>
      <Field id="restock-added" label={`Quanto chegou (${status.unit})`} error={error}>
        <input class="field-in num" type="text" inputMode="decimal" autoFocus {...fieldProps("restock-added", error)} value={value}
          placeholder="Ex.: 60" autoComplete="off" onInput={(e) => setValue(e.currentTarget.value)} onBlur={() => setTouched(true)} />
      </Field>
      <button class="btn health wide" type="submit"><Icon name="plus" /> Somar ao estoque</button>
    </form>
  );
}

export function openRestock(reminder, logs) {
  const status = stockStatus(reminder, logs);
  if (!status) return;
  sheet.value = { title: `Repor ${reminder.name}`, render: (close) => <RestockForm reminder={reminder} status={status} close={close} /> };
}

// Lembretes ativos com estoque acabando (até 7 dias) ou zerado.
export function lowStock(reminders, logs) {
  return reminders
    .filter((r) => r.active !== false)
    .map((r) => ({ r, s: stockStatus(r, logs) }))
    .filter((x) => x.s?.low)
    .sort((a, b) => (a.s.daysLeft ?? 0) - (b.s.daysLeft ?? 0));
}

export function RestockSection({ reminders, logs }) {
  const items = lowStock(reminders, logs);
  if (!items.length) return null;
  return (
    <Section id="restock-title" label="Estoque acabando">
      <ul class="group restock-list" role="list">
        {items.map(({ r, s }) => (
          <li key={r.id}>
            <Tile icon="pill" tone="health" />
            <span class="body"><h3>{r.name}</h3><span class="small stock-low">{stockText(s)}</span></span>
            <button type="button" class="btn sm health" onClick={() => openRestock(r, logs)} aria-label={`Repor ${r.name}`}>Repor</button>
          </li>
        ))}
      </ul>
    </Section>
  );
}
