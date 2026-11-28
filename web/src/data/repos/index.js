import { STORES } from "../schema.js";

// Repositório genérico: get, list, put, delete e aviso de mudança. Telas nunca usam o IndexedDB direto.
export function createRepo(db, store) {
  const listeners = new Set();
  const notify = (change) => listeners.forEach((listener) => listener(change));
  const hasProfileIndex = Boolean(STORES[store].indexes?.profileId);
  return {
    store,
    get: (key) => db.get(store, key),
    list: () => db.getAll(store),
    // Fichas, rotinas, sessões e atividades são por perfil.
    listByProfile: hasProfileIndex ? (profileId) => db.getAllFromIndex(store, "profileId", profileId) : undefined,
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
