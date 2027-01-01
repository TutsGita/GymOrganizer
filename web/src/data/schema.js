// Esquema v4 do IndexedDB "gym-organizer" (docs/arquitetura.md, seção 3, e web/docs-domain.md).
// v2 -> v3 criou stores novas (lembretes, registro de doses, sono e mesociclos); v3 -> v4 cria `goals` (metas
// com data) e `photos` (metadados das fotos de progresso). Nada existente muda; `mesocycles.programId` é só um
// campo opcional novo, sem índice.
export const DB_NAME = "gym-organizer";
export const SCHEMA_VERSION = 4;

// store -> { keyPath, indexes: { nome: keyPath } }
export const STORES = {
  profiles: { keyPath: "id" },
  plans: { keyPath: "id", indexes: { profileId: "profileId" } },
  programs: { keyPath: "id", indexes: { profileId: "profileId" } },
  sessions: { keyPath: "id", indexes: { profileId: "profileId", started: "started" } },
  activeSession: { keyPath: "key" },
  measurements: { keyPath: "id", indexes: { profileDate: ["profileId", "date"] } },
  wellness: { keyPath: "profileId" },
  activities: { keyPath: "id", indexes: { profileId: "profileId" } },
  customExercises: { keyPath: "id" },
  settings: { keyPath: "key" },
  derived: { keyPath: "key" },
  // Cópias brutas guardadas antes de qualquer migração ou importação. Nunca são apagadas automaticamente.
  snapshots: { keyPath: "id", autoIncrement: true },
  // v3: lembretes de remédio e suplemento, registro de cada dose, diário de sono e mesociclos.
  reminders: { keyPath: "id", indexes: { profileId: "profileId" } },
  reminderLog: { keyPath: "id", indexes: { profileId: "profileId", reminderId: "reminderId" } },
  sleep: { keyPath: "id", indexes: { profileId: "profileId" } },
  mesocycles: { keyPath: "id", indexes: { profileId: "profileId" } },
  // v4: metas com data ({ id, profileId, kind: "lift" | "weight" | "reps", exerciseId?, target, unit?, deadline,
  // createdAt, doneAt? }) e fotos de progresso ({ id, profileId, date, pose, file, createdAt }; a imagem fica no
  // armazenamento interno do Android, aqui só os metadados).
  goals: { keyPath: "id", indexes: { profileId: "profileId" } },
  photos: { keyPath: "id", indexes: { profileId: "profileId" } }
};

// Stores que entram no backup (derived é cache e snapshots são a própria rede de segurança).
export const DATA_STORES = Object.keys(STORES).filter((name) => !["derived", "snapshots"].includes(name));

// Stores que o app legado não conhece. No espelho do localStorage (formato v1) elas vão dentro de
// `v2.collections`, que o app legado preserva como está (readState faz `{...saved}` e save grava tudo).
export const MIRRORED_STORES = ["reminders", "reminderLog", "sleep", "mesocycles", "goals", "photos"];

const V3_STORES = ["reminders", "reminderLog", "sleep", "mesocycles"];
const V4_STORES = ["goals", "photos"];

// Stores que existiam em cada versão do esquema (para o upgrade saber o que copiar no snapshot).
export const STORES_BY_VERSION = {
  2: DATA_STORES.filter((name) => !V3_STORES.includes(name) && !V4_STORES.includes(name)),
  3: DATA_STORES.filter((name) => !V4_STORES.includes(name)),
  4: DATA_STORES
};
