# Histórico de versões

## 1.5.0
- Permite marcar trechos do áudio com um nome de até 50 caracteres, até 5 por áudio. “Marcações”, no menu do player, lista, renomeia, apaga e toca cada trecho, e as marcas aparecem em amarelo na onda. Só quem marcou vê as suas, no Web e no Desktop.
- A limpeza feita ao ativar o plugin remove só as travas antigas de envio, e não mais todos os dados guardados.

## 1.4.0
- Permite responder a um trecho do áudio. Com o áudio parado no ponto desejado, a opção “Responder trecho do áudio”, no menu do player, abre a thread com o tempo citado; na resposta, em texto ou em áudio, clicar no tempo toca o áudio original a partir dali.
- O player ganha um menu próprio, com responder trecho e baixar áudio. Volume e velocidade continuam à vista.
- Corrige a onda do player, que quase desaparecia em espaços estreitos, como a thread.

## 1.3.0
- Permite pausar e retomar a gravação. O tempo pausado não conta para o limite de 5 minutos, e o microfone fica desligado durante a pausa.
- Lembra a velocidade e o volume escolhidos em cada aparelho, em todos os players. Silenciar um áudio vale só para ele e não é lembrado.
- Áudio não ouvido ganha também um fundo azul-claro no player, e a onda da prévia preenche a largura com barras finas, como durante a gravação.

## 1.2.0
- O botão de play fica azul nos áudios ainda não ouvidos e cinza nos já ouvidos. A marcação acontece quando a reprodução começa e vale para o aparelho em uso, com os últimos 500 áudios ouvidos; as próprias mensagens aparecem sempre como ouvidas.
- O gravador agora ocupa o lugar do campo de mensagem, sem perder o texto já digitado, e a onda usa a largura toda. A lixeira e o botão principal ficam sempre na mesma posição, e o limite de tempo aparece só nos últimos 30 segundos.
- O erro de envio aparece embaixo do áudio, com os botões de tentar novamente e cancelar, sem ficar cortado.
- O botão de play passa a ser quadrado, como os demais botões do Mattermost, e a velocidade ganha um fundo de destaque.
- Áudio não é mais publicado em canal arquivado nem em mensagem direta restrita por equipe, como já acontecia com texto.
- Posts de voz criados ou editados direto pela API do Mattermost seguem as mesmas regras do plugin: um único arquivo de áudio de até 10 MB, duração compatível com o limite de gravação e áudio que não pode ser trocado por edição.
- Reenviar um áudio que já tinha sido publicado não mostra mais erro, e enviar um áudio não deixa mais o canal como não lido para quem enviou.
- Cada pessoa pode enviar até 20 áudios por minuto. As chaves de controle de envio agora expiram, e as antigas são removidas ao ativar o plugin.
- Atualiza o Go para 1.26.12 e inclui verificação de vulnerabilidades no CI.

## 1.1.0
- Áudio gravado em uma thread agora é publicado como resposta nela. O gravador abre somente no campo em que “Mensagem de voz” foi escolhida, e iniciar outra gravação leva a anterior para a prévia.
- Trocar de canal ou de thread durante a gravação descarta o áudio e libera o microfone.
- Corrige a versão mínima do Mattermost para 11.9.0, a primeira com o ponto de extensão usado pelo gravador.

## 1.0.0
- Oficializa a primeira versão estável para Mattermost Web e Desktop (`junior.sergivaldo.mattermost-voice-messages`), consolidando player com streaming direto e controle de volume até `200%`, gravação otimizada para Safari/Chrome/Desktop, endurecimento de segurança no endpoint Go, suítes de testes em Go/Vitest e fallback para download quando o plugin está desativado.

## 0.3.34
- Adiciona controle de volume no player de áudio de `0%` a `200%` (padrão `100%`), com slider no popover, silenciamento rápido e amplificação via Web Audio `GainNode`.

## 0.3.33
- Gravação passa a explicitar `autoGainControl`, `echoCancellation` e `noiseSuppression` no microfone, eleva o bitrate de `audio/mp4` no Safari para `64 kbps` e aplica ganho com limitador suave via Web Audio quando o contexto está ativo.

## 0.3.32
- Define o ID oficial do plugin para `junior.sergivaldo.mattermost-voice-messages` no manifesto, `Makefile`, Web App e testes da API.

## 0.3.31
- Posts de voz agora mantêm `file_ids` vinculados no Mattermost para exibir o arquivo de áudio para download caso o plugin esteja desativado, ocultando a duplicação visual enquanto o plugin estiver ativo.

## 0.3.30
- Adiciona suíte completa de testes unitários em Go cobrindo roteamento, autenticação, anti-CSRF, validação de payload, permissões, bloqueio de arquivo e respostas do endpoint `/voice-posts`.

## 0.3.29
- Endpoint Go valida permissão no canal, cabeçalho anti-CSRF, corpo JSON único e bloqueio atômico contra reuso de arquivos de áudio.

## 0.3.28
- Interagir com a barra de progresso ou com o player não propaga cliques para o post, evitando abrir a aba de thread ao mover o áudio.

## 0.3.27
- Barras da forma de onda ficaram mais finas (`max-width: 2px`) e com cantos quadrados (`border-radius: 0`).

## 0.3.26
- Barra de progresso do player suporta arrasto com ponteiro, evita rolagem acidental pelas setas e aplica seeks feitos antes do carregamento dos metadados.

## 0.3.25
- Gravador exibe o retorno visual real do microfone nas barras de áudio e mostra o limite de 5 minutos com destaque nos segundos finais.

## 0.3.24
- Player mantém o estado e o progresso da reprodução ativa quando as propriedades do post são atualizadas pelo servidor.

## 0.3.23
- Reenvio após falha parcial reutiliza o arquivo já enviado para evitar arquivos órfãos duplicados no servidor.

## 0.3.22
- Cancelar o envio aborta imediatamente as requisições de upload e criação do post em andamento.

## 0.3.21
- Consolida regras duplicadas, remove seletores sem uso e elimina overrides `!important` na folha de estilos do plugin.

## 0.3.20
- Simplifica componentes do gravador e do player removendo wrappers intermediários redundantes e código legado.

## 0.3.19
- Gravações coletam os picos da forma de onda em tempo real para evitar decodificar o áudio completo na prévia e no envio.

## 0.3.18
- Player atualiza o progresso da forma de onda diretamente via CSS sem re-renderizar todo o componente a cada evento de tempo.

## 0.3.17
- Player preserva a forma de onda e a duração salva quando o áudio em streaming falha ou informa duração indefinida, além de ignorar interrupções de reprodução e cliques duplicados durante o carregamento.

## 0.3.16
- Player inicia a reprodução de mensagens recebidas pela URL original, sem aguardar o download completo do arquivo.

## 0.3.15
- O MediaRecorder entrega blocos de áudio a cada segundo, reduzindo os dados acumulados internamente antes do encerramento.

## 0.3.14
- A análise dos áudios reutiliza um contexto de baixa taxa e o suspende quando fica ocioso.

## 0.3.13
- A geração da forma de onda decodifica o áudio em baixa taxa de amostragem para reduzir memória.

## 0.3.12
- Downloads de áudio em andamento são cancelados quando o player é desmontado.

## 0.3.11
- O cronômetro atualiza apenas seu próprio componente durante a gravação.

## 0.3.10
- Gravações são encerradas automaticamente após cinco minutos para limitar o uso de memória.

## 0.3.9
- Metadados de cada áudio são decodificados uma única vez e reutilizados na prévia, no envio e na reprodução.

## 0.3.8
- Player usa o indicador circular durante o carregamento do áudio.
- Falhas na gravação e no envio mantêm as ações de recuperação disponíveis.

## 0.3.7
- Container do player com cantos mais retos, alinhado ao padrão visual do Mattermost.

## 0.3.6
- Erros de permissão e disponibilidade do microfone explicam como corrigir o problema.
- Falhas de gravação e envio orientam uma nova tentativa, preservando o áudio capturado.

## 0.3.5
- Lógica de reprodução e gerenciamento da fonte de áudio encapsulados no controller do player.

## 0.3.4
- Barra de progresso do player extraída para um componente reutilizável.

## 0.3.3
- Player exibe carregamento e informa quando não consegue reproduzir o áudio.

## 0.3.1
- Duração e forma de onda de 48 barras (intensidades de 0 a 255) são salvas nas propriedades do post.
- A forma de onda da prévia é calculada localmente e mostrada antes do envio ou da reprodução.
- Mensagens novas exibem duração e forma de onda sem baixar o áudio para gerar esses dados.

## 0.3.0
- Download e geração da forma de onda adiados até o usuário reproduzir o áudio; os mesmos bytes são reutilizados para tocar e desenhar as barras.
- Replay reutiliza o objeto local enquanto o player permanece montado, sem nova requisição.
- Atualização do progresso do player sem re-renderizar todo o componente a cada evento de tempo.
- Timer do gravador atualizado uma vez por segundo; barras decorativas memorizadas para evitar recriação em cada atualização.
- Ao trocar a fonte, o player reinicia o progresso e libera a URL temporária anterior.

## 0.2.0
- Player próprio para mensagens e prévias, com velocidade de reprodução e download.
- Forma de onda calculada a partir do áudio, com progresso do trecho ouvido.
- Ícones de microfone, reprodução, pausa, envio, lixeira e download da biblioteca do Mattermost.
- Indicadores circulares nos estados de espera pelo microfone e envio.
- Gravação configurada para solicitar 24 kb/s; a taxa efetiva pode variar conforme o navegador.
