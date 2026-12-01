# GymOrganizer

App Android offline de treino, peso e evolução (Java + WebView). Leia antes de trabalhar:

- [`docs/VISAO.md`](docs/VISAO.md): o que é, princípios, estado atual, diretrizes, roadmap e perguntas em aberto.
- [`docs/arquitetura.md`](docs/arquitetura.md): arquitetura alvo e fases. [`design/spec.md`](design/spec.md): sistema visual. [`web/README.md`](web/README.md): camada de dados.

## Regras rápidas

- Responder e escrever em português do Brasil.
- Interface nova só em `web/` (Vite + Preact). A interface antiga em `app/src/main/assets/*.js` só recebe correções.
- Regras em `web/src/domain/` com teste; dados só pelos repositórios de `web/src/data/`; Android só por `web/src/platform/bridge.js`.
- Mudança de esquema: nova migração com teste. Nunca arriscar os dados do usuário.
- Depois de mudar `web/`: `cd web && npm test && npm run build`, e commitar `app/src/main/assets/ui/` junto.
- APK: `./gradlew :app:assembleDebug` (JDK 17, SDK 35).
- Versão sobe junto em `app/build.gradle`, `web/package.json` e `web/src/app/version.js`, com entrada no `CHANGELOG.md`.
- Ao concluir algo do roadmap, atualizar a seção 3 e 6 de `docs/VISAO.md`.
