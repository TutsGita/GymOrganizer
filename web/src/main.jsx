import { render } from "preact";
import { useEffect, useState } from "preact/hooks";
import "./ui/tokens.css";
import { openDatabase } from "./data/db.js";
import { migrateLegacyStorage } from "./data/legacy.js";
import { createRepos } from "./data/repos/index.js";
import { ProfileScreen } from "./features/profile/screen.jsx";

// Casca provisória da Fase 1: abre o banco, migra o localStorage legado (sem apagá-lo) e mostra o Perfil.
// O roteador e as 4 abas entram na tarefa 3.0.
function App() {
  const [state, setState] = useState({ status: "loading" });

  useEffect(() => {
    (async () => {
      const db = await openDatabase();
      const result = await migrateLegacyStorage(db, window.localStorage);
      const repos = createRepos(db);
      const [profiles, sessions, active] = await Promise.all([
        repos.profiles.list(), repos.sessions.list(), repos.settings.get("activeProfileId")
      ]);
      profiles.sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
      setState({ status: "ready", migration: result, repos, profiles, sessions, activeProfileId: active?.value });
    })().catch((error) => setState({ status: "error", error: String(error) }));
  }, []);

  if (state.status === "loading") return <main class="page"><p>Carregando…</p></main>;
  if (state.status === "error") return <main class="page"><p>Não foi possível abrir os dados: {state.error}</p></main>;
  const select = async (id) => {
    await state.repos.settings.put({ key: "activeProfileId", value: id });
    setState({ ...state, activeProfileId: id });
  };
  return <ProfileScreen profiles={state.profiles} activeProfileId={state.activeProfileId} sessions={state.sessions} onSelectProfile={select} />;
}

render(<App />, document.getElementById("app"));
