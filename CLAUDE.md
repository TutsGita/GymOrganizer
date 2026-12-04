# GymOrganizer

App Android (Java) que abre uma interface web (Preact + Vite + IndexedDB) numa WebView. Visual em `DESIGN.md`; dados e migrações em `web/README.md`.

## Comandos
- Testes da interface: `cd web; npm test` (Vitest). Só um arquivo: `npx vitest run tests/<arquivo>`.
- Teste de backup sem Android: `node tests/backup-test.cjs`.
- Build da interface: `cd web; npm run build`. Ele grava em `app/src/main/assets/ui/`, que é **versionada**: faça o commit dessa pasta junto com `web/src`. O Gradle não chama Node.
- Android: `.\gradlew.bat assembleDebug` e `.\gradlew.bat testDebugUnitTest` (JUnit em `app/src/test/java`).

## Armadilhas
- A WebView abre `file:///android_asset/ui/index.html`: o build precisa sair como script clássico, módulos ES não carregam lá.
- A interface antiga (balança, nutrição, conquistas, corridas) ainda vive no APK e conversa com a nova pelo espelho v1 em `localStorage["gym-organizer-v1"]` (`web/src/data/sync.js`). Mudança de dados mexe nos dois lados.
- Toda mudança de esquema entra como migração nova em `web/src/data/migrations/` com teste; regra de negócio nova vai em `web/src/domain/` com teste. Tela não calcula nada.
- Assinatura de release: `keystore.properties` e `*.jks` nunca entram no git.

## Estado dos testes (04/12/2026)
- `npm test`: 131 passam. As 8 falhas antigas eram testes presos ao esquema v3 (o código está no v4); os fixtures agora incluem `goals` e `photos`.
- `node tests/backup-test.cjs`: passa.
- `.\gradlew.bat testDebugUnitTest lintDebug`: passa (0 erros de lint, ~38 avisos).
- JUnit puro não tem `org.json` (é stub): `PlanFile.clean` e outras classes que usam JSON não dá para testar na JVM sem Robolectric ou `org.json:json`.

## Observações
- Este projeto é Java: `ktlint`/`detekt` (só Kotlin) não se aplicam aqui; use `lintDebug`.
- `SCHEDULE_EXACT_ALARM`: a Play restringe essa permissão; confira a declaração no Play Console antes de publicar.
