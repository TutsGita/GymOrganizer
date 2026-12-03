// Metas com data: seção "Metas" (a frente B encaixa no Perfil), cartões da página do exercício e a página
// "goal-edit" (criar, editar e excluir). Regras em domain/goals.js.
//   <GoalsSection />                      lista as metas do perfil com progresso e previsão
//   <ExerciseGoals exerciseId={id} />     metas de um exercício (página do exercício)
//   open("goal-edit", { id? , kind?, exerciseId? })
import { useEffect, useState } from "preact/hooks";
import { activeProfileId, myGoals, myMeasurements, myPlans, mySessions, put, remove } from "../../data/store.js";
import { back, confirm, open, toast } from "../../app/router.js";
import { exerciseName } from "../../catalog/catalog.js";
import { newId } from "../../core/ids.js";
import { formatKg, fromKg, getDisplayUnit, num0, num1, parseDecimal, toKg } from "../../core/numbers.js";
import { formatDateBR, localDateOf } from "../../domain/calendar.js";
import { GOAL_KINDS, defaultDeadline, goalProgress, newlyDone, normalizeGoal, validateGoal } from "../../domain/goals.js";
import { Icon } from "../../ui/icons.jsx";
import { Empty, Field, Section, Seg, TopBar, fieldProps } from "../../ui/kit.jsx";
import "./goals.css";

const KIND_OPTIONS = [["lift", "Carga"], ["weight", "Peso"], ["reps", "Repetições"]];
const ctx = () => ({ sessions: mySessions.value, measurements: myMeasurements.value, now: Date.now() });

// Valor no formato da meta: carga na unidade de exibição (kg ou lb), peso corporal em kg, reps inteiras.
const valueText = (goal, value) => {
  if (value === null || value === undefined) return "—";
  if (goal.kind === "reps") return `${num0(value)} reps`;
  return goal.kind === "lift" ? formatKg(value) : `${num1(value)} kg`;
};

const titleOf = (goal) => (goal.kind === "weight" ? "Peso corporal" : exerciseName(goal.exerciseId));

// Marca `doneAt` nas metas que acabaram de ser atingidas (uma vez, ao abrir uma tela de metas).
export function useGoalSync() {
  useEffect(() => {
    for (const goal of newlyDone(myGoals.value, ctx())) put("goals", goal).catch(() => {});
  }, [mySessions.value, myMeasurements.value]);
}

function daysText(p) {
  if (p.done || p.daysLeft === null) return "";
  if (p.daysLeft < 0) return `prazo ${formatDateBR(p.goal.deadline)}`;
  if (p.daysLeft === 0) return "prazo hoje";
  return p.daysLeft === 1 ? "falta 1 dia" : `faltam ${p.daysLeft} dias`;
}

export function GoalItem({ progress: p, showName = true }) {
  const g = p.goal;
  const pct = Math.round(p.progress * 100);
  const tone = p.done ? "done" : p.status === "atrasada" || p.status === "vencida" ? "late" : "";
  return (
    <button type="button" class={`gl-item ${tone}`} onClick={() => open("goal-edit", { id: g.id })}>
      <span class="gl-top">
        <span class="gl-name">{showName ? titleOf(g) : GOAL_KINDS[g.kind]}</span>
        <span class="gl-target num">{valueText(g, p.target)}</span>
      </span>
      <span class="meter lg" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow={pct} aria-label={`${titleOf(g)}: ${pct}% da meta`}>
        <i style={`width:${Math.max(p.progress > 0 ? 3 : 0, pct)}%`} />
      </span>
      <span class="gl-meta small muted num">
        <span>{p.current === null ? "Sem registro ainda" : `Agora ${valueText(g, p.current)}`}{p.done ? "" : ` · até ${formatDateBR(g.deadline)}`}</span>
        <span>{p.done ? <><Icon name="check" size={16} /> Feita</> : daysText(p)}</span>
      </span>
      <span class={`gl-note small${tone === "late" ? " warn" : ""}`}>
        {tone === "late" && <Icon name="alert" size={16} />}{p.text}
      </span>
    </button>
  );
}

// Seção "Metas" do Perfil (frente B importa e posiciona).
export function GoalsSection() {
  useGoalSync();
  const list = myGoals.value.map((g) => goalProgress(g, ctx()));
  const open_ = list.filter((p) => !p.done);
  const done = list.filter((p) => p.done).sort((a, b) => (b.doneAt || 0) - (a.doneAt || 0)).slice(0, 3);
  return (
    <Section label="Metas" id="goals-title" end={list.length ? <button type="button" class="ghost" onClick={() => open("goal-edit", {})}>Nova meta</button> : undefined}>
      {list.length ? (
        <>
          {open_.length > 0 && <div class="group gl-list">{open_.map((p) => <GoalItem key={p.goal.id} progress={p} />)}</div>}
          {done.length > 0 && (
            <>
              <h3 class="label gl-sub">Atingidas</h3>
              <div class="group gl-list">{done.map((p) => <GoalItem key={p.goal.id} progress={p} />)}</div>
            </>
          )}
        </>
      ) : (
        <Empty mark={false} title="Nenhuma meta"
          text="Defina uma carga, um peso ou um número de repetições com data. O app mostra o progresso e quando você deve chegar lá."
          action={<button class="btn" type="button" onClick={() => open("goal-edit", {})}><Icon name="plus" /> Criar meta</button>} />
      )}
    </Section>
  );
}

// Metas do exercício, na página do exercício.
export function ExerciseGoals({ exerciseId, bodyweight = false }) {
  useGoalSync();
  const list = myGoals.value.filter((g) => g.exerciseId === exerciseId).map((g) => goalProgress(g, ctx()));
  const create = () => open("goal-edit", { kind: bodyweight ? "reps" : "lift", exerciseId });
  return (
    <Section label="Metas" id="ex-goals" end={list.length ? <button type="button" class="ghost" onClick={create}>Nova meta</button> : undefined}>
      {list.length
        ? <div class="group gl-list">{list.map((p) => <GoalItem key={p.goal.id} progress={p} showName={false} />)}</div>
        : <button type="button" class="co-note" onClick={create}>
          <span class="tile accent" aria-hidden="true"><Icon name="flame" /></span>
          <span class="grow"><span>Criar uma meta para este exercício</span><span class="small muted">{bodyweight ? "Ex.: 15 repetições numa série até o fim do mês." : "Ex.: 100 kg até março. O app mostra se você está no ritmo."}</span></span>
          <Icon name="right" class="chev" />
        </button>}
    </Section>
  );
}

// Exercícios que a pessoa usa (fichas e histórico), por nome.
function exerciseOptions(extra) {
  const ids = new Set(myPlans.value.flatMap((p) => (p.exercises || []).map((e) => e.id)));
  for (const s of mySessions.value) for (const r of s.records || []) ids.add(r.id);
  if (extra) ids.add(extra);
  return [...ids].filter(Boolean).map((id) => [id, exerciseName(id)]).sort((a, b) => a[1].localeCompare(b[1], "pt-BR"));
}

const FIELDS = ["kind", "exerciseId", "target", "deadline"];

export function GoalEditPage({ id, kind: kindParam, exerciseId: exParam }) {
  const existing = id ? myGoals.value.find((g) => g.id === id) : null;
  const unitLoad = getDisplayUnit();
  const toForm = (g) => ({
    kind: g.kind,
    exerciseId: g.exerciseId || "",
    target: g.target === undefined ? "" : String(g.kind === "lift" ? Math.round(fromKg(g.target) * 100) / 100 : g.target).replace(".", ","),
    deadline: g.deadline
  });
  const [form, setForm] = useState(() => (existing ? toForm(existing)
    : { kind: kindParam || "lift", exerciseId: exParam || "", target: "", deadline: defaultDeadline() }));
  const [shown, setShown] = useState(new Set());
  const [saving, setSaving] = useState(false);
  if (id && !existing) return <div class="view"><TopBar title="Meta" /><Empty title="Meta não encontrada" text="Ela foi excluída." action={<button class="btn" type="button" onClick={back}>Voltar</button>} /></div>;

  const parsed = parseDecimal(form.target);
  const targetKg = parsed === null ? form.target : form.kind === "lift" ? toKg(parsed) : parsed;
  const input = { ...form, id: existing?.id, target: targetKg };
  const { errors } = validateGoal(input);
  const err = (field) => (shown.has(field) ? errors[field] : undefined);
  const set = (field, value) => {
    setForm((f) => ({ ...f, [field]: value }));
    setShown((s) => { const next = new Set(s); next.delete(field); return next; });
  };
  const show = (field) => setShown((s) => new Set(s).add(field));
  const options = exerciseOptions(form.exerciseId);
  const current = form.kind && (form.kind === "weight" || form.exerciseId)
    ? goalProgress({ kind: form.kind, exerciseId: form.exerciseId, target: 1, deadline: form.deadline, createdAt: Date.now(), profileId: activeProfileId.value }, ctx()).current
    : null;

  const submit = async (event) => {
    event.preventDefault();
    const check = validateGoal(input);
    if (!check.valid) {
      setShown(new Set(Object.keys(check.errors)));
      const first = FIELDS.find((f) => check.errors[f]);
      const el = document.getElementById(`goal-${first}`);
      el?.focus?.(); el?.scrollIntoView?.({ block: "center" });
      return;
    }
    setSaving(true);
    try {
      const record = normalizeGoal(input, { id: newId("meta"), profileId: activeProfileId.value, previous: existing });
      await put("goals", record);
      back();
      toast(existing ? "Meta atualizada" : "Meta criada");
    } catch (error) { setSaving(false); toast("Não foi possível salvar: " + (error?.message || error)); }
  };

  const askDelete = () => confirm({
    title: `Excluir a meta "${titleOf(existing)}: ${valueText(existing, existing.target)}"?`,
    text: "O progresso continua nos treinos e pesagens; só a meta sai da lista.",
    action: "Excluir meta", danger: true,
    onConfirm: async () => {
      const before = existing;
      await remove("goals", existing.id);
      back();
      toast("Meta excluída", () => put("goals", before));
    }
  });

  return (
    <div class="view">
      <TopBar title={existing ? "Editar meta" : "Nova meta"} search={false} />
      <form class="form" noValidate onSubmit={submit}>
        <Field as="fieldset" id="goal-kind" label="Tipo de meta" error={err("kind")}>
          <Seg labelledby="goal-kind-label" value={form.kind} onChange={(v) => set("kind", v)} options={KIND_OPTIONS} />
        </Field>

        {form.kind !== "weight" && (
          <Field id="goal-exerciseId" label="Exercício" error={err("exerciseId")} hint={options.length ? undefined : "Adicione o exercício a uma ficha ou registre num treino primeiro."}>
            <select class="field-in" {...fieldProps("goal-exerciseId", err("exerciseId"), options.length ? undefined : "x")} value={form.exerciseId}
              onChange={(e) => set("exerciseId", e.currentTarget.value)} onBlur={() => show("exerciseId")}>
              <option value="">Escolha um exercício</option>
              {options.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
          </Field>
        )}

        <Field id="goal-target" label={form.kind === "reps" ? "Repetições numa série" : form.kind === "lift" ? `Carga (${unitLoad})` : "Peso corporal (kg)"} error={err("target")}
          hint={current !== null && current !== undefined ? `Hoje: ${form.kind === "reps" ? `${num0(current)} repetições` : form.kind === "lift" ? formatKg(current) : `${num1(current)} kg`}` : undefined}>
          <input class="field-in num" inputMode={form.kind === "reps" ? "numeric" : "decimal"} autoComplete="off" {...fieldProps("goal-target", err("target"), current !== null && current !== undefined ? "x" : undefined)}
            value={form.target} placeholder={form.kind === "reps" ? "Ex.: 15" : form.kind === "lift" ? "Ex.: 100" : "Ex.: 75"}
            onInput={(e) => set("target", e.currentTarget.value)} onBlur={() => show("target")} />
        </Field>

        <Field id="goal-deadline" label="Até quando" error={err("deadline")}>
          <input class="field-in num" type="date" min={existing ? undefined : localDateOf(Date.now())} {...fieldProps("goal-deadline", err("deadline"))} value={form.deadline}
            onInput={(e) => set("deadline", e.currentTarget.value)} onBlur={() => show("deadline")} />
        </Field>

        <p class="small muted">{form.kind === "lift" ? "Conta a maior carga numa série de trabalho, com pelo menos 1 repetição." : form.kind === "reps" ? "Conta a série com mais repetições, sem aquecimento." : "Conta a última pesagem."} A previsão segue a tendência das últimas 8 semanas.</p>

        <div class="form-actions">
          <button class="btn primary wide" type="submit" aria-busy={saving ? "true" : undefined}><Icon name="check" /> {saving ? "Salvando…" : existing ? "Salvar alterações" : "Criar meta"}</button>
          {existing && <button class="btn wide quiet-danger" type="button" onClick={askDelete}><Icon name="trash" /> Excluir meta</button>}
        </div>
      </form>
    </div>
  );
}
