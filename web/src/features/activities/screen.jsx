// Páginas "activities" (lista) e "activity-edit" (registrar, editar e excluir corrida, pedal e outras atividades).
import { useState } from "preact/hooks";
import { activeProfileId, data, put, remove } from "../../data/store.js";
import { back, confirm, open, toast } from "../../app/router.js";
import { startOfWeek, shortDate, DAY_MS } from "../../core/dates.js";
import { num1, plural } from "../../core/numbers.js";
import { newId } from "../../core/ids.js";
import { Icon } from "../../ui/icons.jsx";
import { Empty, Field, Row, Section, Stats, Tile, TopBar, fieldProps } from "../../ui/kit.jsx";
import { LIMITS, SPORTS, activityMeta, activityTime, activityTotals, formatMinutes, myActivities, normalizeActivity, validateActivity } from "./logic.js";
import "./activities.css";

const pad = (n) => String(n).padStart(2, "0");
const localStart = (t) => { const d = new Date(t); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`; };
const whenText = (a) => new Date(activityTime(a)).toLocaleString("pt-BR", { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }).replace(/\./g, "");

// Linha usada aqui e na lista de treinos.
export function ActivityRow({ activity, withDate = true }) {
  return <Row lead={<Tile icon="run" />} title={activity.title || "Atividade"} meta={[withDate ? whenText(activity) : "", activityMeta(activity)].filter(Boolean).join(" · ")}
    onClick={() => open("activity-edit", { id: activity.id })} />;
}

export function ActivitiesPage({ now = Date.now() }) {
  const list = myActivities.value;
  const add = <button class="btn primary wide" type="button" onClick={() => open("activity-edit")}><Icon name="plus" /> Registrar atividade</button>;
  if (!list.length) {
    return (
      <div class="view">
        <TopBar title="Corridas e pedais" search={false} />
        <Empty title="Nenhuma atividade ainda" text="Corridas, pedais, caminhadas e natação entram em Progresso junto dos treinos e contam para as conquistas." action={add} />
      </div>
    );
  }
  const month = new Date(now); month.setDate(1); month.setHours(0, 0, 0, 0);
  const thisMonth = activityTotals(list.filter((a) => activityTime(a) >= month.getTime()));
  const weeks = [];
  for (const a of list.slice(0, 120)) {
    const start = startOfWeek(activityTime(a));
    const last = weeks.at(-1);
    if (last && last.start === start) last.items.push(a); else weeks.push({ start, items: [a] });
  }
  const thisWeek = startOfWeek(now);
  const title = (s) => (s === thisWeek ? "Esta semana" : s === startOfWeek(thisWeek - 3 * DAY_MS) ? "Semana passada" : `${shortDate(s)} a ${shortDate(s + 6 * DAY_MS)}`);
  return (
    <div class="view">
      <TopBar title="Corridas e pedais" search={false} />
      <Stats items={[["Neste mês", plural(thisMonth.count, "atividade", "atividades")], ["Tempo", formatMinutes(thisMonth.minutes)], ["Distância", `${num1(thisMonth.km)} km`]]} />
      {add}
      {weeks.map((w) => (
        <Section key={w.start} label={title(w.start)} end={<span class="small muted num">{formatMinutes(activityTotals(w.items).minutes)}</span>}>
          <div class="group">{w.items.map((a) => <ActivityRow key={a.id} activity={a} />)}</div>
        </Section>
      ))}
    </div>
  );
}

export function ActivityEditor({ id, date }) {
  const existing = id ? (data.value.activities || []).find((a) => a.id === id) : null;
  const nowStart = localStart(Date.now());
  const [form, setForm] = useState(() => existing
    ? { sport: existing.sport, title: existing.title || "", start: existing.start, minutes: String(existing.minutes ?? ""), km: existing.km ? String(existing.km).replace(".", ",") : "", kcal: existing.kcal ? String(existing.kcal) : "", notes: existing.notes || "" }
    : { sport: myActivities.value[0]?.sport || "Run", title: "", start: date ? `${date}T${nowStart.slice(11)}` : nowStart, minutes: "", km: "", kcal: "", notes: "" });
  const [shown, setShown] = useState(() => new Set());
  const [saving, setSaving] = useState(false);
  if (id && !existing) return <div class="view"><TopBar title="Atividade" search={false} /><Empty title="Atividade não encontrada" text="Ela foi excluída ou pertence a outro perfil." action={<button class="btn" type="button" onClick={back}>Voltar</button>} /></div>;

  const check = validateActivity(form, { nowStart });
  const err = (f) => (shown.has(f) ? check.errors[f] : undefined);
  const set = (f, v) => { setForm((x) => ({ ...x, [f]: v })); setShown((s) => { const n = new Set(s); n.delete(f); return n; }); };
  const show = (f) => setShown((s) => new Set(s).add(f));

  const submit = async (e) => {
    e.preventDefault();
    if (!check.valid) {
      setShown(new Set(Object.keys(check.errors)));
      const first = ["sport", "title", "start", "minutes", "km", "kcal", "notes"].find((f) => check.errors[f]);
      document.getElementById(`act-${first}`)?.focus();
      return;
    }
    setSaving(true);
    try {
      const mine = (data.value.activities || []).filter((a) => a.profileId === activeProfileId.value);
      const order = mine.reduce((m, a) => Math.max(m, Number(a.order) || 0), -1) + 1;
      const record = normalizeActivity(form, check.values, { existing, profileId: activeProfileId.value, order, legacyId: newId("atividade") });
      await put("activities", record);
      back();
      toast(existing ? "Atividade atualizada" : "Atividade salva");
    } catch (error) { setSaving(false); toast("Não foi possível salvar: " + (error?.message || error)); }
  };
  const del = () => confirm({
    title: `Excluir "${existing.title}"?`,
    text: `A atividade de ${whenText(existing)} sai dos seus treinos.`,
    action: "Excluir atividade", danger: true,
    onConfirm: async () => { const before = existing; await remove("activities", existing.id); back(); toast("Atividade excluída", () => put("activities", before)); }
  });

  return (
    <div class="view">
      <TopBar title={existing ? "Editar atividade" : "Registrar atividade"} search={false} />
      <form class="form" noValidate onSubmit={submit}>
        <Field id="act-sport" label="Modalidade" error={err("sport")}>
          <select class="field-in" {...fieldProps("act-sport", err("sport"))} value={form.sport} onChange={(e) => set("sport", e.currentTarget.value)}>
            {SPORTS.map(([k, label]) => <option key={k} value={k}>{label}</option>)}
          </select>
        </Field>
        <Field id="act-title" label="Nome (opcional)" error={err("title")} hint="Em branco, usa o nome da modalidade.">
          <input class="field-in" maxLength={LIMITS.title} placeholder="Ex.: Pedal da orla" {...fieldProps("act-title", err("title"), true)} value={form.title}
            onInput={(e) => set("title", e.currentTarget.value)} onBlur={() => show("title")} />
        </Field>
        <Field id="act-start" label="Data e hora do início" error={err("start")}>
          <input class="field-in num" type="datetime-local" max={nowStart} {...fieldProps("act-start", err("start"))} value={form.start}
            onInput={(e) => set("start", e.currentTarget.value)} onBlur={() => show("start")} />
        </Field>
        <div class="field-pair">
          <Field id="act-minutes" label="Duração (min)" error={err("minutes")}>
            <input class="field-in num" inputmode="numeric" placeholder="Ex.: 45" {...fieldProps("act-minutes", err("minutes"))} value={form.minutes}
              onInput={(e) => set("minutes", e.currentTarget.value)} onBlur={() => show("minutes")} />
          </Field>
          <Field id="act-km" label="Distância (km)" error={err("km")} hint="Opcional">
            <input class="field-in num" inputmode="decimal" placeholder="Ex.: 5,2" {...fieldProps("act-km", err("km"), true)} value={form.km}
              onInput={(e) => set("km", e.currentTarget.value)} onBlur={() => show("km")} />
          </Field>
        </div>
        <Field id="act-kcal" label="Calorias (kcal)" error={err("kcal")} hint="Opcional. Use o valor do relógio ou do app de corrida, se tiver.">
          <input class="field-in num" inputmode="numeric" placeholder="Ex.: 350" {...fieldProps("act-kcal", err("kcal"), true)} value={form.kcal}
            onInput={(e) => set("kcal", e.currentTarget.value)} onBlur={() => show("kcal")} />
        </Field>
        <Field id="act-notes" label="Nota (opcional)" error={err("notes")}>
          <textarea class="field-in" rows={3} maxLength={LIMITS.notes} placeholder="Ex.: ritmo leve, subida forte no fim" {...fieldProps("act-notes", err("notes"))} value={form.notes}
            onInput={(e) => set("notes", e.currentTarget.value)} />
        </Field>
        <button class="btn primary wide" type="submit" disabled={saving}><Icon name="check" /> {saving ? "Salvando…" : "Salvar atividade"}</button>
        {existing && <button class="btn quiet-danger wide" type="button" onClick={del}><Icon name="trash" /> Excluir atividade</button>}
      </form>
    </div>
  );
}
