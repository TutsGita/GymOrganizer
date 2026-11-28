<p align="center">
  <img src="assets/gym-organizer-logo.svg" alt="Gym Organizer — Train Smarter" width="460">
</p>

<p align="center">
  <strong>Sua agenda de treino, seu peso e sua evolução, tudo no celular e sem internet.</strong>
</p>

<p align="center">
  <a href="https://github.com/TutsGita/GymOrganizer/releases/download/v0.4.1/GymOrganizer-0.4.1.apk"><img alt="Baixar APK" src="https://img.shields.io/badge/⬇_Baixar_APK-0.4.1-7c3aed?style=for-the-badge"></a>
</p>

<p align="center">
  <img alt="Android 8.0+" src="https://img.shields.io/badge/Android-8.0%2B-3ddc84?logo=android&logoColor=white">
  <img alt="Funciona offline" src="https://img.shields.io/badge/offline-sim-555">
  <a href="LICENSE"><img alt="Licença MIT" src="https://img.shields.io/badge/licença-MIT-blue"></a>
</p>

---

## ✨ O que ele faz

| | |
| --- | --- |
| 🗓️ **Agenda de treinos** | Monte fichas por dia da semana ou em sequência A/B/C e exporte o plano em PDF. |
| 📚 **Catálogo de exercícios** | 1.298 exercícios com instruções em português, fotos e vídeos. Também dá para criar os seus. |
| 🏋️ **Treino em andamento** | Marque séries, ajuste cargas, registre drop sets e use o cronômetro de descanso. |
| 👥 **Perfis** | Cada pessoa mantém seu próprio histórico, pesagens e conquistas. |
| ⚖️ **Peso e composição** | Leitura por balança Bluetooth (OKOK, Xiaomi Mi Body Scale 2, PICOOC, QN/Renpho) com estimativas de água, gordura, músculo e massa óssea. |
| 📈 **Evolução** | Calendário com frequência, tempo de treino, pesagens, corridas e pedais. |
| 🏅 **Conquistas e missões** | XP por treino e seis elos, de Ferro a Diamante. |
| 💧 **Nutrição** | Água com lembretes, diário de alimentos (TACO e Open Food Facts) e meta calórica. |
| 💾 **Backup** | Exporte e importe tudo em um arquivo JSON, além do backup automático do Android. |

## 📲 Instalar

1. Baixe o [APK mais recente](https://github.com/TutsGita/GymOrganizer/releases/latest).
2. Abra o arquivo no celular e confirme a instalação (requer **Android 8.0 ou superior**).
3. Depois disso, as novas versões podem ser baixadas pelo próprio app, em **Perfil**.

## 🚧 Em andamento

Estamos redesenhando a interface, ainda **em breve** no app:

- **Visual escuro e plano, inspirado no Obsidian**, com busca única e páginas ligadas entre si.
- **Treino ativo no estilo Hevy**, com registro rápido de séries, coluna "Anterior" e recordes.
- **Mapa de grupos musculares** por perfil, em frente e costas, conforme o que foi treinado.
- **Nova base técnica** (Vite + Preact e IndexedDB) com migração segura dos dados atuais.

A proposta está em [`design/`](design/) e o plano técnico em [`docs/arquitetura.md`](docs/arquitetura.md).

## 🛠️ Compilar

Use JDK 17 e Android SDK 35:

```bash
./gradlew :app:assembleDebug        # Windows: .\gradlew.bat :app:assembleDebug
```

## 📄 Mais informações

[Histórico de versões](CHANGELOG.md) · [Créditos e licenças](docs/credits.md) · [Licença MIT](LICENSE)

<sub>As metas de nutrição e as estimativas de composição corporal são referências para adultos, não orientação médica.</sub>
