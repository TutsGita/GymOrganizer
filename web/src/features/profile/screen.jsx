import { useState } from "preact/hooks";
import { activeProfile, activeProfileId, data, myMeasurements, mySessions, backupJson, previewBackup, restoreBackup, storageWarning } from "../../data/store.js";
import { closeSheet, open, openSheet, toast } from "../../app/router.js";
import { openLegacy, saveProfile, selectProfile } from "../../app/actions.js";
import { Icon } from "../../ui/icons.jsx";
import { Empty, Field, Row, Section, Seg, Stats, Tile, TopBar, fieldProps } from "../../ui/kit.jsx";
import { BarChart, LineChart } from "../../ui/charts.jsx";
import { MuscleMapCard } from "./MuscleMapCard.jsx";
import { WeightSheet } from "./WeightSheet.jsx";
import { DAY_MS, fromKey, shortDate } from "../../core/dates.js";
import { formatKg, num0, num1, plural } from "../../core/numbers.js";
import { sessionVolume, exerciseTimeline, round1 } from "../../domain/records.js";
import { weekStreak, weeklyVolume } from "../../domain/stats.js";
import { exerciseName, getExercise, catalogVersion } from "../../catalog/catalog.js";
import { bridge, backupFilename } from "../../platform/bridge.js";
import { APP_VERSION } from "../../app/version.js";
import { backupCounts } from "../../data/backup/backup.js";
import { GoalsSection } from "../coach/goals.jsx";
import { openNutrition } from "../nutrition/routes.js"; // frente C1
import "./profile.css";

const WEIGHT_PERIODS = [["30", "30 d"], ["90", "90 d"], ["365", "1 ano"], ["all", "Tudo"]];

// Engrenagem desenhada no mesmo traço dos ícones do kit (ui/icons.jsx não tem uma).
export const GearIcon = () => (
  <svg class="ic" width="20" height="20" viewBox="0 0 24 24" aria-hidden="true">
    <circle cx="12" cy="12" r="3" />
    <path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z" />
  </svg>
);

function ProfilePicker() {
  const profiles = [...data.value.profiles].sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  const [name, setName] = useState("");
  const [error, setError] = useState("");
  const create = async (e) => {
    e.preventDefault();
    const clean = name.trim();
    if (!clean) { setError("Digite um nome para o perfil."); document.getElementById("new-profile")?.focus(); return; }
    if (profiles.some((p) => p.name.toLowerCase() === clean.toLowerCase())) { setError(`Já existe um perfil "${clean}".`); return; }
    const id = `scale-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    await saveProfile({ id, name: clean, height: null, order: profiles.length });
    await selectProfile(id);
    closeSheet(); toast(`Perfil "${clean}" criado`);
  };
  return (
    <div class="section">
      {profiles.map((p) => (
        <button type="button" class="opt" key={p.id} aria-current={p.id === activeProfileId.value ? "true" : undefined}
          onClick={async () => { await selectProfile(p.id); closeSheet(); toast(`Perfil: ${p.name}`); }}>
          <Icon name="user" /> <span class="grow">{p.name}</span>{p.id === activeProfileId.value && <Icon name="check" />}
        </button>
      ))}
      <form class="new-profile" onSubmit={create} noValidate>
        <Field id="new-profile" label="Novo perfil" error={error} hint="Cada perfil tem suas fichas, treinos e pesagens.">
          <div class="in-row">
            <input class="field-in" {...fieldProps("new-profile", error, "hint")} maxLength={40} placeholder="Ex.: Ana" value={name}
              onInput={(e) => { setName(e.currentTarget.value); if (error) setError(""); }} />
            <button class="btn" type="submit"><Icon name="plus" /> Criar perfil</button>
          </div>
        </Field>
      </form>
    </div>
  );
}

function ImportSheet({ parsed }) {
  const counts = backupCounts(parsed.stores);
  const health = [counts.reminders && plural(counts.reminders, "lembrete", "lembretes"), counts.sleep && plural(counts.sleep, "noite de sono", "noites de sono")].filter(Boolean);
  const [busy, setBusy] = useState(false);
  return (
    <div class="section">
      <p>O backup tem {plural(counts.plans, "ficha", "fichas")}, {plural(counts.sessions, "treino", "treinos")}, {plural(counts.profiles, "perfil", "perfis")} e {plural(counts.measurements, "pesagem", "pesagens")}{health.length ? `, além de ${health.join(" e ")}` : ""}.</p>
      <p class="small muted">Os dados atuais do aparelho serão substituídos. Antes disso, o app guarda uma cópia deles.</p>
      <button class="btn primary wide" type="button" disabled={busy} onClick={async () => {
        setBusy(true);
        try { await restoreBackup(parsed.stores); closeSheet(); toast("Backup restaurado"); }
        catch (error) { toast("Não foi possível restaurar: " + (error?.message || error)); setBusy(false); }
      }}>{busy ? "Restaurando…" : "Substituir pelos dados do backup"}</button>
      <button class="btn wide" type="button" onClick={closeSheet}>Manter dados atuais</button>
    </div>
  );
}

export function startImport() {
  bridge.pickJson((text, error) => {
    if (error || !text) { if (error) toast(error); return; }
    const parsed = previewBackup(text);
    if (parsed.error) { toast(parsed.error); return; }
    openSheet(() => <ImportSheet parsed={parsed} />, "Restaurar backup?");
  });
}

export async function startExport() {
  try {
    const json = await backupJson(APP_VERSION);
    if (!bridge.exportJson(json, backupFilename())) toast("Exportação indisponível neste aparelho.");
  } catch (error) { toast("Não foi possível gerar o backup. Tente de novo."); }
}

function bestLifts(sessions) {
  const ids = [...new Set(sessions.flatMap((s) => (s.records || []).map((r) => r.id)))];
  return ids.map((id) => {
    const timeline = exerciseTimeline(sessions, id);
    const best = timeline.reduce((b, r) => (!b || r.best1rm > b.best1rm ? r : b), null);
    return best && { id, value: best.best1rm, time: best.time, weight: best.maxWeight };
  }).filter(Boolean).sort((a, b) => b.value - a.value).slice(0, 6);
}

const LEGACY = <span class="tag soon">versão anterior</span>;

export function ProfileScreen({ now = Date.now() }) {
  catalogVersion.value;
  const profile = activeProfile.value;
  const sessions = mySessions.value;
  const [period, setPeriod] = useState("90");
  const gear = <button class="iconbtn" type="button" aria-label="Ajustes" onClick={() => open("settings")}><GearIcon /></button>;
  if (!profile) {
    return (
      <div class="view"><TopBar root title="Perfil" action={gear} />
        <Empty title="Nenhum perfil ainda" text="Crie um perfil para guardar fichas, treinos e pesagens." action={<button class="btn primary" type="button" onClick={() => openSheet(() => <ProfilePicker />, "Perfis")}><Icon name="plus" /> Criar perfil</button>} />
      </div>
    );
  }
  const since = period === "all" ? -Infinity : now - Number(period) * DAY_MS;
  const weights = myMeasurements.value.filter((m) => m.weight && fromKey(m.date).getTime() >= since).map((m) => ({ x: fromKey(m.date).getTime(), y: m.weight }));
  const lastWeight = myMeasurements.value.filter((m) => m.weight).at(-1);
  const total = sessions.reduce((s, x) => s + sessionVolume(x), 0);
  const weeks = weeklyVolume(sessions, { weeks: 8, now }).map((w) => ({ y: w.volume, label: shortDate(w.from).split(" ")[0], tip: `semana de ${shortDate(w.from)}` }));
  const lifts = bestLifts(sessions);
  const weigh = () => openSheet((close) => <WeightSheet onDone={close} />, "Registrar peso");
  return (
    <div class="view">
      <TopBar root title="Perfil" action={gear} />
      <button type="button" class="row group" onClick={() => openSheet(() => <ProfilePicker />, "Perfis")}>
        <span class="tile accent"><Icon name="user" /></span>
        <div class="body"><h1 class="profile-name">{profile.name}</h1><div class="small muted">{data.value.profiles.length > 1 ? "Trocar de perfil" : "Criar outro perfil"}</div></div>
        <Icon name="swap" class="chev" />
      </button>
      {storageWarning.value && <div class="note warn"><Icon name="info" /> {storageWarning.value}</div>}

      <Stats items={[["Treinos", num0(sessions.length)], ["Volume total", total >= 1e6 ? `${num1(total / 1e6)} mi kg` : total >= 1e4 ? `${num0(total / 1000)} mil kg` : `${num0(total)} kg`], ["Sequência", plural(weekStreak(sessions, now), "semana", "semanas")]]} />

      <Section label="Peso corporal" end={lastWeight && <span class="small muted num">{formatKg(lastWeight.weight)} · {shortDate(fromKey(lastWeight.date))}</span>}>
        <div class="card">
          <LineChart points={weights} empty="Registre duas pesagens para ver a linha do seu peso." />
          {weights.length > 1 && <Seg label="Período" value={period} onChange={setPeriod} options={WEIGHT_PERIODS} />}
          <button class="btn wide" type="button" onClick={weigh}><Icon name="scale" /> Registrar peso</button>
        </div>
      </Section>

      <Section label="Volume semanal">
        <div class="card">{sessions.length ? <BarChart bars={weeks} /> : <p class="small muted">Os quilos levantados por semana aparecem aqui depois do primeiro treino.</p>}</div>
      </Section>

      <div class="group">
        <Row lead={<Tile icon="chart" />} title="Relatório do mês" meta="Treinos, força, peso, sono e doses · salva como imagem" onClick={() => open("report", {})} />
      </div>

      <GoalsSection />

      <MuscleMapCard sessions={sessions} profileId={profile.id} lookup={getExercise} now={now} />

      {lifts.length > 0 && (
        <Section label="Melhores 1RM estimados">
          <div class="group">{lifts.map((l) => <Row key={l.id} lead={<Tile icon="trophy" tone="record" />} title={exerciseName(l.id)} meta={`Carga máxima ${formatKg(l.weight)}`} end={<span class="num">{formatKg(round1(l.value))}</span>} onClick={() => open("exercise", { id: l.id })} />)}</div>
        </Section>
      )}

      <Section label="Mais">
        <div class="group">
          {/* Frente C2 (0.7): corpo, atividades e conquistas na interface nova; nutrição pela frente C1. */}
          <Row lead={<Tile icon="scale" />} title="Corpo" meta="Peso, balança Bluetooth, composição, medidas e fotos" onClick={() => open("body")} />
          <Row lead={<Tile icon="food" />} title="Nutrição e água" meta="Diário, metas e água do dia" onClick={openNutrition} />
          <Row lead={<Tile icon="run" />} title="Corridas e pedais" meta="Corrida, pedal, caminhada e outras atividades" onClick={() => open("activities")} />
          <Row lead={<Tile icon="trophy" />} title="Conquistas e missões" meta="Medalhas, nível e missões da semana" onClick={() => open("achievements")} />
          <Row lead={<Tile icon="layers" />} title="Interface anterior" meta="Telas da versão 0.4" end={LEGACY} onClick={() => openLegacy("home")} />
        </div>
      </Section>
    </div>
  );
}
