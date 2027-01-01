// Primeiro uso: modelos de ficha e a folha de boas-vindas (frente B, 0.7).
import { useState } from "preact/hooks";
import { activeProfile, myPlans, mySessions, remove, settings, setSetting } from "../../data/store.js";
import { openSheet, toast } from "../../app/router.js";
import { savePlan, saveProfile, saveProgram } from "../../app/actions.js";
import { newId } from "../../core/ids.js";
import { TEMPLATES, buildTemplate } from "../../domain/templates.js";
import { Icon } from "../../ui/icons.jsx";
import { Field, Seg, Stepper, fieldProps } from "../../ui/kit.jsx";

// Cria as fichas e a rotina do modelo no perfil ativo. Desfazer apaga o que acabou de ser criado.
export async function createFromTemplate(template) {
  const { plans, program } = buildTemplate(template, { newId });
  const saved = [];
  for (const plan of plans) saved.push(await savePlan(plan));
  const routine = await saveProgram(program);
  toast(`${template.name}: ${plans.length} fichas criadas`, async () => {
    await remove("programs", routine.id);
    for (const plan of saved) await remove("plans", plan.id);
  });
}

// Chips "Começar com um modelo" do cartão vazio.
export function TemplateChips() {
  return (
    <div class="tpl">
      <h3 class="label" id="tpl-label">Começar com um modelo</h3>
      <div class="chips" role="group" aria-labelledby="tpl-label">
        {TEMPLATES.map((t) => (
          <button type="button" class="chip" key={t.id} onClick={() => createFromTemplate(t)} aria-label={`Criar fichas ${t.name}, ${t.days} treinos por semana`}>
            {t.short}
          </button>
        ))}
      </div>
      <p class="small muted">Cria as fichas e a rotina com séries, repetições e descanso. Dá para editar tudo depois.</p>
    </div>
  );
}

function WelcomeSheet({ close }) {
  const profile = activeProfile.value;
  const [name, setName] = useState(profile?.name && !/^(pessoal|perfil)$/i.test(profile.name) ? profile.name : "");
  const [goal, setGoal] = useState(profile?.trainingHabits?.weeklyGoal || settings.value.weeklyGoal || 3);
  const [unit, setUnit] = useState(settings.value.unit === "lb" ? "lb" : "kg");
  const [error, setError] = useState("");
  const save = async (event) => {
    event.preventDefault();
    if (!name.trim()) { setError("Digite como quer ser chamado."); document.getElementById("welcome-name")?.focus(); return; }
    if (profile) await saveProfile({ ...profile, name: name.trim(), trainingHabits: { ...profile.trainingHabits, weeklyGoal: goal } });
    await setSetting("unit", unit);
    close();
    toast("Tudo pronto");
  };
  return (
    <form class="section welcome" onSubmit={save} noValidate>
      <p class="muted">Três ajustes rápidos. Tudo fica só neste aparelho e pode mudar depois em Perfil › Ajustes.</p>
      <Field id="welcome-name" label="Seu nome" error={error}>
        <input class="field-in" {...fieldProps("welcome-name", error)} maxLength={40} autocomplete="given-name" value={name}
          onInput={(e) => { setName(e.currentTarget.value); if (error) setError(""); }}
          onBlur={() => { if (!name.trim()) setError("Digite como quer ser chamado."); }} />
      </Field>
      <Field id="welcome-goal" label="Treinos por semana" hint="A aba Treinar mostra quanto falta para a meta.">
        <Stepper id="welcome-goal" value={goal} onChange={setGoal} min={1} max={7} label="treinos por semana" />
      </Field>
      <Field id="welcome-unit" label="Unidade de peso" as="fieldset">
        <Seg labelledby="welcome-unit-label" value={unit} onChange={setUnit} options={[["kg", "Quilos (kg)"], ["lb", "Libras (lb)"]]} />
      </Field>
      <button class="btn primary wide" type="submit"><Icon name="check" /> Começar</button>
      <button class="ghost" type="button" onClick={close}>Pular por agora</button>
    </form>
  );
}

// Mostra a folha uma vez, só para quem ainda não tem ficha nem treino (quem atualiza do 0.6 não vê).
export function maybeWelcome() {
  if (settings.value.onboardingDone) return;
  if (myPlans.value.length || mySessions.value.length) return;
  setSetting("onboardingDone", true).catch(() => {});
  openSheet((close) => <WelcomeSheet close={close} />, "Boas-vindas");
}
