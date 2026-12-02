import "fake-indexeddb/auto";
import { describe, expect, it } from "vitest";
import fixture from "./fixtures/legacy-v1.json";
import { openDatabase } from "../src/data/db.js";
import { migrateLegacyStorage, LEGACY_KEY } from "../src/data/legacy.js";
import { exportBackup, importBackup, parseBackup } from "../src/data/backup/backup.js";

let n = 0;
const freshDb = () => openDatabase(`backup-${++n}`);
const storageWith = (blob) => ({ getItem: (k) => (k === LEGACY_KEY ? JSON.stringify(blob) : null) });

describe("backup (formato atual)", () => {
  it("exporta e importa sem perda", async () => {
    const source = await freshDb();
    await migrateLegacyStorage(source, storageWith(fixture));
    const backup = await exportBackup(source, { now: 0 });
    expect(backup).toMatchObject({ type: "gym-organizer-backup", format: 3, schemaVersion: 3 });

    const parsed = parseBackup(JSON.stringify(backup));
    expect(parsed.source).toBe("v3");
    const target = await freshDb();
    await importBackup(target, parsed.stores);
    const again = await exportBackup(target, { now: 0 });
    const withoutMigration = (b) => ({ ...b.data, settings: b.data.settings.filter((s) => s.key !== "migration") });
    expect(withoutMigration(again)).toEqual(withoutMigration(backup));
  });

  it("importa o backup v1 do app 0.4.2 (PR #1) passando pela migração", () => {
    const text = JSON.stringify({ type: "gym-organizer-backup", format: 1, exportedAt: "2026-11-28T12:00:00Z", data: fixture });
    const parsed = parseBackup(text);
    expect(parsed.source).toBe("v1");
    expect(parsed.stores.plans.filter((p) => !p.copiedFrom).every((p) => p.profileId === "personal")).toBe(true);
    expect(parsed.stores.sessions).toHaveLength(3);
  });

  it("importa o blob cru do localStorage", () => {
    expect(parseBackup(JSON.stringify(fixture)).source).toBe("v1-raw");
  });

  it("recusa arquivos inválidos com mensagem em português", () => {
    expect(parseBackup("não é json").error).toMatch(/JSON válido/);
    expect(parseBackup("{}").error).toMatch(/não é um backup/);
    expect(parseBackup(JSON.stringify({ type: "gym-organizer-backup", format: 4, data: {} })).error).toMatch(/versão mais nova/);
    expect(parseBackup(JSON.stringify({ type: "gym-organizer-backup", format: 2, data: { segredo: [] } })).error).toMatch(/desconhecida/);
    expect(parseBackup(JSON.stringify({ type: "gym-organizer-backup", format: 2, data: { profiles: [] } })).error).toMatch(/nenhum perfil/);
    expect(parseBackup(JSON.stringify({ type: "gym-organizer-backup", format: 1, data: { plans: [] } })).error).toMatch(/incompleto/);
  });

  it("guarda o estado anterior antes de substituir", async () => {
    const db = await freshDb();
    await migrateLegacyStorage(db, storageWith(fixture));
    const other = parseBackup(JSON.stringify({ plans: [], history: [], scaleProfiles: { x: { name: "Outra", weights: {} } }, scaleProfileId: "x" }));
    await importBackup(db, other.stores);
    expect((await db.getAll("profiles")).map((p) => p.name)).toEqual(["Outra"]);
    const snapshots = await db.getAll("snapshots");
    const last = snapshots.at(-1);
    expect(last.reason).toBe("antes de importar backup");
    expect(last.backup.data.sessions).toHaveLength(3);
    expect(await db.get("settings", "migration")).toBeDefined();
  });
});
