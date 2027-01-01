// Página "Ajustes" (frente B, 0.7), aberta pela engrenagem do Perfil: open("settings").
import { feedbackOn, vibrate } from "../../app/feedback.js";
import { activeProfile, settings, setSetting } from "../../data/store.js";
import { open, openSheet, toast } from "../../app/router.js";
import { saveProfile } from "../../app/actions.js";
import { Field, Row, Section, Seg, Stepper, Switch, Tile, TopBar } from "../../ui/kit.jsx";
import { applyTheme } from "../../app/theme.js";
import { APP_VERSION, RELEASES_URL } from "../../app/version.js";
import { releaseHistory } from "../../app/changelog.js";
import { openExternal } from "../../platform/bridge.js";
import { InfoSheet, PRIVACY } from "./InfoSheets.jsx";
import { startExport, startImport } from "./screen.jsx";
import "./profile.css";

const RESTS = [0, 30, 45, 60, 75, 90, 120, 150, 180, 240, 300];
const restLabel = (s) => (s ? `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")} min` : "Desligado");

export function SettingsPage() {
  const profile = activeProfile.value;
  const theme = settings.value.theme || "dark";
  const unit = settings.value.unit === "lb" ? "lb" : "kg";
  const modules = settings.value.modules || {};
  const goal = profile?.trainingHabits?.weeklyGoal || settings.value.weeklyGoal || 3;
  const auto = settings.value.autoBackup;
  const autoMeta = !auto || auto.every === "off" || !auto.treeUri ? "Desligado · guarda cópias numa pasta do aparelho"
    : auto.every === "week" ? "Toda semana" : "Depois de cada treino";

  const setGoal = (n) => {
    if (profile) saveProfile({ ...profile, trainingHabits: { ...profile.trainingHabits, weeklyGoal: n } });
    else setSetting("weeklyGoal", n);
  };
  const setUnit = async (u) => {
    await setSetting("unit", u);
    toast(u === "lb" ? "Pesos em libras (lb)" : "Pesos em quilos (kg)");
  };

  return (
    <div class="view">
      <TopBar title="Ajustes" search={false} />

      <Section label="Aparência">
        <div class="card set-card">
          <Field id="set-theme" label="Tema" as="fieldset">
            <Seg labelledby="set-theme-label" value={theme} onChange={async (t) => { await setSetting("theme", t); applyTheme(t); }} options={[["dark", "Escuro"], ["light", "Claro"], ["system", "Do sistema"]]} />
          </Field>
        </div>
      </Section>

      <Section label="Treino">
        <div class="card set-card">
          <Field id="set-unit" label="Unidade de peso" as="fieldset" hint="Os registros continuam guardados em kg; muda só como aparecem e como você digita.">
            <Seg labelledby="set-unit-label" value={unit} onChange={setUnit} options={[["kg", "Quilos (kg)"], ["lb", "Libras (lb)"]]} />
          </Field>
          <Field id="set-rest" label="Descanso padrão" hint="Começa ao concluir uma série. Cada exercício pode ter o seu na ficha.">
            <select class="field-in" id="set-rest" aria-describedby="set-rest-msg" value={String(settings.value.rest ?? 90)} onChange={(e) => setSetting("rest", Number(e.currentTarget.value))}>
              {RESTS.map((s) => <option key={s} value={s}>{restLabel(s)}</option>)}
            </select>
          </Field>
          <Field id="set-goal" label="Meta semanal" hint="Treinos por semana. A aba Treinar mostra quanto falta.">
            <Stepper id="set-goal" value={goal} onChange={setGoal} min={1} max={7} label="treinos por semana" unit={goal === 1 ? "treino" : "treinos"} />
          </Field>
        </div>
      </Section>

      <Section label="Resposta ao toque">
        <div class="card set-card">
          <div class="switch-row">
            <Tile icon="check" />
            <span class="grow"><span>Animação e vibração</span><span class="small muted">Ao concluir uma série, bater recorde e terminar o descanso</span></span>
            <Switch label="Animação e vibração" checked={feedbackOn()} onChange={(v) => { setSetting("feedback", v).then(() => vibrate(30)); }} />
          </div>
        </div>
      </Section>

      <Section label="Widget">
        <div class="card set-card">
          <div class="switch-row">
            <Tile icon="drop" tone="health" />
            <span class="grow"><span id="set-water">Água no widget</span><span class="small muted">Mostra a água do dia no widget da tela inicial</span></span>
            <Switch tone="health" label="Água no widget" checked={modules.water !== false} onChange={(v) => setSetting("modules", { ...modules, water: v })} />
          </div>
        </div>
      </Section>

      <Section label="Backup e arquivos">
        <div class="group">
          <Row lead={<Tile icon="download" />} title="Exportar backup" meta="Perfis, treinos, pesagens, lembretes e sono em JSON" onClick={startExport} />
          <Row lead={<Tile icon="upload" />} title="Importar backup" meta="Aceita backups desta versão e das anteriores" onClick={startImport} />
          <Row lead={<Tile icon="refresh" />} title="Backup automático" meta={autoMeta} onClick={() => open("auto-backup")} />
          <Row lead={<Tile icon="list" />} title="Importar ou exportar CSV" meta="Treinos em planilha, de e para outros apps" onClick={() => open("csv")} />
        </div>
        <p class="small faint">O backup do Android também pode guardar uma cópia na sua conta Google, sem os vídeos salvos.</p>
      </Section>

      <Section label="Privacidade e sobre">
        <div class="group">
          <Row lead={<Tile icon="shield" />} title="Privacidade" meta="Tudo fica no aparelho, sem conta e sem rastreamento" onClick={() => openSheet(() => <InfoSheet {...PRIVACY} />, PRIVACY.title)} />
          <Row lead={<Tile icon="watch" />} title="Health Connect" meta={settings.value.healthConnect?.enabled ? "Ligado · sono, passos, peso e FC do relógio" : "Ler sono, passos, peso e FC do relógio"} onClick={() => open("health-connect")} /> {/* frente E */}
          <Row lead={<Tile icon="info" />} title="Novidades" meta={`Você está na versão ${APP_VERSION}`} onClick={() => openSheet(() => <ReleaseNotes />, "Novidades")} />
          <Row lead={<Tile icon="download" />} title="Procurar versão nova" meta="Abre a página de downloads no navegador" onClick={() => openExternal(RELEASES_URL)} />
        </div>
      </Section>
    </div>
  );
}

function ReleaseNotes() {
  return (
    <div class="release-notes">
      {releaseHistory.slice(0, 4).map(([version, changes]) => (
        <section key={version}>
          <h3>{version}</h3>
          <ul>{changes.map((change) => <li key={change}>{change.replaceAll("**", "")}</li>)}</ul>
        </section>
      ))}
    </div>
  );
}
