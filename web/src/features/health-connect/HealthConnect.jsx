// Página "Health Connect" (rota health-connect, frente E): ligar, escolher tipos, ver permissões, sincronizar e
// desligar. Também é a tela que o Health Connect abre como justificativa de privacidade.
import { useEffect, useState } from "preact/hooks";
import { activeProfile, activeProfileId, data } from "../../data/store.js";
import { confirm, toast } from "../../app/router.js";
import { healthBridge } from "../../platform/bridge.js";
import { localDateOf, localTimeOf, formatDateBR } from "../../domain/calendar.js";
import { plural } from "../../core/numbers.js";
import { Icon } from "../../ui/icons.jsx";
import { Empty, Section, Switch, Tile, TopBar } from "../../ui/kit.jsx";
import { HC_TYPES, hcSettings, hcSync, requestTypes, saveHc, syncHealth } from "./sync.js";
import "./health-connect.css";

const ICONS = { steps: "run", sleep: "moon", weight: "scale", restingHr: "pulse" };
const ALL = HC_TYPES.map(([key]) => key);

function lastSyncText(at, now = Date.now()) {
  if (!at) return "Ainda não sincronizado";
  const day = localDateOf(at);
  return day === localDateOf(now) ? `Hoje às ${localTimeOf(at)}` : `${formatDateBR(day)} às ${localTimeOf(at)}`;
}

function countsText(counts) {
  if (!counts) return "";
  const parts = [];
  if (counts.sleep) parts.push(plural(counts.sleep, "noite", "noites"));
  if (counts.weight) parts.push(plural(counts.weight, "pesagem", "pesagens"));
  if (counts.steps) parts.push(`passos de ${plural(counts.steps, "dia", "dias")}`);
  return parts.length ? `Importado: ${parts.join(", ")}.` : "Nada novo para importar.";
}

export function HealthConnectPage() {
  const status = healthBridge.status();
  const [granted, setGranted] = useState(() => healthBridge.granted());
  const hc = hcSettings();
  const sync = hcSync.value;

  useEffect(() => {
    const refresh = () => setGranted(healthBridge.granted());
    const onVisible = () => { if (!document.hidden) refresh(); };
    window.addEventListener("gymhealth", refresh);
    document.addEventListener("visibilitychange", onVisible);
    return () => { window.removeEventListener("gymhealth", refresh); document.removeEventListener("visibilitychange", onVisible); };
  }, []);

  const head = <TopBar title="Health Connect" search={false} />;
  if (status === null) {
    return <div class="view">{head}<Empty tone="health" title="Disponível no app Android" text="O Health Connect junta sono, passos, peso e frequência cardíaca do relógio e de outros apps no celular." /></div>;
  }
  if (status === "old") {
    return <div class="view">{head}<Empty tone="health" title="Disponível no Android 14 ou mais novo" text="Neste aparelho, continue registrando à mão o sono, na aba Saúde, e o peso, em Progresso › Corpo." /></div>;
  }
  if (status !== "ok") {
    return <div class="view">{head}<Empty tone="health" title="Health Connect indisponível" text="Ative o Health Connect nas configurações do Android e volte para esta tela." /></div>;
  }

  const types = Array.isArray(hc.types) ? hc.types : ALL;
  const missing = hc.enabled ? types.filter((t) => !granted.includes(t)) : [];
  const otherProfile = hc.enabled && hc.profileId && hc.profileId !== activeProfileId.value
    ? (data.value.profiles || []).find((p) => p.id === hc.profileId)?.name || "outro perfil" : null;

  const ask = async (list) => {
    const now = await requestTypes(list);
    setGranted(now);
    return now;
  };
  const syncNow = async () => {
    const counts = await syncHealth();
    if (counts) toast(countsText(counts));
    else if (hcSync.value.error) toast(hcSync.value.error);
  };
  const turnOn = async () => {
    await saveHc({ enabled: true, types, profileId: activeProfileId.value });
    const now = await ask(types);
    if (types.some((t) => now.includes(t))) await syncNow();
    else toast("Sem permissão, nada é lido. Toque em Permitir acesso.");
  };
  const turnOff = () => confirm({
    title: "Desligar o Health Connect?",
    text: "O app para de ler. Sono e pesagens já importados continuam aqui. Para revogar a permissão, use Abrir Health Connect.",
    action: "Desligar leitura",
    onConfirm: async () => { await saveHc({ enabled: false }); toast("Health Connect desligado"); }
  });
  const toggleType = async (key, on) => {
    const next = on ? [...new Set([...types, key])] : types.filter((t) => t !== key);
    await saveHc({ types: next });
    if (on && hc.enabled && !granted.includes(key)) await ask([key]);
  };

  return (
    <div class="view hc-view">
      {head}
      <p class="muted small hc-lead">Traz do Health Connect o sono, os passos, o peso e a frequência cardíaca em repouso medidos pelo relógio ou por outros apps. Só leitura: o Gym Organizer não grava nada lá.</p>

      <div class="card">
        <div class="switch-row">
          <Tile icon="watch" tone="health" />
          <span class="grow"><span>Ler dados do Health Connect</span><span class="small muted">{hc.enabled ? lastSyncText(hc.lastSync) : "Desligado"}</span></span>
          <Switch tone="health" label="Ler dados do Health Connect" checked={Boolean(hc.enabled)} onChange={(on) => (on ? turnOn() : turnOff())} />
        </div>
      </div>

      {missing.length > 0 && (
        <div class="notice" role="region" aria-labelledby="hc-perm-title">
          <span class="tile health"><Icon name="shield" /></span>
          <div class="grow">
            <h3 id="hc-perm-title">Falta permissão</h3>
            <p class="small muted">Sem permissão o app não lê: {missing.map((t) => HC_TYPES.find(([k]) => k === t)[1].toLowerCase()).join(", ")}.</p>
            <button type="button" class="btn sm health" onClick={() => ask(missing)}>Permitir acesso</button>
            <button type="button" class="ghost health" onClick={() => healthBridge.openSettings()}>Abrir Health Connect</button>
          </div>
        </div>
      )}

      {otherProfile && <p class="small muted hc-profile">Os dados vão para o perfil "{otherProfile}". <button type="button" class="ghost health" onClick={async () => { await saveHc({ profileId: activeProfileId.value }); toast(`Dados agora vão para ${activeProfile.value?.name || "este perfil"}`); }}>Usar este perfil</button></p>}

      <Section id="hc-types" label="O que ler">
        <ul class="group" role="list">
          {HC_TYPES.map(([key, label]) => {
            const on = types.includes(key);
            const allowed = granted.includes(key);
            return (
              <li class="row hc-type" key={key}>
                <Tile icon={ICONS[key]} tone={on ? "health" : ""} />
                <span class="body"><h3>{label}</h3><span class="small muted">{allowed ? "Permitido" : "Sem permissão"}{key === "sleep" ? " · vai para o diário de sono" : key === "weight" ? " · vai para as pesagens" : ""}</span></span>
                <Switch tone="health" label={`Ler ${label.toLowerCase()}`} checked={on} onChange={(v) => toggleType(key, v)} />
              </li>
            );
          })}
        </ul>
        <p class="small faint">Registros que você fez à mão no mesmo dia nunca são substituídos.</p>
      </Section>

      {hc.enabled && (
        <Section id="hc-sync" label="Sincronização">
          <div class="card hc-sync">
            <p class="small muted" aria-live="polite">{sync.busy ? "Lendo o Health Connect…" : sync.error || countsText(sync.counts) || `Última: ${lastSyncText(hc.lastSync)}`}</p>
            <button type="button" class="btn health wide" disabled={sync.busy} aria-busy={sync.busy} onClick={syncNow}><Icon name="refresh" /> Sincronizar agora</button>
            <p class="small faint">Sincroniza sozinho ao abrir o app. Cada leitura cobre no máximo os últimos 30 dias.</p>
          </div>
          <button type="button" class="ghost health" onClick={() => healthBridge.openSettings()}>Abrir Health Connect</button>
        </Section>
      )}

      <p class="small faint">Os dados lidos ficam só neste aparelho e entram no seu backup. Revogue o acesso a qualquer momento no Health Connect.</p>
    </div>
  );
}

// Cartão compacto da aba Saúde (vista Hoje): passos de hoje e FC de repouso. Nada quando desligado.
export function HealthConnectCard({ onOpen, now = Date.now() }) {
  const hc = hcSettings();
  if (!hc.enabled || hc.profileId !== activeProfileId.value) return null;
  const types = Array.isArray(hc.types) ? hc.types : ALL;
  const today = localDateOf(now);
  const steps = hc.cache?.steps?.[today];
  const hrDates = Object.keys(hc.cache?.restingHr || {}).filter((d) => d <= today).sort();
  const hrDate = hrDates.at(-1);
  const hr = hrDate ? hc.cache.restingHr[hrDate] : undefined;
  const showSteps = types.includes("steps"), showHr = types.includes("restingHr");
  if (!showSteps && !showHr) return null;
  return (
    <button type="button" class="card hc-card" onClick={onOpen} aria-label="Abrir Health Connect">
      <span class="hc-card-head"><span class="label">Do Health Connect</span><Icon name="right" class="chev" /></span>
      <span class="hc-card-stats">
        {showSteps && <span><span class="small muted">Passos hoje</span><strong class="num">{steps === undefined ? "—" : steps.toLocaleString("pt-BR")}</strong></span>}
        {showHr && <span><span class="small muted">FC em repouso</span><strong class="num">{hr === undefined ? "—" : `${hr} bpm`}</strong>{hr !== undefined && hrDate !== today && <span class="small muted">{formatDateBR(hrDate).slice(0, 5)}</span>}</span>}
      </span>
    </button>
  );
}
