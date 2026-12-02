# Guia: chave do GitHub e lançamento na Play Store (teste fechado)

Este guia é para quem nunca fez nenhum dos dois. Os números e prazos da Play mudam de vez em quando; confira sempre a [página oficial do requisito de teste](https://support.google.com/googleplay/android-developer/answer/14151465) antes de começar.

---

## Parte 1 · Chave (token) do GitHub

### Para que serve
O GitHub não aceita mais sua senha para enviar código pelo terminal. No lugar dela você cria um **token de acesso pessoal** (a "chave"): uma senha gerada por você, com **permissões limitadas**, **prazo de validade** e que pode ser **revogada** a qualquer hora sem trocar a senha da conta.

Você precisa de um token quando:
- usa `git push` por HTTPS ou o `gh` (GitHub CLI) em outro computador;
- quer que uma ferramenta/automação leia ou escreva no seu repositório.

Você **não** precisa de token para clonar repositório público, nem para o app rodar. O Gym Organizer não usa nenhuma chave de API. As únicas conexões são a busca de alimentos (TACO e Open Food Facts) e o download de vídeos, todas públicas e sem chave.

### Como criar (modelo seguro: "fine-grained")
1. Entre em github.com → clique na sua foto → **Settings**.
2. Menu da esquerda, no fim: **Developer settings** → **Personal access tokens** → **Fine-grained tokens** → **Generate new token**.
3. **Token name:** algo como `notebook-gymorganizer`. **Expiration:** 30 a 90 dias (nunca "sem validade").
4. **Repository access:** *Only select repositories* → escolha só `GymOrganizer`.
5. **Permissions → Repository permissions:** `Contents: Read and write` (enviar código) e `Metadata: Read-only` (já vem). Só adicione `Pull requests` ou `Workflows` se for usar.
6. **Generate token** e **copie na hora**: o GitHub mostra o valor uma única vez.
7. Guarde num gerenciador de senhas. Na primeira vez que o `git push` pedir senha, cole o token no lugar dela. Com o GitHub CLI é mais simples: `gh auth login` e siga o navegador (ele guarda o token de forma segura, sem você copiar nada).

### Regras de ouro
- Nunca coloque o token em arquivo do projeto, print, chat ou mensagem de commit.
- Se vazar: **Settings → Developer settings → Tokens → Revoke** (leva 5 segundos) e crie outro.
- O GitHub varre repositórios públicos atrás de tokens vazados e os revoga sozinho, mas não conte com isso.

### Segredos do app (assinatura)
A chave que **realmente importa** neste projeto é o **keystore de assinatura** do app (Parte 2). Ele nunca vai para o GitHub. O arquivo `keystore.properties` e `*.jks` já estão no `.gitignore`.

---

## Parte 2 · Publicar na Play Store com o teste fechado gratuito

### O que a Play exige hoje (confirmado em dezembro de 2026)
- Conta de desenvolvedor: **taxa única de US$ 25** e verificação de identidade.
- Contas **pessoais** criadas depois de 13/11/2023 precisam rodar um **teste fechado com no mínimo 12 testadores que ficaram inscritos por 14 dias seguidos** antes de pedir o acesso à produção. Contas de **organização** são dispensadas dessa regra ([fonte oficial](https://support.google.com/googleplay/android-developer/answer/14151465)).
- Apps novos e atualizações precisam ter **target API 36 (Android 16)** desde 31/08/2026 ([fonte](https://developer.android.com/google/play/requirements/target-sdk)). O projeto já está configurado para isso.
- O envio é um **Android App Bundle (.aab)**, não APK.
- A Play **não permite** que o app se atualize baixando APK de fora dela. Por isso o atualizador por GitHub foi removido da versão 0.6.

### Passo a passo

**1. Crie a conta** em play.google.com/console, pague os US$ 25 e conclua a verificação de identidade (documento + celular). Pode levar alguns dias.

**2. Crie o keystore de assinatura (uma vez só, e faça backup)**
```powershell
keytool -genkeypair -v -keystore gymorganizer-upload.jks -alias upload -keyalg RSA -keysize 2048 -validity 10000
```
Guarde o arquivo `.jks` e as senhas em **dois lugares** (gerenciador de senhas + pen drive/nuvem privada). Perdeu o keystore, perdeu a conta de upload (a Play permite redefinir, mas dá trabalho). Nunca suba no GitHub.

Crie `keystore.properties` na raiz do projeto (já ignorado pelo git):
```properties
storeFile=C:\\caminho\\gymorganizer-upload.jks
storePassword=SUA_SENHA
keyAlias=upload
keyPassword=SUA_SENHA
```

**3. Gere o pacote**
```powershell
.\gradlew.bat bundleRelease
```
O arquivo sai em `app/build/outputs/bundle/release/app-release.aab`. Na primeira publicação, aceite o **Play App Signing** (a Google guarda a chave final; a sua é só a "chave de envio").

**4. Crie o app no Console** → *Criar app* → nome, idioma (português do Brasil), "App", "Gratuito".

**5. Preencha a "Configuração do app"** (painel inicial):
- **Política de privacidade**: URL pública. Pode ser uma página do GitHub Pages ou um arquivo do repositório que diga: o app funciona offline, guarda tudo no aparelho, não envia dados nem tem anúncios. Modelo em `docs/privacidade.md`.
- **Segurança dos dados (Data safety)**: o app não coleta nem compartilha dados pessoais. A busca de alimentos envia só o termo ou o código de barras, por ação sua, a serviços públicos. Declare que as conexões usam HTTPS. Se um dia ativar a leitura do relógio (Health Connect), esta seção muda.
- **Classificação de conteúdo**, **público-alvo** (adultos), **anúncios** (não tem), **app de saúde** (marque que oferece recursos de fitness/saúde, sem função médica).
- **Permissões sensíveis**: notificações, Bluetooth da balança. Explique o uso em uma frase.

**6. Ficha da loja**: nome, descrição curta (80 caracteres) e completa, ícone 512×512 e gráfico 1024×500 (em `docs/brand/`), pelo menos 2 capturas de tela do celular.

**7. Teste fechado**
1. *Testes* → *Teste fechado* → *Criar faixa* → crie uma lista de e-mails com **12 ou mais testadores** (amigos, família, alunos da academia; precisam de conta Google).
2. Envie o `.aab` na faixa, escreva as notas da versão e **publique**.
3. Mande aos testadores o **link de adesão** da faixa. Cada um precisa tocar em "Tornar-se testador" **e instalar** o app pela Play.
4. Eles têm de continuar inscritos **14 dias seguidos** (o contador aparece no Console). Peça que abram o app de vez em quando e deixem feedback, pois a Google olha se houve uso real.

**8. Solicite o acesso à produção** quando o painel liberar o botão (*Painel → Solicitar acesso à produção*). Responda o questionário com sinceridade: como recrutou testadores, o que mudou com o feedback. A análise leva alguns dias.

**9. Produção**: crie a versão de produção (pode promover o mesmo `.aab`), escolha países, envie para análise. Atualizações futuras: suba o `versionCode` em `app/build.gradle`, gere novo `.aab`, publique.

### Armadilhas comuns
- Testador que só aceita o convite e **desinstala** antes de 14 dias zera a contagem dele.
- `versionCode` repetido é rejeitado: sempre suba.
- Link de política de privacidade fora do ar reprova o app.
- Não prometa tratamento médico nas descrições. O app dá estimativas e lembretes, não diagnóstico.

### Se preferir pular os 12 testadores
Abrir a conta como **organização** (precisa de CNPJ e número D-U-N-S) dispensa o teste obrigatório, mas a verificação demora mais.
