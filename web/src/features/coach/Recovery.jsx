// Recuperação muscular estimada: faixa compacta da Início e página com o mapa e todos os grupos.
import { useEffect } from "preact/hooks";
import { myPlans } from "../../data/store.js";
import { open, openIn } from "../../app/router.js";
import { BASE_WINDOW_HOURS, RECOVERY_MODEL } from "../../domain/recovery.js";
import { BodyMap } from "../../ui/BodyMap.jsx";
import { Icon } from "../../ui/icons.jsx";
import { Section, TopBar } from "../../ui/kit.jsx";
import { nextWorkout, startNext } from "../home/next.js";
import { capitalize, lastTrainedText, mostFatigued, readyText, recoveryLevels } from "./logic.js";
import { clock, recovery, refreshClock, sessionCount } from "./state.js";
import "./coach.css";

// Rótulos no masculino ("grupo"), para combinar com "pronto em X h".
export const STATE_LABELS = { fresca: "Pronto para treinar", recuperando: "Recuperando", fadigada: "Fadigado" };
export const ESTIMATE_NOTE = "Estimativa baseada no volume e no tempo desde o treino.";

function Bar({ item }) {
  return <span class="meter health" data-state={item.state} aria-hidden="true"><i style={`width:${Math.max(2, item.recovery)}%`} /></span>;
}

// Faixa da Início: os 3 grupos mais fadigados e quando ficam prontos. Some sem nenhum treino registrado.
export function RecoveryStrip() {
  if (!sessionCount.value) return null;
  const now = clock.value;
  const top = mostFatigued(recovery.value, 3);
  return (
    <section class="section" aria-labelledby="rec-strip-title">
      <div class="section-head">
        <h2 class="label" id="rec-strip-title">Recuperação</h2>
        <button type="button" class="ghost health" onClick={() => open("recovery")}>Ver mapa</button>
      </div>
      <div class="co-rec">
        {top.length
          ? top.map((item) => (
            <div class="co-rec-line" key={item.muscle}>
              <span class="nm">{capitalize(item.name)}<span class="sr-only">: {item.recovery}% recuperado,</span></span>
              <Bar item={item} />
              <span class="when">{readyText(item, now)}</span>
            </div>
          ))
          : <div class="co-rec-all"><Icon name="battery" /><span>Todos os grupos prontos para treinar</span></div>}
      </div>
    </section>
  );
}

function Legend() {
  return (
    <div class="co-legend small muted" aria-hidden="true">
      <span><i style="background:var(--heat-1)" />Pronto</span>
      <span><i style="background:var(--heat-2)" />Recuperando</span>
      <span><i style="background:var(--heat-3)" />Fadigado</span>
    </div>
  );
}

function NoSessions() {
  const next = nextWorkout();
  return (
    <div class="empty co-empty health">
      <Icon name="battery" />
      <h2>Treine para ver a recuperação de cada músculo</h2>
      <p class="small">Depois do primeiro treino, o app estima quanto cada grupo já recuperou e quando fica pronto de novo.</p>
      {next?.plan
        ? <button type="button" class="btn primary" onClick={() => startNext(next)}><Icon name="play" /> Iniciar {next.plan.name}</button>
        : <button type="button" class="btn primary" onClick={() => openIn("train", myPlans.value.length ? "train" : "plan-edit", {})}>{myPlans.value.length ? "Escolher ficha" : "Criar ficha"}</button>}
    </div>
  );
}

const W = BASE_WINDOW_HOURS;

export function RecoveryPage() {
  useEffect(() => { refreshClock(); }, []);
  const now = clock.value;
  const list = recovery.value;
  const pending = list.filter((i) => i.state !== "fresca");
  const summary = pending.length
    ? `${pending.length === 1 ? "1 grupo ainda recuperando" : `${pending.length} grupos ainda recuperando`}: ${pending.slice(0, 3).map((i) => i.name).join(", ")}`
    : "Todos os grupos prontos para treinar";
  return (
    <div class="view">
      <TopBar title="Recuperação" />
      <p class="muted">{ESTIMATE_NOTE}</p>
      {!sessionCount.value ? <NoSessions /> : (
        <>
          <div class="card co-map">
            <p class="small muted">{summary}</p>
            <BodyMap levels={recoveryLevels(list)} summary={`Mapa de recuperação. ${summary}.`} />
            <Legend />
          </div>
          <Section label="Grupos musculares">
            <div class="group">
              {list.map((item) => (
                <div class="co-mus" key={item.muscle}>
                  <span>{capitalize(item.name)}</span>
                  <span class="pct">{item.recovery}%</span>
                  <Bar item={item} />
                  <span class="st">
                    <span class={`co-state ${item.state}`}>{STATE_LABELS[item.state]}</span>
                    {item.state !== "fresca" && ` · ${readyText(item, now)}`}
                    {item.lastAt && ` · ${lastTrainedText(item, now)}`}
                  </span>
                </div>
              ))}
            </div>
          </Section>
          <Section label="Como é calculado">
            <div class="card co-how">
              <p class="small muted">Cada série conta inteira para os músculos principais e pela metade para os secundários, e pesa mais quando foi perto do seu limite. Músculos grandes levam cerca de {W.grande} h para recuperar, ombros e trapézio {W["médio"]} h, bíceps e tríceps {W.pequeno} h, e antebraço, panturrilha e abdômen {W["rápido"]} h. Mais volume alonga esse tempo.</p>
              <p class="small muted">Pronto = {RECOVERY_MODEL.readyAt}% ou mais. Sono, alimentação, idade e dor mudam a recuperação real: se algo doer, descanse.</p>
            </div>
          </Section>
        </>
      )}
    </div>
  );
}
