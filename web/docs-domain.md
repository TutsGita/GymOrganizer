# Domínio e dados (0.6): API para a interface

Regras puras em `src/domain/` (sem DOM, sem banco, determinísticas quando `now` é passado) e camada de dados em `src/data/`. A tela só chama estas funções; não calcula nada. Testes em `tests/*.test.js` (`npm test`).

Convenções:

- Datas de calendário são texto `"AAAA-MM-DD"` e horários `"HH:MM"` (00:00 a 23:59), sem fuso. `now` é epoch em ms; as funções convertem para o relógio local do aparelho.
- Textos para o usuário saem em português do Brasil. Validações devolvem `{ valid, errors: { campo: "mensagem" } }`.
- Funções que recebem listas nunca alteram a entrada.

## Dados (esquema v3)

### Stores novas (`src/data/schema.js`)

| Store | Chave | Índices | Registro |
| --- | --- | --- | --- |
| `reminders` | `id` | `profileId` | `{ id, profileId, kind: "medicine" \| "supplement", name, dose?, notes?, schedule, active, createdAt }` |
| `reminderLog` | `id` | `profileId`, `reminderId` | `{ id, reminderId, profileId, date, time, status: "taken" \| "skipped" \| "snoozed", at }` |
| `sleep` | `id` | `profileId` | `{ id, profileId, date (dia em que acordou), bedtime, wake, quality: 1–5, notes?, awakenings? }` |
| `mesocycles` | `id` | `profileId` | ver [Periodização](#periodização) |

`schedule = { type: "daily" | "weekly" | "monthly" | "interval", times: ["HH:MM", ...], weekdays?: [0–6, domingo = 0], dayOfMonth?: 1–31, everyDays?: N, startDate, endDate? }`.

Ids sugeridos: lembrete `newId("lembrete")` (ou o que `normalizeReminder` gera), dose `logId(reminderId, date, time)` (uma por dose: marcar de novo substitui), sono `"<perfil>:<data>"` (uma noite por dia), mesociclo `newId("meso")`.

### Upgrade v2 → v3 (`src/data/migrations/v2-to-v3.js`, chamado por `openDatabase`)

- Só cria as stores e os índices que faltam. Nenhum registro existente é convertido.
- Antes, dentro da mesma transação, grava em `snapshots` um backup v2 completo do que existia (`reason: "antes de atualizar o banco da versão 2 para a 3"`, `backup` restaurável com `parseBackup`/`importBackup`). Se a cópia falhar, o upgrade é desfeito e o banco continua v2.

### Espelho do localStorage

As stores novas entram no espelho v1 (`localStorage["gym-organizer-v1"]`) dentro de `v2.collections = { reminders: [...], reminderLog: [...], sleep: [...], mesocycles: [...] }` (só as que têm registros). O app legado preserva `v2` (o `readState` espalha o objeto salvo e o `save` grava tudo), então elas sobrevivem:

- ao backup automático do Android, que só copia o Local Storage;
- à releitura (`resyncFromLegacy`) quando a interface anterior muda os dados;
- a um downgrade para a 0.5 (que guarda `collections` como um ajuste comum e o devolve ao espelho).

Coleção desconhecida dentro de `collections` (de uma versão mais nova) vai para o ajuste `collectionsExtra` e volta intacta ao espelho. Valor fora do formato faz a verificação de ida e volta acusar perda, e nada é gravado.

O registro de doses cresce com o uso (cerca de 150 bytes por dose; 2 lembretes diários dão uns 110 KB por ano no espelho).

### Backup (`src/data/backup/backup.js`)

- Exporta `{ type: "gym-organizer-backup", format: 3, schemaVersion: 3, appVersion, exportedAt, data: { <store>: [...] } }`, com as 4 stores novas.
- `format` subiu para 3 para as versões anteriores recusarem com "O backup foi criado por uma versão mais nova do app. Atualize o Gym Organizer.": a 0.5 aceita até 2 e a 0.4.x só 1. Esta versão também recusa `schemaVersion` maior que 3.
- Importa: backup v3, backup v2 da 0.5 (as stores novas ficam vazias), backup v1 da 0.4.2 e o blob cru. `parseBackup(text)` → `{ stores, source: "v3" | "v2" | "v1" | "v1-raw" }` ou `{ error }`.
- Importar substitui tudo (inclusive lembretes e sono, que ficam vazios num backup v2) e guarda antes o estado atual em `snapshots`. Mostre os totais de `backupCounts(stores)` no resumo.
- Registro sem a chave da store é recusado com mensagem (`O backup está corrompido: "reminders" tem um registro sem "id".`). Nas stores novas também são obrigatórios: `profileId` e `name` + `schedule` (lembretes), `profileId`, `reminderId`, `date` e `time` (doses), `profileId` e `date` (sono), `profileId` (mesociclos).

### Repositórios (`src/data/repos/index.js`)

```js
const repos = createRepos(db);
repos.reminders.listByProfile("personal");
repos.reminderLog.listBy("reminderId", "lembrete-1");   // qualquer índice da store
await remindersFor(db, profileId);    // ativos primeiro, por nome
await reminderLogFor(db, reminderId); // por data e horário
await deleteReminder(db, reminderId); // apaga o lembrete e as doses numa transação; devolve quantas doses
await sleepFor(db, profileId);        // por data
await mesocyclesFor(db, profileId);   // mais novo primeiro
```

### Estado da interface (`src/data/store.js`)

Sinais novos do perfil ativo: `myReminders`, `myReminderLog`, `mySleep`, `myMesocycles`. Gravação como as outras stores: `put("reminders", registro)`, `remove("sleep", id)`. Para apagar lembrete com o histórico de doses: `removeReminder(id)`.

## Lembretes (`src/domain/reminders.js`)

Regras iguais às de `ReminderRule.java`/`ReminderCalc.java`: `startDate` e `endDate` inclusivos; semanal pelos `weekdays` (domingo = 0); mensal no `dayOfMonth`, caindo no último dia em mês curto (31 → 30/04, 28 ou 29/02); intervalo a cada `everyDays` dias contando de `startDate`; horários repetidos contam uma vez; lembrete com `active: false` está pausado e não tem doses.

| Função | Retorno |
| --- | --- |
| `occurrencesOn(reminder, date)` | `["08:00", "20:00"]` ou `[]` |
| `scheduleOccursOn(schedule, date)` | `boolean` (ignora `active` e horários) |
| `nextOccurrence(reminder, from)` | `{ date, time, at }` ou `null`. `from`: `"AAAA-MM-DD"` (desde o começo do dia), `"AAAA-MM-DDTHH:MM"`, epoch ou `Date` (estritamente depois do minuto) |
| `dueToday(reminders, logs, now, { lateAfterMinutes = 30 })` | doses de hoje em ordem de horário: `{ reminderId, reminder, name, kind, dose, date, time, at, minutesUntil, status, log, snoozedUntil }` |
| `adherence(reminder, logs, days = 7, now)` | `{ days, expected, taken, skipped, missed, rate, percent }` |
| `summarizeSchedule(schedule)` | texto curto |
| `validateReminder(input)` | `{ valid, errors }` |
| `normalizeReminder(input, { now, id })` | registro limpo para `put("reminders", ...)` |
| `makeLog(reminder, date, time, status, at)` / `logId(...)` | registro de `reminderLog` |
| `mergeLogs(a, b)` | junta registros; por dose fica o de maior `at` |
| `logsFromNativeEvents(events, reminders)` | converte `GymReminders.pullEvents()` em registros |
| `toNativeRules(reminders, { profileNameOf })` | lista para `GymReminders.sync(json)`: só ativos e válidos |

`status` em `dueToday`: `"tomado"`, `"pulado"`, `"pendente"` (antes de 30 min do horário, ou adiada há menos de 15 min) e `"atrasado"`. Doses marcadas para antes do momento em que o lembrete foi criado (`createdAt`) não são cobradas nem aparecem em `dueToday`, a não ser que tenham registro. Em `adherence`, a dose de hoje só conta depois de atrasada ou registrada, e lembrete pausado devolve `rate: null, paused: true`. Como no Java, `times` com mais de 24 itens (contando repetidos) é recusado.

```js
summarizeSchedule({ type: "daily", times: ["08:00"], startDate: "2026-12-01" })          // "Todo dia às 08:00"
summarizeSchedule({ type: "daily", times: ["20:00", "08:00"], startDate })                // "Todo dia às 08:00 e 20:00"
summarizeSchedule({ type: "weekly", weekdays: [1], times: ["20:00"], startDate })         // "Toda segunda às 20:00"
summarizeSchedule({ type: "weekly", weekdays: [1, 2, 3, 4, 5], times: ["07:00"], startDate }) // "De segunda a sexta às 07:00"
summarizeSchedule({ type: "monthly", dayOfMonth: 5, times: ["09:00"], startDate })        // "Dia 5 de cada mês às 09:00"
summarizeSchedule({ type: "monthly", dayOfMonth: 31, times: ["09:00"], startDate })       // "Dia 31 de cada mês (ou o último dia do mês) às 09:00"
summarizeSchedule({ type: "interval", everyDays: 3, times: ["09:00"], startDate, endDate: "2026-12-31" }) // "A cada 3 dias às 09:00 até 31/12/2026"

const { valid, errors } = validateReminder(form); // errors.name = "Informe o nome.", errors.times = "Adicione pelo menos um horário." ...
if (valid) await put("reminders", normalizeReminder(form, { id: newId("lembrete") }));
await put("reminderLog", makeLog(reminder, "2026-12-02", "08:00", "taken"));
```

## Recuperação muscular (`src/domain/recovery.js`)

`estimateRecovery(sessions, { now, lookup, profileId, muscles })` → um item por grupo muscular (os 20 do mapa), do menos ao mais recuperado:

```js
{ muscle: "chest", name: "peito", size: "grande", recovery: 20, state: "fadigada",
  hoursSince: 12, lastAt, readyAt /* epoch em que chega a 90%, ou null */, hoursToReady: 42, recentLoad: 4 }
```

`recoveryByMuscle(lista)` dá um `Map`, `recoveryState(pct)` o estado e `RECOVERY_STATES` o rótulo ("Pronta para treinar", "Recuperando", "Fadigada"). `lookup(id)` é o `getExercise` do catálogo (para os secundários).

Modelo (estimativa, não diagnóstico; premissas completas no topo do arquivo):

1. Série de trabalho vale 1 para primários e 0,5 para secundários, vezes a intensidade: `0,4 + (esforço − 0,6) × 1,5` (0,4 a 1), com esforço = 1RM estimado da série ÷ melhor 1RM do exercício até ali. Sem carga, 0,8. "Até a falha" = 1.
2. Janela base: 72 h músculos grandes, 48 h médios, 36 h bíceps/tríceps, 24 h antebraço, panturrilha, abdômen, oblíquos, pescoço e tibial. Escala com o volume `× (0,5 + 0,5 × carga ÷ 6)`, limitada a 0,5–1,5.
3. Fadiga inicial `carga ÷ 4` (0,2 a 1), caindo em linha reta até o fim da janela. Sessões próximas somam fadiga, e a fadiga que sobrou alonga a janela seguinte em até 50%.
4. `fresca` ≥ 90%, `recuperando` 50–89%, `fadigada` < 50%. Sem estímulo em 8 dias = 100%.

## Periodização

`src/domain/periodization.js`. Modelos `linear`, `undulating` (ondulatório diário) e `block`, de 4 a 8 semanas, sempre com a última de deload.

```js
const meso = generateMesocycle(plan, { model: "linear", weeks: 5, sessions: mySessions.value, lookup: getExercise, now, id: newId("meso") });
await put("mesocycles", meso);

const copy = applyWeek(plan, meso, { week: meso.currentWeek, day: 0 }); // a ficha original não muda
await put("plans", copy);                                                // id fixo "<ficha>~<meso>": a semana seguinte substitui a cópia

const where = detectWeek(meso, mySessions.value, { now });  // { week, completedWeeks, sessionsThisWeek, nextDay, calendarWeek, weekStart, finished }
await put("mesocycles", setWeek(meso, where.week));
advanceWeek(meso, { now }); previousWeek(meso);              // na última semana, avançar põe status "done"
describeWeek(meso, 2);    // "Semana 2 de 5 · Progressão · 8–10 reps a ~71% do 1RM (RPE 8)"
weekTargets(meso, 2, 0);  // [{ exerciseId, sets, repsMin, repsMax, reps, pct, weight, rir, rpe, deload }]
validateMesocycleOptions({ model, weeks, startDate }); // { valid, errors }
```

Registro do mesociclo: `{ id, profileId, planId, planName, model, weeks, deloadWeek, startDate (segunda da semana de criação), currentWeek, status: "active" | "done", useRpe, createdAt, finishedAt?, exercises: [{ exerciseId, baseSets, base1rm, source: "histórico" | "ficha" | null, isolation, roundTo }], weekPlan: [{ week, phase, label, deload, days: [{ label, repsMin, repsMax, rir, rpe, pct, setsDelta }] }] }`.

A cópia aplicada leva em cada exercício `sets`, `reps` (topo da faixa), `weight` e `target: { repsMin, repsMax, pct, rir, rpe }`, e no topo `sourcePlanId`, `mesocycleId`, `mesoWeek`, `mesoDay`, `generated: true`. O treinador usa `target.repsMax` para sugerir carga.

Premissas: % de carga pela Epley invertida, `1 ÷ (1 + (repsMax + RIR) ÷ 30)`, e RPE = 10 − RIR. 1RM de referência = melhor 1RM estimado dos últimos 90 dias; sem histórico, carga × reps da ficha; peso corporal sem carga. Linear: 12 → 6 reps e RIR 3 → 1. Ondulatório: Força 4–6, Hipertrofia 8–10 e Resistência 12–15 alternando por sessão (`day` 0, 1, 2), RIR 3 → 1 ao longo das semanas. Blocos: Acumulação 10–12 (+1 série), Intensificação 6–8 e Realização 3–5 (−1 série). Deload: metade das séries, 8–10 reps a ~60%. Isolados não descem de 8 reps. Cargas arredondadas a 2 kg (halteres), 4 kg (kettlebell) ou 2,5 kg. A semana avança por semanas de calendário com pelo menos uma sessão da ficha (pelo `mesocycleId`/`planId` gravado na sessão ou pelo nome); semana sem treino não avança.

## Substituição (`src/domain/substitution.js`)

```js
suggestSubstitutes("Barbell_Bench_Press_-_Medium_Grip", allExercises(), {
  sessions: mySessions.value, unavailableEquipment: ["barbell"], spareMuscles: [], limit: 8
});
// [{ id: "Dumbbell_Bench_Press", exercise, score, reason: "Mesmo músculo, sem barra, você já fez", reasons, timesDone, pattern }, ...]
```

Usa os campos reais do catálogo mesclado (`primaryMuscles`, `secondaryMuscles`, `equipment`, `force`, `mechanic`, `level`, `category`, `name`/`originalName`; os itens do wger não têm `force`/`mechanic`/`level` e esses critérios ficam neutros). O candidato precisa dividir um músculo primário com o alvo. Saem: equipamento indisponível, músculo a poupar como primário, alongamento/cardio/pliometria (se o alvo não for). Pontos: sobreposição de primários e secundários, mesmo padrão de movimento (`movementPattern`, por nome em inglês e português), força, mecânica, equipamento, nível e, com peso alto, exercícios que a pessoa já fez. Equipamentos válidos para `unavailableEquipment`: chaves de `EQUIPMENT_NAMES` (`barbell`, `dumbbell`, `cable`, `machine`, `body only`, `kettlebells`, `bands`, `e-z curl bar`, ...).

## Sono (`src/domain/sleep.js`)

```js
sleepMinutes({ bedtime: "23:30", wake: "07:00" })              // 450 (atravessa a meia-noite)
averageSleep(mySleep.value, { days: 7, now })                   // { days, nights, minutes, hours, quality, awakenings }
sleepDebt(mySleep.value, { days: 7, goalHours: 8, now })        // { goalMinutes, nights, minutes, hours, surplusMinutes, nightsBelowGoal }
scheduleConsistency(mySleep.value, { days: 14, now })           // { enough, bedtime: "23:30", wake: "07:05", bedtimeSd, wakeSd, score, label: "regular" | "variável" | "irregular" }
sleepTrend(mySleep.value, { days: 7, now })                     // { current, previous, deltaMinutes, direction: "subindo" | "caindo" | "estável", enough }
sleepPerformance(mySleep.value, mySessions.value)               // { enough, pairs, r, strength, direction, restedAvg, shortAvg, differencePct, text }
sleepSummary(mySleep.value, mySessions.value, { now, goalHours }) // tudo junto
validateSleep(input); normalizeSleep(input);                    // id padrão "<perfil>:<data>"
formatDuration(450)                                             // "7 h 30"
```

Uma noite por data; noites sem registro não viram zero. Dívida = Σ (meta − dormido), sem ficar negativa. Regularidade usa média e desvio circulares (até 30 min = regular, até 60 = variável). Tendência compara os últimos N dias com os N anteriores (3+ noites em cada; menos de 20 min = estável). Sono × desempenho liga a noite (data = dia do treino) ao desempenho do treino (1RM estimado ÷ melhor anterior, média dos exercícios) e só conclui com 8+ pares, sempre lembrando que correlação não é causa.

## Treinador (`src/domain/coach.js`)

```js
const tips = analyze({
  now, profileId: activeProfileId.value,
  sessions: mySessions.value, plans: myPlans.value, measurements: myMeasurements.value,
  wellness: myWellness.value, reminders: myReminders.value, reminderLog: myReminderLog.value,
  sleep: mySleep.value, mesocycles: myMesocycles.value,
  lookup: getExercise, nameOf: exerciseName,
  goals: { sleepHours: 8, proteinGrams: undefined, weight: undefined },
  dismissed: settings.value.coachDismissed   // ids, ou { id: epoch até quando fica oculto }
});
// [{ id: "carga:Barbell_Squat", kind: "carga", severity: "destaque", title, text, action?, evidence }, ...]
```

Ordem: `aviso`, `destaque`, `info`; depois a ordem das regras; depois o id. O id é fixo por regra e alvo, então a UI pode guardar as dispensas num ajuste (sugestão: `settings.coachDismissed = { id: até }`). `action.type` possíveis: `increase-load` (`exerciseId`, `from`, `to`), `add-exercise` (`muscles`), `deload`, `substitute` (`exerciseId`), `open-reminder` (`reminderId`), `start-workout`.

| Regra (id) | Quando | Severidade |
| --- | --- | --- |
| `carga:<exercício>` | 2 últimas sessões (a última há até 21 dias) com todas as séries no topo da faixa da ficha (`target.repsMax` ou `reps`) e carga sem cair. Incremento: `loadIncrement` (halteres 2 kg, kettlebell 4, barra 5 em pernas a partir de 40 kg ou 2,5, máquina/polia 5 a partir de 50 kg ou 2,5; no máximo 10% da carga, mínimo 1 kg). Até 3 dicas. | destaque |
| `equilibrio:empurrar-puxar` | 28 dias, 20+ séries de tronco; empurrar ÷ puxar > 1,5 / < 0,67 | aviso / info |
| `equilibrio:superior-inferior` | 28 dias, 20+ séries; pernas < 25% / tronco < 25% | aviso / info |
| `negligenciado:<grupo>` | 6+ treinos em 28 dias e peito, costas, ombros, quadríceps, posteriores ou glúteos sem nenhuma série (nem secundária). Até 3. | info |
| `forca:<exercício>` | exercício principal (até 5; 4+ sessões em 56 dias, 21+ dias de intervalo); reta do 1RM ≥ +1%/semana / ≤ −1,5%/semana | destaque / aviso |
| `plato:<exercício>` | 3+ sessões em 28 dias e 2+ nos 28 anteriores, melhor 1RM recente sem passar o anterior em mais de 1% | info |
| `deload` | 2+ principais em platô ou queda, ou 1+ com 8+ semanas seguidas de treino; não aparece com mesociclo ativo | aviso |
| `peso:tendencia` | 3+ pesagens em 28 dias cobrindo 14+ dias. Perder: até −1%/semana = no ritmo, mais rápido = aviso. Ganhar: +0,1% a +0,75%/semana (massa muscular até +0,5%). Sem meta: ≥ 0,5 kg/semana. | destaque / aviso / info |
| `proteina:queda` | média de 7 dias (3+ dias registrados) < 80% da média de 28 (10+ dias) | aviso |
| `proteina:meta` | média de 7 dias < 90% da meta própria (aviso) ou da referência de 0,8 g/kg do último peso, a mesma do app anterior (info) | aviso / info |
| `sono:curto` | 4+ noites em 7 dias e 3+ com 1 h ou mais abaixo da meta | aviso |
| `sono:qualidade` | mesma janela, nota média ≤ 2,5 | aviso |
| `adesao:<lembrete>` | ativo, 5+ doses esperadas em 14 dias e adesão < 70% | aviso (remédio) / info (suplemento) |
| `inatividade` | 7+ dias sem treinar / 14+ | info / aviso |
| `primeiro-treino` | nenhum treino ainda | info |

Meta de peso: `wellness.nutritionGoal.type` (`lose`, `gain`, `muscle`, `maintain`, gravado pela nutrição) ou `goals.weight`. Proteína: `wellness.meals[dia]` com `protein` por 100 g e `portion`, como a nutrição grava; alimentos sem proteína informada ficam de fora e dias sem nenhum ficam de fora da média. Textos de saúde, peso, sono e remédio trazem cautela e nunca sugerem dose. Todos os limiares estão em `COACH_THRESHOLDS`.

## Calendário (`src/domain/calendar.js`)

Utilitários usados pelos módulos acima: `dayNumber`, `fromDayNumber`, `addDays`, `diffDays`, `weekdayOf` (domingo = 0), `daysInMonth`, `mondayOf`, `toMinutes`, `fromMinutes`, `localDateOf`, `localTimeOf`, `localEpoch`, `formatDateBR` ("31/12/2026"), `joinPt` ("a, b e c"), `isValidDate`, `isValidTime`.
