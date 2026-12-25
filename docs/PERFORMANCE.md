# Desempenho: dashboard, bot e Supabase

## O que era lento

Cada comando do dashboard esperava três consultas em série ao Supabase (sessão, acesso à plataforma e permissão na guild) antes de chegar ao bot, e mais uma (auditoria) antes de responder. O bot em si aplica um comando em poucos milissegundos.

## Resultados

Medianas com `scripts/latency-benchmark` em build de produção. O Supabase é simulado com 40 ms por ida e volta, a API REST do Discord com 120 ms e os metadados do YouTube com 900 ms. A API do bot, a fila e o servidor web são os reais.

| Medida | Antes | Depois | Ganho |
| --- | ---: | ---: | ---: |
| Comando até ser aplicado pelo bot | 131 ms | 2,4 ms | 55x |
| Primeiro comando depois do login | 131 ms | 4,0 ms | 33x |
| Comando após 75 s parado, com o dashboard aberto (1 amostra) | 149 ms | 12,4 ms | 12x |
| Clique no navegador até ser aplicado pelo bot | 135 ms | 7 a 12 ms | 11x a 18x |
| Música de playlist até entrar na fila | 1031 ms | 4,1 ms | 252x |
| Link colado há mais de 1 s até entrar na fila | 1033 ms | 5,4 ms | 191x |
| Link inédito, enviado na hora | 1031 ms | 904 ms | 1,1x |

Dados do Supabase no dashboard. "Sessão nova" é a primeira requisição depois do login, sem nada em cache para aquele token. ES256 e HS256 são os dois tipos de assinatura de sessão do Supabase:

| Medida | Antes | Sessão nova, ES256 | Ganho | Sessão nova, HS256 | Ganho | Sessão em cache |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Guilds | 131 ms | 4,6 ms | 29x | 4,5 ms | 29x | 2,6 ms |
| Canais de voz | 251 ms | 4,8 ms | 52x | 4,5 ms | 56x | 2,8 ms |
| Lista de playlists | 129 ms | 3,4 ms | 38x | 3,2 ms | 40x | 1,8 ms |
| Primeiras 25 faixas da playlist | 172 ms | 3,6 ms | 48x | 3,5 ms | 49x | 2,1 ms |
| Página de faixas nunca lida antes | 172 ms | 3,4 ms | 51x | 3,5 ms | 49x | |
| Busca de faixas nunca feita antes | 172 ms | 3,2 ms | 54x | 3,5 ms | 49x | |
| HTML do dashboard | 226 ms | 18,3 ms | 12x | 17,5 ms | 13x | 16,7 ms |
| Dashboard com guilds e playlists | 358 ms | 17,8 ms | 20x | 17,3 ms | 21x | 14,4 ms |
| Dados prontos no navegador | 627 ms | 22 ms | 28x | | | |

Cada valor é a mediana de três execuções, alternadas entre as duas versões. A pior execução do HTML em sessão nova levou 21 ms (11x).

### Soundpad

Medido em outra máquina, contra a `main` com o soundpad. "Só acesso em memória" é a `main` com as mudanças acima, antes das do soundpad. Sons de 0,5 s; medianas de três execuções alternadas, em sessões que passaram pelo login:

| Medida | `main` | Só acesso em memória | Depois | Ganho |
| --- | ---: | ---: | ---: | ---: |
| Som já tocado, até começar no bot | 189 ms | 57 ms | 11,4 ms | 17x |
| Primeira vez de um som, soundpad aberto há 1,2 s | 236 ms | 102 ms | 11,3 ms | 21x |
| Volume, da requisição até o bot | 143 ms | 2,7 ms | 2,5 ms | 57x |
| Lista de sons | 186 ms | 52 ms | 3,0 ms | 62x |
| Primeira lista da guild depois de iniciar o servidor | 193 ms | 54 ms | 58 ms | 3,4x |

No volume, o navegador também esperava 200 ms sem movimento antes de enviar. Essa espera não está na tabela e não existe mais. Na mesma máquina, um comando comum leva 143 ms na `main` e 1,3 ms aqui.

As tabelas anteriores foram medidas quando o benchmark comparava relógios de processos diferentes, o que podia errar cerca de 1 ms. Hoje ele usa um relógio monotônico comum aos dois.

O que não chega a 10x:

- **Primeira lista de sons de uma guild depois de iniciar o servidor**: espera uma ida ao Supabase. As seguintes vêm da memória.

- **Primeira página depois de iniciar o servidor**: 370 → 45 a 57 ms, de 6,5x a 8x. O servidor se aquece sozinho ao iniciar, e o resto é compilação do código da própria página. Uma visita durante o aquecimento, que dura cerca de 1 s, leva cerca de 80 ms.
- **Playlists desenhadas na tela**: 627 → 73 ms, 8,6x (72 aberturas de cada versão, depois de passar pela página de login e contando até o quadro terminar). Os dados chegam em 22 ms; o resto é o navegador calculando estilos e desenhando a página. Bloquear todo o JavaScript não reduz esse tempo, então 10x (63 ms) exigiria uma página mais simples. Na primeira visita, sem CSS em cache: 647 → 78 ms.
- **Sessões HS256 abertas antes de o servidor reiniciar, sem `SUPABASE_JWT_SECRET`**: a primeira leitura espera uma ida ao Supabase, cerca de 47 ms (62 ms no HTML). Com a variável definida, cai para cerca de 3 ms (21 ms no HTML), 11x ou mais. Com chaves de assinatura assimétricas ela não é necessária; a troca é feita em *JWT Signing Keys*, no painel do Supabase.
- **Playlists que não cabem na memória** (mais de 20 mil faixas em uma só): cada leitura vai ao banco.

O ganho cresce com a distância até o Supabase, porque esses caminhos não dependem dela. As medidas terminam quando o bot aplica o comando. O início do áudio de uma música nova ainda depende do `yt-dlp`, que não foi alterado.

## Como funciona

- **Acesso em cache** (`apps/web/src/lib/auth/access.ts`): sessão, acesso à plataforma e permissões são lidos em paralelo e guardados por token durante até 60 s. Requisições simultâneas compartilham a mesma leitura.
- **Sessão nova sem espera** (`apps/web/src/lib/auth/directory.ts`): o servidor mantém em memória as chaves públicas de assinatura, os usuários autorizados e as permissões, atualizados a cada 40 s. O token é aceito pela assinatura, ou porque este servidor o recebeu do Supabase no login ou na renovação, e o Supabase confirma a sessão logo depois. Um token recusado, ou que fez logout, nunca mais é aceito sem consulta. Toda negação vem do Supabase.
- **Cache sempre quente**: enquanto o dashboard está aberto, o stream de eventos renova o acesso a cada 40 s. Se o acesso foi revogado, o stream é encerrado.
- **Auditoria depois da resposta**: o registro usa `after()`. Um gesto no controle de volume gera uma linha por segundo, no máximo.
- **Servidor aquecido** (`apps/web/src/lib/warm-up.ts`): em produção, o servidor pede algumas páginas públicas a si mesmo ao iniciar.
- **Playlists** (`apps/web/src/lib/playlists/queries.ts`): a lista e todas as faixas são carregadas ao iniciar o servidor (até 20 mil faixas; acima disso, cada playlist é carregada na primeira leitura). Páginas e buscas são resolvidas na memória. O acesso é conferido no código por dono e colaborador, com as mesmas regras do banco. Toda alteração feita pelo dashboard recarrega o que mudou, e leituras com mais de 30 s são atualizadas em segundo plano. Uma playlist fora da memória é lida com as políticas do banco. O navegador mostra o que já tem, atualiza em segundo plano e carrega as faixas quando o ponteiro chega à playlist.
- **Soundpad** (`apps/web/src/lib/soundpad/catalog.server.ts`): a lista de cada guild fica em memória e é recarregada a cada som criado, editado ou removido pelo dashboard. Abrir o soundpad baixa os sons da guild em segundo plano, até o limite de 32 MB, e um som recém-enviado já fica em memória. O volume é enviado no primeiro movimento e depois a cada 80 ms.
- **Servidores novos**: a página não espera o Discord. Se o bot está em um servidor sem permissão registrada para o usuário, o navegador pede a sincronização em segundo plano. Uma busca sem resultado vale por 60 s para os mesmos servidores.
- **Página inicial**: guilds e playlists já vêm no HTML. A fila vem do primeiro evento do stream. Os `loading.tsx` foram removidos porque o React segura o conteúdo por até 300 ms depois de mostrar o loader; `NavigationLoader` continua cobrindo a navegação entre páginas.
- **Comandos do Discord**: a interface mostra o resultado esperado na hora, envia os comandos em ordem e volta ao estado do bot se um deles falhar.
- **Bot**: canais vêm do cache do gateway. Metadados de vídeos ficam em cache por 1 h, `POST /commands/prefetch` os carrega ao colar um link, e músicas de playlist usam os dados já salvos.

## Consequências

- Uma permissão revogada, ou uma sessão encerrada em outro lugar, pode valer por até 60 s. Permissões concedidas valem na hora.
- Mesmo fora do cache, uma sessão já encerrada pode ser aceita por cerca de 300 ms, até o Supabase responder à confirmação. O logout feito neste servidor vale na hora.
- Uma edição feita direto no Supabase, inclusive remover um colaborador, só aparece depois da primeira leitura: ela ainda mostra os dados antigos e dispara a atualização.
- Um som apagado direto no Supabase ainda pode tocar enquanto a lista tiver menos de 30 s, e uma vez depois disso, na leitura que dispara a atualização. A remoção pelo dashboard vale na hora.
- Abrir o soundpad depois de iniciar o servidor baixa até 32 MB do Storage por processo, mesmo que os sons não sejam tocados.
- As playlists e permissões de todos ficam na memória do servidor web, lidas com `SUPABASE_SECRET_KEY`. Sem a chave, ou com mais usuários, permissões ou playlists do que o limite de linhas por resposta da API do Supabase (1000 por padrão), as leituras voltam a ir ao banco.
- Abrir uma playlist depois de 30 s lê todas as faixas dela em segundo plano, não só a página exibida. Isso gasta mais tráfego do Supabase em playlists longas.
- Os caches ficam na memória do processo web. Com mais de uma instância, alterar uma playlist em uma só limpa o cache dela.
- Uma música de playlist entra na fila sem consultar o YouTube. Se o vídeo não existir mais, a falha aparece ao abrir o áudio, não ao enviar o comando.
- O middleware usa o runtime Node.js para compartilhar o cache com as rotas.

## Testado e descartado

- `inlineCss` do Next.js: o HTML fica cerca de 10 ms mais lento, sem ganho visível no navegador.
- `node --no-lazy`: a primeira página depois de iniciar cai de cerca de 46 para 42 ms, com 50 MB a mais de memória o tempo todo.
- `content-visibility: auto` nos cartões de playlist: a tela piora de 73 para 123 ms, porque o conteúdo só aparece no quadro seguinte.
- Guardar a lista de guilds do bot e enviar menos traduções ao navegador: sem diferença mensurável.
- Aquecer o dashboard com uma sessão fictícia ao iniciar: exigiria um atalho na autenticação.

## Medir de novo

```bash
node scripts/latency-benchmark/run.mjs --idle --login
# Comparar com outro checkout, com as dependências instaladas:
node scripts/latency-benchmark/run.mjs --root ../outro-checkout --rtt 100
```

O servidor é aquecido com 30 páginas antes das medidas, nas duas versões. Com `--login`, cada sessão nova passa pelo login; sem ele, o servidor recebe uma sessão que nunca viu, como depois de reiniciar. Use `--jwt hs256` para simular um projeto com o segredo legado, ou `--jwt hs256-secret` para o mesmo projeto com `SUPABASE_JWT_SECRET`. As medidas no navegador foram feitas à parte, com Chromium headless.
