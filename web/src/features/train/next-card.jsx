// Topo da aba Treinar: a semana em blocos, o próximo treino com a foto do primeiro exercício e a dica do treinador.
import { data, myPlans } from "../../data/store.js";
import { open } from "../../app/router.js";
import { Icon } from "../../ui/icons.jsx";
import { duration, fromKey, relativeDay } from "../../core/dates.js";
import { plural } from "../../core/numbers.js";
import { slotLabel } from "../../domain/programs.js";
import { sessionTime, sortDesc, weekDots } from "../../domain/stats.js";
import { catalogVersion, exerciseClip, exerciseName, exercisePhoto, getExercise } from "../../catalog/catalog.js";
import { CoachQuiet } from "../coach/CoachCard.jsx";
import { TipItem } from "../coach/Tips.jsx";
import { FatigueNote } from "../coach/FatigueNote.jsx";
import { capitalize, readyText } from "../coach/logic.js";
import { activeMesocycles, clock, coachTips, fatigueFor, recovery, sessionCount } from "../coach/state.js";
import { mesoOf, startNext } from "../home/next.js";
import { TemplateChips } from "../home/start.jsx";
import "../coach/coach.css";

const LETTERS = ["S", "T", "Q", "Q", "S", "S", "D"];
const DAY_NAMES = ["segunda", "terça", "quarta", "quinta", "sexta", "sábado", "domingo"];

// Última sessão da ficha (pelo planId gravado ou pelo nome, para sessões antigas).
const lastOf = (sessions, plan) => sortDesc(sessions).find((s) => s.planId === plan.id || s.name === plan.name);

// "Peito sem fadiga · Costas sem fadiga em 18 h": os grupos principais da ficha, os menos recuperados primeiro.
function recoveryLine(plan, now) {
  const list = recovery.value || [];
  const muscles = new Set(plan.exercises.flatMap((e) => getExercise(e.id)?.primaryMuscles || []));
  const mine = list.filter((item) => muscles.has(item.muscle) || muscles.has(item.name));
  const pick = (mine.length ? mine : list.filter((i) => i.state !== "fresca")).slice(0, 2);
  if (!pick.length) return null;
  return pick.map((item) => `${capitalize(item.name)} ${readyText(item, now)}`).join(" · ");
}

export function WeekStrip({ sessions, now, goal }) {
  const dots = weekDots(sessions, now);
  const trained = dots.filter((d) => d.trained).length;
  return (
    <div class="wks">
      <div class="wks-days">
        {dots.map((d, i) => (
          <button type="button" key={d.key} class={`wks-d${d.today ? " today" : ""}${d.trained ? " on" : ""}`} onClick={() => open("day", { day: d.key })}
            aria-label={`${capitalize(DAY_NAMES[i])}, dia ${fromKey(d.key).getDate()}${d.today ? ", hoje" : ""}${d.trained ? ", treinou" : ""}`}>
            <span class="wks-c num" aria-hidden="true">{d.trained ? <Icon name="check" size={18} /> : fromKey(d.key).getDate()}</span>
            <span class="small muted" aria-hidden="true">{LETTERS[i]}</span>
          </button>
        ))}
      </div>
      <p class="small muted num">{trained >= goal ? `Meta da semana batida: ${trained} de ${goal} treinos` : `${trained} de ${goal} treinos nesta semana`}</p>
    </div>
  );
}

export function NextCard({ next, sessions, now }) {
  catalogVersion.value; // fotos, nomes e músculos chegam depois do catálogo
  // Sem rotina, mas com mesociclo ativo: o próximo treino é a ficha periodizada.
  const lone = !next?.plan && activeMesocycles.value[0];
  const plan = next?.plan || (lone && data.value.plans.find((p) => p.id === lone.planId)) || null;
  if (!plan) {
    if (myPlans.value.length) return null; // as fichas aparecem logo abaixo
    return (
      <section class="next-card" aria-labelledby="next-title">
        <div class="next-body">
          <h2 id="next-title">Monte sua primeira ficha</h2>
          <p class="small muted">Comece por um modelo pronto ou escolha você mesmo os exercícios, as séries e as cargas.</p>
          <TemplateChips />
          <button class="btn primary wide" type="button" onClick={() => open("plan-edit", {})}><Icon name="plus" /> Criar ficha do zero</button>
        </div>
      </section>
    );
  }
  const meso = mesoOf(plan);
  const week = meso?.weekPlan?.[meso.currentWeek - 1];
  const last = lastOf(sessions, plan);
  const tired = sessionCount.value > 0 && Boolean(fatigueFor(plan));
  const rec = sessionCount.value > 0 && !tired ? recoveryLine(plan, clock.value) : null;
  // Foto inteira de um exercício só; as que vieram de vídeo têm o formato do cartão.
  const cover = plan.exercises.find((e) => exerciseClip(e.id)) || plan.exercises.find((e) => exercisePhoto(e.id));
  const names = plan.exercises.map((e) => exerciseName(e.id));
  return (
    <section class="next-card" aria-labelledby="next-title">
      <button type="button" class="next-open" onClick={() => open("plan", { id: plan.id })}>
        {cover && <img class={`next-photo${exerciseClip(cover.id) ? "" : " whole"}`} src={exercisePhoto(cover.id)} alt="" />}
        <span class="next-text">
          <h2 id="next-title">{plan.name}</h2>
          <span class="small muted">{next?.program ? `Próximo de ${next.program.name}, ${next.program.mode === "weekly" ? slotLabel(next.program.mode, next.index).toLowerCase() : `treino ${slotLabel(next.program.mode, next.index)}`}` : "Próximo do mesociclo"}</span>
          <span class="small muted">{plural(plan.exercises.length, "exercício", "exercícios")}{last ? `. Última vez ${relativeDay(sessionTime(last), now).toLowerCase()}${last.seconds ? `, em ${duration(last.seconds)}` : ""}` : ". Ainda não feito"}</span>
          {names.length > 0 && <span class="small next-names">{names.join(", ")}</span>}
        </span>
      </button>
      <div class="next-body">
        {meso && (
          <button type="button" class="co-meso-line" style="min-height:44px" onClick={() => open("mesocycle", { id: meso.id })}>
            <Icon name="cycle" /><span><strong>Semana {meso.currentWeek} de {meso.weeks}</strong>{week ? ` · ${week.label}` : ""}</span><Icon name="right" class="chev" />
          </button>
        )}
        {tired && <FatigueNote plan={plan} />}
        {rec && (
          <button type="button" class="next-rec" onClick={() => open("recovery")} aria-label={`Recuperação: ${rec}. Ver mapa`}>
            <Icon name="battery" /><span class="grow small">{rec}</span><Icon name="right" class="chev" />
          </button>
        )}
        <button class="btn primary wide" type="button" onClick={() => startNext(next?.plan ? next : { plan, program: null })}><Icon name="play" /> {meso ? `Iniciar semana ${meso.currentWeek}` : "Iniciar treino"}</button>
      </div>
    </section>
  );
}

// Treinador enxuto: a dica mais importante e o atalho para as outras.
export function CoachMini() {
  const tips = coachTips.value;
  const top = tips[0];
  return (
    <section class="section" aria-labelledby="coach-mini-title">
      <div class="section-head">
        <h2 class="label" id="coach-mini-title">Treinador</h2>
        {top && <button type="button" class="ghost" onClick={() => open("coach")}>{tips.length > 1 ? `Ver todas (${tips.length})` : "Ver detalhes"}</button>}
      </div>
      {top ? <div class="group co-tips"><TipItem tip={top} compact /></div> : <CoachQuiet sessions={sessionCount.value} />}
    </section>
  );
}
