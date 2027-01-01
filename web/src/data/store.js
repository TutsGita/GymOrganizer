// Estado da interface nova: carrega todas as stores em memória (são pequenas), grava cada mudança no
// IndexedDB pelo repositório e mantém atualizada a cópia do localStorage (sync.js).
import { signal, computed } from "@preact/signals";
import { openDatabase } from "./db.js";
import { migrateLegacyStorage, writeStores } from "./legacy.js";
import { createRepos, deleteReminder } from "./repos/index.js";
import { legacyChanged, loadStores, markLegacy, resyncFromLegacy, writeMirror } from "./sync.js";
import { exportBackup, importBackup, parseBackup, pruneSnapshots } from "./backup/backup.js";
import { STORES } from "./schema.js";
import { IDBFactory as MemoryIDBFactory, IDBKeyRange as MemoryIDBKeyRange } from "fake-indexeddb";

export const data = signal(null);
export const bootInfo = signal({ status: "loading" });
export const storageWarning = signal("");

let db = null;
let repos = null;
let storage = null;
let mirrorTimer = null;

const keyOf = (store) => STORES[store].keyPath;

export const settings = computed(() => Object.fromEntries((data.value?.settings || []).map((s) => [s.key, s.value])));
export const activeProfileId = computed(() => {
  const profiles = data.value?.profiles || [];
  const id = settings.value.activeProfileId;
  return profiles.some((p) => p.id === id) ? id : profiles[0]?.id;
});
export const activeProfile = computed(() => (data.value?.profiles || []).find((p) => p.id === activeProfileId.value) || null);
export const mySessions = computed(() => (data.value?.sessions || []).filter((s) => (s.profileId || "personal") === activeProfileId.value));
export const myPlans = computed(() => (data.value?.plans || []).filter((p) => p.profileId === activeProfileId.value).sort((a, b) => (a.order ?? 0) - (b.order ?? 0)));
export const myPrograms = computed(() => (data.value?.programs || []).filter((p) => p.profileId === activeProfileId.value).sort((a, b) => (a.order ?? 0) - (b.order ?? 0)));
export const myMeasurements = computed(() => (data.value?.measurements || []).filter((m) => m.profileId === activeProfileId.value).sort((a, b) => a.date.localeCompare(b.date)));
export const activeWorkout = computed(() => (data.value?.activeSession || []).find((s) => s.key === "current") || null);
export const myWellness = computed(() => (data.value?.wellness || []).find((w) => w.profileId === activeProfileId.value)?.data || {});
// v3: lembretes, doses, sono e mesociclos do perfil ativo.
const ofActiveProfile = (store) => (data.value?.[store] || []).filter((r) => r.profileId === activeProfileId.value);
export const myReminders = computed(() => ofActiveProfile("reminders").sort((a, b) => (b.active !== false) - (a.active !== false) || String(a.name).localeCompare(String(b.name))));
export const myReminderLog = computed(() => ofActiveProfile("reminderLog").sort((a, b) => `${a.date} ${a.time}`.localeCompare(`${b.date} ${b.time}`)));
export const mySleep = computed(() => ofActiveProfile("sleep").sort((a, b) => String(a.date ?? "").localeCompare(String(b.date ?? ""))));
export const myMesocycles = computed(() => ofActiveProfile("mesocycles").sort((a, b) => (b.createdAt ?? 0) - (a.createdAt ?? 0)));
// v4: metas com data (prazo mais próximo primeiro) e fotos de progresso (mais recente primeiro).
export const myGoals = computed(() => ofActiveProfile("goals").sort((a, b) => String(a.deadline ?? "").localeCompare(String(b.deadline ?? "")) || (a.createdAt ?? 0) - (b.createdAt ?? 0)));
export const myPhotos = computed(() => ofActiveProfile("photos").sort((a, b) => String(b.date ?? "").localeCompare(String(a.date ?? "")) || (b.createdAt ?? 0) - (a.createdAt ?? 0)));

function withTimeout(promise, ms) {
  return Promise.race([promise, new Promise((_, reject) => setTimeout(() => reject(new Error("tempo esgotado")), ms))]);
}

async function openWithFallback() {
  try {
    if (typeof indexedDB === "undefined") throw new Error("sem IndexedDB");
    return { db: await withTimeout(openDatabase(), 6000), memory: false };
  } catch (error) {
    // Sem IndexedDB: os dados ficam em memória e o espelho do localStorage é a cópia que persiste.
    globalThis.indexedDB = new MemoryIDBFactory();
    globalThis.IDBKeyRange = MemoryIDBKeyRange;
    return { db: await openDatabase(), memory: true, reason: String(error?.message || error) };
  }
}

export async function boot({ storage: given = window.localStorage, now = Date.now() } = {}) {
  storage = given;
  const opened = await openWithFallback();
  db = opened.db;
  repos = createRepos(db);
  const migration = await migrateLegacyStorage(db, storage, { now });
  let resync = null;
  if (migration.status === "migrated") markLegacy(storage);
  else if (migration.status === "already" && legacyChanged(storage)) resync = await resyncFromLegacy(db, storage, { now });
  else if (migration.status === "error") storageWarning.value = migration.error;
  if (resync?.status === "error") storageWarning.value = resync.error;
  if (opened.memory) storageWarning.value = "O armazenamento principal não abriu. Seus dados continuam salvos na cópia local, mas faça um backup.";

  let stores = await loadStores(db);
  if (!stores.profiles.length) {
    // Primeira abertura: mesmo perfil padrão que o app legado cria.
    const profile = { id: "personal", name: "Meu perfil", height: null, order: 0 };
    await writeStores(db, { profiles: [profile], settings: [{ key: "activeProfileId", value: "personal" }, { key: "rest", value: 90 }] });
    stores = await loadStores(db);
  }
  data.value = stores;
  bootInfo.value = { status: "ready", migration, resync, memory: opened.memory };
  if (opened.memory || migration.status === "empty" || !storage.getItem("gym-organizer-v1")) flushMirror();
  if (typeof window !== "undefined") {
    window.addEventListener("pagehide", flushMirror);
    document.addEventListener("visibilitychange", () => { if (document.hidden) flushMirror(); });
  }
  return bootInfo.value;
}

export function flushMirror() {
  clearTimeout(mirrorTimer);
  mirrorTimer = null;
  if (!data.value || !storage) return true;
  const ok = writeMirror(storage, data.value);
  if (!ok) storageWarning.value = "Não foi possível atualizar a cópia local dos dados. Exporte um backup.";
  return ok;
}

function scheduleMirror() {
  clearTimeout(mirrorTimer);
  mirrorTimer = setTimeout(flushMirror, 400);
}

function replaceLocal(store, record, remove = false) {
  const key = keyOf(store);
  const list = (data.value[store] || []).filter((item) => item[key] !== (remove ? record : record[key]));
  if (!remove) {
    const index = (data.value[store] || []).findIndex((item) => item[key] === record[key]);
    if (index >= 0) list.splice(index, 0, record); else list.push(record);
  }
  data.value = { ...data.value, [store]: list };
}

// Grava um registro. A memória muda na hora; o IndexedDB e o espelho logo em seguida.
export async function put(store, record) {
  replaceLocal(store, record);
  scheduleMirror();
  try { await repos[store].put(JSON.parse(JSON.stringify(record))); }
  catch (error) { storageWarning.value = "Falha ao salvar no aparelho: " + (error?.message || error); throw error; }
}

export async function remove(store, key) {
  replaceLocal(store, key, true);
  scheduleMirror();
  await repos[store].delete(key);
}

export const setSetting = (key, value) => put("settings", { key, value });

// Apaga o lembrete junto com o registro de doses dele.
// Se o IndexedDB falhar, a memória volta ao que era (o lembrete reaparece) e o erro sobe.
export async function removeReminder(id) {
  const before = { reminders: data.value.reminders || [], reminderLog: data.value.reminderLog || [] };
  data.value = { ...data.value, reminders: before.reminders.filter((r) => r.id !== id), reminderLog: before.reminderLog.filter((l) => l.reminderId !== id) };
  scheduleMirror();
  try { await deleteReminder(db, id); }
  catch (error) {
    data.value = { ...data.value, ...before };
    scheduleMirror();
    storageWarning.value = "Falha ao apagar o lembrete: " + (error?.message || error);
    throw error;
  }
}

export async function backupJson(appVersion) {
  flushMirror();
  const backup = await exportBackup(db, { appVersion });
  return JSON.stringify(backup);
}

// Frente D (0.7): cópia completa em `snapshots` antes de uma importação que acrescenta dados (CSV), como
// importBackup faz antes de substituir tudo.
export async function snapshotNow(reason) {
  flushMirror();
  const backup = await exportBackup(db, {});
  await db.add("snapshots", { reason, at: Date.now(), backup });
  await pruneSnapshots(db).catch(() => {});
}

export function previewBackup(text) {
  return parseBackup(text);
}

export async function restoreBackup(stores) {
  await importBackup(db, stores);
  data.value = await loadStores(db);
  flushMirror();
}
