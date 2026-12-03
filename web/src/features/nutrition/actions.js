// Gravação de água, alimentos e metas na store wellness ({ profileId, data }), no formato do legado.
// As regras estão em domain/nutrition.js; aqui só lemos o estado atual e gravamos.
import { activeProfileId, myWellness, put } from "../../data/store.js";
import { addWater } from "../../app/actions.js";
import { newId } from "../../core/ids.js";
import { localDateOf } from "../../domain/calendar.js";
import * as N from "../../domain/nutrition.js";

const save = (next) => put("wellness", { profileId: activeProfileId.value, data: next });
const today = () => localDateOf(Date.now());

// Mesmo caminho da Início (addWater em app/actions.js). Devolve o id do registro, para o Desfazer.
export async function drinkWater(ml, day = today()) {
  await addWater(ml, day);
  return N.waterEntries(myWellness.value, day).at(-1)?.id || null;
}

export async function removeWater(day, id) {
  await save(N.withoutWater(myWellness.value, day, id));
}

// Desfazer de uma remoção: devolve o registro à posição em que estava.
export async function restoreWater(day, entry, index) {
  const w = myWellness.value;
  const list = N.waterEntries(w, day).filter((e) => e.id !== entry.id);
  list.splice(Math.max(0, Math.min(index, list.length)), 0, entry);
  await save({ ...w, water: { ...w.water, [day]: list } });
}

export async function setWaterGoal(goal) {
  await save(N.withWaterGoal(myWellness.value, goal, today()));
}

// Grava (novo ou editado) e devolve o alimento salvo.
export async function saveFood(day, food, kcalTarget = null) {
  const record = { ...food, id: food.id || newId("food") };
  await save(N.withFood(myWellness.value, day, record, kcalTarget));
  return record;
}

export async function deleteFood(day, id) {
  const w = myWellness.value;
  const list = N.foodsOn(w, day);
  const index = list.findIndex((f) => f.id === id);
  if (index < 0) return null;
  const food = list[index];
  await save(N.withoutFood(w, day, id));
  return { food, undo: () => save(N.restoreFood(myWellness.value, day, food, index)) };
}

export async function saveNutritionGoals({ kcal, protein, goal }) {
  let next = N.withNutritionGoals(myWellness.value, { kcal, protein }, today());
  if (goal) next = { ...next, nutritionGoal: goal };
  await save(next);
}
