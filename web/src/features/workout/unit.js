// Unidade de carga escolhida nos Ajustes (settings.unit: "kg" | "lb"). Tudo continua gravado em kg;
// a conversão fica em core/numbers.js (formatKg, fromKg, toKg, loadNumber, formatLoad), que usa a unidade
// de exibição mantida aqui em dia com o ajuste. A frente B usa setUnit() no seletor da página de Ajustes.
import { effect } from "@preact/signals";
import { setSetting, settings } from "../../data/store.js";
import { normalizeUnit, setDisplayUnit } from "../../core/numbers.js";

export const UNIT_OPTIONS = [["kg", "Quilos (kg)"], ["lb", "Libras (lb)"]];
// Ler em render (assina o sinal: a tela redesenha quando a unidade muda).
export const currentUnit = () => {
  const unit = normalizeUnit(settings.value.unit);
  setDisplayUnit(unit);
  return unit;
};
export const setUnit = (unit) => setSetting("unit", normalizeUnit(unit));

effect(() => { setDisplayUnit(settings.value.unit); });
