# Depuracao Do Stream Do YouTube

## Status Atual

Uma nova implementacao foi adicionada ao codigo-fonte versionado. No Discord, o `yt-dlp` resolve e baixa o audio para stdout, que segue para o `demuxProbe`. No browser, o `yt-dlp` resolve a URL e os cabecalhos, e o processo Node.js preserva as requisicoes HTTP Range necessarias para seek.

O fluxo primario usa o client `visionos`, que no `yt-dlp 2026.12.12` nao exige PO Token para GVS. Se esse client falhar e `YOUTUBE_POT_PROVIDER_URL` estiver configurada, o bot tenta `mweb` com um PO Token gerado pelo `bgutil-ytdlp-pot-provider`.

Validacoes concluidas neste ambiente:

- `visionos` resolveu o formato Opus `251` por HTTPS;
- a funcao TypeScript abriu uma resposta parcial `HTTP 206` com `Content-Type: audio/webm`;
- `demuxProbe` reconheceu o stream como `webm/opus`;
- a transferencia completa de `3.433.755` bytes terminou tanto pelo stdout do `yt-dlp` quanto pelo fetch com Range;
- type-check e build foram concluidos;
- o build agora limpa `dist` antes de compilar, removendo implementacoes antigas.

A reproducao integral dentro de um canal Discord ainda precisa ser validada no ambiente de deploy. Docker tambem nao foi executado durante esta investigacao porque o executavel nao esta instalado no ambiente local.

## Causas Encontradas

### Codigo-fonte e `dist` divergentes

A migracao anterior para `yt-dlp` existia somente em `apps/bot/dist`, que e ignorado pelo Git. O codigo em `apps/bot/src` ainda usava `youtubei.js`.

Isso produzia tres comportamentos diferentes:

- `pnpm dev` executava `youtubei.js`;
- `pnpm start` sem rebuild podia executar o `yt-dlp` antigo de `dist`;
- Docker ou `pnpm build && pnpm start` voltavam a compilar o fluxo com `youtubei.js`.

O build agora remove `dist` antes do TypeScript gerar os arquivos. A integracao com `yt-dlp` esta em `apps/bot/src/music/youtube-stream.ts`.

### Runtime JavaScript nao habilitado

O fluxo anterior passava `--no-config`, mas nao habilitava um runtime para os desafios JavaScript do YouTube. O `yt-dlp` informava `JS runtimes: none`, falhava ao resolver os desafios de assinatura e `n`, removia os formatos de midia e terminava com:

```text
Requested format is not available
```

Ao adicionar `--js-runtimes node`, a extracao do mesmo host voltou a fornecer audio. A imagem agora instala `yt-dlp[default]`, que inclui a versao compativel de `yt-dlp-ejs`, e o bot sempre passa `--js-runtimes node`.

### `mweb` forçado sem um token utilizavel

O client `mweb` exige um PO Token de GVS. Sem provider acessivel, o `yt-dlp` descarta seus formatos HTTPS e o seletor de audio falha.

Em agosto de 2026 tambem houve falhas no provider `1.3.1`. Mantenedores do `yt-dlp` recomendaram temporariamente desabilitar o plugin e usar os clients padrao. O `bgutil-ytdlp-pot-provider 1.3.2` corrigiu a geracao baseada no desafio da pagina inicial para os testes A/B afetados.

Por isso `mweb` nao deve ser a unica rota de reproducao. Ele e usado apenas como fallback da rota `visionos`.

### Download direto sem Range era interrompido

Uma leitura integral com `fetch` sem Range recebeu `HTTP 200`, mas ficou limitada a aproximadamente 32 KB/s e terminou com `ECONNRESET` depois de cerca de 90 segundos. O mesmo comportamento foi reproduzido com Node.js 22, Node.js 26 e curl.

Usando a mesma URL e os mesmos cabecalhos com `Range: bytes=0-`, a transferencia terminou em poucos segundos. O stdout do `yt-dlp` tambem terminou corretamente porque seu downloader usa ranges limitados e retries.

Por isso o Discord nao consome mais um fetch aberto pelo Node.js. Ele recebe stdout do downloader do `yt-dlp`. O browser continua usando fetch com o Range enviado pelo cliente, ou `bytes=0-` quando o cliente nao envia Range.

## Arquitetura Implementada

```text
Bot
  -> yt-dlp 2026.12.12
    -> visionos sem PO Token
    -> downloader com ranges e retries
      -> stdout
        -> demuxProbe
          -> Discord Voice

Browser
  -> yt-dlp 2026.12.12
    -> URL temporaria + cabecalhos
      -> fetch com HTTP Range

Fallback
  -> yt-dlp
    -> mweb
      -> bgutil 1.3.2
        -> PO Token por video
```

Decisoes importantes:

- `play-dl` continua responsavel somente por busca e metadados;
- `youtubei.js` foi removido;
- URLs assinadas usadas pelo browser ficam em cache por no maximo cinco minutos;
- uma URL em cache que recebe erro e invalidada e resolvida novamente;
- o fallback `mweb` e executado somente quando o primario falha;
- o endpoint do browser continua aceitando HTTP Range;
- o endpoint do browser valida o video atual da sessao antes de iniciar a extracao;
- resolucoes simultaneas sao deduplicadas e limitadas;
- URLs assinadas, cookies e tokens nao sao incluidos nos diagnosticos do bot;
- conteudo que exige login nao e suportado; cookies nao sao enviados ao `yt-dlp`.

## Versoes Fixadas No Docker

| Componente | Versao |
| --- | --- |
| Node.js | 22 / Bookworm |
| `yt-dlp` | `2026.12.12` |
| `yt-dlp-ejs` | fornecido por `yt-dlp[default]` |
| plugin bgutil | `1.3.2` |
| servidor bgutil | `1.3.2` |

O plugin e o `yt-dlp` ficam no mesmo ambiente Python em `/opt/yt-dlp`. O servidor roda no servico interno `youtube-pot-provider`, sem publicar a porta 4416 no host. Seu endpoint `/ping` e monitorado por health check, mas uma falha no fallback nao bloqueia a inicializacao do bot nem a rota primaria.

Os dois containers precisam usar o mesmo IP de saida ou o mesmo proxy. Em uma rede Docker comum no mesmo host, ambos normalmente saem pelo mesmo NAT.

## Desenvolvimento Local

Crie um ambiente Python fora do repositorio ou em um caminho ignorado e instale as mesmas versoes da imagem:

```bash
python3 -m venv /tmp/rato-yt-dlp
/tmp/rato-yt-dlp/bin/pip install "yt-dlp[default]==2026.12.12" "bgutil-ytdlp-pot-provider==1.3.2"
```

Configure o executavel:

```env
YTDLP_PATH=/tmp/rato-yt-dlp/bin/yt-dlp
YOUTUBE_POT_PROVIDER_URL=http://127.0.0.1:4416
```

O servidor bgutil e opcional enquanto `visionos` funcionar. Para testar o fallback local, inicie a imagem do provider publicando a porta apenas no host de desenvolvimento:

```bash
docker run --rm --init -p 127.0.0.1:4416:4416 brainicism/bgutil-ytdlp-pot-provider:1.3.2
```

Confirme que `http://127.0.0.1:4416/ping` responde antes de testar `mweb`.

## Diagnostico Seguro

Para testar a interpretacao dos links sem acessar o YouTube, execute `node --import tsx --test test/youtube-stream.test.cjs` em `apps/bot`.
Para validar uma gravacao, compare `https://www.youtube.com/live/pMsvr55cTZ0` com `https://www.youtube.com/watch?v=pMsvr55cTZ0` no player. Os dois links devem abrir o mesmo video. Uma transmissao em andamento pode nao oferecer Opus por HTTPS.

Teste primeiro o client sem token e nao imprima a URL assinada:

```bash
yt-dlp \
  --ignore-config \
  --no-playlist \
  --simulate \
  --js-runtimes node \
  --extractor-args "youtube:player_client=visionos" \
  --format "bestaudio[acodec=opus][protocol=https]/bestaudio[protocol=https]" \
  --print "format=%(format_id)s codec=%(acodec)s protocol=%(protocol)s" \
  -- "YOUTUBE_URL"
```

Se o primario falhar, verifique o fallback:

1. confirme `/ping` a partir do mesmo namespace de rede do bot;
2. confirme que o verbose lista `bgutil:http-1.3.2` como disponivel;
3. confirme que o log registra a geracao de um token GVS para `mweb`;
4. compare o IP de saida do extractor e do provider;
5. teste mais de um video publico antes de atribuir o erro ao video ou IP.

Logs verbose podem conter identificadores de sessao e, em alguns modos, URLs assinadas. Nunca publique URLs `googlevideo`, cookies, `visitor_data` ou PO Tokens sem sanitizacao.

## Riscos Restantes

- O YouTube altera clients, desafios e regras de PO Token sem aviso. As versoes fixadas precisam de atualizacao controlada quando houver quebra upstream.
- `visionos` e uma rota atualmente funcional, nao uma garantia permanente de acesso sem token.
- Um PO Token valido nao elimina bloqueios por IP, rate limit, bot challenge, regiao ou video.
- Cookies nao sao suportados nesta arquitetura; isso evita expor privilegios de uma conta pelo endpoint de stream.
- A validacao final exige tocar musicas publicas completas no Discord no mesmo host e IP usados em producao.

## Referencias

- [yt-dlp - PO Token Guide](https://github.com/yt-dlp/yt-dlp/wiki/PO-Token-Guide)
- [yt-dlp - EJS Setup Guide](https://github.com/yt-dlp/yt-dlp/wiki/EJS)
- [yt-dlp - YouTube Extractor](https://github.com/yt-dlp/yt-dlp/wiki/Extractors#youtube)
- [yt-dlp 2026.12.12](https://github.com/yt-dlp/yt-dlp/releases/tag/2026.12.12)
- [Discussao sobre provider e clients padrao](https://github.com/yt-dlp/yt-dlp/issues/17484#issuecomment-5357911963)
- [BgUtils POT Provider](https://github.com/Brainicism/bgutil-ytdlp-pot-provider)
- [BgUtils POT Provider 1.3.2](https://github.com/Brainicism/bgutil-ytdlp-pot-provider/releases/tag/1.3.2)
