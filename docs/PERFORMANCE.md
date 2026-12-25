# Desempenho: dashboard, bot e Supabase

## O que era lento

Cada comando do dashboard esperava três consultas em série ao Supabase (sessão, acesso à plataforma e permissão na guild) antes de chegar ao bot, e mais uma (auditoria) antes de responder. O bot em si aplica um comando em poucos milissegundos.

## Resultados

Medianas com `scripts/latency-benchmark` em build de produção. O Supabase é simulado com 40 ms por ida e volta, a API REST do Discord com 120 ms e os metadados do YouTube com 900 ms. A API do bot, a fila e o servidor web são os reais.

| Medida | Antes | Depois | Ganho |
| --- | ---: | ---: | ---: |
| Comando até ser aplicado pelo bot | 135 ms | 2,6 ms | 52x |
| Primeiro comando de uma sessão nova | 135 ms | 3,2 ms | 42x |
| Comando após 75 s parado, com o dashboard aberto | 149 ms | 12,4 ms | 12x |
| Clique no navegador até ser aplicado pelo bot | 135 ms | 9,2 a 12 ms | 11x a 15x |
| Música de playlist até entrar na fila | 1035 ms | 5,3 ms | 195x |
| Link colado há mais de 1 s até entrar na fila | 1035 ms | 6,0 ms | 173x |
| Link inédito, enviado na hora | 1036 ms | 905 ms | 1,1x |

Dados do Supabase no dashboard. "Sessão nova" é o primeiro acesso de uma conta que já existe, sem nada em cache para aquele token:

| Medida | Antes | Sessão nova | Ganho | Sessão em cache | Ganho |
| --- | ---: | ---: | ---: | ---: | ---: |
| Guilds | 134 ms | 3,6 ms | 37x | 2,6 ms | 52x |
| Canais de voz | 255 ms | 3,7 ms | 69x | 4,2 ms | 61x |
| Lista de playlists | 132 ms | 3,7 ms | 36x | 2,1 ms | 63x |
| Primeiras 25 faixas da playlist | 175 ms | 3,1 ms | 57x | 2,1 ms | 83x |
| Página de faixas nunca lida antes | 174 ms | 2,7 ms | 65x | | |
| Busca de faixas nunca feita antes | 174 ms | 2,7 ms | 65x | | |
| HTML do dashboard | 238 ms | 21,6 ms | 11x | 20,3 ms | 11x |
| Dashboard com guilds e playlists | 367 ms | 21,8 ms | 17x | 18,0 ms | 20x |

Cada valor é a mediana de três execuções, alternadas entre as duas versões. O HTML varia: 26,2, 21,5 e 21,6 ms em sessão nova. Esse tempo é a renderização da página, porque ela não espera mais o Supabase.

O que não chega a 10x:

- **Projetos que ainda assinam sessões com o segredo legado (HS256)**: a primeira leitura de uma sessão nova espera uma ida ao Supabase, cerca de 48 ms (70 ms no HTML). Com chaves de assinatura assimétricas valem os números da tabela. A troca é feita em *JWT Signing Keys*, no painel do Supabase.
- **Primeira página depois de iniciar o servidor**: 391 → 108 ms, 3,6x.
- **Playlists visíveis no navegador**, com o tempo do JavaScript da página: 671 → cerca de 92 ms, 7x.
- **Playlists que não cabem na memória** (mais de 20 mil faixas em uma só): cada leitura vai ao banco.

O ganho cresce com a distância até o Supabase, porque esses caminhos não dependem dela. As medidas terminam quando o bot aplica o comando. O início do áudio de uma música nova ainda depende do `yt-dlp`, que não foi alterado.

## Como funciona

- **Acesso em cache** (`apps/web/src/lib/auth/access.ts`): sessão, acesso à plataforma e permissões são lidos em paralelo e guardados por token durante até 60 s. Requisições simultâneas compartilham a mesma leitura.
- **Sessão nova sem espera** (`apps/web/src/lib/auth/directory.ts`): o servidor mantém em memória as chaves públicas de assinatura, os usuários autorizados e as permissões, atualizados a cada 40 s. O token é verificado pela assinatura e o Supabase confirma a sessão logo depois. Um token recusado, ou que fez logout, nunca mais é aceito só pela assinatura. Toda negação vem do Supabase.
- **Cache sempre quente**: enquanto o dashboard está aberto, o stream de eventos renova o acesso a cada 40 s. Se o acesso foi revogado, o stream é encerrado.
- **Auditoria depois da resposta**: o registro usa `after()`. Um gesto no controle de volume gera uma linha por segundo, no máximo.
- **Playlists** (`apps/web/src/lib/playlists/queries.ts`): a lista e todas as faixas são carregadas ao iniciar o servidor (até 20 mil faixas; acima disso, cada playlist é carregada na primeira leitura). Páginas e buscas são resolvidas na memória. O acesso é conferido no código por dono e colaborador, com as mesmas regras do banco. Toda alteração feita pelo dashboard recarrega o que mudou, e leituras com mais de 30 s são atualizadas em segundo plano. Uma playlist fora da memória é lida com as políticas do banco. O navegador mostra o que já tem, atualiza em segundo plano e carrega as faixas quando o ponteiro chega à playlist.
- **Página inicial**: guilds e playlists já vêm no HTML. A fila vem do primeiro evento do stream. Os `loading.tsx` foram removidos porque o React segura o conteúdo por até 300 ms depois de mostrar o loader; `NavigationLoader` continua cobrindo a navegação entre páginas.
- **Comandos do Discord**: a interface mostra o resultado esperado na hora, envia os comandos em ordem e volta ao estado do bot se um deles falhar.
- **Bot**: canais vêm do cache do gateway. Metadados de vídeos ficam em cache por 1 h, `POST /commands/prefetch` os carrega ao colar um link, e músicas de playlist usam os dados já salvos.

## Consequências

- Uma permissão revogada, ou uma sessão encerrada em outro lugar, pode valer por até 60 s. Permissões concedidas valem na hora.
- Mesmo fora do cache, uma sessão já encerrada pode ser aceita por cerca de 300 ms, até o Supabase responder à confirmação. O logout feito neste servidor vale na hora.
- Uma edição feita direto no Supabase, inclusive remover um colaborador, só aparece depois da primeira leitura: ela ainda mostra os dados antigos e dispara a atualização.
- As playlists e permissões de todos ficam na memória do servidor web, lidas com `SUPABASE_SECRET_KEY`. Sem a chave, ou com mais usuários, permissões ou playlists do que o limite de linhas por resposta da API do Supabase (1000 por padrão), as leituras voltam a ir ao banco.
- Abrir uma playlist depois de 30 s lê todas as faixas dela em segundo plano, não só a página exibida. Isso gasta mais tráfego do Supabase em playlists longas.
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
