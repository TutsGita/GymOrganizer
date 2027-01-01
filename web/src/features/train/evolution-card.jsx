// Cartão da tela inicial: o exercício que mais evoluiu. Sem evolução de verdade, não ocupa espaço.
import { open } from "../../app/router.js";
import { exerciseName } from "../../catalog/catalog.js";
import { formatKg, num0, plural } from "../../core/numbers.js";
import { bestEvolution, blockChart } from "../../domain/evolution.js";
import "./evolution-card.css";

const ROWS = 8;

export function BlockChart({ points }) {
  const levels = blockChart(points, { rows: ROWS });
  return (
    <span class="blocks" aria-hidden="true">
      {levels.map((level, column) => (
        <span class="blocks-col" key={column}>
          {Array.from({ length: ROWS }, (_, i) => ROWS - i).map((row) => <i key={row} class={row <= level ? "on" : ""} />)}
        </span>
      ))}
    </span>
  );
}

export function EvolutionCard({ sessions, now, prefer }) {
  const evolution = bestEvolution(sessions, { now, prefer });
  if (!evolution) return null;
  const weight = evolution.kind === "best1rm";
  const name = exerciseName(evolution.exerciseId);
  const gain = weight ? formatKg(evolution.delta) : plural(evolution.delta, "repetição", "repetições");
  const current = weight ? formatKg(evolution.to) : num0(evolution.to);
  return (
    <button type="button" class="evo-card" onClick={() => open("exercise", { id: evolution.exerciseId })}>
      <span class="evo-head">
        <strong class="evo-gain">+{gain}</strong>
        <strong class="evo-now">{current}</strong>
        <span class="small muted">{name}, em {plural(evolution.weeks, "semana", "semanas")}</span>
        <span class="small muted evo-unit">{weight ? "1RM estimado" : "na melhor série"}</span>
      </span>
      <BlockChart points={evolution.points} />
    </button>
  );
}
