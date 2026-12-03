// Editor de lembrete (página da pilha da aba Saúde): tipo, nome, dose, recorrência por presets, horários,
// início e fim, observação. Valida com validateReminder; erros aparecem ao sair do campo ou ao salvar.
import { useRef, useState } from "preact/hooks";
import { activeProfileId, data } from "../../data/store.js";
import { back, confirm, toast } from "../../app/router.js";
import { newId } from "../../core/ids.js";
import { addDays, localDateOf } from "../../domain/calendar.js";
import { REMINDER_LIMITS, nextOccurrence, normalizeReminder, summarizeSchedule, validateReminder } from "../../domain/reminders.js";
import { Icon } from "../../ui/icons.jsx";
import { STOCK_UNITS, validateStock } from "../../domain/stock.js";
import { Empty, Field, Seg, Switch, TopBar, fieldProps } from "../../ui/kit.jsx";
import { deleteReminder, notifyState, saveReminder } from "./actions.js";
import { FIELD_ORDER, KINDS, PRESETS, WEEKDAYS, emptyForm, formFromReminder, reminderInput, scheduleFromForm, stockFormFields, suggestTime, toggleWeekday } from "./schedule-form.js";
import { MedicalNote } from "./parts.jsx";

const WEEKDAY_SHORT = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];

// "hoje às 08:00", "amanhã às 08:00", "qua, 10/12 às 08:00".
function nextText(next, today) {
  if (!next) return "Nenhuma dose futura com essas regras.";
  const day = next.date === today ? "hoje" : next.date === addDays(today, 1) ? "amanhã"
    : `${WEEKDAY_SHORT[new Date(`${next.date}T12:00`).getDay()]}, ${next.date.slice(8)}/${next.date.slice(5, 7)}`;
  return `Próxima: ${day} às ${next.time}`;
}

export function ReminderEditor({ id, kind }) {
  const today = localDateOf(Date.now());
  const existing = id ? data.value.reminders.find((r) => r.id === id) : null;
  const [form, setForm] = useState(() => (existing
    ? { ...formFromReminder(existing, { today }), ...stockFormFields(existing, data.value.reminderLog) }
    : emptyForm({ today, kind: kind === "medicine" ? "medicine" : "supplement" })));
  const [shown, setShown] = useState(() => new Set());
  const [saving, setSaving] = useState(false);
  const formRef = useRef();

  if (id && !existing) return <div class="view"><TopBar title="Lembrete" search={false} /><Empty title="Lembrete não encontrado" text="Ele foi excluído ou pertence a outro perfil." tone="health" /></div>;

  const input = reminderInput(form, { profileId: existing?.profileId || activeProfileId.value, existing });
  const errors = { ...validateReminder(input).errors, ...(form.stockOn ? validateStock({ amount: form.stockAmount, perDose: form.stockPerDose, unit: form.stockUnit }) : {}) };
  const err = (field) => (shown.has(field) ? errors[field] : undefined);
  const show = (field) => setShown((s) => new Set(s).add(field));
  const hide = (field) => { if (shown.has(field)) setShown((s) => { const n = new Set(s); n.delete(field); return n; }); };
  const set = (field, value, { reveal = false } = {}) => {
    setForm((f) => ({ ...f, [field]: value }));
    if (reveal) show(field); else hide(field);
  };
  const setTime = (i, value) => { setForm((f) => ({ ...f, times: f.times.map((t, j) => (j === i ? value : t)) })); hide("times"); };
  const removeTime = (i) => setForm((f) => ({ ...f, times: f.times.filter((_, j) => j !== i) }));
  const addTime = () => setForm((f) => ({ ...f, times: [...f.times, suggestTime(f.times)] }));
  const schedule = scheduleFromForm(form);
  const preview = validateReminder({ ...input, name: input.name || "x" }).valid
    ? { summary: summarizeSchedule(schedule), next: nextText(nextOccurrence({ active: true, schedule: normalizeReminder({ ...input, name: "x" }).schedule }, Date.now()), today) }
    : null;

  const submit = async (event) => {
    event.preventDefault();
    if (Object.keys(errors).length) {
      setShown(new Set(Object.keys(errors)));
      const first = FIELD_ORDER.find((f) => errors[f]);
      const el = formRef.current?.querySelector(`#rem-${first}`) || formRef.current?.querySelector(`[aria-invalid="true"]`);
      el?.focus?.();
      el?.scrollIntoView?.({ block: "center" });
      return;
    }
    setSaving(true);
    try {
      const record = normalizeReminder(input, { id: existing?.id || newId("lembrete") });
      await saveReminder(record);
      back();
      toast(notifyState.value.allowed === false ? "Lembrete salvo. Ative as notificações na aba Saúde." : existing ? "Lembrete atualizado" : "Lembrete criado");
    } catch (error) {
      setSaving(false);
      toast("Não foi possível salvar: " + (error?.message || error));
    }
  };

  const askDelete = () => confirm({
    title: `Excluir "${existing.name}"?`,
    text: "O lembrete e o histórico de doses dele saem do aparelho. Isso não pode ser desfeito.",
    action: "Excluir lembrete", danger: true,
    onConfirm: async () => {
      try { await deleteReminder(existing.id); back(); toast("Lembrete excluído"); }
      catch { toast("Não foi possível excluir o lembrete."); }
    }
  });

  return (
    <div class="view">
      <TopBar title={existing ? "Editar lembrete" : "Novo lembrete"} search={false} />
      <form class="form health" ref={formRef} noValidate onSubmit={submit}>
        <Field as="fieldset" id="rem-kind" label="Tipo" error={err("kind")}>
          <Seg labelledby="rem-kind-label" value={form.kind} onChange={(v) => set("kind", v)} options={KINDS} />
        </Field>

        <Field id="rem-name" label="Nome" error={err("name")}>
          <input class="field-in" {...fieldProps("rem-name", err("name"))} value={form.name} maxLength={REMINDER_LIMITS.name}
            placeholder={form.kind === "medicine" ? "Ex.: Vitamina D" : "Ex.: Creatina"} autoComplete="off" enterKeyHint="next"
            onInput={(e) => set("name", e.currentTarget.value)} onBlur={() => show("name")} />
        </Field>

        <Field id="rem-dose" label="Dose (opcional)" hint="Como você toma, em texto livre. O app não sugere doses." error={err("dose")}>
          <input class="field-in" {...fieldProps("rem-dose", err("dose"), true)} value={form.dose} maxLength={REMINDER_LIMITS.dose}
            placeholder="Ex.: 5 g ou 1 cápsula" autoComplete="off" onInput={(e) => set("dose", e.currentTarget.value)} onBlur={() => show("dose")} />
        </Field>

        <fieldset class="field schedule">
          <legend class="field-label" id="rem-type-label">Quando</legend>
          <div class="chips" role="group" aria-labelledby="rem-type-label">
            {PRESETS.map(([key, text]) => <button type="button" class="chip health" key={key} id={key === form.type ? "rem-type" : undefined} aria-pressed={key === form.type} onClick={() => set("type", key)}>{text}</button>)}
          </div>

          {form.type === "weekly" && (
            <div class="field">
              <span class="field-label sub" id="rem-weekdays-label">Dias</span>
              <div class="weekdays" role="group" aria-labelledby="rem-weekdays-label" aria-describedby={err("weekdays") ? "rem-weekdays-msg" : undefined}>
                {WEEKDAYS.map(([day, letter, name], i) => (
                  <button type="button" key={day} id={i === 0 ? "rem-weekdays" : undefined} class="day" aria-pressed={form.weekdays.includes(day)} aria-label={name}
                    onClick={() => set("weekdays", toggleWeekday(form.weekdays, day), { reveal: true })}>{letter}</button>
                ))}
              </div>
              {err("weekdays") && <p class="field-msg error" id="rem-weekdays-msg" role="alert"><Icon name="alert" size={16} /> {err("weekdays")}</p>}
            </div>
          )}

          {form.type === "monthly" && (
            <Field id="rem-dayOfMonth" label="Dia do mês" error={err("dayOfMonth")} hint={Number(form.dayOfMonth) >= 29 ? "Em meses mais curtos, a dose cai no último dia." : undefined}>
              <input class="field-in num short" type="number" inputMode="numeric" min="1" max="31" {...fieldProps("rem-dayOfMonth", err("dayOfMonth"), Number(form.dayOfMonth) >= 29)}
                value={form.dayOfMonth} onInput={(e) => set("dayOfMonth", e.currentTarget.value)} onBlur={() => show("dayOfMonth")} />
            </Field>
          )}

          {form.type === "interval" && (
            <Field id="rem-everyDays" label="Intervalo em dias" hint="Contado a partir da data de início." error={err("everyDays")}>
              <div class="inline-in">
                <span class="muted">A cada</span>
                <input class="field-in num short" type="number" inputMode="numeric" min="1" max={REMINDER_LIMITS.everyDays} {...fieldProps("rem-everyDays", err("everyDays"), true)}
                  value={form.everyDays} onInput={(e) => set("everyDays", e.currentTarget.value)} onBlur={() => show("everyDays")} />
                <span class="muted">dias</span>
              </div>
            </Field>
          )}

          <div class="field">
            <span class="field-label sub" id="rem-times-label">Horários</span>
            <ul class="times" role="list" aria-labelledby="rem-times-label">
              {form.times.map((time, i) => (
                <li key={i}>
                  <input class="field-in num" type="time" id={i === 0 ? "rem-times" : undefined} aria-label={`Horário ${i + 1}`} value={time}
                    aria-invalid={err("times") ? "true" : undefined} aria-describedby={err("times") ? "rem-times-msg" : undefined}
                    onInput={(e) => setTime(i, e.currentTarget.value)} onBlur={() => show("times")} />
                  {form.times.length > 1 && <button type="button" class="iconbtn" aria-label={`Remover o horário ${time || i + 1}`} onClick={() => removeTime(i)}><Icon name="x" /></button>}
                </li>
              ))}
            </ul>
            {err("times") && <p class="field-msg error" id="rem-times-msg" role="alert"><Icon name="alert" size={16} /> {err("times")}</p>}
            {form.times.length < REMINDER_LIMITS.times && <button type="button" class="ghost health" onClick={addTime}><Icon name="plus" /> Adicionar horário</button>}
          </div>

          {preview && <p class="preview" aria-live="polite"><Icon name="bell" size={18} /><span><strong>{preview.summary}</strong><span class="small muted">{preview.next}</span></span></p>}
        </fieldset>

        <div class="field-pair">
          <Field id="rem-startDate" label="Começa em" error={err("startDate")}>
            <input class="field-in num" type="date" {...fieldProps("rem-startDate", err("startDate"))} value={form.startDate}
              onInput={(e) => set("startDate", e.currentTarget.value)} onBlur={() => show("startDate")} />
          </Field>
          <Field id="rem-endDate" label="Termina em" hint="Opcional" error={err("endDate")}>
            <input class="field-in num" type="date" {...fieldProps("rem-endDate", err("endDate"), true)} value={form.endDate} min={form.startDate || undefined}
              onInput={(e) => set("endDate", e.currentTarget.value)} onBlur={() => show("endDate")} />
          </Field>
        </div>
        {form.endDate && <button type="button" class="ghost health" onClick={() => set("endDate", "")}>Remover data final</button>}

        <div class="field stock-field">
          <div class="stock-toggle">
            <span class="field-label" id="rem-stock-label">Controlar estoque</span>
            <Switch tone="health" label="Controlar estoque" checked={form.stockOn} onChange={(on) => set("stockOn", on)} />
          </div>
          <p class="field-msg">Cada "Tomei" desconta do pote e o app avisa quando estiver acabando.</p>
          {form.stockOn && (
            <>
              <div class="field-pair">
                <Field id="rem-stockAmount" label="Tenho agora" error={err("stockAmount")}>
                  <input class="field-in num" type="text" inputMode="decimal" {...fieldProps("rem-stockAmount", err("stockAmount"))} value={form.stockAmount}
                    placeholder="Ex.: 60" autoComplete="off" onInput={(e) => set("stockAmount", e.currentTarget.value)} onBlur={() => show("stockAmount")} />
                </Field>
                <Field id="rem-stockPerDose" label="Por dose" error={err("stockPerDose")}>
                  <input class="field-in num" type="text" inputMode="decimal" {...fieldProps("rem-stockPerDose", err("stockPerDose"))} value={form.stockPerDose}
                    placeholder="Ex.: 1" autoComplete="off" onInput={(e) => set("stockPerDose", e.currentTarget.value)} onBlur={() => show("stockPerDose")} />
                </Field>
              </div>
              <div class="chips" role="group" aria-label="Unidade do estoque">
                {STOCK_UNITS.map((unit) => <button type="button" class="chip health" key={unit} aria-pressed={form.stockUnit === unit} onClick={() => set("stockUnit", unit)}>{unit}</button>)}
              </div>
            </>
          )}
        </div>

        <Field id="rem-notes" label="Observação (opcional)" error={err("notes")}>
          <textarea class="field-in" {...fieldProps("rem-notes", err("notes"))} rows={3} maxLength={REMINDER_LIMITS.notes} value={form.notes}
            placeholder="Ex.: depois do café da manhã" onInput={(e) => set("notes", e.currentTarget.value)} onBlur={() => show("notes")} />
        </Field>

        <div class="form-actions">
          <button class="btn health wide" type="submit" aria-busy={saving ? "true" : undefined}><Icon name="check" /> {saving ? "Salvando…" : existing ? "Salvar alterações" : "Criar lembrete"}</button>
          {existing && <button class="btn wide quiet-danger" type="button" onClick={askDelete}><Icon name="trash" /> Excluir lembrete</button>}
        </div>
      </form>
      <MedicalNote />
    </div>
  );
}
