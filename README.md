# RatoMusicBot

Base inicial para um bot de música no Discord.

## Configuração rápida

1. Instale dependências:
   ```bash
   npm install
   ```
2. Crie um arquivo `.env` baseado no `.env.example`.
3. Inicie o bot:
   ```bash
   npm start
   ```

## Comandos disponíveis

- `!ping` — verifica se o bot está online.
- `!join` — entra no canal de voz do usuário.
- `!leave` — sai do canal de voz.
- `!play <nome ou link>` — toca uma música ou adiciona à fila.
- `!queue` — mostra a fila atual.
- `!skip` — pula para a próxima faixa.
- `!stop` — encerra a reprodução e limpa a fila.
- `!pause` — pausa a música.
- `!resume` — retoma a música.
- `!volume <0-100>` — ajusta o volume.
- `!loop off|track|queue` — define o modo de repetição.

## Estrutura

- `src/index.js` — bootstrap do bot.
- `src/config/` — configuração e variáveis de ambiente.
- `src/commands/` — comandos básicos.
- `src/music/` — fila/player.
- `src/services/` — serviços auxiliares (busca).
