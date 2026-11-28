// Única porta para as interfaces Java (window.GymBackup, GymWellness, GymPlan, GymScreen).
// No navegador e nos testes, as funções caem num fake que não faz nada.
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
    URL.revokeObjectURL(link.href);
    return true;
  }
};
