# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Pessoas autorizadas em servidores Discord que querem controlar músicas e filas pelo navegador.

## Product Purpose

O RatoMusicBot é uma solução self-hosted com um painel web para controlar um bot de música no Discord.

## Positioning

Combina hospedagem própria, bot para Discord e controle por um dashboard web.

## Operating Context

O acesso ao painel usa autenticação Discord via Supabase. O controle de cada servidor depende das permissões de acesso à plataforma e ao servidor. O navegador se comunica com o aplicativo web, que intermedia as chamadas à API interna do bot.

## Capabilities and Constraints

- Controlar reprodução e fila de músicas por servidor Discord.
- Organizar músicas em playlists e enviá-las ao player.
- As filas do bot ficam em memória e são perdidas quando ele reinicia.
- A reprodução de algumas músicas do YouTube pode falhar conforme o vídeo ou o ambiente.

## Brand Commitments

O produto se chama RatoMusicBot. O sistema visual existente está documentado em `../../DESIGN.md`.

## Product Principles

- Manter o controle da música e da fila acessível pelo painel web.
- Respeitar as permissões da plataforma e de cada servidor.
- Preservar a possibilidade de hospedar a solução por conta própria.
