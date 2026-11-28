// Ponte entre o IndexedDB (fonte da interface nova) e o localStorage do app legado.
//
// - Depois de cada mudança, a interface nova grava um espelho completo no formato v1 em
//   localStorage["gym-organizer-v1"]. Assim as telas antigas (balança, nutrição, conquistas…), o backup
//   automático do Android (que só copia o Local Storage) e o backup v1 continuam vendo tudo.
// - O espelho guarda uma marca (hash) do texto gravado. Se ao abrir o texto não bate com a marca, foi o
//   app legado que mudou os dados: a interface nova relê o localStorage, guardando antes uma cópia do
//   estado atual em `snapshots`.
// - Uma cópia do localStorage original, de antes da primeira gravação do espelho, fica em
//   "gym-organizer-v1-before-v2" e em `snapshots`.
import { hashText } from "../core/hash.js";
import { LEGACY_ACTIVE_KEY, LEGACY_KEY, countStores, readLegacyState, verifyMigration, writeStores } from "./legacy.js";
import { migrateV1toV2, toLegacyV1 } from "./migrations/v1-to-v2.js";
import { exportBackup } from "./backup/backup.js";
import { DATA_STORES } from "./schema.js";

export const MIRROR_KEY = "gym-organizer-v2-mirror";
export const ORIGINAL_KEY = "gym-organizer-v1-before-v2";

export const legacySignature = (raw, rawActive) => hashText(`${raw ?? ""}\u0000${rawActive ?? ""}`);

function readMark(storage) {
  try { return JSON.parse(storage.getItem(MIRROR_KEY))?.h || null; } catch { return null; }
}

export function markLegacy(storage) {
  const raw = storage.getItem(LEGACY_KEY);
  if (raw === null) return;
  storage.setItem(MIRROR_KEY, JSON.stringify({ h: legacySignature(raw, storage.getItem(LEGACY_ACTIVE_KEY)), at: Date.now() }));
}

// Decide, ao abrir, se o localStorage mudou desde o último espelho.
export function legacyChanged(storage) {
  const raw = storage.getItem(LEGACY_KEY);
  if (raw === null) return false;
  const mark = readMark(storage);
  return mark !== legacySignature(raw, storage.getItem(LEGACY_ACTIVE_KEY));
}

// Relê o localStorage legado e substitui as stores. Nada muda se a conversão não for sem perda.
export async function resyncFromLegacy(db, storage, { now = Date.now() } = {}) {
  const legacy = readLegacyState(storage);
  if (legacy.status !== "ok") return { status: "skipped", reason: legacy.error || legacy.status };
  const stores = migrateV1toV2(legacy.blob);
  const problems = verifyMigration(legacy.blob, stores);
  if (problems.length) return { status: "error", error: `Os dados da versão anterior não puderam ser lidos sem perda (${problems.join(", ")}).` };
  const before = await exportBackup(db, { now });
  await db.add("snapshots", { reason: "antes de reler os dados da interface anterior", at: now, backup: before });
  const migration = (await db.get("settings", "migration")) || { key: "migration", value: { from: 1, to: 2, at: now } };
  await writeStores(db, stores, { replace: true, extraSettings: [{ key: "migration", value: { ...migration.value, resyncedAt: now } }] });
  markLegacy(storage);
  return { status: "resynced", counts: countStores(stores) };
}

export async function loadStores(db) {
  const stores = {};
  for (const name of DATA_STORES) stores[name] = await db.getAll(name);
  return stores;
}

// Grava o espelho v1. Devolve false se o localStorage estiver cheio ou indisponível.
export function writeMirror(storage, stores) {
  try {
    const original = storage.getItem(LEGACY_KEY);
    if (original !== null && storage.getItem(ORIGINAL_KEY) === null) {
      try { storage.setItem(ORIGINAL_KEY, original); } catch { /* sem espaço para a cópia extra; segue */ }
    }
    const blob = toLegacyV1(stores, { mirror: true });
    const active = blob.active ? JSON.stringify(blob.active) : null;
    const raw = JSON.stringify(blob);
    storage.setItem(LEGACY_KEY, raw);
    if (active) storage.setItem(LEGACY_ACTIVE_KEY, active); else storage.removeItem(LEGACY_ACTIVE_KEY);
    storage.setItem(MIRROR_KEY, JSON.stringify({ h: legacySignature(raw, active), at: Date.now() }));
    return true;
  } catch (error) {
    console.error("Falha ao gravar o espelho", error);
    return false;
  }
}
