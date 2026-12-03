# Segurança e preparo para a Google Play

Revisão de 02/12/2026, versão 0.6.0 (`versionCode 12`), branch `feat/v0.6-redesign-saude-coach`. Atualizado para a 0.7 em 03/12/2026 (frente D: alarmes exatos opcionais, `goAsync`, backup em pasta, ficha como arquivo, CSV).

## Resumo

- O atualizador por APK do GitHub foi **removido** (violava a política da Play).
- `INTERNET` **continua**: consultas de alimentos e vídeos de exercícios usam a rede. A interface (WebView) segue sem rede.
- Nenhum segredo encontrado no código, nos recursos, no Gradle nem no histórico git (27 commits verificados).
- Release com R8 (minify + shrinkResources), `targetSdk 36` e assinatura lida de `keystore.properties`, que fica fora do git.

## O que foi checado

| Item | Resultado |
| --- | --- |
| Auto-atualização fora da Play | `AppUpdates` baixava o APK das Releases do GitHub e chamava o instalador com `REQUEST_INSTALL_PACKAGES` + `UpdateApkProvider` (FileProvider). Isso viola a política de Abuso de dispositivo e rede da Play: um app da Play só pode se atualizar pela Play. **Removidos** a classe, o provider e a permissão. `gym://updates/check` virou no-op em `MainActivity`. |
| Permissão `INTERNET` | **Necessária.** Veja a seção "Rede". |
| Tráfego sem TLS | `android:usesCleartextTraffic="false"`. Todas as URLs do código são `https://` e as conexões usam `HttpsURLConnection` (um `http://` falharia no cast). |
| WebView | Veja a seção "WebView". |
| Interfaces `@JavascriptInterface` | 17 métodos revisados, um a um (seção "Ponte JavaScript"). |
| Componentes exportados | Só a `MainActivity` (launcher e, desde a 0.7, abrir/receber ficha `.gymplan.json`). Receivers do app (`WaterReminder`, `ReminderReceiver`, `WorkoutNotice`, `WorkoutWidget`, `TodayWidget`) e o `SharedFileProvider` com `exported="false"`; os componentes do Play Services no manifesto mesclado também saem `exported="false"`. |
| Intents de fora | A `MainActivity` só aceita o extra de rota com os valores `workout` ou `health`; qualquer outro valor é ignorado, e o extra é removido depois de lido. Abertura pelo histórico de recentes não repete a rota. Ficha recebida (0.7): veja "Arquivos (0.7)". |
| PendingIntents | Todos com `FLAG_IMMUTABLE`, componente explícito e `requestCode` distinto (alarme, toque, "Tomei", "Adiar", widgets, fim do descanso, notificação do treino dispensada). |
| Backup | Só o `localStorage` do WebView (o espelho v1 tem todos os registros). Vídeos, fotos de progresso (`files/photos/`), cache, lembretes, widgets e água ficam de fora. Na nuvem, só com criptografia de ponta a ponta (`disableIfNoEncryptionCapabilities` no Android 12+, `requireFlags="clientSideEncryption"` no 9–11). |
| Segredos | Busca por `api_key`, `secret`, `password`, `token`, chaves privadas, `AIza…`, `ghp_…`, `sk-…` em `app/`, `tools/`, Gradle e docs: nada além dos nomes de campo de assinatura em `app/build.gradle` e do exemplo com `SUA_SENHA` no guia. Nenhum `.jks`, `.keystore`, `.pem`, `.env` ou `keystore.properties` versionado. |
| Histórico git | Nenhuma chave/token encontrado nos 27 commits (verificação feita pelo dono do projeto). |
| `.gitignore` | Agora ignora `keystore.properties`, `*.jks` e `*.keystore`. |
| Bluetooth | `BLUETOOTH_SCAN` com `neverForLocation`; `ACCESS_FINE_LOCATION`, `BLUETOOTH` e `BLUETOOTH_ADMIN` só até o Android 11 (`maxSdkVersion 30`). O app só lê anúncios (advertising) da balança, sem conectar, então não pede `BLUETOOTH_CONNECT`. |
| Leitor de código de barras | `play-services-code-scanner`: a câmera roda dentro do Google Play services, sem permissão `CAMERA` no app. O Play Services acrescenta `ACCESS_NETWORK_STATE`. |
| Alarmes | `SCHEDULE_EXACT_ALARM` desde a 0.7, **opcional** ("Avisos pontuais"): negada por padrão no Android 14+, só vale se a pessoa ligar na tela "Alarmes e lembretes" (aberta por `GymReminders.requestExact()`). Com ela, lembretes de saúde e fim do descanso usam `setExactAndAllowWhileIdle` no horário (`ExactAlarms`); sem ela, o esquema inexato de antes. `SecurityException` tratada (volta ao inexato). `ACTION_SCHEDULE_EXACT_ALARM_PERMISSION_STATE_CHANGED` (broadcast protegido) reagenda. Sem `USE_EXACT_ALARM` (reservada a despertador/agenda). Água continua inexata. Na Play, a declaração de alarme exato descreve "lembretes de remédio no horário, ativados pela pessoa". |
| Receivers e ANR | Desde a 0.7, `ReminderReceiver`, `WaterReminder` e `WorkoutNotice` usam `goAsync()` e uma fila de thread única (`Background`), com `finish()` no `finally`. Disco (SharedPreferences, arquivos) fora da main thread: PNG decodificado na thread da ponte e gravado em thread; backup importado buscado por `GymBackup.takeLoaded()` em vez de 20 MB em `evaluateJavascript`. |
| Notificações | `POST_NOTIFICATIONS` pedida em tempo de execução (Android 13+), só quando a pessoa ativa lembretes. Notificação de remédio com versão pública genérica ("Lembrete de saúde") para a tela de bloqueio com conteúdo sensível oculto. |
| Lint | `abortOnError true`. Corrigidos os 8 erros que existiam: `MissingPermission` em `OkokScan.stopScan` (agora trata `SecurityException`) e 7 `NewApi` falsos (métodos chamados só dentro de `SDK_INT >= 29/31`, marcados com `@TargetApi`). |

## Rede (decisão sobre `INTERNET`)

A interface roda em `file:///android_asset/` com `setBlockNetworkLoads(true)`: o WebView não baixa nada. Links externos (Wikimedia Commons, wger, Creative Commons, GitHub, TBCA) só abrem no navegador, por lista fixa de expressões regulares e com gesto do usuário. Isso não precisa de `INTERNET`.

O código nativo, porém, usa a rede em `WellnessBridge`:

- `brolesi.github.io/taco` (tabela TACO de alimentos) e `world.openfoodfacts.org` (produto pelo código de barras). Vai só o número do código ou o id do alimento.
- Vídeos de exercícios: reprodução e download para uso offline de `wger.de`, `upload.wikimedia.org` e `cdn.jsdelivr.net` (URLs validadas por regex, limite de 64 MB por vídeo e 128 MB no total).
- O leitor de código de barras do Play Services pode baixar o módulo na primeira vez.

**Decisão:** manter `INTERNET`. O resto do app funciona offline.

> **Atenção:** `docs/privacidade.md` diz que o app funciona "sem internet". Ajuste para algo como "funciona offline; a busca de alimentos e os vídeos de exercícios usam a internet e enviam só o código consultado". No Formulário de segurança de dados da Play, declare que nenhum dado pessoal é coletado ou compartilhado (as consultas não levam identificador).

## WebView

| Configuração | Valor |
| --- | --- |
| `setJavaScriptEnabled` | `true` (necessário) |
| `setAllowFileAccess` / `setAllowContentAccess` | `false` (`file:///android_asset/` continua acessível) |
| `setAllowFileAccessFromFileURLs` / `setAllowUniversalAccessFromFileURLs` | `false` (explícito) |
| `setBlockNetworkLoads` | `true` |
| `setMixedContentMode` | `MIXED_CONTENT_NEVER_ALLOW` |
| `setGeolocationEnabled` | `false` |
| `WebView.setWebContentsDebuggingEnabled` | só em build com `FLAG_DEBUGGABLE` (debug) |
| Navegação do quadro principal | só `file:///android_asset/…` sem `..`; o resto é bloqueado e, com gesto, vira ação `gym://` ou abre o navegador se estiver na lista |
| Renderer | recuperação de travamento e de processo encerrado já existente |

## Ponte JavaScript

Todos os métodos respondem só enquanto a página principal for do próprio app (`trustedPage`: liberado antes do `loadUrl` e reavaliado em `onPageStarted`/`onPageFinished`). Fora disso devolvem o valor neutro (`-1`, `false`, `""`, `"[]"`) ou não fazem nada.

| Interface | Método | Validação |
| --- | --- | --- |
| `GymScreen` | `apply(top, bottom)` | cores `#RRGGBB` |
| `GymPlan` | `exportPdf(json)` | até 2 MB, JSON válido, nome de arquivo limpo |
| `GymBackup` | `exportJson(json, filename)` | até 20 M caracteres, nome até 120 caracteres e sem caracteres de caminho |
| `GymBackup` | `pickJson()` | leitura limitada a 20 MB |
| `GymWellness` | `request(id, operation, argument)` | `id > 0`, operação em lista fixa (até 40 caracteres), argumento até 300 caracteres e validado por operação |
| `GymWellness` | `videoSaved(url)`, `pruneSavedVideos(json)`, `hasSavedVideos()`, `reminder()` | URL até 300 caracteres e em lista de regex; lista até 1 MB |
| `GymReminders` | `sync(json)` | até 400 mil caracteres, até 300 lembretes; cada item validado (id `[A-Za-z0-9_.:-]{1,80}`, textos sem controle e com limite, horários `HH:MM`, datas reais, `endDate ≥ startDate`); itens inválidos são ignorados |
| `GymReminders` | `markTaken(id, date, time)`, `unmarkTaken(id, date, time)` | mesmo formato de id/data/hora |
| `GymWorkout` | `update(json)`, `clear()` | JSON até 2.000 caracteres, textos sem controle e cortados em 120 |
| `GymShare` | `savePng(base64, filename)` | até 8 M caracteres, nome até 100 caracteres e sem caracteres de caminho; só grava onde a pessoa escolher |
| `GymReminders` | `canNotify()`, `requestNotifications()`, `openAppNotificationSettings()`, `pullEvents()` | sem entrada |
| `GymWidgets` | `update(json)` | até 16 mil caracteres, textos cortados (80/140/60), números limitados, horário `HH:MM` |
| `GymWidgets` | `consumeRoute()` | sem entrada; devolve só `workout`, `health` ou `""` |
| `GymScreen` | `ready()` (0.7) | sem entrada; chama `reportFullyDrawn()` uma vez |
| `GymBackup` | `takeLoaded()` (0.7) | sem entrada; devolve e apaga o texto lido pelo último `pickJson()` (até 20 MB) |
| `GymReminders` | `canExact()`, `requestExact()` (0.7) | sem entrada; `requestExact` só abre `ACTION_REQUEST_SCHEDULE_EXACT_ALARM` do próprio pacote |
| `GymWorkout` | `consumeDismissed()` (0.7) | sem entrada; devolve `true` uma vez depois que a pessoa dispensou a notificação |
| `GymFiles` | `pickBackupFolder()`, `backupFolder()`, `forgetBackupFolder()` (0.7) | sem entrada; a pasta (URI da árvore) fica só no Android, nunca vem da página |
| `GymFiles` | `writeAutoBackup(json, keep)` (0.7) | até 20 M caracteres; `keep` limitado a 1–30; grava só na pasta com permissão persistente de leitura e escrita; nome fixo `gym-organizer-AAAA-MM-DD.json`; só apaga arquivos daquela pasta com esse padrão exato |
| `GymFiles` | `exportCsv(text, filename)` (0.7) | até 20 M caracteres, nome até 100 caracteres e sem caracteres de caminho; só grava onde a pessoa escolher |
| `GymFiles` | `sharePlan(json, title)` (0.7) | validado por `PlanFile.clean` (o mesmo da entrada); nome de arquivo montado no Java só com letras, números, espaço, ponto e hífen |
| `GymFiles` | `takeSharedPlan()` (0.7) | sem entrada; devolve a ficha recebida já limpa (`{plan}`) ou `{error}` |
| `GymPhotos` | `pick()` (0.7, frente C2) | sem entrada; uma escolha por vez; abre só o seletor do sistema (`ACTION_PICK_IMAGES` no Android 13+, `ACTION_GET_CONTENT` `image/*` antes) |
| `GymPhotos` | `load(name, thumb)`, `take(token)`, `remove(name)`, `list()` (0.7) | `name` só no padrão `foto-<epoch>-<6 letras/números>.jpg` (sem `/`, `..` nem caminho); só lê/apaga dentro de `files/photos/`; `take` devolve e apaga uma leitura pronta (até 48 guardadas) |

## Arquivos (0.7)

- **Backup automático em pasta.** `ACTION_OPEN_DOCUMENT_TREE` + `takePersistableUriPermission` (leitura e escrita); só uma pasta por vez (as permissões anteriores são liberadas). O URI fica em SharedPreferences privado; antes de gravar, o app confere que a permissão persistente ainda existe. Gravação, listagem e limpeza em `Background.file`. O backup tem os mesmos dados do backup manual (sem criptografia própria): a pasta escolhida pela pessoa pode ser sincronizada por um app de nuvem; o texto da página avisa.
- **Compartilhar ficha.** `SharedFileProvider` (sem AndroidX): não exportado, `grantUriPermissions="true"`, só leitura (`openFile` recusa modo diferente de `r`), só `content://<pacote>.files/shared/<nome>.gymplan.json` com nome validado por regex e pasta conferida por caminho canônico; `insert/update/delete` não fazem nada. A outra ponta recebe só `FLAG_GRANT_READ_URI_PERMISSION` no `ACTION_SEND`. A pasta `cache/shared` guarda só o último arquivo.
- **Abrir/receber ficha.** `intent-filter` na `MainActivity` (`ACTION_VIEW` com `content:` e `ACTION_SEND`, ambos `application/json`, sem `BROWSABLE`). `FilesBridge.handleIncoming`: aceita só `content://` de outra autoridade (nunca `file://` nem o próprio provider), ignora abertura pelo histórico de recentes, lê no máximo 256 KB em thread e passa por `PlanFile.clean`, que reconstrói um JSON novo só com os campos esperados (tipo, formato, até 14 fichas e 60 exercícios, ids por regex, números com faixa, textos sem caracteres de controle e com limite). Nada da Intent é repassado a outro componente (sem redirecionamento); a Intent é trocada por uma limpa depois de lida. A interface valida de novo (`platform/plan-file.js`) e só grava depois da pré-visualização e do toque em "Importar".
- **`launchMode="singleTask"`**: a ficha aberta por outro app chega em `onNewIntent` da mesma janela, sem segundo WebView no mesmo processo.
- **CSV.** Exportar: `ACTION_CREATE_DOCUMENT` (`text/csv`); células que começam com `=`, `+`, `-` ou `@` (e não são número) recebem apóstrofo para o Excel não executar fórmula vinda de nota. Importar: o mesmo seletor/limite do backup; antes de gravar, cópia completa em `snapshots`.

- **Fotos de progresso (frente C2).** Sem permissão de armazenamento nem de câmera: a pessoa escolhe a imagem no seletor do sistema e o app só lê aquele `content://` uma vez. A cópia é decodificada já reduzida (lado maior até 1600 px; `ImageDecoder` com tamanho-alvo no Android 9+, `inSampleSize` antes, o que barra imagens gigantes), girada pela orientação EXIF e regravada em JPEG 85 em `files/photos/` (mais uma miniatura de 480 px em `files/photos/thumbs/`), sem nenhum metadado EXIF (nem GPS). Tudo em `Background.file`; o resultado volta pelo evento `gymphoto`, e as leituras (data URL base64) pelo evento `gymphotoread` + `take(token)`, sem passar a imagem pela `evaluateJavascript`. Os nomes são gerados no Java e validados por regex em toda chamada. As fotos não entram no backup do Android (as regras só incluem o Local Storage) nem no backup JSON (que leva só os metadados da store `photos`). Restaurar um backup em outro aparelho traz as datas e poses sem as imagens; a tela mostra "Arquivo não encontrado".
- **Balança na interface nova (frente C2).** Os mesmos comandos `gym://okok/scan|weight|diagnostic` (aceitos só com gesto, como no legado) e `gym://okok/cancel`; `window.showScaleStatus` só existe enquanto a página da balança está aberta.

O R8 mantém o nome e a anotação desses métodos (`app/proguard-rules.pro`); conferido em `app/build/outputs/mapping/release/seeds.txt`.

## Health Connect (0.7, frente E)

- **Só leitura, só Android 14+.** `HealthConnectBridge.java` (`window.GymHealth`) usa a API da plataforma
  `android.health.connect.HealthConnectManager`, sem biblioteca extra. Lê passos, sono, peso e FC em repouso; não há
  nenhuma permissão `WRITE_*` nem chamada de gravação. Abaixo do Android 14 a ponte responde `"old"` e nada é chamado.
- **Permissões:** `android.permission.health.READ_STEPS`, `READ_SLEEP`, `READ_WEIGHT`, `READ_RESTING_HEART_RATE`, pedidas
  só quando a pessoa liga o recurso em Ajustes › Health Connect (o pedido abre a tela do próprio Health Connect). Sem
  `READ_HEALTH_DATA_HISTORY` nem `READ_HEALTH_DATA_IN_BACKGROUND`: lê só com o app aberto, no máximo 30 dias por leitura.
- **Justificativa de privacidade:** `activity-alias` `.HealthPermissionsRationale` (ação `VIEW_PERMISSION_USAGE`,
  categoria `HEALTH_PERMISSIONS`), protegida por `START_VIEW_PERMISSION_USAGE` (só o sistema abre). Ela abre a página
  "Health Connect" da interface, que explica o que é lido e para quê.
- **Dados ficam no aparelho:** sono e peso vão para as stores locais (`sleep`, `measurements`) com
  `source: "health-connect"`; passos e FC em repouso ficam em `settings.healthConnect.cache` (60 dias). Entram no backup
  JSON e no backup do Android como os demais dados; nada vai para a rede.
- **Ponte:** os métodos só respondem com `trustedPage`; os resultados voltam por `CustomEvent` com JSON montado no Java.
  `SecurityException` (permissão revogada no meio), erros do Health Connect e prazo de 20 s viram mensagem por tipo, sem
  derrubar o app.

## Release

- `compileSdk 36`, `targetSdk 36` (exigência da Play desde 31/08/2026). O AGP 8.9.2 compila contra a API 36 sem aviso, então não foi atualizado.
- `targetSdk 36` no Android 16 desliga `onBackPressed()` (voltar preditivo): o app agora registra um `OnBackInvokedCallback` (Android 13+) com a mesma lógica de `window.gymBack`.
- `minifyEnabled true` e `shrinkResources true` no release. O `mapping.txt` sai em `app/build/outputs/mapping/release/`; envie-o junto do `.aab` para ler falhas na Play.
- Assinatura: crie `keystore.properties` na raiz com `storeFile`, `storePassword`, `keyAlias` e `keyPassword` (caminho do `storeFile` relativo à raiz). Sem ele, `bundleRelease` gera um `.aab` **sem assinatura**, e o debug não muda.

## Riscos residuais

- **Ponte JavaScript visível para qualquer quadro da página.** O Android não filtra `@JavascriptInterface` por origem. A mitigação é não existir conteúdo de fora: rede do WebView bloqueada, navegação restrita a `file:///android_asset/` e `trustedPage`. Se um dia a interface carregar conteúdo remoto, migrar para `WebViewCompat.addWebMessageListener` com regra de origem.
- **Origem `file://`.** Todas as páginas dos assets compartilham a mesma origem, incluindo a interface antiga. A troca para `WebViewAssetLoader` (`https://appassets.androidplatform.net`) continua adiada para não perder o `localStorage` atual (veja `docs/arquitetura.md`).
- **Backup depende do espelho no `localStorage`.** O IndexedDB da interface nova não entra no backup; se o espelho falhar (cota cheia), o backup do Android fica desatualizado. O backup manual em JSON cobre isso.
- **Lembretes só são exatos com "Avisos pontuais".** Sem a permissão, o app aproxima o alarme em etapas (atraso típico de segundos), mas economia de bateria de alguns fabricantes ou "Forçar parada" podem atrasar ou cancelar os avisos até o app ser aberto de novo. Depois de restaurar um backup num aparelho novo, os lembretes voltam quando o app é aberto.
- **Dados locais sem criptografia própria.** SharedPreferences e IndexedDB ficam na sandbox do app, protegidos pela criptografia de arquivos do Android; não há criptografia adicional.
- **AGP 8.9.2** tem versões mais novas (8.9.3 e 9.x). Atualizar numa tarefa separada, com o build completo.
- **`neverForLocation`** pode esconder alguns anúncios do tipo beacon no Android 12+. Comportamento já existente; se alguma balança deixar de aparecer, este é o primeiro suspeito.
