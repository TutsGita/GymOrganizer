import { signal } from "@preact/signals";
import { closestWord, normalize } from "../core/text.js";
import { MUSCLE_NAMES } from "../domain/muscles.js";

// O catálogo fica em app/src/main/assets/*.js, carregado como scripts clássicos. A interface nova fica em assets/ui/, então os arquivos estão um nível acima.
// Em `npm run dev`, o Vite serve a pasta de assets na raiz.
export const ASSET_BASE = import.meta.env?.DEV ? "/" : "../";
const FILES = ["catalog.js", "wger-catalog.js", "catalog-pt.js", "nomes-pt.js", "wger-videos.js", "commons-videos.js", "exercise-media.js", "offline-videos.js", "drawings.js"];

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
  "e-z curl bar": "barra W", "exercise ball": "bola", "medicine ball": "medicine ball",
  "foam roll": "rolo de espuma", other: "outro equipamento"
};

const DRAWING_CREDIT = {
  author: "Workout Guide, a partir do Everkinetic", license: "CC BY-SA 4.0", licenseUrl: "https://creativecommons.org/licenses/by-sa/4.0/",
  source: "https://github.com/bryllim/workout-guide", edit: "traço simplificado e recolorido"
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
  // Nomes revisados à mão (nomes-pt.js). O nome trocado fica em `oldName`: busca, notas, CSV e fichas antigas ainda o usam.
  for (const [id, name] of Object.entries(globals.GYM_NOMES_PT || {})) {
    const item = map.get(id);
    if (item && item.name !== name) map.set(id, { ...item, name, oldName: item.name });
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
  // Vídeos que vão dentro do app: tocam sem internet, e o quadro do vídeo vira a miniatura.
  const offline = globals.GYM_OFFLINE_VIDEOS;
  for (const [id, slug] of Object.entries(offline?.clips || {})) {
    const item = map.get(id);
    if (!item) continue;
    const poster = { file: `galaxy-${slug}.webp`, source: offline.source, author: offline.author, license: offline.license, licenseUrl: offline.licenseUrl, provider: "Galaxy Fitness", edit: "Quadro extraído do vídeo" };
    const credits = [poster, ...(item.imageCredits || []).filter((c) => c.file !== poster.file)];
    map.set(id, { ...item, clip: `${slug}.mp4`, images: credits.map((c) => c.file), imageCredits: credits });
  }
  // Desenhos: só para quem não tem foto nem vídeo.
  for (const [id, drawing] of Object.entries(globals.GYM_DRAWINGS || {})) {
    const item = map.get(id);
    if (item && !item.images?.length) map.set(id, { ...item, drawing, imageCredits: [DRAWING_CREDIT] });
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
    catalogVersion.value = catalogVersion.peek() + 1;
  }).catch((error) => { catalogState.value = "error"; throw error; }).finally(() => { loading = null; });
  return loading;
}

export function setCustomExercises(custom) {
  for (const item of custom) catalog.set(item.id, item);
  catalogVersion.value = catalogVersion.peek() + 1;
}

// Ler `catalogVersion` aqui faz toda tela que mostra um exercício se redesenhar quando o catálogo termina de carregar.
export const getExercise = (id) => {
  catalogVersion.value;
  return catalog.get(id);
};
export const allExercises = () => [...catalog.values()];

// Nome em português. `fallback` é o nome gravado na sessão, para quando o catálogo ainda não carregou.
export function exerciseName(id, fallback) {
  if (ALIASES[id]) return ALIASES[id];
  return getExercise(id)?.name || fallback || id.replace(/_/g, " ");
}

// Acha o exercício por um nome escrito (nota, ficha recebida): primeiro o nome da tela, depois os antigos e o inglês.
export function findByName(name, items = allExercises()) {
  const wanted = normalize(name).trim();
  if (!wanted) return undefined;
  const byShown = items.find((item) => normalize(ALIASES[item.id] || item.name) === wanted);
  return byShown || items.find((item) => [item.name, item.oldName, item.originalName].some((other) => other && normalize(other) === wanted));
}

export const muscleLabel = (key) => MUSCLE_NAMES[key] || key;
export const equipmentLabel = (key) => EQUIPMENT[key] || key || "";

export const photoUrl = (file) => ASSET_BASE + "photos/" + file.split("/").map(encodeURIComponent).join("/");
export const exercisePhoto = (id) => { const file = catalog.get(id)?.images?.[0]; return file ? photoUrl(file) : null; };

// Quadros do desenho: início e fim do movimento.
export const exerciseDrawing = (id) => { const slug = catalog.get(id)?.drawing; return slug ? [1, 2].map((n) => `${ASSET_BASE}drawings/${slug}-${n}.svg`) : null; };
export const exerciseClip = (id) => { const file = catalog.get(id)?.clip; return file ? ASSET_BASE + "videos/" + file : null; };
// Página externa do vídeo. O Android só abre o arquivo do wger ou a página da obra no Commons (MainActivity).
export const videoPage = (video) => (!video ? null : video.url.startsWith("https://wger.de/") ? video.url : video.source || null);

export function searchText(item) {
  return normalize([item.name, item.oldName, item.originalName, ALIASES[item.id], item.equipment, EQUIPMENT[item.equipment],
    ...[...(item.primaryMuscles || []), ...(item.secondaryMuscles || [])].flatMap((key) => [key, MUSCLE_NAMES[key]])].filter(Boolean).join(" "));
}

// Nome que começa com a busca primeiro; depois os mais comuns, quem tem vídeo, quem tem foto e a ordem alfabética.
export function rankResults(items, first = "") {
  const media = (item) => (item.clip ? 2 : item.images?.length || item.drawing ? 1 : 0);
  const nameOf = new Map(items.map((item) => [item, normalize(ALIASES[item.id] || item.name)]));
  const starts = (item) => Number(Boolean(first) && nameOf.get(item).startsWith(first));
  const common = (item) => { const at = POPULAR.indexOf(item.id); return at < 0 ? POPULAR.length : at; };
  return [...items].sort((a, b) => starts(b) - starts(a) || common(a) - common(b) || media(b) - media(a)
    || nameOf.get(a).localeCompare(nameOf.get(b)));
}

const textOf = (item) => item._search || (item._search = searchText(item));

// Troca cada palavra que não existe no catálogo pela mais parecida ("panturilha" → "panturrilha").
// Devolve null se alguma não tiver parecida.
function fixTyping(words) {
  const known = new Set();
  for (const item of catalog.values()) for (const word of textOf(item).split(/[^a-z0-9]+/)) if (word.length > 3) known.add(word);
  const fixed = words.map((word) => {
    for (const other of known) if (other.includes(word)) return word;
    return closestWord(word, known);
  });
  return fixed.every(Boolean) ? fixed : null;
}

export function searchCatalog(query, { muscle, clip = false, limit = 60 } = {}) {
  const words = normalize(query.trim()).split(/\s+/).filter(Boolean);
  const pool = [...catalog.values()].filter((item) => (!muscle || (item.primaryMuscles || []).includes(muscle)) && (!clip || item.clip));
  if (!words.length && !muscle && !clip) {
    const popular = POPULAR.map((id) => catalog.get(id)).filter(Boolean);
    return [...pool.filter((item) => item.custom), ...popular].slice(0, limit);
  }
  const find = (terms) => pool.filter((item) => terms.every((word) => textOf(item).includes(word)));
  const exact = find(words);
  if (exact.length || !words.length) return rankResults(exact, words[0]).slice(0, limit);
  const fixed = fixTyping(words);
  return fixed ? rankResults(find(fixed), fixed[0]).slice(0, limit) : [];
}
