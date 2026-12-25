# Desempenho: dashboard, bot e Supabase

## O que era lento

Cada comando do dashboard esperava três consultas em série ao Supabase (sessão, acesso à plataforma e permissão na guild) antes de chegar ao bot, e mais uma (auditoria) antes de responder. O bot em si aplica um comando em poucos milissegundos.

## Resultados

Medianas com `scripts/latency-benchmark` em build de produção. O Supabase é simulado com 40 ms por ida e volta, a API REST do Discord com 120 ms e os metadados do YouTube com 900 ms. A API do bot, a fila e o servidor web são os reais.

| Medida | Antes | Depois | Ganho |
| --- | ---: | ---: | ---: |
| Comando até ser aplicado pelo bot | 131 ms | 3,0 ms | 44x |
| Primeiro comando de uma sessão nova | 132 ms | 3,7 ms | 36x |
| Comando após 75 s parado, com o dashboard aberto | 139 ms | 9,4 ms | 15x |
| Clique no navegador até ser aplicado pelo bot | 135 ms | 10,6 ms | 13x |
| Música de playlist até entrar na fila | 1034 ms | 5,0 ms | 207x |
| Link colado há mais de 1 s até entrar na fila | 1035 ms | 5,9 ms | 175x |
| Link inédito, enviado na hora | 1035 ms | 905 ms | 1,1x |

Dados do Supabase no dashboard. "Sessão nova" é o primeiro acesso de uma conta que já existe, sem nada em cache para aquele token:

| Medida | Antes | Sessão nova | Ganho | Sessão em cache | Ganho |
| --- | ---: | ---: | ---: | ---: | ---: |
| Guilds | 133 ms | 3,9 ms | 34x | 2,8 ms | 47x |
| Canais de voz | 254 ms | 4,1 ms | 62x | 4,0 ms | 64x |
| Lista de playlists | 131 ms | 3,5 ms | 37x | 2,5 ms | 52x |
| Primeiras 25 faixas da playlist | 173 ms | 3,2 ms | 54x | 2,3 ms | 75x |
| HTML do dashboard | 233 ms | 23,6 ms | 9,9x | 22,5 ms | 10x |

O que não chega a 10x:

- **Faixas que ainda não estão em memória** (busca ou páginas seguintes, na primeira leitura): 173 → 47 ms, 3,6x. É uma única ida ao Supabase.
- **Projetos que ainda assinam sessões com o segredo legado (HS256)**: uma sessão nova espera uma ida ao Supabase, cerca de 48 ms por leitura e 68 ms no HTML. Com chaves de assinatura assimétricas valem os números da tabela. A troca é feita em *JWT Signing Keys*, no painel do Supabase.
- **HTML**: não espera mais o Supabase. O tempo restante é a renderização da página, e varia entre 22 e 26 ms de uma execução para outra. A primeira página depois de iniciar o servidor leva 145 ms (antes, 422 ms).
- **Playlists visíveis no navegador**, com o tempo do JavaScript da página: 101 ms (antes, 678 ms).

O ganho cresce com a distância até o Supabase, porque esses caminhos não dependem dela. As medidas terminam quando o bot aplica o comando. O início do áudio de uma música nova ainda depende do `yt-dlp`, que não foi alterado.

## Como funciona

- **Acesso em cache** (`apps/web/src/lib/auth/access.ts`): sessão, acesso à plataforma e permissões são lidos em paralelo e guardados por token durante até 60 s. Requisições simultâneas compartilham a mesma leitura.
- **Sessão nova sem espera** (`apps/web/src/lib/auth/directory.ts`): o servidor mantém em memória as chaves públicas de assinatura, os usuários autorizados e as permissões, atualizados a cada 40 s. O token é verificado pela assinatura e o Supabase confirma a sessão logo depois. Um token recusado, ou que fez logout, nunca mais é aceito só pela assinatura. Toda negação vem do Supabase.
- **Cache sempre quente**: enquanto o dashboard está aberto, o stream de eventos renova o acesso a cada 40 s. Se o acesso foi revogado, o stream é encerrado.
- **Auditoria depois da resposta**: o registro usa `after()`. Um gesto no controle de volume gera uma linha por segundo, no máximo.
- **Playlists** (`apps/web/src/lib/playlists/queries.ts`): a lista completa e o início das 200 playlists mais recentes são carregados ao iniciar o servidor. O acesso é conferido no código por dono e colaborador, com as mesmas regras do banco. Toda alteração feita pelo dashboard recarrega o que mudou, e leituras com mais de 30 s são atualizadas em segundo plano. Uma playlist fora da memória é lida com as políticas do banco. O navegador mostra o que já tem, atualiza em segundo plano e carrega as faixas quando o ponteiro chega à playlist.
- **Página inicial**: guilds e playlists já vêm no HTML. A fila vem do primeiro evento do stream. Os `loading.tsx` foram removidos porque o React segura o conteúdo por até 300 ms depois de mostrar o loader; `NavigationLoader` continua cobrindo a navegação entre páginas.
- **Comandos do Discord**: a interface mostra o resultado esperado na hora, envia os comandos em ordem e volta ao estado do bot se um deles falhar.
- **Bot**: canais vêm do cache do gateway. Metadados de vídeos ficam em cache por 1 h, `POST /commands/prefetch` os carrega ao colar um link, e músicas de playlist usam os dados já salvos.

## Consequências

- Uma permissão revogada, ou uma sessão encerrada em outro lugar, pode valer por até 60 s. Permissões concedidas valem na hora.
- Mesmo fora do cache, uma sessão já encerrada pode ser aceita por cerca de 300 ms, até o Supabase responder à confirmação. O logout feito neste servidor vale na hora.
- Uma edição feita direto no Supabase, inclusive remover um colaborador, só aparece depois da primeira leitura: ela ainda mostra os dados antigos e dispara a atualização.
- As playlists e permissões de todos ficam na memória do servidor web, lidas com `SUPABASE_SECRET_KEY`. Sem a chave, ou acima do limite de linhas por resposta da API do Supabase (1000 por padrão), as leituras voltam a ir ao banco.
- Os caches ficam na memória do processo web. Com mais de uma instância, alterar uma playlist em uma só limpa o cache dela.
- Uma música de playlist entra na fila sem consultar o YouTube. Se o vídeo não existir mais, a falha aparece ao abrir o áudio, não ao enviar o comando.
- O middleware usa o runtime Node.js para compartilhar o cache com as rotas.

## Medir de novo

```bash
node scripts/latency-benchmark/run.mjs --idle
# Comparar com outro checkout, com as dependências instaladas:
node scripts/latency-benchmark/run.mjs --root ../outro-checkout --rtt 100
```

O servidor é aquecido com 30 páginas antes das medidas, nas duas versões. Use `--jwt hs256` para simular um projeto com o segredo legado. As medidas no navegador foram feitas à parte, com Chromium headless.
