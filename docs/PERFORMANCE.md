# Desempenho: dashboard, bot e Supabase

## O que era lento

Cada comando do dashboard esperava três consultas em série ao Supabase (sessão, acesso à plataforma e permissão na guild) antes de chegar ao bot, e mais uma (auditoria) antes de responder. O bot em si aplica um comando em poucos milissegundos.

## Resultados

Medianas com `scripts/latency-benchmark` em build de produção. O Supabase é simulado com 40 ms por ida e volta, a API REST do Discord com 120 ms e os metadados do YouTube com 900 ms. A API do bot, a fila e o servidor web são os reais.

| Medida | Antes | Depois | Ganho |
| --- | ---: | ---: | ---: |
| Comando até ser aplicado pelo bot | 134,5 ms | 3,8 ms | 35x |
| Clique no navegador até ser aplicado pelo bot | 134,9 ms | 12,0 ms | 11x |
| Comando após 75 s parado, com o dashboard aberto | 140,8 ms | 10,6 ms | 13x |
| Primeiro comando de uma sessão sem cache | 134,4 ms | 49,1 ms | 2,7x |
| Música de playlist até entrar na fila | 1034 ms | 6,6 ms | 157x |
| Link colado há mais de 1 s até entrar na fila | 1035 ms | 7,0 ms | 148x |
| Link inédito, enviado na hora | 1034 ms | 908 ms | 1,1x |
| Canais de voz (sessão em cache) | 255,7 ms | 4,0 ms | 64x |
| Lista de playlists (em cache / sem cache) | 132 ms | 2,3 / 91 ms | 58x / 1,5x |
| Faixas da playlist (em cache / sem cache) | 175 ms | 2,7 / 92 ms | 65x / 1,9x |
| HTML do dashboard (em cache / sem cache) | 232 ms | 25 / 114 ms | 9x / 2,1x |

O ganho cresce com a distância até o Supabase, porque os caminhos em cache não dependem dela. As medidas terminam quando o bot aplica o comando. O início do áudio de uma música nova ainda depende do `yt-dlp`, que não foi alterado.

## Como funciona

- **Acesso em cache** (`apps/web/src/lib/auth/access.ts`): sessão, acesso à plataforma e permissões são lidos em paralelo e guardados por token durante até 60 s. Requisições simultâneas compartilham a mesma leitura.
- **Cache sempre quente**: enquanto o dashboard está aberto, o stream de eventos renova o acesso a cada 40 s. Se o acesso foi revogado, o stream é encerrado.
- **Auditoria depois da resposta**: o registro usa `after()`. Um gesto no controle de volume gera uma linha por segundo, no máximo.
- **Playlists**: uma ida ao Supabase por leitura e cache de 30 s, limpo em toda alteração feita pelo dashboard. O navegador mostra o que já tem, atualiza em segundo plano e carrega as faixas quando o ponteiro chega à playlist.
- **Página inicial**: guilds e playlists já vêm no HTML. A fila vem do primeiro evento do stream.
- **Comandos do Discord**: a interface mostra o resultado esperado na hora, envia os comandos em ordem e volta ao estado do bot se um deles falhar.
- **Bot**: canais vêm do cache do gateway. Metadados de vídeos ficam em cache por 1 h, `POST /commands/prefetch` os carrega ao colar um link, e músicas de playlist usam os dados já salvos.

## Consequências

- Uma permissão revogada pode valer por até 60 s. Permissões concedidas valem na hora, e o logout descarta o cache.
- Edições feitas direto no Supabase podem levar até 30 s para aparecer nas playlists.
- Os caches ficam na memória do processo web. Com mais de uma instância, alterar uma playlist em uma só limpa o cache dela.
- Uma música de playlist entra na fila sem consultar o YouTube. Se o vídeo não existir mais, a falha aparece ao abrir o áudio, não ao enviar o comando.
- O middleware usa o runtime Node.js para compartilhar o cache com as rotas.

## Medir de novo

```bash
node scripts/latency-benchmark/run.mjs --idle
# Comparar com outro checkout, com as dependências instaladas:
node scripts/latency-benchmark/run.mjs --root ../outro-checkout --rtt 100
```

A medida "Clique no navegador" foi feita à parte, com Chromium headless.
