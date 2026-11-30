# Mattermost Voice Messages

Plugin Mattermost para Web e Desktop. O Web App usa React/TypeScript; o componente Go cria posts com tipo customizado.

## Novidades da versão 0.3.15
- O MediaRecorder entrega blocos de áudio a cada segundo, reduzindo os dados acumulados internamente antes do encerramento.

## Novidades da versão 0.3.14
- A análise dos áudios reutiliza um contexto de baixa taxa e o suspende quando fica ocioso.

## Novidades da versão 0.3.13
- A geração da forma de onda decodifica o áudio em baixa taxa de amostragem para reduzir memória.

## Novidades da versão 0.3.12
- Downloads de áudio em andamento são cancelados quando o player é desmontado.

## Novidades da versão 0.3.11
- O cronômetro atualiza apenas seu próprio componente durante a gravação.

## Novidades da versão 0.3.10
- Gravações são encerradas automaticamente após cinco minutos para limitar o uso de memória.

## Novidades da versão 0.3.9
- Metadados de cada áudio são decodificados uma única vez e reutilizados na prévia, no envio e na reprodução.

## Novidades da versão 0.3.8
- Player usa o indicador circular durante o carregamento do áudio.

## Novidades da versão 0.3.7
- Container do player com cantos mais retos, alinhado ao padrão visual do Mattermost.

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
