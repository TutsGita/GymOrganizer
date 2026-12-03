# Segurança e preparo para a Google Play

Revisão de 02/12/2026, versão 0.6.0 (`versionCode 12`), branch `feat/v0.6-redesign-saude-coach`.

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
| Componentes exportados | Só a `MainActivity` (launcher). Receivers do app (`WaterReminder`, `ReminderReceiver`, `WorkoutWidget`, `TodayWidget`) com `exported="false"`; os componentes do Play Services no manifesto mesclado também saem `exported="false"`. |
| Intents de fora | A `MainActivity` só aceita o extra de rota com os valores `workout` ou `health`; qualquer outro valor é ignorado, e o extra é removido depois de lido. Abertura pelo histórico de recentes não repete a rota. |
| PendingIntents | Todos com `FLAG_IMMUTABLE`, componente explícito e `requestCode` distinto (alarme, toque, "Tomei", "Adiar", widgets). |
| Backup | Só o `localStorage` do WebView (o espelho v1 tem todos os registros). Vídeos, cache, lembretes, widgets e água ficam de fora. Na nuvem, só com criptografia de ponta a ponta (`disableIfNoEncryptionCapabilities` no Android 12+, `requireFlags="clientSideEncryption"` no 9–11). |
| Segredos | Busca por `api_key`, `secret`, `password`, `token`, chaves privadas, `AIza…`, `ghp_…`, `sk-…` em `app/`, `tools/`, Gradle e docs: nada além dos nomes de campo de assinatura em `app/build.gradle` e do exemplo com `SUA_SENHA` no guia. Nenhum `.jks`, `.keystore`, `.pem`, `.env` ou `keystore.properties` versionado. |
| Histórico git | Nenhuma chave/token encontrado nos 27 commits (verificação feita pelo dono do projeto). |
| `.gitignore` | Agora ignora `keystore.properties`, `*.jks` e `*.keystore`. |
| Bluetooth | `BLUETOOTH_SCAN` com `neverForLocation`; `ACCESS_FINE_LOCATION`, `BLUETOOTH` e `BLUETOOTH_ADMIN` só até o Android 11 (`maxSdkVersion 30`). O app só lê anúncios (advertising) da balança, sem conectar, então não pede `BLUETOOTH_CONNECT`. |
| Leitor de código de barras | `play-services-code-scanner`: a câmera roda dentro do Google Play services, sem permissão `CAMERA` no app. O Play Services acrescenta `ACCESS_NETWORK_STATE`. |
| Alarmes | Sem `SCHEDULE_EXACT_ALARM`/`USE_EXACT_ALARM`. Lembretes de saúde e de água usam `setAndAllowWhileIdle` (inexato). |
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

O R8 mantém o nome e a anotação desses métodos (`app/proguard-rules.pro`); conferido em `app/build/outputs/mapping/release/seeds.txt`.

## Release

- `compileSdk 36`, `targetSdk 36` (exigência da Play desde 31/08/2026). O AGP 8.9.2 compila contra a API 36 sem aviso, então não foi atualizado.
- `targetSdk 36` no Android 16 desliga `onBackPressed()` (voltar preditivo): o app agora registra um `OnBackInvokedCallback` (Android 13+) com a mesma lógica de `window.gymBack`.
- `minifyEnabled true` e `shrinkResources true` no release. O `mapping.txt` sai em `app/build/outputs/mapping/release/`; envie-o junto do `.aab` para ler falhas na Play.
- Assinatura: crie `keystore.properties` na raiz com `storeFile`, `storePassword`, `keyAlias` e `keyPassword` (caminho do `storeFile` relativo à raiz). Sem ele, `bundleRelease` gera um `.aab` **sem assinatura**, e o debug não muda.

## Riscos residuais

- **Ponte JavaScript visível para qualquer quadro da página.** O Android não filtra `@JavascriptInterface` por origem. A mitigação é não existir conteúdo de fora: rede do WebView bloqueada, navegação restrita a `file:///android_asset/` e `trustedPage`. Se um dia a interface carregar conteúdo remoto, migrar para `WebViewCompat.addWebMessageListener` com regra de origem.
- **Origem `file://`.** Todas as páginas dos assets compartilham a mesma origem, incluindo a interface antiga. A troca para `WebViewAssetLoader` (`https://appassets.androidplatform.net`) continua adiada para não perder o `localStorage` atual (veja `docs/arquitetura.md`).
- **Backup depende do espelho no `localStorage`.** O IndexedDB da interface nova não entra no backup; se o espelho falhar (cota cheia), o backup do Android fica desatualizado. O backup manual em JSON cobre isso.
- **Lembretes não são alarmes exatos.** O app aproxima o alarme em etapas (atraso típico de segundos), mas economia de bateria de alguns fabricantes ou "Forçar parada" podem atrasar ou cancelar os avisos até o app ser aberto de novo. Depois de restaurar um backup num aparelho novo, os lembretes voltam quando o app é aberto.
- **Dados locais sem criptografia própria.** SharedPreferences e IndexedDB ficam na sandbox do app, protegidos pela criptografia de arquivos do Android; não há criptografia adicional.
- **AGP 8.9.2** tem versões mais novas (8.9.3 e 9.x). Atualizar numa tarefa separada, com o build completo.
- **`neverForLocation`** pode esconder alguns anúncios do tipo beacon no Android 12+. Comportamento já existente; se alguma balança deixar de aparecer, este é o primeiro suspeito.
