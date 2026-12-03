// Upgrade do IndexedDB do esquema v2 para o v3 (e base para os próximos).
//
// O que muda: só são criadas as stores novas (reminders, reminderLog, sleep, mesocycles) e os índices que
// faltarem. Nenhum registro existente é lido para conversão nem alterado.
//
// Segurança (mesma ideia da migração v1 -> v2): dentro da própria transação de upgrade, antes de qualquer
// gravação nova, uma cópia completa das stores antigas vai para `snapshots`, no mesmo formato de um backup
// v2 (pode ser restaurada com parseBackup/importBackup). Se a cópia falhar, a transação inteira é desfeita
// e o banco continua na versão anterior, intacto.
import { STORES, STORES_BY_VERSION } from "../schema.js";

// Cria stores e índices que ainda não existem. Precisa rodar de forma síncrona dentro do upgrade.
export function createMissingStores(db, tx) {
  for (const [name, spec] of Object.entries(STORES)) {
    const store = db.objectStoreNames.contains(name)
      ? tx.objectStore(name)
      : db.createObjectStore(name, { keyPath: spec.keyPath, autoIncrement: Boolean(spec.autoIncrement) });
    for (const [index, keyPath] of Object.entries(spec.indexes || {})) {
      if (!store.indexNames.contains(index)) store.createIndex(index, keyPath);
    }
  }
}

// Copia o conteúdo anterior ao upgrade para `snapshots`. Usa só pedidos da transação de upgrade, que
// continua ativa enquanto houver pedidos pendentes.
export function snapshotBeforeUpgrade(db, tx, { oldVersion, newVersion, now = Date.now() }) {
  const names = (STORES_BY_VERSION[oldVersion] || STORES_BY_VERSION[2]).filter((name) => db.objectStoreNames.contains(name));
  return Promise.all(names.map((name) => tx.objectStore(name).getAll())).then((lists) => {
    const data = Object.fromEntries(names.map((name, i) => [name, lists[i]]));
    return tx.objectStore("snapshots").add({
      reason: `antes de atualizar o banco da versão ${oldVersion} para a ${newVersion}`,
      at: now,
      from: oldVersion,
      to: newVersion,
      // Formato do backup que a versão antiga exportaria: v2 -> format 2, v3 -> format 3.
      backup: { type: "gym-organizer-backup", format: Math.min(Math.max(oldVersion, 2), 3), schemaVersion: oldVersion, appVersion: "atualização do banco", exportedAt: new Date(now).toISOString(), data }
    });
  });
}
