// Páginas novas para o roteador (PAGES em App.jsx). Navegue com open(nome, parâmetros).
//   coach                  -> CoachPage        (sem parâmetros)
//   recovery               -> RecoveryPage     (sem parâmetros)
//   mesocycle { id }       -> MesocyclePage    (id do registro em `mesocycles`)
import { CoachPage } from "./CoachPage.jsx";
import { RecoveryPage } from "./Recovery.jsx";
import { MesocyclePage } from "./MesocyclePage.jsx";

export const COACH_PAGES = { coach: CoachPage, recovery: RecoveryPage, mesocycle: MesocyclePage };
