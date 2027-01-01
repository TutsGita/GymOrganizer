// Páginas "measures" (gráfico por medida e lista por data) e "measure-edit" (registrar ou editar as medidas de uma data).
import { useState } from "preact/hooks";
import { myMeasurements } from "../../data/store.js";
import { back, confirm, open, toast } from "../../app/router.js";
import { localDate, fromKey } from "../../core/dates.js";
import { num1 } from "../../core/numbers.js";
import { CIRCUMFERENCES, CIRC_LABEL, circumferenceSeries, circumferenceSummary, validateCircumferences } from "../../domain/body.js";
import { Icon } from "../../ui/icons.jsx";
import { Chips, Empty, Field, Row, Section, Stats, TopBar, fieldProps } from "../../ui/kit.jsx";
import { LineChart } from "../../ui/charts.jsx";
import { clearCircumferences, restoreMeasurement, saveCircumferences } from "./actions.js";
import { BodyTile, dateBR, signed } from "./parts.jsx";
import "./body.css";

const HINTS = {
  waist: "Na altura do umbigo, sem apertar.", hip: "Na parte mais larga dos glúteos.", chest: "Na linha dos mamilos, braços relaxados.",
  arm: "No meio do braço, relaxado.", thigh: "No meio da coxa, em pé.", calf: "Na parte mais larga."
};
const cm = (v) => `${num1(v)} cm`;
const withCirc = () => myMeasurements.value.filter((m) => m.circumferences && Object.keys(m.circumferences).length);

export function MeasuresPage({ measure }) {
  const summary = circumferenceSummary(myMeasurements.value);
  const available = summary.filter((s) => s.count);
  const [selected, setSelected] = useState(measure && CIRC_LABEL[measure] ? measure : available[0]?.key || "waist");
  const entries = [...withCirc()].reverse();
  const add = <button class="btn primary wide" type="button" onClick={() => open("measure-edit")}><Icon name="plus" /> Registrar medidas</button>;
  if (!entries.length) {
    return (
      <div class="view">
        <TopBar title="Medidas" search={false} />
        <Empty title="Nenhuma medida ainda" text="Cintura, quadril, braço e coxa mostram mudanças que a balança não vê. Meça a cada 2 a 4 semanas, sempre no mesmo horário." action={add} />
      </div>
    );
  }
  const current = summary.find((s) => s.key === selected);
  const points = circumferenceSeries(myMeasurements.value, selected).map((p) => ({ x: fromKey(p.date).getTime(), y: p.value }));
  return (
    <div class="view">
      <TopBar title="Medidas" search={false} />
      <Chips scroll label="Medida" value={selected} onChange={setSelected} options={(available.length ? available : summary).map((s) => [s.key, s.label])} />
      <div class="card">
        <LineChart points={points} unit="cm" empty={current?.count === 1 ? "Registre esta medida em outra data para ver a linha." : "Sem registros desta medida."} />
        {current?.count > 0 && <Stats items={[["Atual", cm(current.last.value), dateBR(current.last.date)], ["Primeira", cm(current.first.value), dateBR(current.first.date)], ["Diferença", current.count > 1 ? signed(current.change, " cm") : "—"]]} />}
      </div>
      {add}
      <Section label="Por data">
        <div class="group">
          {entries.map((m) => (
            <Row key={m.id} lead={<BodyTile name="ruler" />} title={dateBR(m.date)}
              meta={CIRCUMFERENCES.filter(([k]) => m.circumferences[k] > 0).map(([k, label]) => `${label} ${num1(m.circumferences[k])}`).join(" · ")}
              onClick={() => open("measure-edit", { date: m.date })} />
          ))}
        </div>
      </Section>
    </div>
  );
}

export function MeasureEditor({ date: initial }) {
  const today = localDate(Date.now());
  const existing = initial ? withCirc().find((m) => m.date === initial) : null;
  const [form, setForm] = useState(() => {
    const base = { date: existing?.date || today };
    for (const [k] of CIRCUMFERENCES) base[k] = existing?.circumferences?.[k] ? num1(existing.circumferences[k]) : "";
    return base;
  });
  const [shown, setShown] = useState(() => new Set());
  const [saving, setSaving] = useState(false);
  const check = validateCircumferences(form, { today });
  const err = (f) => (shown.has(f) ? check.errors[f] : undefined);
  const set = (f, v) => { setForm((x) => ({ ...x, [f]: v })); setShown((s) => { const n = new Set(s); n.delete(f); return n; }); };
  const show = (f) => setShown((s) => new Set(s).add(f));
  const clash = form.date !== existing?.date && withCirc().some((m) => m.date === form.date);
  const previous = withCirc().filter((m) => m.date < form.date).at(-1);

  const submit = async (e) => {
    e.preventDefault();
    if (!check.valid) {
      setShown(new Set(Object.keys(check.errors)));
      const first = ["date", ...CIRCUMFERENCES.map(([k]) => k)].find((f) => check.errors[f]);
      document.getElementById(`mz-${first}`)?.focus();
      return;
    }
    setSaving(true);
    try {
      await saveCircumferences(form.date, check.values, existing?.date);
      back();
      toast(existing ? "Medidas atualizadas" : "Medidas salvas");
    } catch (error) { setSaving(false); toast("Não foi possível salvar: " + (error?.message || error)); }
  };
  const del = () => confirm({
    title: `Excluir as medidas de ${dateBR(existing.date)}?`,
    text: "Saem dos gráficos. O peso do dia continua.",
    action: "Excluir medidas", danger: true,
    onConfirm: async () => { const before = await clearCircumferences(existing.date); back(); toast("Medidas excluídas", before ? () => restoreMeasurement(before) : undefined); }
  });

  return (
    <div class="view">
      <TopBar title={existing ? "Editar medidas" : "Registrar medidas"} search={false} />
      <form class="form" noValidate onSubmit={submit}>
        <Field id="mz-date" label="Data" error={err("date")} hint={clash ? "Já há medidas nesta data. Salvar substitui." : undefined}>
          <input class="field-in num" type="date" max={today} {...fieldProps("mz-date", err("date"), clash)} value={form.date}
            onInput={(e) => set("date", e.currentTarget.value)} onBlur={() => show("date")} />
        </Field>
        <p class="small muted">Preencha só o que mediu, em centímetros. Use a fita rente à pele, sem apertar.</p>
        <div class="bd-fields">
          {CIRCUMFERENCES.map(([k, label]) => {
            const before = previous?.circumferences?.[k];
            return (
              <Field key={k} id={`mz-${k}`} label={`${label} (cm)`} error={err(k)} hint={before ? `${HINTS[k]} Antes: ${num1(before)}` : HINTS[k]}>
                <input class="field-in num" inputmode="decimal" autocomplete="off" placeholder="Ex.: 82,5" {...fieldProps(`mz-${k}`, err(k), true)}
                  value={form[k]} onInput={(e) => set(k, e.currentTarget.value)} onBlur={() => { if (form[k].trim()) show(k); }} />
              </Field>
            );
          })}
        </div>
        <button class="btn primary wide" type="submit" disabled={saving}><Icon name="check" /> {saving ? "Salvando…" : "Salvar medidas"}</button>
        {existing && <button class="btn quiet-danger wide" type="button" onClick={del}><Icon name="trash" /> Excluir medidas desta data</button>}
      </form>
    </div>
  );
}
