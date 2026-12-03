import { useState } from "preact/hooks";
import { activeProfile, activeProfileId, data, myMeasurements, mySessions, settings, setSetting, backupJson, previewBackup, restoreBackup, storageWarning } from "../../data/store.js";
import { closeSheet, open, openSheet, toast } from "../../app/router.js";
import { openLegacy, saveProfile, selectProfile } from "../../app/actions.js";
import { Icon } from "../../ui/icons.jsx";
import { Row, Section, Seg, Stats, Switch, Tile, TopBar } from "../../ui/kit.jsx";
import { BarChart, LineChart } from "../../ui/charts.jsx";
import { MuscleMapCard } from "./MuscleMapCard.jsx";
import { WeightSheet } from "./WeightSheet.jsx";
import { DAY_MS, fromKey, shortDate } from "../../core/dates.js";
import { formatKg, num0, num1, plural } from "../../core/numbers.js";
import { sessionVolume, exerciseTimeline, round1 } from "../../domain/records.js";
import { weekStreak, weeklyVolume } from "../../domain/stats.js";
import { exerciseName, getExercise, catalogVersion } from "../../catalog/catalog.js";
import { bridge, backupFilename } from "../../platform/bridge.js";
import { applyTheme } from "../../app/theme.js";
import { APP_VERSION } from "../../app/version.js";
import { backupCounts } from "../../data/backup/backup.js";
import { InfoSheet, PRIVACY, WATCH_STUDY } from "./InfoSheets.jsx";

const WEIGHT_PERIODS = [["30", "30 d"], ["90", "90 d"], ["365", "1 ano"], ["all", "Tudo"]];

function ProfilePicker() {
  const profiles = [...data.value.profiles].sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  const [name, setName] = useState("");
  return (
    <div class="section">
      {profiles.map((p) => (
        <button type="button" class="opt" key={p.id} onClick={async () => { await selectProfile(p.id); closeSheet(); toast(`Perfil: ${p.name}`); }}>
          <Icon name="user" /> <span class="grow">{p.name}</span>{p.id === activeProfileId.value && <Icon name="check" />}
        </button>
      ))}
      <form class="row" style="padding:0" onSubmit={async (e) => {
        e.preventDefault();
        if (!name.trim()) return;
        const id = `scale-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
        await saveProfile({ id, name: name.trim(), height: null, order: profiles.length });
        await selectProfile(id);
        closeSheet(); toast("Perfil criado");
      }}>
        <input class="field-in grow" maxLength={40} placeholder="Novo perfil" value={name} onInput={(e) => setName(e.currentTarget.value)} />
        <button class="btn" type="submit">Criar</button>
      </form>
      <p class="small muted">Cada perfil tem suas fichas, treinos e pesagens.</p>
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
      }}>Substituir dados</button>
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
  } catch (error) { toast("Não foi possível gerar o backup."); }
}

function bestLifts(sessions) {
  const ids = [...new Set(sessions.flatMap((s) => (s.records || []).map((r) => r.id)))];
  return ids.map((id) => {
    const timeline = exerciseTimeline(sessions, id);
    const best = timeline.reduce((b, r) => (!b || r.best1rm > b.best1rm ? r : b), null);
    return best && { id, value: best.best1rm, time: best.time, weight: best.maxWeight };
  }).filter(Boolean).sort((a, b) => b.value - a.value).slice(0, 6);
}

export function ProfileScreen({ now = Date.now() }) {
  catalogVersion.value;
  const profile = activeProfile.value;
  const sessions = mySessions.value;
  const [period, setPeriod] = useState("90");
  if (!profile) return <div class="view"><TopBar root title="Perfil" /><p>Nenhum perfil ainda.</p></div>;
  const since = period === "all" ? -Infinity : now - Number(period) * DAY_MS;
  const weights = myMeasurements.value.filter((m) => m.weight && fromKey(m.date).getTime() >= since).map((m) => ({ x: fromKey(m.date).getTime(), y: m.weight }));
  const lastWeight = myMeasurements.value.filter((m) => m.weight).at(-1);
  const total = sessions.reduce((s, x) => s + sessionVolume(x), 0);
  const weeks = weeklyVolume(sessions, { weeks: 8, now }).map((w) => ({ y: w.volume, label: shortDate(w.from).split(" ")[0], tip: `semana de ${shortDate(w.from)}` }));
  const lifts = bestLifts(sessions);
  const theme = settings.value.theme || "dark";
  const modules = settings.value.modules || {};
  const goal = profile.trainingHabits?.weeklyGoal || settings.value.weeklyGoal || 3;
  return (
    <div class="view">
      <TopBar root title="Perfil" />
      <button type="button" class="row group" onClick={() => openSheet(() => <ProfilePicker />, "Perfis")}>
        <span class="tile accent"><Icon name="user" /></span>
        <div class="body"><h1 class="profile-name">{profile.name}</h1><div class="small muted">{data.value.profiles.length > 1 ? "Trocar de perfil" : "Perfis e balança"}</div></div>
        <Icon name="swap" class="chev" />
      </button>
      {storageWarning.value && <div class="note warn"><Icon name="info" /> {storageWarning.value}</div>}

      <Stats items={[["Treinos", num0(sessions.length)], ["Volume total", total >= 1e6 ? `${num1(total / 1e6)} mi kg` : total >= 1e4 ? `${num0(total / 1000)} mil kg` : `${num0(total)} kg`], ["Sequência", plural(weekStreak(sessions, now), "semana", "semanas")]]} />

      <Section label="Peso corporal" end={lastWeight && <span class="small muted num">{formatKg(lastWeight.weight)} · {shortDate(fromKey(lastWeight.date))}</span>}>
        <div class="card">
          <LineChart points={weights} empty="Registre duas pesagens para ver o gráfico." />
          <Seg label="Período" value={period} onChange={setPeriod} options={WEIGHT_PERIODS} />
          <button class="btn wide" type="button" onClick={() => openSheet((close) => <WeightSheet onDone={close} />, "Registrar peso")}><Icon name="scale" /> Registrar peso</button>
        </div>
      </Section>

      <Section label="Volume semanal">
        <div class="card"><BarChart bars={weeks} /></div>
      </Section>

      <div class="group">
        <Row lead={<Tile icon="chart" />} title="Relatório do mês" meta="Treinos, força, peso, sono e doses · salva como imagem" onClick={() => open("report", {})} />
      </div>

      <MuscleMapCard sessions={sessions} profileId={profile.id} lookup={getExercise} now={now} />

      {lifts.length > 0 && (
        <Section label="Melhores 1RM estimados">
          <div class="group">{lifts.map((l) => <Row key={l.id} lead={<Tile icon="trophy" tone="record" />} title={exerciseName(l.id)} meta={`Carga máxima ${formatKg(l.weight)}`} end={<span class="num">{formatKg(round1(l.value))}</span>} onClick={() => open("exercise", { id: l.id })} />)}</div>
        </Section>
      )}

      <Section label="Ajustes">
        <div class="group">
          <div class="row"><Tile icon="sun" /><div class="body"><h3>Tema</h3></div></div>
          <div style="padding:0 16px 12px"><Seg label="Tema" value={theme} onChange={async (t) => { await setSetting("theme", t); applyTheme(t); }} options={[["dark", "Escuro"], ["light", "Claro"], ["system", "Sistema"]]} /></div>
          <div class="row"><Tile icon="timer" /><div class="body"><h3>Descanso padrão</h3><div class="small muted">Começa ao concluir uma série</div></div>
            <select class="field-in" style="width:auto" value={String(settings.value.rest ?? 90)} onChange={(e) => setSetting("rest", Number(e.currentTarget.value))}>
              {[0, 30, 45, 60, 75, 90, 120, 150, 180, 240, 300].map((s) => <option key={s} value={s}>{s ? `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}` : "Desligado"}</option>)}
            </select></div>
          <div class="row"><Tile icon="calendar" /><div class="body"><h3>Meta semanal</h3><div class="small muted">Treinos por semana na Início</div></div>
            <select class="field-in" style="width:auto" value={String(goal)} onChange={(e) => saveProfile({ ...profile, trainingHabits: { ...profile.trainingHabits, weeklyGoal: Number(e.currentTarget.value) } })}>
              {[1, 2, 3, 4, 5, 6, 7].map((n) => <option key={n} value={n}>{n}</option>)}
            </select></div>
          <div class="row"><Tile icon="drop" /><div class="body"><h3>Água na Início</h3></div>
            <Switch label="Água na Início" checked={modules.water !== false} onChange={(v) => setSetting("modules", { ...modules, water: v })} /></div>
        </div>
      </Section>

      <Section label="Backup dos dados">
        <div class="group">
          <Row lead={<Tile icon="download" />} title="Exportar backup" meta="Perfis, treinos, pesagens, lembretes e sono em JSON" onClick={startExport} />
          <Row lead={<Tile icon="upload" />} title="Importar backup" meta="Aceita backups desta versão e das anteriores" onClick={startImport} />
        </div>
        <p class="small faint">O backup automático do Android também guarda uma cópia, sem os vídeos salvos.</p>
      </Section>

      <Section label="Mais">
        <div class="group">
          <Row lead={<Tile icon="scale" />} title="Balança e composição corporal" meta="Bluetooth, impedância, cartão PNG" onClick={() => openLegacy("profile")} />
          <Row lead={<Tile icon="food" />} title="Nutrição e água" meta="Diário, metas e lembretes" onClick={() => openLegacy("nutrition")} />
          <Row lead={<Tile icon="run" />} title="Corridas e pedais" onClick={() => openLegacy("activities")} />
          <Row lead={<Tile icon="trophy" />} title="Conquistas" onClick={() => openLegacy("achievements")} />
          <Row lead={<Tile icon="bolt" />} title="Missões" onClick={() => openLegacy("missions")} />
          <Row lead={<Tile icon="watch" />} title="Relógio e Health Connect" meta="Sono, passos e frequência cardíaca do relógio" end={<span class="tag soon">Em estudo</span>} onClick={() => openSheet(() => <InfoSheet {...WATCH_STUDY} />, WATCH_STUDY.title)} />
          <Row lead={<Tile icon="layers" />} title="Interface anterior" meta="Todas as telas da versão 0.4" onClick={() => openLegacy("home")} />
        </div>
      </Section>

      <Section label="Sobre">
        <div class="group">
          <Row lead={<Tile icon="info" />} title={`Gym Organizer ${APP_VERSION}`} meta="Novidades da versão" onClick={() => openLegacy("changelog")} />
          <Row lead={<Tile icon="shield" />} title="Privacidade" meta="Tudo fica no aparelho, sem conta e sem rastreamento" onClick={() => openSheet(() => <InfoSheet {...PRIVACY} />, PRIVACY.title)} />
        </div>
      </Section>
    </div>
  );
}
