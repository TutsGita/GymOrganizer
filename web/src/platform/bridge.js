// Única porta para as interfaces Java (window.GymBackup, GymWellness, GymPlan, GymScreen).
// No navegador e nos testes, as funções caem num fake que não faz nada.
import { formatKg } from "../core/numbers.js";

const native = (name) => (typeof window !== "undefined" ? window[name] : undefined);

export const bridge = {
  get available() { return Boolean(native("GymBackup")); },
  exportJson(json, filename) {
    const backup = native("GymBackup");
    if (backup) { backup.exportJson(json, filename); return true; }
    if (typeof document === "undefined") return false;
    const link = document.createElement("a");
    link.href = URL.createObjectURL(new Blob([json], { type: "application/json" }));
    link.download = filename;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
    return true;
  },
  // Abre o seletor de arquivos. O Android responde em window.gymBackupLoaded(texto, erro).
  pickJson(onText) {
    window.gymBackupLoaded = (text, error) => onText(text, error);
    const backup = native("GymBackup");
    if (backup) { backup.pickJson(); return; }
    const input = document.createElement("input");
    input.type = "file";
    input.accept = "application/json,.json";
    input.onchange = async () => {
      const file = input.files?.[0];
      if (!file) return;
      if (file.size > 20_000_000) { onText(null, "O arquivo é grande demais para ser um backup."); return; }
      onText(await file.text(), null);
    };
    input.click();
  },
  // Cor da barra de status e de navegação do Android.
  screenColors(top, bottom) { native("GymScreen")?.apply(top, bottom); }
};

export function backupFilename(now = new Date()) {
  const two = (v) => String(v).padStart(2, "0");
  return `gym-organizer-backup-${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}.json`;
}

// Mesmo formato que o app legado envia para PlanPdf.java (uma "etapa" com a ficha).
export function exportPlanPdf(plan, nameOf) {
  const pdf = native("GymPlan");
  const payload = {
    name: plan.name, mode: "Ficha de treino",
    slots: [{ label: "Ficha", name: plan.name, note: plan.note || "", exercises: plan.exercises.map((row) => ({
      name: nameOf(row.id), sets: Number(row.sets) || 1, reps: Number(row.reps) || 1, load: formatKg(Number(row.weight) || 0), note: row.note || ""
    })) }]
  };
  if (pdf) { pdf.exportPdf(JSON.stringify(payload)); return true; }
  return false;
}
