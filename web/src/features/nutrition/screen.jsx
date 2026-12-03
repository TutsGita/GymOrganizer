// Saúde › Nutrição: diário do dia (refeições, alimentos, kcal e macros) contra as metas.
// Grava em wellness.meals no formato do legado (domain/nutrition.js), que o treinador lê para a proteína.
import { signal } from "@preact/signals";
import { activeProfile, myMeasurements, myWellness } from "../../data/store.js";
import { open, toast } from "../../app/router.js";
import { addDays, formatDateBR, localDateOf, weekdayOf } from "../../domain/calendar.js";
import * as N from "../../domain/nutrition.js";
import { num0, num1 } from "../../core/numbers.js";
import { Icon } from "../../ui/icons.jsx";
import { Section } from "../../ui/kit.jsx";
import { deleteFood } from "./actions.js";
import "./nutrition.css";

// Dia aberto no diário (null = hoje). Sobrevive à troca de aba, como a sub-vista da Saúde.
export const nutritionDay = signal(null);
const WEEKDAY = ["domingo", "segunda", "terça", "quarta", "quinta", "sexta", "sábado"];

export function dayTitle(day, today) {
  if (day === today) return "Hoje";
  if (day === addDays(today, -1)) return "Ontem";
  return `${WEEKDAY[weekdayOf(day)]}, ${formatDateBR(day).slice(0, 5)}`;
}

export const foodMeta = (food) => {
  const kcal = N.amountOf(food, "energy");
  const protein = N.amountOf(food, "protein");
  return [`${num1(food.portion)} ${food.unit || "g"}`, kcal !== null ? `${num0(kcal)} kcal` : "kcal sem dado",
    protein !== null ? `${num1(protein)} g de proteína` : null].filter(Boolean).join(" · ");
};

export function useGoals() {
  const wellness = myWellness.value;
  const estimate = N.caloricEstimate(activeProfile.value || {}, myMeasurements.value, wellness.nutritionGoal);
  return { estimate, goals: N.nutritionGoals(wellness, estimate) };
}

function Macro({ label, value, goal, unit, partial }) {
  return (
    <div>
      <span class="small muted">{label}</span>
      <strong class="num">{num0(value)} {unit}</strong>
      <span class="small muted num">{goal ? `meta ${num0(goal)} ${unit}` : partial ? "parcial" : " "}</span>
    </div>
  );
}

export function NutritionView({ now }) {
  const today = localDateOf(now);
  const day = nutritionDay.value && nutritionDay.value <= today ? nutritionDay.value : today;
  const wellness = myWellness.value;
  const foods = N.foodsOn(wellness, day);
  const totals = N.dayTotals(foods);
  const groups = N.groupByMeal(foods);
  const { goals } = useGoals();
  const kcal = totals.energy.value;
  const pct = goals.kcal ? Math.min(100, Math.round((kcal / goals.kcal) * 100)) : 0;
  const left = goals.kcal ? Math.round(goals.kcal - kcal) : null;
  const go = (delta) => { const next = addDays(day, delta); nutritionDay.value = next >= today ? null : next; };
  const anyPartial = N.NUTRIENTS.some(([k]) => totals[k].partial);

  const remove = async (food) => {
    const result = await deleteFood(day, food.id);
    if (result) toast(`${food.name} removido`, result.undo);
  };

  const emptyMeals = N.MEALS.filter(([k]) => !groups.some((g) => g.meal === k));

  return (
    <>
      <div class="month-nav day-nav" role="group" aria-label="Dia do diário">
        <button type="button" class="iconbtn" aria-label="Dia anterior" onClick={() => go(-1)}><Icon name="back" /></button>
        <h2 class="num" aria-live="polite">{dayTitle(day, today)}</h2>
        <button type="button" class="iconbtn" aria-label="Próximo dia" disabled={day >= today} onClick={() => go(1)}><Icon name="right" /></button>
      </div>

      <section class="card food-summary" aria-labelledby="kcal-title">
        <div class="card-head">
          <h2 class="label" id="kcal-title">Calorias</h2>
          <button type="button" class="ghost health" onClick={() => open("nutrition-goals")}>{goals.kcal ? "Metas" : "Definir meta"}</button>
        </div>
        <div class="water-total">
          <strong class="display num">{num0(kcal)}</strong>
          <span class="muted num">{goals.kcal ? `de ${num0(goals.kcal)} kcal` : "kcal"}</span>
        </div>
        {goals.kcal ? (
          <>
            <div class="meter health" role="progressbar" aria-label="Calorias do dia em relação à meta" aria-valuemin="0" aria-valuemax={goals.kcal} aria-valuenow={Math.min(kcal, goals.kcal)} aria-valuetext={`${pct}%`}><i style={`width:${pct}%`} /></div>
            <p class="small muted">{left >= 0 ? `Restam ${num0(left)} kcal.` : `${num0(-left)} kcal acima da meta.`}{goals.kcalSource === "estimate" ? " Meta estimada pelo perfil." : ""}</p>
          </>
        ) : <p class="small muted">Defina uma meta de calorias para acompanhar o dia.</p>}
        <div class="stats">
          <Macro label="Proteína" value={totals.protein.value} goal={goals.protein} unit="g" partial={totals.protein.partial} />
          <Macro label="Carboidratos" value={totals.carbs.value} unit="g" partial={totals.carbs.partial} />
          <Macro label="Gorduras" value={totals.fat.value} unit="g" partial={totals.fat.partial} />
        </div>
        <p class="small muted num">Fibras: {num1(totals.fiber.value)} g{anyPartial ? " · Há alimentos sem algum dado: totais parciais." : ""}</p>
      </section>

      <button type="button" class="btn health wide" onClick={() => open("food", { day })}><Icon name="plus" /> Adicionar alimento</button>

      {groups.map((g) => (
        <Section key={g.meal} id={`meal-${g.meal}`} label={g.label}
          end={<span class="small muted num">{num0(g.totals.energy.value)} kcal</span>}>
          <ul class="group" role="list">
            {g.items.map((food) => (
              <li class="row food-row" key={food.id}>
                <button type="button" class="row-link" onClick={() => open("food", { day, id: food.id })} aria-label={`Editar ${food.name}`}>
                  <span class="body"><h3>{food.name}</h3><span class="small muted num">{foodMeta(food)}</span></span>
                </button>
                <button type="button" class="iconbtn" aria-label={`Remover ${food.name}`} onClick={() => remove(food)}><Icon name="trash" /></button>
              </li>
            ))}
          </ul>
          {g.meal !== "other" && <button type="button" class="ghost health" onClick={() => open("food", { day, meal: g.meal })}><Icon name="plus" /> Adicionar ao {g.label.toLowerCase()}</button>}
        </Section>
      ))}

      {emptyMeals.length > 0 && (
        <Section id="meals-empty" label={foods.length ? "Outras refeições" : "Refeições"}>
          <ul class="group" role="list">
            {emptyMeals.map(([key, label]) => (
              <li key={key}>
                <button type="button" class="row" onClick={() => open("food", { day, meal: key })}>
                  <span class="body"><h3>{label}</h3><span class="small muted">Nada registrado</span></span>
                  <Icon name="plus" class="chev" />
                </button>
              </li>
            ))}
          </ul>
        </Section>
      )}

      <p class="small faint">Buscas usam internet; o diário fica salvo no aparelho. Fontes: TACO (NEPA/Unicamp) e Open Food Facts (ODbL).</p>
    </>
  );
}
