// Assistente "Periodizar": alcance (só esta ficha ou a rotina inteira), modelo, semanas (4 a 8, a última é
// deload) e RPE opcional. Gera o mesociclo com generateMesocycle e grava em `mesocycles`. As fichas não mudam.
// openPeriodize(ficha) ou openPeriodize(rotina): a rotina já abre com "Rotina inteira".
import { useState } from "preact/hooks";
import { activeProfileId, data, myPrograms, mySessions } from "../../data/store.js";
import { open, openSheet, toast } from "../../app/router.js";
import { createMesocycle } from "../../app/actions.js";
import { getExercise } from "../../catalog/catalog.js";
import { MESO_LIMITS, describeWeek, generateMesocycle, programPlans } from "../../domain/periodization.js";
import { Seg } from "../../ui/kit.jsx";
import { Icon } from "../../ui/icons.jsx";
import { MODEL_OPTIONS } from "./logic.js";
import "./coach.css";

const WEEKS = Array.from({ length: MESO_LIMITS.maxWeeks - MESO_LIMITS.minWeeks + 1 }, (_, i) => MESO_LIMITS.minWeeks + i);

// Fases seguidas agrupadas: "Semanas 1–3 · Acumulação".
function phaseRuns(weekPlan) {
  const runs = [];
  for (const week of weekPlan) {
    const last = runs.at(-1);
    if (last && last.phase === week.phase) last.to = week.week;
    else runs.push({ phase: week.phase, label: week.label, from: week.week, to: week.week });
  }
  return runs;
}

function Preview({ plan, model, weeks, useRpe }) {
  let meso;
  try {
    meso = generateMesocycle(plan, { model, weeks, useRpe, sessions: mySessions.value, plans: data.value.plans, lookup: getExercise, profileId: activeProfileId.value, now: Date.now(), id: "previa" });
  } catch {
    return null;
  }
  // Sem 1RM de referência e sem ser de peso corporal: o alvo sai só em repetições.
  const noLoad = meso.exercises.filter((e) => !e.base1rm && getExercise(e.exerciseId)?.equipment !== "body only").length;
  const first = describeWeek(meso, 1).split(" · ").slice(1).join(" · ");
  return (
    <div class="card">
      <div class="co-phases">
        <ul aria-label="Fases">
          {phaseRuns(meso.weekPlan).map((run) => (
            <li key={run.from} class="small">
              <span class="muted num">{run.from === run.to ? `Semana ${run.from}` : `Semanas ${run.from}–${run.to}`}</span>
              <span>{run.label}</span>
            </li>
          ))}
        </ul>
      </div>
      <p class="small muted">Semana 1: {first}.</p>
      {noLoad > 0 && <p class="small muted">{noLoad === 1 ? "1 exercício não tem" : `${noLoad} exercícios não têm`} histórico nem carga na ficha: o alvo fica só em repetições.</p>}
    </div>
  );
}

// Rotina do perfil que usa esta ficha (a primeira, na ordem das rotinas).
const programOf = (plan) => myPrograms.value.find((program) => programPlans(program, data.value.plans, activeProfileId.value).some((p) => p.id === plan.id)) || null;

function PeriodizeSheet({ plan: given, close }) {
  const givenIsProgram = Array.isArray(given.slots);
  const program = givenIsProgram ? given : programOf(given);
  const [scope, setScope] = useState(givenIsProgram ? "program" : "plan");
  const [model, setModel] = useState("linear");
  const [weeks, setWeeks] = useState(5);
  const [useRpe, setUseRpe] = useState(false);
  const [busy, setBusy] = useState(false);
  const plan = scope === "program" && program ? program : given;
  const parts = scope === "program" && program ? programPlans(program, data.value.plans, activeProfileId.value) : null;
  const empty = parts ? !parts.some((p) => p.exercises?.length) : !plan.exercises?.length;

  const create = async () => {
    setBusy(true);
    try {
      const meso = await createMesocycle(plan, { model, weeks, useRpe });
      close();
      open("mesocycle", { id: meso.id });
      toast("Mesociclo criado");
    } catch (error) {
      toast(error?.message || "Não foi possível criar o mesociclo.");
      setBusy(false);
    }
  };

  return (
    <div class="section" style="gap:var(--s5)">
      {program && !givenIsProgram && (
        <div class="section">
          <h3 class="label" id="meso-scope">O que periodizar</h3>
          <Seg labelledby="meso-scope" value={scope} onChange={setScope} options={[["plan", "Só esta ficha"], ["program", "Rotina inteira"]]} />
        </div>
      )}
      {parts
        ? <p class="small muted">As fichas de <strong>{program.name}</strong> ({parts.map((p) => p.name).join(", ")}) avançam de semana e entram no deload juntas. As fichas originais não mudam.</p>
        : <p class="small muted">Divide as próximas semanas de <strong>{plan.name}</strong> em fases, com alvos de séries, repetições e carga. A ficha original não muda.</p>}

      <div class="section" role="radiogroup" aria-labelledby="meso-model">
        <h3 class="label" id="meso-model">Modelo</h3>
        <div class="co-opts">
          {MODEL_OPTIONS.map((option) => (
            <button type="button" role="radio" key={option.key} class="co-opt" aria-checked={model === option.key} onClick={() => setModel(option.key)}>
              <span class="co-radio" aria-hidden="true" />
              <span><span class="t">{option.label}</span><span class="d">{option.text}</span></span>
            </button>
          ))}
        </div>
      </div>

      <div class="section" role="radiogroup" aria-labelledby="meso-weeks">
        <h3 class="label" id="meso-weeks">Semanas</h3>
        <div class="chips co-chips">
          {WEEKS.map((n) => <button type="button" role="radio" class="chip num" key={n} aria-checked={weeks === n} aria-label={`${n} semanas`} onClick={() => setWeeks(n)}>{n}</button>)}
        </div>
        <p class="small muted">A última semana é de deload: metade das séries e cargas leves para recuperar.</p>
      </div>

      <button type="button" role="switch" aria-checked={useRpe} class="switch-row co-switch-row" onClick={() => setUseRpe(!useRpe)}>
        <span class="grow"><span>Mostrar RPE</span><span class="small muted">Esforço alvo de 1 a 10. RPE 8 = sobram 2 repetições.</span></span>
        <span class="switch" aria-hidden="true" aria-checked={useRpe} />
      </button>

      {!empty && <Preview plan={plan} model={model} weeks={weeks} useRpe={useRpe} />}
      {empty && <p class="small muted">{parts ? "Adicione exercícios às fichas da rotina antes de periodizar." : "Adicione exercícios à ficha antes de periodizar."}</p>}

      <button type="button" class="btn primary wide" disabled={empty || busy} aria-busy={busy} onClick={create}>
        <Icon name="cycle" /> {busy ? "Criando…" : `Criar mesociclo de ${weeks} semanas`}
      </button>
    </div>
  );
}

export const openPeriodize = (plan) => openSheet((close) => <PeriodizeSheet plan={plan} close={close} />, Array.isArray(plan?.slots) ? "Periodizar rotina" : "Periodizar");
