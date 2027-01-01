// Rotinas (planos do app legado): sequência A/B/C ou dias da semana.
export const WEEK_DAYS = ["Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado", "Domingo"];
export const slotLabel = (mode, index) => (mode === "weekly" ? WEEK_DAYS[index] : String.fromCharCode(65 + index));

export function nextSlot(program, now = Date.now()) {
  if (program.mode === "weekly") return (new Date(now).getDay() + 6) % 7;
  return Math.min(program.next || 0, Math.max(0, (program.slots?.length || 1) - 1));
}

// Fichas são por perfil: a rotina guarda o id original, e o outro perfil pode ter a cópia `<id>@<perfil>`.
export function resolvePlan(plans, planId, profileId) {
  if (!planId) return null;
  return plans.find((p) => p.id === `${planId}@${profileId}`) || plans.find((p) => p.id === planId && p.profileId === profileId)
    || plans.find((p) => p.id === planId) || null;
}

export function advanceProgram(program, link) {
  if (!program || program.mode !== "sequence" || !link) return program;
  if ((program.slots || []).join("|") !== (link.slots || []).join("|")) return program;
  return { ...program, next: (link.index + 1) % program.slots.length };
}
