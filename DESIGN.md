# DESIGN.md · Gym Organizer (interface 0.10)

Fonte da verdade visual da interface nova (`web/`). Tokens em `web/src/ui/tokens.css`, componentes em `web/src/ui/kit.jsx`, estilos em `web/src/ui/app.css`. Marca: `docs/brand/README.md`.

## Princípios

1. **Plano e silencioso.** Hierarquia vem de superfície (`--surface` sobre `--bg`), tamanho e espaço. Sem gradiente, vidro, brilho ou sombra de profundidade.
2. **Os números têm o peso.** kg, reps, horas e doses em `tabular-nums`; títulos pequenos, números de destaque grandes.
3. **Uma ação principal por tela.** Os outros botões são secundários (`.btn`) ou fantasmas (`.ghost`).
4. **Tudo com toque de 44 px**, foco visível (contorno de 2 px em `--accent`) e contraste AA nos dois temas.
5. **Personalidade pela marca, não por enfeite.** O símbolo é uma grade de blocos com uma anilha, e a interface conta a história com as mesmas peças: **bloco verde = série ou treino feito; anel dourado = recorde; redondo azul = hoje**. A `GridMark` fica nos estados vazios e no carregamento.

## Cor: azul (ação), verde (feito), verde-água (saúde)

| Papel | Token | Onde |
| --- | --- | --- |
| Ação | `--accent`, `--accent-soft`, `--on-accent` | Botão primário, aba ativa, links, gráficos de treino, próxima série |
| Feito | `--done`, `--done-soft`, `--on-done` | Série concluída, dia treinado na semana, evolução positiva |
| Saúde | `--health`, `--health-soft`, `--on-health` | Aba Saúde inteira (botões, chips, interruptores, gráfico de sono), doses, sono, recuperação, cartão "Doses de hoje" |
| Atenção | `--warmup` (`--warn-soft` de fundo) | Dose atrasada, série de aquecimento, aviso |
| Perigo | `--failure` | Excluir, erro de campo |
| Recorde | `--record` | Só recorde pessoal: anel (série e conclusão) e troféu (listas) |

Regras: verde-água **só** para saúde; dentro da aba Saúde a ação principal é `.btn.health`, não azul. Verde (`--done`) nunca é botão de ação: só marca o que já foi feito. Cor nunca é o único sinal (sempre texto ou ícone junto). `--text-faint` só para metadado, nunca sobre `--surface-3`.

## Tokens

- Superfícies: `--bg`, `--surface`, `--surface-2` (campos, chips), `--surface-3` (pressionado), `--border`, `--border-strong`, `--card-line` (contorno de 1 px de cartões e grupos).
- Texto: `--text`, `--text-muted`, `--text-faint`.
- Espaço (base 4): `--s1` 4 · `--s2` 8 · `--s3` 12 · `--s4` 16 · `--s6` 24 · `--s8` 32. Entre seções da página: 24. Dentro de um grupo: 8–12.
- Espaço extra: `--s5` 20 (entre ações em linha), `--s10` 40, `--s12` 48. Nada de px avulso em `gap`/`padding` das features: use `--s*`.
- Raio: `--r-sm` 6 · `--r-tile` 10 (ícone de linha, eco do bloco da marca) · `--r-md` 12 (cartão, botão, campo) · `--r-lg` 20 (folha) · `--r-full` (pílula: chip, barra de progresso, interruptor). Segmento interno do `.seg`: `calc(var(--r-md) - 3px)`, concêntrico.
- Texto sobre cor: `--on-accent`, `--on-health`, `--on-done`, `--on-failure` (botão de excluir; escuro no tema escuro, branco no claro). Nunca `#fff` fixo.
- Movimento: `--ease-out`, 150–250 ms, só para mudança de estado. Um momento maior por fluxo: os blocos da conclusão entram em sequência (45 ms entre eles, até 1,2 s). `prefers-reduced-motion` desliga tudo; o ajuste "Animação e vibração" desliga a resposta ao toque (`app/feedback.js`, único lugar que chama `navigator.vibrate`).
- Barra de abas: `--tabbar-h` 64 px.

## Tipografia

Archivo, dentro do app (`web/src/ui/fonts/`). Pesos 400 texto, 500 rótulos e botões, 600 títulos. `--font-display` (Archivo Expanded 700) **só** em título da raiz da aba, título do próximo treino, conclusão e números de destaque (`.display`, `.stats strong`, `.hero-line strong`); nunca em botão, rótulo, texto corrido ou nome de exercício.

| Token | Tamanho | Uso |
| --- | --- | --- |
| `--fs-display` | 32 | Número de destaque (duração do sono) com `.display` |
| `--fs-title` | 24 | Título da raiz da aba |
| `--fs-heading` | 18 | `h2`, título de página empilhada, horário da dose |
| `--fs-body` | 16 | Texto e linhas |
| `--fs-small` | 14 | Metadado de linha, rótulo de campo, ajuda e erro |
| `--fs-label` | 12 | `.label` em caixa alta (cabeçalho de tabela e folha) e rótulo da aba. Mínimo do app |

## Componentes (`ui/kit.jsx`)

- **TopBar** `{ title, root, action, search }`: raiz com título de 24 px; páginas com Voltar e título de 18 px; no máximo uma ação além da busca. Na raiz, o avatar abre o Perfil.
- **Row** `{ lead, title, meta, end, onClick }` dentro de `.group` (bloco com divisórias de 1 px; nunca um cartão por linha). `<ul class="group" role="list">` também funciona.
- **Tile** `{ icon, tone }`: ícone de 40 px; `tone` `accent`, `health` ou `record`.
- **Section** `{ label, end, id }`: `h2` de 18 px acima do grupo; `end` para contagem ou um `.ghost`.
- **Card** (`.card`, `.card-head`): bloco solto com padding 16. Não aninhar cartões.
- **Sheet** (`openSheet(render, title)`): tarefas curtas de até 2 campos. Três campos ou mais viram página da pilha (`open("reminder-edit")`, `open("sleep-edit")`).
- **confirm({ title, text, action, danger })**: o título nomeia o que será afetado (`Excluir "Creatina"?`), o botão usa verbo + objeto, Cancelar recebe o foco.
- **Chips** (filtro e presets; `.chip.health` na Saúde), **Seg** (2–4 opções exclusivas), **Switch** (`tone="health"`), **Stepper** (número com − e +).
- **Field** + `fieldProps(id, error, hint)`: rótulo visível sempre, placeholder só como exemplo ("Ex.: 5 g"). Erro aparece ao sair do campo ou ao salvar, some ao voltar a digitar e substitui a ajuda. Botão de salvar nunca fica desabilitado: com erro, foca o primeiro campo inválido.
- **Empty** `{ title, text, action, tone }`: o que vai aqui, por que vale preencher e uma ação com verbo ("Criar lembrete"). Filtro vazio oferece "Ver todos". Sem ilustração; só a `GridMark`.
- **GridMark** `{ tone, size, busy }`: grade 4×4 da marca com a anilha em azul (treino) ou verde-água (saúde).
- **Clip** `{ id, name }` (`ui/Clip.jsx`): vídeo 16:9 do exercício, local, mudo e em repetição; toca sozinho, pausa ao toque e não toca sozinho com movimento reduzido. Sem vídeo mostra a foto; sem foto, o desenho alterna início e fim do movimento. `Thumb` com `clip` marca quem tem vídeo.
- **Thumb** `{ id, clip }`: foto; sem foto, o desenho do movimento; sem desenho, `MuscleThumb` (recorte do corpo com o músculo aceso em `--accent`); sem músculo definido, o haltere. Desenho errado é pior que nenhum: a lista em `tools/prepare-drawings.py` é feita à mão.
- **BlockChart** (`features/train/evolution-card.jsx`): evolução em colunas de blocos, até 11 treinos e 8 degraus. A altura vem de `blockChart` em `domain/evolution.js`.
- **Conclusão** (`features/workout/done.jsx`): um bloco por série de trabalho, anel na série do recorde, volume em destaque e "Ver detalhes" ou "Concluir". Sem barra de abas.
- **Toast** com Desfazer para ações reversíveis (marcar dose, excluir sessão).

## Padrões consolidados

Classes de `ui/app.css` que todas as features usam. Antes de criar uma classe nova numa feature, veja se uma destas resolve.

| Padrão | Classe | Notas |
| --- | --- | --- |
| Barra de progresso | `.meter` (6 px) · `.meter.lg` (8 px) | Preenchimento `i` com `width`. Cor: azul padrão, `.health`, `.record` (completa), `.warn` (atrasada). Recuperação usa `.meter.health[data-state]`. Metas, conquistas, descanso, água e nutrição usam a mesma. |
| Bloco com divisórias | `.group` | Também em listas de feature (`group co-tips`, `group gl-list`): fundo, contorno `--card-line`, raio 12 vêm daqui. |
| Grade de números | `.stats` (3 col) · `.stats.two` | Aceita `div > span + strong` ou `dl > div > dt + dd`. Relatório, recordes do exercício e composição corporal. |
| Número de destaque com contexto | `.hero-line` | `strong` em `--fs-display`, o resto em linha (peso atual, nível). |
| Linha com interruptor | `.switch-row` | Ícone + `.grow` (título e meta) + `Switch`. Ajustes, Health Connect, periodização. |
| Navegação de período | `.month-nav` | Anterior · título (18 px, centro) · próximo. O diário de nutrição soma `.day-nav` só para o recuo vertical. |
| Ícone de gravidade | `.tile` + `accent` · `health` · `warn` · `record` | O treinador usa `.tile` (não há mais `co-sev`). |
| Chips | `.chip` | Selecionado por `aria-pressed` **ou** `aria-checked`; alvo de 44 px pelo `::after`. `.chips.scroll` para rolar. |
| Formulário da Saúde | `.form.health` | Chips e segmentos selecionados e foco do campo em verde-água. Formulário sem `.health` fica azul (ficha, metas, corpo). |
| Só leitor de tela | `.sr-only` | Único utilitário; não criar `*-sr` por feature. |
| Etiqueta sobre foto | `.ph-pose`, `.cmp-tag` | Fundo `--bg` a 78 %, texto `--text`; funciona nos dois temas. |

Exceções conscientes: `.thumb` tem fundo branco (fotos do catálogo vêm em fundo branco); as imagens de compartilhar (relatório, pesagem) são PNG escuros com cores fixas da marca, fora do tema; o mesociclo usa canto de 22 % (bloco da grade da marca).

## Padrões

- Navegação: 4 abas (Treinar, Exercícios, Progresso, Saúde), pilha por aba, Voltar fecha camada → desempilha → volta a Treinar. Perfil e Ajustes são páginas empilhadas, abertas pelo avatar. Progresso tem quatro seções (`.tabs`): Resumo, Treinos, Corpo e Fotos.
- Listas de saúde: dose com estado em ícone + texto (pendente, tomado, atrasado, pulado), ações "Tomei" (verde-água) e "Pular" abaixo do nome; "Desfazer" depois de resolvida.
- Aviso médico discreto no fim das telas de saúde: "Lembretes e estimativas não substituem orientação médica."
