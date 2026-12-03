# Plano da versão 0.7 (contrato entre as frentes de trabalho)

Este arquivo é a fonte única de verdade enquanto várias frentes mexem no app ao mesmo tempo.
Quem trabalha numa frente lê isto inteiro antes de começar e respeita a divisão de arquivos.

## Regras para todas as frentes

- Não fazer commit, push nem PR. Não rodar emulador, Maestro, Playwright nem testes (decisão do dono do projeto).
- Não rodar `npm run build` (ele sobrescreve `app/src/main/assets/ui`, que é gerado). Para conferir se o JS compila, use
  `cd web && npx vite build --outDir <pasta-temporária>/<sua-frente> --emptyOutDir`.
- Java: para conferir, `.\gradlew.bat --console=plain -q :app:compileDebugJavaWithJavac` (só as frentes que mexem em Java).
- Seguir `DESIGN.md` (lima `--accent` para treino, verde-água `--health` para saúde, alvos de 44 px, `Field` com rótulo
  visível e erro no campo, verbos nos botões, confirmação que nomeia o item, Desfazer em toast quando der).
- Texto da interface em português do Brasil, curto, sem jargão. Sem emojis na interface.
- CSS novo vai num arquivo da própria feature (ex.: `features/workout/workout.css`, importado pelo `.jsx`), como já faz
  `features/coach/coach.css`. Em `web/src/ui/app.css` e `tokens.css` só a frente F (visual) mexe em regras existentes;
  as demais podem acrescentar no máximo poucas linhas no fim, com comentário da frente.
- Arquivos compartilhados (`web/src/app/App.jsx`, `router.js`, `data/store.js`, `platform/bridge.js`,
  `MainActivity.java`, `AndroidManifest.xml`): edições pequenas e pontuais (Edit), relendo o arquivo antes, porque
  outra frente pode ter mudado. Nunca reescrever esses arquivos inteiros.
- Compatibilidade: dados antigos continuam abrindo. Campo novo é sempre opcional. O app legado (`app/src/main/assets`)
  precisa continuar lendo o espelho do localStorage.

## Contrato de dados (campos novos, todos opcionais)

Exercício de ficha (`plan.exercises[i]`, também em `activeSession.plan.exercises[i]`):
- `repsMin`, `repsMax` (números): faixa de repetições. Se existir, `reps` continua igual a `repsMax` para quem não conhece a faixa.
- `rest` (segundos): descanso do exercício; sem ele vale o descanso padrão do treino.
- `group` (texto "A", "B"...): exercícios seguidos com a mesma letra formam bi-set/tri-set/circuito. O descanso só
  começa ao fim da rodada do grupo.

Série no treino ativo (`activeSession.log[i].sets[j]`) e na sessão salva (`sessions[].records[].sets[]`):
- `rpe` (6 a 10, passo 0,5), `note` (até 140 caracteres), `drops` ([{ weight, reps }]) — `drops` e `log[i].method`
  já existem no legado e passam a ser preservados ao finalizar na interface nova.

Ajustes (`settings`):
- `unit`: "kg" (padrão) ou "lb" — só exibição e entrada; tudo continua gravado em kg.
- `onboardingDone`: true depois da folha de primeiro uso.
- `autoBackup`: { treeUri?, every: "workout"|"week"|"off", keep: 5, lastAt? } (frente D).
- `exactAlarms`: true se a pessoa ligou "avisos pontuais" (frente D).

Esquema IndexedDB v4 (frente A2, e só ela mexe em `data/schema.js` e migrações):
- store `goals` { id, profileId, kind: "lift"|"weight"|"reps", exerciseId?, target, unit?, deadline (AAAA-MM-DD), createdAt, doneAt? }
- store `photos` { id, profileId, date, pose: "front"|"side"|"back", file (nome do arquivo no armazenamento interno), createdAt }
- `mesocycles` ganha `programId` opcional (periodização da rotina inteira).
- As duas stores novas entram em `MIRRORED_STORES` (espelho e backup) — `photos` só com os metadados.
- `measurements` ganha `circumferences` opcional { waist, hip, arm, thigh, chest, calf } em cm (sem mudança de esquema).

APIs entre frentes:
- Frente A1 exporta de `web/src/features/workout/edit-session.jsx`: `openSessionEditor(sessionId)` (edita uma sessão
  salva na tela de treino, sem cronômetro) e `openPastSession()` (registra treino esquecido com data e hora).
  A frente A2 põe os botões no Histórico.
- Frente B cria `web/src/domain/templates.js` com fichas-modelo (Full body iniciante, ABC, ABCDE, Upper/Lower, PPL),
  com `repsMin/repsMax` e `rest`, usando ids do catálogo existente.
- Frente D expõe na ponte nativa as funções de arquivo (backup automático, abrir arquivo compartilhado) e a frente B
  usa na página de Ajustes.

## Divisão de arquivos

| Frente | Escopo | Arquivos que são dela |
|---|---|---|
| A1 Treino | treino ativo, ficha, faixa de reps, RPE/nota por série, bi-set, descanso por exercício, aquecimento automático, editar/registrar sessão, kg/lb, anilhas, bugs de drop set e descanso | `domain/workout.js`, `domain/plates.js`, `core/numbers.js`, `features/workout/*`, `features/train/*`, `app/.../PlanPdf.java` |
| A2 Análise | 1RM, exercício sem carga, treinador (volume/frequência por músculo, recuperação, RPE), periodização da rotina, metas com data, relatório, Histórico, página do exercício, esquema v4 | `domain/records.js`, `coach.js`, `periodization.js`, `recovery.js`, `stats.js`, `report.js`, `domain/goals.js` (novo), `features/coach/*`, `features/history/*`, `features/exercise/*`, `features/profile/report.jsx`, `data/schema.js`, `data/migrations/*`, `data/backup/*` |
| B Interface | Início enxuta, primeiro uso com modelos, Perfil + página Ajustes, toast acima da barra de treino, confirmações que nomeiam, selects com rótulo, busca vazia que cria exercício (na biblioteca é da A1: B só pede), lb na tela de ajustes | `features/home/*`, `features/profile/*` (exceto `report.jsx`), `features/search/*`, `domain/templates.js` (novo), `domain/programs.js` |
| C1 Legado e Saúde | CSS-ponte do legado com tokens 0.6 e tema novo, voltar do legado na mesma aba, água na aba Saúde, nutrição na interface nova (diário, metas, TACO/Open Food Facts, código de barras via `GymWellness`) | `app/src/main/assets/*` (legado), `features/health/*`, `features/nutrition/*` (novo), `domain/nutrition.js` (novo) |
| D Android | alarmes exatos opcionais, `goAsync`, threads, minimizar em vez de fechar, `configChanges`, `onDestroy`, tema de abertura, `reportFullyDrawn`, widgets acessíveis e com tema claro, backup automático em pasta, compartilhar ficha como arquivo e abrir arquivo recebido, importar/exportar CSV, `.gitignore` | `app/src/main/java/*` (exceto `PlanPdf.java`), `AndroidManifest.xml`, `app/src/main/res/*`, `app/build.gradle`, `web/src/platform/*`, `web/src/features/import/*` (novo), `web/src/domain/csv.js` (novo), `.gitignore` |
| C2 Corpo (fase 2) | balança BLE na interface nova, medidas, fotos de progresso, corridas/pedais no Histórico, conquistas e missões sobre o domínio novo | `features/body/*` (novo), `features/activities/*` (novo), `domain/achievements.js` (novo) |
| E Health Connect (fase 2) | leitura de sono, passos, peso e FC do relógio | Java/Kotlin novos, `build.gradle`, manifesto |
| F Visual (fase 3) | passada final de unificação visual com `impeccable` | `ui/*`, `DESIGN.md`, CSS das features |

## Frente E — Health Connect (feito)

- Java: `HealthConnectBridge.java` (`window.GymHealth`), API da plataforma `android.health.connect` (Android 14+/API 34+),
  sem Kotlin e sem `androidx.health.connect`. `available()` ("ok" | "old" | "unavailable"), `granted()`, `request(tipos)`
  (evento `gymhealth`), `read(de, até)` em thread própria, até 30 dias (evento `gymhealthdata`), `openSettings()`.
  Passos e FC em repouso por agregação diária do próprio Health Connect; sono e peso lidos registro a registro.
- MainActivity: registro da ponte, `onRequestPermissionsResult` (código 43) e rota `health-connect` quando o Health
  Connect abre a justificativa (`VIEW_PERMISSION_USAGE`). Manifesto: 4 permissões `READ_*` e `activity-alias`
  `.HealthPermissionsRationale`.
- Web: `platform/bridge.js` ganhou `healthBridge`; `features/health-connect/` (`sync.js`, `HealthConnect.jsx`,
  `routes.js`, CSS). Página `open("health-connect")` (linha "Health Connect" em Ajustes), cartão compacto na Saúde › Hoje.
  Sincroniza no boot (`main.jsx`) e ao voltar para o app (no máximo a cada 15 min), e em "Sincronizar agora".
- Contrato de dados (opcional, sem mudança de esquema):
  - `settings.healthConnect = { enabled, types: ["steps","sleep","weight","restingHr"], profileId, lastSync,
    cache: { steps: { "AAAA-MM-DD": n }, restingHr: { "AAAA-MM-DD": bpm } } }`. Passos e FC ficam só neste cache
    (60 dias): é o lugar menos invasivo (sem store nova, sem mexer no `wellness` que o legado reescreve) e já entra no backup.
  - `sleep`: noite importada tem `source: "health-connect"` e **não tem `quality`** (o Health Connect não dá nota);
    a tela de sono mostra "sem nota". Noite manual do mesmo dia nunca é sobrescrita; editar uma importada a torna manual.
  - `measurements`: `source: "health-connect"` e `hcWeight` (peso importado). Pesagem manual do dia não é sobrescrita;
    se o peso for editado depois (peso ≠ `hcWeight`), o registro passa a valer como manual.
  - Os dados vão para o perfil ativo quando o recurso foi ligado (`profileId`); a página permite trocar.
- Extra (pedido do coordenador): aviso "Lembretes podem atrasar alguns minutos" na Saúde › Hoje quando há lembrete
  ativo e `reminderBridge.canExact() === false`, relido no `visibilitychange`.

## Frente F — Visual unificado (feito)

- Auditoria de todas as telas novas com `impeccable` (tokens, ritmo 4/8, raios, tipo, alvos de 44 px, tema claro).
- Tokens novos em `ui/tokens.css`: `--r-full` (pílula) e `--on-failure` (texto sobre o vermelho, por tema; substitui o `#fff` fixo e a regra só do escuro).
- Consolidado em `ui/app.css` e usado pelas features (só classe/marcação no JSX, sem lógica):
  - `.meter` (+ `.lg`, `.record`, `.warn`, `[data-state]`) no lugar de `ach-bar`, `gl-bar`, `co-bar` e `wk-rest-meter`; trilho passou a `--surface-3`.
  - `.sr-only` no lugar de `co-sr`, `hist-sr`, `wk-sr` e `vh`.
  - `.switch-row` no lugar de `hc-switch`, `set-switch` e base de `co-switch-row`.
  - `.hero-line` no lugar de `bd-hero` (Conquistas dependia do CSS do Corpo).
  - `.stats.two` + suporte a `dl` no lugar de `bd-metrics` (grade), `prgrid` e `report-stats`.
  - `.month-nav` também no diário de nutrição (`day-nav` só guarda o recuo).
  - `.tile.warn` no lugar de `co-sev`; `group` nas listas `co-tips` e `gl-list`; contorno `--card-line` em `co-rec`, `co-vol`, `co-note` (antes sem contorno, diferente de `.group`/`.card`).
  - Chip selecionado também por `aria-checked` (removida a cópia em `co-chips`, junto com o `::before` e o `.scroll` duplicados). Removido `co-head` (igual a `.section-head`).
- Correção: a regra da nutrição `.form .chip[aria-pressed]` pintava de verde-água os chips/segmentos de **todo** formulário (ficha, metas, corpo). Agora vale só para `.form.health` (formulários de nutrição, água, doses, sono e estoque).
- px avulsos trocados por tokens (`gap` 4/6 px, raios 2–4/9/14/15 px, `font-size` 12/48 px do gráfico e da balança).
- Legado: `ui-bridge.css` com toast igual ao `.toast`, estado vazio como `.empty`, número grande em 32 px/600, botões com padding 8×16 e espaçamentos 8/24.
- `DESIGN.md` ganhou a tabela "Padrões consolidados", os tokens novos e a seção do legado.
- `impeccable detect` nos CSS/JSX de UI: 0 achados; no HTML gerado: `pulsing-dot` (é o indicador do treino em andamento, dado vivo, mantido) e `monotonous-spacing` (contagem estática do CSS, sem ação). No legado só o halo radial do tema Dracula, já anulado pela ponte.

