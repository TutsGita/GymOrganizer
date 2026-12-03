// Água na aba Saúde: seção em Saúde › Hoje (meta, +250/+500/outro volume, Desfazer, 7 dias) e a página
// "water" (meta diária, lembrete no aparelho e registros do dia). Mesmos dados da Início (addWater) e do legado.
import { useState } from "preact/hooks";
import { myWellness } from "../../data/store.js";
import { open, openSheet, toast } from "../../app/router.js";
import { addDays, formatDateBR, localDateOf, weekdayOf } from "../../domain/calendar.js";
import * as N from "../../domain/nutrition.js";
import { num0 } from "../../core/numbers.js";
import { Icon } from "../../ui/icons.jsx";
import { Field, Section, TopBar, fieldProps } from "../../ui/kit.jsx";
import { drinkWater, removeWater, restoreWater, setWaterGoal } from "../nutrition/actions.js";
import { hasWellness, waterReminderText, wellnessRequest } from "../nutrition/wellness-bridge.js";
import { MedicalNote } from "./parts.jsx";
import "../nutrition/nutrition.css";

const WEEK_LETTER = ["D", "S", "T", "Q", "Q", "S", "S"];
const WEEK_NAME = ["domingo", "segunda", "terça", "quarta", "quinta", "sexta", "sábado"];
const ml = (n) => num0(n);

async function drink(amount, day) {
  try {
    const id = await drinkWater(amount, day);
    toast(`+${ml(amount)} mL de água`, id ? () => removeWater(day, id) : undefined);
  } catch (error) { toast("Não foi possível registrar: " + (error?.message || error)); }
}

function OtherVolumeSheet({ day, close }) {
  const [value, setValue] = useState("");
  const [shown, setShown] = useState(false);
  const error = shown ? N.validateWaterMl(value) : null;
  const submit = async (event) => {
    event.preventDefault();
    if (N.validateWaterMl(value)) { setShown(true); document.getElementById("water-other")?.focus(); return; }
    close();
    await drink(Number(value), day);
  };
  return (
    <form class="form health" noValidate onSubmit={submit}>
      <Field id="water-other" label="Volume (mL)" error={error} hint="Ex.: 350 para uma garrafinha.">
        <input class="field-in num" type="number" inputmode="numeric" min={N.WATER_LIMITS.min} max={N.WATER_LIMITS.max} placeholder="Ex.: 350"
          {...fieldProps("water-other", error, true)} value={value} autoFocus
          onInput={(e) => { setValue(e.currentTarget.value); setShown(false); }} onBlur={() => value && setShown(true)} />
      </Field>
      <button class="btn health wide" type="submit"><Icon name="drop" /> Registrar água</button>
    </form>
  );
}

export const openOtherVolume = (day) => openSheet((close) => <OtherVolumeSheet day={day} close={close} />, "Outro volume");

function WaterWeek({ week, today }) {
  return (
    <ul class="water-week" role="list" aria-label="Água nos últimos 7 dias">
      {week.map((d) => {
        const wd = weekdayOf(d.day);
        return (
          <li key={d.day} class={d.day === today ? "today" : ""}>
            <span class="water-col" aria-hidden="true"><i class={d.done ? "done" : ""} style={`height:${d.total ? Math.max(4, d.percent) : 0}%`} /></span>
            <span class="small muted" aria-hidden="true">{WEEK_LETTER[wd]}</span>
            <span class="sr-only">{d.day === today ? "Hoje" : WEEK_NAME[wd]}: {ml(d.total)} de {ml(d.goal)} mL{d.done ? ", meta batida" : ""}</span>
          </li>
        );
      })}
    </ul>
  );
}

// Seção de Saúde › Hoje.
export function WaterSection({ now }) {
  const today = localDateOf(now);
  const wellness = myWellness.value;
  const d = N.waterDay(wellness, today);
  const week = N.waterHistory(wellness, today, addDays, 7);
  const met = week.filter((x) => x.done).length;
  return (
    <Section id="water-title" label="Água" end={<button type="button" class="ghost health" onClick={() => open("water")}>Meta e lembretes</button>}>
      <div class="card water-card">
        <div class="water-total">
          <strong class="display num">{ml(d.total)}</strong>
          <span class="muted num">de {ml(d.goal)} mL</span>
        </div>
        <div class="meter health" role="progressbar" aria-label="Meta de água de hoje" aria-valuemin="0" aria-valuemax={d.goal} aria-valuenow={Math.min(d.total, d.goal)} aria-valuetext={`${d.percent}%`}>
          <i style={`width:${d.percent}%`} />
        </div>
        <p class="small muted" aria-live="polite">{d.done ? "Meta de hoje batida." : `Faltam ${ml(d.goal - d.total)} mL para a meta.`}</p>
        <div class="water-actions">
          <button type="button" class="btn sm health" onClick={() => drink(250, today)}><Icon name="plus" /> 250 mL</button>
          <button type="button" class="btn sm" onClick={() => drink(500, today)}><Icon name="plus" /> 500 mL</button>
          <button type="button" class="btn sm" onClick={() => openOtherVolume(today)}>Outro volume</button>
        </div>
        <div class="water-week-head">
          <span class="small muted">Últimos 7 dias</span>
          <span class="small muted num">{met ? `meta em ${met} de 7` : "meta em nenhum dia"}</span>
        </div>
        <WaterWeek week={week} today={today} />
      </div>
    </Section>
  );
}

const HOURS = Array.from({ length: 24 }, (_, h) => h);
const INTERVALS = [0, 1, 2, 3, 4, 6];

// Página "water": meta, lembrete nativo e registros do dia.
export function WaterPage() {
  const today = localDateOf(Date.now());
  const wellness = myWellness.value;
  const d = N.waterDay(wellness, today);
  const [goal, setGoal] = useState(() => String(N.waterGoal(wellness)));
  const [goalShown, setGoalShown] = useState(false);
  const goalError = goalShown ? N.validateWaterMl(goal, { min: N.WATER_LIMITS.goalMin, max: N.WATER_LIMITS.goalMax }) : null;
  const [reminder, setReminder] = useState(() => N.parseWaterReminder(waterReminderText()));
  const [saving, setSaving] = useState(false);
  const check = N.validateWaterReminder(reminder);
  const native = hasWellness();

  const saveGoal = async (event) => {
    event.preventDefault();
    if (N.validateWaterMl(goal, { min: N.WATER_LIMITS.goalMin, max: N.WATER_LIMITS.goalMax })) { setGoalShown(true); document.getElementById("water-goal")?.focus(); return; }
    await setWaterGoal(Number(goal));
    toast(`Meta de água: ${ml(Number(goal))} mL por dia`);
  };

  const saveReminder = async (event) => {
    event.preventDefault();
    if (!check.valid) { document.getElementById(`water-${Object.keys(check.errors)[0]}`)?.focus(); return; }
    setSaving(true);
    try {
      await wellnessRequest("reminder", N.reminderArgument(reminder));
      setReminder(N.parseWaterReminder(waterReminderText()));
      toast(reminder.interval ? "Lembrete de água salvo" : "Lembrete de água desligado");
    } catch (error) { toast(error.message); }
    finally { setSaving(false); }
  };

  const removeEntry = async (entry, index) => {
    await removeWater(today, entry.id);
    toast(`${ml(entry.ml)} mL removidos`, () => restoreWater(today, entry, index));
  };

  return (
    <div class="view">
      <TopBar title="Água" search={false} />

      <Section id="water-today" label={`Hoje, ${formatDateBR(today).slice(0, 5)}`} end={<span class="small muted num">{ml(d.total)} de {ml(d.goal)} mL</span>}>
        {d.entries.length ? (
          <ul class="group" role="list">
            {d.entries.map((entry, i) => (
              <li class="row" key={entry.id}>
                <span class="tile health" aria-hidden="true"><Icon name="drop" /></span>
                <div class="body"><h3 class="num">{ml(entry.ml)} mL</h3></div>
                <button type="button" class="ghost quiet" aria-label={`Remover ${ml(entry.ml)} mL`} onClick={() => removeEntry(entry, i)}>Remover</button>
              </li>
            ))}
          </ul>
        ) : <p class="small muted empty-line">Nenhum copo registrado hoje.</p>}
        <div class="water-actions">
          <button type="button" class="btn sm health" onClick={() => drink(250, today)}><Icon name="plus" /> 250 mL</button>
          <button type="button" class="btn sm" onClick={() => drink(500, today)}><Icon name="plus" /> 500 mL</button>
          <button type="button" class="btn sm" onClick={() => openOtherVolume(today)}>Outro volume</button>
        </div>
      </Section>

      <form class="section" noValidate onSubmit={saveGoal} aria-labelledby="water-goal-title">
        <h2 class="label section-head" id="water-goal-title">Meta diária</h2>
        <div class="card">
          <Field id="water-goal" label="Meta (mL por dia)" error={goalError}
            hint="2 L é um ponto de partida para muitos adultos; atividade e calor pedem mais. Vale a partir de hoje.">
            <input class="field-in num" type="number" inputmode="numeric" min={N.WATER_LIMITS.goalMin} max={N.WATER_LIMITS.goalMax}
              {...fieldProps("water-goal", goalError, true)} value={goal}
              onInput={(e) => { setGoal(e.currentTarget.value); setGoalShown(false); }} onBlur={() => setGoalShown(true)} />
          </Field>
          <button class="btn health wide" type="submit"><Icon name="check" /> Salvar meta</button>
        </div>
      </form>

      <form class="section" noValidate onSubmit={saveReminder} aria-labelledby="water-rem-title">
        <h2 class="label section-head" id="water-rem-title">Lembrete no aparelho</h2>
        <div class="card">
          <Field id="water-interval" label="Avisar a cada" error={check.errors.interval}>
            <select class="field-in" {...fieldProps("water-interval", check.errors.interval)} value={String(reminder.interval)}
              onChange={(e) => setReminder((r) => ({ ...r, interval: Number(e.currentTarget.value) }))}>
              {INTERVALS.map((h) => <option key={h} value={h}>{h ? `${h} ${h === 1 ? "hora" : "horas"}` : "Desligado"}</option>)}
            </select>
          </Field>
          {reminder.interval > 0 && (
            <div class="field-pair">
              <Field id="water-start" label="Das" error={check.errors.start}>
                <select class="field-in num" {...fieldProps("water-start", check.errors.start)} value={String(reminder.start)}
                  onChange={(e) => setReminder((r) => ({ ...r, start: Number(e.currentTarget.value) }))}>
                  {HOURS.map((h) => <option key={h} value={h}>{String(h).padStart(2, "0")}:00</option>)}
                </select>
              </Field>
              <Field id="water-end" label="Até" error={check.errors.end}>
                <select class="field-in num" {...fieldProps("water-end", check.errors.end)} value={String(reminder.end)}
                  onChange={(e) => setReminder((r) => ({ ...r, end: Number(e.currentTarget.value) }))}>
                  {HOURS.map((h) => <option key={h} value={h}>{String(h).padStart(2, "0")}:00</option>)}
                </select>
              </Field>
            </div>
          )}
          <p class="small muted">{native ? "O Android pode atrasar o aviso para economizar bateria." : "O lembrete funciona no app Android."}</p>
          <button class="btn health-outline wide" type="submit" aria-busy={saving ? "true" : undefined}>
            <Icon name="bell" /> {saving ? "Salvando…" : "Salvar lembrete"}
          </button>
        </div>
      </form>

      <MedicalNote />
    </div>
  );
}
