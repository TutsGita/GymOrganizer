// Página "Importar ficha" (rota plan-import): pré-visualização da ficha recebida de outro app.
import { useEffect, useState } from "preact/hooks";
import { Empty, GridMark, Row, Section, Thumb, Tile, TopBar } from "../../ui/kit.jsx";
import { Icon } from "../../ui/icons.jsx";
import { back, toast } from "../../app/router.js";
import { data } from "../../data/store.js";
import { catalogState, loadCatalog } from "../../catalog/catalog.js";
import { plural } from "../../core/numbers.js";
import { importPlanFile, incomingPlan, resolveExercise } from "./plan-files.js";
import "./import.css";

function repsText(row) {
  const reps = row.repsMin !== undefined ? `${row.repsMin}–${row.repsMax}` : String(row.reps);
  return `${row.sets} × ${reps}${row.weight ? ` · ${String(row.weight).replace(".", ",")} kg` : ""}${row.rest ? ` · ${row.rest} s` : ""}`;
}

export function PlanImportPage() {
  const pending = incomingPlan.value;
  const [busy, setBusy] = useState(false);
  useEffect(() => { loadCatalog(data.value?.customExercises || []).catch(() => {}); }, []);

  if (!pending) {
    return (
      <div class="view">
        <TopBar title="Importar ficha" search={false} />
        <Empty title="Nenhuma ficha para importar" text="Abra um arquivo .gymplan.json ou compartilhe com o Gym Organizer para ver a ficha aqui." />
      </div>
    );
  }
  if (catalogState.value !== "ready" && catalogState.value !== "error") {
    return <div class="view boot" aria-busy="true"><GridMark size={44} busy /><p class="muted">Conferindo os exercícios…</p></div>;
  }

  const { file } = pending;
  const rows = file.plans.map((plan) => ({ plan, items: plan.exercises.map((row) => ({ row, resolved: resolveExercise(row) })) }));
  const newCount = new Set(rows.flatMap((r) => r.items.filter((i) => i.resolved.status === "new").map((i) => i.resolved.name))).size;

  const confirmImport = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const result = await importPlanFile(file);
      incomingPlan.value = null;
      toast(result.plans === 1 ? "Ficha importada" : `${result.plans} fichas importadas`);
      back();
    } catch (error) {
      console.warn("importar ficha", error);
      toast("Não foi possível importar a ficha.");
      setBusy(false);
    }
  };

  return (
    <div class="view">
      <TopBar title="Importar ficha" search={false} />
      <p class="muted small ib-lead">
        {file.program ? `Rotina "${file.program.name}" com ${plural(file.plans.length, "ficha", "fichas")}.` : `${plural(file.plans.length, "ficha", "fichas")} para adicionar.`}
        {" "}Nada do que você já tem muda.
        {newCount > 0 && ` ${plural(newCount, "exercício não está", "exercícios não estão")} no catálogo e ${newCount === 1 ? "vai ser criado" : "vão ser criados"} como exercício próprio.`}
      </p>
      {rows.map(({ plan, items }, index) => (
        <Section key={index} label={plan.name} id={`pi-${index}`}>
          {plan.note && <p class="small muted ib-help">{plan.note}</p>}
          <ul class="group" role="list">
            {items.map(({ row, resolved }, i) => (
              <li key={i}>
                <Row lead={resolved.id ? <Thumb id={resolved.id} /> : <Tile icon="dumbbell" />} title={resolved.name}
                  meta={`${repsText(row)}${resolved.status === "new" ? " · novo exercício próprio" : ""}${row.group ? ` · bi-set ${row.group}` : ""}`} chevron={false} />
              </li>
            ))}
          </ul>
        </Section>
      ))}
      <div class="ib-actions">
        <button class="btn primary wide" type="button" disabled={busy} onClick={confirmImport}>
          <Icon name="check" /> {file.plans.length === 1 ? "Importar ficha" : `Importar ${file.plans.length} fichas`}
        </button>
        <button class="btn wide" type="button" onClick={() => { incomingPlan.value = null; back(); }}>Descartar</button>
      </div>
    </div>
  );
}
