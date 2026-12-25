# Releases e atualização do homelab

1. Cada push em `main`, inclusive por merge, dispara o workflow. Após as verificações, o Release Please abre ou atualiza um único PR de versão. Deixe esse PR aberto para acumular vários `fix:` e `feat:`. Com squash, preserve o prefixo no commit final.
2. Quando quiser publicar o conjunto, faça merge do PR de versão. O Release Please cria a tag e a GitHub Release. Só então o job **Publish Docker images** publica bot e web no GHCR usando o código da tag.
3. O workflow anexa `rato-compose.yml` à release após publicar as duas imagens. O homelab baixa as imagens sem receber conexões do GitHub.

Em **Settings → Actions → General → Workflow permissions**, habilite **Allow GitHub Actions to create and approve pull requests**. O workflow usa essa permissão para criar o PR e deixa o merge para o mantenedor. Se a criação do PR falhar por falta de permissão, corrija a configuração e reexecute o job que falhou.

Se a publicação das imagens falhar, execute o workflow **Release and publish images** manualmente, informando a tag da release. Uma release que já tenha `rato-compose.yml` não é republicada. O `GITHUB_TOKEN` padrão não dispara workflows para o PR de release; se regras de proteção exigirem essas verificações, configure uma GitHub App com permissões mínimas para o Release Please.

## Instalação nova

O guia interativo fica em `/pt/docs`. Para migrar containers existentes, siga a seção seguinte. Em uma máquina Linux nova, use Bash, Docker Engine com Compose v2 que suporte `up --wait --wait-timeout`, OpenSSL e flock. Reserve as portas 3000 e 5000. Exponha apenas o painel por HTTPS.

1. Crie um projeto no [Supabase](https://supabase.com/dashboard). No SQL Editor, execute o [setup.sql](https://github.com/gdsantana/RatoMusicBot/releases/latest/download/setup.sql) da release **uma única vez em um projeto vazio**. Pelo checkout, use os arquivos de `supabase/migrations` 0001, 0002, 0003 e 0005, nessa ordem. A migração 0004 atende a instalações antigas com logs no banco.
2. Crie uma aplicação exclusiva no [Discord](https://discord.com/developers/applications), copie o Application ID e gere o token em Bot. Em Installation → Guild Install, selecione `bot` e `applications.commands` com View Channels, Send Messages, Connect e Speak. Use o Install Link para adicionar o bot ao servidor.
3. [Configure o login Discord](SUPABASE_DISCORD_OAUTH_SETUP.md). Use o Client ID e Client Secret em Authentication → Providers → Discord. Cadastre o callback do Supabase no Discord e o endereço do painel com `/auth/callback` nos Redirect URLs do Supabase. Guarde Project URL e as chaves Publishable e Secret para o instalador.
4. Para acesso privado, execute `gh auth login` e `docker login ghcr.io` com acesso de leitura aos pacotes. Inspecione o script da release e execute no terminal da máquina de destino.

   ```bash
   gh release download -R gdsantana/RatoMusicBot -p install.sh -O - | bash
   ```

   Para download anônimo, o repositório e **ambos os pacotes** precisam ser públicos. Instale curl e jq e use:

   ```bash
   curl -fsSL https://github.com/gdsantana/RatoMusicBot/releases/latest/download/install.sh | bash
   ```

   Para testar antes da publicação do instalador, execute `bash scripts/install.sh` pelo checkout após a release mais recente ter `update-homelab.sh`, `rato-compose.yml` e as duas imagens. A v2.2.0 exige GitHub CLI autenticada. O destino padrão é `~/rato-music`. Para escolher outra pasta inexistente, use `bash scripts/install.sh /caminho/novo`.
5. Informe os valores solicitados e confirme com `y`. O instalador cria os dois arquivos de ambiente com acesso restrito ao usuário, gera um token interno compartilhado, cria a rede, baixa as imagens, aguarda os serviços e substitui os comandos globais da aplicação Discord. Se a inicialização falhar, confira os arquivos e a rede `rato-network`. Dentro da pasta de instalação, repita `RATO_COMPOSE_PROJECT=rato-music ./update-homelab.sh`. Para registrar os comandos após a recuperação, execute `docker exec rato-music-bot node apps/bot/dist/discord/deploy-commands.js`.
6. Entre com Discord, copie o UUID em Authentication → Users e insira-o como `user_id` em `platform_allowed_users`. Abra o dashboard para sincronizar os servidores. Na linha do seu usuário e servidor em `guild_memberships`, habilite `can_control_player`. Confira a fila e teste `/play` em um canal de voz.

## Primeira migração

1. Faça merge da implementação, aguarde a criação do PR de release e faça merge dele. Aguarde o workflow terminar e confira que a release contém `rato-compose.yml` e `update-homelab.sh`. Não execute a migração antes disso.
2. No servidor, acesse o diretório que contém `deploy/bot.env` e `deploy/web.env` usados pelo deploy atual. Confirme que o usuário tem Docker, Compose v2 com suporte a `up --wait --wait-timeout`, `gh` e `flock`, e acesso ao repositório. Enquanto o repositório for privado, autentique o `gh` com acesso de leitura ao repositório e o Docker ao GHCR com uma credencial com `read:packages`. Não coloque tokens em comandos ou arquivos do repositório. Se o projeto se tornar público, confirme também a visibilidade pública **de cada pacote GHCR**; a visibilidade do repositório não garante que os pacotes sejam públicos.
3. Faça backup dos arquivos locais sem imprimir seu conteúdo:

   ```bash
   umask 077
   backup_dir="$HOME/rato-env-backup-$(date +%Y%m%d-%H%M%S)"
   mkdir -p "$backup_dir"
   cp -a deploy/bot.env deploy/web.env "$backup_dir/"
   ```

   Mantenha esse backup protegido. O updater usa `deploy/web.env` também para interpolação do Compose, como fazia o workflow antigo. Verifique nele `NEXT_PUBLIC_SITE_URL`, `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` e, se necessário, `API_PORT` e `WEB_PORT`. Não é necessário copiar tokens para o GitHub Actions.
4. Baixe o updater da release para o diretório de instalação. Preserve qualquer arquivo local de mesmo nome antes de executar `install`:

   ```bash
   tmp_dir=$(mktemp -d)
   gh release download --repo gdsantana/RatoMusicBot --pattern update-homelab.sh --dir "$tmp_dir"
   install -m 755 "$tmp_dir/update-homelab.sh" ./update-homelab.sh
   rm -rf "$tmp_dir"
   ./update-homelab.sh
   ```

   O script detecta o projeto Compose pelos containers atuais, mantém seus arquivos de ambiente e o volume de logs e solicita confirmação antes de recriar os containers. Ele baixa imagens antes da confirmação. Se os containers antigos não existirem, informe explicitamente o nome antigo com `RATO_COMPOSE_PROJECT=nome ./update-homelab.sh`; usar outro nome criaria outro volume.
5. Confirme no dashboard o login Discord, o acesso ao Supabase, a reprodução e os logs. A troca reinicia os processos e perde a fila em memória. Depois de validar, remova o registro do runner self-hosted no GitHub e desinstale o serviço do runner no servidor conforme sua instalação. Não remova seus arquivos `.env` ou volumes.

## Próximas atualizações e rollback

No mesmo diretório, execute `./update-homelab.sh` para instalar a release estável mais recente, ou `./update-homelab.sh v2.2.0` para selecionar uma tag específica. `-y` dispensa a confirmação e pode ser usado em um agendamento local após a validação inicial. Releases sem o arquivo de deploy são recusadas. O script registra a última operação concluída em `.rato/deployed-version` e mantém o Compose de cada versão em `.rato/releases/`.

**Soundpad:** o updater não altera o banco. Na atualização que adiciona o soundpad, baixe [0005_soundpad.sql](https://github.com/gdsantana/RatoMusicBot/releases/latest/download/0005_soundpad.sql) e execute-o uma vez no SQL Editor do Supabase. Sem isso, só os sons padrão funcionam. Projetos criados com o `setup.sql` dessa versão ou de uma posterior já incluem a tabela e o bucket. O envio de sons customizados usa requisições de até 2 MiB: se houver um proxy reverso na frente do painel, permita esse tamanho (no nginx, `client_max_body_size 2m`).

Quem tem acesso ao servidor no painel pode enviar sons customizados e editar ou remover os próprios. Para mudar os sons de outras pessoas, o usuário precisa ter `role` igual a `owner` ou `admin` em `guild_memberships`. Para tocar, precisa de `can_control_player`.

Para atualização automática, após validar o processo manualmente, adicione uma linha ao `crontab -e` do mesmo usuário que autenticou o `gh` e o Docker. Substitua o caminho pelo diretório real e confirme que `gh`, `docker` e `flock` estão no `PATH` do cron:

```cron
*/30 * * * * cd /caminho/da/instalacao && ./update-homelab.sh -y >> .rato/cron.log 2>&1
```

Crie antes o diretório com `mkdir -p .rato`. O agendamento consulta a release a cada 30 minutos; sem ele, a atualização é manual.

**Antes do rollback**, comente a linha do updater em `crontab -e` e confirme com `crontab -l`. Sem essa pausa, a próxima execução reinstala a versão mais recente. Aguarde qualquer atualização em andamento terminar e execute o script com uma tag anterior que possua as imagens e o arquivo de deploy. Reative o cron somente quando a release estável mais recente estiver corrigida e validada.

Rollback de imagens não reverte migrações do Supabase: confira a compatibilidade do banco antes de voltar. Se o comando falhar depois de iniciar a troca, examine `docker ps` e os logs dos containers antes de tentar novamente. O updater só registra a versão depois que o bot estiver conectado ao Discord e a web conseguir consultar a API do bot. A espera tem limite de 120 segundos e pode falhar antes se um serviço ficar indisponível. O provedor alternativo do YouTube fica fora dessa verificação. Em caso de falha, o registro anterior é mantido, mas os containers podem já ter mudado. O rollback é manual. Verifique também o login no dashboard, o Supabase e a reprodução.

Os valores `NEXT_PUBLIC_*` são configurações públicas usadas pela aplicação e podem ser entregues ao navegador; as credenciais Discord, `BOT_API_TOKEN` e chave secreta Supabase permanecem apenas nos arquivos locais. Alterações em `deploy/web.env` requerem recriar o container web; rode novamente o updater da versão desejada. `deploy/compose.env` continua útil para builds locais, mas não é usado pelo updater.
