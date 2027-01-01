# Marca do Gym Organizer

<p align="center">
  <img src="../../assets/gym-organizer-logo.svg" alt="Gym Organizer" width="420">
</p>

## Conceito

O símbolo é um **G desenhado numa grade 4×4 de blocos**, que são os dias e as séries da sua agenda.
A peça que fecha o G não é um bloco: é uma **anilha redonda**, em verde, a cor do que já foi feito.
Os blocos representam a organização e a anilha, o treino. Não usamos halter genérico nem selo de "concluído".

A grade também é um motivo da interface: calendário de treinos, carregamento e estados vazios podem usar blocos 4×4 com a mesma proporção.

## Arquivos

| Arquivo | Uso |
|---|---|
| `assets/gym-organizer-logo.svg` | Lockup horizontal num cartão escuro. Padrão do README, funciona no GitHub claro e escuro |
| `assets/gym-organizer-logo-on-dark.svg` | Lockup transparente para fundo escuro |
| `assets/gym-organizer-logo-on-light.svg` | Lockup transparente para fundo claro |
| `assets/gym-organizer-mark.svg` | Símbolo no ladrilho escuro (avatar, favicon, redes) |
| `assets/gym-organizer-mark-on-dark.svg` / `-on-light.svg` | Só o símbolo, transparente, recortado rente |
| `assets/gym-organizer-mark-mono.svg` | Símbolo em `currentColor`, para a interface web herdar a cor |
| `tools/gym-organizer.svg` | Ícone-mestre 108×108 (mesma arte do ícone adaptativo), origem dos PNGs |
| `app/src/main/res/mipmap-anydpi-v26/ic_launcher*.xml` | Ícone adaptativo (fundo, frente e monocromático) |
| `app/src/main/res/drawable/ic_launcher_foreground.xml` / `ic_launcher_monochrome.xml` | Camadas vetoriais 108 dp |
| `app/src/main/res/values/ic_launcher_background.xml` | Cor de fundo do ícone (`#0C1016`) |
| `app/src/main/res/mipmap-*/ic_launcher.png`, `ic_launcher_round.png` | Ícones legados de 48 a 192 px |
| `app/src/main/res/drawable/ic_stat_gym.xml`, `ic_stat_pill.xml` | Ícones de notificação de 24 dp (só alfa) |
| `docs/brand/play-icon-512.png` | Ícone da Google Play: 512×512, RGB opaco |
| `docs/brand/feature-graphic-1024x500.png` | Imagem de destaque da Play, RGB opaco |
| `docs/brand/tokens.json` | Paleta da interface (claro/escuro) e contrastes calculados |

No README, quem quiser trocar o cartão pelas versões transparentes por tema pode usar:

```html
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/gym-organizer-logo-on-dark.svg">
  <img src="assets/gym-organizer-logo-on-light.svg" alt="Gym Organizer" width="420">
</picture>
```

## Construção

Medidas na grade de 108 unidades do ícone Android (1 u = 1 dp no ícone adaptativo).

- **Símbolo:** 44 × 44 u, com 4 colunas × 4 linhas.
- **Bloco:** 9,2 u, com raio de canto de 2 u (cerca de 22 % do bloco).
- **Fresta:** 2,4 u (26 % do bloco). É o que faz a grade aparecer nos tamanhos grandes e some em silhueta de G nos pequenos.
- **Anilha:** círculo na posição da barra do G (linha 3, coluna 3), com diâmetro de 1,06 × o bloco. Esses 6 % compensam o círculo parecer menor que o quadrado.
- **Módulo (M):** bloco + fresta = 11,6 u, cerca de ¼ da altura do símbolo. Serve para medir os espaços.
- **Lockup:** a altura da maiúscula do nome é 0,48 × a altura do símbolo. O espaço entre símbolo e nome é 1,25 M, e o nome fica centrado na altura do símbolo.

## Cores do símbolo

| Contexto | Blocos | Anilha | Nome | Fundo |
|---|---|---|---|---|
| Escuro (padrão) | `#C7F464` lima | `#5EEAD4` verde-água | `#ECEDEF` | `#0F1013` |
| Claro | `#15171B` tinta | `#0F766E` verde-água escuro | `#15171B` | `#F6F6F4` |
| Uma cor | tudo `currentColor`, branco ou preto | | | |

Não use lima sobre fundo claro: o contraste é de 1,17:1.

## Paleta da interface

Os valores estão em `tokens.json`. Mantive os cinco valores-base propostos (`#0F1013`, `#1A1C21`, `#ECEDEF`, `#C7F464`, `#5EEAD4`) e acrescentei só o que faltava:

- **Tema claro:** `accent` oliva `#4A6311`, porque a lima não passa como texto no claro, e `health` `#0F766E`.
- **`done`:** igual ao `accent`. Concluir série é a ação-assinatura do app, e um terceiro verde ao lado da lima e do verde-água embaralharia a leitura.
- **`record` (recorde pessoal):** violeta, `#C4B5FD` no escuro e `#6D28D9` no claro. É o único matiz fora da família verde, então destaca sem competir.

| Token | Escuro | Claro |
|---|---|---|
| bg | `#0F1013` | `#F6F6F4` |
| surface / surface2 / surface3 | `#1A1C21` / `#22252B` / `#2B2F36` | `#FFFFFF` / `#EFEFEC` / `#E7E7E3` |
| border / borderStrong | `#2A2D34` / `#3A3E47` | `#E0E0DB` / `#C8C9C3` |
| text / textMuted / textFaint | `#ECEDEF` / `#A3A7AF` / `#868B94` | `#15171B` / `#565A62` / `#6B7079` |
| accent / accentSoft / onAccent | `#C7F464` / `#29301E` / `#0F1013` | `#4A6311` / `#EDFBCD` / `#FFFFFF` |
| health / healthSoft | `#5EEAD4` / `#1A2F2E` | `#0F766E` / `#DCFAF6` |
| done | `#C7F464` | `#4A6311` |
| warn / danger / record | `#FBBF24` / `#F87171` / `#C4B5FD` | `#B45309` / `#B91C1C` / `#6D28D9` |

Contraste WCAG 2.x (texto normal pede no mínimo 4,5:1):

| Par | Escuro | Claro |
|---|---|---|
| text sobre bg / surface | 16,24 / 14,55 | 16,58 / 17,94 |
| textMuted sobre bg / surface | 7,89 / 7,06 | 6,40 / 6,92 |
| textFaint sobre bg / surface | 5,56 / 4,98 | 4,60 / 4,98 |
| accent sobre bg / surface | 15,00 / 13,44 | 6,29 / 6,81 |
| onAccent sobre accent | 15,00 | 6,81 |
| accent sobre accentSoft | 10,78 | 6,25 |
| health sobre bg / healthSoft | 12,86 / 9,53 | 5,06 / 4,96 |
| warn / danger / record sobre bg | 11,40 / 6,88 / 10,31 | 4,64 / 5,98 / 6,57 |

Use `textFaint` só para metadados e texto desabilitado; sobre `surface3` ele não chega a 4,5:1.

## Tipografia

- **Família da marca:** [Inter](https://rsms.me/inter/), licença SIL OFL.
- **Wordmark:** Inter SemiBold (600), tracking de −1 % e G com esporão (recurso `cv10`), que ecoa a haste do G de blocos. Está convertido em contornos dentro dos SVG, então não depende da fonte instalada. Não redigite o nome em outra fonte.
- **Interface:** [Archivo](https://github.com/Omnibus-Type/Archivo), licença SIL OFL: 400 para texto, 500 para rótulos e botões e 600 para títulos. Archivo Expanded 700 só em título de aba e número de destaque. Tamanhos: 16 px de corpo, 14 px secundário e 12 px só para metadados.

## Área de respiro

Deixe no mínimo **1 M livre em todos os lados** do lockup e do símbolo. M é cerca de ¼ da altura do símbolo: com o símbolo a 48 px, o respiro é de 12 px. Nesse espaço não entra texto, borda nem outro logo.

## Tamanhos mínimos

| Peça | Tela | Impresso |
|---|---|---|
| Símbolo | 24 px | 8 mm |
| Lockup horizontal | 160 px de largura (símbolo com uns 24 px) | 35 mm |
| Favicon de 16 px | só com o ladrilho `gym-organizer-mark.svg`, porque a grade vira textura | não se aplica |

## Ícone Android

- **Adaptativo** (minSdk 26): fundo `@color/ic_launcher_background`, frente `@drawable/ic_launcher_foreground` com o símbolo de 44 dp centrado (todo dentro da zona segura de 66 dp) e `<monochrome>` `@drawable/ic_launcher_monochrome` com o símbolo de 40 dp em uma cor, para o ícone temático do Android 13+.
- **Legado:** PNGs de 48, 72, 96, 144 e 192 px, um quadrado arredondado e um redondo. A forma ocupa 44/48 do quadro e não tem sombra.
- **Manifesto:** `android:icon="@mipmap/ic_launcher"` e `android:roundIcon="@mipmap/ic_launcher_round"`.
- **Notificação:** `ic_stat_gym` (G de blocos) para treino e água, e `ic_stat_pill` (cápsula de duas metades) para lembretes de remédio e suplemento. São só branco com alfa, e o sistema pinta. Para tingir, use `setColor()` com o `accent` do tema.

## Google Play

- **Ícone:** `play-icon-512.png`, 512×512 RGB sem transparência e sangrado. A Play aplica os cantos arredondados, então não arredonde nem coloque sombra.
- **Imagem de destaque:** `feature-graphic-1024x500.png`. A grade de calendário à direita é ilustrativa, com dados fictícios. O texto fica no terço esquerdo, longe das bordas.

## O que não fazer

- Não aplicar gradiente, brilho, sombra, contorno ou efeito 3D no símbolo.
- Não trocar a anilha por um bloco quadrado nem mudar a posição dela.
- Não colorir blocos com outros matizes nem pintar cada bloco de uma cor. As únicas cores são as da tabela.
- Não usar o símbolo lima sobre fundo claro. Use a versão `-on-light`.
- Não esticar, girar, inclinar, espelhar nem mudar o espaçamento da grade.
- Não fechar a fresta entre os blocos em tamanhos grandes nem desenhar a grade com mais ou menos células.
- Não pôr o símbolo sem ladrilho sobre foto ou fundo movimentado.
- Não voltar ao hexágono roxo com G em degradê da identidade anterior (até a 0.5).

## Como reexportar

Os PNGs saem da arte vetorial: `tools/gym-organizer.svg` e os XML de `res/drawable`. Para gerar de novo, rasterize no tamanho exato (Chromium, Inkscape ou outro):

- **mipmaps:** 48, 72, 96, 144 e 192 px, com a forma ocupando 44/48 do quadro;
- **Play:** o recorte central 72×72 da arte de 108, exportado em 512 px e opaco.
