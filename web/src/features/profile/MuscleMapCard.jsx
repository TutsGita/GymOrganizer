import { useState } from "preact/hooks";
import { BodyMap } from "../../ui/BodyMap.jsx";
import { Icon } from "../../ui/icons.jsx";
import { DAY_MS } from "../../core/dates.js";
import { MUSCLE_NAMES, MUSCLE_SECTIONS, muscleLevels, muscleTally, rankMuscles } from "../../domain/muscles.js";

const PERIODS = [
  { key: "7", label: "7 dias", days: 7 },
  { key: "30", label: "30 dias", days: 30 },
  { key: "90", label: "90 dias", days: 90 },
  { key: "all", label: "Tudo", days: null }
];

const sets = (n) => `${n} ${n === 1 ? "série" : "séries"}`;

// Seção "Músculos trabalhados" da aba Progresso: só as sessões do perfil, no período escolhido.
export function MuscleMapCard({ sessions, profileId, lookup, now = Date.now() }) {
  const [period, setPeriod] = useState("30");
  const chosen = PERIODS.find((p) => p.key === period);
  const since = chosen.days ? now - chosen.days * DAY_MS : -Infinity;
  const tally = muscleTally(sessions, { profileId, since, lookup });
  const levels = muscleLevels(tally);
  const ranking = rankMuscles(tally);
  const top = ranking.filter(([, c]) => c.primary).slice(0, 3).map(([m]) => MUSCLE_NAMES[m] || m);
  const summary = top.length ? `Maior foco: ${top.join(", ")}` : "Nenhuma série concluída no período";

  const bars = ranking.filter(([, c]) => c.primary).slice(0, 5);
  const max = bars[0]?.[1].primary || 1;

  return (
    <section class="section" aria-labelledby="muscle-map-title">
      <div class="section-head"><h2 class="label" id="muscle-map-title">Músculos trabalhados</h2>
        <select class="field-in compact" aria-label="Período" value={period} onChange={(e) => setPeriod(e.currentTarget.value)}>
          {PERIODS.map((p) => <option key={p.key} value={p.key}>{p.label}</option>)}
        </select></div>
      <div class="card">
        <div class="mm">
          <BodyMap levels={levels} summary={summary} />
          {bars.length > 0 && (
            <div class="mm-bars">
              {bars.map(([m, c]) => (
                <div key={m}>
                  <div class="mm-line small"><span>{MUSCLE_NAMES[m] || m}</span><span class="muted num">{sets(c.primary)}</span></div>
                  <span class="meter" aria-hidden="true"><i style={`width:${(c.primary / max) * 100}%`} /></span>
                </div>
              ))}
            </div>
          )}
        </div>
        <p class="small muted">{summary}</p>
        {ranking.length > 0 && (
          <details class="mm-more">
            <summary>Todos os grupos <Icon name="right" class="chev" /></summary>
            {Object.entries(MUSCLE_SECTIONS).map(([label, keys]) => {
              const rows = ranking.filter(([m]) => keys.includes(m));
              if (!rows.length) return null;
              return (
                <div key={label} class="muscle-rows">
                  <h3>{label}</h3>
                  {rows.map(([m, c]) => (
                    <div class="line" key={m}>
                      <span class="small">{MUSCLE_NAMES[m] || m}</span>
                      <span class="small muted num">{[c.primary && `${sets(c.primary)} principais`, c.secondary && `${sets(c.secondary)} secundárias`].filter(Boolean).join(" · ")}</span>
                    </div>
                  ))}
                </div>
              );
            })}
          </details>
        )}
      </div>
    </section>
  );
}
