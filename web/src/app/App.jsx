import { useEffect, useRef } from "preact/hooks";
import { bootInfo, data, activeWorkout } from "../data/store.js";
import { back, confirmState, nav, paletteOpen, sheet, switchTab, toastState, workoutOpen, TABS, openIn } from "./router.js";
import { ErrorGuard } from "./ErrorGuard.jsx";
import { Icon } from "../ui/icons.jsx";
import { GridMark } from "../ui/kit.jsx";
import { ProgressScreen } from "../features/progress/screen.jsx";
import { TrainScreen } from "../features/train/screen.jsx";
import { PlanPage } from "../features/train/plan.jsx";
import { PlanEditor, ProgramEditor } from "../features/train/edit.jsx";
import { CustomExercise, LibraryScreen } from "../features/train/library.jsx";
import { LiveBar, WorkoutScreen } from "../features/workout/screen.jsx";
import { WorkoutDone } from "../features/workout/done.jsx";
import { SessionEditor } from "../features/workout/edit-session.jsx"; // frente A1
import { ExercisePage } from "../features/exercise/screen.jsx";
import { DayPage, SessionPage } from "../features/history/screen.jsx";
import { ProfileScreen } from "../features/profile/screen.jsx";
import { HealthScreen } from "../features/health/screen.jsx";
import { ReminderEditor } from "../features/health/editor.jsx";
import { SleepEditor } from "../features/health/sleep.jsx";
import { Palette } from "../features/search/palette.jsx";
import { COACH_PAGES } from "../features/coach/routes.js";
import { IMPORT_PAGES } from "../features/import/routes.js"; // frente D: auto-backup, csv, plan-import
import { NUTRITION_PAGES } from "../features/nutrition/routes.js"; // frente C1
import { BODY_PAGES } from "../features/body/routes.js"; // frente C2: corpo, balança, medidas, fotos
import { ACTIVITY_PAGES } from "../features/activities/routes.js"; // frente C2: corridas e pedais, conquistas
import { HEALTH_CONNECT_PAGES } from "../features/health-connect/routes.js"; // frente E
import { ReportPage } from "../features/profile/report.jsx";
import { SettingsPage } from "../features/profile/settings.jsx"; // frente B

const PAGES = {
  train: TrainScreen, library: LibraryScreen, progress: ProgressScreen, health: HealthScreen, profile: ProfileScreen,
  plan: PlanPage, "plan-edit": PlanEditor, "program-edit": ProgramEditor, "custom-exercise": CustomExercise,
  exercise: ExercisePage, session: SessionPage, "workout-done": WorkoutDone, day: DayPage,
  "reminder-edit": ReminderEditor, "sleep-edit": SleepEditor, report: ReportPage,
  settings: SettingsPage, // frente B
  "session-edit": SessionEditor, // frente A1: editar sessão salva / registrar treino passado
  ...COACH_PAGES,
  ...IMPORT_PAGES, // frente D
  ...NUTRITION_PAGES, // frente C1: food, nutrition-goals, water
  ...BODY_PAGES, // frente C2
  ...ACTIVITY_PAGES, // frente C2
  ...HEALTH_CONNECT_PAGES // frente E: health-connect
};
// [rótulo, ícone, tom]. A aba Saúde usa o verde-água; as outras, o azul.
const TAB_INFO = {
  train: ["Treinar", "dumbbell"], library: ["Exercícios", "clip"], progress: ["Progresso", "chart"], health: ["Saúde", "heart", "health"]
};

// Ao abrir uma camada, o foco vai para dentro dela; ao fechar, volta para quem a abriu.
function useLayerFocus(ref, initial) {
  useEffect(() => {
    const opener = document.activeElement;
    const target = (initial && ref.current?.querySelector(initial)) || ref.current;
    target?.focus?.({ preventScroll: true });
    return () => { if (opener && document.contains(opener)) opener.focus?.({ preventScroll: true }); };
  }, []);
}

function SheetBody({ current, close }) {
  const ref = useRef();
  useLayerFocus(ref);
  return (
    <div class="scrim" onClick={(e) => { if (e.target === e.currentTarget) close(); }}>
      <div class="sheet" ref={ref} tabIndex={-1} role="dialog" aria-modal="true" aria-label={current.title || "Opções"}>
        <div class="grab" />
        {current.title && <div class="sheet-head"><h2>{current.title}</h2><button class="iconbtn" type="button" aria-label="Fechar" onClick={close}><Icon name="x" /></button></div>}
        {current.render(close)}
      </div>
    </div>
  );
}

function SheetHost() {
  const current = sheet.value;
  if (!current) return null;
  return <SheetBody current={current} close={() => { sheet.value = null; }} />;
}

function ConfirmBody({ c, close }) {
  const ref = useRef();
  useLayerFocus(ref, "[data-cancel]");
  return (
    <div class="scrim" onClick={(e) => { if (e.target === e.currentTarget) close(); }}>
      <div class="sheet confirm" ref={ref} role="alertdialog" aria-modal="true" aria-labelledby="confirm-title" aria-describedby={c.text ? "confirm-text" : undefined}>
        <div class="grab" />
        <h2 id="confirm-title">{c.title}</h2>
        {c.text && <p class="muted" id="confirm-text">{c.text}</p>}
        <div class="confirm-actions">
          <button class={`btn wide${c.danger ? " danger-btn" : " primary"}`} type="button" onClick={() => { close(); c.onConfirm?.(); }}>{c.action}</button>
          <button class="btn wide" type="button" data-cancel onClick={close}>Cancelar</button>
        </div>
      </div>
    </div>
  );
}

function ConfirmHost() {
  const c = confirmState.value;
  if (!c) return null;
  return <ConfirmBody c={c} close={() => { confirmState.value = null; }} />;
}

function Toast() {
  const t = toastState.value;
  if (!t) return null;
  return <div class="toast" role="status">{t.message}{t.undo && <button type="button" onClick={() => { toastState.value = null; t.undo(); }}>Desfazer</button>}</div>;
}

export function App() {
  useEffect(() => {
    window.gymBack = () => back();
    const onKey = (e) => {
      const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName || "");
      if ((e.key === "k" && (e.ctrlKey || e.metaKey)) || (e.key === "/" && !typing)) { e.preventDefault(); paletteOpen.value = true; }
      if (e.key === "Escape" && !paletteOpen.value) back();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);

  const info = bootInfo.value;
  if (info.status === "error") return <div class="view boot"><GridMark size={44} /><h1>Não foi possível abrir os dados</h1><p class="muted">{info.error}</p><p class="small muted">Seus dados não foram alterados.</p></div>;
  if (info.status === "loading" || !data.value) return <div class="view boot" aria-busy="true"><GridMark size={44} busy /><p class="muted">Abrindo seus treinos…</p></div>;

  const { tab, stacks } = nav.value;
  const page = stacks[tab].at(-1);
  const Page = PAGES[page.name] || TrainScreen;
  const hasLive = activeWorkout.value && !workoutOpen.value;
  return (
    <>
      <main class={hasLive ? "has-live" : ""} key={`${tab}-${stacks[tab].length}-${page.name}-${page.id || page.day || ""}`}>
        <ErrorGuard onLeave={() => (page.name === TABS[0] ? switchTab("library") : openIn(TABS[0], TABS[0]))}
          leaveLabel={page.name === TABS[0] ? "Ir para Exercícios" : "Ir para Treinar"}><Page {...page} /></ErrorGuard>
      </main>
      <LiveBar />
      {page.name !== "workout-done" && <nav class="tabbar" aria-label="Navegação principal">
        {TABS.map((key) => {
          const [label, icon, tone] = TAB_INFO[key];
          return (
            <button type="button" key={key} class={tone || undefined} aria-current={tab === key ? "page" : undefined} onClick={() => switchTab(key)}>
              <span class="tab-ic"><Icon name={icon} size={22} /></span><span class="tab-label">{label}</span>
            </button>
          );
        })}
      </nav>}
      {workoutOpen.value && (
        <ErrorGuard overlay onLeave={() => { workoutOpen.value = false; }} leaveLabel="Minimizar treino"><WorkoutScreen /></ErrorGuard>
      )}
      {paletteOpen.value && <Palette />}
      <SheetHost />
      <ConfirmHost />
      <Toast />
    </>
  );
}
