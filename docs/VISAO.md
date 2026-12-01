# GymOrganizer · visão, princípios e plano

Documento de referência para qualquer conversa ou sessão que for trabalhar no GymOrganizer. Atualizado em 01/12/2026, com base na versão 0.5.0 (`main`).

Legenda: **[código]** está escrito no repositório (código, docs, changelog ou PRs). **[inferido]** é leitura minha do que o código e o histórico indicam, ainda não confirmada pelo Arthur. **[decisão do Arthur]** foi decidido por ele e registrado.

Documentos irmãos: [`arquitetura.md`](arquitetura.md) (arquitetura alvo e fases), [`../design/spec.md`](../design/spec.md) (sistema visual e telas), [`../web/README.md`](../web/README.md) (camada de dados), [`../CHANGELOG.md`](../CHANGELOG.md).

---

## 1. O que é

**[código]** Um app Android, offline e gratuito (MIT), para organizar treino de musculação e acompanhar o corpo: fichas e rotinas, registro de séries, histórico e progresso por exercício, peso e composição corporal (inclusive por balança Bluetooth), e extras de bem-estar (água, alimentação, corridas, conquistas, missões). Tudo fica no celular, com vários perfis no mesmo aparelho.

Frase do README: *"Sua agenda de treino, seu peso e sua evolução, tudo no celular e sem internet."*

**[inferido]** É um projeto pessoal do Arthur, usado por ele e por pessoas próximas que dividem o mesmo celular ou a mesma balança (daí os perfis). Não há sinal de publicação na Play Store, monetização, conta ou servidor: a distribuição é o APK no GitHub Releases, com atualização pelo próprio app.

### Objetivo

Ser o lugar único e confiável onde o treino é registrado e o progresso fica visível, **sem depender de internet, conta ou assinatura**, e sem nunca perder os dados de quem usa.

## 2. Ideologia e princípios

Valem para qualquer decisão de produto ou código. Os quatro primeiros vêm do código e dos docs; os últimos são inferidos do histórico.

1. **Offline e local primeiro. [código]** Nada exige internet. Rede só para extras opcionais (vídeos sob demanda, busca na TACO, código de barras, checagem de atualização). Sem conta, sem servidor, sem rastreamento.
2. **Dados do usuário são sagrados. [código]** Toda mudança de esquema é migração testada com ida e volta sem perda; antes de migrar ou importar, o estado vai para `snapshots`; backup JSON manual mais Auto Backup do Android. Na dúvida, guardar uma cópia a mais.
3. **O treino é o centro. [código]** A tela de treino ativo é a mais importante: registrar uma série leva um toque (o ✓ repete a última vez e inicia o descanso). O resto (nutrição, missões, conquistas) é módulo opcional que pode ser desligado.
4. **Escuro, plano e silencioso. [código]** Inspiração declarada: **Hevy** (velocidade de registro, coluna "Anterior", recordes, gráficos) e **Obsidian** (visual escuro, busca única, páginas ligadas por `[[links]]` e "Aparece em"). Uma cor de marca (roxo); as outras só com significado. Números são o que tem peso visual.
5. **Tudo é uma página com endereço. [código]** Exercício, ficha, sessão e dia têm página própria e se ligam entre si. A busca acha qualquer coisa, inclusive ações.
6. **Português do Brasil em tudo. [código]** Interface, catálogo traduzido, vírgula decimal, datas relativas, tom direto sem exclamações.
7. **Licenças limpas. [código]** Só mídia e dados com licença conhecida; cada fonte creditada em [`credits.md`](credits.md). Fotos de origem incerta foram removidas na 0.4.0.
8. **Evoluir sem parar de lançar. [inferido]** A reescrita é feita por fases, com a interface antiga convivendo com a nova, e cada fase sai numa versão.
9. **Leve e sem dependências desnecessárias. [inferido]** Java puro (só uma dependência Android), Preact em vez de framework grande, build web versionado para o Gradle não precisar de Node.
10. **Honestidade com estimativas. [código]** Composição corporal e metas de nutrição são "referências para adultos, não orientação médica", e o app diz isso.

## 3. Estado atual (0.5.0)

**[código]** Releases de 0.1.1 a 0.5.0 entre 20 e 29/11/2026. PRs #1 a #5 mesclados; **PR #6 aberto** (workflow de release que compila e publica o APK ao criar uma tag `v*`).

| Área | Situação |
| --- | --- |
| Interface nova (`web/`) | Início, Treino (rotinas, fichas, biblioteca, editor), Treino ativo, Página do exercício, Histórico (feed, sessão, dia), Perfil e Busca. Tema escuro/claro/sistema. |
| Interface antiga (`app/src/main/assets/*.js`) | Ainda no APK. Abre por **Perfil → Mais** para balança, nutrição/água, conquistas, missões e corridas. |
| Dados | IndexedDB `gym-organizer` esquema v2, fichas por perfil, migração v1→v2 verificada, espelho v1 no `localStorage` para a interface antiga e o Auto Backup. |
| Android (Java) | WebView em `file:///android_asset/`, pontes `GymBackup`, `GymWellness`, `GymPlan`, `GymScreen`; balanças OKOK, Xiaomi, PICOOC, QN/Renpho; PDF, lembrete de água, atualização do app. |
| Testes | 41 testes Vitest em `web/tests/` (migração, armazenamento, backup, sync, treino, músculos, mapa). Java: `tests/ScalePacketsTest.java`, fora do source set. Sem CI. |
| Catálogo | 1.298 exercícios em português, ainda carregado dos scripts legados (`catalog*.js`, `wger-*.js`, `exercise-media.js`, ~1,7 MB). |

## 4. Arquitetura em uma página

```
Android (Java, app/src/main/java/com/gymorganizer/app/)
  MainActivity ─ WebView file:///android_asset/
     ├─ ui/index.html  ← build de web/ (Vite + Preact + signals), versionado
     │     web/src/app       casca: 4 abas, pilha por aba, folhas, busca
     │     web/src/features  home, train, workout, exercise, history, profile, search
     │     web/src/domain    regras puras e testadas (workout, records, programs, stats, muscles)
     │     web/src/data      IndexedDB, repos, migrações, backup, sync com o legado
     │     web/src/catalog   lê o catálogo legado
     │     web/src/platform  bridge.js: única porta para as interfaces Java
     │     web/src/core, ui  utilitários (números pt-BR, datas, ids) e kit visual
     └─ index.html + *.js  interface antiga (balança, nutrição, conquistas, missões, corridas)
  Pontes Java: GymBackup, GymWellness (balança, água), GymPlan (PDF), GymScreen
```

Regras de dependência **[código, arquitetura.md]**: `features` → `domain`, `data`, `catalog`, `ui`, `platform`. `domain` não importa nada do app. `data` não importa `features`. Telas nunca acessam o IndexedDB direto.

## 5. Diretrizes para trabalhos futuros

### Código

- Interface nova só em `web/`. Não adicionar funcionalidade à interface antiga; ela só recebe correções até ser removida.
- Regra de negócio vai para `web/src/domain/` com teste. Tela não calcula.
- Acesso a dados só pelos repositórios em `web/src/data/`. Acesso ao Android só por `web/src/platform/bridge.js`, sempre com fallback para o navegador.
- Mudança de esquema = nova migração em `web/src/data/migrations/` + teste a partir de um backup real anonimizado em `web/tests/fixtures/`. Nunca apagar `snapshots` automaticamente.
- Enquanto a interface antiga existir, manter o espelho v1 (`web/src/data/sync.js`) funcionando.
- Depois de mudar `web/`: `npm test` e `npm run build`, e **commitar `app/src/main/assets/ui/` junto**.
- Seguir `design/spec.md`: tokens de `web/src/ui/tokens.css`, folha inferior em vez de diálogo, desfazer em vez de `confirm()`, alvo de toque ≥ 44 px, cor nunca sozinha.

### Produto e textos

- Textos em pt-BR, segunda pessoa, curtos, sem exclamação ("Treino salvo", "Série apagada · Desfazer").
- Funcionalidade nova que não é treino entra como **módulo desligável** em Perfil.
- Nada de conta, login, anúncio ou telemetria **[inferido]**.
- Mídia ou dado novo só com licença verificada e crédito em `docs/credits.md`.

### Processo

- Um PR por tarefa, pequeno, com descrição em português. **[código]**
- Versão sobe em três lugares juntos: `app/build.gradle` (`versionCode` e `versionName`), `web/package.json` e `web/src/app/version.js`. Registrar no `CHANGELOG.md` com linguagem de usuário.
- Ao terminar uma fase, atualizar a seção "Estado" de `docs/arquitetura.md` e a seção 3 deste documento.

## 6. Roadmap

### Próximos passos (o que fazer agora), em ordem sugerida

1. **Mesclar o PR #6** (release automática do APK) e corrigir o `CHANGELOG.md`, que ainda diz "0.5.0 ainda sem APK publicado" embora a release v0.5.0 tenha APK. **[código]**
2. **CI de verificação** (arquitetura 1.3): GitHub Actions rodando `npm test`, `npm run build` (falhar se `ui/` mudar sem commit) e `./gradlew test assembleDebug`; mover `ScalePacketsTest` para `app/src/test/java`.
3. **Descanso com notificação** (`RestTimerService`, arquitetura 2.F): hoje o descanso para quando a tela apaga. É o maior buraco na tela mais importante. **[inferido como prioridade]**
4. **Fase 3.6**: trazer para a interface nova, nesta ordem sugerida, peso/balança Bluetooth (já tem Perfil), água e alimentação (na nota do dia), corridas, conquistas e missões. Cada uma é um PR.
5. **Catálogo em JSON** (2.D): `tools/catalog/build.mjs` gera índice leve e detalhes sob demanda; remove ~1,7 MB de JS do carregamento.
6. **Dividir a `MainActivity`** (2.F) e `UrlPolicy` com teste.
7. **Fase 4, limpeza**: remover a interface antiga, o espelho v1 (mantendo a importação de backup v1) e os scripts de catálogo antigos.

### Depois da limpeza (ideias já levantadas) **[código, análise e arquitetura]**

- Sugestão de progressão de carga (completou todas as reps → +2,5 kg).
- Superséries e circuitos.
- Calculadora de anilhas.
- Widget na tela inicial com próximo treino e água do dia.
- Exportar CSV de séries e pesagens (previsto no spec, ainda não feito).
- Layout de tablet/paisagem com lista e página lado a lado.
- Volume por grupo muscular por semana.
- Backup em nuvem próprio ou sincronização opcional (ex.: Google Drive), já citado no roadmap antigo do README.

### Ideias novas para avaliar **[inferido, sugestões minhas]**

- Fonte Inter empacotada (o spec prevê, ainda não entrou).
- Testes de fumaça com Playwright contra o build com o bridge falso.
- Troca para `WebViewAssetLoader` só se algum recurso precisar (fetch de JSON, módulos ES); hoje foi adiada de propósito para não perder o `localStorage`.
- Importar histórico de outros apps (CSV do Hevy ou Strong), útil para quem migra.
- Modo "plano do coach": compartilhar uma ficha por arquivo ou QR entre perfis e aparelhos.

## 7. Perguntas que só o Arthur responde

1. **Para quem é o app?** Só você e família/amigos, ou quer atrair usuários de fora (Play Store, F-Droid)? Isso muda prioridade de onboarding, idiomas e assinatura do APK.
2. **Nuvem:** sincronização entre aparelhos é desejada ou o app deve continuar 100% local? Se sim, Google Drive, arquivo em pasta escolhida ou outra coisa?
3. **Escopo dos extras:** nutrição, missões e 80 medalhas continuam como módulos, ou algum deve sair de vez na Fase 4?
4. **Prioridade entre 3.6 e infraestrutura:** prefere ver logo as telas que faltam (balança, nutrição) ou fechar CI, descanso com notificação e catálogo primeiro?
5. **Idiomas:** só pt-BR para sempre, ou inglês um dia?
6. **iOS ou web:** existe interesse em rodar fora do Android (PWA)? A camada `web/` já roda no navegador com o bridge falso.
7. **Assinatura do APK:** o PR #6 usa assinatura debug. Quer uma chave de release própria (necessária para Play Store e para atualizações sem reinstalar)?
