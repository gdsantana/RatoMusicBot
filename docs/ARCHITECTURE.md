# Arquitetura do Bot

Este documento descreve a arquitetura implementada no pacote `apps/bot` após a refatoração que separou a inicialização, a camada Discord e a lógica compartilhável de música.

## Visão geral

O bot é uma aplicação Node.js/TypeScript com duas entradas de interação principais:

- **Discord**: comandos slash e eventos do cliente Discord.
- **HTTP API**: servidor HTTP local, atualmente limitado ao endpoint `GET /health`.

A lógica de música foi movida para uma camada reutilizável em `apps/bot/src/music`. Essa camada contém o serviço de aplicação `executePlay`, resolução de músicas do YouTube e gerenciamento de filas por servidor Discord. A camada Discord ficou responsável por adaptar interações do Discord para chamadas do serviço de música e por enviar mensagens no chat.

```text
index.ts
  ├─ config/load-env.ts
  ├─ discord/client.ts
  ├─ discord/events.ts
  │   └─ discord/commands/*
  │       └─ music/play-service.ts
  │           ├─ music/youtube-resolver.ts
  │           └─ music/queue-manager.ts
  └─ api/server.ts
      └─ api/routes/health.ts
```

## Fluxo de inicialização

O arquivo `apps/bot/src/index.ts` atua como bootstrap da aplicação:

1. Carrega variáveis de ambiente com `./config/load-env`.
2. Cria o cliente Discord via `createDiscordClient()`.
3. Registra eventos Discord com `registerDiscordEvents(client)`.
4. Inicia o servidor HTTP com `startApiServer(client)`.
5. Registra handlers globais para `unhandledRejection` e `uncaughtException`.
6. Autentica o bot no Discord com `client.login(process.env.DISCORD_TOKEN)`.

O bootstrap deve continuar pequeno: ele compõe módulos, mas não deve concentrar regras de negócio, handlers de comando ou detalhes de playback.

## Responsabilidades por camada

### Bootstrap (`apps/bot/src/index.ts`)

Responsável por compor a aplicação em tempo de execução:

- carregar configuração;
- criar o cliente Discord;
- conectar eventos;
- iniciar a API HTTP;
- iniciar login no Discord;
- configurar tratamento global de erros do processo.

### Discord adapter

Arquivos principais:

- `apps/bot/src/discord/client.ts`
- `apps/bot/src/discord/events.ts`
- `apps/bot/src/discord/commands/play.ts`
- `apps/bot/src/discord/commands/playback.ts`
- `apps/bot/src/discord/commands/queue.ts`

Responsabilidades:

- criar o `Client` com os intents necessários (`Guilds`, `GuildVoiceStates`, `GuildMessages`);
- registrar handlers para `clientReady` e `interactionCreate`;
- rotear comandos slash para handlers específicos;
- validar contexto Discord, como servidor, canal de texto e canal de voz do usuário;
- traduzir dados do Discord para entradas da camada de música;
- formatar respostas e mensagens para usuários no Discord.

Essa camada pode depender de `discord.js` e de detalhes de interação, mas deve evitar implementar regras reutilizáveis de música.

### Music application service (`apps/bot/src/music/play-service.ts`)

O serviço principal é `executePlay(input)`. Ele concentra o caso de uso de tocar/adicionar música:

- valida query vazia;
- verifica se o bot está pronto;
- localiza e valida o canal de voz por `guildId` e `voiceChannelId`;
- verifica permissões de `Connect` e `Speak`;
- cria uma conexão de voz e uma fila quando necessário;
- chama `resolveSong` para transformar link/termo de busca em `Song`;
- adiciona a música à fila;
- retorna um resultado estruturado (`ok`, `song`, `status`, `warnings` ou `error`).

Essa camada ainda recebe um `Client` Discord porque precisa buscar guild/canal e entrar no canal de voz. Porém, ela não deve enviar mensagens em canais de texto nem conhecer `ChatInputCommandInteraction`.

### YouTube resolver (`apps/bot/src/music/youtube-resolver.ts`)

Responsável por resolver a entrada do usuário em metadados de música:

- aceita link de vídeo, link de playlist ou termo de busca;
- usa `play-dl` para validação, busca e metadados;
- para playlists, adiciona atualmente apenas o primeiro vídeo e retorna um aviso;
- retorna `Song` com `title`, `url`, `duration` e `requester`.

Essa camada não toca áudio e não conhece Discord. Ela apenas transforma uma query em uma música pronta para a fila.

### Queue manager (`apps/bot/src/music/queue-manager.ts`)

Responsável por estado e playback por servidor:

- mantém `queues`, um `Map<string, GuildQueue>` indexado por `guildId`;
- representa músicas com o tipo `Song`;
- gerencia `GuildQueue`, incluindo conexão de voz, player, música atual, fila e modo de repetição;
- expõe operações como `addSong`, `pause`, `resume`, `skip`, `stop`, `destroy`, `getQueue`, `createQueue` e `deleteQueue`;
- cria streams de áudio do YouTube usando `youtubei.js`, `fetch` e `demuxProbe`;
- mantém callbacks opcionais `QueueEvents` associados às músicas.

A refatoração removeu a dependência direta de mensagens em `GuildTextBasedChannel`. O `queue-manager` não envia mensagens por conta própria; quando necessário, ele invoca callbacks opcionais.

### API atual (`apps/bot/src/api/server.ts`)

A API HTTP atual é propositalmente mínima:

- `GET /health` retorna se o cliente Discord está pronto e qual usuário do bot está autenticado;
- rotas desconhecidas retornam `404` com JSON `{ ok: false, error: 'Not found' }`.

Nenhuma rota de música foi implementada neste momento. O documento `docs/API_COMMUNICATION.md` descreve ideias futuras, não o comportamento atual da API.

## Fluxo do comando `/play`

1. O Discord dispara `interactionCreate`.
2. `registerDiscordEvents` encaminha comandos de chat para `handleChatInputCommand`.
3. Para `/play`, `handlePlayCommand(client, interaction)` é chamado.
4. O handler:
   - faz `deferReply()`;
   - lê a opção `link`;
   - valida se há canal de texto para responder;
   - busca o membro no servidor;
   - valida se o usuário está em canal de voz;
   - cria `QueueEvents` que sabem enviar mensagens no canal de texto do Discord;
   - chama `executePlay` com `client`, `guildId`, `voiceChannelId`, `query`, `requester` e `events`.
5. `executePlay` valida permissões, cria/usa a fila, resolve a música e chama `queue.addSong(song, events)`.
6. O `GuildQueue` inicia a reprodução imediatamente se não houver música atual ou enfileira a música caso já exista playback.
7. O handler do Discord responde ao usuário com sucesso ou erro e envia avisos retornados pelo resolver, quando existirem.

## `QueueEvents` e isolamento das mensagens Discord

`QueueEvents` é o contrato que mantém mensagens de chat fora da camada de fila:

```ts
export type QueueEvents = {
  onNowPlaying?: (song: Song) => void | Promise<void>;
  onQueued?: (song: Song) => void | Promise<void>;
  onFinished?: () => void | Promise<void>;
  onPlaybackError?: (song: Song, error: Error) => void | Promise<void>;
};
```

No comando `/play`, `createDiscordQueueEvents(textChannel)` adapta esses eventos para mensagens Discord, por exemplo “Tocando agora”, “Adicionada à fila” ou “A fila acabou”. Já o `queue-manager` apenas executa os callbacks se eles existirem:

- `onNowPlaying` quando uma música começa;
- `onQueued` quando uma música é adicionada enquanto outra já toca;
- `onFinished` quando a fila termina;
- `onPlaybackError` quando há erro ao abrir ou reproduzir o stream.

Como os callbacks são opcionais, a fila pode ser usada por outras entradas, como uma API HTTP, sem precisar enviar mensagens no Discord.

## Reuso futuro para `POST /play`

Uma futura rota `POST /play` deve reutilizar `executePlay` em vez de duplicar a lógica do comando Discord.

Fluxo recomendado para a rota futura:

1. Validar o corpo da requisição HTTP com os campos necessários, por exemplo:
   - `guildId`
   - `voiceChannelId`
   - `query`
   - `requester`
2. Chamar `executePlay({ client, guildId, voiceChannelId, query, requester })`.
3. Não passar `events` quando a chamada vier da API, para evitar mensagens automáticas em canais de texto.
4. Traduzir `ExecutePlayResult` para resposta JSON e status HTTP apropriado.

Essa rota não deve recriar validações de permissão, resolução de YouTube ou manipulação de fila que já existem no serviço de música. A diferença entre Discord e API deve ficar apenas na adaptação de entrada/saída.

## Regras e convenções

- Mantenha `index.ts` como bootstrap: apenas composição e inicialização.
- Handlers Discord devem adaptar interações para serviços; não devem conter lógica profunda de música.
- Serviços de música não devem depender de `ChatInputCommandInteraction` nem enviar mensagens em canais de texto.
- Use `QueueEvents` para qualquer efeito colateral opcional ligado a notificações de playback.
- Reutilize `executePlay` para novas entradas que iniciem playback, incluindo futuras rotas HTTP.
- Não implemente novas rotas no `queue-manager`; rotas pertencem à camada `api`.
- Não duplique a resolução de YouTube fora de `youtube-resolver.ts`.
- Considere que filas são em memória por guild e serão perdidas ao reiniciar o processo.

## Referências de arquivos

| Arquivo | Papel |
| --- | --- |
| `apps/bot/src/index.ts` | Bootstrap da aplicação. |
| `apps/bot/src/config/load-env.ts` | Carregamento de variáveis de ambiente. |
| `apps/bot/src/discord/client.ts` | Criação do cliente Discord e intents. |
| `apps/bot/src/discord/events.ts` | Registro e roteamento de eventos/comandos Discord. |
| `apps/bot/src/discord/commands/play.ts` | Adapter do comando `/play` e criação de `QueueEvents` Discord. |
| `apps/bot/src/discord/commands/playback.ts` | Comandos de controle: pause, resume, skip, stop e loop. |
| `apps/bot/src/discord/commands/queue.ts` | Exibição da fila atual no Discord. |
| `apps/bot/src/music/play-service.ts` | Caso de uso compartilhável para tocar/adicionar música. |
| `apps/bot/src/music/youtube-resolver.ts` | Resolução de link/playlist/busca para `Song`. |
| `apps/bot/src/music/queue-manager.ts` | Estado da fila, conexão de voz e playback. |
| `apps/bot/src/api/server.ts` | Servidor HTTP e roteamento básico. |
| `apps/bot/src/api/routes/health.ts` | Endpoint atual `GET /health`. |
