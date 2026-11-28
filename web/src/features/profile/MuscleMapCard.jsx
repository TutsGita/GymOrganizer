import { useState } from "preact/hooks";
import { BodyMap } from "../../ui/BodyMap.jsx";
import { DAY_MS } from "../../core/dates.js";
import { MUSCLE_NAMES, MUSCLE_SECTIONS, muscleLevels, muscleTally, rankMuscles } from "../../domain/muscles.js";

const PERIODS = [
  { key: "7", label: "7 dias", days: 7 },
  { key: "30", label: "30 dias", days: 30 },
  { key: "90", label: "90 dias", days: 90 },
  { key: "all", label: "Tudo", days: null }
];

const sets = (n) => `${n} ${n === 1 ? "série" : "séries"}`;

// Cartão "Grupos musculares" do perfil: só as sessões do perfil, no período escolhido.
export function MuscleMapCard({ sessions, profileId, lookup, now = Date.now() }) {
  const [period, setPeriod] = useState("30");
  const chosen = PERIODS.find((p) => p.key === period);
  const since = chosen.days ? now - chosen.days * DAY_MS : -Infinity;
  const tally = muscleTally(sessions, { profileId, since, lookup });
  const levels = muscleLevels(tally);
  const ranking = rankMuscles(tally);
  const top = ranking.filter(([, c]) => c.primary).slice(0, 3).map(([m]) => MUSCLE_NAMES[m] || m);
  const summary = top.length ? `Maior foco: ${top.join(", ")}` : "Nenhuma série concluída no período";

  return (
    <section class="section" aria-labelledby="muscle-map-title">
      <div class="section-head"><div class="label" id="muscle-map-title">Grupos musculares</div></div>
      <div class="card">
        <div class="chips" role="group" aria-label="Período">
          {PERIODS.map((p) => (
            <button type="button" class="chip" key={p.key} aria-pressed={p.key === period} onClick={() => setPeriod(p.key)}>{p.label}</button>
          ))}
        </div>
        <p class="small muted">{summary}</p>
        <BodyMap levels={levels} summary={summary} />
        <div class="heat-legend small muted" aria-hidden="true">
          Menos {[1, 2, 3, 4].map((n) => <i key={n} style={`background: var(--heat-${n})`} />)} Mais
        </div>
        {Object.entries(MUSCLE_SECTIONS).map(([label, keys]) => {
          const rows = ranking.filter(([m]) => keys.includes(m));
          if (!rows.length) return null;
          return (
            <div key={label} class="muscle-rows">
              <div class="label">{label}</div>
              {rows.map(([m, c]) => (
                <div class="line" key={m}>
                  <span>{MUSCLE_NAMES[m] || m}</span>
                  <span class="small muted num">{[c.primary && `${sets(c.primary)} principais`, c.secondary && `${sets(c.secondary)} secundárias`].filter(Boolean).join(" · ")}</span>
                </div>
              ))}
            </div>
          );
        })}
      </div>
    </section>
  );
}
