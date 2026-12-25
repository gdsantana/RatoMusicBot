# Plano do Soundpad

Issue: #41. Revisado em 2026-12-24, depois da entrega do mixer (#49).

## Objetivo

Reproduzir efeitos sonoros no canal de voz do Discord, com ou sem música, sem interromper a fila, trocar a faixa atual ou alterar o loop.

O soundpad é uma funcionalidade do dashboard. Todas as guilds têm os sons padrão. Cada uma tem também seus sons customizados, enviados por seus membros e salvos no Supabase.

## Estado das fases

| Fase | Entrega | Estado |
|---|---|---|
| 1 | Motor de mixagem dos efeitos | Implementada |
| 2 | Tabela e bucket no Supabase, sons padrão e rotas de disparo | Implementada |
| 3 | Diálogo no dashboard | Implementada |
| 4 | Envio, edição e remoção de sons customizados | Implementada |
| 5 | Importação de um trecho do YouTube | Implementada |
| 6 | Efeitos sem música e entrada no canal | Implementada |

## Responsabilidades

```text
Dashboard -> rota web (sessão, permissão, cooldown) -> busca o som -> bot (mixa e toca)
                                                          |
                                         Supabase: tabela + bucket privado
```

- **Web:** autentica, autoriza, guarda e lê os sons, e aplica o cooldown.
- **Bot:** recebe o áudio já decodificado e o mixa. Não conhece o catálogo e não recebe credenciais do Supabase.

## Decisões

| Tema | Decisão |
|---|---|
| Mixagem | Reutilizar `MixerSession`, que já atende a fila normal e o mixer. Não criar outra sessão de áudio. |
| Formato | WAV PCM `s16le`, 48 kHz, estéreo no armazenamento. O bot recebe só o PCM, sem o cabeçalho. |
| YouTube | O bot baixa e corta o trecho, porque já tem o `yt-dlp`. O web salva o resultado como qualquer outro som. |
| Decodificação | O navegador converte o arquivo enviado. Nem o web nem o bot precisam de FFmpeg. |
| Sons customizados | Metadados em `public.soundpad_sounds` e áudio no bucket privado `soundpad`. |
| Sons padrão | Arquivos em `apps/web/assets/soundpad/`, com catálogo no código. Não ocupam a tabela nem o bucket. |
| Comando no Discord | Fora do escopo. Um futuro `/sound` exigiria dar ao bot acesso ao catálogo. |
| Efeito sem música | Toca por um `AudioPlayer` próprio do soundpad. Vale também com a música pausada ou carregando. |
| Bot fora do canal | Entra no canal selecionado no dashboard e toca depois de conectado. Se já estiver em um canal, toca nele. |
| Fim da música | O efeito em curso é cortado. Efeitos nunca atrasam a próxima faixa. |
| Playback no navegador | Fora da v1. O soundpad aparece somente no modo Discord. |

## Limites

| Limite | Valor |
|---|---|
| Efeitos simultâneos por guild | 3 |
| Duração por efeito | 10 s, cerca de 1,9 MB |
| Ganho por som | 0 a 1 |
| Volume do soundpad | 0 a 100, padrão 100 |
| Redução da música durante efeitos | 70% do volume, com transição gradual |
| Cooldown por usuário | 500 ms, valor inicial |
| Sons customizados por guild | 50, valor inicial, cerca de 95 MB no total |
| Tamanho do WAV | 2 MiB, no bucket e nas rotas |
| Trecho do YouTube | 0,5 a 10 s, com início nos primeiros 10 minutos do vídeo |
| Importações do YouTube simultâneas | 2 por bot, para não ocupar os downloads das músicas |
| Tempo máximo de uma importação | 50 s |
| Arquivo original escolhido pelo usuário | 5 MB, para não esgotar a memória do navegador ao decodificar |

## Permissões

| Ação | Permissão |
|---|---|
| Ver os sons | `read_queue` |
| Disparar e ajustar o volume | `control_player` |
| Enviar, e editar ou remover os próprios sons | `read_queue` |
| Editar e remover sons de outras pessoas | `manage_soundpad` (nova) |

`manage_soundpad` fica em `apps/web/src/lib/auth/permissions.ts` e é concedida somente a `owner` e `admin`. Controlar o player não a inclui. Ela usa a coluna `role`, então não exige coluna nova. Novos membros entram como `viewer`, sem `control_player`, e só disparam sons depois de receber essa permissão. Mesmo assim, já podem enviar sons. O autor de cada som fica em `created_by`.

## Armazenamento no Supabase

O arquivo fica no bucket. A tabela guarda os dados do som e o caminho do arquivo:

```text
public.soundpad_sounds                    bucket "soundpad" (privado)
  id            7f3c...                     123456789/
  guild_id      123456789                     7f3c....wav
  name          Buzina
  storage_path  123456789/7f3c....wav  ->
```

Definido em `supabase/migrations/0005_soundpad.sql`:

```sql
create table public.soundpad_sounds (
  id uuid primary key default gen_random_uuid(),
  guild_id text not null references public.discord_guilds(guild_id) on delete cascade,
  name text not null check (char_length(trim(name)) between 1 and 40),
  category text not null check (char_length(trim(category)) between 1 and 30),
  gain real not null default 1 check (gain between 0 and 1),
  duration_ms integer not null check (duration_ms between 1 and 10000),
  size_bytes integer not null check (size_bytes between 1 and 2097152),
  storage_path text not null unique,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index soundpad_sounds_guild_name_idx
  on public.soundpad_sounds (guild_id, lower(name));

alter table public.soundpad_sounds enable row level security;
revoke all on public.soundpad_sounds from public, anon, authenticated;
grant select on public.soundpad_sounds to authenticated;
grant select, insert, update, delete on public.soundpad_sounds to service_role;

create policy "Guild listeners can read soundpad sounds"
on public.soundpad_sounds
for select to authenticated
using (
  exists (
    select 1
    from public.guild_memberships gm
    where gm.guild_id = soundpad_sounds.guild_id
      and gm.user_id = (select auth.uid())
      and (gm.can_read_queue or gm.can_control_player or gm.role in ('owner', 'admin'))
  )
);

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('soundpad', 'soundpad', false, 2097152, array['audio/wav'])
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;
```

- O bucket não recebe políticas em `storage.objects`. Assim, o navegador não lê nem grava nele diretamente.
- Só o servidor web acessa os arquivos, com `createSupabaseAdminClient()`, depois de `requireGuildPermission()`. A chave `SUPABASE_SECRET_KEY` já existe no web. Ela ignora o RLS, então toda consulta feita com ela deve filtrar por `guild_id`.
- O caminho é sempre `<guild_id>/<sound_id>.wav`, gerado no servidor. O nome do arquivo original não é usado.
- O áudio de um som não muda. Trocar o áudio significa remover o som e enviar outro, o que mantém o cache por ID sempre válido.
- Apagar uma guild remove as linhas da tabela, mas não os arquivos do bucket. Quem fizer essa remoção deve limpar a pasta da guild pela API de Storage.

## Fase 1: motor

```text
YouTube -> demuxer/decoder Opus -> PCM por track --(volume x redução)--+
                                                                        +-> limiter -> Opus -> AudioPlayer
SoundpadChannel -> PCM por efeito --(ganho x volume do soundpad)-------+
```

- `apps/bot/src/music/mixer/soundpad-channel.ts` guarda os efeitos ativos e o volume, e avisa quando algo muda.
- O canal pertence à `GuildQueue`, não à sessão. Cada música cria uma `MixerSession`, e o volume precisa sobreviver a essa troca. Ele fica em memória e volta a 100 quando o bot desconecta.
- `GuildQueue.playEffect(soundId, pcm, gain)` devolve o ID do efeito, ou `SOUNDPAD_BUSY` ou `EFFECT_LIMIT`. O método não toca em fila, faixa atual ou loop.
- A música é reduzida enquanto houver efeito audível. O volume exibido de cada track não muda.
- O snapshot de playback traz `soundpad: { volume, activeEffects: [{ id, soundId }] }`. Ele é publicado por SSE no disparo, no término e na mudança de volume.

## Fase 2: sons e disparo

Supabase e web:

- Criar a migração `0005_soundpad.sql` e publicá-la também como arquivo da release, porque o updater não altera o banco. Sem ela, o catálogo mostra só os sons padrão.
- Incluir a 0005 no `setup.sql` das novas instalações. O workflow `release-please.yml` monta esse arquivo. Atualizar também `HOMELAB_RELEASES.md` e `SUPABASE_DISCORD_OAUTH_SETUP.md`.
- Criar um leitor de WAV no web que aceite somente PCM 48 kHz, estéreo, 16 bits e até 10 s, e devolva o PCM. A fase 4 usa o mesmo leitor.
- Adicionar os sons padrão e seu catálogo tipado. Os atuais são originais, gerados por `apps/web/scripts/generate-default-sounds.mjs`. Ao trocar algum, confirmar que a licença permite redistribuição e registrá-la no catálogo.
- Copiar `apps/web/assets` no estágio final do `apps/web/Dockerfile`, como já ocorre com `messages`.
- Manter os sons usados em um cache em memória limitado por bytes, para não baixar do Supabase a cada disparo.

Rotas no web:

| Rota | Uso |
|---|---|
| `GET /api/bot/guilds/[guildId]/soundpad` | Listar sons padrão e customizados |
| `POST /api/bot/guilds/[guildId]/soundpad/play` | Disparar por `soundId` |
| `POST /api/bot/guilds/[guildId]/soundpad/volume` | Ajustar o volume |

Fluxo do disparo:

1. Conferir `control_player` e o cooldown do usuário autenticado.
2. Procurar o `soundId` nos sons padrão ou na tabela, sempre com o `guild_id` da rota. Um som removido ou de outra guild devolve 404, mesmo que esteja no cache.
3. Obter o áudio do cache ou do bucket.
4. Enviar o PCM ao bot e devolver o resultado.

Rotas no bot, protegidas por `BOT_API_TOKEN`:

| Rota | Entrada |
|---|---|
| `POST /guilds/:guildId/soundpad/play` | PCM em `application/octet-stream`, com `soundId`, `gain` e `voiceChannelId` (opcional) na query |
| `POST /guilds/:guildId/soundpad/volume` | JSON com `volume` |

- Registrar um parser de `application/octet-stream` e definir `bodyLimit` de 2 MiB na rota de disparo. O padrão do Fastify é 1 MiB e recusaria um som de 10 s.
- Traduzir `SOUNDPAD_BUSY` e `EFFECT_LIMIT` em respostas 409.

## Fase 3: dashboard

Um botão no canto inferior esquerdo do dashboard, acima do player, abre no mesmo lugar um diálogo não modal com os sons da guild. O resto do dashboard continua utilizável. O diálogo deve permitir:

- buscar e filtrar sons por categoria;
- disparar um efeito e ver quais estão tocando;
- ajustar o volume do soundpad sem alterar o das tracks.

Os efeitos ativos chegam pelo snapshot. O catálogo é carregado na primeira abertura e fica em memória no navegador, por guild. Ele só é buscado de novo ao recarregar a página, depois de uma alteração feita ali ou quando um som não existe mais. Sons adicionados por outras pessoas aparecem ao recarregar a página. Fechar o diálogo não para um efeito já disparado.

- Adicionar um componente `Dialog` com `radix-ui`. Hoje só existe `AlertDialog`.
- Criar um componente próprio para o soundpad, em vez de ampliar `dashboard-control-panel.tsx`.
- Ler o campo `soundpad` do snapshot em `parsePlaybackSnapshot`, aceitando a ausência dele durante um deploy parcial.
- Desabilitar os disparos com explicação quando faltar permissão, ou quando o bot estiver fora do canal e nenhum canal estiver selecionado.
- Traduzir os textos em `pt`, `en` e `es`.

## Fase 4: sons customizados

O formulário recebe nome, categoria e arquivo, e informa os limites antes do envio. Ele mostra o progresso, bloqueia envios repetidos e informa sucesso ou erro. Editar e remover ficam no mesmo diálogo, visíveis só nos sons que o usuário pode mudar.

| Rota no web | Uso |
|---|---|
| `POST /api/bot/guilds/[guildId]/soundpad/sounds` | Enviar um som |
| `PATCH /api/bot/guilds/[guildId]/soundpad/sounds/[soundId]` | Editar nome, categoria e ganho |
| `DELETE /api/bot/guilds/[guildId]/soundpad/sounds/[soundId]` | Remover |

Envio:

1. O navegador limita o tamanho do arquivo original, recusa mais de 10 s, converte com `OfflineAudioContext.decodeAudioData` a 48 kHz e gera o WAV.
2. A rota confere `read_queue` e limita o corpo da requisição antes de carregá-lo na memória.
3. O servidor valida o WAV de novo e calcula duração e tamanho a partir do conteúdo. A conversão no navegador não é uma barreira de segurança.
4. O servidor confere a cota, gera o ID, refaz o WAV só com as amostras e grava o arquivo no bucket. Metadados do original não são guardados.
5. O servidor insere a linha na tabela. Se a inserção falhar, ele desfaz as duas partes. O arquivo só é apagado quando a linha com certeza não existe, para nunca sobrar um som listado que não toca.

Remoção: apagar primeiro a linha e depois o arquivo. Se a segunda etapa falhar, sobra um arquivo sem uso, que deve ser registrado no log, mas o som some do catálogo.

- Usar `XMLHttpRequest` se o progresso precisar ser real, já que `fetch` não informa progresso de envio.
- Dois envios simultâneos podem passar um pouco da cota. Isso é aceitável para um limite de uso.
- Registrar envio, edição e remoção em `command_audit_logs`.

## Fase 5: trecho do YouTube

O formulário permite escolher entre arquivo e YouTube. No segundo caso, recebe link, início e duração. Links com `t=` preenchem o início.

```text
Dashboard -> POST .../soundpad/sounds/youtube -> bot: POST /soundpad/youtube-clip -> PCM do trecho
                        |
                        +-> monta o WAV e salva no Supabase, como na fase 4
```

- A rota web exige `read_queue` e confere nome e cota antes do download.
- O web envia só o ID do vídeo, o início e a duração. O bot valida os três de novo e nunca recebe uma URL.
- O bot usa o mesmo download das músicas, inclusive a alternativa com PO Token, e o encerra assim que tem o trecho.
- O YouTube às vezes responde 403 sem motivo aparente. Nesse caso, o bot tenta até 5 vezes dentro do tempo máximo.
- Os pacotes Opus anteriores ao trecho são contados e descartados sem decodificar. A decodificação é dividida para não atrasar a música em curso.
- Se o vídeo acabar antes, o som fica mais curto. Uma falha no meio do download nunca salva um som incompleto.
- Depois de salvo, o som não depende mais do YouTube. O link de origem não é guardado.
- Os termos do YouTube restringem copiar conteúdo sem autorização. O formulário avisa quem importa.

## Fase 6: efeitos sem música

Uma conexão de voz envia o áudio de um player por vez. O soundpad tem o próprio player (`soundpad-player.ts`), que assume a conexão quando a música não está saindo.

- Quando a música começa ou é retomada, ela recupera a conexão. Os efeitos em curso continuam, agora mixados com ela.
- O player da música nunca é usado para um efeito sozinho. Assim, o fim do efeito não avança a fila nem cancela uma faixa que está carregando, e a pausa mantém a posição.
- O estado publicado continua `idle` ou `paused`. Só `soundpad.activeEffects` muda.
- `soundpad-service.ts` valida o áudio, conecta se preciso e espera até 10 s pela conexão. Se falhar, o bot não fica no canal.
- Cada efeito reinicia a contagem de 5 minutos de inatividade, depois da qual o bot sai do canal.
- `SOUNDPAD_BUSY` cobre o instante entre duas faixas e a reconexão com o Discord.

## Validação

Automática, em `apps/bot/test`, executada pelo CI com `node --import tsx --test test/*.test.cjs`:

- Fase 1, em `soundpad.test.cjs`: mixagem simultânea, redução da música, volume independente, limite, fim da música com disparos repetidos, volume mantido entre faixas e publicação do estado.
- Fase 2, no bot: rotas protegidas, limite de tamanho, PCM inválido e respostas 409.
- Fase 6, em `soundpad.test.cjs`, com o player real e uma conexão simulada: efeito sem música, durante o carregamento e a pausa, passagem para a música, entrada no canal e falha de conexão.
- Fase 5, em `youtube-clip.test.cjs`: posição e duração do corte, fim do vídeo, falhas, tempo máximo e limite de importações.
- Fases 2, 4 e 5, no web: leitor de WAV, cooldown, permissões, cota, isolamento entre guilds e limpeza do arquivo quando a inserção falha. Ficam em `apps/web/test` e também rodam no CI.

Manual, em um canal do Discord e em um projeto Supabase de teste:

- O efeito é ouvido junto com a música, sem cortes ou distorção.
- A redução e a volta da música soam naturais.
- `skip`, `stop` e queda de conexão durante um efeito não afetam a faixa seguinte.
- Um som enviado aparece na tabela e no bucket, toca no canal e some dos dois ao ser removido.
- Um usuário sem vínculo com a guild não consegue ler a tabela nem os arquivos.

## Alternativas descartadas

- **Segundo `AudioPlayer` ao mesmo tempo que a música:** a conexão de voz usa um player por vez e não mistura as saídas.
- **Interromper a música:** não atende ao requisito de reprodução simultânea.
- **Filtro `amix` do FFmpeg:** inserir efeitos exigiria refazer o grafo de filtros, com risco de cortes na música.
- **FFmpeg para os envios:** aumentaria a imagem e colocaria a decodificação de arquivos de usuários no servidor.
- **Áudio dentro da tabela:** deixaria o banco e seus backups maiores. O bucket é feito para arquivos e já limita tamanho e tipo.
- **Volume Docker no bot:** prenderia os sons ao servidor e exigiria backup próprio.
- **Bot lendo o Supabase:** exigiria dar a ele uma chave com acesso amplo ao banco.
