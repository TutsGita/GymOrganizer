# web/ — nova base do app (Fase 1 e 2.E do docs/arquitetura.md)

Vite + Preact + IndexedDB. Ainda **não** entra no APK: o app Android continua usando `app/src/main/assets/`.
A troca de origem da WebView e a ligação com o Gradle são as tarefas 1.1 (parte Gradle) e 1.2.

```
npm install
npm test         # Vitest: migração, armazenamento, backup e mapa muscular
npm run dev      # prévia no navegador (lê o localStorage "gym-organizer-v1" desta origem)
npm run build    # gera app/build/generated/web/
```

## Camada de dados

- `src/data/schema.js`: stores do esquema v2.
- `src/data/migrations/v1-to-v2.js`: função pura que converte o blob do `localStorage` em stores, e `toLegacyV1()` que faz o caminho de volta.
- `src/data/legacy.js`: `migrateLegacyStorage()` roda uma vez, guarda o texto bruto em `snapshots`, confere a ida e volta em memória e só então grava tudo numa única transação. O `localStorage` nunca é apagado.
- `src/data/backup/backup.js`: backup v2 e importação dos três formatos (v2, v1 do PR #1 e blob cru). Importar guarda o estado atual em `snapshots` antes.

## Fichas por perfil

Fichas (`plans`) e rotinas (`programs`) têm `profileId`. Na migração, todas vão para o perfil ativo. Se outro perfil já treinou com uma ficha (mesmo nome no histórico), ele recebe uma cópia própria (`id` = `<id original>@<perfil>`, `copiedFrom` = id original).
