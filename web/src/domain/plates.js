// Calculadora de anilhas: quais anilhas pôr em cada lado da barra para chegar a uma carga.
//
// platesFor(total, { bar, plates }) -> { perSide: [kg, ...] (maior primeiro), loaded, exact, diff }
// - total: carga total desejada (barra + anilhas), em kg;
// - bar: peso da barra (0 para máquina ou carga só de anilhas, contada dos dois lados);
// - plates: anilhas disponíveis (cada valor vale para quantos pares precisar).
// Se a carga exata não fecha, devolve a maior carga possível abaixo dela, com o menor número de anilhas.
export const DEFAULT_PLATES = [25, 20, 15, 10, 5, 2.5, 1.25];
export const BAR_OPTIONS = [20, 15, 10, 0];
export const PLATE_CHOICES = [25, 20, 15, 10, 5, 2.5, 2, 1.25, 1, 0.5];

const STEP = 0.05; // resolução do cálculo (kg)
const units = (kg) => Math.round(kg / STEP);
const kg = (u) => Math.round(u * STEP * 100) / 100;

export function platesFor(total, { bar = 20, plates = DEFAULT_PLATES } = {}) {
  const target = Number(total);
  const barKg = Math.max(0, Number(bar) || 0);
  const empty = { perSide: [], loaded: barKg, exact: target === barKg, diff: Math.round((target - barKg) * 100) / 100 };
  if (!Number.isFinite(target) || target <= barKg) return empty;
  const sizes = [...new Set((plates || []).map(Number).filter((p) => p > 0 && p <= 100))].sort((a, b) => b - a).map(units);
  if (!sizes.length) return empty;
  const side = Math.min(units((target - barKg) / 2), units(300));
  // Menor número de anilhas para cada carga por lado (troco mínimo).
  const best = new Array(side + 1).fill(Infinity);
  const pick = new Array(side + 1).fill(0);
  best[0] = 0;
  for (let w = 1; w <= side; w++) {
    for (const s of sizes) {
      if (s <= w && best[w - s] + 1 < best[w]) { best[w] = best[w - s] + 1; pick[w] = s; }
    }
  }
  let w = side;
  while (w > 0 && best[w] === Infinity) w--;
  const perSide = [];
  for (let left = w; left > 0; left -= pick[left]) perSide.push(kg(pick[left]));
  perSide.sort((a, b) => b - a);
  const loaded = Math.round((barKg + 2 * kg(w)) * 100) / 100;
  return { perSide, loaded, exact: Math.abs(loaded - target) < 0.001, diff: Math.round((target - loaded) * 100) / 100 };
}

// [[25, 2], [5, 1]] a partir de [25, 25, 5].
export function groupPlates(list) {
  const out = [];
  for (const p of list) {
    const last = out.at(-1);
    if (last && last[0] === p) last[1]++; else out.push([p, 1]);
  }
  return out;
}

// --- Libras e aquecimento (0.7) ---
// Em lb a conta é a mesma (platesFor não sabe a unidade): só mudam a barra e as anilhas padrão.
export const LB_PLATES = [45, 35, 25, 10, 5, 2.5];
export const LB_BAR_OPTIONS = [45, 35, 25, 0];
export const LB_PLATE_CHOICES = [55, 45, 35, 25, 15, 10, 5, 2.5, 1.25];

// Opções da calculadora por unidade e a chave do ajuste onde a escolha fica salva.
export function plateOptions(unit = "kg") {
  return unit === "lb"
    ? { key: "platesLb", bar: 45, bars: LB_BAR_OPTIONS, plates: LB_PLATES, choices: LB_PLATE_CHOICES }
    : { key: "plates", bar: 20, bars: BAR_OPTIONS, plates: DEFAULT_PLATES, choices: PLATE_CHOICES };
}

// Séries de aquecimento: barra × 10, 50% × 5, 70% × 3, 85% × 1 da carga de trabalho, cada uma na maior
// carga montável com as anilhas disponíveis sem passar do alvo. Cargas repetidas ou que já chegam na de
// trabalho saem. Tudo na mesma unidade de `work`. -> [{ weight, reps, perSide }]
export const WARMUP_STEPS = [[0, 10], [0.5, 5], [0.7, 3], [0.85, 1]];

export function warmupPlan(work, { bar = 20, plates = DEFAULT_PLATES } = {}) {
  const target = Number(work);
  if (!Number.isFinite(target) || target <= 0) return [];
  const out = [];
  for (const [pct, reps] of WARMUP_STEPS) {
    if (pct === 0 && !bar) continue;
    const goal = pct === 0 ? bar : target * pct;
    const result = platesFor(goal, { bar, plates });
    const weight = result.loaded;
    if (weight <= 0 || weight >= target) continue;
    if (out.length && weight <= out.at(-1).weight) continue;
    out.push({ weight, reps, perSide: result.perSide });
  }
  return out;
}
