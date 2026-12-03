// Aviso do cartão "Próximo treino": músculo principal da ficha ainda fadigado (recuperação estimada).
// Uso (frente B, Início): <FatigueNote plan={plan} />. Não mostra nada quando está tudo recuperado.
import { open } from "../../app/router.js";
import { Icon } from "../../ui/icons.jsx";
import { fatigueFor } from "./state.js";
import "./coach.css";

export function FatigueNote({ plan }) {
  const warning = fatigueFor(plan);
  if (!warning) return null;
  return (
    <button type="button" class="co-fatigue" onClick={() => open("recovery")}>
      <Icon name="alert" />
      <span class="grow"><span class="sr-only">Atenção: </span>{warning.text}</span>
      <Icon name="right" class="chev" />
    </button>
  );
}
