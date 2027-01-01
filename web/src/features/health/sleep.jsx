// Diário de sono: última noite, médias de 7 e 30 dias, dívida contra a meta, regularidade,
// gráfico das últimas 14 noites e relação com o treino. Editor de uma noite (página da pilha).
import { useState } from "preact/hooks";
import { activeProfileId, mySessions, mySleep } from "../../data/store.js";
import { back, confirm, open, toast } from "../../app/router.js";
import { addDays, formatDateBR, localDateOf } from "../../domain/calendar.js";
import { SLEEP_LIMITS, formatDuration, sleepMinutes, sleepSummary, validateSleep } from "../../domain/sleep.js";
import { num1, plural } from "../../core/numbers.js";
import { Icon } from "../../ui/icons.jsx";
import { BarChart } from "../../ui/charts.jsx";
import { Empty, Field, Section, Stepper, TopBar, fieldProps } from "../../ui/kit.jsx";
import { deleteSleep, saveSleep, setSleepGoalHours, sleepGoalHours } from "./actions.js";
import { MedicalNote } from "./parts.jsx";
import { QUALITY_WORDS, lastNightOf } from "./util.js";

const GOALS = [6, 6.5, 7, 7.5, 8, 8.5, 9, 9.5, 10];
const WEEKDAY_SHORT = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];
const dayLabel = (date, today) => (date === today ? "Hoje" : date === addDays(today, -1) ? "Ontem"
  : `${WEEKDAY_SHORT[new Date(`${date}T12:00`).getDay()]}, ${formatDateBR(date).slice(0, 5)}`);
const hoursText = (minutes) => (minutes === null || minutes === undefined ? "—" : formatDuration(minutes));

function Quality({ value }) {
  return (
    <span class="quality-dots" role="img" aria-label={`Qualidade ${value} de 5: ${QUALITY_WORDS[value] || ""}`}>
      {[1, 2, 3, 4, 5].map((n) => <i key={n} class={n <= value ? "on" : ""} />)}
    </span>
  );
}

export function SleepView({ now }) {
  const entries = mySleep.value;
  const today = localDateOf(now);
  if (!entries.length) {
    return <Empty tone="health" title="Nenhuma noite registrada"
      text="Anote quando deitou e acordou para ver suas médias, a dívida de sono e a relação com os treinos."
      action={<button class="btn health" type="button" onClick={() => open("sleep-edit", {})}><Icon name="moon" /> Registrar sono</button>} />;
  }
  const goal = sleepGoalHours();
  const s = sleepSummary(entries, mySessions.value, { now, goalHours: goal });
  const night = lastNightOf(entries, now);
  const byDate = new Map(entries.map((e) => [e.date, e]));
  const bars = Array.from({ length: 14 }, (_, i) => {
    const date = addDays(today, i - 13);
    const minutes = byDate.has(date) ? sleepMinutes(byDate.get(date)) : null;
    return { y: minutes ? Math.round(minutes / 6) / 10 : 0, label: String(Number(date.slice(8))), tip: minutes ? dayLabel(date, today) : `${dayLabel(date, today)}, sem registro` };
  });
  const recent = [...entries].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 10);
  const trend = s.trend.enough && s.trend.direction !== "estável" ? `${s.trend.direction === "subindo" ? "+" : "−"}${formatDuration(Math.abs(s.trend.deltaMinutes))} vs. semana anterior` : null;

  return (
    <>
      {night ? (
        <section class="card night" aria-labelledby="night-title">
          <div class="card-head"><h2 id="night-title" class="label">Última noite</h2>
            <button type="button" class="ghost health" onClick={() => open("sleep-edit", { id: night.id })}>Editar</button></div>
          <div class="night-main">
            <strong class="display num">{formatDuration(sleepMinutes(night))}</strong>
            <span class="num muted">{night.bedtime} → {night.wake}</span>
          </div>
          <div class="night-meta small muted">{night.quality ? <><Quality value={night.quality} /> {QUALITY_WORDS[night.quality]}</> : night.source === "health-connect" ? "Do Health Connect · sem nota" : "Sem nota"}{Number.isInteger(night.awakenings) ? ` · ${plural(night.awakenings, "despertar", "despertares")}` : ""}</div>
          {night.notes && <p class="small">{night.notes}</p>}
        </section>
      ) : (
        <section class="card night empty-night" aria-labelledby="night-title">
          <h2 id="night-title">Como foi a última noite?</h2>
          <p class="small muted">Leva uns segundos: horários e uma nota de 1 a 5.</p>
          <button class="btn health wide" type="button" onClick={() => open("sleep-edit", {})}><Icon name="moon" /> Registrar sono</button>
        </section>
      )}

      <div class="stats">
        <div><span class="small muted">Média 7 dias</span><strong class="num">{hoursText(s.last7.minutes)}</strong><span class="small muted">{plural(s.last7.nights, "noite", "noites")}</span></div>
        <div><span class="small muted">Média 30 dias</span><strong class="num">{hoursText(s.last30.minutes)}</strong><span class="small muted">{plural(s.last30.nights, "noite", "noites")}</span></div>
        <div><span class="small muted">Dívida 7 dias</span><strong class={`num${s.debt7.minutes >= 120 ? " warn-text" : ""}`}>{s.debt7.nights ? formatDuration(s.debt7.minutes) || "0 h" : "—"}</strong><span class="small muted">meta {num1(goal)} h/noite</span></div>
      </div>
      {trend && <p class="small muted trend"><Icon name={s.trend.direction === "subindo" ? "up" : "down"} size={16} /> {trend}</p>}

      <Section id="sleep-chart-title" label="Últimas 14 noites" end={
        <label class="goal-pick small muted">Meta
          <select class="field-in compact num" value={String(goal)} onChange={(e) => setSleepGoalHours(Number(e.currentTarget.value))} aria-label="Meta de sono por noite">
            {GOALS.map((h) => <option key={h} value={h}>{num1(h)} h</option>)}
          </select>
        </label>}>
        <div class="card"><BarChart bars={bars} unit="h" fmt={num1} tone="health" dimLast={false} goal={goal} label="Horas de sono nas últimas 14 noites" /></div>
      </Section>

      <Section id="sleep-insights-title" label="Padrões">
        <ul class="group" role="list">
          <li class="row">
            <div class="body"><h3>Regularidade</h3>
              <div class="small muted">{s.consistency.enough
                ? `${s.consistency.label[0].toUpperCase()}${s.consistency.label.slice(1)}: deita por volta das ${s.consistency.bedtime} e acorda às ${s.consistency.wake} (variação de ${Math.round((s.consistency.bedtimeSd + s.consistency.wakeSd) / 2)} min).`
                : "Registre 3 noites em 14 dias para ver se seus horários são regulares."}</div></div>
          </li>
          <li class="row">
            <div class="body"><h3>Dívida de sono</h3>
              <div class="small muted">{s.debt7.nights
                ? s.debt7.minutes ? `Faltaram ${formatDuration(s.debt7.minutes)} para a meta em 7 dias; ${plural(s.debt7.nightsBelowGoal, "noite ficou", "noites ficaram")} abaixo.` : "Em dia com a meta nos últimos 7 dias."
                : "Sem noites registradas nos últimos 7 dias."}</div></div>
          </li>
          <li class="row">
            <div class="body"><h3>Sono e treino</h3><div class="small muted">{s.performance.text}</div></div>
          </li>
        </ul>
      </Section>

      <Section id="sleep-list-title" label="Noites registradas">
        <ul class="group" role="list">
          {recent.map((e) => (
            <li key={e.id}>
              <button type="button" class="row" onClick={() => open("sleep-edit", { id: e.id })}>
                <div class="body"><h3>{dayLabel(e.date, today)}</h3><div class="small muted num">{e.bedtime} → {e.wake} · {QUALITY_WORDS[e.quality] || "sem nota"}</div></div>
                <div class="end num">{formatDuration(sleepMinutes(e))}</div>
                <Icon name="right" class="chev" />
              </button>
            </li>
          ))}
        </ul>
      </Section>
    </>
  );
}

// Editor de uma noite. `id` edita; `date` abre um dia específico (cria ou edita o que existir).
export function SleepEditor({ id, date: initialDate }) {
  const today = localDateOf(Date.now());
  const profileId = activeProfileId.value;
  const entries = mySleep.value;
  const existing = id ? entries.find((e) => e.id === id) : initialDate ? entries.find((e) => e.date === initialDate) : null;
  const last = [...entries].sort((a, b) => b.date.localeCompare(a.date))[0];
  const [form, setForm] = useState(() => existing
    ? { date: existing.date, bedtime: existing.bedtime, wake: existing.wake, quality: existing.quality, awakenings: existing.awakenings ?? 0, notes: existing.notes || "" }
    : { date: initialDate || today, bedtime: last?.bedtime || "23:00", wake: last?.wake || "07:00", quality: null, awakenings: 0, notes: "" });
  const [shown, setShown] = useState(() => new Set());
  const [saving, setSaving] = useState(false);

  if (id && !existing) return <div class="view"><TopBar title="Sono" search={false} /><Empty tone="health" title="Registro não encontrado" text="Esta noite foi apagada ou pertence a outro perfil." /></div>;

  const input = { profileId, ...form, awakenings: Number(form.awakenings) || 0 };
  const { errors } = validateSleep(input);
  const err = (f) => (shown.has(f) ? errors[f] : undefined);
  const set = (field, value, reveal = false) => {
    setForm((f) => ({ ...f, [field]: value }));
    setShown((s) => { const n = new Set(s); if (reveal) n.add(field); else n.delete(field); return n; });
  };
  const show = (f) => setShown((s) => new Set(s).add(f));
  const minutes = sleepMinutes(form);
  const clash = form.date !== existing?.date && entries.some((e) => e.date === form.date);

  const submit = async (event) => {
    event.preventDefault();
    const check = validateSleep(input);
    if (!check.valid) {
      setShown(new Set(Object.keys(check.errors)));
      const first = ["date", "bedtime", "wake", "quality", "awakenings", "notes"].find((f) => check.errors[f]);
      const el = document.getElementById(`sleep-${first}`);
      el?.focus?.(); el?.scrollIntoView?.({ block: "center" });
      return;
    }
    setSaving(true);
    try {
      await saveSleep(input, existing?.id);
      back();
      toast(existing ? "Noite atualizada" : "Noite registrada");
    } catch (error) { setSaving(false); toast("Não foi possível salvar: " + (error?.message || error)); }
  };

  const askDelete = () => confirm({
    title: `Apagar a noite de ${formatDateBR(existing.date)}?`,
    text: "O registro sai das médias e do gráfico.",
    action: "Apagar noite", danger: true,
    onConfirm: async () => { await deleteSleep(existing.id); back(); toast("Noite apagada"); }
  });

  return (
    <div class="view">
      <TopBar title={existing ? "Editar noite" : "Registrar sono"} search={false} />
      <form class="form health" noValidate onSubmit={submit}>
        <Field id="sleep-date" label="Dia em que acordou" error={err("date")} hint={clash ? "Já existe um registro neste dia. Salvar substitui." : undefined}>
          <input class="field-in num" type="date" max={today} {...fieldProps("sleep-date", err("date"), clash)} value={form.date}
            onInput={(e) => set("date", e.currentTarget.value)} onBlur={() => show("date")} />
        </Field>

        <div class="field-pair">
          <Field id="sleep-bedtime" label="Deitou" error={err("bedtime")}>
            <input class="field-in num" type="time" {...fieldProps("sleep-bedtime", err("bedtime"))} value={form.bedtime}
              onInput={(e) => set("bedtime", e.currentTarget.value)} onBlur={() => show("bedtime")} />
          </Field>
          <Field id="sleep-wake" label="Acordou" error={err("wake")}>
            <input class="field-in num" type="time" {...fieldProps("sleep-wake", err("wake"))} value={form.wake}
              onInput={(e) => set("wake", e.currentTarget.value)} onBlur={() => show("wake")} />
          </Field>
        </div>
        {minutes && !errors.wake && !errors.bedtime && <p class="preview" aria-live="polite"><Icon name="moon" size={18} /><span><strong class="num">{formatDuration(minutes)} de sono</strong><span class="small muted">Atravessa a meia-noite quando acordar é mais cedo que deitar.</span></span></p>}

        <Field as="fieldset" id="sleep-quality" label="Como você dormiu?" error={err("quality")}>
          <div class="quality" role="radiogroup" aria-labelledby="sleep-quality-label" aria-describedby={err("quality") ? "sleep-quality-msg" : undefined}>
            {[1, 2, 3, 4, 5].map((n) => (
              <button type="button" role="radio" key={n} id={n === 1 ? "sleep-quality" : undefined} aria-checked={form.quality === n}
                onClick={() => set("quality", n)}><span class="num">{n}</span><span class="word">{QUALITY_WORDS[n]}</span></button>
            ))}
          </div>
        </Field>

        <Field as="fieldset" id="sleep-awakenings" label="Despertares" hint="Quantas vezes acordou durante a noite." error={err("awakenings")}>
          <Stepper id="sleep-awakenings" label="despertares" value={form.awakenings} min={0} max={SLEEP_LIMITS.awakenings} onChange={(v) => set("awakenings", v)} />
        </Field>

        <Field id="sleep-notes" label="Nota (opcional)" error={err("notes")}>
          <textarea class="field-in" rows={3} maxLength={SLEEP_LIMITS.notes} {...fieldProps("sleep-notes", err("notes"))} value={form.notes}
            placeholder="Ex.: café tarde, calor, treino à noite" onInput={(e) => set("notes", e.currentTarget.value)} onBlur={() => show("notes")} />
        </Field>

        <div class="form-actions">
          <button class="btn health wide" type="submit" aria-busy={saving ? "true" : undefined}><Icon name="check" /> {saving ? "Salvando…" : existing ? "Salvar alterações" : "Salvar noite"}</button>
          {existing && <button class="btn wide quiet-danger" type="button" onClick={askDelete}><Icon name="trash" /> Apagar noite</button>}
        </div>
      </form>
      <MedicalNote />
    </div>
  );
}
