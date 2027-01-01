// Resposta ao toque (Ajustes > Resposta ao toque): animação e vibração ao concluir série e no fim do descanso. Vem ligada.
import { settings } from "../data/store.js";

export const feedbackOn = () => settings.value.feedback !== false;

export function vibrate(pattern) {
  if (!feedbackOn()) return;
  try { navigator.vibrate?.(pattern); } catch { /* aparelho sem vibração */ }
}
