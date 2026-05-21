# Debug do Comando `/play`

Este documento registra o processo de diagnostico e correcao dos erros encontrados ao executar o comando `/play` no bot de musica.

## Contexto

O bot usa Discord.js v14, `@discordjs/voice` e buscava informacoes de videos do YouTube com `play-dl`. O erro ocorria ao tentar iniciar o stream de audio para tocar no canal de voz.

## Erro Inicial

```text
[Play Stream Error] Servidor 511622280900771881: TypeError: Invalid URL
    at new URL (node:internal/url:819:25)
    at stream_from_info (.../node_modules/play-dl/dist/index.js:7:17328)
    at stream (.../node_modules/play-dl/dist/index.js:7:16519)
    at async Object.stream (.../node_modules/play-dl/dist/index.js:15:3190)
    at async GuildQueue.play (.../src/queueManager.js:69:26) {
  code: 'ERR_INVALID_URL',
  input: 'undefined'
}
```

### Diagnostico

O erro nao era necessariamente causado por `song.url` estar vazia. A investigacao mostrou que `play-dl@1.9.7` recebia formatos do YouTube sem `format.url` e tentava executar internamente `new URL(undefined)`.

### Primeira Correcao

Foi criado um helper em `src/queueManager.js` para:

- validar `song.url` antes de tentar tocar;
- chamar `play.video_info(song.url)`;
- filtrar formatos sem `url`;
- chamar `play.stream_from_info(...)` apenas com formatos validos;
- corrigir a opcao de `discordPlayerCompatible` para `discordPlayerCompatibility`.

Essa mudanca removeu o erro `Invalid URL`, mas revelou outros problemas no mecanismo interno de stream do `play-dl`.

## Segundo Erro

```text
Unhandled Rejection: TypeError: Cannot read properties of undefined (reading 'url')
    at pe.retry (.../node_modules/play-dl/dist/index.js:7:7549)
```

### Diagnostico

Mesmo filtrando os formatos, o `play-dl` ainda quebrava internamente no mecanismo de retry. Testes isolados com URL publica do YouTube indicaram que a biblioteca retornava poucos formatos validos e podia falhar com `403 Forbidden`.

### Decisao

O `play-dl` deixou de ser usado para abrir o stream de audio. Ele continuou no projeto para busca/metadados do comando `/play`, mas o stream passou a ser tratado por outra biblioteca.

## Migracao do Stream para `youtubei.js`

Foi adicionada a dependencia:

```json
"youtubei.js": "^17.0.1"
```

Em `src/queueManager.js`, o stream passou a ser criado com:

- `youtubei.js` para obter dados de streaming;
- `fetch(...)` para abrir a URL de audio;
- `Readable.fromWeb(...)` para converter o stream Web para stream Node.js;
- `demuxProbe(...)` do `@discordjs/voice` para detectar o tipo do audio.

## Erros HTTP 403

Depois da migracao, apareceram erros como:

```text
Error: Falha ao abrir stream do YouTube: HTTP 403
```

e depois:

```text
InnertubeError: The server responded with a non 2xx status code
status: 403 Forbidden
url: ...googlevideo.com/videoplayback?...&range=0-10485760
```

### Diagnostico

O YouTube estava bloqueando algumas requisicoes para os arquivos de midia, especialmente quando o download era feito em blocos com parametro `range`. Isso indicou que a falha ja nao era de codigo local ou URL `undefined`, mas sim bloqueio do servidor de midia do YouTube para certos formatos, clientes, videos ou ambiente/IP.

## Correcao com Fallbacks

O helper de stream foi alterado para tentar varias combinacoes antes de falhar.

Clientes InnerTube testados:

- `ANDROID`
- `ANDROID_VR`
- `IOS`
- `MWEB`

Formatos de audio testados para cada cliente:

- `webm/best`
- `mp4/best`
- `webm/bestefficiency`

Cada tentativa:

- chama `youtube.getStreamingData(videoId, formatOptions)`;
- valida se existe `format.url`;
- faz `fetch(format.url)` com `User-Agent` coerente com o cliente;
- valida `response.ok` e `response.body`;
- retorna `demuxProbe(Readable.fromWeb(response.body))` se funcionar;
- registra o erro da tentativa se falhar.

O erro final agora lista todos os clientes e formatos que falharam, por exemplo:

```text
Falha ao abrir stream do YouTube (
  ANDROID webm/best: HTTP 403;
  ANDROID mp4/best: HTTP 403;
  ANDROID webm/bestefficiency: HTTP 403;
  IOS webm/best: ...
)
```

Isso torna o diagnostico mais preciso quando o bloqueio e externo.

## Correcao de Warning do Discord.js

Durante os testes apareceu tambem o warning:

```text
Warning: Supplying "ephemeral" for interaction response options is deprecated. Utilize flags instead.
```

Foi corrigido em `src/index.js`:

- importado `MessageFlags` de `discord.js`;
- substituido `ephemeral: true` por `flags: MessageFlags.Ephemeral`.

## Arquivos Alterados

- `src/queueManager.js`
- `src/index.js`
- `package.json`
- `package-lock.json`

## Verificacoes Executadas

Verificacao de sintaxe:

```bash
node --check src/index.js && node --check src/queueManager.js
```

Resultado: sem erros de sintaxe.

Teste isolado de abertura de stream com `youtubei.js`:

```text
ANDROID webm best 200 audio/webm; codecs="opus"
probe type webm/opus
```

Esse teste confirmou que, pelo ambiente local e video publico usado no teste, pelo menos uma combinacao de cliente/formato conseguia abrir o stream.

## Estado Atual

O codigo agora esta mais robusto contra:

- URL ausente ou invalida;
- formatos sem URL;
- falhas internas do `play-dl`;
- bloqueios em um formato especifico;
- bloqueios em um cliente InnerTube especifico;
- warning de `ephemeral` depreciado no Discord.js.

## Limitacao Restante

Se todos os clientes e formatos retornarem `HTTP 403`, a causa provavel e bloqueio do YouTube contra o video, IP, ambiente ou tipo de requisicao. Nesse caso, as proximas alternativas tecnicas sao:

- configurar cookies/autenticacao do YouTube;
- usar proxy ou outro IP;
- trocar para uma solucao mantida de player/extractor para Discord;
- usar uma fonte de audio diferente do YouTube;
- armazenar/cachear audio quando permitido pelo caso de uso.

## Resumo da Causa Raiz

A causa inicial foi incompatibilidade do `play-dl@1.9.7` com o formato atual das respostas do YouTube, gerando `undefined` em campos de URL de formato. Depois disso, os erros restantes passaram a ser bloqueios `403 Forbidden` do proprio YouTube ao acessar os arquivos de midia.
