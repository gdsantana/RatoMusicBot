# Comunicação via API para o RatoMusicBot

Este documento descreve o estado atual do RatoMusicBot e uma proposta de evolução para permitir comunicação via API HTTP/REST além dos comandos de barra (`/`) no chat do Discord.

> **Status atual:** o projeto já possui um servidor HTTP mínimo em `apps/bot/src/api/server.ts`, porém ele expõe apenas `GET /health`. Os demais endpoints abaixo são **propostos** e ainda não existem no código.

## Objetivo da camada de API

A camada de API deve permitir que clientes externos, automações, painéis administrativos ou uma futura aplicação web acionem e consultem funcionalidades do bot sem depender exclusivamente de interações no chat do Discord.

Objetivos principais:

- consultar saúde e prontidão do bot;
- consultar filas por servidor do Discord;
- acionar comandos de música por HTTP, como tocar, pausar, retomar, pular, parar e configurar loop;
- padronizar contratos de entrada e saída para futuras integrações;
- centralizar validação, autenticação, autorização, rate limiting e observabilidade das requisições externas.

## Visão geral da arquitetura atual

O projeto é um monorepo `pnpm` com o bot em `apps/bot`. A estrutura relevante encontrada é:

| Área | Arquivos | Responsabilidade atual |
| --- | --- | --- |
| Entrada Discord | `apps/bot/src/index.ts` | Cria o `Client` do Discord, inicia a API HTTP, trata eventos de slash commands e faz login com `DISCORD_TOKEN`. |
| API HTTP atual | `apps/bot/src/api/server.ts` | Cria um servidor com `node:http`, registra rotas e responde `404` para rotas desconhecidas. |
| Health check | `apps/bot/src/api/routes/health.ts` | Implementa `GET /health` retornando se o cliente Discord está pronto. |
| Comandos Discord | `apps/bot/src/discord/deploy-commands.ts` | Registra globalmente os slash commands: `/play`, `/pause`, `/resume`, `/skip`, `/stop`, `/loop`, `/queue`. |
| Música e fila | `apps/bot/src/music/queue-manager.ts` | Mantém filas em memória por `guildId`, controla `AudioPlayer`, conexão de voz, loop e stream do YouTube via `youtubei.js`. |
| Persistência | `packages/database/.gitkeep` | Há um pacote reservado, mas não existe implementação de banco/persistência no código atual. |

### Comandos de chat existentes

| Comando | Comportamento atual |
| --- | --- |
| `/play <link>` | Recebe URL ou termo de busca do YouTube, identifica vídeo/playlist/pesquisa, cria fila se necessário, conecta no canal de voz do usuário e adiciona música. |
| `/pause` | Pausa o player da fila da guilda. |
| `/resume` | Retoma o player pausado. |
| `/skip` | Para a faixa atual, disparando avanço para a próxima música. |
| `/stop` | Limpa fila, reseta loop e destrói a conexão de voz. |
| `/loop <off\|song\|queue>` | Atualiza o modo de repetição da fila. |
| `/queue` | Mostra música atual, próximas músicas e modo de repetição. |

## Proposta de arquitetura para comunicação via API

A proposta é manter o bot Discord como processo principal e expandir o servidor HTTP existente. Para evitar duplicação entre comandos de chat e endpoints REST, recomenda-se extrair a lógica de cada ação para uma camada de serviço reutilizável.

Componentes propostos:

- **Rotas HTTP:** recebem requisições, autenticam, validam payloads e transformam HTTP em chamadas de serviço.
- **Serviço de comandos de música:** concentra regras de `play`, `pause`, `resume`, `skip`, `stop`, `loop` e consulta de fila.
- **Adaptador Discord:** resolve guildas, canais de texto, canais de voz, permissões e envio opcional de mensagens para o Discord.
- **Queue Manager existente:** continua responsável por filas em memória, conexão de voz, player e loop.
- **Serviços externos existentes:** `play-dl` para validação/busca e `youtubei.js`/`fetch` para stream de áudio.
- **Persistência proposta:** opcional no futuro; hoje as filas são apenas em memória e são perdidas ao reiniciar o processo.

### Diagrama de componentes proposto

```mermaid
flowchart LR
  subgraph Clientes
    DiscordUser[Usuário no Discord]
    ApiClient[Cliente externo / painel web / automação]
  end

  subgraph BotProcess[Processo Node.js do RatoMusicBot]
    DiscordClient[Discord Client\ndiscord.js]
    HttpServer[Servidor HTTP atual\nnode:http]
    ApiRoutes[Rotas REST propostas]
    CommandService[Serviço de comandos de música\nproposto]
    QueueManager[Queue Manager existente\nfilas em memória por guildId]
    VoicePlayer[AudioPlayer e VoiceConnection\n@discordjs/voice]
  end

  subgraph External[Serviços externos]
    DiscordApi[Discord API / Gateway]
    YouTube[YouTube\nplay-dl + youtubei.js + fetch]
  end

  DiscordUser --> DiscordApi
  DiscordApi --> DiscordClient
  DiscordClient --> CommandService
  ApiClient --> HttpServer
  HttpServer --> ApiRoutes
  ApiRoutes --> CommandService
  CommandService --> QueueManager
  CommandService --> DiscordClient
  QueueManager --> VoicePlayer
  QueueManager --> YouTube
  VoicePlayer --> DiscordApi
```

## Fluxo de dados geral

```mermaid
flowchart TD
  Start[Entrada da ação]
  Chat[Slash command no Discord]
  HTTP[Requisição HTTP REST]
  Auth[Autenticação e autorização\nproposto para API]
  Validate[Validação de parâmetros]
  ResolveDiscord[Resolver guild, canal de texto\ne canal de voz]
  MusicAction[Executar ação de música]
  Queue[GuildQueue em memória]
  Lookup[Validar / buscar música\nplay-dl]
  Stream[Abrir stream\nyoutubei.js + fetch + demuxProbe]
  Voice[Reproduzir no canal de voz\n@discordjs/voice]
  Notify[Responder ao chat ou HTTP\ne opcionalmente notificar canal]
  Errors[Tratamento de erro\nlogs + resposta padronizada]

  Start --> Chat
  Start --> HTTP
  Chat --> Validate
  HTTP --> Auth --> Validate
  Validate --> ResolveDiscord
  ResolveDiscord --> MusicAction
  MusicAction --> Queue
  MusicAction --> Lookup
  Lookup --> Queue
  Queue --> Stream --> Voice
  MusicAction --> Notify
  Validate -. falha .-> Errors
  ResolveDiscord -. falha .-> Errors
  Lookup -. falha .-> Errors
  Stream -. falha .-> Errors
  Errors --> Notify
```

## Fluxo de requisição para comando via API

Exemplo proposto: cliente externo solicita que o bot adicione uma música à fila de uma guilda.

```mermaid
sequenceDiagram
  autonumber
  participant Client as Cliente externo
  participant API as API HTTP do bot
  participant Auth as Autenticação/Autorização proposta
  participant Service as Serviço de comandos proposto
  participant Discord as Discord Client
  participant Queue as Queue Manager
  participant YT as YouTube/play-dl/youtubei.js
  participant Voice as Canal de voz Discord

  Client->>API: POST /guilds/{guildId}/player/play\n{ query, voiceChannelId, textChannelId, requester }
  API->>Auth: Validar token, escopo e guildId
  Auth-->>API: Autorizado
  API->>Service: play(guildId, payload)
  Service->>Discord: Buscar guild/canais e validar permissões
  Discord-->>Service: Canais válidos ou erro
  Service->>YT: Validar URL ou buscar termo
  YT-->>Service: Metadados da música e URL resolvida
  Service->>Queue: Criar/obter fila e adicionar Song
  Queue->>YT: Abrir stream quando iniciar reprodução
  YT-->>Queue: Stream de áudio
  Queue->>Voice: Reproduzir áudio via @discordjs/voice
  Service-->>API: Resultado da ação e estado resumido da fila
  API-->>Client: 202 Accepted / 200 OK com JSON
```

## Contrato inicial sugerido de endpoints

Os contratos abaixo são **propostos**. O único endpoint existente hoje é `GET /health`.

### Padrões de resposta

Resposta de sucesso sugerida:

```json
{
  "ok": true,
  "data": {}
}
```

Resposta de erro sugerida:

```json
{
  "ok": false,
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Payload inválido.",
    "details": []
  }
}
```

### `GET /health` existente

Consulta se o bot está pronto no Discord.

Resposta atual quando pronto:

```json
{
  "ok": true,
  "bot": {
    "ready": true,
    "user": "RatoMusicBot#0000"
  }
}
```

Resposta atual quando não pronto:

```json
{
  "ok": false,
  "bot": {
    "ready": false,
    "user": null
  }
}
```

### `GET /guilds/:guildId/queue` proposto

Consulta a fila em memória de uma guilda.

Resposta sugerida:

```json
{
  "ok": true,
  "data": {
    "guildId": "1234567890",
    "loop": "off",
    "currentSong": {
      "title": "Nome da música",
      "url": "https://www.youtube.com/watch?v=...",
      "duration": "03:45",
      "requester": "api:dashboard"
    },
    "songs": []
  }
}
```

### `POST /guilds/:guildId/player/play` proposto

Adiciona uma música à fila e inicia a reprodução se nada estiver tocando.

Ponto importante: no chat, o bot descobre automaticamente o canal de voz do usuário pelo `interaction.user.id`. Pela API isso não existe. Portanto, a requisição precisa informar explicitamente `voiceChannelId` e, preferencialmente, `textChannelId` para mensagens de status.

Payload sugerido:

```json
{
  "query": "https://www.youtube.com/watch?v=... ou termo de busca",
  "voiceChannelId": "1234567890",
  "textChannelId": "0987654321",
  "requester": "api:dashboard",
  "notifyDiscord": true
}
```

Resposta sugerida:

```json
{
  "ok": true,
  "data": {
    "status": "queued",
    "song": {
      "title": "Nome da música",
      "url": "https://www.youtube.com/watch?v=...",
      "duration": "03:45",
      "requester": "api:dashboard"
    }
  }
}
```

### `POST /guilds/:guildId/player/pause` proposto

Pausa a reprodução da guilda.

Resposta sugerida:

```json
{
  "ok": true,
  "data": {
    "paused": true
  }
}
```

### `POST /guilds/:guildId/player/resume` proposto

Retoma a reprodução pausada.

Resposta sugerida:

```json
{
  "ok": true,
  "data": {
    "resumed": true
  }
}
```

### `POST /guilds/:guildId/player/skip` proposto

Pula a música atual.

Resposta sugerida:

```json
{
  "ok": true,
  "data": {
    "skipped": true
  }
}
```

### `POST /guilds/:guildId/player/stop` proposto

Limpa a fila, para a reprodução e desconecta o bot do canal de voz.

Resposta sugerida:

```json
{
  "ok": true,
  "data": {
    "stopped": true
  }
}
```

### `PUT /guilds/:guildId/player/loop` proposto

Configura o modo de repetição.

Payload sugerido:

```json
{
  "mode": "off"
}
```

Valores aceitos: `off`, `song`, `queue`.

Resposta sugerida:

```json
{
  "ok": true,
  "data": {
    "loop": "off"
  }
}
```

## Cuidados para implementação

### Autenticação

- Não expor endpoints de controle sem autenticação.
- Usar um token de API separado do `DISCORD_TOKEN`, por exemplo `API_TOKEN`, enviado por `Authorization: Bearer <token>`.
- Nunca registrar tokens nos logs.

### Autorização

- Validar se o cliente externo pode controlar a `guildId` solicitada.
- Considerar escopos, por exemplo: `queue:read`, `player:write`, `admin`.
- Impedir que um cliente controle servidores não permitidos.

### Validação

- Validar método HTTP, `Content-Type`, tamanho máximo do corpo e JSON inválido.
- Validar `guildId`, `voiceChannelId`, `textChannelId`, `query`, `requester` e `loop`.
- Limitar tamanho de `query` para evitar abuso em busca do YouTube.
- Para `play`, confirmar se o canal de voz existe e se o bot possui permissões `Connect` e `Speak`, como já é feito no comando de chat.

### Rate limiting

- Aplicar limite por token, IP e guilda.
- Usar limites mais restritos para `play`, pois ele aciona busca externa e pode iniciar stream.
- Retornar `429 Too Many Requests` com mensagem padronizada.

### Observabilidade

- Incluir um `requestId` em cada requisição.
- Registrar método, rota, guilda, status, duração e erro resumido.
- Medir falhas em integrações externas com YouTube/Discord.
- Considerar endpoint proposto `GET /metrics` no futuro, caso seja adotado Prometheus ou outra solução.

### Segurança operacional

- Em produção, publicar a API somente atrás de proxy com TLS ou rede privada.
- Configurar CORS apenas se existir um frontend web real.
- Manter o `DISCORD_TOKEN` exclusivo para o login do bot; clientes externos devem usar credenciais próprias da API.
- Revisar exposição do `API_HOST=0.0.0.0` no Docker, pois isso torna a porta acessível conforme a rede/host.

## Lacunas encontradas que impactam a API

- **Sem persistência implementada:** `packages/database` está vazio; as filas vivem em memória no `Map` `queues` e somem ao reiniciar o processo.
- **Lógica de comandos acoplada ao `interactionCreate`:** a regra de `/play` está dentro de `apps/bot/src/index.ts`; para REST, será melhor extrair para serviço reutilizável.
- **API atual sem autenticação:** `GET /health` não precisa necessariamente ser protegido, mas endpoints de controle exigem autenticação/autorização antes de serem expostos.
- **Sem parser de corpo HTTP:** o servidor atual usa `node:http` puro e ainda não possui utilitário para ler/validar JSON do request.
- **Sem rate limiting:** necessário antes de liberar endpoints que consultam YouTube ou controlam player.
- **Canal de voz via API precisa ser explícito:** diferentemente do slash command, a API não sabe automaticamente em qual canal de voz o solicitante está.

## Próximos passos práticos

1. Criar uma camada de serviço para comandos de música reutilizada por Discord e API.
2. Implementar utilitários HTTP para JSON, erros padronizados, autenticação Bearer e validação de payload.
3. Adicionar `API_TOKEN` ao `.env.example` antes de criar endpoints de controle.
4. Criar rotas REST propostas em `apps/bot/src/api/routes/`.
5. Implementar primeiro endpoints somente leitura: `GET /health` já existe e `GET /guilds/:guildId/queue` seria o próximo candidato.
6. Implementar endpoints de escrita com validação forte: `play`, `pause`, `resume`, `skip`, `stop`, `loop`.
7. Adicionar logs estruturados com `requestId` e status HTTP.
8. Adicionar testes de contrato para payloads e respostas.
9. Avaliar persistência futura se filas, histórico ou permissões por guilda precisarem sobreviver a reinícios.
