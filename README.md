# Mattermost Voice Messages

Plugin Mattermost para Web e Desktop. O Web App usa React/TypeScript; o componente Go cria posts com tipo customizado.

## Novidades da versão 1.5.0
- Permite marcar trechos do áudio com um nome de até 50 caracteres, até 5 por áudio. “Marcações”, no menu do player, lista, renomeia, apaga e toca cada trecho, e as marcas aparecem em amarelo na onda. Só quem marcou vê as suas, no Web e no Desktop.
- A limpeza feita ao ativar o plugin remove só as travas antigas de envio, e não mais todos os dados guardados.

## Novidades da versão 1.4.0
- Permite responder a um trecho do áudio. Com o áudio parado no ponto desejado, a opção “Responder trecho do áudio”, no menu do player, abre a thread com o tempo citado; na resposta, em texto ou em áudio, clicar no tempo toca o áudio original a partir dali.
- O player ganha um menu próprio, com responder trecho e baixar áudio. Volume e velocidade continuam à vista.
- Corrige a onda do player, que quase desaparecia em espaços estreitos, como a thread.

## Novidades da versão 1.3.0
- Permite pausar e retomar a gravação. O tempo pausado não conta para o limite de 5 minutos, e o microfone fica desligado durante a pausa.
- Lembra a velocidade e o volume escolhidos em cada aparelho, em todos os players. Silenciar um áudio vale só para ele e não é lembrado.
- Áudio não ouvido ganha também um fundo azul-claro no player, e a onda da prévia preenche a largura com barras finas, como durante a gravação.

## Novidades da versão 1.2.0
- O botão de play fica azul nos áudios ainda não ouvidos e cinza nos já ouvidos. A marcação acontece quando a reprodução começa e vale para o aparelho em uso, com os últimos 500 áudios ouvidos; as próprias mensagens aparecem sempre como ouvidas.
- O gravador agora ocupa o lugar do campo de mensagem, sem perder o texto já digitado, e a onda usa a largura toda. A lixeira e o botão principal ficam sempre na mesma posição, e o limite de tempo aparece só nos últimos 30 segundos.
- O erro de envio aparece embaixo do áudio, com os botões de tentar novamente e cancelar, sem ficar cortado.
- O botão de play passa a ser quadrado, como os demais botões do Mattermost, e a velocidade ganha um fundo de destaque.
- Áudio não é mais publicado em canal arquivado nem em mensagem direta restrita por equipe, como já acontecia com texto.
- Posts de voz criados ou editados direto pela API do Mattermost seguem as mesmas regras do plugin: um único arquivo de áudio de até 10 MB, duração compatível com o limite de gravação e áudio que não pode ser trocado por edição.
- Reenviar um áudio que já tinha sido publicado não mostra mais erro, e enviar um áudio não deixa mais o canal como não lido para quem enviou.
- Cada pessoa pode enviar até 20 áudios por minuto. As chaves de controle de envio agora expiram, e as antigas são removidas ao ativar o plugin.
- Atualiza o Go para 1.26.12 e inclui verificação de vulnerabilidades no CI.

## Novidades da versão 1.1.0
- Áudio gravado em uma thread agora é publicado como resposta nela. O gravador abre somente no campo em que “Mensagem de voz” foi escolhida, e iniciar outra gravação leva a anterior para a prévia.
- Trocar de canal ou de thread durante a gravação descarta o áudio e libera o microfone.
- Corrige a versão mínima do Mattermost para 11.9.0, a primeira com o ponto de extensão usado pelo gravador.

## Novidades da versão 1.0.0
- Oficializa a primeira versão estável para Mattermost Web e Desktop (`junior.sergivaldo.mattermost-voice-messages`), consolidando player com streaming direto e controle de volume até `200%`, gravação otimizada para Safari/Chrome/Desktop, endurecimento de segurança no endpoint Go, suítes de testes em Go/Vitest e fallback para download quando o plugin está desativado.

## Novidades da versão 0.3.34
- Adiciona controle de volume no player de áudio de `0%` a `200%` (padrão `100%`), com slider no popover, silenciamento rápido e amplificação via Web Audio `GainNode`.

## Novidades da versão 0.3.33
- Gravação passa a explicitar `autoGainControl`, `echoCancellation` e `noiseSuppression` no microfone, eleva o bitrate de `audio/mp4` no Safari para `64 kbps` e aplica ganho com limitador suave via Web Audio quando o contexto está ativo.

## Novidades da versão 0.3.32
- Define o ID oficial do plugin para `junior.sergivaldo.mattermost-voice-messages` no manifesto, `Makefile`, Web App e testes da API.

## Novidades da versão 0.3.31
- Posts de voz agora mantêm `file_ids` vinculados no Mattermost para exibir o arquivo de áudio para download caso o plugin esteja desativado, ocultando a duplicação visual enquanto o plugin estiver ativo.

## Premissas iniciais
- Mattermost Server mínimo: 11.9.0
- Pacotes Mattermost: 11.9.0
- React: 18.2.0
- Node: 24.13.1 (`.nvmrc`)
- Go: 1.26.12
- Empacotamento inicial: Linux/amd64
- ID do plugin: `junior.sergivaldo.mattermost-voice-messages`

## Entrada para gravar
A opção “Mensagem de voz”, com ícone de microfone, aparece no menu de anexos do composer. Ao selecionar, o gravador cobre o composer em que a opção foi escolhida, no canal ou na thread; prévia, descarte e envio mantêm o mesmo fluxo.

O Mattermost não informa ao plugin em qual composer houve o clique. Essa identificação lê a página e fica isolada em `webapp/src/utils/ComposerContext.ts`; se o composer não for reconhecido, o gravador não abre.

`registerPostTypeComponent` é usado para renderizar `custom_voice_message`.

## Fluxo
1. O browser grava com `getUserMedia` e `MediaRecorder`.
2. O usuário pode pausar, retomar, pré-visualizar, descartar ou enviar.
3. O browser faz upload em `POST /api/v4/files`.
4. O endpoint do plugin Go valida a permissão no canal, a thread (`root_id`, quando houver) e o arquivo, e cria um post customizado usando `p.API.CreatePost`.
5. O Web App renderiza o player React.

O Go é necessário para o fluxo de post customizado deste scaffold porque o schema público de `POST /api/v4/posts` não documenta `type` como campo de entrada. Sem Go, adapte para post normal com anexo; o renderer customizado não será acionado.

## Desenvolvimento
1. Na pasta `webapp`: `npm install`, `npm run check-types`, `npm test`.
2. Na pasta `server`: `go test ./...`.
3. Na raiz: `make build`.
4. Instale o `.tar.gz` de `dist/` em um servidor Mattermost de desenvolvimento.

A versão 1.5.0 foi instalada e testada no Mattermost 11.9.2 local com Chrome; valide também no ambiente e na versão-alvo. O navegador precisa de HTTPS ou localhost para `getUserMedia`.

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
