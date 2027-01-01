// Migração do blob v1 (localStorage "gym-organizer-v1") para as stores do esquema v2.
//
// Regras:
// - Função pura: não lê nem grava nada. Quem chama decide onde gravar.
// - Sem perda: todo campo desconhecido é guardado (no próprio registro ou em settings.legacyExtra),
//   e toLegacyV1() reconstrói o blob original a partir das stores.
// - Determinística: o mesmo blob gera sempre os mesmos ids, então importar o mesmo backup duas vezes
//   não duplica nada.
// - Fichas são por perfil (decisão do projeto, 28/11/2026). Toda ficha e rotina existente vai para o
//   perfil ativo. Se outro perfil já treinou com uma ficha (mesmo nome no histórico), ele recebe uma
//   cópia própria, para não perder acesso a ela.
// - Stores que o app legado não conhece (lembretes, doses, sono, mesociclos, metas, fotos; ver MIRRORED_STORES) vão no
//   blob dentro de `v2.collections` = { <store>: [registros] }. O app legado preserva `v2` como está, então
//   elas sobrevivem ao espelho, ao backup automático do Android (que só copia o Local Storage) e à releitura.

import { MIRRORED_STORES } from "../schema.js";

export const LEGACY_DEFAULT_PROFILE = "personal";
export const COLLECTIONS_KEY = "collections";

// "circumferences" (C2, 0.7): medidas por data { "AAAA-MM-DD": { waist, ... } }, vão para measurements[].circumferences.
const PROFILE_SPLIT_KEYS = ["weights", "impedance", "wellness", "outdoorActivities", "circumferences"];
const KNOWN_TOP_KEYS = new Set([
  "plans", "history", "active", "rest", "programs", "custom", "scaleProfiles", "scaleProfileId", "profile", "v2"
]);

// Ajustes que só a interface nova usa (tema, notas, metas). No blob v1 ficam em `v2`, que o app legado
// preserva como está; nas stores viram registros comuns de `settings`.
// `collections` é reservado para as stores espelhadas; `collectionsExtra` guarda coleções desconhecidas
// (de uma versão mais nova) para devolvê-las intactas.
export const CORE_SETTINGS = new Set(["activeProfileId", "rest", "legacyExtra", "migration", COLLECTIONS_KEY, "collectionsExtra"]);

const isObject = (value) => value !== null && typeof value === "object" && !Array.isArray(value);
const clone = (value) => (value === undefined ? undefined : JSON.parse(JSON.stringify(value)));

// Repete o que app.js faz ao abrir: cria o perfil "personal" a partir de state.profile se não houver perfis
// e corrige o perfil ativo.
export function normalizeV1(input) {
  const blob = clone(input) || {};
  if (!Array.isArray(blob.plans)) blob.plans = [];
  if (!Array.isArray(blob.history)) blob.history = [];
  if (!isObject(blob.scaleProfiles) || !Object.keys(blob.scaleProfiles).length) {
    blob.scaleProfiles = {
      [LEGACY_DEFAULT_PROFILE]: { name: "Meu perfil", height: null, weights: {}, ...(isObject(blob.profile) ? blob.profile : {}) }
    };
  }
  delete blob.profile;
  if (!Object.hasOwn(blob.scaleProfiles, blob.scaleProfileId)) blob.scaleProfileId = Object.keys(blob.scaleProfiles)[0];
  if (!Array.isArray(blob.programs)) blob.programs = [];
  if (!Array.isArray(blob.custom)) blob.custom = [];
  normalizeCollections(blob);
  return blob;
}

// Forma canônica de `v2.collections`: sem coleções vazias e sem objetos vazios (é o que toLegacyV1 grava).
function normalizeCollections(blob) {
  if (!isObject(blob.v2)) return;
  const collections = blob.v2[COLLECTIONS_KEY];
  if (isObject(collections)) {
    for (const name of MIRRORED_STORES) {
      if (Array.isArray(collections[name]) && !collections[name].length) delete collections[name];
    }
    if (!Object.keys(collections).length) delete blob.v2[COLLECTIONS_KEY];
  }
  if (!Object.keys(blob.v2).length) delete blob.v2;
}

// Separa `v2.collections` em stores. Coleção desconhecida (ou fora do formato) fica em `extra`, intacta.
function splitCollections(v2) {
  const stores = Object.fromEntries(MIRRORED_STORES.map((name) => [name, []]));
  const extra = {};
  const collections = isObject(v2) ? v2[COLLECTIONS_KEY] : undefined;
  if (isObject(collections)) {
    for (const [name, value] of Object.entries(collections)) {
      if (MIRRORED_STORES.includes(name) && Array.isArray(value)) stores[name] = clone(value);
      else extra[name] = value;
    }
  }
  return { stores, extra };
}

function uniqueId(base, used) {
  let id = base;
  for (let n = 2; used.has(id); n++) id = `${base}-${n}`;
  used.add(id);
  return id;
}

export function migrateV1toV2(input) {
  const blob = normalizeV1(input);
  const activeProfileId = blob.scaleProfileId;
  const profileIds = Object.keys(blob.scaleProfiles);
  const ownerOf = (entry) => entry.profileId || LEGACY_DEFAULT_PROFILE;

  const profiles = [];
  const measurements = [];
  const wellness = [];
  const activities = [];
  profileIds.forEach((id, order) => {
    const person = blob.scaleProfiles[id] || {};
    const rest = {};
    for (const [key, value] of Object.entries(person)) if (!PROFILE_SPLIT_KEYS.includes(key)) rest[key] = value;
    profiles.push({ ...rest, id, order });

    const weights = isObject(person.weights) ? person.weights : {};
    const impedance = isObject(person.impedance) ? person.impedance : {};
    const circumferences = isObject(person.circumferences) ? person.circumferences : {};
    const days = new Set([...Object.keys(weights), ...Object.keys(impedance), ...Object.keys(circumferences)]);
    for (const date of [...days].sort()) {
      const record = { id: `${id}:${date}`, profileId: id, date };
      if (Object.hasOwn(weights, date)) record.weight = weights[date];
      if (Object.hasOwn(impedance, date)) record.impedance = impedance[date];
      if (Object.hasOwn(circumferences, date)) record.circumferences = circumferences[date];
      measurements.push(record);
    }
    // Valores fora do formato esperado (ou mapas vazios) ficam no perfil como estavam.
    if (person.impedance !== undefined && (!isObject(person.impedance) || !Object.keys(person.impedance).length)) {
      profiles.at(-1).legacyImpedance = person.impedance;
    }
    if (person.weights !== undefined && !isObject(person.weights)) profiles.at(-1).legacyWeights = person.weights;
    if (person.circumferences !== undefined && (!isObject(person.circumferences) || !Object.keys(person.circumferences).length)) {
      profiles.at(-1).legacyCircumferences = person.circumferences;
    }

    if (person.wellness !== undefined) wellness.push({ profileId: id, data: person.wellness });

    const outdoor = Array.isArray(person.outdoorActivities) ? person.outdoorActivities : [];
    const usedActivity = new Set();
    outdoor.forEach((activity, index) => {
      const base = activity?.id || `atividade-${activity?.start || index}`;
      activities.push({ ...activity, id: `${id}:${uniqueId(String(base), usedActivity)}`, profileId: id, order: index, legacyId: activity?.id });
    });
    if (person.outdoorActivities !== undefined && (!Array.isArray(person.outdoorActivities) || !outdoor.length)) {
      profiles.at(-1).legacyOutdoorActivities = person.outdoorActivities;
    }
  });

  const usedSession = new Set();
  const sessions = blob.history.map((entry, index) => {
    const profileId = ownerOf(entry);
    const base = entry.id || `sessao-${entry.started ?? entry.ended ?? index}-${profileId}`;
    return { ...entry, id: uniqueId(String(base), usedSession), profileId, order: index, legacyHadId: Boolean(entry.id), legacyHadProfile: Object.hasOwn(entry, "profileId") };
  });

  // Fichas por perfil.
  const plans = [];
  blob.plans.forEach((plan, order) => {
    const owner = plan.profileId && profileIds.includes(plan.profileId) ? plan.profileId : activeProfileId;
    plans.push({ ...plan, profileId: owner, order, legacyHadProfile: Object.hasOwn(plan, "profileId") });
    // Ficha que já tem dono (gravada pela interface nova) não ganha cópias de novo.
    if (plan.profileId && profileIds.includes(plan.profileId)) return;
    const usedBy = new Set(blob.history.filter((entry) => entry.name === plan.name).map(ownerOf));
    for (const other of profileIds) {
      if (other === owner || !usedBy.has(other)) continue;
      plans.push({ ...clone(plan), id: `${plan.id}@${other}`, profileId: other, order, copiedFrom: plan.id, generatedCopy: true });
    }
  });
  const programs = blob.programs.map((program, order) => ({
    ...program,
    profileId: program.profileId && profileIds.includes(program.profileId) ? program.profileId : activeProfileId,
    order,
    legacyHadProfile: Object.hasOwn(program, "profileId")
  }));

  const customExercises = blob.custom.map((item, order) => ({ ...item, order }));

  const settings = [{ key: "activeProfileId", value: activeProfileId }];
  if (blob.rest !== undefined) settings.push({ key: "rest", value: blob.rest });
  const extra = {};
  for (const [key, value] of Object.entries(blob)) if (!KNOWN_TOP_KEYS.has(key)) extra[key] = value;
  if (Object.keys(extra).length) settings.push({ key: "legacyExtra", value: extra });
  if (isObject(blob.v2)) {
    for (const [key, value] of Object.entries(blob.v2)) if (!CORE_SETTINGS.has(key)) settings.push({ key, value });
  }
  const collections = splitCollections(blob.v2);
  if (Object.keys(collections.extra).length) settings.push({ key: "collectionsExtra", value: collections.extra });

  const activeSession = isObject(blob.active)
    ? [{ key: "current", ...blob.active, profileId: blob.active.profileId || activeProfileId, legacyHadProfile: Object.hasOwn(blob.active, "profileId") }]
    : [];

  return { profiles, plans, programs, sessions, activeSession, measurements, wellness, activities, customExercises, settings, ...collections.stores };
}

const byOrder = (a, b) => (a.order ?? 0) - (b.order ?? 0);
const strip = (record, keys) => {
  const out = { ...record };
  for (const key of keys) delete out[key];
  return out;
};

// Reconstrói o blob v1 a partir das stores. Usado pelos testes (ida e volta sem perda) e pela ponte
// com o app legado enquanto ele ainda lê o formato antigo. Cópias de ficha criadas pela migração voltam
// como fichas normais com profileId.
//
// `mirror: true` é o espelho que a interface nova grava no localStorage depois de cada mudança: mantém
// os ids das sessões e o dono de cada ficha, para que ler o espelho de volta dê exatamente as mesmas stores.
export function toLegacyV1(stores, { mirror = false } = {}) {
  const settings = Object.fromEntries((stores.settings || []).map((item) => [item.key, item.value]));
  const blob = {};
  blob.plans = [...(stores.plans || [])].sort(byOrder).map((plan) => {
    const out = strip(plan, ["order", "legacyHadProfile", "generatedCopy"]);
    if (plan.legacyHadProfile === false && !mirror) delete out.profileId;
    return out;
  });
  blob.history = [...(stores.sessions || [])].sort(byOrder).map((entry) => {
    const out = strip(entry, ["order", "legacyHadId", "legacyHadProfile"]);
    if (entry.legacyHadId === false && !mirror) delete out.id;
    if (entry.legacyHadProfile === false && !mirror) delete out.profileId;
    return out;
  });
  const current = (stores.activeSession || []).find((item) => item.key === "current");
  if (current) {
    blob.active = strip(current, ["key", "legacyHadProfile"]);
    if (current.legacyHadProfile === false) delete blob.active.profileId;
  } else blob.active = null;
  if (Object.hasOwn(settings, "rest")) blob.rest = settings.rest;
  blob.programs = [...(stores.programs || [])].sort(byOrder).map((program) => {
    const out = strip(program, ["order", "legacyHadProfile"]);
    if (program.legacyHadProfile === false && !mirror) delete out.profileId;
    return out;
  });
  blob.custom = [...(stores.customExercises || [])].sort(byOrder).map((item) => strip(item, ["order"]));

  blob.scaleProfiles = {};
  for (const profile of [...(stores.profiles || [])].sort(byOrder)) {
    const person = strip(profile, ["id", "order", "legacyImpedance", "legacyWeights", "legacyOutdoorActivities", "legacyCircumferences"]);
    const own = (stores.measurements || []).filter((m) => m.profileId === profile.id).sort((a, b) => a.date.localeCompare(b.date));
    const weights = {};
    const impedance = {};
    const circumferences = {};
    let hasImpedance = false;
    let hasCircumferences = false;
    for (const m of own) {
      if (Object.hasOwn(m, "weight")) weights[m.date] = m.weight;
      if (Object.hasOwn(m, "impedance")) { impedance[m.date] = m.impedance; hasImpedance = true; }
      if (Object.hasOwn(m, "circumferences")) { circumferences[m.date] = m.circumferences; hasCircumferences = true; }
    }
    person.weights = profile.legacyWeights ?? weights;
    if (profile.legacyImpedance !== undefined) person.impedance = profile.legacyImpedance;
    else if (hasImpedance) person.impedance = impedance;
    if (profile.legacyCircumferences !== undefined) person.circumferences = profile.legacyCircumferences;
    else if (hasCircumferences) person.circumferences = circumferences;
    const day = (stores.wellness || []).find((w) => w.profileId === profile.id);
    if (day) person.wellness = day.data;
    const outdoor = (stores.activities || []).filter((a) => a.profileId === profile.id).sort(byOrder);
    if (profile.legacyOutdoorActivities !== undefined) person.outdoorActivities = profile.legacyOutdoorActivities;
    else if (outdoor.length) {
      person.outdoorActivities = outdoor.map((a) => {
        const out = strip(a, ["profileId", "order", "legacyId"]);
        if (a.legacyId === undefined) delete out.id; else out.id = a.legacyId;
        return out;
      });
    }
    blob.scaleProfiles[profile.id] = person;
  }
  blob.scaleProfileId = settings.activeProfileId;
  Object.assign(blob, settings.legacyExtra || {});
  const v2 = {};
  for (const [key, value] of Object.entries(settings)) if (!CORE_SETTINGS.has(key)) v2[key] = value;
  const collections = { ...(isObject(settings.collectionsExtra) ? settings.collectionsExtra : {}) };
  // O histórico de doses vai inteiro para o espelho: é a única cópia que o backup automático do Android leva
  // (cerca de 110 KB por ano). Cortar aqui apagaria doses antigas ao restaurar num aparelho novo.
  for (const name of MIRRORED_STORES) if ((stores[name] || []).length) collections[name] = stores[name];
  if (Object.keys(collections).length) v2[COLLECTIONS_KEY] = collections;
  if (Object.keys(v2).length) blob.v2 = v2;
  return blob;
}
