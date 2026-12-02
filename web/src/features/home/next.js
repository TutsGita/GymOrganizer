// Próximo treino da rotina e como começá-lo (com a semana do mesociclo, se a ficha estiver periodizada).
// Fica fora de screen.jsx para o treinador usar sem import circular.
import { data, myMesocycles, myPrograms } from "../../data/store.js";
import { nextSlot, resolvePlan } from "../../domain/programs.js";
import { startMesoWeek, startPlan } from "../../app/actions.js";
import { activeMesoFor } from "../coach/logic.js";

export function nextWorkout() {
  for (const program of myPrograms.value) {
    const index = nextSlot(program);
    const plan = resolvePlan(data.value.plans, program.slots?.[index], program.profileId);
    return { program, index, plan };
  }
  return null;
}

export const mesoOf = (plan) => (plan ? activeMesoFor(myMesocycles.value, plan.id) : null);

// Começa o próximo treino: a semana do mesociclo ativo da ficha ou a ficha como está.
export function startNext(next) {
  if (!next?.plan) return null;
  const program = next.program ? { id: next.program.id, mode: next.program.mode, index: next.index, slots: [...next.program.slots] } : null;
  const meso = mesoOf(next.plan);
  return meso ? startMesoWeek(meso, { program }) : startPlan(next.plan, program);
}
