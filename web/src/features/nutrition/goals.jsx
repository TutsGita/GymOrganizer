// Página "nutrition-goals": metas de calorias e proteína (manuais) e a estimativa pelo perfil
// (objetivo + atividade, mesma conta do legado). A proteína é a mesma meta que o treinador usa.
import { useState } from "preact/hooks";
import { activeProfile, myMeasurements, myWellness } from "../../data/store.js";
import { back, toast } from "../../app/router.js";
import * as N from "../../domain/nutrition.js";
import { num0 } from "../../core/numbers.js";
import { Icon } from "../../ui/icons.jsx";
import { Field, Section, TopBar, fieldProps } from "../../ui/kit.jsx";
import { MedicalNote } from "../health/parts.jsx";
import { saveNutritionGoals } from "./actions.js";
import { useGoals } from "./screen.jsx";
import "./nutrition.css";

const KCAL = { min: 800, max: 6000, label: "Calorias" };
const PROTEIN = { min: 20, max: 400, label: "Proteína" };

export function NutritionGoalsPage() {
  const wellness = myWellness.value;
  const { estimate } = useGoals();
  const [form, setForm] = useState(() => ({
    kcal: wellness.kcalGoal ? String(wellness.kcalGoal) : "",
    protein: wellness.proteinGoal ? String(wellness.proteinGoal) : "",
    type: wellness.nutritionGoal?.type || "maintain",
    activity: wellness.nutritionGoal?.activity || ""
  }));
  const [shown, setShown] = useState(() => new Set());
  const [saving, setSaving] = useState(false);
  const errors = { kcal: N.validateGoal(form.kcal, KCAL), protein: N.validateGoal(form.protein, PROTEIN) };
  const err = (f) => (shown.has(f) ? errors[f] : undefined);
  const set = (field, value) => { setForm((f) => ({ ...f, [field]: value })); setShown((s) => { const n = new Set(s); n.delete(field); return n; }); };
  const show = (f) => setShown((s) => new Set(s).add(f));
  // Estimativa com o objetivo e a atividade escolhidos agora (antes de salvar).
  const preview = form.activity ? N.caloricEstimate(activeProfile.value || {}, myMeasurements.value, { type: form.type, activity: form.activity }) : null;

  const submit = async (event) => {
    event.preventDefault();
    const first = ["kcal", "protein"].find((f) => errors[f]);
    if (first) { setShown(new Set(["kcal", "protein"])); document.getElementById(`goal-${first}`)?.focus(); return; }
    setSaving(true);
    try {
      await saveNutritionGoals({
        kcal: N.goalNumber(form.kcal), protein: N.goalNumber(form.protein),
        goal: form.activity ? { type: form.type, activity: form.activity } : null
      });
      back();
      toast("Metas salvas");
    } catch (error) { setSaving(false); toast("Não foi possível salvar: " + (error?.message || error)); }
  };

  const shownEstimate = preview || estimate;
  return (
    <div class="view">
      <TopBar title="Metas de nutrição" search={false} />
      <form class="form health" noValidate onSubmit={submit}>
        <Field id="goal-kcal" label="Calorias por dia (kcal)" error={err("kcal")}
          hint={shownEstimate?.kcal ? `Em branco, vale a estimativa: ${num0(shownEstimate.kcal)} kcal.` : "Em branco, o diário mostra só o total do dia."}>
          <input class="field-in num" type="text" inputmode="numeric" placeholder={shownEstimate?.kcal ? `Ex.: ${num0(shownEstimate.kcal)}` : "Ex.: 2200"}
            {...fieldProps("goal-kcal", err("kcal"), true)} value={form.kcal} onInput={(e) => set("kcal", e.currentTarget.value)} onBlur={() => show("kcal")} />
        </Field>
        <Field id="goal-protein" label="Proteína por dia (g)" error={err("protein")}
          hint={shownEstimate ? `Referência geral: ${num0(shownEstimate.protein)} g (0,8 g por kg). O treinador usa esta meta.` : "O treinador usa esta meta para avisar quando a média fica abaixo."}>
          <input class="field-in num" type="text" inputmode="numeric" placeholder="Ex.: 120"
            {...fieldProps("goal-protein", err("protein"), true)} value={form.protein} onInput={(e) => set("protein", e.currentTarget.value)} onBlur={() => show("protein")} />
        </Field>

        <Section id="estimate-title" label="Estimativa pelo perfil">
          <div class="card">
            <div class="field-pair">
              <Field id="goal-type" label="Objetivo">
                <select class="field-in" id="goal-type" value={form.type} onChange={(e) => set("type", e.currentTarget.value)}>
                  {N.GOAL_TYPES.map(([key, label]) => <option key={key} value={key}>{label}</option>)}
                </select>
              </Field>
              <Field id="goal-activity" label="Atividade">
                <select class="field-in" id="goal-activity" value={form.activity} onChange={(e) => set("activity", e.currentTarget.value)}>
                  <option value="">Escolha</option>
                  {N.ACTIVITY_LEVELS.map(([key, label]) => <option key={key} value={key}>{label}</option>)}
                </select>
              </Field>
            </div>
            <p class="small muted">{shownEstimate
              ? `Repouso: ${num0(shownEstimate.basal)} kcal · manutenção: ${num0(shownEstimate.maintenance)} kcal (${shownEstimate.method}).${shownEstimate.kcal === null ? " Sem meta automática de perda de peso para este perfil." : ""}`
              : "Para estimar, o perfil precisa de altura, idade (18+), sexo e um peso registrado."}</p>
          </div>
        </Section>

        <div class="form-actions">
          <button class="btn health wide" type="submit" aria-busy={saving ? "true" : undefined}><Icon name="check" /> {saving ? "Salvando…" : "Salvar metas"}</button>
        </div>
      </form>
      <p class="small faint">Estimativas matemáticas para adultos. Para metas individuais, procure um nutricionista.</p>
      <MedicalNote />
    </div>
  );
}
