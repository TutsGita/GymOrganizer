import { render } from "preact";
import "./ui/tokens.css";
import "./ui/app.css";
import "./ui/body-map.css";
import { App } from "./app/App.jsx";
import { ErrorGuard } from "./app/ErrorGuard.jsx";
import { boot, bootInfo, data, activeWorkout, settings } from "./data/store.js";
import { loadCatalog } from "./catalog/catalog.js";
import { applyTheme, initialTheme } from "./app/theme.js";
import { workoutOpen } from "./app/router.js";
import { startNative } from "./app/native.js";
import { bridge } from "./platform/bridge.js";
import { startHealthSync } from "./features/health-connect/sync.js"; // frente E

applyTheme(initialTheme());
render(
  <ErrorGuard onLeave={() => window.location.reload()} leaveLabel="Reabrir o app"><App /></ErrorGuard>,
  document.getElementById("app")
);

boot().then(() => {
  applyTheme(settings.value.theme || initialTheme());
  if (activeWorkout.value) workoutOpen.value = true;
  // Frente D: a interface com dados pintou pela primeira vez -> reportFullyDrawn no Android.
  requestAnimationFrame(() => requestAnimationFrame(() => bridge.ready()));
  // Depois do boot: lembretes, eventos de notificação, widgets e a rota pedida (pode trocar a aba ou abrir o treino).
  try { startNative(); } catch (error) { console.warn("ponte nativa", error); }
  try { startHealthSync(); } catch (error) { console.warn("health connect", error); } // frente E: só se ligado
  loadCatalog(data.value.customExercises).catch(() => {});
}).catch((error) => {
  console.error(error);
  bootInfo.value = { status: "error", error: String(error?.message || error) };
});
