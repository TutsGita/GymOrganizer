import { useEffect, useRef, useState } from "preact/hooks";
import { activeWorkout, myPlans, myReminders, mySessions } from "../../data/store.js";
import { open, openIn, openSheet, paletteOpen, workoutOpen } from "../../app/router.js";
import { addWater, startEmpty } from "../../app/actions.js";
import { Icon } from "../../ui/icons.jsx";
import { Thumb, Tile } from "../../ui/kit.jsx";
import { catalogVersion, exerciseName, muscleLabel, searchCatalog } from "../../catalog/catalog.js";
import { matches, normalize } from "../../core/text.js";
import { DAY_MS, localDate, longDate, relativeDay } from "../../core/dates.js";
import { sessionTime, sortDesc } from "../../domain/stats.js";
import { nextWorkout, startNext } from "../home/next.js";
import { WeightSheet } from "../profile/WeightSheet.jsx";
import { startExport } from "../profile/screen.jsx";
import { healthView } from "../health/screen.jsx";
import { summarizeSchedule } from "../../domain/reminders.js";
import "./search.css";

const openHealth = (view = "today") => { healthView.value = view; openIn("health", "health"); };

function dayFromQuery(q) {
  const text = q.trim().toLowerCase();
  if (text === "hoje") return localDate(Date.now());
  if (text === "ontem") return localDate(Date.now() - DAY_MS);
  const m = text.match(/^(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?$/);
  if (!m) return null;
  const year = m[3] ? (m[3].length === 2 ? 2000 + Number(m[3]) : Number(m[3])) : new Date().getFullYear();
  const d = new Date(year, Number(m[2]) - 1, Number(m[1]));
  return Number.isNaN(d.getTime()) ? null : localDate(d);
}

function items(query) {
  const groups = [];
  const next = nextWorkout();
  const actions = [
    !activeWorkout.value && next?.plan && { title: `Iniciar ${next.plan.name}`, meta: next.program.name, icon: "play", run: () => startNext(next) },
    activeWorkout.value && { title: "Retomar treino em andamento", meta: activeWorkout.value.plan.name, icon: "play", run: () => { workoutOpen.value = true; } },
    !activeWorkout.value && { title: "Iniciar treino vazio", icon: "plus", run: startEmpty },
    { title: "Registrar peso", icon: "scale", run: () => openSheet((close) => <WeightSheet onDone={close} />, "Registrar peso") },
    { title: "Adicionar 250 ml de água", icon: "drop", run: () => addWater(250) },
    { title: "Novo lembrete", meta: "Remédio ou suplemento", icon: "pill", tone: "health", keys: "remedio suplemento lembrete", run: () => openIn("health", "reminder-edit", {}) },
    { title: "Registrar sono", meta: "Horários e qualidade da noite", icon: "moon", tone: "health", keys: "dormir noite sono", run: () => openIn("health", "sleep-edit", {}) },
    { title: "Abrir Saúde", meta: "Doses de hoje, lembretes e sono", icon: "heart", tone: "health", keys: "saude remedios suplementos sono", run: () => openHealth() },
    { title: "Nova ficha", icon: "list", run: () => openIn("train", "plan-edit", {}) },
    { title: "Biblioteca de exercícios", meta: "Todos os exercícios, por músculo", icon: "dumbbell", keys: "catalogo exercicio criar", run: () => openIn("library", "library") },
    { title: "Ajustes", meta: "Tema, kg ou lb, descanso, meta e backup", icon: "info", keys: "configuracoes tema unidade libras descanso meta", run: () => openIn("train", "settings") },
    { title: "Exportar backup", icon: "download", run: startExport }
  ].filter(Boolean).filter((a) => !query || matches(`${a.title} ${a.keys || ""}`, query));
  if (actions.length) groups.push(["Ações", actions]);
  if (query.trim()) {
    const ex = searchCatalog(query, { limit: 8 }).map((item) => ({ title: exerciseName(item.id), meta: (item.primaryMuscles || []).map(muscleLabel).join(", "), lead: <Thumb id={item.id} />, run: () => open("exercise", { id: item.id }) }));
    if (ex.length) groups.push(["Exercícios", ex]);
    const plans = myPlans.value.filter((p) => matches(p.name, query)).slice(0, 5).map((p) => ({ title: p.name, meta: `${p.exercises.length} exercícios`, icon: "list", run: () => open("plan", { id: p.id }) }));
    if (plans.length) groups.push(["Fichas", plans]);
    const reminders = myReminders.value.filter((r) => matches(`${r.name} ${r.dose || ""}`, query)).slice(0, 5).map((r) => ({ title: r.name, meta: summarizeSchedule(r.schedule), icon: "pill", tone: r.active === false ? "" : "health", run: () => openIn("health", "reminder-edit", { id: r.id }) }));
    if (reminders.length) groups.push(["Lembretes", reminders]);
    const sessions = sortDesc(mySessions.value).filter((s) => matches(s.name, query)).slice(0, 5).map((s) => ({ title: s.name, meta: relativeDay(sessionTime(s)), icon: "calendar", run: () => open("session", { id: s.id }) }));
    if (sessions.length) groups.push(["Sessões", sessions]);
    const day = dayFromQuery(query);
    if (day) groups.push(["Dias", [{ title: longDate(new Date(day + "T12:00")), icon: "note", run: () => open("day", { day }) }]]);
    // Exercício que não está no catálogo: oferece criar com o nome digitado.
    const name = query.trim();
    if (name.length >= 3 && !ex.some((e) => normalize(e.title) === normalize(name))) {
      groups.push(["Criar", [{ title: `Criar exercício “${name}”`, meta: "Exercício seu, com nome e músculos", icon: "plus", run: () => openIn("train", "custom-exercise", { name }) }]]);
    }
  } else {
    const recent = sortDesc(mySessions.value).slice(0, 3).map((s) => ({ title: s.name, meta: relativeDay(sessionTime(s)), icon: "calendar", run: () => open("session", { id: s.id }) }));
    if (recent.length) groups.push(["Recentes", recent]);
  }
  return groups;
}

export function Palette() {
  catalogVersion.value;
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState(0);
  const input = useRef();
  useEffect(() => { input.current?.focus(); }, []);
  const groups = items(query);
  const flat = groups.flatMap(([, list]) => list);
  const run = (item) => { paletteOpen.value = false; workoutOpen.value = false; item.run(); };
  const onKey = (e) => {
    if (e.key === "ArrowDown") { e.preventDefault(); setSelected(Math.min(flat.length - 1, selected + 1)); }
    if (e.key === "ArrowUp") { e.preventDefault(); setSelected(Math.max(0, selected - 1)); }
    if (e.key === "Enter" && flat[selected]) { e.preventDefault(); run(flat[selected]); }
    if (e.key === "Escape") paletteOpen.value = false;
  };
  let n = -1;
  return (
    <div class="scrim top" onClick={(e) => { if (e.target === e.currentTarget) paletteOpen.value = false; }}>
      <div class="palette" role="dialog" aria-label="Busca">
        <div class="field"><Icon name="search" />
          <input ref={input} type="search" placeholder="Exercício, ficha, lembrete, dia ou ação" value={query} onKeyDown={onKey} onInput={(e) => { setQuery(e.currentTarget.value); setSelected(0); }} aria-label="Buscar" />
          <button class="iconbtn" type="button" aria-label="Fechar" onClick={() => { paletteOpen.value = false; }}><Icon name="x" /></button>
        </div>
        <div class="results" role="listbox">
          {groups.map(([label, list]) => (
            <div key={label}>
              <div class="gl label">{label}</div>
              {list.map((item) => { n++; const i = n; return (
                <button type="button" role="option" class="res" key={label + item.title + i} aria-selected={i === selected} onMouseEnter={() => setSelected(i)} onClick={() => run(item)}>
                  {item.lead || <Tile icon={item.icon} tone={item.tone} />}
                  <div class="body"><div>{item.title}</div>{item.meta && <div class="small muted">{item.meta}</div>}</div>
                </button>
              ); })}
            </div>
          ))}
          {!flat.length && (
            <div class="pal-empty">
              <p><strong>Nada encontrado para “{query}”</strong></p>
              <p class="small muted">Tente o nome em inglês, um músculo (“peito”) ou uma data (“ontem”, “12/03”).</p>
              <div class="pal-acts">
                <button type="button" class="btn sm" onClick={() => run({ run: () => openIn("library", "library") })}><Icon name="dumbbell" /> Ver todos os exercícios</button>
                <button type="button" class="btn sm" onClick={() => setQuery("")}><Icon name="x" /> Limpar busca</button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
