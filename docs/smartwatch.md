# Integração com smartwatches (pesquisa, sem implementação)

Data: 02/12/2026. Pergunta: como trazer sono, passos, frequência cardíaca (FC) e exercícios de relógios (Wear OS, Galaxy Watch, Fitbit, Garmin) para o Gym Organizer?

## Veredito

**Use o Health Connect, só leitura, e deixe o BLE direto como extra opcional para FC ao vivo no treino.**

O Health Connect (`androidx.health.connect:connect-client`) é o ponto onde os apps dos fabricantes já gravam os dados: Samsung Health (Galaxy Watch), Fitbit/Google (Pixel Watch e Fitbit), Garmin Connect (desde 2025: passos, sono, FC, calorias e atividades, envio de mão única) e apps Wear OS. Com uma integração o app recebe dados de quase todos os relógios, sem lidar com cada marca.

- **Esforço:** médio, cerca de 4 a 6 dias para leitura de passos, sono, FC e exercícios, mais o processo de aprovação na Play (semanas).
- **Maior custo:** o projeto é Java + WebView sem androidx. O cliente do Health Connect é Kotlin com coroutines, então entra o plugin Kotlin e uma pequena ponte.
- **Maior risco:** a aprovação na Play exige declaração de app de saúde, política de privacidade coerente e justificativa por tipo de dado. Pedir tipos demais atrasa ou bloqueia a revisão.

## Health Connect

| Ponto | Detalhe |
| --- | --- |
| Biblioteca | `androidx.health.connect:connect-client` (1.1.0 estável; série 1.2.0 em alpha). API em Kotlin com `suspend`. |
| Android | 14+ já traz o Health Connect no sistema. No 9 a 13 é preciso o app "Health Connect" da Play; `HealthConnectClient.getSdkStatus()` diz se está disponível ou se precisa instalar/atualizar. Abaixo do Android 9 não funciona. O `minSdk 26` do app atende a biblioteca. |
| Tipos úteis | `StepsRecord`, `SleepSessionRecord` (com estágios), `HeartRateRecord`, `RestingHeartRateRecord`, `ExerciseSessionRecord`, `TotalCaloriesBurnedRecord`, `WeightRecord`/`BodyFatRecord` (opcional, para cruzar com a balança). |
| Permissões | Uma por tipo e direção, no formato `android.permission.health.READ_STEPS`, `READ_SLEEP`, `READ_HEART_RATE`, `READ_EXERCISE`. Pedidas com o contrato de permissão do Health Connect, que abre a tela do sistema. |
| Leitura | Só 30 dias antes da concessão, a menos que peça `READ_HEALTH_DATA_HISTORY`. Leitura em segundo plano exige `READ_HEALTH_DATA_IN_BACKGROUND`; sem ela, leia quando o app estiver aberto (suficiente aqui). |
| Agregação | Use `aggregate()` para totais diários (passos, calorias): o Health Connect remove duplicatas entre fontes (celular e relógio). |
| Sincronização incremental | `getChanges()` com token de mudanças, para não reler tudo a cada abertura. |

### Exigências da Play

- **Declaração de apps de saúde** (Play Console › Conteúdo do app): obrigatória para todo app publicado. Hoje o app já deve declarar suas funções de saúde (lembretes de remédio, peso, sono manual). Ao usar o Health Connect, responder também as perguntas do Health Connect, justificando cada tipo de dado.
- Pedir só os tipos que alimentam uma função visível. Começar com 4 (passos, sono, FC, exercícios) e não pedir escrita nem histórico sem necessidade.
- A política de privacidade mostrada na tela de permissões do Health Connect tem que ser a mesma da Play. É preciso uma Activity de justificativa (abre a política) para `androidx.health.ACTION_SHOW_PERMISSIONS_RATIONALE` e, no Android 14+, um `activity-alias` com `VIEW_PERMISSION_USAGE` + categoria `HEALTH_PERMISSIONS`, protegido por `START_VIEW_PERMISSION_USAGE`.
- Formulário de segurança de dados: declarar "dados de saúde e condicionamento físico" lidos e mantidos só no aparelho.

## Impacto num app WebView

O Health Connect não roda dentro do WebView. A leitura fica no nativo e o resultado chega à interface como os demais dados:

1. Uma ponte nova `window.GymHealth` com `status()`, `requestPermissions(json)` e `read(json)`. Resposta assíncrona por callback, como `window.finishWellness`.
2. O nativo devolve resumos pequenos (por dia: passos, minutos de sono, FC mínima/média/máxima, sessões de exercício), não amostras cruas. Isso mantém o JSON pequeno e a ponte simples.
3. A interface grava os resumos no IndexedDB com origem "Health Connect" e mostra junto dos registros manuais, sem sobrescrever o que a pessoa digitou.

Detalhes técnicos:

- **Kotlin:** adicionar o plugin `org.jetbrains.kotlin.android` e escrever só a classe da ponte em Kotlin (coroutines). O resto do app continua Java. Alternativa sem Kotlin: `kotlinx-coroutines-guava` e `ListenableFuture`, mais verboso.
- **Pedido de permissão:** `MainActivity` estende `android.app.Activity`. Dá para usar o contrato com `createIntent()` + `startActivityForResult()` e `parseResult()`, sem migrar para `ComponentActivity`.
- **Tamanho:** connect-client + coroutines + Kotlin stdlib somam cerca de 1 a 2 MB antes do R8. Com minify, bem menos.

## Alternativa: BLE direto (perfil Heart Rate)

Ler a FC ao vivo de um sensor Bluetooth pelo serviço padrão Heart Rate (`0x180D`), característica Heart Rate Measurement (`0x2A37`, notificações).

- **Funciona bem com:** cintas peitorais (Polar, Garmin HRM, Wahoo, Coospo) e alguns relógios em modo "transmitir FC" (Garmin, Polar, Coros, Amazfit).
- **Não funciona sem app de terceiros:** Galaxy Watch, Pixel Watch e a maioria dos Wear OS não anunciam o perfil padrão.
- **Mudanças:** além do `BLUETOOTH_SCAN` atual, `BLUETOOTH_CONNECT` (Android 12+). Para manter a leitura com a tela apagada, um serviço em primeiro plano do tipo `connectedDevice` (`FOREGROUND_SERVICE` + `FOREGROUND_SERVICE_CONNECTED_DEVICE`), que também precisa de declaração na Play.
- **Esforço:** 2 a 3 dias. Reaproveita a experiência do `OkokScan`, mas agora com conexão GATT, reconexão e serviço em primeiro plano.
- **Só dá FC ao vivo.** Não traz sono, passos nem histórico.

## Arquitetura recomendada (em passos)

1. **Base Kotlin:** plugin Kotlin no `app/build.gradle`, `connect-client` estável e coroutines. Build, lint e R8 verdes antes de qualquer tela.
2. **Disponibilidade:** `HealthConnectBridge.status()` com `getSdkStatus()`; se precisar instalar/atualizar, abrir a Play no pacote `com.google.android.apps.healthdata`.
3. **Manifesto:** as 4 permissões de leitura, a Activity de justificativa (pode ser a própria `MainActivity` com rota `privacy`, ou uma Activity simples que abre a política) e o `activity-alias` do Android 14+, e `<queries><package android:name="com.google.android.apps.healthdata"/></queries>`.
4. **Permissões sob demanda:** pedir só quando a pessoa tocar em "Conectar relógio", explicando antes o que será lido.
5. **Leitura ao abrir o app:** `aggregate()` por dia dos últimos 7 a 30 dias e `getChanges()` daí em diante. Nada em segundo plano na primeira versão.
6. **Interface:** cartões de sono, passos e FC na aba de saúde, com a fonte ("Galaxy Watch via Health Connect"), e FC média/máxima anexada ao treino quando houver uma sessão de exercício no mesmo horário.
7. **Play:** atualizar a declaração de app de saúde, a política de privacidade e o formulário de segurança de dados antes de enviar a versão. Testar primeiro numa faixa de teste interno.
8. **Opcional, depois:** FC ao vivo por BLE durante o treino ativo, com serviço em primeiro plano.

## Mudanças de manifesto e Play (resumo)

| Onde | Mudança |
| --- | --- |
| Manifesto | `android.permission.health.READ_STEPS`, `READ_SLEEP`, `READ_HEART_RATE`, `READ_EXERCISE` |
| Manifesto | Activity com `androidx.health.ACTION_SHOW_PERMISSIONS_RATIONALE` (exported) + `activity-alias` com `VIEW_PERMISSION_USAGE`/`HEALTH_PERMISSIONS` e `android:permission="android.permission.START_VIEW_PERMISSION_USAGE"` |
| Manifesto | `<queries>` com `com.google.android.apps.healthdata` |
| Gradle | plugin Kotlin, `androidx.health.connect:connect-client`, `kotlinx-coroutines-android` |
| Play Console | Declaração de apps de saúde com as perguntas do Health Connect; política de privacidade igual à do app; segurança de dados (saúde e condicionamento físico, sem compartilhamento) |
| Só se fizer BLE | `BLUETOOTH_CONNECT`, `FOREGROUND_SERVICE`, `FOREGROUND_SERVICE_CONNECTED_DEVICE` e a declaração de serviço em primeiro plano na Play |

## Fontes

- [Health Connect: primeiros passos](https://developer.android.com/health-and-fitness/health-connect/get-started) e [tipos de dados](https://developer.android.com/health-and-fitness/health-connect/data-types)
- [Notas de versão do connect-client](https://developer.android.com/jetpack/androidx/releases/health-connect)
- [Publicar app de saúde na Play](https://developer.android.com/health-and-fitness/health-connect/publish) e [FAQ da política do Health Connect](https://support.google.com/googleplay/android-developer/answer/12991134)
- [Declaração de apps de saúde](https://support.google.com/googleplay/android-developer/answer/13996367)
- [Garmin e Health Connect: dados compartilhados](https://www.androidcentral.com/wearables/garmin/heres-everything-garmin-will-and-wont-share-with-google-health-connect)
- [Fitbit e Health Connect](https://support.google.com/fitbit/answer/14506680)
