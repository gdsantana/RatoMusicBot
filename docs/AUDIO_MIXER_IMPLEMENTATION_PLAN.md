# Mixer de áudio com múltiplas tracks e volume individual

[Issue #40](https://github.com/gdsantana/RatoMusicBot/issues/40) · Base analisada em [6e1e57b](https://github.com/gdsantana/RatoMusicBot/tree/6e1e57b) · Proposta para implementação futura

**Recomendação:** manter um único `AudioPlayer` e uma única `VoiceConnection` por servidor Discord. Uma sessão no bot deve decodificar cada fonte, combinar as amostras com ganhos independentes e entregar ao player uma única saída Opus. A fila convencional continua usando o caminho atual quando o mixer está desligado.

A prova de conceito local confirmou a combinação de duas fontes sintéticas e o ajuste de volume independente. A reprodução em um canal real, o desempenho no homelab e o encerramento de processos em produção ainda precisam de validação. Este documento descreve uma proposta. Os comandos, tipos e limites sugeridos ainda dependem de implementação.

## Objetivo e critérios de aceite

O usuário deve conseguir selecionar ao menos duas tracks, iniciar a reprodução sincronizada e ouvir as fontes combinadas no canal de voz do Discord. Cada track deve ter controle de volume independente, com alterações audíveis sem interromper a sessão. A mixagem precisa limitar picos para evitar distorção e liberar streams e conexões ao parar.

A issue também pede adição, remoção, pausa e retomada individuais durante a reprodução, quando tecnicamente viáveis. A combinação, o volume e o encerramento precisam de testes automatizados.

## 1. Arquitetura atual

```mermaid
flowchart TD
    A[Comando Discord] --> C[Play Service]
    B[Dashboard Web] --> D[API Fastify]
    D --> C
    C --> E[YouTube Resolver]
    E --> F[GuildQueue]
    F --> G[yt-dlp]
    G --> H[demuxProbe]
    H --> I[AudioResource]
    I --> J[AudioPlayer]
    J --> K[VoiceConnection]
    K --> L[Canal Discord]
    F --> M[Playback Sync]
    M -->|SSE| B
```

O diagrama mostra o caminho do áudio e do estado. Antes de resolver a música, o serviço de reprodução também estabelece ou reutiliza a conexão de voz e obtém a fila da guild.

| Componente | Responsabilidade atual |
|---|---|
| [queue-manager.ts](../apps/bot/src/music/queue-manager.ts) | Fila por guild, player, conexão, reprodução, inatividade e eventos |
| [play-service.ts](../apps/bot/src/music/play-service.ts) | Orquestração da reprodução |
| [youtube-resolver.ts](../apps/bot/src/music/youtube-resolver.ts) | Pesquisa e metadados com play-dl |
| [youtube-stream.ts](../apps/bot/src/music/youtube-stream.ts) | Extração e streaming do áudio |
| [voice-connection-service.ts](../apps/bot/src/music/voice-connection-service.ts) | Conexão com o Discord e validação das permissões do bot |
| [playback-sync.ts](../apps/bot/src/music/playback-sync.ts) | Publicação do estado da guild via SSE |
| [dashboard-control-panel.tsx](../apps/web/src/components/dashboard-control-panel.tsx) | Controle da reprodução na web |

O [desenho atual da plataforma](ARCHITECTURE.md) mantém em memória uma instância de `GuildQueue` por guild. A estrutura pressupõe uma única música atual.

```typescript
// Recorte dos campos existentes
class GuildQueue {
  connection: VoiceConnection;
  player: AudioPlayer;
  songs: Song[];
  loop: LoopMode;
  currentSong: Song | null;
}
```

A música vira diretamente um recurso de áudio em [GuildQueue.play](../apps/bot/src/music/queue-manager.ts#L189).

```typescript
const resource = createAudioResource(streamInfo.stream, {
  metadata: { song, generation },
  inputType: streamInfo.type
});

this.player.play(resource);
```

Uma nova chamada a [AudioPlayer.play](https://discord.js.org/docs/packages/voice/0.19.2/AudioPlayer:Class) substitui o recurso em execução. A conexão de voz mantém uma inscrição de player por vez. Inscrever vários players na mesma conexão não combina suas saídas. A mixagem precisa acontecer antes do player.

## 2. Relação com o soundpad

O [plano de mixagem para soundpad](SOUNDPAD_AUDIO_MIXING_PLAN.md) já propõe combinar música e efeitos em PCM antes de entregar o áudio ao Discord. A issue #40 amplia esse escopo.

| Característica | Soundpad planejado | Mixer da issue #40 |
|---|---|---|
| Música principal | Uma | Múltiplas tracks |
| Fontes adicionais | Efeitos curtos | Streams independentes |
| Duração | Limitada | Potencialmente longa |
| Volume individual | Ganho predefinido | Ajustável em tempo real |
| Pausa individual | Não prevista | Quando viável |
| Sincronização | Disparo imediato | Reprodução coordenada |
| Armazenamento | Cache PCM | Streaming contínuo |

O processamento PCM pode atender ao soundpad futuramente. Reduzir automaticamente a música durante efeitos, como sugerido no plano original, não deve ser o comportamento padrão entre tracks de mesmo nível.

O plano anterior menciona `ffmpeg-static` como dependência. Na revisão analisada, o [package.json do bot](../apps/bot/package.json) não declara esse pacote e o [Dockerfile](../apps/bot/Dockerfile) não instala FFmpeg explicitamente. A presença do binário na máquina de desenvolvimento não garante sua disponibilidade na imagem de produção.

## 3. Arquitetura proposta

```mermaid
flowchart TD
    subgraph Sources["Fontes independentes"]
        A[YouTube A] --> A1[yt-dlp]
        B[YouTube B] --> B1[yt-dlp]
        C[YouTube C] --> C1[yt-dlp]
        A1 --> A2[Decoder PCM]
        B1 --> B2[Decoder PCM]
        C1 --> C2[Decoder PCM]
    end
    subgraph Mixer["MixerSession"]
        A2 --> D["Track A · 80%"]
        B2 --> E["Track B · 40%"]
        C2 --> F["Track C · 20%"]
        D --> G[Mixer PCM]
        E --> G
        F --> G
        G --> H[Limitador de picos]
        H --> I[Encoder Opus]
    end
    subgraph Discord["Saída compartilhada"]
        I --> J[AudioResource]
        J --> K[AudioPlayer]
        K --> L[VoiceConnection]
        L --> M[Canal de voz]
    end
```

A `GuildQueue` mantém a conexão e o player. Ela passa a ter uma `MixerSession` opcional. Cada track controla seu stream, decoder, buffer, ganho, estado e cancelamento. A sessão coordena todas as fontes e expõe uma única saída ao Discord.

| Modo | Comportamento |
|---|---|
| `queue` | Reprodução sequencial pelo caminho Opus existente, sem o custo adicional da mixagem |
| `mixer` | Reprodução simultânea com decodificação individual e uma codificação de saída |

Para a primeira versão, recomenda-se tornar os modos mutuamente exclusivos. Se houver uma fila ativa, rejeitar a troca automática e pedir uma decisão explícita ao usuário antes de interromper ou descartar qualquer conteúdo. Definir antes da implementação se a fila ficará preservada para retomada ou se o usuário precisará encerrá-la primeiro.

## 4. Processamento de áudio

O [seletor atual do yt-dlp](../apps/bot/src/music/youtube-stream.ts#L151) pede `bestaudio[acodec=opus][protocol=https]`. O bot recebe os dados pela saída padrão do processo e usa `demuxProbe` para reconhecer o formato. Preservar a estratégia primária `visionos` e o fallback `mweb` com PO Token quando configurado, conforme o [diagnóstico de streaming](DEBUG_PLAY_STREAM.md).

Opus é comprimido. Para somar as fontes, separar os pacotes do contêiner, decodificar cada track em PCM, combinar as amostras e codificar o resultado novamente.

| Propriedade | Valor |
|---|---|
| Formato | PCM signed 16-bit little-endian, s16le |
| Frequência | 48.000 Hz |
| Canais | Estéreo |
| Duração de cada frame | 20 ms |
| Amostras por canal em cada frame | 960 |
| Tamanho do frame | 3.840 bytes |
| Frames por segundo | 50 |

O tamanho resulta de 48.000 × 0,02 × 2 canais × 2 bytes. O [StreamType do discord.js](https://discord.js.org/docs/packages/voice/0.19.2/StreamType:Enum) aceita PCM s16le em `Raw` e pacotes Opus em modo de objetos em `Opus`.

### Volume individual

Representar o volume público de 0 a 100 e convertê-lo em ganho de 0 a 1 no processamento. Para cada amostra de cada canal, a soma conceitual é:

```typescript
const mixedSample =
  trackA.sample * trackA.gain +
  trackB.sample * trackB.gain +
  trackC.sample * trackC.gain;
```

Uma sessão de RPG poderia combinar as seguintes fontes.

| Track | Volume |
|---|---:|
| Trilha sonora ambiente | 70% |
| Chuva | 35% |
| Sons de uma taverna | 20% |
| Efeito sonoro | 90% |

Alterar a chuva modifica apenas o ganho daquela track. Aplicar uma rampa curta entre o volume anterior e o novo para evitar estalos, sem reiniciar streams ou substituir o recurso de saída.

### Proteção contra clipping

A faixa de uma amostra PCM de 16 bits vai de -32.768 a 32.767. Somar em precisão superior a 16 bits, aplicar um limitador de picos com redução rápida e recuperação gradual e saturar o resultado final antes de gravar em s16le. A saturação sozinha evita overflow, mas pode produzir distorção audível.

Evitar dividir permanentemente a soma pelo número de tracks. Isso alteraria o volume das demais fontes ao incluir ou remover uma track, mesmo que a nova fonte estivesse silenciosa.

## 5. Escolha de tecnologia

| Critério | FFmpeg com amix | FFmpeg e mixer Node.js | Opus e mixer Node.js |
|---|---|---|---|
| Volume dinâmico | Possível | Sim | Sim |
| Adição e remoção durante a execução | Exige gerenciar entradas do grafo | Sim | Sim |
| Pausa individual | Mais complexa | Sim | Sim |
| Processos adicionais além do yt-dlp | Um ou mais | Um por decoder externo | Nenhum decoder externo |
| Compatibilidade com outros formatos | Alta | Alta | Limitada aos formatos suportados |
| Aproveitamento das dependências atuais | Baixo | Médio | Alto |

**Escolha sugerida para o MVP:** usar `prism-media` para separar os pacotes de áudio e decodificar Opus, combinar o PCM em TypeScript e usar `opusscript` para codificar a saída. O filtro `amix` é uma opção para entradas conhecidas de antemão, mas adicionar e remover fontes dinamicamente complica a gestão dos pipes e pode exigir reconfiguração do grafo durante a reprodução.

| Biblioteca verificada localmente | Versão | Situação |
|---|---|---|
| `@discordjs/voice` | 0.19.2 | Dependência direta |
| `prism-media` | 1.3.5 | Dependência transitiva |
| `opusscript` | 0.0.8 | Dependência direta |
| `@discordjs/opus` | — | Não instalado |

Declarar `prism-media` como dependência direta do bot e atualizar o lockfile ao importá-lo na implementação. Tratar explicitamente o formato devolvido por `demuxProbe`. Validar WebM/Opus e Ogg/Opus separadamente. Se o formato não for suportado, devolver erro claro e liberar a fonte.

Reavaliar FFmpeg se novos formatos forem necessários ou se os testes de desempenho mostrarem que o processamento no Node.js é insuficiente.

## 6. Prova de conceito local

Experimento temporário em memória com Node.js 26.5.0 e as bibliotecas da tabela anterior. Nenhum arquivo de implementação ou de teste foi incorporado nesta etapa.

1. Gerar com FFmpeg duas fontes WebM/Opus estéreo de dois segundos a 48 kHz, uma de 440 Hz e outra de 880 Hz. O FFmpeg serviu apenas para criar as entradas sintéticas.
2. Fornecer cada fonte por um `PassThrough`, como no bot, reconhecer com `demuxProbe`, separar os pacotes com `WebmDemuxer` e decodificar com `prism-media`.
3. Combinar 100 frames de 20 ms. Começar com ganho 0,5 em ambas as tracks. No frame 50, alterar apenas a segunda para 0,125, ou 25% do ganho inicial.
4. Exercitar duas saídas de `createAudioResource`, uma com `StreamType.Raw` e encoder automático e outra com `opusscript` explícito e `StreamType.Opus`.
5. Decodificar a saída e medir a amplitude de cada frequência entre 0,2 e 0,8 s e entre 1,2 e 1,8 s. Verificar se a razão final/inicial fica a menos de 0,04 do valor esperado.

| Medição | Track A | Track B |
|---|---:|---:|
| Frequência | 440 Hz | 880 Hz |
| Amplitude inicial | 1.453,29 | 1.433,40 |
| Amplitude final | 1.451,46 | 361,56 |
| Volume relativo esperado | 100% | 25% |
| Volume relativo observado | **99,87%** | **25,22%** |

As duas estratégias passaram. O teste confirmou a combinação e o controle independente após recodificação. As entradas foram decodificadas em memória antes da soma. Esse experimento não exercitou streams longos em tempo real, limitador, rede ou Discord.

### Quanto áudio pode ficar acumulado na saída

Em outro teste, sem consumo inicial pelo player, foi contado quantos frames a fonte produziu antes de o fluxo parar de pedir dados.

| Estratégia | Frames produzidos antecipadamente | Áudio correspondente |
|---|---:|---:|
| `StreamType.Raw` com encoder automático | 34 | 680 ms |
| `StreamType.Opus` com buffer de três pacotes | 3 | 60 ms |

No primeiro caso, o buffer da fonte PCM tinha `highWaterMark` de 3.840 bytes. No segundo, a fonte em modo de objetos tinha `highWaterMark` de 3. A leitura de 100 pacotes Opus registrou 2.000 ms de reprodução no recurso.

Os valores medem produção antecipada no ambiente local. A latência percebida no Discord ainda precisa ser medida. Como o áudio já combinado não responde a mudanças de ganho, recomenda-se manter a saída curta e controlar explicitamente o encoder Opus. O buffer de entrada pode ser maior, desde que o ganho seja aplicado apenas no momento da mixagem.

## 7. Problemas arquiteturais e soluções

### Eventos e ciclo de vida

O evento `Idle` do player chama `onPlayerIdle()` em `queue-manager.ts`, que avança a fila e aplica loop. No mixer, o término ou erro de uma track deve liberar somente seus recursos. A saída compartilhada termina quando a sessão termina ou todas as tracks chegam ao fim. Uma falha individual deve ser exibida no estado e não deve avançar a fila.

A fila mantém apenas um `streamAbortController`. Cada track precisa de cancelamento próprio e a sessão precisa de um encerramento idempotente. Em `stop`, falha, desconexão e troca de sessão, invalidar operações pendentes, abortar downloads, destruir streams e decoders, liberar buffers e encoder e encerrar a saída. Reutilizar o conceito de `generation` para ignorar resultados atrasados. Tratar também o desligamento do processo por `SIGTERM` e `SIGINT`.

### Concorrência e capacidade

`youtube-stream.ts` limita globalmente os downloads simultâneos a oito. Cada track pode ocupar uma vaga. Duas guilds com quatro tracks podem esgotar o limite. Começar com até quatro tracks por guild é uma sugestão para o MVP. A reserva de capacidade para a fila convencional e a abertura conjunta das fontes exigem desenho e testes, pois o limite atual não faz essa reserva.

Validar o modo da guild antes de conectar ou mover o bot. O serviço atual pode trocar a conexão enquanto outra operação está em andamento. Usar IDs estáveis de sessão e track e rejeitar comandos referentes a sessões antigas. Testar comandos concorrentes entre Discord e dashboard.

### Sincronização e buffers

As fontes podem iniciar em tempos diferentes. Preparar todas as tracks iniciais antes de emitir o primeiro frame, com timeout e limpeza em caso de falha. A sessão deve usar uma referência temporal compartilhada e produzir frames de 20 ms. Se uma fonte atrasar, inserir silêncio para ela enquanto as demais continuam e definir como descartar áudio atrasado para recuperar o alinhamento. Testar essa política com streams reais, inclusive ao adicionar uma track durante a sessão.

Sincronização aqui significa início coordenado e referência temporal comum. Alinhamento automático de BPM e batidas fica como possível evolução.

Uma track estéreo PCM consome cerca de 192 KB por segundo. Quatro tracks consomem 768 KB por segundo, sem contar processos e outros buffers. Limitar buffers por track e propagar backpressure até a origem. Um ponto de partida para avaliação é de 200 a 500 ms por track. Quatro buffers de 500 ms representam cerca de 384 KB de PCM.

### Pausa, mute e lives

Mute mantém a fonte em execução com ganho zero. Pausa deve preservar a posição quando possível e não confundir o usuário com mute. Um download pausado por muito tempo pode perder a conexão com o YouTube. Lives podem não permitir recuperar a posição anterior. Validar a retomada de músicas convencionais e definir uma política explícita para lives, inclusive a possibilidade de retornar ao ponto ao vivo.

### Desempenho

A fila convencional pode encaminhar Opus existente. O mixer exige um decoder por fonte e um encoder por sessão. Medir CPU, memória, atraso do event loop, tempo por frame, perdas, processos yt-dlp e latência de volume em múltiplas guilds. Avaliar `@discordjs/opus` e `worker_threads` se as medições mostrarem necessidade. Definir limites com base na capacidade do homelab.

## 8. Estrutura de código sugerida

```text
apps/bot/src/
├── music/
│   ├── queue-manager.ts            alterar
│   ├── playback-sync.ts            alterar
│   ├── youtube-stream.ts           reutilizar
│   ├── youtube-resolver.ts         reutilizar
│   ├── voice-connection-service.ts alterar
│   ├── mixer-service.ts            novo
│   └── mixer/
│       ├── mixer-session.ts        novo
│       ├── mixer-track.ts          novo
│       └── pcm-mixer.ts            novo
├── api/routes/mixer.ts             novo
└── discord/commands/mixer.ts       novo
```

A sessão coordena fontes, sincronização e saída. A track administra sua origem, decoder, buffer e estado. O mixer PCM combina amostras e aplica ganho e limitação. O serviço oferece operações compartilhadas para Discord e API. A fila continua responsável pela conexão e pelo modo ativo. Atualizar também o registro de rotas, os schemas, os comandos Discord e seus eventos.

Um modelo inicial de estado, sujeito às decisões de produto, seria:

```typescript
type MixerTrack = {
  id: string;
  song: Song;
  volume: number;
  muted: boolean;
  status: 'buffering' | 'playing' | 'paused' | 'error';
};

type MixerState = {
  id: string;
  status: 'buffering' | 'playing' | 'paused';
  tracks: MixerTrack[];
};
```

IDs individuais permitem adicionar a mesma música mais de uma vez e controlar cada instância separadamente.

## 9. API e autorização

Os endpoints a seguir são uma proposta alinhada ao padrão atual de comandos Fastify. O desenho definitivo deve considerar validação, erros e concorrência.

| Método | Endpoint | Objetivo |
|---|---|---|
| POST | `/commands/mixer-start` | Iniciar com duas ou mais tracks |
| POST | `/commands/mixer-add` | Adicionar track |
| POST | `/commands/mixer-remove` | Remover track |
| POST | `/commands/mixer-volume` | Ajustar volume individual |
| POST | `/commands/mixer-mute` | Silenciar track |
| POST | `/commands/mixer-pause` | Pausar track |
| POST | `/commands/mixer-resume` | Retomar track |
| POST | `/commands/mixer-stop` | Encerrar sessão |
| GET | `/guilds/:guildId/playback` | Consultar estado |
| GET | `/guilds/:guildId/playback/events` | Receber snapshots SSE |

Exemplo de início:

```json
{
  "guildId": "123456789",
  "voiceChannelId": "987654321",
  "tracks": [
    { "query": "medieval tavern ambience", "volume": 70 },
    { "query": "rain sounds", "volume": 35 }
  ]
}
```

Exemplo de ajuste:

```json
{
  "guildId": "123456789",
  "sessionId": "session-01",
  "trackId": "track-02",
  "volume": 50
}
```

Validar IDs, volume, limite de tracks e entradas em cada fronteira. Preservar autenticação do bot, permissão `control_player` no Next.js e auditoria. Atualizar a lista de comandos permitidos no proxy `apps/web/src/app/api/bot/commands/[command]/route.ts`. Não registrar credenciais ou URLs temporárias em logs.

## 10. SSE e dashboard

Expandir o snapshot autoritativo de `playback-sync.ts` com o modo e o estado opcional do mixer, preservando `epoch` e `revision` e a compatibilidade dos consumidores existentes. Atualizar o schema de resposta Fastify, os tipos web, o parser, o snapshot inicial e o proxy SSE.

```typescript
type GuildPlaybackSnapshot = {
  guildId: string;
  epoch: number;
  revision: number;
  status: PlaybackStatus;
  mode: 'queue' | 'mixer';
  currentSong: Song | null;
  songs: Song[];
  loop: LoopMode;
  mixer: MixerState | null;
  voiceChannelId: string | null;
  updatedAt: string;
};
```

O dashboard usa `currentSong` e consultas HTTP da fila para inferir reprodução. Ajustar esses caminhos para que não exibam uma sessão ativa como parada nem sobrescrevam um snapshot mais recente. Sincronizar alterações entre usuários conectados. Ao arrastar volume, atualizar visualmente e limitar requisições, enviando o valor final ao soltar o controle.

A interface pode apresentar uma lista de tracks com título, volume, mute, pausa e remoção, além de adicionar músicas das playlists existentes e encerrar a sessão. O processamento permanece no bot quando a página é fechada. O player local do navegador possui sessão própria e não está incluído no requisito de saída para Discord.

```text
Fila   [Mixer]                         + Adicionar
▶ Medieval Tavern     ━━━━━━━━━●━━ 75%    Mute   Remover
▶ Rain Ambience       ━━━━●━━━━━━━ 35%    Mute   Remover
⏸ Fireplace Sounds    ━━━●━━━━━━━━ 25%    Mute   Remover
                         Pausar tudo     Encerrar mixer
```

## 11. Comandos Discord e compatibilidade

Uma proposta de comandos é `/mixer start`, `add`, `volume`, `mute`, `pause`, `resume`, `remove`, `list` e `stop`. O comando de início recebe pelo menos duas fontes. Registrar os comandos e encaminhá-los pelos eventos existentes.

| Comando atual | Comportamento proposto durante o mixer |
|---|---|
| `/play` | Informar que o mixer está ativo e indicar `/mixer add` |
| `/pause` e `/resume` | Pausar ou retomar toda a sessão |
| `/stop` | Encerrar tudo e desconectar |
| `/skip` | Solicitar que o usuário escolha uma track para remover |
| `/loop` | Indisponível inicialmente |
| `/queue` | Mostrar as tracks da sessão |

Essas regras são recomendações e precisam ser confirmadas durante o desenvolvimento. Preservar os fluxos de fila e loop fora do mixer, incluindo mensagens, callbacks e comportamento de inatividade.

## 12. Persistência e infraestrutura

Sessões temporárias em memória seguem o modelo atual e atendem aos critérios da issue sem migração no Supabase ou serviço Redis. Após reiniciar o bot, a sessão será perdida, assim como a fila atual. Várias réplicas exigiriam coordenação adicional por guild.

Não é necessário adicionar um serviço ao Docker Compose para a proposta inicial. Verificar a instalação dos codecs na imagem de produção e registrar métricas e erros de sessão e track. Presets persistentes de tracks e volumes são uma evolução possível, fora do escopo inicial.

## 13. Testes e validação

O repositório possui precedente com `node:test` em `apps/bot/test/youtube-live.test.cjs`. Integrar testes do mixer à CI, que na revisão analisada executa os checks TypeScript e o teste do script de atualização, mas não uma etapa dedicada aos testes de áudio.

| Categoria | Cenário | Resultado esperado |
|---|---|---|
| Unitário | Somar duas fontes PCM | Ambas presentes na saída |
| Unitário | Alterar volume de uma track | Outra track preservada |
| Unitário | Ganho zero e transição de ganho | Silêncio individual e ausência de estalos evitáveis |
| Unitário | Picos acima do limite | Sem overflow e com limitação verificável |
| Unitário | Chunks parciais | Frames reconstruídos corretamente |
| Integração | Fontes iniciam em tempos diferentes | Início coordenado |
| Integração | Adicionar, remover, pausar e retomar | Outras tracks continuam |
| Integração | Uma fonte falha ou termina | Sessão continua com as demais |
| Integração | Stop durante abertura ou desconexão | Processos e streams liberados |
| Regressão | Fila convencional, loop e controles | Comportamento preservado |
| Carga | Múltiplas tracks e guilds | Limites e estabilidade medidos |
| Manual | Canal Discord real | Mixagem audível e controles responsivos |

Além de `pnpm check` e `pnpm check:web`, executar os testes automatizados incorporados à implementação e validar a imagem de produção. Não utilizar contas ou credenciais reais em testes automatizados.

## 14. Etapas propostas

1. Implementar e testar o processamento PCM, volume, limitação e encoder.
2. Integrar a sessão à conexão Discord e validar duas fontes simultâneas, encerramento e limpeza antes de avançar para a interface.
3. Adicionar serviços, API, comandos Discord, autorização e snapshots SSE.
4. Criar controles no dashboard, seleção de tracks e sincronização entre usuários.
5. Executar testes de carga, reconexão, falhas e uso de recursos no ambiente de deploy.

O primeiro marco verificável é reproduzir duas fontes em um canal real, alterar o volume de uma sem interromper a outra e encerrar a sessão sem processos órfãos. O maior risco técnico está na sincronização e na resposta dos controles sob carga e instabilidade de rede.

## Estado da análise

A análise examinou o código, dependências e arquitetura na revisão indicada. Os experimentos locais usaram áudio sintético. Não foram validados canal Discord, streams reais simultâneos do YouTube, desempenho do homelab ou encerramento em produção. As decisões de modos, limites, comandos e interfaces neste documento são recomendações para implementação futura.
