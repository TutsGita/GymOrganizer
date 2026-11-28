import { openDB } from "idb";
import { DB_NAME, SCHEMA_VERSION, STORES } from "./schema.js";

// Abre (e cria, se preciso) o banco. Nos testes, "fake-indexeddb/auto" fornece o indexedDB global.
export function openDatabase(name = DB_NAME) {
  return openDB(name, SCHEMA_VERSION, {
    upgrade(db) {
      for (const [store, spec] of Object.entries(STORES)) {
        if (db.objectStoreNames.contains(store)) continue;
        const created = db.createObjectStore(store, { keyPath: spec.keyPath, autoIncrement: Boolean(spec.autoIncrement) });
        for (const [index, keyPath] of Object.entries(spec.indexes || {})) created.createIndex(index, keyPath);
      }
    }
  });
}
