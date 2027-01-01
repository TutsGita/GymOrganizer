# Histórico de versões

## 0.10.0

- **Fim de treino**: tela própria com um bloco por série, anel dourado no recorde, volume total e comparação com a última vez do mesmo treino.
- **Evolução na aba Treinar**: o exercício que mais avançou nas últimas 12 semanas, com gráfico em blocos. Só aparece quando houve evolução.
- **Imagens**: 166 exercícios ganharam desenho do movimento, animado na página do exercício; outros 842 mostram o músculo trabalhado na miniatura.
- **Resposta ao toque**: concluir uma série anima e vibra, e recorde tem sinal próprio. Liga e desliga em Perfil → Ajustes.
- **Visual**: semana em blocos, foto inteira no próximo treino e letra Archivo, larga nos títulos e números.
- **Corrigido**: o app não tinha permissão para vibrar durante o treino.
- **Corrigido**: os números do Progresso zeravam no dia 1º; agora contam os últimos 30 dias.
- **Corrigido**: a barra de status ficava preta no tema claro.
- **Permissão nova**: vibrar. O Android concede sem perguntar.

## 0.9.0

- A busca acha mesmo com erro de digitação e mostra primeiro os exercícios mais comuns.
- Se uma tela falhar, só ela para: dá para tentar de novo sem fechar o app.
- Novidades e “Procurar versão nova” agora ficam em Perfil → Ajustes.
- Aba Saúde com menos avisos no topo e ficha com a última carga identificada.
- A interface antiga, da versão 0.4, saiu do app. Seus dados continuam iguais.
- Código: removidas as telas da 0.4, o download de vídeos e os documentos de planejamento.

## 0.8.0

- **Cores novas**: azul nos botões e verde no que já foi feito, nos temas escuro e claro, nos widgets e no ícone.
- **Quatro abas**: Treinar, Exercícios, Progresso e Saúde. Início e Treino viraram uma tela só; Histórico, corpo, fotos e estatísticas ficam em Progresso; o Perfil abre pelo avatar no topo.
- **Vídeos sem internet**: 104 vídeos curtos dentro do app, para 161 exercícios, na página do exercício e durante o treino. A lista de exercícios tem o filtro "Com vídeo".
- **Nomes dos exercícios**: 992 nomes reescritos em português de academia ("Supino inclinado com halteres" no lugar de "Incline halteres Press"), sem nomes repetidos. A busca acha pelo nome novo, pelo antigo e, nos exercícios da base em inglês, pelo original.
- **Treino em andamento**: duração, volume e séries no topo, série concluída em verde, próxima carga destacada e descanso com −15, +15 e Pular.
- **Corrigido**: o treino travava ao concluir uma série de exercício cujo histórico só tinha séries de mais de 12 repetições (panturrilha, abdômen), e não dava para seguir.
- **Corrigido**: nomes em inglês apareciam quando uma página abria antes de o catálogo carregar.
- **APK de publicação**: deixou de ser uma versão de depuração, com código reduzido e a mesma assinatura das versões anteriores.
- **Ajustes**: a opção de água agora vale só para o widget; a água do dia fica na aba Saúde.

## 0.7.1

Versão de correções, sem mudança de dados nem de esquema.

- **Voltar**: se a tela não responder, o app vai para o fundo em vez de ficar parado.
- **Erros avisados**: restaurar backup, backup automático em pasta e abrir ficha recebida avisam a tela quando algo falha, em vez de ficar esperando.
- **Lembretes** passam por uma fila própria e não esperam por arquivos lentos.
- **Idioma do celular**: nomes de arquivo e PDF não dependem mais dele (maiúsculas e minúsculas).
- **Segurança**: o filtro das páginas internas recusa caminhos codificados e barra invertida.
- **Interno**: testes da interface atualizados para o esquema v4 e testes novos no Android.

## 0.7.0

Inclui tudo o que foi feito na 0.6 (aba Saúde, treinador offline, nova identidade), que não teve APK publicado.

- **Treino ativo que guia**: mostra a próxima série, alterna bi-set, tri-set e circuito, descanso por exercício (começa depois do último drop), RPE e nota por série, aquecimento calculado e calculadora de anilhas (kg ou lb).
- **Fichas**: faixa de repetições, descanso e grupos por exercício, modelos prontos, compartilhar ficha como arquivo e abrir ficha recebida de outro app.
- **Histórico**: editar treinos passados e registrar um treino que não foi gravado; resumo do mês, agrupamento por semana, corridas e pedais.
- **Análise**: 1RM corrigido (1 repetição = carga; acima de 12 reps não estima), exercícios com peso do corpo, metas, aviso de fadiga, regras novas do treinador e relatório do mês em imagem.
- **Início e Perfil refeitos**, boas-vindas para quem começa, página de Ajustes (tema, unidade kg/lb, descanso, meta, backup) e busca melhorada.
- **Saúde**: água, nutrição, sono, doses com estoque, aviso de horário exato dos lembretes e **Health Connect** (só leitura de sono, passos, peso e frequência cardíaca em repouso; Android 14 ou mais novo).
- **Corpo**: balança Bluetooth na interface nova, medidas com gráfico, fotos de progresso (ficam só no aparelho) com comparação e conquistas e missões refeitas.
- **Android**: lembretes no horário exato, notificação fixa do treino, backup automático numa pasta, importar e exportar CSV, tela de abertura e widgets nos temas claro e escuro, menos travamentos.
- **Visual unificado** em todas as telas, inclusive as da interface anterior.

## 0.5.0

- **Interface nova**, escura e plana: quatro abas (Início, Treino, Histórico e Perfil) e uma busca única (lupa, `/` ou Ctrl+K) que acha exercícios, fichas, sessões, dias e ações.
- **Início**: próximo treino da rotina, semana com meta, peso e água do dia, nota do dia e recordes recentes.
- **Treino ativo**: tabela Série · Anterior · kg · Reps · ✓. O ✓ usa o valor anterior se nada for digitado e inicia o descanso. Séries de aquecimento (A), drop (D) e falha (F), apagar com desfazer, trocar e reordenar exercícios, minimizar com a barra "Treino em andamento" e resumo com recordes ao finalizar.
- **Página do exercício**: gráfico de 1RM estimado, carga máxima ou volume por período, recordes, histórico de séries, como fazer e nota fixada no treino com links `[[Nome]]`.
- **Histórico**: mapa de frequência de 16 semanas, filtro por mês, página da sessão (repetir, salvar como ficha, excluir com desfazer) e página do dia com nota.
- **Perfil**: peso corporal, volume semanal, grupos musculares, melhores 1RM, tema escuro/claro/sistema, descanso padrão, meta semanal e backup.
- **Dados**: fichas e rotinas por perfil, banco IndexedDB com migração verificada (ida e volta sem perda) e cópia do estado antes de cada migração ou importação. A interface anterior continua lendo e gravando os mesmos dados.
- Balança Bluetooth, nutrição, conquistas, missões e corridas abrem a partir de **Perfil → Mais**, na interface anterior.

## Antes da 0.5.0

- Em **Perfil → Backup dos dados**, exporte todos os dados para um arquivo JSON e importe um backup com validação e confirmação antes de substituir os dados atuais.
- Backup automático do Android ativado para os dados do app (perfis, fichas, planos e históricos). Vídeos salvos ficam de fora.
- Em **Perfil**, o mapa **Grupos musculares treinados** mostra frente e costas com os músculos trabalhados pelo perfil ativo nos últimos 7, 30 ou 90 dias, ou em todo o histórico.

## 0.4.1

- Resumo de execução em português na seção **Como fazer**, com passo a passo expansível e disponível offline.
- Fotos e demonstrações licenciadas complementam as instruções. O catálogo oferece um filtro para exercícios com foto e vídeo.

## 0.4.0

Alterações desde a última versão pública, 0.3.0.

- Nova barra de navegação com botão central para iniciar ou retomar treino, aba de Nutrição e atalhos de Temas e Conquistas no Perfil.
- Exportação de planos semanais e sequenciais em PDF pelo seletor de arquivos do Android.
- Progressão por perfil com XP por exercício e missões diárias e semanais. Seis elos, de Ferro a Diamante, até o nível 60.
- Catálogo offline em português e mais demonstrações licenciadas do wger e do Wikimedia Commons. Os vídeos só são salvos quando solicitados.
- 80 medalhas por perfil, com categorias de treino, força, cardio, metas, volume e recuperação. Corrigir ou excluir registros recalcula as conquistas.
- Diário de corridas, pedais e outras atividades por perfil.
- Remoção das fotos legadas de licença incerta e limpeza de vídeos salvos que saíram do catálogo.
- Diário de água por perfil e por data, meta editável e lembretes opcionais.
- Diário alimentar com busca online na TACO, acesso ao site da TBCA, cadastro manual e consulta de produtos por código de barras.
- Estimativas de calorias por objetivo e atividade. O diário sinaliza quando proteína e fibras ficam abaixo da referência nos alimentos registrados.
- Inclui os ajustes de interface, o histórico offline e o download de atualizações das compilações 0.3.1 e 0.3.2.

## 0.3.2

- Download de atualizações dentro do app, com confirmação de instalação pelo Android.
- Histórico de versões disponível offline em Perfil.

## 0.3.1

- A barra do app encosta na área de navegação do Android. Os cantos arredondados ajustam apenas o espaçamento lateral dos botões.
- As barras do sistema acompanham a paleta do app, com ícones claros ou escuros conforme o fundo.
- A rolagem usa menos efeitos de composição. No Android 15 ou superior, a interface solicita uma taxa de atualização alta ao sistema.
- Se o componente da interface parar de responder, o app tenta reabri-lo e retoma os dados que já foram salvos.

## 0.3.0

- Perfis de pesagem independentes para compartilhar a mesma balança. O histórico anterior fica em Meu perfil.
- Tela de busca e confirmação da balança integrada ao tema escolhido e com identificação de quem vai receber a pesagem.
- Cartão de composição por data com exportação em PNG e compartilhamento pelo Android.

## 0.2.2

- Aba Temas com sete paletas e preferência salva no aparelho.
- Cartões separados para peso, impedância e estimativas de composição no Perfil e no Calendário.
- Diagnóstico Bluetooth por endereço da balança e leitura de unidades adicionais nos pacotes OKOK C0.

## 0.2.1

- Fotos e mapas musculares voltam a carregar ao reabrir um treino salvo.

- Leitura de peso das balanças QN/Renpho com anúncios AABB e da FITINDEX FT-26R.
- Leitura de peso e impedância da PICOOC Mini Lite. O app confere a integridade do pacote e o estado final da pesagem.
- Tabela de compatibilidade por protocolo e tipo de medida.

## 0.2.0

Desde a 0.1.1

- O código próprio passa a ser distribuído sob a licença MIT.

- A aba **Perfil** guarda altura, idade, sexo e pesagens por data no aparelho. Mostra o IMC e uma faixa de peso de referência para adultos a partir de 20 anos.
- O **Calendário** marca os dias com pesagem e mostra o peso do dia, a variação desde a medida anterior e o histórico mensal.
- Em **Perfil → Procurar balança**, o app recebe peso e, quando disponível, impedância de balanças OKOK V20/C0. A leitura da Xiaomi Mi Body Composition Scale 2 é experimental. O usuário confirma antes de salvar.
- O perfil e o calendário mostram estimativas de água e gordura corporal calculadas com o peso e o perfil atual. A massa muscular esquelética também exige uma leitura de impedância válida.
- Os números do calendário e as setas de organização foram alinhados. O layout usa a área disponível ao redor da câmera, do teclado e das barras do Android.

## 0.1.1

- Consulta silenciosa por versões novas ao abrir o app. Se houver atualização, o app oferece abrir a página de download do GitHub.
- APK 0.1.1 pronto para instalação, com botão de download no README.
- Melhorias de animação, alinhamento dos ícones e ícone transparente do aplicativo.

A consulta de atualização requer internet. O restante do aplicativo continua disponível offline. Android 8.0 ou superior.
