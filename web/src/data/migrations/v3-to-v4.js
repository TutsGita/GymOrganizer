// Upgrade do IndexedDB do esquema v3 para o v4.
//
// O que muda: só são criadas as stores `goals` (metas com data) e `photos` (metadados das fotos de progresso).
// `mesocycles.programId` é um campo opcional novo e não precisa de índice. Nenhum registro existente é lido
// para conversão nem alterado.
//
// Segurança: igual à v2 -> v3 (mesmas funções). Dentro da transação de upgrade, antes de criar qualquer coisa
// gravável, uma cópia completa das stores da v3 vai para `snapshots` no formato de um backup v3 (restaurável
// com parseBackup/importBackup). Se a cópia falhar, a transação é desfeita e o banco continua na v3.
//
// Também serve para quem pula versões (v2 -> v4): `createMissingStores` cria tudo o que falta e o snapshot copia
// as stores que existiam na versão antiga (STORES_BY_VERSION).
export { createMissingStores, snapshotBeforeUpgrade } from "./v2-to-v3.js";
