// Corridas, pedais e outras atividades (frente C2, 0.7). Mesmo formato da store `activities` que o legado lê
// (assets/activities.js, person.outdoorActivities): { id, title, sport, start: "AAAA-MM-DDTHH:MM", minutes, km|null, notes }.
// Campo novo opcional: kcal. O espelho devolve `legacyId` como `id` para o legado.
import { computed } from "@preact/signals";
import { activeProfileId, data } from "../../data/store.js";
import { num0, num1 } from "../../core/numbers.js";

// Mesma lista e mesma ordem do legado.
export const SPORTS = [
  ["Run", "Corrida"], ["TrailRun", "Corrida de trilha"], ["Ride", "Pedal"],
  ["MountainBikeRide", "Mountain bike"], ["Walk", "Caminhada"], ["Hike", "Trilha"],
  ["Swim", "Natação"], ["Rowing", "Remo"], ["Elliptical", "Elíptico"],
  ["InlineSkate", "Patinação"], ["JumpRope", "Pular corda"], ["Mobility", "Mobilidade / alongamento"],
  ["Warmup", "Aquecimento"], ["Workout", "Outra atividade"]
];
export const SPORT_LABEL = Object.fromEntries(SPORTS);
export const LIMITS = { title: 100, notes: 1000, minutesMax: 1440, kmMax: 2000, kcalMax: 10000 };

export const myActivities = computed(() => (data.value?.activities || [])
  .filter((a) => a.profileId === activeProfileId.value && typeof a.start === "string")
  .sort((a, b) => b.start.localeCompare(a.start)));

export const activityDay = (a) => String(a.start || "").slice(0, 10);
export function activityTime(a) {
  const [d, t = "00:00"] = String(a.start || "").split("T");
  const [y, m, day] = d.split("-").map(Number);
  const [hh, mm] = t.split(":").map(Number);
  return new Date(y, (m || 1) - 1, day || 1, hh || 0, mm || 0).getTime();
}

export function formatMinutes(minutes) {
  const n = Math.round(Number(minutes) || 0);
  const h = Math.floor(n / 60), r = n % 60;
  return h ? (r ? `${h} h ${r} min` : `${h} h`) : `${r} min`;
}

export function activityMeta(a) {
  const pace = a.km > 0 && a.minutes > 0 && ["Run", "TrailRun", "Walk", "Hike"].includes(a.sport) ? paceText(a.minutes / a.km) : "";
  return [
    SPORT_LABEL[a.sport] && SPORT_LABEL[a.sport] !== a.title ? SPORT_LABEL[a.sport] : "",
    formatMinutes(a.minutes),
    a.km > 0 ? `${num1(a.km)} km` : "",
    pace,
    a.kcal > 0 ? `${num0(a.kcal)} kcal` : ""
  ].filter(Boolean).join(" · ");
}
const paceText = (minPerKm) => { const m = Math.floor(minPerKm); const s = Math.round((minPerKm - m) * 60); return `${m}:${String(s === 60 ? 0 : s).padStart(2, "0")}/km`; };

const parseNum = (text) => {
  const clean = String(text ?? "").trim().replace(",", ".");
  if (clean === "") return null;
  return /^\d+(\.\d+)?$/.test(clean) ? Number(clean) : NaN;
};

// form: { sport, title, start, minutes, km, kcal, notes } (texto). nowStart = "AAAA-MM-DDTHH:MM" de agora.
export function validateActivity(form, { nowStart } = {}) {
  const errors = {};
  if (!SPORT_LABEL[form.sport]) errors.sport = "Escolha a modalidade.";
  if (String(form.title || "").trim().length > LIMITS.title) errors.title = `Use até ${LIMITS.title} caracteres.`;
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(form.start || "")) errors.start = "Informe a data e a hora.";
  else if (nowStart && form.start > nowStart) errors.start = "A data não pode ser no futuro.";
  const minutes = parseNum(form.minutes);
  if (minutes === null) errors.minutes = "Informe a duração em minutos.";
  else if (Number.isNaN(minutes) || !Number.isInteger(minutes)) errors.minutes = "Use minutos inteiros, como 45.";
  else if (minutes < 1 || minutes > LIMITS.minutesMax) errors.minutes = `Use de 1 a ${LIMITS.minutesMax} minutos.`;
  const km = parseNum(form.km);
  if (km !== null && (Number.isNaN(km) || km <= 0 || km > LIMITS.kmMax)) errors.km = `Use um número de 0,01 a ${LIMITS.kmMax} km, ou deixe em branco.`;
  const kcal = parseNum(form.kcal);
  if (kcal !== null && (Number.isNaN(kcal) || kcal < 1 || kcal > LIMITS.kcalMax)) errors.kcal = `Use de 1 a ${num0(LIMITS.kcalMax)} kcal, ou deixe em branco.`;
  if (String(form.notes || "").length > LIMITS.notes) errors.notes = `Use até ${LIMITS.notes} caracteres.`;
  return { valid: !Object.keys(errors).length, errors, values: { minutes, km, kcal } };
}

// Registro para put("activities"). Novo: id "<perfil>:atividade-..." e legacyId igual ao id que o legado vê.
export function normalizeActivity(form, values, { existing, profileId, order, legacyId }) {
  const title = String(form.title || "").trim() || SPORT_LABEL[form.sport];
  const record = {
    ...(existing || {}),
    title, sport: form.sport, start: form.start, minutes: values.minutes,
    km: values.km === null ? null : Math.round(values.km * 1000) / 1000,
    notes: String(form.notes || "").trim()
  };
  if (values.kcal) record.kcal = Math.round(values.kcal); else delete record.kcal;
  if (!existing) Object.assign(record, { id: `${profileId}:${legacyId}`, profileId, order, legacyId });
  return record;
}

// Resumo de um período: quantidade, minutos, km e kcal.
export function activityTotals(list) {
  return list.reduce((t, a) => ({ count: t.count + 1, minutes: t.minutes + (Number(a.minutes) || 0), km: t.km + (Number(a.km) || 0), kcal: t.kcal + (Number(a.kcal) || 0) }), { count: 0, minutes: 0, km: 0, kcal: 0 });
}
