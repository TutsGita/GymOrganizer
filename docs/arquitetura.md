# Arquitetura

O app é uma tela Android (Java) que abre uma interface web guardada no próprio APK. Não há servidor.

```
app/src/main/java/…       Android: WebView, arquivos, lembretes, widgets, balança, fotos, Health Connect
app/src/main/assets/      catálogo de exercícios, miniaturas, desenhos, vídeos e ui/ (interface já compilada)
web/src/core              datas, números e texto
web/src/data              IndexedDB, migrações e backup
web/src/domain            regras de treino, saúde e progresso, sem tela
web/src/catalog           leitura e busca dos exercícios
web/src/platform          única porta entre a interface e o Android
web/src/features          telas
web/src/ui                peças visuais e cores
tools/                    scripts que preparam o catálogo, os vídeos e os desenhos
```

## Regras

- Tela não faz conta: regra de negócio fica em `web/src/domain/`, com teste.
- Mudança no formato dos dados entra como migração nova em `web/src/data/migrations/`, com teste.
- O build da interface sai em `app/src/main/assets/ui/` e vai para o repositório. O Gradle não depende de Node.
- A página abre por `file:///android_asset/`, onde módulos ES não carregam. Por isso o build gera um script clássico.

## Dados

Os dados ficam no IndexedDB `gym-organizer` (esquema em `web/src/data/schema.js`). A cada mudança, o app grava também uma cópia no `localStorage`, em `gym-organizer-v1`. Essa cópia serve ao backup automático do Android, que só inclui o Local Storage, e à leitura de dados das versões até a 0.4.
