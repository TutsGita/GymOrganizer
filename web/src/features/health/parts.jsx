// Peças compartilhadas da aba Saúde.
import { Icon } from "../../ui/icons.jsx";
import { reminderBridge } from "../../platform/bridge.js";
import { notifyState, requestNotifications } from "./actions.js";

export const MEDICAL_NOTE = "Lembretes e estimativas não substituem orientação médica.";

export function MedicalNote() {
  return <p class="small faint medical"><Icon name="shield" size={16} /> {MEDICAL_NOTE}</p>;
}

// Aviso de permissão: só aparece no Android, com lembrete ativo e notificação bloqueada.
export function NotifyNotice() {
  const { allowed, denied } = notifyState.value;
  if (allowed !== false) return null;
  return (
    <div class="notice" role="region" aria-labelledby="notify-title">
      <span class="tile health"><Icon name="bell" /></span>
      <div class="grow">
        <h3 id="notify-title">{denied ? "Notificações bloqueadas" : "Ative as notificações"}</h3>
        <p class="small muted">{denied
          ? "Sem permissão, o app não consegue avisar a hora das doses. Ative em Configurações › Notificações."
          : "Os lembretes chegam como notificação na hora de cada dose, com os botões Tomei e Adiar."}</p>
        {denied
          ? <button type="button" class="btn sm health-outline" onClick={() => reminderBridge.openAppNotificationSettings()}>Abrir configurações</button>
          : <button type="button" class="btn sm health" onClick={requestNotifications}>Permitir notificações</button>}
      </div>
    </div>
  );
}
