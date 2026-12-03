// Corpo (frente C2, 0.7): composição corporal pela balança, IMC e medidas de circunferência.
// Funções puras. A matemática da composição é a mesma do app legado (assets/profile.js), extraída para cá.

// Coeficientes do modelo OKOK (documentados em 100nandoo/okok-bia-formulas): altura, peso, idade, impedância, constante.
const BIA = {
  male: {
    water: [0.0939, 0.3758, -0.0032, -0.006925, 0.097],
    muscle: [0.2867, 0.3894, -0.0408, -0.01235, -15.7665],
    fat: [-0.3315, 0.6216, 0.0183, 0.0085, 22.554]
  },
  female: {
    water: [0.0877, 0.2973, 0.0128, -0.00603, 0.5175],
    muscle: [0.3186, 0.1934, -0.0206, -0.0132, -16.4556],
    fat: [-0.3332, 0.7509, 0.0196, 0.0072, 22.7193]
  }
};

export const SEXES = [["female", "Feminino"], ["male", "Masculino"]];

// Composição de uma pesagem. person = { height (cm), age, sex }; mass em kg; ohms opcional.
// Devolve { water (L), fat, muscle, bone (kg) ou null, method: "bia" | "perfil" | null, message, needsProfile, minor }.
export function composition(person = {}, mass, ohms) {
  const height = Number(person.height), age = Number(person.age), sex = person.sex;
  const model = BIA[sex];
  const out = { water: null, fat: null, muscle: null, bone: null, method: null, needsProfile: false, minor: false, message: "" };
  if (!(mass > 0)) { out.message = "Sem pesagem."; return out; }
  if (age > 0 && age < 18) { out.minor = true; out.message = "Estimativas de composição só para adultos."; return out; }
  if (!(height > 0) || !(age >= 18) || !model) {
    out.needsProfile = true;
    out.message = "Informe altura, idade e sexo para estimar a composição.";
    return out;
  }
  const within = (value) => (value > 0 && value < mass ? value : null);
  const male = sex === "male";
  if (ohms > 0) {
    const estimate = ([h, w, a, z, c]) => h * height + w * mass + a * age + z * ohms + c;
    out.water = within(estimate(model.water));
    out.muscle = within(estimate(model.muscle));
    let fat = within(estimate(model.fat));
    if (fat !== null) fat = Math.min(0.45 * mass, Math.max(0.05 * mass, fat));
    out.fat = fat;
    const rest = fat !== null && out.muscle !== null ? within(mass - fat - out.muscle) : null;
    if (rest !== null) out.bone = Math.max(1, Math.min(4, rest));
    out.method = "bia";
    out.message = [out.water, out.fat, out.muscle, out.bone].some((v) => v === null)
      ? "A leitura não fecha com parte das estimativas. Repita a pesagem descalço, com os dois pés apoiados."
      : "Estimativas pelo modelo OKOK com a impedância. A massa óssea é aproximada.";
  } else {
    out.water = within(male ? 2.447 - 0.09516 * age + 0.1074 * height + 0.3362 * mass : -2.097 + 0.1069 * height + 0.2466 * mass);
    const bmi = mass / (height / 100) ** 2;
    out.fat = within((mass * (1.2 * bmi + 0.23 * age - (male ? 10.8 : 0) - 5.4)) / 100);
    out.method = "perfil";
    out.message = "Água e gordura estimadas pelo perfil e pelo peso. Músculo e massa óssea precisam da impedância da balança.";
  }
  return out;
}

export const percentOf = (value, mass) => (value === null || !(mass > 0) ? null : (100 * value) / mass);

// IMC e faixa de peso de referência para adultos (CDC: 18,5 a menos de 25).
export function bmiInfo(height, mass) {
  const h = Number(height) / 100;
  if (!(h > 0)) return null;
  const area = h * h;
  return { bmi: mass > 0 ? mass / area : null, low: 18.5 * area, high: 25 * area };
}

// --- Leitura da balança (window.showScaleStatus vindo de OkokScan.java) ---

// Converte o status nativo num estado de tela. Status: start, waiting, reading, error.
export function scaleState(status, message, mass, ohms) {
  const kg = Number(mass) > 0 ? Number(mass) : 0;
  const z = Number(ohms) > 0 ? Number(ohms) : 0;
  if (status === "start") return { phase: "searching", message: String(message || ""), mass: 0, ohms: 0 };
  if (status === "waiting") return { phase: "measuring", message: String(message || ""), mass: kg, ohms: 0 };
  if (status === "reading" && kg > 0) return { phase: "ready", message: String(message || ""), mass: kg, ohms: z };
  return { phase: "error", message: String(message || "A busca terminou sem leitura."), mass: 0, ohms: 0, help: scaleHelp(message) };
}

// O que fazer em cada erro conhecido da balança (mensagens de OkokScan.java).
export function scaleHelp(message = "") {
  const m = String(message).toLowerCase();
  if (m.includes("autorize") || m.includes("permiss")) return "Permita \"Dispositivos por perto\" (ou localização, no Android 11 ou anterior) nas permissões do app e tente de novo.";
  if (m.includes("indisponível") || m.includes("bluetooth")) return "Ligue o Bluetooth do celular, deixe a balança a até 2 metros e tente de novo.";
  if (m.includes("interrompida")) return "A busca para quando o app sai da tela. Comece de novo e fique no app até a leitura chegar.";
  if (m.includes("nenhuma leitura")) return "Suba descalço com a balança ligada e espere o número parar de piscar. Modelos aceitos: OKOK, Xiaomi Body Composition 2, PICOOC Mini Lite e QN/Renpho.";
  return "Confira o Bluetooth e tente de novo.";
}

// --- Medidas de circunferência ---

export const CIRCUMFERENCES = [
  ["waist", "Cintura"], ["hip", "Quadril"], ["chest", "Peito"], ["arm", "Braço"], ["thigh", "Coxa"], ["calf", "Panturrilha"]
];
export const CIRC_LABEL = Object.fromEntries(CIRCUMFERENCES);
export const CIRC_LIMITS = { min: 10, max: 300 };

const parseCm = (text) => {
  const clean = String(text ?? "").trim().replace(",", ".");
  if (clean === "") return null;
  return /^\d+(\.\d+)?$/.test(clean) ? Number(clean) : NaN;
};

// form = { date, waist: "80,5", ... } (texto). Devolve { valid, errors, values: { waist: 80.5, ... } }.
export function validateCircumferences(form, { today } = {}) {
  const errors = {};
  const values = {};
  if (!/^\d{4}-\d{2}-\d{2}$/.test(form?.date || "")) errors.date = "Escolha a data.";
  else if (today && form.date > today) errors.date = "A data não pode ser no futuro.";
  for (const [key, label] of CIRCUMFERENCES) {
    const n = parseCm(form?.[key]);
    if (n === null) continue;
    if (Number.isNaN(n)) errors[key] = "Use só números, como 82,5.";
    else if (n < CIRC_LIMITS.min || n > CIRC_LIMITS.max) errors[key] = `${label}: use de ${CIRC_LIMITS.min} a ${CIRC_LIMITS.max} cm.`;
    else values[key] = Math.round(n * 10) / 10;
  }
  if (!Object.keys(errors).length && !Object.keys(values).length) errors.waist = "Preencha pelo menos uma medida.";
  return { valid: !Object.keys(errors).length, errors, values };
}

// Pontos de uma medida ao longo do tempo (measurements em qualquer ordem).
export function circumferenceSeries(measurements, key) {
  return (measurements || [])
    .filter((m) => Number(m.circumferences?.[key]) > 0)
    .sort((a, b) => String(a.date).localeCompare(String(b.date)))
    .map((m) => ({ date: m.date, value: Number(m.circumferences[key]) }));
}

// Resumo por medida: última, primeira e diferença desde a primeira.
export function circumferenceSummary(measurements) {
  return CIRCUMFERENCES.map(([key, label]) => {
    const series = circumferenceSeries(measurements, key);
    if (!series.length) return { key, label, count: 0 };
    const first = series[0], last = series.at(-1);
    return { key, label, count: series.length, first, last, change: Math.round((last.value - first.value) * 10) / 10 };
  });
}

// Registro de measurements com as medidas aplicadas (mantém peso e impedância do mesmo dia).
// values vazio remove as circunferências; devolve null se o registro ficaria vazio.
export function withCircumferences(existing, { id, profileId, date }, values) {
  const record = { ...(existing || {}), id, profileId, date };
  if (values && Object.keys(values).length) record.circumferences = { ...values };
  else delete record.circumferences;
  const keep = Object.keys(record).filter((k) => !["id", "profileId", "date", "source", "hcWeight"].includes(k));
  return keep.length ? record : null;
}
