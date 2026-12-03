// Nutrição e água: regras puras sobre o objeto `data` da store wellness (mesmo formato do app legado,
// app/src/main/assets/wellness.js, que continua lendo e gravando estes campos):
//   water:            { "AAAA-MM-DD": [{ id, ml }] }
//   waterGoal:        mL por dia (padrão 2000);  waterTargets: { dia: meta vigente naquele dia }
//   meals:            { dia: [{ id, name, source, barcode, portion, unit: "g"|"mL", energy, protein, carbs, fat, fiber, meal? }] }
//                     nutrientes por 100 g/mL (null = sem o dado). `meal` é novo e opcional (o legado ignora).
//   nutritionGoal:    { type: "maintain"|"lose"|"gain"|"muscle", activity: "1.4"|"1.6"|"1.8"|"2" }
//   nutritionTargets: { dia: kcal | null }
//   kcalGoal, proteinGoal: metas manuais (novos e opcionais). `proteinGoal` já é lido pelo treinador (domain/coach.js).

export const NUTRIENTS = [
  ["energy", "Energia", "kcal"], ["protein", "Proteína", "g"], ["carbs", "Carboidratos", "g"],
  ["fat", "Gorduras", "g"], ["fiber", "Fibras", "g"]
];
export const MEALS = [["breakfast", "Café da manhã"], ["lunch", "Almoço"], ["snack", "Lanche"], ["dinner", "Jantar"]];
export const MEAL_LABEL = Object.fromEntries([...MEALS, ["other", "Sem refeição"]]);

export const WATER_DEFAULT = 2000;
export const WATER_LIMITS = { min: 1, max: 5000, goalMin: 100, goalMax: 10000 };
export const FOOD_LIMITS = { name: 160, portionMin: 0.1, portionMax: 10000, energyMax: 1000, otherMax: 100 };

export const GOAL_TYPES = [["maintain", "Manutenção", 1], ["lose", "Perda de peso", 0.9], ["gain", "Ganho de peso", 1.1], ["muscle", "Ganho de massa muscular", 1.05]];
export const ACTIVITY_LEVELS = [["1.4", "Baixa"], ["1.6", "Leve"], ["1.8", "Moderada"], ["2", "Alta"]];

const finite = (n) => typeof n === "number" && Number.isFinite(n);

// --- Água ---

export const waterEntries = (wellness, day) => {
  const value = wellness?.water?.[day];
  if (Array.isArray(value)) return value;
  return Number(value) > 0 ? [{ id: `legado-${day}`, ml: Number(value) }] : [];
};
export const waterSum = (entries) => (entries || []).reduce((s, e) => s + (Number(e?.ml) || 0), 0);
export const waterGoal = (wellness) => Number(wellness?.waterGoal) > 0 ? Number(wellness.waterGoal) : WATER_DEFAULT;
export const waterGoalOn = (wellness, day) => Number(wellness?.waterTargets?.[day]) > 0 ? Number(wellness.waterTargets[day]) : waterGoal(wellness);

export function waterDay(wellness, day) {
  const entries = waterEntries(wellness, day);
  const total = waterSum(entries);
  const goal = waterGoalOn(wellness, day);
  return { day, entries, total, goal, percent: Math.min(100, Math.round((total / goal) * 100)), done: total >= goal };
}

// Últimos `count` dias terminando em `today` (o mais antigo primeiro). `addDays` vem de domain/calendar.js.
export function waterHistory(wellness, today, addDays, count = 7) {
  return Array.from({ length: count }, (_, i) => waterDay(wellness, addDays(today, i - count + 1)));
}

export function withoutWater(wellness, day, id) {
  const entries = waterEntries(wellness, day).filter((e) => e.id !== id);
  return { ...wellness, water: { ...wellness?.water, [day]: entries } };
}

// Nova meta: vale a partir de hoje (dias anteriores guardam a meta que tinham), como no legado.
export function withWaterGoal(wellness, goal, today) {
  return { ...wellness, waterGoal: goal, waterTargets: { ...wellness?.waterTargets, [today]: goal } };
}

export function validateWaterMl(value, { min = WATER_LIMITS.min, max = WATER_LIMITS.max } = {}) {
  const n = Number(value);
  if (value === "" || value === null || value === undefined || !Number.isFinite(n)) return "Informe o volume em mL.";
  if (n < min || n > max) return `Use um valor entre ${min} e ${max.toLocaleString("pt-BR")} mL.`;
  if (!Number.isInteger(n)) return "Use um número inteiro de mL.";
  return null;
}

// Lembrete de água no Android: "início,fim,intervalo" (horas; intervalo 0 desliga). Ver WellnessBridge.java.
export function parseWaterReminder(text) {
  const [start, end, interval] = String(text || "8,21,0").split(",").map(Number);
  return { start: finite(start) ? start : 8, end: finite(end) ? end : 21, interval: finite(interval) ? interval : 0 };
}
export function validateWaterReminder({ start, end, interval }) {
  const errors = {};
  if (!Number.isInteger(start) || start < 0 || start > 23) errors.start = "Escolha uma hora de 0 a 23.";
  if (!Number.isInteger(end) || end < 0 || end > 23) errors.end = "Escolha uma hora de 0 a 23.";
  else if (!errors.start && start > end) errors.end = "O fim precisa ser depois do início.";
  if (!Number.isInteger(interval) || interval < 0 || interval > 12) errors.interval = "Use de 0 a 12 horas.";
  return { valid: !Object.keys(errors).length, errors };
}
export const reminderArgument = ({ start, end, interval }) => `${start},${end},${interval}`;

// --- Alimentos ---

export const foodsOn = (wellness, day) => (Array.isArray(wellness?.meals?.[day]) ? wellness.meals[day] : []);

// Quantidade consumida de um nutriente (null quando o alimento não tem o dado).
export function amountOf(food, key) {
  const per100 = food?.[key];
  const portion = Number(food?.portion);
  if (per100 === null || per100 === undefined || !Number.isFinite(Number(per100)) || !Number.isFinite(portion)) return null;
  return (Number(per100) * portion) / 100;
}

// Totais do dia; `partial` quando algum alimento não tem aquele dado (mesma regra do legado).
export function dayTotals(foods) {
  return Object.fromEntries(NUTRIENTS.map(([key]) => {
    const values = (foods || []).map((f) => amountOf(f, key));
    const known = values.filter((v) => v !== null);
    return [key, { value: known.reduce((s, v) => s + v, 0), partial: known.length !== values.length }];
  }));
}

export const mealOf = (food) => (MEALS.some(([k]) => k === food?.meal) ? food.meal : "other");

// Refeições na ordem do dia; "Sem refeição" (alimentos do legado) por último. Só grupos com itens.
export function groupByMeal(foods) {
  const order = [...MEALS.map(([k]) => k), "other"];
  return order.map((meal) => {
    const items = (foods || []).filter((f) => mealOf(f) === meal);
    return { meal, label: MEAL_LABEL[meal], items, totals: dayTotals(items) };
  }).filter((g) => g.items.length);
}

// Refeição sugerida pela hora (para o primeiro valor do formulário).
export function mealForHour(hour) {
  if (hour < 10) return "breakfast";
  if (hour < 15) return "lunch";
  if (hour < 18) return "snack";
  return "dinner";
}

const parseNumber = (value) => {
  if (value === "" || value === null || value === undefined) return null;
  const n = typeof value === "number" ? value : Number(String(value).replace(",", "."));
  return Number.isFinite(n) ? n : NaN;
};

// Valida o formulário de alimento (strings ou números). Devolve { valid, errors, food } com os números limpos.
export function validateFood(form) {
  const errors = {};
  const name = String(form?.name ?? "").trim();
  if (!name) errors.name = "Informe o nome do alimento.";
  else if (name.length > FOOD_LIMITS.name) errors.name = `Use até ${FOOD_LIMITS.name} caracteres.`;
  const portion = parseNumber(form?.portion);
  if (portion === null || Number.isNaN(portion)) errors.portion = "Informe a quantidade consumida.";
  else if (portion < FOOD_LIMITS.portionMin || portion > FOOD_LIMITS.portionMax) errors.portion = `Use de ${FOOD_LIMITS.portionMin.toLocaleString("pt-BR")} a ${FOOD_LIMITS.portionMax.toLocaleString("pt-BR")}.`;
  const nutrients = {};
  for (const [key] of NUTRIENTS) {
    const n = parseNumber(form?.[key]);
    const max = key === "energy" ? FOOD_LIMITS.energyMax : FOOD_LIMITS.otherMax;
    if (Number.isNaN(n)) errors[key] = "Use só números.";
    else if (n !== null && (n < 0 || n > max)) errors[key] = `Use de 0 a ${max} por 100.`;
    else nutrients[key] = n;
  }
  const valid = !Object.keys(errors).length;
  return {
    valid, errors,
    food: valid ? {
      name, source: String(form?.source || "Rótulo / manual"), barcode: String(form?.barcode || ""),
      portion, unit: form?.unit === "mL" ? "mL" : "g", ...nutrients,
      ...(MEALS.some(([k]) => k === form?.meal) ? { meal: form.meal } : {})
    } : null
  };
}

// Inclui ou substitui (mesmo id) um alimento no dia. Como no legado, registra a meta de kcal vigente no dia.
export function withFood(wellness, day, food, kcalTarget = null) {
  const list = foodsOn(wellness, day);
  const index = list.findIndex((f) => f.id === food.id);
  const meals = index >= 0 ? list.map((f, i) => (i === index ? food : f)) : [...list, food];
  const targets = { ...wellness?.nutritionTargets };
  if (!(day in targets)) targets[day] = kcalTarget;
  return { ...wellness, meals: { ...wellness?.meals, [day]: meals }, nutritionTargets: targets };
}

export function withoutFood(wellness, day, id) {
  return { ...wellness, meals: { ...wellness?.meals, [day]: foodsOn(wellness, day).filter((f) => f.id !== id) } };
}

// Volta o alimento para a posição que tinha (Desfazer depois de remover).
export function restoreFood(wellness, day, food, index) {
  const list = foodsOn(wellness, day).filter((f) => f.id !== food.id);
  list.splice(Math.max(0, Math.min(index, list.length)), 0, food);
  return { ...wellness, meals: { ...wellness?.meals, [day]: list } };
}

// Formulário a partir do que a ponte devolveu (TACO ou Open Food Facts) ou de um alimento salvo.
export function foodForm(food = {}, meal = "other") {
  const text = (v) => (v === null || v === undefined || !Number.isFinite(Number(v)) ? "" : String(Math.round(Number(v) * 10) / 10).replace(".", ","));
  return {
    id: food.id || null, name: String(food.name || "").slice(0, FOOD_LIMITS.name), source: food.source || "Rótulo / manual",
    barcode: food.barcode || "", portion: food.portion ? text(food.portion) : "100", unit: food.unit === "mL" ? "mL" : "g",
    meal: food.meal || meal,
    ...Object.fromEntries(NUTRIENTS.map(([key]) => [key, text(food[key])]))
  };
}

// --- Busca na TACO (índice [[id, descrição]] vindo da ponte) ---

export const normalizeText = (s) => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

export function searchIndex(index, query, limit = 15) {
  const words = normalizeText(query.trim()).split(/\s+/).filter(Boolean);
  if (query.trim().length < 2 || !Array.isArray(index)) return [];
  const hits = [];
  for (const entry of index) {
    const label = normalizeText(entry?.[1]);
    if (words.every((w) => label.includes(w))) hits.push({ id: entry[0], label: entry[1], starts: label.startsWith(words[0]) });
    if (hits.length >= 200) break;
  }
  return hits.sort((a, b) => b.starts - a.starts).slice(0, limit).map(({ id, label }) => ({ id, label }));
}

export const validBarcode = (code) => /^(\d{8}|\d{12,14})$/.test(String(code || "").trim());

// --- Metas ---

// Estimativa de gasto (mesma conta do legado): Mifflin–St Jeor, ou o modelo OKOK quando há impedância plausível.
// `measurements` em ordem de data; usa o peso mais recente.
export function caloricEstimate({ height, age, sex } = {}, measurements = [], goal) {
  const typeInfo = GOAL_TYPES.find(([k]) => k === goal?.type);
  const last = [...(measurements || [])].filter((m) => Number(m.weight) > 0).sort((a, b) => String(a.date).localeCompare(String(b.date))).at(-1);
  const kg = Number(last?.weight);
  if (!ACTIVITY_LEVELS.some(([k]) => k === goal?.activity) || !typeInfo || !height || !age || age < 18 ||
      !["male", "female"].includes(sex) || !(kg >= 25)) return null;
  const male = sex === "male";
  const rest = 10 * kg + 6.25 * height - 5 * age + (male ? 5 : -161);
  if (rest <= 0) return null;
  const z = Number(last?.impedance);
  const okok = z > 0 ? (male
    ? 7.5037 * height + 13.1523 * kg - 4.3376 * age - 0.3486 * z - 311.7751
    : 7.5432 * height + 9.9474 * kg - 3.4382 * age - 0.0415 * z - 309.0821) : 0;
  const useBia = okok >= 0.7 * rest && okok <= 1.3 * rest;
  const basal = useBia ? okok : rest;
  const maintenance = basal * Number(goal.activity);
  const bmi = kg / (height / 100) ** 2;
  const kcal = goal.type === "lose" && bmi < 18.5 ? null : Math.round(maintenance * typeInfo[2]);
  return { basal, maintenance, kcal, method: useBia ? "modelo OKOK com impedância" : "equação de Mifflin–St Jeor", protein: kg * 0.8, weight: kg };
}

// Metas efetivas: a manual vence; sem ela, a estimativa (kcal) e 0,8 g/kg (proteína, só referência).
export function nutritionGoals(wellness, estimate) {
  const manualKcal = Number(wellness?.kcalGoal) > 0 ? Number(wellness.kcalGoal) : null;
  const manualProtein = Number(wellness?.proteinGoal) > 0 ? Number(wellness.proteinGoal) : null;
  return {
    kcal: manualKcal ?? estimate?.kcal ?? null, kcalSource: manualKcal ? "manual" : estimate?.kcal ? "estimate" : null,
    protein: manualProtein ?? (estimate ? Math.round(estimate.protein) : null), proteinSource: manualProtein ? "manual" : estimate ? "reference" : null
  };
}

export function withNutritionGoals(wellness, { kcal, protein }, today) {
  const next = { ...wellness };
  if (kcal) next.kcalGoal = kcal; else delete next.kcalGoal;
  if (protein) next.proteinGoal = protein; else delete next.proteinGoal;
  if (kcal) next.nutritionTargets = { ...wellness?.nutritionTargets, [today]: kcal };
  return next;
}

export function validateGoal(value, { min, max, label }) {
  if (value === "" || value === null || value === undefined) return null; // vazio = sem meta manual
  const n = parseNumber(value);
  if (Number.isNaN(n) || n === null) return "Use só números.";
  if (n < min || n > max) return `${label}: use de ${min.toLocaleString("pt-BR")} a ${max.toLocaleString("pt-BR")}.`;
  return null;
}
export const goalNumber = (value) => { const n = parseNumber(value); return n && !Number.isNaN(n) ? Math.round(n) : null; };
