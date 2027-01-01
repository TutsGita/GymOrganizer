import { useState } from "preact/hooks";
import { activeProfile, activeProfileId, data, mySessions, backupJson, previewBackup, restoreBackup, storageWarning } from "../../data/store.js";
import { closeSheet, open, openSheet, toast } from "../../app/router.js";
import { saveProfile, selectProfile } from "../../app/actions.js";
import { Icon } from "../../ui/icons.jsx";
import { Empty, Field, Row, Stats, Tile, TopBar, fieldProps } from "../../ui/kit.jsx";
import { num0, num1, plural } from "../../core/numbers.js";
import { sessionVolume } from "../../domain/records.js";
import { weekStreak } from "../../domain/stats.js";
import { bridge, backupFilename } from "../../platform/bridge.js";
import { APP_VERSION } from "../../app/version.js";
import { backupCounts } from "../../data/backup/backup.js";
import "./profile.css";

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


// Página "Perfil", aberta pelo avatar das abas: troca de perfil, dados do corpo, ajustes e backup.
export function ProfileScreen({ now = Date.now() }) {
  const profile = activeProfile.value;
  const sessions = mySessions.value;
  if (!profile) {
    return (
      <div class="view"><TopBar title="Perfil" search={false} />
        <Empty title="Nenhum perfil ainda" text="Crie um perfil para guardar fichas, treinos e pesagens." action={<button class="btn primary" type="button" onClick={() => openSheet(() => <ProfilePicker />, "Perfis")}><Icon name="plus" /> Criar perfil</button>} />
      </div>
    );
  }
  const total = sessions.reduce((s, x) => s + sessionVolume(x), 0);
  return (
    <div class="view">
      <TopBar title="Perfil" search={false} />
      <button type="button" class="row group" onClick={() => openSheet(() => <ProfilePicker />, "Perfis")}>
        <span class="tile accent"><Icon name="user" /></span>
        <div class="body"><h2 class="profile-name">{profile.name}</h2><div class="small muted">{data.value.profiles.length > 1 ? "Trocar de perfil" : "Criar outro perfil"}</div></div>
        <Icon name="swap" class="chev" />
      </button>
      {storageWarning.value && <div class="note warn"><Icon name="info" /> {storageWarning.value}</div>}

      <Stats items={[["Treinos", num0(sessions.length)], ["Volume total", total >= 1e6 ? `${num1(total / 1e6)} mi kg` : total >= 1e4 ? `${num0(total / 1000)} mil kg` : `${num0(total)} kg`], ["Sequência", `${weekStreak(sessions, now)} sem.`]]} />

      <div class="group">
        <Row lead={<span class="tile"><GearIcon /></span>} title="Ajustes" meta="Tema, unidade, descanso, meta da semana e backup" onClick={() => open("settings")} />
        <Row lead={<Tile icon="scale" />} title="Dados do corpo" meta={profile.height && profile.age && profile.sex ? `${num1(profile.height)} cm · ${profile.age} anos` : "Altura, idade e sexo para as estimativas"} onClick={() => open("body-profile")} />
        <Row lead={<Tile icon="trophy" />} title="Conquistas e missões" meta="Medalhas, nível e missões da semana" onClick={() => open("achievements")} />
      </div>
    </div>
  );
}
