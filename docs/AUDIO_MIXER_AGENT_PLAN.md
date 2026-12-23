# Execução multiagente da issue #40

Branch `feat/40-audio-mixer` · [Relatório de arquitetura](AUDIO_MIXER_IMPLEMENTATION_PLAN.md) · [Issue #40](https://github.com/gdsantana/RatoMusicBot/issues/40)

A janela principal coordena contratos, revisa os resultados, executa verificações integradas e devolve falhas ao responsável. Os subagentes usam `gpt-6-luna` e trabalham no mesmo checkout, com até três tarefas simultâneas. Não sobrescrever alterações de outro agente. Não fazer deploy de comandos ou acessar contas reais durante os testes locais.

| Ordem | Responsável | Arquivos sob sua responsabilidade | Entrega e verificação |
|---|---|---|---|
| 1A | Áudio | `apps/bot/src/music/mixer/`, dependências do bot, lockfile e teste de áudio | Decodificação, mixagem PCM, limitação e saída Opus. Verificar duas fontes, volume independente, buffers e liberação de recursos. |
| 1B | Guild | `apps/bot/src/music/*.ts`, entrada do bot e teste de guild | Integrar sessão, fila, serviços e snapshots. Validar conflitos, transições, isolamento entre guilds e encerramento durante abertura. |
| 1C | Web | `apps/web/` | Seleção de fontes, controles, proxy autorizado, traduções e SSE. Verificar tipos, troca de destino e preservação da fila do navegador. |
| 2A | Adaptadores | `apps/bot/src/api/`, `apps/bot/src/discord/` e testes de rotas | Após definir o serviço, registrar rotas protegidas e comandos Discord. Validar entradas, erros, snapshots HTTP e SSE e serialização dos comandos sem publicação. |
| 2B | Validação | Testes integrados em `apps/bot/test/` e etapa de testes na CI | Após integrar os módulos, exercitar o caminho completo com fontes locais e conexão falsa. Reportar regressões aos responsáveis. |
| 3 | Orquestração | Este plano e revisão do diff | Conferir contratos e escopo, executar testes, checks do bot e web e registrar pendências de ambiente. |

## Contratos entre agentes

- Áudio e guild combinam a interface de `MixerSession` antes da integração. A sessão fornece um recurso único, estado por fonte e eventos de mudança. A fila controla a conexão e o player.
- Guild expõe `executeMixer(client, command, input)` para ambos os adaptadores. Os comandos usam o prefixo `mixer-` e as ações start, add, remove, volume, mute, pause, resume e stop.
- Web e adaptadores usam os exemplos do relatório. Início com 2 a 4 fontes, ganho público de 0 a 100, IDs estáveis de sessão e track e mute explícito. O snapshot inclui `mode` e `mixer` junto a `epoch` e `revision`.
- Rejeitar troca implícita entre fila ocupada e mixer. Preservar a reprodução convencional e a sessão local do navegador.

## Critérios para concluir

Executar `pnpm check`, `pnpm check:web` e, em `apps/bot`, `node --import tsx --test test/*.test.cjs`. Revisar alterações com `git diff --check` e conferir arquivos novos. Separar evidência de testes locais da validação operacional.

A validação final em ambiente real exige duas fontes do YouTube audíveis no Discord, ajuste de volume sem interrupção, falha ou remoção isolada, encerramento sem processos órfãos e medição de recursos no homelab. Registrar quais desses passos foram executados antes de considerar a issue aceita.

## Ponto de retomada após a integração local

As tarefas de áudio, guild, web, adaptadores e testes foram executadas com subagentes Luna. A revisão encontrou e corrigiu a duplicação de pacotes no decoder, o bloqueio de novas músicas em uma fila convencional e o retorno HTTP 500 para volume inválido. Os checks de TypeScript de bot e web, os seis arquivos de teste do bot e a verificação de espaços do Git passaram.

Em uma verificação local adicional, o motor recebeu dois WebM/Opus sintéticos de 2 segundos, a 440 e 880 Hz, e entregou 100 pacotes de 20 ms. Ao zerar a segunda fonte, sua amplitude medida caiu de 1.433,50 para 0,09. A primeira passou de 1.453,84 para 1.451,73. Esse ensaio usou codecs reais e não dependeu da rede.

Próxima validação em ambiente de teste: registrar os comandos Discord, testar o dashboard autenticado e confirmar simultaneidade, resposta dos controles e encerramento do yt-dlp no canal real. Medir a recuperação após uma fonte atrasar e o consumo por guild antes de ampliar os limites.
