# Plano de Mixagem de Audio para Soundpad

## Objetivo

Permitir que efeitos sonoros sejam reproduzidos junto da musica atual no canal de voz do Discord, sem interromper a fila, trocar a faixa atual ou alterar suas configuracoes de loop.

## Experiencia na interface web

O Soundpad sera acessado por um botao na interface do mixer. Ao clicar, o botao abre um dialogo com os pontos do Soundpad da guild, incluindo sons padrao e sons personalizados.

O dialogo deve permitir buscar e organizar sons por categoria, disparar um efeito, acompanhar visualmente sua reproducao e ajustar o volume geral do Soundpad sem alterar o volume das tracks musicais. O conteudo do catalogo e o estado dos efeitos ativos devem ser atualizados sem fechar o dialogo.

Usuarios autorizados poderao adicionar sons personalizados pelo proprio dialogo. O fluxo de upload inclui nome, categoria e arquivo, seguido de validacao e feedback de sucesso ou erro. Acoes de editar ou remover sons personalizados tambem ficam nesse dialogo e exigem permissao de gerenciamento da guild. Usuarios sem essa permissao podem visualizar e disparar sons conforme a autorizacao de playback vigente.

O dialogo deve apresentar limites aceitos de formato, duracao e tamanho antes do envio, mostrar o progresso do upload e impedir envios repetidos enquanto uma solicitacao estiver em andamento. Fechar o dialogo nao deve parar um efeito que ja foi disparado.

## Situacao atual

Cada `GuildQueue` possui um unico `AudioPlayer`, inscrito na `VoiceConnection` em `apps/bot/src/music/queue-manager.ts`. A musica atual e transformada diretamente em `AudioResource` e enviada a esse player.

Esse modelo suporta uma faixa por guild. Um segundo `AudioPlayer` inscrito na mesma conexao nao faz mixagem: ele conflita com a saida existente. Por isso, um efeito enviado pelo player atual substituiria ou interromperia a musica.

## Arquitetura proposta

Manter um unico `AudioPlayer` por guild e fornecer a ele um unico stream PCM ja mixado.

```text
YouTube stream -> FFmpeg decoder -> PCM frames --+
                                                  +-> Mixer -> AudioResource Raw -> AudioPlayer -> Discord
Soundpad PCM cache ------------------------------+
```

Todas as fontes devem ser convertidas para PCM `s16le`, 48 kHz, estereo, em frames de 20 ms. Cada frame possui 3.840 bytes:

```text
48.000 amostras/segundo * 0,02 segundo * 2 canais * 2 bytes por amostra
```

O mixer soma as amostras da musica e dos efeitos ativos, aplica ganho e limita cada resultado entre `-32768` e `32767` para evitar overflow.

Enquanto houver efeito ativo, aplicar ducking na musica, por exemplo reduzindo seu ganho para 65-75%, reduz clipping e melhora a inteligibilidade do efeito.

## Componentes previstos

### MixedAudioSession

Criar `apps/bot/src/music/audio-mixer.ts` com uma sessao por guild.

- Recebe a fonte PCM da musica atual.
- Mantem uma quantidade limitada de efeitos PCM ativos.
- Produz um `Readable` PCM continuo para o Discord.
- Expoe `playEffect(effect)` e `destroy()`.
- Remove um efeito apenas quando ele termina; isso nao altera a fila musical.

### Decodificacao da musica

Manter `createDiscordYouTubeStream()` em `apps/bot/src/music/youtube-stream.ts`, preservando os fallbacks atuais de YouTube. Em vez de criar o recurso Discord diretamente a partir do stream retornado, encaminhar essa fonte para FFmpeg e decodificar para PCM normalizado.

`ffmpeg-static` ja e dependencia do bot, mas ainda nao e usado pelos fontes atuais.

O recurso que o player recebe passa a ser criado como:

```ts
createAudioResource(mixedPcmStream, { inputType: StreamType.Raw })
```

O `@discordjs/voice` sera responsavel pela codificacao Opus e pelo envio ao Discord.

### Catalogo de efeitos

Criar uma pasta controlada, por exemplo `apps/bot/assets/soundpad/`, e um catalogo tipado que associe um ID publico a:

- arquivo local permitido;
- duracao maxima;
- ganho;
- nome de exibicao.

Nao aceitar caminhos de arquivo ou URLs arbitrarias fornecidas por usuarios. Efeitos curtos devem ser pre-decodificados e mantidos em cache PCM no primeiro uso ou na inicializacao, evitando um processo FFmpeg por acionamento.

### Servico e comando

Criar `apps/bot/src/music/soundpad-service.ts` e um adaptador Discord em `apps/bot/src/discord/commands/sound.ts`.

O comando `/sound` deve ser registrado em `apps/bot/src/discord/deploy-commands.ts` e encaminhado por `apps/bot/src/discord/events.ts`.

Politica recomendada: permitir o efeito apenas se o usuario estiver no mesmo canal de voz do bot. A decisao de permitir uso sem musica deve ser explicita; a opcao recomendada e conectar usando o fluxo existente e manter a sessao viva durante o efeito.

## Mudancas em GuildQueue

Em `apps/bot/src/music/queue-manager.ts`:

- Manter o unico `this.player` e a inscricao atual da conexao.
- Substituir a criacao direta de `AudioResource` pela `MixedAudioSession`.
- Adicionar um metodo para disparar efeito na sessao ativa.
- Preservar `currentSong`, fila e loop para efeitos.
- Separar erros de efeito de erros de musica: um efeito que falha nao pode acionar a progressao de fila existente em `onPlayerIdle()`.
- Encerrar processos FFmpeg, streams, buffers e timers em `skip`, `stop`, `destroy`, troca de conexao e erros de reproducao.
- Reutilizar o token `generation` para ignorar finalizacoes de sessoes ou decodificadores antigos.

O estado exposto por `apps/bot/src/music/playback-sync.ts` deve continuar descrevendo somente a musica atual. Efeitos nao devem disparar eventos de "agora tocando", nem mudar `currentSong`, a ordem da fila ou o loop.

## Limites operacionais

- Limitar a tres efeitos simultaneos por guild.
- Aplicar cooldown por usuario, inicialmente entre 500 ms e 1 s.
- Limitar a duracao maxima dos efeitos.
- Limitar ganho e aplicar ducking para evitar clipping.
- Rejeitar ou ignorar novos efeitos quando o limite de fontes ativas for atingido.

## Alternativas descartadas

### Segundo AudioPlayer

Nao atende ao requisito. A conexao de voz nao funciona como um mixer de players inscritos simultaneamente.

### Interromper a musica para tocar o efeito

E simples, mas nao permite reproducao concorrente e nao atende ao objetivo do soundpad.

### Filtro amix do FFmpeg

E viavel em teoria, mas efeitos dinamicos exigem reconstruir o grafo de filtros ou administrar pipes e comandos complexos. Isso aumenta o risco de cortes na musica. A mixagem PCM controlada pela aplicacao permite inserir e remover efeitos sem reiniciar a fonte musical.

## Validacao futura

- Musica e um efeito reproduzem simultaneamente.
- Efeitos repetidos respeitam cooldown e limite de concorrencia.
- Um efeito terminando nao pula nem finaliza a musica.
- Um efeito que falha nao altera a fila.
- `skip` e `stop` durante decodificacao limpam recursos corretamente.
- Desconexao e reconexao nao deixam processos FFmpeg ou streams ativos.
- Efeito sem musica segue a politica definida e a desconexao por inatividade ocorre apos o termino.
- Executar `pnpm check` e validar manualmente em um canal Discord.
