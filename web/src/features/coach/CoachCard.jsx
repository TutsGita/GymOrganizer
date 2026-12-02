// Cartão "Treinador" da Início: as 3 dicas mais importantes (a ordem do analyze já é por severidade).
import { open } from "../../app/router.js";
import { Icon } from "../../ui/icons.jsx";
import { coachTips, sessionCount } from "./state.js";
import { TipItem } from "./Tips.jsx";
import "./coach.css";

const SHOWN = 3;
export const MIN_SESSIONS = 3;

// Sem dicas: explica o que falta (poucos treinos) ou confirma que está tudo no rumo.
export function CoachQuiet({ sessions }) {
  const few = sessions < MIN_SESSIONS;
  return (
    <button type="button" class="co-note" onClick={() => open("coach")}>
      <span class="tile accent" aria-hidden="true"><Icon name="spark" /></span>
      <span class="grow">
        <span>{few ? "Treine algumas vezes para o treinador ter o que analisar" : "Nada para ajustar agora"}</span>
        <span class="small muted">{few ? "Com 3 ou mais treinos, ele sugere carga, equilíbrio e descanso." : "Você recebe uma dica quando a carga, o equilíbrio ou a recuperação pedirem mudança."}</span>
      </span>
      <Icon name="right" class="chev" />
    </button>
  );
}

export function CoachCard() {
  const tips = coachTips.value;
  const shown = tips.slice(0, SHOWN);
  return (
    <section class="section" aria-labelledby="coach-card-title">
      <div class="section-head co-head">
        <h2 class="label" id="coach-card-title">Treinador</h2>
        {shown.length > 0 && <button type="button" class="ghost" onClick={() => open("coach")}>{tips.length > SHOWN ? `Ver todas (${tips.length})` : "Ver detalhes"}</button>}
      </div>
      {shown.length
        ? <div class="co-tips">{shown.map((tip) => <TipItem key={tip.id} tip={tip} compact />)}</div>
        : <CoachQuiet sessions={sessionCount.value} />}
    </section>
  );
}
