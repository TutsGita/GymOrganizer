// Páginas novas para o roteador (PAGES em App.jsx espalha COACH_PAGES). Navegue com open(nome, parâmetros).
//   coach                  -> CoachPage        (sem parâmetros)
//   recovery               -> RecoveryPage     (sem parâmetros)
//   mesocycle { id }       -> MesocyclePage    (id do registro em `mesocycles`)
//   goal-edit { id?, kind?, exerciseId? } -> GoalEditPage (criar/editar/excluir meta; 0.7)
import { CoachPage } from "./CoachPage.jsx";
import { RecoveryPage } from "./Recovery.jsx";
import { MesocyclePage } from "./MesocyclePage.jsx";
import { GoalEditPage } from "./goals.jsx";

export const COACH_PAGES = { coach: CoachPage, recovery: RecoveryPage, mesocycle: MesocyclePage, "goal-edit": GoalEditPage };
