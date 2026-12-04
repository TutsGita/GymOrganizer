import "fake-indexeddb/auto";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import vm from "node:vm";
import { openDB } from "idb";
import { describe, expect, it } from "vitest";
import fixture from "./fixtures/legacy-v1.json";
import { openDatabase } from "../src/data/db.js";
import { DATA_STORES, MIRRORED_STORES, SCHEMA_VERSION, STORES, STORES_BY_VERSION } from "../src/data/schema.js";
import { LEGACY_ACTIVE_KEY, LEGACY_KEY, migrateLegacyStorage, verifyMigration } from "../src/data/legacy.js";
import { exportBackup, importBackup, parseBackup } from "../src/data/backup/backup.js";
import { legacyChanged, loadStores, markLegacy, resyncFromLegacy, writeMirror } from "../src/data/sync.js";
import { migrateV1toV2, normalizeV1, toLegacyV1 } from "../src/data/migrations/v1-to-v2.js";
import { createRepos, deleteReminder, mesocyclesFor, reminderLogFor, remindersFor, sleepFor } from "../src/data/repos/index.js";

let n = 0;
const uniqueName = (prefix) => `${prefix}-${++n}`;
const clone = (v) => JSON.parse(JSON.stringify(v));

function memoryStorage(entries = {}) {
  const map = new Map(Object.entries(entries));
  return { getItem: (k) => (map.has(k) ? map.get(k) : null), setItem: (k, v) => map.set(k, String(v)), removeItem: (k) => map.delete(k) };
}

// Registros de exemplo das stores novas (datas fixas).
const V3_RECORDS = {
  reminders: [
    { id: "lembrete-creatina", profileId: "personal", kind: "supplement", name: "Creatina", dose: "1 colher", schedule: { type: "daily", times: ["08:00"], startDate: "2026-11-01" }, active: true, createdAt: 1761955200000 },
    { id: "lembrete-vitd", profileId: "personal", kind: "medicine", name: "Vitamina D", schedule: { type: "monthly", times: ["09:00"], dayOfMonth: 31, startDate: "2026-01-01", endDate: "2026-12-31" }, active: false, createdAt: 1761955200001 }
  ],
  reminderLog: [
    { id: "lembrete-creatina:2026-11-30:08:00", reminderId: "lembrete-creatina", profileId: "personal", date: "2026-11-30", time: "08:00", status: "taken", at: 1764500000000 },
    { id: "lembrete-creatina:2026-12-01:08:00", reminderId: "lembrete-creatina", profileId: "personal", date: "2026-12-01", time: "08:00", status: "skipped", at: 1764590000000 },
    { id: "lembrete-vitd:2026-10-31:09:00", reminderId: "lembrete-vitd", profileId: "personal", date: "2026-10-31", time: "09:00", status: "taken", at: 1761912000000 }
  ],
  sleep: [{ id: "sono-1", profileId: "personal", date: "2026-12-01", bedtime: "23:30", wake: "07:00", quality: 4, awakenings: 1 }],
  mesocycles: [{ id: "meso-1", profileId: "personal", planId: "ficha-1700000000000-a1b2c3", model: "linear", weeks: 5, currentWeek: 2, startDate: "2026-11-23", createdAt: 1763856000000 }],
  // Stores do esquema v4.
  goals: [{ id: "meta-1", profileId: "personal", kind: "weight", target: 78, deadline: "2027-03-01", createdAt: 1763856000002 }],
  photos: [{ id: "foto-1", profileId: "personal", date: "2026-12-01", createdAt: 1764590000001 }]
};

const withV3 = (stores) => ({ ...stores, ...clone(V3_RECORDS) });

// Cria um banco exatamente como a versão 0.5 deixava (esquema v2).
async function createV2Database(name) {
  const v2Stores = [...STORES_BY_VERSION[2], "derived", "snapshots"];
  const db = await openDB(name, 2, {
    upgrade(database) {
      for (const store of v2Stores) {
        const spec = STORES[store];
        const created = database.createObjectStore(store, { keyPath: spec.keyPath, autoIncrement: Boolean(spec.autoIncrement) });
        for (const [index, keyPath] of Object.entries(spec.indexes || {})) created.createIndex(index, keyPath);
      }
    }
  });
  const stores = migrateV1toV2(fixture);
  const tx = db.transaction(STORES_BY_VERSION[2], "readwrite");
  for (const store of STORES_BY_VERSION[2]) for (const record of stores[store]) tx.objectStore(store).put(record);
  tx.objectStore("settings").put({ key: "migration", value: { from: 1, to: 2, at: 1 } });
  await tx.done;
  await db.add("snapshots", { reason: "antes da migração v1 para v2", at: 1, raw: "{}" });
  db.close();
  return stores;
}

describe("esquema v3", () => {
  it("banco novo nasce com as stores e índices do v3", async () => {
    const db = await openDatabase(uniqueName("v3-novo"));
    expect(db.version).toBe(SCHEMA_VERSION);
    expect(SCHEMA_VERSION).toBe(4);
    for (const store of Object.keys(STORES)) expect(db.objectStoreNames.contains(store)).toBe(true);
    const tx = db.transaction(["reminderLog", "reminders", "sleep", "mesocycles"]);
    expect([...tx.objectStore("reminderLog").indexNames].sort()).toEqual(["profileId", "reminderId"]);
    expect([...tx.objectStore("reminders").indexNames]).toEqual(["profileId"]);
    expect([...tx.objectStore("sleep").indexNames]).toEqual(["profileId"]);
    expect([...tx.objectStore("mesocycles").indexNames]).toEqual(["profileId"]);
    // Banco novo não tem o que copiar: nenhum snapshot.
    expect(await db.getAll("snapshots")).toEqual([]);
    db.close();
  });

  it("upgrade v2 -> v3 preserva tudo, cria as stores novas e guarda uma cópia antes", async () => {
    const name = uniqueName("v2-para-v3");
    const before = await createV2Database(name);
    const db = await openDatabase(name, { now: 1764633600000 });
    expect(db.version).toBe(SCHEMA_VERSION);
    for (const store of STORES_BY_VERSION[2]) {
      const expected = clone(before[store]);
      if (store === "settings") expected.push({ key: "migration", value: { from: 1, to: 2, at: 1 } });
      const key = STORES[store].keyPath;
      const sort = (list) => [...list].sort((a, b) => String(a[key]).localeCompare(String(b[key])));
      expect(sort(await db.getAll(store))).toEqual(sort(expected));
    }
    for (const store of MIRRORED_STORES) expect(await db.getAll(store)).toEqual([]);

    const snapshots = await db.getAll("snapshots");
    expect(snapshots).toHaveLength(2);
    const upgrade = snapshots.at(-1);
    expect(upgrade).toMatchObject({ from: 2, to: SCHEMA_VERSION, at: 1764633600000 });
    expect(upgrade.reason).toMatch(/versão 2 para a 4/);
    expect(upgrade.backup.data.sessions).toHaveLength(before.sessions.length);
    expect(Object.keys(upgrade.backup.data).sort()).toEqual([...STORES_BY_VERSION[2]].sort());
    // A cópia é um backup v2 válido, restaurável pelo fluxo normal de importação.
    expect(parseBackup(JSON.stringify(upgrade.backup)).source).toBe("v2");
    db.close();

    // Abrir de novo não repete o upgrade nem a cópia.
    const again = await openDatabase(name);
    expect(await again.getAll("snapshots")).toHaveLength(2);
    again.close();
  });

  it("repositórios das stores novas", async () => {
    const db = await openDatabase(uniqueName("v3-repos"));
    const repos = createRepos(db);
    for (const store of MIRRORED_STORES) for (const record of V3_RECORDS[store]) await repos[store].put(record);
    expect((await remindersFor(db, "personal")).map((r) => r.id)).toEqual(["lembrete-creatina", "lembrete-vitd"]);
    expect((await reminderLogFor(db, "lembrete-creatina")).map((l) => l.date)).toEqual(["2026-11-30", "2026-12-01"]);
    expect(await repos.reminderLog.listBy("profileId", "personal")).toHaveLength(3);
    expect(() => repos.reminderLog.listBy("date", "x")).toThrow(/não tem o índice/);
    expect(await sleepFor(db, "personal")).toHaveLength(1);
    expect((await mesocyclesFor(db, "personal"))[0].id).toBe("meso-1");
    expect(await deleteReminder(db, "lembrete-creatina")).toBe(2);
    expect(await db.getAll("reminderLog")).toHaveLength(1);
    expect(await db.get("reminders", "lembrete-creatina")).toBeUndefined();
    db.close();
  });
});

describe("backup v3", () => {
  async function populated() {
    const db = await openDatabase(uniqueName("backup-v3"));
    await migrateLegacyStorage(db, { getItem: (k) => (k === LEGACY_KEY ? JSON.stringify(fixture) : null) });
    const tx = db.transaction(MIRRORED_STORES, "readwrite");
    for (const store of MIRRORED_STORES) for (const record of V3_RECORDS[store]) tx.objectStore(store).put(record);
    await tx.done;
    return db;
  }

  it("ida e volta inclui lembretes, doses, sono e mesociclos", async () => {
    const source = await populated();
    const backup = await exportBackup(source, { now: 0 });
    expect(backup).toMatchObject({ type: "gym-organizer-backup", format: 4, schemaVersion: 4 });
    expect(Object.keys(backup.data).sort()).toEqual([...DATA_STORES].sort());
    expect(backup.data.reminderLog).toHaveLength(3);

    const parsed = parseBackup(JSON.stringify(backup));
    expect(parsed.source).toBe("v4");
    const target = await openDatabase(uniqueName("backup-v3-destino"));
    await importBackup(target, parsed.stores);
    const again = await exportBackup(target, { now: 0 });
    const withoutMigration = (b) => ({ ...b.data, settings: b.data.settings.filter((s) => s.key !== "migration") });
    expect(withoutMigration(again)).toEqual(withoutMigration(backup));
  });

  it("backup v2 (app 0.5) continua importando; as stores novas ficam vazias", async () => {
    const source = await populated();
    const v3 = await exportBackup(source, { now: 0 });
    const data = Object.fromEntries(Object.entries(v3.data).filter(([name]) => !MIRRORED_STORES.includes(name)));
    const v2 = { type: "gym-organizer-backup", format: 2, schemaVersion: 2, appVersion: "0.5.0", exportedAt: "2026-11-28T12:00:00.000Z", data };
    const parsed = parseBackup(JSON.stringify(v2));
    expect(parsed.source).toBe("v2");
    const target = await populated();
    await importBackup(target, parsed.stores, { now: 5 });
    expect(await target.getAll("sessions")).toHaveLength(3);
    for (const store of MIRRORED_STORES) expect(await target.getAll(store)).toEqual([]);
    // O que havia antes (com lembretes) ficou guardado.
    const last = (await target.getAll("snapshots")).at(-1);
    expect(last.backup.data.reminders).toHaveLength(2);
  });

  it("recusa backup de esquema mais novo e registros sem chave", () => {
    const base = { type: "gym-organizer-backup", format: 3, data: { profiles: [{ id: "p" }] } };
    expect(parseBackup(JSON.stringify({ ...base, schemaVersion: 5 })).error).toMatch(/versão mais nova/);
    expect(parseBackup(JSON.stringify({ ...base, schemaVersion: 3 })).source).toBe("v3");
    expect(parseBackup(JSON.stringify({ ...base, data: { ...base.data, reminders: [{ name: "sem id" }] } })).error).toMatch(/sem "id"/);
    expect(parseBackup(JSON.stringify({ ...base, data: { ...base.data, sleep: [null] } })).error).toMatch(/registro inválido/);
    // Campos mínimos das stores novas (as telas ordenam por eles).
    expect(parseBackup(JSON.stringify({ ...base, data: { ...base.data, sleep: [{ id: "s", profileId: "p" }] } })).error).toMatch(/"sleep" tem um registro sem "date"/);
    expect(parseBackup(JSON.stringify({ ...base, data: { ...base.data, reminders: [{ id: "r", profileId: "p", name: "X" }] } })).error).toMatch(/sem "schedule"/);
    expect(parseBackup(JSON.stringify({ ...base, data: { ...base.data, reminderLog: [{ id: "l", profileId: "p", reminderId: "r", date: "2026-12-01" }] } })).error).toMatch(/sem "time"/);
  });

  it("as versões anteriores recusam o backup novo com a mensagem de versão mais nova", async () => {
    const backup = await exportBackup(await populated(), { now: 0 });
    // App 0.5: aceitava format até 2 (mesma checagem da 0.5 em data/backup/backup.js).
    expect(backup.format).toBeGreaterThan(2);
    // App 0.4.x: roda o validateBackup real de app/src/main/assets/backup.js.
    const legacyPath = fileURLToPath(new URL("../../app/src/main/assets/backup.js", import.meta.url));
    const context = vm.createContext({ window: {} });
    vm.runInContext(readFileSync(legacyPath, "utf8"), context);
    expect(context.validateBackup(JSON.stringify(backup)).error).toBe("O backup foi criado por uma versão mais nova do app. Atualize o Gym Organizer.");
  });
});

describe("espelho do localStorage com as stores novas", () => {
  it("toLegacyV1 grava as stores novas em v2.collections e migrateV1toV2 as lê de volta", () => {
    const stores = withV3(migrateV1toV2(fixture));
    stores.settings.push({ key: "theme", value: "dark" });
    const mirror = toLegacyV1(stores, { mirror: true });
    expect(mirror.v2.theme).toBe("dark");
    expect(Object.keys(mirror.v2.collections).sort()).toEqual([...MIRRORED_STORES].sort());
    const back = migrateV1toV2(clone(mirror));
    for (const store of MIRRORED_STORES) expect(back[store]).toEqual(V3_RECORDS[store]);
    expect(back.settings.some((s) => s.key === "collections")).toBe(false);
    expect(verifyMigration(mirror, back)).toEqual([]);
  });

  it("sem dados novos, o espelho não ganha v2.collections (blob v1 igual ao de antes)", () => {
    const stores = migrateV1toV2(fixture);
    for (const store of MIRRORED_STORES) expect(stores[store]).toEqual([]);
    const mirror = toLegacyV1(stores, { mirror: true });
    expect(mirror.v2).toBeUndefined();
    expect(normalizeV1({ ...clone(fixture), v2: { collections: { reminders: [] } } }).v2).toBeUndefined();
  });

  it("guarda intacta uma coleção desconhecida (de uma versão mais nova)", () => {
    const blob = { ...clone(fixture), v2: { collections: { reminders: clone(V3_RECORDS.reminders), futuro: [{ id: "x" }] } } };
    const stores = migrateV1toV2(blob);
    expect(stores.reminders).toHaveLength(2);
    expect(stores.settings.find((s) => s.key === "collectionsExtra").value).toEqual({ futuro: [{ id: "x" }] });
    expect(verifyMigration(blob, stores)).toEqual([]);
    expect(toLegacyV1(stores, { mirror: true }).v2.collections.futuro).toEqual([{ id: "x" }]);
  });

  it("espelho -> interface anterior salva -> releitura: lembretes, doses, sono e mesociclos intactos", async () => {
    const { active, ...rest } = fixture;
    const storage = memoryStorage({ [LEGACY_KEY]: JSON.stringify({ ...rest, active: null }), [LEGACY_ACTIVE_KEY]: JSON.stringify(active) });
    const db = await openDatabase(uniqueName("espelho-v3"));
    await migrateLegacyStorage(db, storage, { now: 1 });
    markLegacy(storage);
    const tx = db.transaction(MIRRORED_STORES, "readwrite");
    for (const store of MIRRORED_STORES) for (const record of V3_RECORDS[store]) tx.objectStore(store).put(record);
    await tx.done;
    const stores = await loadStores(db);
    expect(writeMirror(storage, stores)).toBe(true);
    expect(JSON.parse(storage.getItem(LEGACY_KEY)).v2.collections.reminderLog).toHaveLength(3);

    // A interface anterior (app.js) abre e salva como sempre fez: readState() espalha o objeto salvo e
    // save() grava JSON.stringify(state). Ela registra um treino novo no caminho.
    const saved = JSON.parse(storage.getItem(LEGACY_KEY));
    const state = { ...saved, active: JSON.parse(storage.getItem(LEGACY_ACTIVE_KEY)) || saved.active || null };
    state.programs ??= [];
    state.custom ??= [];
    state.history.unshift({ name: "Treino A", profileId: "personal", started: 1764600000000, ended: 1764603000000, seconds: 3000, records: [] });
    storage.setItem(LEGACY_KEY, JSON.stringify(state));
    expect(legacyChanged(storage)).toBe(true);

    const result = await resyncFromLegacy(db, storage, { now: 2 });
    expect(result.status).toBe("resynced");
    const after = await loadStores(db);
    expect(after.sessions).toHaveLength(stores.sessions.length + 1);
    const byId = (list) => [...list].sort((a, b) => a.id.localeCompare(b.id));
    for (const store of MIRRORED_STORES) expect(byId(after[store])).toEqual(byId(V3_RECORDS[store]));
    expect(after.settings.some((s) => s.key === "collections")).toBe(false);
  });
});
