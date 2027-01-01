import { DATA_STORES } from "./schema.js";
import { migrateV1toV2, normalizeV1, toLegacyV1 } from "./migrations/v1-to-v2.js";
import { deepEqual } from "../core/equal.js";

export const LEGACY_KEY = "gym-organizer-v1";
export const LEGACY_ACTIVE_KEY = LEGACY_KEY + "-active-session";

// Lê o estado do app legado como o readState() de app.js faz. Não altera o localStorage.
export function readLegacyState(storage) {
  const raw = storage.getItem(LEGACY_KEY);
  const rawActive = storage.getItem(LEGACY_ACTIVE_KEY);
  if (raw === null) return { status: "empty" };
  let saved;
  let active = null;
  try {
    saved = JSON.parse(raw);
    if (rawActive !== null) active = JSON.parse(rawActive);
  } catch (error) {
    return { status: "error", error: "Os dados locais não são um JSON válido.", raw, rawActive };
  }
  if (!saved || !Array.isArray(saved.plans) || !Array.isArray(saved.history)) {
    return { status: "error", error: "Os dados locais estão em um formato desconhecido.", raw, rawActive };
  }
  return { status: "ok", blob: { ...saved, active: active || saved.active || null }, raw, rawActive };
}

// Confere, antes de gravar, que a migração é reversível: as stores reconstroem o blob original.
// Fichas copiadas agora para outros perfis (generatedCopy) são a única diferença esperada.
export function verifyMigration(blob, stores) {
  const expected = normalizeV1(blob);
  const rebuilt = toLegacyV1({ ...stores, plans: stores.plans.filter((plan) => !plan.generatedCopy) });
  const problems = [];
  for (const key of new Set([...Object.keys(expected), ...Object.keys(rebuilt)])) {
    if (!deepEqual(expected[key] ?? null, rebuilt[key] ?? null)) problems.push(key);
  }
  return problems;
}

export const countStores = (stores) => Object.fromEntries(DATA_STORES.map((name) => [name, (stores[name] || []).length]));

// Grava várias stores numa única transação: ou tudo entra, ou nada muda.
export async function writeStores(db, stores, { replace = false, extraSettings = [] } = {}) {
  const tx = db.transaction(DATA_STORES, "readwrite");
  const work = [];
  for (const name of DATA_STORES) {
    const store = tx.objectStore(name);
    if (replace) work.push(store.clear());
    for (const record of stores[name] || []) work.push(store.put(record));
  }
  for (const record of extraSettings) work.push(tx.objectStore("settings").put(record));
  await Promise.all([...work, tx.done]);
}

// Migra o localStorage legado para o IndexedDB uma única vez.
// - Guarda o texto bruto em `snapshots` antes de tudo.
// - Verifica a ida e volta em memória e só grava se não houver diferença.
// - Nunca apaga nem altera o localStorage: o app legado continua funcionando e o dado antigo fica como reserva.
export async function migrateLegacyStorage(db, storage, { now = Date.now() } = {}) {
  const done = await db.get("settings", "migration");
  if (done) return { status: "already", migration: done.value };

  const legacy = readLegacyState(storage);
  if (legacy.status === "empty") return { status: "empty" };

  await db.add("snapshots", { reason: "antes da migração v1 para v2", at: now, raw: legacy.raw ?? null, rawActive: legacy.rawActive ?? null });
  if (legacy.status === "error") return { status: "error", error: legacy.error };

  const stores = migrateV1toV2(legacy.blob);
  const problems = verifyMigration(legacy.blob, stores);
  if (problems.length) {
    return { status: "error", error: `A migração não preservou: ${problems.join(", ")}. Nada foi gravado.`, problems };
  }
  const migration = { from: 1, to: 2, at: now, counts: countStores(stores), copiedPlans: stores.plans.filter((p) => p.copiedFrom).length };
  await writeStores(db, stores, { extraSettings: [{ key: "migration", value: migration }] });
  return { status: "migrated", migration };
}
