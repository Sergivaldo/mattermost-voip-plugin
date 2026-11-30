# Mattermost Voice Messages

Plugin Mattermost para Web e Desktop. O Web App usa React/TypeScript; o componente Go cria posts com tipo customizado.

## Novidades da versão 0.3.7
- Container do player com cantos mais retos, alinhado ao padrão visual do Mattermost.

## Novidades da versão 0.3.6
- Erros de permissão e disponibilidade do microfone explicam como corrigir o problema.
- Falhas de gravação e envio orientam uma nova tentativa, preservando o áudio capturado.

## Novidades da versão 0.3.5
- Lógica de reprodução e gerenciamento da fonte de áudio encapsulados no controller do player.

## Novidades da versão 0.3.4
- Barra de progresso do player extraída para um componente reutilizável.

## Novidades da versão 0.3.3
- Player exibe carregamento e informa quando não consegue reproduzir o áudio.

## Novidades da versão 0.3.1
- Duração e forma de onda de 48 barras (intensidades de 0 a 255) são salvas nas propriedades do post.
- A forma de onda da prévia é calculada localmente e mostrada antes do envio ou da reprodução.
- Mensagens novas exibem duração e forma de onda sem baixar o áudio para gerar esses dados.

## Novidades da versão 0.3.0
- Download e geração da forma de onda adiados até o usuário reproduzir o áudio; os mesmos bytes são reutilizados para tocar e desenhar as barras.
- Replay reutiliza o objeto local enquanto o player permanece montado, sem nova requisição.
- Atualização do progresso do player sem re-renderizar todo o componente a cada evento de tempo.
- Timer do gravador atualizado uma vez por segundo; barras decorativas memorizadas para evitar recriação em cada atualização.
- Ao trocar a fonte, o player reinicia o progresso e libera a URL temporária anterior.

## Melhorias mantidas da versão 0.2.0
- Player próprio para mensagens e prévias, com velocidade de reprodução e download.
- Forma de onda calculada a partir do áudio, com progresso do trecho ouvido.
- Ícones de microfone, reprodução, pausa, envio, lixeira e download da biblioteca do Mattermost.
- Indicadores circulares nos estados de espera pelo microfone e envio.
- Gravação configurada para solicitar 24 kb/s; a taxa efetiva pode variar conforme o navegador.

## Premissas iniciais
- Mattermost Server mínimo: 11.7.0 (ajustar à versão real)
- Pacotes Mattermost: 11.9.0
- React: 18.2.0
- Node: 24.13.1 (`.nvmrc`)
- Go: 1.26.10
- Empacotamento inicial: Linux/amd64
- ID provisório: `com.example.mattermost-voice-messages`

## Entrada para gravar
A opção “Mensagem de voz”, com ícone de microfone, aparece no menu de anexos do composer. Ao selecionar, o gravador atual cobre o composer; prévia, descarte e envio mantêm o mesmo fluxo.

`registerPostTypeComponent` é usado para renderizar `custom_voice_message`.

## Fluxo
1. O browser grava com `getUserMedia` e `MediaRecorder`.
2. O usuário pode pré-visualizar, descartar ou enviar.
3. O browser faz upload em `POST /api/v4/files`.
4. O endpoint do plugin Go valida o arquivo e cria um post customizado usando `p.API.CreatePost`.
5. O Web App renderiza o player React.

O Go é necessário para o fluxo de post customizado deste scaffold porque o schema público de `POST /api/v4/posts` não documenta `type` como campo de entrada. Sem Go, adapte para post normal com anexo; o renderer customizado não será acionado.

## Desenvolvimento
1. Troque o ID provisório em `plugin.json` e `webapp/src/manifest.ts`.
2. Na pasta `webapp`: `npm install`, `npm run check-types`, `npm run build`.
3. Na raiz: `make build`.
4. Instale o `.tar.gz` de `dist/` em um servidor Mattermost de desenvolvimento.

O build/instalação real ainda precisa ser validado no ambiente e na versão-alvo. O navegador precisa de HTTPS ou localhost para `getUserMedia`.

### Mattermost local com Docker

O `compose.yaml` inicia Mattermost Team Edition 11.9.2 e PostgreSQL 16 para testes locais. O serviço Mattermost usa `linux/amd64` para funcionar em Macs Apple Silicon via emulação do Docker Desktop. O plugin system e o upload de plugins ficam habilitados para facilitar a instalação do bundle.

```sh
docker compose up -d
```

Abra `http://localhost:8065` e crie a conta administradora inicial. Depois de gerar o pacote com `make build`, instale-o pela área de gerenciamento de plugins do Mattermost. Para encerrar o ambiente, use `docker compose down`; os dados ficam em volumes nomeados e continuam disponíveis na próxima inicialização.

Este ambiente é para desenvolvimento e avaliação local.

## Referências oficiais
- https://docs.mattermost.com/developers/integrate/reference/webapp
- https://docs.mattermost.com/developers/integrate/plugins/components/webapp
- https://docs.mattermost.com/developers/integrate/reference/server
- https://docs.mattermost.com/api/reference/upload-file
- https://docs.mattermost.com/api/reference/create-post
- https://github.com/mattermost/mattermost-plugin-starter-template
