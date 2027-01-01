# Segurança

O app não tem conta, senha, servidor próprio nem chave de serviço. O que existe para proteger são os registros guardados no aparelho.

## Página e internet

- A WebView só abre páginas do próprio APK e não acessa a rede: `setBlockNetworkLoads(true)` e política de conteúdo com `connect-src 'none'`.
- A consulta de alimentos é feita pelo código Android, por HTTPS e só nos endereços previstos. Tráfego sem criptografia é recusado.
- Links externos abrem no navegador e passam por uma lista fechada de endereços na `MainActivity`.
- As pontes entre a interface e o Android só respondem enquanto a página aberta é a do app.
- A depuração da WebView fica ligada só em versões de desenvolvimento.

## Dados no aparelho

- Os registros e as fotos ficam na área privada do app.
- O backup exportado é um arquivo sem criptografia. Guarde-o num lugar seguro.
- O backup automático do Android só vai para a nuvem com criptografia do aparelho e não inclui as fotos.

## Permissões

| Permissão | Uso |
|---|---|
| Internet | Busca de alimentos e código de barras |
| Notificações, alarme exato, início do aparelho | Lembretes |
| Vibrar | Resposta ao concluir uma série e no fim do descanso |
| Bluetooth (e localização até o Android 11) | Balança |
| Health Connect | Leitura de passos, sono, peso e frequência cardíaca, se você ligar |

## Assinatura

O APK do GitHub é assinado sempre com a mesma chave, e o Android recusa uma atualização assinada com outra. Chaves e senhas nunca entram no repositório.

## Achou uma falha?

Abra uma issue sem dados pessoais e sem arquivos de backup.
