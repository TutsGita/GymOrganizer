// Página "Backup automático" (rota auto-backup): pasta, frequência, quantos manter e "Fazer backup agora".
import { useEffect, useState } from "preact/hooks";
import { Empty, Row, Section, Seg, Tile, TopBar } from "../../ui/kit.jsx";
import { Icon } from "../../ui/icons.jsx";
import { toast } from "../../app/router.js";
import { fileBridge } from "../../platform/bridge.js";
import { KEEP_OPTIONS, autoBackupSettings, backupRunning, lastBackupLabel, runAutoBackup, saveAutoBackup } from "./auto-backup.js";
import "./import.css";

const EVERY = [["workout", "Ao finalizar treino"], ["week", "Semanal"], ["off", "Desligado"]];

export function AutoBackupPage() {
  const [folder, setFolder] = useState(() => fileBridge.backupFolder());
  const config = autoBackupSettings();

  useEffect(() => {
    const onFolder = (event) => {
      const detail = event?.detail || {};
      if (!detail.ok) { toast(detail.error || "Não foi possível usar essa pasta."); return; }
      setFolder({ name: detail.name || "" });
      const current = autoBackupSettings();
      saveAutoBackup({ folderName: detail.name || "", every: current.every === "off" ? "workout" : current.every, lastError: undefined });
      toast("Pasta escolhida");
    };
    const onDone = (event) => {
      if (event?.detail?.ok) toast("Backup salvo na pasta");
      else if (event?.detail?.error) toast(event.detail.error);
    };
    // Ao voltar do seletor de pastas ou das configurações, a permissão pode ter mudado.
    const onVisible = () => { if (!document.hidden) setFolder(fileBridge.backupFolder()); };
    window.addEventListener("gymbackupfolder", onFolder);
    window.addEventListener("gymautobackup", onDone);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.removeEventListener("gymbackupfolder", onFolder);
      window.removeEventListener("gymautobackup", onDone);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, []);

  if (!fileBridge.available) {
    return (
      <div class="view">
        <TopBar title="Backup automático" search={false} />
        <Empty title="Disponível no app Android" text="O backup automático grava uma cópia dos seus dados numa pasta do celular. Aqui, use Exportar backup nos Ajustes." />
      </div>
    );
  }

  const last = lastBackupLabel(config.lastAt);
  const backupNow = async () => {
    if (!folder) { toast("Escolha uma pasta primeiro."); fileBridge.pickBackupFolder(); return; }
    if (!(await runAutoBackup())) toast("Não foi possível começar o backup. Escolha a pasta de novo.");
  };

  return (
    <div class="view">
      <TopBar title="Backup automático" search={false} />
      <p class="muted small ib-lead">Uma cópia completa dos seus dados vai para uma pasta do celular (ou de um app de nuvem que apareça no seletor). Para restaurar, use "Importar backup" nos Ajustes.</p>

      <Section label="Pasta">
        <div class="group">
          <Row lead={<Tile icon="folder" tone="accent" />} title={folder ? (folder.name || "Pasta escolhida") : "Nenhuma pasta escolhida"}
            meta={folder ? "Os arquivos ficam como gym-organizer-AAAA-MM-DD.json" : "Escolha onde guardar as cópias"}
            end={<button class="btn sm" type="button" onClick={() => fileBridge.pickBackupFolder()}>{folder ? "Trocar pasta" : "Escolher pasta"}</button>} chevron={false} />
        </div>
      </Section>

      <Section label="Frequência" id="ab-every">
        <Seg labelledby="ab-every" options={EVERY} value={config.every} onChange={(every) => saveAutoBackup({ every })} />
        <p class="small muted ib-help">{config.every === "workout" ? "Depois de cada treino finalizado." : config.every === "week" ? "Uma vez por semana, quando você abre o app." : "Nenhuma cópia automática. O botão abaixo continua funcionando."}</p>
      </Section>

      <Section label="Quantos manter" id="ab-keep">
        <Seg labelledby="ab-keep" options={KEEP_OPTIONS.map((n) => [n, String(n)])} value={config.keep} onChange={(keep) => saveAutoBackup({ keep })} />
        <p class="small muted ib-help">Os mais antigos desta pasta com o nome gym-organizer-AAAA-MM-DD.json são apagados. Outros arquivos não são tocados.</p>
      </Section>

      <Section label="Último backup">
        <div class="group">
          <Row lead={<Tile icon={config.lastError ? "alert" : "check"} tone={config.lastError ? "" : "accent"} />}
            title={last ? `Último backup ${last}` : "Nenhum backup automático ainda"}
            meta={config.lastError || (config.lastAt ? new Date(config.lastAt).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" }) : undefined)} chevron={false} />
        </div>
      </Section>

      <button class="btn primary wide" type="button" disabled={backupRunning.value} aria-busy={backupRunning.value ? "true" : undefined} onClick={backupNow}>
        <Icon name="download" /> {backupRunning.value ? "Fazendo backup…" : "Fazer backup agora"}
      </button>
    </div>
  );
}
