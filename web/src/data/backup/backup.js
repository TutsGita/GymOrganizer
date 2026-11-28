import { DATA_STORES, SCHEMA_VERSION } from "../schema.js";
import { migrateV1toV2 } from "../migrations/v1-to-v2.js";
import { countStores, verifyMigration, writeStores } from "../legacy.js";

export const BACKUP_TYPE = "gym-organizer-backup";
export const BACKUP_FORMAT = 2;

const isObject = (value) => value !== null && typeof value === "object" && !Array.isArray(value);

export async function exportBackup(db, { appVersion = "0.5.0-dev", now = Date.now() } = {}) {
  const data = {};
  for (const name of DATA_STORES) data[name] = await db.getAll(name);
  return { type: BACKUP_TYPE, format: BACKUP_FORMAT, schemaVersion: SCHEMA_VERSION, appVersion, exportedAt: new Date(now).toISOString(), data };
}

function validateV1Blob(data) {
  if (!isObject(data)) return "O backup não contém dados.";
  if (!Array.isArray(data.plans) || !Array.isArray(data.history)) return "O backup está incompleto: faltam fichas ou histórico.";
  if (data.scaleProfiles !== undefined && !isObject(data.scaleProfiles)) return "O backup está corrompido: perfis inválidos.";
  for (const [id, person] of Object.entries(data.scaleProfiles || {})) {
    if (!isObject(person) || typeof person.name !== "string") return `O backup está corrompido: perfil "${id}" inválido.`;
  }
  return null;
}

// Aceita os três formatos que existem hoje:
// 1. backup v2 deste app ({ type, format: 2, data: { <store>: [...] } });
// 2. backup v1 do app 0.4.2 ({ type, format: 1, data: <blob> }, PR #1);
// 3. o blob v1 cru (conteúdo do localStorage).
// Devolve { stores, source } ou { error } em português.
export function parseBackup(text) {
  let parsed;
  try { parsed = typeof text === "string" ? JSON.parse(text) : text; } catch { return { error: "O arquivo não é um JSON válido." }; }
  if (!isObject(parsed)) return { error: "O arquivo não é um backup do Gym Organizer." };

  let blob = null;
  if (parsed.type === BACKUP_TYPE) {
    if (!Number.isInteger(parsed.format) || parsed.format < 1) return { error: "Formato de backup desconhecido." };
    if (parsed.format > BACKUP_FORMAT) return { error: "O backup foi criado por uma versão mais nova do app. Atualize o Gym Organizer." };
    if (parsed.format === 1) blob = parsed.data;
    else {
      if (!isObject(parsed.data)) return { error: "O backup não contém dados." };
      for (const name of Object.keys(parsed.data)) {
        if (!DATA_STORES.includes(name)) return { error: `O backup tem uma coleção desconhecida: "${name}".` };
        if (!Array.isArray(parsed.data[name])) return { error: `O backup está corrompido: "${name}" inválido.` };
      }
      if (!(parsed.data.profiles || []).length) return { error: "O backup não tem nenhum perfil." };
      return { stores: parsed.data, source: "v2" };
    }
  } else if (Array.isArray(parsed.plans) && Array.isArray(parsed.history)) {
    blob = parsed;
  } else {
    return { error: "O arquivo não é um backup do Gym Organizer." };
  }

  const problem = validateV1Blob(blob);
  if (problem) return { error: problem };
  const stores = migrateV1toV2(blob);
  const lost = verifyMigration(blob, stores);
  if (lost.length) return { error: `Não foi possível converter o backup sem perda (${lost.join(", ")}).` };
  return { stores, source: parsed.type === BACKUP_TYPE ? "v1" : "v1-raw" };
}

export const backupCounts = countStores;

// Substitui os dados atuais pelo backup. Antes, guarda um backup completo do estado atual em `snapshots`.
export async function importBackup(db, stores, { now = Date.now() } = {}) {
  const before = await exportBackup(db, { now });
  await db.add("snapshots", { reason: "antes de importar backup", at: now, backup: before });
  const migration = (await db.get("settings", "migration")) || { key: "migration", value: { from: 1, to: 2, at: now, viaImport: true } };
  const settings = (stores.settings || []).filter((item) => item.key !== "migration");
  await writeStores(db, { ...stores, settings }, { replace: true, extraSettings: [migration] });
}
