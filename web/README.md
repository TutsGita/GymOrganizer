# web/ — interface do app

Vite + Preact + IndexedDB. O build sai em `app/src/main/assets/ui/` como um script clássico (a WebView abre `file:///android_asset/ui/index.html`, onde módulos ES não carregam). Essa pasta é versionada, então o Gradle não precisa de Node.

```
npm install
npm test         # Vitest: migração, armazenamento, backup, sincronização, treino e mapa muscular
npm run dev      # prévia no navegador; a pasta de assets do app é servida na raiz
npm run build    # atualiza app/src/main/assets/ui/ (faça commit junto)
```

## Estrutura

- `src/app/`: casca (4 abas, pilha de páginas por aba, folhas, busca), ações e tema.
- `src/features/`: `home`, `train` (rotinas, fichas, editor, biblioteca), `workout` (treino ativo), `exercise`, `history` (feed, sessão, dia), `profile`, `search`.
- `src/domain/`: regras puras com teste (`workout.js`, `records.js`, `programs.js`, `stats.js`, `muscles.js`).
- `src/catalog/`: carrega e busca os exercícios de `app/src/main/assets/*.js`.
- `src/data/`: IndexedDB, migração v1 → v2, backup e cópia no `localStorage`.

## Dados

- `src/data/legacy.js`: `migrateLegacyStorage()` roda uma vez, guarda o texto bruto em `snapshots`, confere a ida e volta em memória e só então grava tudo numa única transação.
- `src/data/sync.js`: depois de cada mudança, o app grava um espelho completo no formato v1 em `localStorage["gym-organizer-v1"]`. É ele que o backup automático do Android leva, porque só copia o Local Storage. Se ao abrir o espelho não bate com a marca gravada (backup restaurado, por exemplo), o estado atual vai para `snapshots` e o localStorage é relido.
- Ajustes que o formato v1 não tem (tema, notas de exercício e do dia, módulos) ficam em `settings` e, no espelho, na chave `v2`.
- Sem IndexedDB disponível, o app roda com um banco em memória e o espelho é a cópia persistente.
- `src/data/backup/backup.js`: backup v2 e importação dos três formatos (v2, v1 do PR #1 e blob cru). Importar guarda o estado atual em `snapshots` antes.

## Fichas por perfil

Fichas (`plans`) e rotinas (`programs`) têm `profileId`. Na primeira migração, todas vão para o perfil ativo. Se outro perfil já treinou com uma ficha (mesmo nome no histórico), ele recebe uma cópia própria (`id` = `<id original>@<perfil>`, `copiedFrom` = id original). Fichas que já têm dono não ganham cópias de novo.
