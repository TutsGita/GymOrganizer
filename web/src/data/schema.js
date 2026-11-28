// Esquema v2 do IndexedDB "gym-organizer" (docs/arquitetura.md, seção 3).
export const DB_NAME = "gym-organizer";
export const SCHEMA_VERSION = 2;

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
  snapshots: { keyPath: "id", autoIncrement: true }
};

// Stores que entram no backup (derived é cache e snapshots são a própria rede de segurança).
export const DATA_STORES = Object.keys(STORES).filter((name) => !["derived", "snapshots"].includes(name));
