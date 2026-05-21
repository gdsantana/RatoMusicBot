<p align="center">
  <img src="./logo.png" alt="RatoMusicBot" width="100%" />
</p>

# RatoMusicBot

RatoMusicBot é um bot de música para Discord feito com Node.js, `discord.js` v14 e `@discordjs/voice`. Ele permite tocar músicas do YouTube em canais de voz usando comandos de barra (`/`), com suporte a fila por servidor, pausa, retomada, pulo, parada e repetição.

## Funcionalidades

- Reproduz áudio do YouTube em canais de voz do Discord.
- Aceita links de vídeo do YouTube e termos de busca.
- Aceita links de playlist adicionando a primeira música encontrada.
- Mantém uma fila independente para cada servidor.
- Exibe a música atual e as próximas faixas da fila.
- Permite pausar, retomar, pular e parar a reprodução.
- Suporta repetição da música atual ou da fila inteira.
- Registra comandos slash globais no Discord.

## Comandos

| Comando | Descrição |
| --- | --- |
| `/play <link>` | Toca uma música do YouTube por URL ou busca. |
| `/pause` | Pausa a reprodução atual. |
| `/resume` | Retoma a reprodução pausada. |
| `/skip` | Pula para a próxima música da fila. |
| `/stop` | Limpa a fila, para a reprodução e desconecta o bot. |
| `/loop <modo>` | Define o modo de repetição: `off`, `song` ou `queue`. |
| `/queue` | Mostra a música atual, próximas músicas e modo de repetição. |

## Tecnologias

- Node.js
- discord.js v14
- @discordjs/voice
- play-dl
- youtubei.js
- ffmpeg-static
- dotenv

## Requisitos

- Node.js 18 ou superior.
- Uma aplicação criada no Discord Developer Portal.
- Um bot com permissões para conectar e falar em canais de voz.
- Token do bot e Client ID da aplicação.

## Configuração

1. Instale as dependências:

```bash
npm install
```

2. Crie o arquivo `.env` com base no `.env.example`:

```env
DISCORD_TOKEN=seu_token_aqui
CLIENT_ID=seu_client_id_aqui
```

3. Registre os comandos slash no Discord:

```bash
npm run deploy
```

4. Inicie o bot:

```bash
npm start
```

## Como Usar

1. Convide o bot para o seu servidor com as permissões necessárias.
2. Entre em um canal de voz.
3. Use `/play` com um link do YouTube ou um termo de busca.
4. Controle a reprodução usando `/pause`, `/resume`, `/skip`, `/stop`, `/loop` e `/queue`.

## Estrutura do Projeto

```text
RatoMusicBot/
├── src/
│   ├── deploy-commands.js   # Registro dos comandos slash
│   ├── index.js             # Cliente Discord e handlers dos comandos
│   └── queueManager.js      # Fila, player de áudio e streaming do YouTube
├── docs/
│   └── DEBUG_PLAY_STREAM.md
├── .env.example
├── package.json
└── logo.png
```

## Observações

- Os comandos são registrados globalmente, então podem demorar alguns minutos para aparecer em todos os servidores.
- O bot precisa das permissões `Connect` e `Speak` no canal de voz.
- O arquivo `.env` não deve ser versionado, pois contém credenciais sensíveis.

## Licença

Este projeto está licenciado sob a licença ISC.
