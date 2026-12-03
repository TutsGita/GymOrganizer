import { openDB } from "idb";
import { DB_NAME, SCHEMA_VERSION } from "./schema.js";
import { createMissingStores, snapshotBeforeUpgrade } from "./migrations/v3-to-v4.js";

// Abre (e cria, se preciso) o banco. Nos testes, "fake-indexeddb/auto" fornece o indexedDB global.
// Banco novo: cria todas as stores. Banco de versão anterior (v2 ou v3): cria só o que falta e, antes, guarda
// uma cópia completa em `snapshots` (ver migrations/v2-to-v3.js e v3-to-v4.js).
export function openDatabase(name = DB_NAME, { now = Date.now() } = {}) {
  return openDB(name, SCHEMA_VERSION, {
    upgrade(db, oldVersion, newVersion, tx) {
      createMissingStores(db, tx);
      if (oldVersion > 0 && oldVersion < newVersion) {
        // Sem a cópia, nada muda: desfaz o upgrade e o banco segue na versão anterior.
        snapshotBeforeUpgrade(db, tx, { oldVersion, newVersion, now }).catch(() => { try { tx.abort(); } catch { /* já desfeita */ } });
      }
    }
  });
}
