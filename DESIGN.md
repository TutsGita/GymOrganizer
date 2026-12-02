# DESIGN.md · Gym Organizer (interface 0.6)

Fonte da verdade visual da interface nova (`web/`). Tokens em `web/src/ui/tokens.css`, componentes em `web/src/ui/kit.jsx`, estilos em `web/src/ui/app.css`. Marca: `docs/brand/README.md`.

## Princípios

1. **Plano e silencioso.** Hierarquia vem de superfície (`--surface` sobre `--bg`), tamanho e espaço. Sem gradiente, vidro, brilho ou sombra de profundidade.
2. **Os números têm o peso.** kg, reps, horas e doses em `tabular-nums`; títulos pequenos, números de destaque grandes.
3. **Uma ação principal por tela.** Os outros botões são secundários (`.btn`) ou fantasmas (`.ghost`).
4. **Tudo com toque de 44 px**, foco visível (contorno de 2 px em `--accent`) e contraste AA nos dois temas.
5. **Personalidade pela marca, não por enfeite:** a grade 4×4 com a anilha (`GridMark`) nos estados vazios e no carregamento; a pílula da aba ativa.

## Cor: lima × verde-água

| Papel | Token | Onde |
| --- | --- | --- |
| Ação e treino | `--accent` (lima no escuro, oliva no claro), `--accent-soft`, `--on-accent` | Botão primário, aba ativa, séries concluídas, gráficos de treino, links |
| Saúde | `--health`, `--health-soft`, `--on-health` | Aba Saúde inteira (botões, chips, interruptores, gráfico de sono), doses, sono, recuperação, cartão "Saúde hoje" |
| Atenção | `--warmup` (`--warn-soft` de fundo) | Dose atrasada, série de aquecimento, aviso |
| Perigo | `--failure` | Excluir, erro de campo |
| Recorde | `--record` | Só troféu de recorde pessoal |

Regras: verde-água **só** para saúde; dentro da aba Saúde a ação principal é `.btn.health`, não lima. Cor nunca é o único sinal (sempre texto ou ícone junto). Lima nunca como texto no tema claro: lá `--accent` já é oliva. `--text-faint` só para metadado, nunca sobre `--surface-3`.

## Tokens

- Superfícies: `--bg`, `--surface`, `--surface-2` (campos, chips), `--surface-3` (pressionado), `--border`, `--border-strong`, `--card-line` (contorno de 1 px de cartões e grupos).
- Texto: `--text`, `--text-muted`, `--text-faint`.
- Espaço (base 4): `--s1` 4 · `--s2` 8 · `--s3` 12 · `--s4` 16 · `--s6` 24 · `--s8` 32. Entre seções da página: 24. Dentro de um grupo: 8–12.
- Raio: `--r-sm` 6 · `--r-tile` 10 (ícone de linha, eco do bloco da marca) · `--r-md` 12 (cartão, botão, campo) · `--r-lg` 20 (folha).
- Movimento: `--ease-out`, 150–250 ms, só para mudança de estado. `prefers-reduced-motion` desliga tudo.
- Barra de abas: `--tabbar-h` 64 px.

## Tipografia

Inter (cai para Roboto no Android). Pesos 400 texto, 500 rótulos e botões, 600 títulos; nada acima de 600.

| Token | Tamanho | Uso |
| --- | --- | --- |
| `--fs-display` | 32 | Número de destaque (duração do sono) com `.display` |
| `--fs-title` | 24 | Título da raiz da aba |
| `--fs-heading` | 18 | `h2`, título de página empilhada, horário da dose |
| `--fs-body` | 16 | Texto e linhas |
| `--fs-small` | 14 | Metadado de linha, rótulo de campo, ajuda e erro |
| `--fs-label` | 12 | `.label` (cabeçalho de grupo, caixa alta) e rótulo da aba. Mínimo do app |

## Componentes (`ui/kit.jsx`)

- **TopBar** `{ title, root, action, search }`: raiz com título de 24 px; páginas com Voltar e título de 18 px; no máximo uma ação além da busca.
- **Row** `{ lead, title, meta, end, onClick }` dentro de `.group` (bloco com divisórias de 1 px; nunca um cartão por linha). `<ul class="group" role="list">` também funciona.
- **Tile** `{ icon, tone }`: ícone de 40 px; `tone` `accent`, `health` ou `record`.
- **Section** `{ label, end, id }`: `h2.label` acima do grupo; `end` para contagem ou um `.ghost`.
- **Card** (`.card`, `.card-head`): bloco solto com padding 16. Não aninhar cartões.
- **Sheet** (`openSheet(render, title)`): tarefas curtas de até 2 campos. Três campos ou mais viram página da pilha (`open("reminder-edit")`, `open("sleep-edit")`).
- **confirm({ title, text, action, danger })**: o título nomeia o que será afetado (`Excluir "Creatina"?`), o botão usa verbo + objeto, Cancelar recebe o foco.
- **Chips** (filtro e presets; `.chip.health` na Saúde), **Seg** (2–4 opções exclusivas), **Switch** (`tone="health"`), **Stepper** (número com − e +).
- **Field** + `fieldProps(id, error, hint)`: rótulo visível sempre, placeholder só como exemplo ("Ex.: 5 g"). Erro aparece ao sair do campo ou ao salvar, some ao voltar a digitar e substitui a ajuda. Botão de salvar nunca fica desabilitado: com erro, foca o primeiro campo inválido.
- **Empty** `{ title, text, action, tone }`: o que vai aqui, por que vale preencher e uma ação com verbo ("Criar lembrete"). Filtro vazio oferece "Ver todos". Sem ilustração; só a `GridMark`.
- **GridMark** `{ tone, size, busy }`: grade 4×4 da marca com a anilha em lima (treino) ou verde-água (saúde).
- **Toast** com Desfazer para ações reversíveis (marcar dose, excluir sessão).

## Padrões

- Navegação: 5 abas (Início, Treino, Saúde, Histórico, Perfil), pilha por aba, Voltar fecha camada → desempilha → volta à Início.
- Listas de saúde: dose com estado em ícone + texto (pendente, tomado, atrasado, pulado), ações "Tomei" (verde-água) e "Pular" abaixo do nome; "Desfazer" depois de resolvida.
- Aviso médico discreto no fim das telas de saúde: "Lembretes e estimativas não substituem orientação médica."
