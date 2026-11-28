"use strict";

const muscleSections = {
  Superiores: ["neck", "traps", "shoulders", "chest", "biceps", "triceps", "forearms", "lats", "middle back"],
  Core: ["abdominals", "obliques", "lower back"],
  Inferiores: ["glutes", "quadriceps", "hamstrings", "calves", "abductors", "adductors", "hip flexors", "shins"]
};
const regionGroups = {
  neck: /^(neck-|nape$)/, traps: /^traps-/, shoulders: /^(shoulder-|deltoid-rear-)/,
  chest: /^chest-/, biceps: /^biceps-/, triceps: /^triceps-/, forearms: /^forearm-/,
  lats: /^lats-/, "middle back": /^traps-(mid|lower)-/, "lower back": /^lower-back-/,
  abdominals: /^abs-/, obliques: /^obliques-/, glutes: /^gluteus-/, quadriceps: /^quads-/,
  hamstrings: /^hamstrings-/, calves: /^calves-/, abductors: /^gluteus-medius-/,
  adductors: /^adductors-/, "hip flexors": /^hip-flexor-/, shins: /^tibialis-anterior-/
};

function muscleSummary(rows) {
  const tally = new Map();
  for (const row of rows) {
    const exercise = exerciseFor(row);
    const primary = new Set(exercise.primaryMuscles || []);
    const secondary = new Set(exercise.secondaryMuscles || []);
    for (const muscle of new Set([...primary, ...secondary])) {
      if (!tally.has(muscle)) tally.set(muscle, { primary: 0, secondary: 0 });
      tally.get(muscle)[primary.has(muscle) ? "primary" : "secondary"] += Number(row.sets) || 0;
    }
  }
  return tally;
}

function anatomyFigure(view, tally, label) {
  const active = [...tally].map(([key, count]) => [regionGroups[key], count]);
  const regions = window.BODY_MAP_VIEWS[view].map(([id, path]) => {
    const roles = active.filter(([pattern]) => pattern?.test(id)).map(([, count]) => count);
    const role = roles.some(count => count.primary) ? "main-muscle"
      : roles.some(count => count.secondary) ? "assist-muscle" : "neutral-muscle";
    return `<path class="${role}" d="${path}"/>`;
  }).join("");
  const viewBox = view === 0 ? "0 0 35 93" : "37 0 35 93";
  return `<figure><svg viewBox="${viewBox}" aria-hidden="true">${regions}</svg><figcaption>${label}</figcaption></figure>`;
}

// Séries concluídas por músculo nas sessões do perfil, nos últimos `days` dias (null = tudo).
function historyMuscleSummary(profileId, days) {
  const since = days ? Date.now() - days * 86400000 : -Infinity;
  const tally = new Map();
  const add = (muscle, role, sets) => {
    if (!tally.has(muscle)) tally.set(muscle, { primary: 0, secondary: 0 });
    tally.get(muscle)[role] += sets;
  };
  for (const entry of state.history) {
    if ((entry.profileId || "personal") !== profileId || (entry.ended ?? entry.started ?? 0) < since) continue;
    for (const record of entry.records || []) {
      const done = (record.sets || []).length;
      if (!done) continue;
      const exercise = catalog.get(record.id);
      const primary = new Set(record.primaryMuscles?.length ? record.primaryMuscles : exercise?.primaryMuscles || []);
      const secondary = (exercise?.secondaryMuscles || []).filter(muscle => !primary.has(muscle));
      primary.forEach(muscle => add(muscle, "primary", done));
      secondary.forEach(muscle => add(muscle, "secondary", done));
    }
  }
  return tally;
}

const profileMusclePeriods = [["7", "7 dias", 7], ["30", "30 dias", 30], ["90", "90 dias", 90], ["all", "Tudo", null]];
let profileMusclePeriod = "30";

function profileMusclePanel() {
  const [, , days] = profileMusclePeriods.find(([key]) => key === profileMusclePeriod);
  const tally = historyMuscleSummary(state.scaleProfileId, days);
  const periods = `<div class="calendar-sections" aria-label="Período">
    ${profileMusclePeriods.map(([key, label]) =>
      `<button type="button" data-action="muscle-period" data-value="${key}" aria-pressed="${key === profileMusclePeriod}">${label}</button>`).join("")}
  </div>`;
  return musclePanel([], true, { tally, title: "Grupos musculares treinados", before: periods,
    note: "Séries concluídas por músculo neste perfil. Uma série pode contar para vários grupos.",
    empty: `<section class="glass stack"><h3>Grupos musculares treinados</h3>${periods}
      <div class="anatomy">${anatomyFigure(0, tally, "Frente")}${anatomyFigure(1, tally, "Costas")}</div>
      <p class="muted">Nenhuma série concluída neste período.</p></section>` });
}

function musclePanel(rows, showSeries = true, options = {}) {
  const tally = options.tally || muscleSummary(rows);
  if (!tally.size) return options.empty || '<p class="muted">Nenhum grupo muscular informado.</p>';
  const ranking = [...tally].sort(([, a], [, b]) => b.primary - a.primary || b.secondary - a.secondary);
  const top = ranking.filter(([, count]) => count.primary).slice(0, 3);
  return `<section class="glass stack">
    <h3>${options.title || "Músculos trabalhados"}</h3>${options.before || ""}
    ${showSeries && top.length ? `<p>Maior foco: <strong class="accent">${top.map(([key]) => escaped(muscles[key] || key)).join(", ")}</strong></p>` : ""}
    <div class="anatomy">${anatomyFigure(0, tally, "Frente")}${anatomyFigure(1, tally, "Costas")}</div>
    <div class="row wrap"><small class="accent">● Principais</small><small class="assist-label">● Secundários</small></div>
    ${showSeries ? `<small>${options.note || "Séries planejadas por músculo. Uma série pode contar para vários grupos."}</small>` : ""}
    ${Object.entries(muscleSections).map(([label, keys]) => {
      const entries = ranking.filter(([key]) => keys.includes(key));
      if (!entries.length) return "";
      return `<div><h3>${label}</h3>${entries.map(([key, count]) =>
        `<div class="row spread muscle-entry"><span>${escaped(muscles[key] || key)}</span>
        <small>${showSeries ? [count.primary && `${count.primary} principais`, count.secondary && `${count.secondary} secundárias`].filter(Boolean).join(" · ")
          : count.primary ? "Principal" : "Secundário"}</small></div>`).join("")}</div>`;
    }).join("")}
  </section>`;
}
