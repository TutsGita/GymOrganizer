<p align="center">
  <img src="assets/gym-organizer-logo.svg" alt="Gym Organizer — Train Smarter" width="460">
</p>

<p align="center">
  <strong>Sua agenda de treino, seu peso e sua evolução, tudo no celular e sem internet.</strong>
</p>

<p align="center">
  <a href="https://github.com/TutsGita/GymOrganizer/releases/latest"><img alt="Baixar APK" src="https://img.shields.io/badge/⬇_Baixar_APK-última_versão-7c3aed?style=for-the-badge"></a>
</p>

<p align="center">
  <img alt="Android 8.0+" src="https://img.shields.io/badge/Android-8.0%2B-3ddc84?logo=android&logoColor=white">
  <img alt="Funciona offline" src="https://img.shields.io/badge/offline-sim-555">
  <a href="LICENSE"><img alt="Licença MIT" src="https://img.shields.io/badge/licença-MIT-blue"></a>
</p>

<p align="center">
  <img src="docs/previews/inicio.png" alt="Início" width="200">
  <img src="docs/previews/treino-ativo.png" alt="Treino em andamento" width="200">
  <img src="docs/previews/exercicio.png" alt="Página do exercício" width="200">
  <img src="docs/previews/historico.png" alt="Histórico" width="200">
</p>

---

## ✨ O que ele faz

A versão 0.5 tem uma interface nova: escura, plana e com quatro abas.

| | |
| --- | --- |
| 🏠 **Início** | O próximo treino da sua rotina com um toque para começar, a semana com sua meta, peso e água do dia, nota do dia e recordes recentes. |
| 🏋️ **Treino em andamento** | Tabela Série · Anterior · kg · Reps · ✓. O ✓ repete o que você fez da última vez e já inicia o descanso. Séries de aquecimento, drop e falha, trocar e reordenar exercícios, e resumo com recordes no fim. |
| 📈 **Página de cada exercício** | Gráfico de 1RM estimado, carga máxima e volume, recordes pessoais, histórico de séries, como fazer e uma nota fixada que aparece no treino. |
| 🗓️ **Rotinas e fichas** | Fichas em sequência A/B/C ou por dia da semana, duplicar, exportar em PDF e criar ficha a partir de um treino. |
| 📚 **Catálogo** | 1.298 exercícios com instruções em português, fotos e vídeos. Também dá para criar os seus. |
| 📆 **Histórico** | Mapa de frequência de 16 semanas, filtro por mês, página de cada sessão e de cada dia. |
| 🔍 **Busca única** | Acha exercício, ficha, sessão, dia ou ação ("Registrar peso", "Iniciar Treino B") de qualquer tela. |
| 👥 **Perfis** | Cada pessoa tem suas fichas, treinos, pesagens e mapa de grupos musculares. |
| ⚖️ **Peso e composição** | Gráfico de peso e balança Bluetooth (OKOK, Xiaomi Mi Body Scale 2, PICOOC, QN/Renpho) com estimativas de água, gordura, músculo e massa óssea. |
| 💧 **E mais** | Nutrição e água com lembretes, corridas e pedais, conquistas e missões, em **Perfil → Mais**. |
| 💾 **Backup** | Exporte e importe tudo em JSON. O backup automático do Android também guarda os dados. |

## 🖼️ Prévias

| Treino | Perfil | Busca | Tema claro |
| --- | --- | --- | --- |
| <img src="docs/previews/treino.png" width="190"> | <img src="docs/previews/perfil.png" width="190"> | <img src="docs/previews/busca.png" width="190"> | <img src="docs/previews/inicio-claro.png" width="190"> |

Antes e durante a reestruturação: [perfil na versão 0.4](docs/previews/antes-perfil-0.4.png) e [primeiro protótipo do mapa muscular](docs/previews/prototipo-perfil-mapa-muscular.png). O protótipo navegável completo está em [`design/prototype/`](design/prototype/index.html) e a especificação em [`design/spec.md`](design/spec.md).

## 📲 Instalar

1. Baixe o [APK mais recente](https://github.com/TutsGita/GymOrganizer/releases/latest).
2. Abra o arquivo no celular e confirme a instalação (requer **Android 8.0 ou superior**).
3. Depois disso, as novas versões podem ser baixadas pelo próprio app, em **Perfil → Verificar atualizações**.

Ao abrir a 0.5 pela primeira vez, o app copia seus dados da versão anterior para o novo banco e confere a cópia antes de usar. Os dados antigos continuam guardados no aparelho.

## 🛠️ Compilar

Use JDK 17 e Android SDK 35:

```bash
./gradlew :app:assembleDebug        # Windows: .\gradlew.bat :app:assembleDebug
```

A interface fica em [`web/`](web/) (Vite + Preact). O resultado do build já está em `app/src/main/assets/ui/`, então o Gradle não precisa de Node. Depois de mudar algo em `web/`:

```bash
cd web
npm install
npm test          # testes de migração, backup, sincronização e treino
npm run build     # atualiza app/src/main/assets/ui/
```

Arquitetura e plano de migração: [`docs/arquitetura.md`](docs/arquitetura.md).

## 📄 Mais informações

[Histórico de versões](CHANGELOG.md) · [Créditos e licenças](docs/credits.md) · [Licença MIT](LICENSE)

<sub>As metas de nutrição e as estimativas de composição corporal são referências para adultos, não orientação médica.</sub>
