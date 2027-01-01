<p align="center">
  <img src="docs/previews/capa.png" alt="Gym Organizer: seu treino no celular, sem conta e sem internet. Três telas do app: Treinar, treino em andamento e treino completo." width="100%">
</p>

<p align="center">
  <a href="https://github.com/TutsGita/GymOrganizer/releases/latest"><img alt="Baixar o APK" src="https://img.shields.io/badge/Baixar_APK-última_versão-4AA3FF?style=for-the-badge&logo=android&logoColor=white"></a>
</p>

<p align="center">
  <img alt="Android 8.0 ou superior" src="https://img.shields.io/badge/Android-8.0_ou_superior-35D07F?logo=android&logoColor=white">
  <img alt="Sem conta e sem anúncios" src="https://img.shields.io/badge/sem_conta-sem_anúncios-4AA3FF">
  <a href="LICENSE"><img alt="Licença MIT" src="https://img.shields.io/badge/licença-MIT-9FADBD"></a>
</p>

**Gym Organizer** é um aplicativo Android gratuito e de código aberto para montar fichas, registrar o treino série por série e acompanhar a evolução. Em português, sem cadastro, sem anúncio e sem limite de fichas ou de histórico.

## Como funciona

| Treine | Aprenda o movimento | Veja a evolução |
| :---: | :---: | :---: |
| <img src="docs/previews/treino.png" alt="Treino em andamento, com a última carga ao lado de cada série e o descanso contando" width="230"> | <img src="docs/previews/exercicio.png" alt="Página do agachamento com vídeo, músculos e gráfico de carga" width="230"> | <img src="docs/previews/progresso.png" alt="Progresso com mapa dos músculos trabalhados" width="230"> |
| A carga da última vez já vem preenchida. Um toque conclui a série e começa o descanso. | Vídeos que tocam sem internet, músculos envolvidos, passo a passo e seus recordes. | Músculos trabalhados, volume, recordes, peso, medidas e fotos. |

## O que tem dentro

**Treinar**
- Rotinas em sequência (A/B/C) ou por dia da semana, com o próximo treino e a sua evolução na tela inicial
- Aquecimento, drop, falha, bi-set e circuito; esforço (RPE) e nota por série
- Fim de treino com um bloco por série, recordes e comparação com a última vez
- Descanso por exercício, calculadora de anilhas, quilos ou libras
- Modelos prontos, ficha em PDF e envio de ficha para outra pessoa

**Exercícios**
- 1.298 exercícios com nomes em português de academia, 161 deles com vídeo dentro do app e outros 166 com desenho do movimento
- Busca por nome, músculo ou equipamento, que entende erro de digitação
- Exercícios criados por você

**Progresso**
- Carga máxima estimada, recordes, volume por semana e metas com data
- Dicas do treinador e estimativa de recuperação por músculo, calculadas no aparelho
- Peso, medidas, fotos e balança Bluetooth (OKOK, Xiaomi Mi Body Composition Scale 2, PICOOC Mini Lite, QN/Renpho)

**Saúde**
- Água, alimentação, sono e lembretes de remédios e suplementos
- Leitura de passos, sono, peso e frequência cardíaca pelo Health Connect (Android 14 ou superior)

<p align="center">
  <img src="docs/previews/treinar.png" alt="Aba Treinar com a semana e o próximo treino" width="16%">
  <img src="docs/previews/fim.png" alt="Treino completo, com um bloco por série, recorde e comparação com a última vez" width="16%">
  <img src="docs/previews/exercicios.png" alt="Lista de exercícios com miniaturas" width="16%">
  <img src="docs/previews/recuperacao.png" alt="Mapa de recuperação muscular" width="16%">
  <img src="docs/previews/saude.png" alt="Aba Saúde com doses e água do dia" width="16%">
  <img src="docs/previews/claro.png" alt="Tema claro" width="16%">
</p>

## Instalar

1. No celular, baixe o arquivo `.apk` da [versão mais recente](https://github.com/TutsGita/GymOrganizer/releases/latest).
2. Abra o arquivo. Se o Android pedir, autorize o navegador a instalar aplicativos.
3. Confirme a instalação.

**Para atualizar**, baixe o APK novo e instale por cima, sem desinstalar: seus dados continuam lá. O app não avisa sozinho: em **Perfil → Ajustes → Procurar versão nova** você abre a página de downloads.

> Desinstalar apaga os dados. Antes de trocar de celular, exporte um backup em **Perfil → Ajustes → Exportar backup**. As fotos de progresso não entram no backup.

## Privacidade

Seus registros ficam no aparelho. O app não tem conta, servidor, anúncio nem rastreamento. A internet só é usada quando você busca um alimento ou lê um código de barras. Links abrem no navegador. Detalhes na [política de privacidade](docs/privacidade.md) e nas [notas de segurança](docs/seguranca.md).

As estimativas de composição corporal, as dicas e os lembretes são informativos e não substituem orientação profissional.

## Para quem programa

App Android em Java que abre uma interface web (Preact e Vite) guardada no próprio APK. Requer JDK 17 ou superior e Android SDK 36.

```bash
./gradlew :app:assembleDebug     # no Windows: .\gradlew.bat :app:assembleDebug
```

A interface já vem compilada em `app/src/main/assets/ui/`. Para mudar algo em [`web/`](web/):

```bash
cd web
npm ci
npm test
npm run build
```

[Arquitetura](docs/arquitetura.md) · [Dados e migrações](web/README.md) · [Visual](DESIGN.md) · [Marca](docs/brand/README.md)

Achou um erro ou tem uma ideia? [Abra uma issue](https://github.com/TutsGita/GymOrganizer/issues). Para falha de segurança, não publique dados pessoais nem arquivos de backup.

## Créditos e licença

Código sob a [licença MIT](LICENSE). Exercícios, vídeos, ícones e tabelas de alimentos vêm de projetos abertos, cada um com a própria licença: veja [créditos e licenças](docs/credits.md) e o [histórico de versões](CHANGELOG.md).
