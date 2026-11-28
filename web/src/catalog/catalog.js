import { signal } from "@preact/signals";
import { normalize } from "../core/text.js";
import { MUSCLE_NAMES } from "../domain/muscles.js";

// O catálogo continua nos mesmos arquivos do app legado (app/src/main/assets/*.js), carregados como
// scripts clássicos. A interface nova fica em assets/ui/, então os arquivos estão um nível acima.
// Em `npm run dev`, o Vite serve a pasta de assets na raiz.
export const ASSET_BASE = import.meta.env?.DEV ? "/" : "../";
const FILES = ["catalog.js", "wger-catalog.js", "catalog-pt.js", "wger-videos.js", "commons-videos.js", "exercise-media.js"];

export const ALIASES = {
  "Barbell_Bench_Press_-_Medium_Grip": "Supino reto com barra",
  Dumbbell_Bench_Press: "Supino reto com halteres",
  Barbell_Squat: "Agachamento com barra",
  Dumbbell_Lunges: "Afundo com halteres",
  Leg_Press: "Leg press",
  Leg_Extensions: "Cadeira extensora",
  Seated_Leg_Curl: "Cadeira flexora",
  Barbell_Deadlift: "Levantamento terra",
  "Wide-Grip_Lat_Pulldown": "Puxada alta aberta",
  Seated_Cable_Rows: "Remada baixa",
  Bent_Over_Barbell_Row: "Remada curvada",
  Dumbbell_Bicep_Curl: "Rosca direta com halteres",
  Barbell_Curl: "Rosca direta com barra",
  Triceps_Pushdown: "Tríceps na polia",
  Side_Lateral_Raise: "Elevação lateral",
  Dumbbell_Shoulder_Press: "Desenvolvimento com halteres",
  Pushups: "Flexão de braços",
  Plank: "Prancha"
};
export const POPULAR = Object.keys(ALIASES);

export const EQUIPMENT = {
  barbell: "barra", dumbbell: "halteres", cable: "polia", machine: "máquina",
  "body only": "peso corporal", kettlebells: "kettlebell", bands: "elásticos",
  "e-z curl bar": "barra W", "exercise ball": "bola", "medicine ball": "medicine ball"
};

const catalog = new Map();
export const catalogVersion = signal(0);
export const catalogState = signal("idle");
let loading = null;

const loadScript = (name) => new Promise((resolve, reject) => {
  const script = document.createElement("script");
  script.src = ASSET_BASE + name;
  script.onload = resolve;
  script.onerror = () => reject(new Error("Catálogo offline indisponível."));
  document.head.appendChild(script);
});

// Mesma mescla que loadCatalog() faz em app.js.
export function mergeCatalog(globals, custom = []) {
  const map = new Map();
  for (const item of globals.EXERCISES || []) map.set(item.id, item);
  for (const item of globals.WGER_EXERCISES || []) {
    const previous = map.get(item.id);
    map.set(item.id, { ...previous, originalName: previous?.name, ...item });
  }
  for (const [id, [name, instructions]] of Object.entries(globals.GYM_EXERCISES_PT || {})) {
    const item = map.get(id);
    if (item && !item.portuguese) map.set(id, { ...item, originalName: item.originalName || item.name, name, instructions, portuguese: true, machineTranslated: true });
  }
  const media = globals.GYM_EXERCISE_MEDIA || { videos: {}, photos: {} };
  for (const [id, video] of Object.entries({ ...media.videos, ...globals.WGER_VIDEO_ALIASES, ...globals.COMMONS_EXERCISE_VIDEOS })) {
    const item = map.get(id);
    if (item && !item.video) item.video = video;
  }
  for (const [id, images] of Object.entries(media.photos || {})) {
    const item = map.get(id);
    if (item) { item.images = images.map((image) => image.file); item.imageCredits = images; }
  }
  for (const item of custom) map.set(item.id, item);
  return map;
}

export function loadCatalog(custom = []) {
  if (catalogState.value === "ready") return Promise.resolve();
  if (loading) return loading;
  catalogState.value = "loading";
  loading = Promise.all(FILES.map(loadScript)).then(() => {
    const merged = mergeCatalog(window, custom);
    catalog.clear();
    for (const [id, item] of merged) catalog.set(id, item);
    catalogState.value = "ready";
    catalogVersion.value++;
  }).catch((error) => { catalogState.value = "error"; throw error; }).finally(() => { loading = null; });
  return loading;
}

export function setCustomExercises(custom) {
  for (const item of custom) catalog.set(item.id, item);
  catalogVersion.value++;
}

export const getExercise = (id) => catalog.get(id);
export const allExercises = () => [...catalog.values()];
export const catalogSize = () => catalog.size;

// Nome em português. `fallback` é o nome gravado na sessão, para quando o catálogo ainda não carregou.
export function exerciseName(id, fallback) {
  if (ALIASES[id]) return ALIASES[id];
  return catalog.get(id)?.name || fallback || id.replace(/_/g, " ");
}

export const muscleLabel = (key) => MUSCLE_NAMES[key] || key;
export const equipmentLabel = (key) => EQUIPMENT[key] || key || "";

export const photoUrl = (file) => ASSET_BASE + "photos/" + file.split("/").map(encodeURIComponent).join("/");
export const exercisePhoto = (id) => { const file = catalog.get(id)?.images?.[0]; return file ? photoUrl(file) : null; };

export function searchText(item) {
  return normalize([item.name, item.originalName, ALIASES[item.id], item.equipment, EQUIPMENT[item.equipment],
    ...[...(item.primaryMuscles || []), ...(item.secondaryMuscles || [])].flatMap((key) => [key, MUSCLE_NAMES[key]])].filter(Boolean).join(" "));
}

export function searchCatalog(query, { muscle, limit = 60 } = {}) {
  const words = normalize(query.trim()).split(/\s+/).filter(Boolean);
  const out = [];
  for (const item of catalog.values()) {
    if (muscle && !(item.primaryMuscles || []).includes(muscle)) continue;
    if (words.length) {
      const text = item._search || (item._search = searchText(item));
      if (!words.every((word) => text.includes(word))) continue;
    }
    out.push(item);
  }
  if (!words.length && !muscle) {
    const popular = POPULAR.map((id) => catalog.get(id)).filter(Boolean);
    const custom = out.filter((item) => item.custom);
    return [...custom, ...popular].slice(0, limit);
  }
  // Nome que começa com a busca primeiro.
  const first = words[0] || "";
  out.sort((a, b) => {
    const an = normalize(exerciseName(a.id)), bn = normalize(exerciseName(b.id));
    return (bn.startsWith(first) - an.startsWith(first)) || (Boolean(b.images?.length) - Boolean(a.images?.length)) || an.localeCompare(bn);
  });
  return out.slice(0, limit);
}
