import "fake-indexeddb/auto";
import { describe, expect, it } from "vitest";
import fixture from "./fixtures/legacy-v1.json";
import { openDatabase } from "../src/data/db.js";
import { LEGACY_ACTIVE_KEY, LEGACY_KEY, migrateLegacyStorage } from "../src/data/legacy.js";
import { legacyChanged, loadStores, markLegacy, resyncFromLegacy, writeMirror, ORIGINAL_KEY } from "../src/data/sync.js";
import { migrateV1toV2, normalizeV1, toLegacyV1 } from "../src/data/migrations/v1-to-v2.js";
import { deepEqual } from "../src/core/equal.js";

function memoryStorage(entries = {}) {
  const map = new Map(Object.entries(entries));
  return { getItem: (k) => (map.has(k) ? map.get(k) : null), setItem: (k, v) => map.set(k, String(v)), removeItem: (k) => map.delete(k), dump: () => Object.fromEntries(map) };
}
let n = 0;
const freshDb = () => openDatabase(`sync-${++n}`);
const strip = (stores) => JSON.parse(JSON.stringify(stores));
const byId = (list, key = "id") => [...list].sort((a, b) => String(a[key]).localeCompare(String(b[key])));

describe("espelho no formato v1", () => {
  it("ler o espelho de volta dá as mesmas stores (sem cópias novas de ficha)", () => {
    const stores = migrateV1toV2(fixture);
    stores.settings.push({ key: "theme", value: "light" }, { key: "exerciseNotes", value: { Barbell_Squat: "Rack 9" } });
    const mirror = toLegacyV1(stores, { mirror: true });
    expect(mirror.v2).toEqual({ theme: "light", exerciseNotes: { Barbell_Squat: "Rack 9" } });
    const again = migrateV1toV2(mirror);
    expect(again.plans).toHaveLength(stores.plans.length);
    for (const name of ["plans", "sessions", "programs", "measurements", "activities", "profiles"]) {
      expect(byId(again[name]).map((r) => r.id)).toEqual(byId(stores[name]).map((r) => r.id));
    }
    // O dono das fichas não muda, mesmo trocando o perfil ativo.
    const switched = migrateV1toV2({ ...mirror, scaleProfileId: "scale-1700000200000-x9y8z7" });
    expect(byId(switched.plans).map((p) => [p.id, p.profileId])).toEqual(byId(stores.plans).map((p) => [p.id, p.profileId]));
    expect(again.settings.find((s) => s.key === "theme").value).toBe("light");
  });

  it("o espelho preserva tudo o que o app legado tinha", () => {
    const stores = migrateV1toV2(fixture);
    const mirror = toLegacyV1(stores, { mirror: true });
    const original = normalizeV1(fixture);
    // Fora ids de sessão, dono das fichas e cópias, o conteúdo é o mesmo.
    expect(mirror.history.map(({ id, profileId, ...rest }) => rest)).toEqual(original.history.map(({ id, profileId, ...rest }) => rest));
    expect(mirror.scaleProfiles).toEqual(original.scaleProfiles);
    expect(mirror.experimentalFlag).toBe(true);
    expect(mirror.active).toEqual(original.active);
  });
});

describe("sincronização com a interface anterior", () => {
  async function setup() {
    const { active, ...rest } = fixture;
    const storage = memoryStorage({ [LEGACY_KEY]: JSON.stringify({ ...rest, active: null }), [LEGACY_ACTIVE_KEY]: JSON.stringify(active) });
    const db = await freshDb();
    await migrateLegacyStorage(db, storage, { now: 1 });
    markLegacy(storage);
    return { db, storage };
  }

  it("não relê nada quando o espelho é o último a gravar", async () => {
    const { db, storage } = await setup();
    expect(legacyChanged(storage)).toBe(false);
    const stores = await loadStores(db);
    stores.sessions.push({ id: "sessao-nova", name: "Treino novo", profileId: "personal", started: 5, ended: 6, records: [], order: -10 });
    expect(writeMirror(storage, stores)).toBe(true);
    expect(legacyChanged(storage)).toBe(false);
    expect(storage.getItem(ORIGINAL_KEY)).not.toBeNull();
    expect(JSON.parse(storage.getItem(LEGACY_KEY)).history[0].id).toBe("sessao-nova");
  });

  it("relê o localStorage quando a interface anterior mudou os dados, guardando uma cópia antes", async () => {
    const { db, storage } = await setup();
    const stores = await loadStores(db);
    writeMirror(storage, stores);
    // A interface anterior registra um treino (sem id, como ela faz) e salva.
    const legacy = JSON.parse(storage.getItem(LEGACY_KEY));
    legacy.history.unshift({ name: "Treino A", profileId: "personal", started: 1764400000000, ended: 1764403000000, seconds: 3000, records: [] });
    storage.setItem(LEGACY_KEY, JSON.stringify(legacy));
    expect(legacyChanged(storage)).toBe(true);
    const result = await resyncFromLegacy(db, storage, { now: 2 });
    expect(result.status).toBe("resynced");
    const after = await loadStores(db);
    expect(after.sessions).toHaveLength(stores.sessions.length + 1);
    expect(after.plans).toHaveLength(stores.plans.length);
    expect(byId(after.plans).map((p) => p.profileId)).toEqual(byId(stores.plans).map((p) => p.profileId));
    const snapshots = await db.getAll("snapshots");
    expect(snapshots.at(-1).reason).toMatch(/antes de reler/);
    expect(snapshots.at(-1).backup.data.sessions).toHaveLength(stores.sessions.length);
    expect(legacyChanged(storage)).toBe(false);
  });

  it("ida e volta pelo espelho não perde nada", async () => {
    const { db, storage } = await setup();
    const stores = await loadStores(db);
    writeMirror(storage, stores);
    storage.setItem(LEGACY_KEY, storage.getItem(LEGACY_KEY) + " "); // mesma informação, texto diferente
    await resyncFromLegacy(db, storage, { now: 3 });
    const after = await loadStores(db);
    for (const name of ["plans", "programs", "sessions", "measurements", "wellness", "activities", "customExercises", "profiles"]) {
      const key = name === "wellness" ? "profileId" : "id";
      expect(strip(byId(after[name], key)).map(({ legacyHadId, legacyHadProfile, generatedCopy, order, ...r }) => r)).toEqual(strip(byId(stores[name], key)).map(({ legacyHadId, legacyHadProfile, generatedCopy, order, ...r }) => r));
    }
  });
});
