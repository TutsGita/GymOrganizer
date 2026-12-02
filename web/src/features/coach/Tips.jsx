// Uma dica do treinador: ícone pela severidade, título, texto, ação (quando houver) e "Dispensar".
import { data, myPlans } from "../../data/store.js";
import { open, openIn } from "../../app/router.js";
import { dismissCoachTip } from "../../app/actions.js";
import { Icon } from "../../ui/icons.jsx";
import { nextWorkout, startNext } from "../home/next.js";
import { tipAction, tipLook } from "./logic.js";
import { openPeriodize } from "./PeriodizeSheet.jsx";
import "./coach.css";

function run(act) {
  switch (act.type) {
    case "exercise": open("exercise", { id: act.id }); break;
    case "plan-edit": openIn("train", "plan-edit", { id: act.id }); break;
    case "periodize": {
      const plan = data.value.plans.find((p) => p.id === act.planId);
      if (plan) openPeriodize(plan); else openIn("train", "train");
      break;
    }
    case "start": startNext(nextWorkout()); break;
    case "create-plan": openIn("train", "plan-edit", {}); break;
    case "health": openIn("health", "health"); break;
    default: openIn("train", "train");
  }
}

export function TipItem({ tip, compact = false }) {
  const look = tipLook(tip);
  const next = nextWorkout();
  const act = tipAction(tip, { nextPlanId: next?.plan?.id || null, hasPlans: myPlans.value.length > 0 });
  return (
    <article class={`co-tip${compact ? " clamp" : ""}`}>
      <span class={`co-sev ${look.tone}`} aria-hidden="true"><Icon name={look.icon} /></span>
      <div>
        <h3><span class="co-sr">{look.label}: </span>{tip.title}</h3>
        <p>{tip.text}</p>
        <div class="co-acts">
          {act && <button type="button" class={`go${act.type === "health" ? " health" : ""}`} onClick={() => run(act)}>{act.label}</button>}
          <button type="button" class="later" aria-label={`Dispensar a dica ${tip.title}`} onClick={() => dismissCoachTip(tip.id)}>Dispensar</button>
        </div>
      </div>
    </article>
  );
}
