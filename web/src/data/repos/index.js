import { STORES } from "../schema.js";

// Repositório genérico: get, list, put, delete e aviso de mudança. Telas nunca usam o IndexedDB direto.
//   repo.get(key) · repo.list() · repo.put(value) · repo.delete(key) · repo.subscribe(fn)
//   repo.listByProfile(profileId)   (stores com índice profileId)
//   repo.listBy(indice, valor)      (qualquer índice da store, ex.: reminderLog por reminderId)
export function createRepo(db, store) {
  const listeners = new Set();
  const notify = (change) => listeners.forEach((listener) => listener(change));
  const indexes = STORES[store].indexes || {};
  const hasProfileIndex = Boolean(indexes.profileId);
  return {
    store,
    get: (key) => db.get(store, key),
    list: () => db.getAll(store),
    // Fichas, rotinas, sessões, atividades, lembretes, doses, sono e mesociclos são por perfil.
    listByProfile: hasProfileIndex ? (profileId) => db.getAllFromIndex(store, "profileId", profileId) : undefined,
    listBy(index, value) {
      if (!indexes[index]) throw new Error(`A coleção "${store}" não tem o índice "${index}".`);
      return db.getAllFromIndex(store, index, value);
    },
    async put(value) {
      const key = await db.put(store, value);
      notify({ type: "put", key, value });
      return key;
    },
    async delete(key) {
      await db.delete(store, key);
      notify({ type: "delete", key });
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    }
  };
}

export function createRepos(db) {
  return Object.fromEntries(Object.keys(STORES).map((store) => [store, createRepo(db, store)]));
}

// Medidas de um perfil em ordem de data, usando o índice [profileId, date].
export function measurementsFor(db, profileId) {
  const range = IDBKeyRange.bound([profileId, ""], [profileId, "￿"]);
  return db.getAllFromIndex("measurements", "profileDate", range);
}

// --- v3 ---------------------------------------------------------------------------------------------

const byText = (key) => (a, b) => String(a[key] ?? "").localeCompare(String(b[key] ?? ""));

// Lembretes do perfil, ativos primeiro e depois por nome.
export async function remindersFor(db, profileId) {
  const list = await db.getAllFromIndex("reminders", "profileId", profileId);
  return list.sort((a, b) => (b.active !== false) - (a.active !== false) || byText("name")(a, b));
}

// Registro de doses de um lembrete, em ordem de data e horário.
export async function reminderLogFor(db, reminderId) {
  const list = await db.getAllFromIndex("reminderLog", "reminderId", reminderId);
  return list.sort((a, b) => `${a.date} ${a.time}`.localeCompare(`${b.date} ${b.time}`));
}

// Apaga o lembrete e todo o registro de doses dele numa única transação.
export async function deleteReminder(db, reminderId) {
  const tx = db.transaction(["reminders", "reminderLog"], "readwrite");
  const keys = await tx.objectStore("reminderLog").index("reminderId").getAllKeys(reminderId);
  await Promise.all([tx.objectStore("reminders").delete(reminderId), ...keys.map((key) => tx.objectStore("reminderLog").delete(key)), tx.done]);
  return keys.length;
}

// Noites de sono do perfil, em ordem de data.
export async function sleepFor(db, profileId) {
  return (await db.getAllFromIndex("sleep", "profileId", profileId)).sort(byText("date"));
}

// Mesociclos do perfil, do mais novo para o mais antigo.
export async function mesocyclesFor(db, profileId) {
  return (await db.getAllFromIndex("mesocycles", "profileId", profileId)).sort((a, b) => (b.createdAt ?? 0) - (a.createdAt ?? 0));
}
