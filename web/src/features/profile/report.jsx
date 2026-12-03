// Relatório do mês (página "report"): resumo na tela e imagem PNG para mandar ao treinador ou nutricionista.
import { useState } from "preact/hooks";
import { activeProfile, myGoals, myMeasurements, myReminderLog, myReminders, mySessions, mySleep } from "../../data/store.js";
import { toast } from "../../app/router.js";
import { monthReport, shiftMonth } from "../../domain/report.js";
import { formatDuration } from "../../domain/sleep.js";
import { exerciseName, getExercise } from "../../catalog/catalog.js";
import { goalTitle } from "../../domain/goals.js";
import { formatDateBR, localDateOf } from "../../domain/calendar.js";
import { formatKg, num0, num1 } from "../../core/numbers.js";
import { savePng } from "../../platform/bridge.js";
import { Icon } from "../../ui/icons.jsx";
import { Section, TopBar } from "../../ui/kit.jsx";

const pct = (now, before) => (before > 0 ? Math.round(((now - before) / before) * 100) : null);
const signed = (n, suffix = "") => `${n > 0 ? "+" : n < 0 ? "−" : ""}${num1(Math.abs(n))}${suffix}`;
const hours = (minutes) => (minutes >= 60 ? `${Math.floor(minutes / 60)} h ${minutes % 60 ? `${minutes % 60} min` : ""}`.trim() : `${minutes} min`);

function compareText(r) {
  const parts = [];
  const s = r.sessions - r.previous.sessions;
  if (r.previous.sessions) parts.push(`${s >= 0 ? "+" : "−"}${Math.abs(s)} ${Math.abs(s) === 1 ? "treino" : "treinos"}`);
  const v = pct(r.volume, r.previous.volume);
  if (v !== null) parts.push(`volume ${v >= 0 ? "+" : "−"}${Math.abs(v)}%`);
  return parts.length ? `Contra o mês anterior: ${parts.join(", ")}.` : "";
}

function build(year, month) {
  return monthReport({
    sessions: mySessions.value, measurements: myMeasurements.value, reminders: myReminders.value,
    logs: myReminderLog.value, sleep: mySleep.value, goals: myGoals.value
  }, { year, month, lookup: getExercise });
}

// Desenha o relatório num canvas 1080 × 1350 (formato retrato das redes), sempre no tema escuro da marca.
function drawReport(r, profileName) {
  const W = 1080, H = 1350, P = 72;
  const canvas = document.createElement("canvas");
  canvas.width = W; canvas.height = H;
  const g = canvas.getContext("2d");
  const font = (size, weight = 400) => `${weight} ${size}px Inter, system-ui, Roboto, sans-serif`;
  g.fillStyle = "#0f1013"; g.fillRect(0, 0, W, H);
  g.fillStyle = "#c7f464"; g.fillRect(P, P, 56, 8);
  g.fillStyle = "#a3a7af"; g.font = font(30, 500); g.fillText("GYM ORGANIZER · RELATÓRIO DO MÊS", P, P + 64);
  g.fillStyle = "#ecedef"; g.font = font(68, 700);
  const title = r.label[0].toUpperCase() + r.label.slice(1);
  g.fillText(title, P, P + 150);
  if (profileName) { g.fillStyle = "#868b94"; g.font = font(30); g.fillText(clip(g, profileName, W - 2 * P), P, P + 200); }

  // Quatro números grandes.
  const tiles = [["Treinos", num0(r.sessions)], ["Tempo", hours(r.minutes)], ["Volume", `${num0(r.volume)} kg`], ["Séries", num0(r.sets)]];
  const tw = (W - 2 * P - 24) / 2, th = 150;
  tiles.forEach(([label, value], i) => {
    const x = P + (i % 2) * (tw + 24), y = 290 + Math.floor(i / 2) * (th + 24);
    g.fillStyle = "#1a1c21"; roundRect(g, x, y, tw, th, 20); g.fill();
    g.fillStyle = "#a3a7af"; g.font = font(28, 500); g.fillText(label, x + 28, y + 50);
    g.fillStyle = "#ecedef"; g.font = font(54, 700); g.fillText(value, x + 28, y + 118);
  });
  let y = 290 + 2 * (th + 24) + 30;
  const compare = compareText(r);
  if (compare) { g.fillStyle = "#a3a7af"; g.font = font(28); g.fillText(compare, P, y); y += 60; }

  // Sem espaço para o rodapé, o resto fica de fora da imagem (continua na tela).
  const full = (need) => y + need > H - P - 30;
  const heading = (text, color = "#c7f464") => { if (full(110)) { y = H; return; } g.fillStyle = color; g.font = font(30, 600); g.fillText(text.toUpperCase(), P, y); y += 52; };
  const line = (left, right) => {
    if (full(20)) return;
    g.fillStyle = "#ecedef"; g.font = font(34, 500); g.fillText(clip(g, left, W - 2 * P - 260), P, y);
    g.fillStyle = "#c7f464"; g.font = font(34, 700); const w = g.measureText(right).width; g.fillText(right, W - P - w, y); y += 54;
  };
  if (r.strength.length) {
    heading("Evolução de força (1RM estimado)");
    for (const s of r.strength) line(exerciseName(s.id), `${num1(s.before)} → ${num1(s.after)} kg`);
    y += 16;
  }
  if (r.goalsDone.length) {
    heading("Metas atingidas");
    for (const goal of r.goalsDone.slice(0, 3)) line(goalTitle(goal, exerciseName), formatDateBR(localDateOf(goal.doneAt)).slice(0, 5));
    y += 16;
  }
  if (r.muscles.length && y < H - 420) {
    heading("Séries por músculo");
    for (const m of r.muscles.slice(0, 4)) line(m.name[0].toUpperCase() + m.name.slice(1), `${num1(m.sets)} séries`);
    y += 16;
  }
  const health = [];
  if (r.rpe) health.push(["RPE médio", `${num1(r.rpe.avg)} (${r.rpe.sets} séries)`]);
  if (r.weight) health.push(["Peso", `${num1(r.weight.last)} kg (${signed(r.weight.change, " kg")})`]);
  if (r.sleep) health.push(["Sono médio", `${formatDuration(r.sleep.avgMinutes)} · ${r.sleep.nights} noites`]);
  if (r.doses) health.push(["Doses tomadas", `${r.doses.percent}% (${r.doses.taken} de ${r.doses.expected})`]);
  if (health.length) {
    heading("Corpo e saúde", "#5eead4");
    for (const [a, b] of health) line(a, b);
  }
  g.fillStyle = "#868b94"; g.font = font(24);
  g.fillText("Gerado no Gym Organizer · dados do próprio aparelho", P, H - P + 10);
  return canvas.toDataURL("image/png");
}

function roundRect(g, x, y, w, h, r) {
  g.beginPath();
  g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath();
}

function clip(g, text, max) {
  if (g.measureText(text).width <= max) return text;
  let t = text;
  while (t.length > 1 && g.measureText(`${t}…`).width > max) t = t.slice(0, -1);
  return `${t}…`;
}

export function ReportPage({ year, month }) {
  const today = new Date();
  const [when, setWhen] = useState(() => (Number.isInteger(year) && month >= 1 && month <= 12 ? { year, month } : { year: today.getFullYear(), month: today.getMonth() + 1 }));
  const r = build(when.year, when.month);
  const isCurrent = when.year === today.getFullYear() && when.month === today.getMonth() + 1;
  const go = (delta) => setWhen(shiftMonth(when.year, when.month, delta));
  const exportImage = () => {
    try {
      const url = drawReport(r, activeProfile.value?.name || "");
      savePng(url, `Gym Organizer - ${r.label}.png`);
    } catch (error) {
      toast("Não foi possível gerar a imagem.");
    }
  };
  const compare = compareText(r);
  return (
    <div class="view report">
      <TopBar title="Relatório do mês" search={false} />
      <div class="month-nav">
        <button type="button" class="iconbtn" aria-label="Mês anterior" onClick={() => go(-1)}><Icon name="back" /></button>
        <h2 aria-live="polite">{r.label[0].toUpperCase() + r.label.slice(1)}{isCurrent ? " (até hoje)" : ""}</h2>
        <button type="button" class="iconbtn" aria-label="Próximo mês" disabled={isCurrent} onClick={() => go(1)}><Icon name="right" /></button>
      </div>
      <div class="stats two">
        <div><span class="small muted">Treinos</span><strong class="num">{num0(r.sessions)}</strong></div>
        <div><span class="small muted">Tempo</span><strong class="num">{hours(r.minutes)}</strong></div>
        <div><span class="small muted">Volume</span><strong class="num">{num0(r.volume)} kg</strong></div>
        <div><span class="small muted">Séries</span><strong class="num">{num0(r.sets)}</strong></div>
      </div>
      {compare && <p class="small muted">{compare}</p>}
      {r.strength.length > 0 && (
        <Section label="Evolução de força">
          <ul class="group" role="list">
            {r.strength.map((s) => (
              <li class="row" key={s.id}><div class="body"><h3>{exerciseName(s.id)}</h3><div class="small muted num">1RM estimado {formatKg(s.before)} → {formatKg(s.after)}</div></div><span class="num report-gain">+{Math.round(s.gain * 100)}%</span></li>
            ))}
          </ul>
        </Section>
      )}
      {r.goalsDone.length > 0 && (
        <Section label="Metas atingidas">
          <ul class="group" role="list">
            {r.goalsDone.map((g) => <li class="row" key={g.id}><div class="body"><h3>{goalTitle(g, exerciseName)}</h3><div class="small muted num">Atingida em {formatDateBR(localDateOf(g.doneAt))}</div></div><Icon name="check" /></li>)}
          </ul>
        </Section>
      )}
      {r.muscles.length > 0 && (
        <Section label="Séries por músculo">
          <ul class="group" role="list">
            {r.muscles.map((m) => <li class="row" key={m.group}><div class="body"><h3>{m.name[0].toUpperCase() + m.name.slice(1)}</h3></div><span class="num">{num1(m.sets)} séries</span></li>)}
          </ul>
          <p class="small muted">Exercício em que o músculo só ajuda conta meia série.</p>
        </Section>
      )}
      {(r.weight || r.sleep || r.doses || r.rpe) && (
        <Section label="Esforço, corpo e saúde">
          <ul class="group" role="list">
            {r.rpe && <li class="row"><div class="body"><h3>RPE médio</h3><div class="small muted num">{r.rpe.sets} séries com RPE anotado</div></div><span class="num">{num1(r.rpe.avg)}</span></li>}
            {r.weight && <li class="row"><div class="body"><h3>Peso</h3><div class="small muted num">{formatKg(r.weight.first)} → {formatKg(r.weight.last)}</div></div><span class="num">{signed(r.weight.change, " kg")}</span></li>}
            {r.sleep && <li class="row"><div class="body"><h3>Sono médio</h3><div class="small muted">{r.sleep.nights} noites registradas</div></div><span class="num">{formatDuration(r.sleep.avgMinutes)}</span></li>}
            {r.doses && <li class="row"><div class="body"><h3>Doses tomadas</h3><div class="small muted num">{r.doses.taken} de {r.doses.expected}</div></div><span class="num">{r.doses.percent}%</span></li>}
          </ul>
        </Section>
      )}
      {!r.sessions && !r.weight && !r.sleep && !r.doses
        ? <p class="small muted empty-line">Nada registrado neste mês.</p>
        : <button class="btn primary wide" type="button" onClick={exportImage}><Icon name="download" /> Salvar como imagem</button>}
    </div>
  );
}
