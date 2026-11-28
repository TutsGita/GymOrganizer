import { useEffect } from "preact/hooks";
import { bootInfo, data, activeWorkout } from "../data/store.js";
import { back, confirmState, nav, paletteOpen, sheet, switchTab, toastState, workoutOpen, TABS } from "./router.js";
import { Icon } from "../ui/icons.jsx";
import { HomeScreen } from "../features/home/screen.jsx";
import { TrainScreen } from "../features/train/screen.jsx";
import { PlanPage } from "../features/train/plan.jsx";
import { PlanEditor, ProgramEditor } from "../features/train/edit.jsx";
import { CustomExercise, LibraryScreen } from "../features/train/library.jsx";
import { LiveBar, WorkoutScreen } from "../features/workout/screen.jsx";
import { ExercisePage } from "../features/exercise/screen.jsx";
import { DayPage, HistoryScreen, SessionPage } from "../features/history/screen.jsx";
import { ProfileScreen } from "../features/profile/screen.jsx";
import { Palette } from "../features/search/palette.jsx";

const PAGES = {
  home: HomeScreen, train: TrainScreen, history: HistoryScreen, profile: ProfileScreen,
  plan: PlanPage, "plan-edit": PlanEditor, "program-edit": ProgramEditor, library: LibraryScreen, "custom-exercise": CustomExercise,
  exercise: ExercisePage, session: SessionPage, day: DayPage
};
const TAB_INFO = { home: ["Início", "home"], train: ["Treino", "dumbbell"], history: ["Histórico", "calendar"], profile: ["Perfil", "user"] };

function SheetHost() {
  const current = sheet.value;
  if (!current) return null;
  const close = () => { sheet.value = null; };
  return (
    <div class="scrim" onClick={(e) => { if (e.target === e.currentTarget) close(); }}>
      <div class="sheet" role="dialog" aria-label={current.title || "Opções"}>
        <div class="grab" />
        {current.title && <div class="sheet-head"><h2>{current.title}</h2><button class="iconbtn" type="button" aria-label="Fechar" onClick={close}><Icon name="x" /></button></div>}
        {current.render(close)}
      </div>
    </div>
  );
}

function ConfirmHost() {
  const c = confirmState.value;
  if (!c) return null;
  const close = () => { confirmState.value = null; };
  return (
    <div class="scrim" onClick={(e) => { if (e.target === e.currentTarget) close(); }}>
      <div class="sheet" role="alertdialog" aria-label={c.title}>
        <div class="grab" />
        <h2>{c.title}</h2>
        {c.text && <p class="muted">{c.text}</p>}
        <button class={`btn wide${c.danger ? " danger-btn" : " primary"}`} type="button" onClick={() => { close(); c.onConfirm?.(); }}>{c.action}</button>
        <button class="btn wide" type="button" onClick={close}>Cancelar</button>
      </div>
    </div>
  );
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
  if (info.status === "loading" || !data.value) return <div class="view boot"><p class="muted">Abrindo seus treinos…</p></div>;
  if (info.status === "error") return <div class="view boot"><h1>Não foi possível abrir os dados</h1><p class="muted">{info.error}</p><p class="small muted">Seus dados não foram alterados.</p></div>;

  const { tab, stacks } = nav.value;
  const page = stacks[tab].at(-1);
  const Page = PAGES[page.name] || HomeScreen;
  const hasLive = activeWorkout.value && !workoutOpen.value;
  return (
    <>
      <main class={hasLive ? "has-live" : ""} key={`${tab}-${stacks[tab].length}-${page.name}-${page.id || page.day || ""}`}>
        <Page {...page} />
      </main>
      <LiveBar />
      <nav class="tabbar" aria-label="Navegação principal">
        {TABS.map((key) => (
          <button type="button" key={key} aria-current={tab === key ? "page" : undefined} onClick={() => switchTab(key)}>
            <Icon name={TAB_INFO[key][1]} size={22} /><span>{TAB_INFO[key][0]}</span>
          </button>
        ))}
      </nav>
      {workoutOpen.value && <WorkoutScreen />}
      {paletteOpen.value && <Palette />}
      <SheetHost />
      <ConfirmHost />
      <Toast />
    </>
  );
}
