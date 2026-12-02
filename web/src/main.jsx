import { render } from "preact";
import "./ui/tokens.css";
import "./ui/app.css";
import "./ui/body-map.css";
import { App } from "./app/App.jsx";
import { boot, bootInfo, data, activeWorkout, settings } from "./data/store.js";
import { loadCatalog } from "./catalog/catalog.js";
import { applyTheme, initialTheme } from "./app/theme.js";
import { workoutOpen } from "./app/router.js";
import { startNative } from "./app/native.js";

applyTheme(initialTheme());
render(<App />, document.getElementById("app"));

boot().then(() => {
  applyTheme(settings.value.theme || initialTheme());
  if (activeWorkout.value) workoutOpen.value = true;
  // Depois do boot: lembretes, eventos de notificação, widgets e a rota pedida (pode trocar a aba ou abrir o treino).
  try { startNative(); } catch (error) { console.warn("ponte nativa", error); }
  loadCatalog(data.value.customExercises).catch(() => {});
}).catch((error) => {
  console.error(error);
  bootInfo.value = { status: "error", error: String(error?.message || error) };
});
