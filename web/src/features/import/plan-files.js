// Ficha recebida de outro app (.gymplan.json aberto ou compartilhado). O Android valida e guarda; aqui a ficha
// é validada de novo, fica em `incomingPlan` e a página "plan-import" mostra a pré-visualização.
import { signal } from "@preact/signals";
import { fileBridge } from "../../platform/bridge.js";
import { parsePlanFile } from "../../platform/plan-file.js";
import { normalize } from "../../core/text.js";
import { newId } from "../../core/ids.js";
import { data, put } from "../../data/store.js";
import { allExercises, exerciseName, getExercise, setCustomExercises } from "../../catalog/catalog.js";
import { savePlan, saveProgram } from "../../app/actions.js";
import { openIn, toast } from "../../app/router.js";

export const incomingPlan = signal(null); // { file } validado

// Lê a ficha pendente no Android (consome) e abre a pré-visualização.
export function consumeSharedPlan() {
  const received = fileBridge.takeSharedPlan();
  if (!received) return false;
  if (received.error) { toast(received.error); return false; }
  const { file, error } = parsePlanFile({ type: "gym-organizer-plan", format: 1, ...received.plan });
  if (error) { toast(error); return false; }
  incomingPlan.value = { file };
  openIn("train", "plan-import");
  return true;
}

export function startPlanFiles() {
  if (typeof window === "undefined" || !fileBridge.available) return () => {};
  const onFile = () => consumeSharedPlan();
  const onVisible = () => { if (!document.hidden) consumeSharedPlan(); };
  window.addEventListener("gymplanfile", onFile);
  document.addEventListener("visibilitychange", onVisible);
  consumeSharedPlan();
  return () => {
    window.removeEventListener("gymplanfile", onFile);
    document.removeEventListener("visibilitychange", onVisible);
  };
}

// Como cada exercício do arquivo entra: id do catálogo, mesmo nome no catálogo, ou exercício próprio novo.
export function resolveExercise(row) {
  if (getExercise(row.id)) return { id: row.id, name: exerciseName(row.id, row.name), status: "known" };
  if (row.name) {
    const wanted = normalize(row.name);
    const match = allExercises().find((item) => normalize(item.name) === wanted || normalize(exerciseName(item.id)) === wanted);
    if (match) return { id: match.id, name: exerciseName(match.id), status: "matched" };
  }
  return { id: null, name: row.name || row.id.replace(/_/g, " "), status: "new" };
}

// Grava as fichas (e a rotina, se houver). Exercícios desconhecidos viram exercícios próprios.
export async function importPlanFile(file) {
  const created = new Map(); // nome -> id do exercício próprio criado agora
  const customs = [];
  const existingNames = new Set((data.value.plans || []).map((p) => normalize(p.name)));
  const planIds = [];
  for (const plan of file.plans) {
    const exercises = [];
    for (const row of plan.exercises) {
      const resolved = resolveExercise(row);
      let id = resolved.id;
      if (!id) {
        const key = normalize(resolved.name);
        id = created.get(key);
        if (!id) {
          const list = data.value.customExercises || [];
          const item = { id: newId("custom"), name: resolved.name, equipment: "", primaryMuscles: [], secondaryMuscles: [], instructions: [], images: [], custom: true, order: list.length };
          await put("customExercises", item);
          customs.push(item);
          created.set(key, item.id);
          id = item.id;
        }
      }
      const out = { id, sets: row.sets, reps: row.repsMax ?? row.reps, weight: row.weight ?? 0, note: row.note || "" };
      if (row.repsMin !== undefined) { out.repsMin = row.repsMin; out.repsMax = row.repsMax; }
      if (row.rest !== undefined) out.rest = row.rest;
      if (row.group) out.group = row.group;
      exercises.push(out);
    }
    const name = existingNames.has(normalize(plan.name)) ? `${plan.name} (importada)`.slice(0, 80) : plan.name;
    const saved = await savePlan({ name, note: plan.note || "", exercises });
    planIds.push(saved.id);
  }
  if (customs.length) setCustomExercises(customs);
  // Rotina: sempre em sequência (A, B, C…) na ordem do arquivo.
  if (file.program && planIds.length > 1) await saveProgram({ name: file.program.name, mode: "sequence", slots: planIds });
  return { plans: planIds.length, customs: customs.length };
}
