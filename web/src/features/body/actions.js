// Gravações da frente C2 (corpo): pesagem da balança, dados do perfil para a estimativa, medidas e fotos.
import { activeProfile, activeProfileId, data, put, remove } from "../../data/store.js";
import { saveProfile } from "../../app/actions.js";
import { newId } from "../../core/ids.js";
import { withCircumferences } from "../../domain/body.js";
import { deletePhotoFile } from "./photo-bridge.js";
import { dismissHc } from "../health-connect/sync.js";

// Peso gravado aqui é manual: tira a marca de importado do Health Connect.
const manualOnly = (record) => { delete record.source; delete record.hcWeight; return record; };

const measurementOf = (id) => (data.value.measurements || []).find((m) => m.id === id);

// Como o legado (recordScaleReading): peso e impedância do dia; sem impedância grava null.
export async function saveScaleReading(date, mass, ohms) {
  const profileId = activeProfileId.value;
  const id = `${profileId}:${date}`;
  const record = manualOnly({ ...measurementOf(id), id, profileId, date, weight: Math.round(mass * 100) / 100, impedance: ohms > 0 ? ohms : null });
  await put("measurements", record);
  return record;
}

// Apaga a pesagem do dia (peso e impedância). As medidas de circunferência do mesmo dia continuam.
export async function deleteWeighing(measurement) {
  const record = manualOnly({ ...measurement });
  delete record.weight;
  delete record.impedance;
  if (measurement.source === "health-connect") await dismissHc("weight", measurement.date).catch(() => {});
  if (record.circumferences) await put("measurements", record);
  else await remove("measurements", measurement.id);
}

export async function restoreMeasurement(record) {
  await put("measurements", record);
}

export async function saveBodyProfile({ height, age, sex }) {
  const profile = activeProfile.value;
  if (!profile) return;
  await saveProfile({ ...profile, height: height ?? null, age: age ?? null, sex: sex || "" });
}

// Grava as medidas da data (e apaga as da data antiga, se a data mudou na edição).
export async function saveCircumferences(date, values, previousDate) {
  const profileId = activeProfileId.value;
  if (previousDate && previousDate !== date) await clearCircumferences(previousDate);
  const id = `${profileId}:${date}`;
  const record = withCircumferences(measurementOf(id), { id, profileId, date }, values);
  if (record) await put("measurements", record);
}

export async function clearCircumferences(date) {
  const profileId = activeProfileId.value;
  const id = `${profileId}:${date}`;
  const existing = measurementOf(id);
  if (!existing) return null;
  const record = withCircumferences(existing, { id, profileId, date }, null);
  if (record) await put("measurements", record); else await remove("measurements", id);
  return existing;
}

export async function addPhotoRecord({ date, pose, file }) {
  const record = { id: newId("foto"), profileId: activeProfileId.value, date, pose, file, createdAt: Date.now() };
  await put("photos", record);
  return record;
}

export async function updatePhotoRecord(record) {
  await put("photos", record);
}

// Apaga o registro e o arquivo. Sem desfazer: o arquivo sai do aparelho.
export async function deletePhoto(photo) {
  await remove("photos", photo.id);
  deletePhotoFile(photo.file);
}
