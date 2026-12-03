// Peças comuns das telas de corpo (frente C2).
import { useEffect, useState } from "preact/hooks";
import { num0, num1, fromKg, getDisplayUnit } from "../../core/numbers.js";
import { formatDateBR } from "../../domain/calendar.js";
import { bmiInfo, composition, percentOf } from "../../domain/body.js";
import { cachedPhoto, loadPhoto } from "./photo-bridge.js";

// Ícones que o kit não tem, no mesmo traço (24 px, 1,75).
const PATHS = {
  image: <><rect x="3.5" y="4.5" width="17" height="15" rx="2" /><circle cx="9" cy="9.5" r="1.6" /><path d="m4 17.5 5-4.5 4 3.5 2.5-2 4.5 3.5" /></>,
  ruler: <><rect x="2.5" y="8" width="19" height="8" rx="1.5" /><path d="M6.5 8v3M10 8v4.5M13.5 8v3M17 8v4.5" /></>,
  body: <><circle cx="12" cy="5" r="2.2" /><path d="M6 9.5h12M12 9.5v5M12 14.5l-3 6.5M12 14.5l3 6.5" /></>,
  bluetooth: <path d="m7 7 10 10-5 4V3l5 4L7 17" />,
  medal: <><circle cx="12" cy="15" r="5.5" /><path d="M8.5 10.5 6 3.5h4l2 4.5 2-4.5h4l-2.5 7" /><path d="m12 12.6.9 1.7 1.9.3-1.4 1.3.3 1.9-1.7-.9-1.7.9.3-1.9-1.4-1.3 1.9-.3z" /></>
};
export function BodyIcon({ name, size = 20 }) {
  return <svg class="ic" width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">{PATHS[name]}</svg>;
}
export const BodyTile = ({ name, tone = "" }) => <span class={`tile ${tone}`}><BodyIcon name={name} /></span>;

export const POSES = [["front", "Frente"], ["side", "Lado"], ["back", "Costas"]];
export const POSE_LABEL = Object.fromEntries(POSES);
export const dateBR = (date) => (date ? formatDateBR(date) : "");
// Peso do corpo na unidade escolhida nos Ajustes (kg ou lb). Composição (gordura, músculo) segue em kg.
export const kgText = (kg) => `${num1(fromKg(kg))} ${getDisplayUnit()}`;
export const kgDelta = (kg) => signed(fromKg(kg), ` ${getDisplayUnit()}`);
export const signed = (n, unit) => `${n > 0 ? "+" : n < 0 ? "−" : ""}${num1(Math.abs(n))}${unit}`;

// Linhas da composição para a tela e o cartão: [rótulo, valor, detalhe].
export function compositionRows(person, mass, ohms) {
  const c = composition(person, mass, ohms);
  const pct = (v) => (v === null ? "" : `${num1(percentOf(v, mass))}% do peso`);
  const bmi = bmiInfo(person?.height, mass);
  const rows = [
    ["Gordura corporal", c.fat === null ? null : kgText(c.fat), pct(c.fat)],
    ["Massa muscular", c.muscle === null ? null : kgText(c.muscle), pct(c.muscle)],
    ["Água corporal", c.water === null ? null : `${num1(c.water)} L`, pct(c.water)],
    ["Massa óssea", c.bone === null ? null : kgText(c.bone), c.bone === null ? "" : "aproximada"],
    ["IMC", bmi?.bmi ? num1(bmi.bmi) : null, bmi?.bmi ? "kg/m²" : ""],
    ["Impedância", ohms > 0 ? `${num0(ohms)} Ω` : null, ohms > 0 ? "leitura da balança" : "sem leitura"]
  ];
  return { c, rows, bmi };
}

export function CompositionGrid({ rows }) {
  return (
    <dl class="stats two bd-metrics">
      {rows.map(([label, value, detail]) => (
        <div key={label} class={value === null ? "none" : ""}>
          <dt>{label}</dt>
          <dd><strong class="num">{value ?? "—"}</strong></dd>
          {detail && <dd class="small">{value === null && label !== "Impedância" ? "sem estimativa" : detail}</dd>}
        </div>
      ))}
    </dl>
  );
}

// Miniatura que carrega sob demanda. alt descreve data e pose.
export function PhotoThumb({ photo, onClick, thumb = true, showPose = true }) {
  const [url, setUrl] = useState(() => cachedPhoto(photo.file, thumb) || null);
  const [missing, setMissing] = useState(false);
  useEffect(() => {
    let alive = true;
    if (!url) loadPhoto(photo.file, thumb).then((u) => { if (!alive) return; if (u) setUrl(u); else setMissing(true); });
    return () => { alive = false; };
  }, [photo.file]);
  const label = `${POSE_LABEL[photo.pose] || "Foto"}, ${dateBR(photo.date)}`;
  const body = (
    <>
      {url && <img src={url} alt={onClick ? "" : label} />}
      {missing && <span class="ph-missing">Arquivo não encontrado</span>}
      {showPose && <span class="ph-pose">{POSE_LABEL[photo.pose] || "Foto"}</span>}
    </>
  );
  return onClick
    ? <button type="button" class="ph-cell" aria-label={`Abrir foto: ${label}`} onClick={onClick} aria-busy={!url && !missing ? "true" : undefined}>{body}</button>
    : <div class="ph-cell" role="img" aria-label={label}>{body}</div>;
}

// Cartão PNG 1080 × 1350 da pesagem, no tema escuro da marca (como o relatório do mês).
export function drawBodyCard({ name, date, mass, ohms, rows }) {
  const W = 1080, H = 1350, P = 72;
  const canvas = document.createElement("canvas");
  canvas.width = W; canvas.height = H;
  const g = canvas.getContext("2d");
  const font = (size, weight = 400) => `${weight} ${size}px Inter, system-ui, Roboto, sans-serif`;
  g.fillStyle = "#0f1013"; g.fillRect(0, 0, W, H);
  g.fillStyle = "#c7f464"; g.fillRect(P, P, 56, 8);
  g.fillStyle = "#a3a7af"; g.font = font(30, 500); g.fillText("GYM ORGANIZER · PESAGEM", P, P + 64);
  g.fillStyle = "#ecedef"; g.font = font(120, 700); g.fillText(`${num1(mass)} kg`, P, P + 220);
  g.fillStyle = "#868b94"; g.font = font(32);
  g.fillText([name, dateBR(date)].filter(Boolean).join(" · "), P, P + 280, W - 2 * P);
  const tw = (W - 2 * P - 24) / 2, th = 170;
  rows.forEach(([label, value, detail], i) => {
    const x = P + (i % 2) * (tw + 24), y = 420 + Math.floor(i / 2) * (th + 24);
    g.fillStyle = "#1a1c21"; roundRect(g, x, y, tw, th, 20); g.fill();
    g.fillStyle = "#a3a7af"; g.font = font(28, 500); g.fillText(label, x + 28, y + 50, tw - 56);
    g.fillStyle = value === null ? "#5d626b" : "#ecedef"; g.font = font(value === null ? 36 : 54, value === null ? 500 : 700);
    g.fillText(value ?? "sem estimativa", x + 28, y + 115, tw - 56);
    if (detail && value !== null) { g.fillStyle = "#868b94"; g.font = font(24); g.fillText(detail, x + 28, y + 150, tw - 56); }
  });
  g.fillStyle = "#868b94"; g.font = font(24);
  g.fillText(ohms > 0 ? "Composição estimada pela impedância (modelo OKOK)." : "Composição estimada pelo perfil e peso.", P, H - P - 30, W - 2 * P);
  g.fillText("Estimativas não substituem avaliação profissional.", P, H - P + 10, W - 2 * P);
  return canvas.toDataURL("image/png");
}

function roundRect(g, x, y, w, h, r) {
  g.beginPath();
  g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath();
}
