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

// --- v3 ---------------------------------------------------------------------------------------------


// Apaga o lembrete e todo o registro de doses dele numa única transação.
export async function deleteReminder(db, reminderId) {
  const tx = db.transaction(["reminders", "reminderLog"], "readwrite");
  const keys = await tx.objectStore("reminderLog").index("reminderId").getAllKeys(reminderId);
  await Promise.all([tx.objectStore("reminders").delete(reminderId), ...keys.map((key) => tx.objectStore("reminderLog").delete(key)), tx.done]);
  return keys.length;
}
