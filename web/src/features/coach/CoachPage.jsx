// Página "Treinador": todas as dicas por tipo, as dispensadas e "Como funciona" com os limiares.
import { useEffect } from "preact/hooks";
import { myPlans, mySessions } from "../../data/store.js";
import { openIn } from "../../app/router.js";
import { pruneCoachDismissed, restoreCoachTips } from "../../app/actions.js";
import { COACH_THRESHOLDS as T, weeklySetsByMuscle } from "../../domain/coach.js";
import { getExercise } from "../../catalog/catalog.js";
import { num1, num2 } from "../../core/numbers.js";
import { Icon } from "../../ui/icons.jsx";
import { Section, TopBar } from "../../ui/kit.jsx";
import { nextWorkout, startNext } from "../home/next.js";
import { DISMISS_DAYS, groupTips } from "./logic.js";
import { allTips, clock, coachTips, refreshClock, sessionCount } from "./state.js";
import { MIN_SESSIONS } from "./CoachCard.jsx";
import { TipItem } from "./Tips.jsx";
import "./coach.css";

const pct = (ratio) => Math.round(ratio * 100);

// Limiares em linguagem simples, tirados de COACH_THRESHOLDS (mudou lá, muda aqui).
const HOW = [
  ["Carga", `Se você chegou ao topo da faixa de repetições da ficha em todas as séries nos ${T.load.sessions} últimos treinos de um exercício (o último há até ${T.load.maxAgeDays} dias), é hora de subir: 2 kg em halteres, 2,5 ou 5 kg em barra e máquina, nunca mais que 10% da carga. Vale a faixa da ficha que você treinou naquele dia; séries de aquecimento e drop não contam. Se você anotou RPE ${T.load.easyRpe} ou menos em todas as séries, basta um treino no topo. Com RPE ${num1(T.load.hardRpe)} ou mais em ${T.load.sessions} treinos seguidos, a carga fica onde está. Se a maioria das séries fica abaixo do mínimo da faixa por ${T.lowReps.sessions} treinos, sugere reduzir. Sem carga (peso do corpo): suba de ${T.load.bodyweightBase} até ${T.load.bodyweightTop} repetições e só então acrescente carga. Também avisa depois de ${T.inactivity.infoDays} dias sem treinar.`],
  ["Volume e frequência", `Conta as séries por semana de cada grupo muscular (média das últimas ${T.volume.days / 7} semanas; exercício em que o músculo só ajuda conta meia série). A faixa de referência é de ${T.volume.low} a ${T.volume.high} séries: abaixo, sugere acrescentar; acima, avisa que pode atrapalhar a recuperação. Se um grupo é treinado só 1 vez por semana, sugere dividir em 2 dias. Precisa de ${T.volume.minSessions} treinos no período.`],
  ["Recuperação", "Antes de começar, avisa quando o músculo principal da ficha ainda está fadigado segundo a recuperação estimada (volume e tempo desde o último treino)."],
  ["Equilíbrio", `Olha os últimos ${T.balance.days} dias, a partir de ${T.balance.minSets} séries. Avisa se as séries de empurrar passam de ${num1(T.balance.pushPullHigh)} vez as de puxar, ou se pernas e glúteos ficam com menos de ${pct(T.balance.minShare)}% do total. Com ${T.neglected.minSessions} treinos no período, aponta grupos sem nenhuma série.`],
  ["Força", `Com ${T.strength.minSessions} treinos de um exercício em ${T.strength.days / 7} semanas, mede a tendência do 1RM estimado: subir ${num1(T.strength.risePctWeek)}% por semana é alta; cair ${num1(Math.abs(T.strength.dropPctWeek))}% é queda. Se o melhor das últimas ${T.plateau.recentDays / 7} semanas não passa o anterior em mais de ${num1(T.plateau.minGainPct)}%, é platô.`],
  ["Peso e dieta", `Com ${T.weight.minPoints} pesagens cobrindo ${T.weight.minSpanDays} dias ou mais, compara a tendência com a sua meta: perder até ${num1(T.weight.losePctMax)}% do peso por semana, ganhar de ${num1(T.weight.gainPctMin)}% a ${num2(T.weight.gainPctMax)}%. Na proteína, avisa quando a média da semana fica abaixo de ${pct(T.protein.dropRatio)}% da média do mês, ou abaixo da sua meta (sem meta, ${num1(T.protein.referenceGPerKg)} g por kg).`],
  ["Recuperação e sono", `Com ${T.sleep.minNights} noites registradas na semana, avisa se ${T.sleep.shortNights} delas ficaram 1 hora ou mais abaixo da meta, ou se a nota média for ${num1(T.sleep.lowQuality)} ou menos. Sugere uma semana leve quando ${T.deload.stalled} exercícios principais param de evoluir.`],
  ["Saúde", `Lembretes com ${T.adherence.minExpected} doses ou mais em ${T.adherence.days} dias e menos de ${pct(T.adherence.low)}% marcadas. O treinador nunca sugere mudar a dose de um remédio.`]
];

function HowItWorks() {
  return (
    <section class="section" aria-labelledby="coach-how">
      <h2 class="label" id="coach-how">Como funciona</h2>
      <div class="card co-how">
        <p>Tudo é calculado no seu aparelho, sem internet: nenhum dado sai do celular. As dicas são estimativas para orientar o treino, não diagnóstico.</p>
        <dl>{HOW.map(([title, text]) => <div key={title}><dt>{title}</dt><dd>{text}</dd></div>)}</dl>
        <p class="small muted">Uma dica dispensada some por {DISMISS_DAYS} dias e volta se o motivo continuar.</p>
      </div>
    </section>
  );
}

function NoTips({ sessions }) {
  const next = nextWorkout();
  const few = sessions < MIN_SESSIONS;
  return (
    <div class="empty co-empty">
      <Icon name="spark" />
      <h2>{few ? "Treine algumas vezes para o treinador ter o que analisar" : "Nada para ajustar agora"}</h2>
      <p class="small">{few ? `Com ${MIN_SESSIONS} ou mais treinos registrados aparecem as dicas de carga, equilíbrio e força.` : "Seu treino, peso e sono estão dentro do esperado. Continue registrando."}</p>
      {few && (next?.plan
        ? <button type="button" class="btn primary" onClick={() => startNext(next)}><Icon name="play" /> Iniciar {next.plan.name}</button>
        : <button type="button" class="btn primary" onClick={() => openIn("train", myPlans.value.length ? "train" : "plan-edit", {})}>{myPlans.value.length ? "Escolher ficha" : "Criar ficha"}</button>)}
    </div>
  );
}

// Séries por semana de cada grupo, com a faixa de referência desenhada atrás do valor.
function WeeklyVolume() {
  const list = weeklySetsByMuscle(mySessions.value, { now: clock.value, lookup: getExercise }).filter((g) => g.sets > 0);
  if (!list.length) return null;
  const max = Math.max(T.volume.high + 6, ...list.map((g) => g.sets));
  const at = (v) => `${Math.min(100, (v / max) * 100)}%`;
  const word = { baixo: "abaixo da faixa", alto: "acima da faixa", ok: "na faixa" };
  return (
    <Section label="Séries por semana" id="coach-volume">
      <div class="co-vol">
        {list.map((g) => (
          <div class="co-vol-line" key={g.group}>
            <span class="nm">{g.name[0].toUpperCase() + g.name.slice(1)}</span>
            <span class="co-vol-track" aria-hidden="true">
              <span class="band" style={`left:${at(g.low)};width:calc(${at(g.high)} - ${at(g.low)})`} />
              <span class={`val ${g.status}`} style={`left:${at(g.sets)}`} />
            </span>
            <span class={`v ${g.status}`}>{num1(g.sets)}<span class="sr-only"> séries por semana, {word[g.status]}</span></span>
          </div>
        ))}
        <div class="co-vol-key small muted" aria-hidden="true"><span><i />Faixa de {T.volume.low} a {T.volume.high} séries</span></div>
      </div>
      <p class="small muted">Média das últimas {T.volume.days / 7} semanas. Exercício em que o músculo só ajuda conta meia série.</p>
    </Section>
  );
}

export function CoachPage() {
  useEffect(() => { refreshClock(); pruneCoachDismissed(); }, []);
  const tips = coachTips.value;
  const hidden = allTips.value.length - tips.length;
  const groups = groupTips(tips);
  return (
    <div class="view">
      <TopBar title="Treinador" />
      <p class="muted">Dicas a partir dos seus treinos, pesagens, sono e lembretes. As mais importantes aparecem primeiro.</p>
      {groups.length
        ? groups.map((group) => (
          <Section key={group.key} label={group.label}>
            <div class="co-tips">{group.tips.map((tip) => <TipItem key={tip.id} tip={tip} />)}</div>
          </Section>
        ))
        : <NoTips sessions={sessionCount.value} />}
      {hidden > 0 && (
        <div class="co-note">
          <span class="grow">
            <span>{hidden === 1 ? "1 dica dispensada" : `${hidden} dicas dispensadas`}</span>
            <span class="small muted">Voltam sozinhas em até {DISMISS_DAYS} dias.</span>
          </span>
          <button type="button" class="ghost end" onClick={restoreCoachTips}>Mostrar de novo</button>
        </div>
      )}
      <WeeklyVolume />
      <HowItWorks />
    </div>
  );
}
