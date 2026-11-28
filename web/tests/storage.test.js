import "fake-indexeddb/auto";
import { beforeEach, describe, expect, it } from "vitest";
import fixture from "./fixtures/legacy-v1.json";
import { openDatabase } from "../src/data/db.js";
import { LEGACY_ACTIVE_KEY, LEGACY_KEY, migrateLegacyStorage } from "../src/data/legacy.js";
import { createRepos, measurementsFor } from "../src/data/repos/index.js";
import { toLegacyV1 } from "../src/data/migrations/v1-to-v2.js";
import { DATA_STORES } from "../src/data/schema.js";

function memoryStorage(entries = {}) {
  const map = new Map(Object.entries(entries));
  return { getItem: (k) => (map.has(k) ? map.get(k) : null), setItem: (k, v) => map.set(k, String(v)), removeItem: (k) => map.delete(k), dump: () => Object.fromEntries(map) };
}

let n = 0;
const freshDb = () => openDatabase(`teste-${++n}`);

// O app legado guarda o treino ativo numa chave separada.
function legacyStorage() {
  const { active, ...rest } = fixture;
  return memoryStorage({ [LEGACY_KEY]: JSON.stringify({ ...rest, active: null }), [LEGACY_ACTIVE_KEY]: JSON.stringify(active) });
}

async function readAll(db) {
  const out = {};
  for (const name of DATA_STORES) out[name] = await db.getAll(name);
  return out;
}

describe("migração do localStorage para o IndexedDB", () => {
  let db;
  beforeEach(async () => { db = await freshDb(); });

  it("migra tudo, guarda uma cópia bruta e não toca no localStorage", async () => {
    const storage = legacyStorage();
    const before = storage.dump();
    const result = await migrateLegacyStorage(db, storage, { now: 1764320000000 });
    expect(result.status).toBe("migrated");
    expect(result.migration.counts).toMatchObject({ profiles: 2, plans: 3, sessions: 3, measurements: 3 });
    expect(storage.dump()).toEqual(before);

    const snapshots = await db.getAll("snapshots");
    expect(snapshots).toHaveLength(1);
    expect(snapshots[0].raw).toBe(before[LEGACY_KEY]);
    expect(snapshots[0].rawActive).toBe(before[LEGACY_ACTIVE_KEY]);

    const stored = await readAll(db);
    const rebuilt = toLegacyV1({ ...stored, plans: stored.plans.filter((p) => !p.copiedFrom) });
    expect(rebuilt.active).toEqual(fixture.active);
    expect(rebuilt.history).toEqual(fixture.history);
    expect(rebuilt.scaleProfiles).toEqual(fixture.scaleProfiles);
  });

  it("roda uma vez só", async () => {
    const storage = legacyStorage();
    await migrateLegacyStorage(db, storage);
    storage.setItem(LEGACY_KEY, JSON.stringify({ plans: [], history: [] }));
    const again = await migrateLegacyStorage(db, storage);
    expect(again.status).toBe("already");
    expect(await db.count("sessions")).toBe(3);
  });

  it("não grava nada se o JSON estiver corrompido, mas guarda o texto bruto", async () => {
    const storage = memoryStorage({ [LEGACY_KEY]: "{ quebrado" });
    const result = await migrateLegacyStorage(db, storage);
    expect(result.status).toBe("error");
    expect(await db.count("profiles")).toBe(0);
    expect(await db.get("settings", "migration")).toBeUndefined();
    expect((await db.getAll("snapshots"))[0].raw).toBe("{ quebrado");
  });

  it("sem dados legados, não marca a migração como feita", async () => {
    const result = await migrateLegacyStorage(db, memoryStorage());
    expect(result.status).toBe("empty");
    expect(await db.get("settings", "migration")).toBeUndefined();
  });

  it("repositórios listam fichas e sessões por perfil", async () => {
    await migrateLegacyStorage(db, legacyStorage());
    const repos = createRepos(db);
    expect((await repos.plans.listByProfile("personal")).map((p) => p.name).sort()).toEqual(["Treino A", "Treino B"]);
    expect((await repos.plans.listByProfile("scale-1700000200000-x9y8z7")).map((p) => p.name)).toEqual(["Treino B"]);
    expect(await repos.sessions.listByProfile("personal")).toHaveLength(2);
    expect((await measurementsFor(db, "personal")).map((m) => m.date)).toEqual(["2026-11-20", "2026-11-27"]);
  });

  it("repositório avisa mudanças", async () => {
    const repos = createRepos(db);
    const seen = [];
    repos.plans.subscribe((change) => seen.push(change.type));
    await repos.plans.put({ id: "x", name: "Nova", exercises: [], profileId: "personal" });
    await repos.plans.delete("x");
    expect(seen).toEqual(["put", "delete"]);
  });
});
