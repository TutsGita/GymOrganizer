import { useState } from "preact/hooks";
import { num0, num1 } from "../core/numbers.js";
import { shortDate } from "../core/dates.js";

const W = 340;
const niceStep = (raw) => { const mag = 10 ** Math.floor(Math.log10(raw || 1)); return [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw) || mag * 10; };

// Gráfico de linha de uma série: linha de 2 px, ponto no último valor e no recorde, guia ao tocar.
export function LineChart({ points, unit = "kg", fmt = num1, height = 170, recordIndex = -1, empty = "Registre mais sessões para ver o gráfico." }) {
  const [hover, setHover] = useState(null);
  if (points.length < 2) return <p class="small muted">{empty}</p>;
  const H = height, L = 38, R = 10, T = 14, B = 22;
  const xs = points.map((p) => p.x), ys = points.map((p) => p.y);
  const x0 = Math.min(...xs), x1 = Math.max(...xs);
  let y0 = Math.min(...ys), y1 = Math.max(...ys);
  const pad = (y1 - y0) * 0.15 || 1; y0 -= pad; y1 += pad;
  const step = niceStep((y1 - y0) / 3);
  const ticks = []; for (let t = Math.ceil(y0 / step) * step; t <= y1; t += step) ticks.push(+t.toFixed(6));
  const X = (x) => L + ((x - x0) / (x1 - x0 || 1)) * (W - L - R);
  const Y = (y) => T + (1 - (y - y0) / (y1 - y0)) * (H - T - B);
  const d = points.map((p, i) => `${i ? "L" : "M"}${X(p.x).toFixed(1)},${Y(p.y).toFixed(1)}`).join("");
  const area = `${d}L${X(x1).toFixed(1)},${H - B}L${X(x0).toFixed(1)},${H - B}Z`;
  const last = points.at(-1);
  const pick = (event) => {
    const rect = event.currentTarget.ownerSVGElement.getBoundingClientRect();
    const sx = ((event.clientX - rect.left) * W) / rect.width;
    let best = points[0];
    for (const p of points) if (Math.abs(X(p.x) - sx) < Math.abs(X(best.x) - sx)) best = p;
    setHover({ p: best, w: rect.width });
  };
  return (
    <div class="chart">
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Gráfico com ${points.length} pontos, último ${fmt(last.y)} ${unit}`}>
        {ticks.map((t) => <g key={t}><line class="grid" x1={L} x2={W - R} y1={Y(t)} y2={Y(t)} /><text class="axis" x={L - 6} y={Y(t) + 4} text-anchor="end">{fmt(t)}</text></g>)}
        {[x0, (x0 + x1) / 2, x1].map((t, i) => <text key={i} class="axis" x={X(t)} y={H - 6} text-anchor={["start", "middle", "end"][i]}>{shortDate(t)}</text>)}
        <path class="area" d={area} /><path class="ln" d={d} />
        {recordIndex >= 0 && <circle class="pt rec" cx={X(points[recordIndex].x)} cy={Y(points[recordIndex].y)} r="4.5" />}
        <circle class="pt" cx={X(last.x)} cy={Y(last.y)} r="4.5" />
        {hover && <g><line class="guide" x1={X(hover.p.x)} x2={X(hover.p.x)} y1={T} y2={H - B} /><circle class="pt" cx={X(hover.p.x)} cy={Y(hover.p.y)} r="4.5" /></g>}
        <rect x={L} y="0" width={W - L - R} height={H} fill="transparent" onPointerMove={pick} onPointerDown={pick} onPointerLeave={() => setHover(null)} />
      </svg>
      {hover && <div class="tip" style={`left:${Math.min(Math.max((X(hover.p.x) / W) * hover.w, 60), hover.w - 60)}px;top:${(Y(hover.p.y) / W) * hover.w - 8}px`}><b>{fmt(hover.p.y)} {unit}</b> · {shortDate(hover.p.x)}</div>}
    </div>
  );
}

// Barras (volume semanal, horas de sono). Com `dimLast`, a última barra fica mais clara porque o período
// ainda está em andamento. `goal` desenha uma guia tracejada; `tone` "health" pinta de verde-água.
export function BarChart({ bars, unit = "kg", fmt = num0, height = 150, tone = "", dimLast = true, goal = null, label = "Gráfico de barras" }) {
  const [hover, setHover] = useState(null);
  const H = height, L = 40, R = 4, T = 10, B = 22;
  const max = Math.max(...bars.map((b) => b.y), goal ? goal * 1.1 : 0, 1);
  const step = niceStep(max / 3);
  const ticks = []; for (let t = 0; t <= max + 1e-6; t += step) ticks.push(t);
  const top = Math.max(max, ticks.at(-1));
  const bw = (W - L - R) / bars.length;
  const Y = (y) => T + (1 - y / top) * (H - T - B);
  const pick = (event) => {
    const rect = event.currentTarget.ownerSVGElement.getBoundingClientRect();
    const sx = ((event.clientX - rect.left) * W) / rect.width;
    setHover({ i: Math.min(bars.length - 1, Math.max(0, Math.floor((sx - L) / bw))), w: rect.width });
  };
  return (
    <div class={`chart ${tone}`}>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={label}>
        {ticks.map((t) => <g key={t}><line class="grid" x1={L} x2={W - R} y1={Y(t)} y2={Y(t)} /><text class="axis" x={L - 6} y={Y(t) + 4} text-anchor="end">{t >= 1000 ? `${num0(t / 1000)} mil` : num0(t)}</text></g>)}
        {bars.map((b, i) => {
          const x = L + i * bw + 1, w = bw - 2, y = Y(b.y), hh = H - B - y, r = Math.min(4, w / 2, hh);
          return (
            <g key={i}>
              {hh > 0 && <path class={`bar${dimLast && i === bars.length - 1 ? " dim" : ""}${goal && b.y < goal ? " under" : ""}`} d={`M${x},${H - B}V${y + r}Q${x},${y} ${x + r},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${H - B}Z`} />}
              {i % 2 === bars.length % 2 ? null : <text class="axis" x={x + w / 2} y={H - 6} text-anchor="middle">{b.label}</text>}
            </g>
          );
        })}
        {goal && <g><line class="goal" x1={L} x2={W - R} y1={Y(goal)} y2={Y(goal)} /><text class="axis goal-text" x={W - R} y={Y(goal) - 5} text-anchor="end">meta {fmt(goal)} {unit}</text></g>}
        <rect x={L} y="0" width={W - L - R} height={H} fill="transparent" onPointerMove={pick} onPointerDown={pick} onPointerLeave={() => setHover(null)} />
      </svg>
      {hover && <div class="tip" style={`left:${Math.min(Math.max(((L + (hover.i + 0.5) * bw) / W) * hover.w, 60), hover.w - 60)}px;top:${(Y(bars[hover.i].y) / W) * hover.w - 6}px`}><b>{fmt(bars[hover.i].y)} {unit}</b> · {bars[hover.i].tip}</div>}
    </div>
  );
}

const DAYS = ["S", "T", "Q", "Q", "S", "S", "D"];
export function Heatmap({ cells, onDay }) {
  return (
    <div class="heat-wrap">
      <div class="heat-days" aria-hidden="true">{DAYS.map((d, i) => <span key={i}>{i % 2 === 0 ? d : ""}</span>)}</div>
      <div class="heat" role="img" aria-label="Mapa de frequência de treinos">
        {cells.map((c) => (
          <i key={c.key} class={c.count < 0 ? "fut" : c.count ? `l${Math.min(4, c.count + 1)}` : ""}
            data-day={c.count > 0 ? c.key : undefined} title={c.count > 0 ? c.key : undefined}
            onClick={c.count > 0 && onDay ? () => onDay(c.key) : undefined} />
        ))}
      </div>
    </div>
  );
}
