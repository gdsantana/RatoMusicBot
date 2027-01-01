# Changelog

## [2.4.0](https://github.com/gdsantana/RatoMusicBot/compare/v2.3.0...v2.4.0) (2027-01-01)


### Features

* adiciona soundpad com sons customizados ao mixer ([#51](https://github.com/gdsantana/RatoMusicBot/issues/51)) ([3b49202](https://github.com/gdsantana/RatoMusicBot/commit/3b4920298f4d3ba89aba3414b7e62995b5744708))
* **web:** adiciona atalhos de teclado ao player, mixer e soundpad ([#57](https://github.com/gdsantana/RatoMusicBot/issues/57)) ([0d6f72d](https://github.com/gdsantana/RatoMusicBot/commit/0d6f72d85fda682382d5751ff951fceea15e8667))


### Bug Fixes

* atualiza a lista de servidores ao acessar o dashboard ([#52](https://github.com/gdsantana/RatoMusicBot/issues/52)) ([c30cd04](https://github.com/gdsantana/RatoMusicBot/commit/c30cd042397131947bfda73f66f45ba146b7f87b))
* valida o canal ao mover o bot para impedir acesso a outros servidores ([#56](https://github.com/gdsantana/RatoMusicBot/issues/56)) ([9b64c21](https://github.com/gdsantana/RatoMusicBot/commit/9b64c214455d660ac57e2147f1a1322d35a0f425))


### Performance Improvements

* comandos e dados do dashboard sem esperar o Supabase ([#53](https://github.com/gdsantana/RatoMusicBot/issues/53)) ([4c49f45](https://github.com/gdsantana/RatoMusicBot/commit/4c49f455b346bd6ac02fb245337e1db716d7d479))

## [2.3.0](https://github.com/gdsantana/RatoMusicBot/compare/v2.2.1...v2.3.0) (2026-12-23)


### Features

* adiciona mixer de áudio com volume por faixa no Discord e no dashboard ([#49](https://github.com/gdsantana/RatoMusicBot/issues/49)) ([dafef2b](https://github.com/gdsantana/RatoMusicBot/commit/dafef2b390e00cab9d9b5d565afe96487497435d))

## [2.2.1](https://github.com/gdsantana/RatoMusicBot/compare/v2.2.0...v2.2.1) (2026-12-21)


### Bug Fixes

* atualiza yt-dlp e reconhece links de lives do YouTube ([#46](https://github.com/gdsantana/RatoMusicBot/issues/46)) ([5c43221](https://github.com/gdsantana/RatoMusicBot/commit/5c43221b1c3bb40cb140868173e8e9662ce63156))

## [2.2.0](https://github.com/gdsantana/RatoMusicBot/compare/v2.1.0...v2.2.0) (2026-12-20)


### Features

* add GitHub Actions workflow for deploying Homelab ([442846a](https://github.com/gdsantana/RatoMusicBot/commit/442846a1a30f32df9ab230a583609bddce713a2b))
* add Node.js setup step in deploy workflow ([227bb2d](https://github.com/gdsantana/RatoMusicBot/commit/227bb2d2b6255df0d3c8148afc82550257f2e4e6))
* add private access disclaimer to landing page ([b81c776](https://github.com/gdsantana/RatoMusicBot/commit/b81c77672635666379cc798e716803338fabc94e))
* adiciona logs de reprodução em tempo real ([#37](https://github.com/gdsantana/RatoMusicBot/issues/37)) ([aa3bf84](https://github.com/gdsantana/RatoMusicBot/commit/aa3bf84858d457a22a30f159164c365b85092817))
* armazena logs em arquivos locais no Homelab ([#38](https://github.com/gdsantana/RatoMusicBot/issues/38)) ([7b0595f](https://github.com/gdsantana/RatoMusicBot/commit/7b0595fead02fb392a46372771eacb622c398cc8))
* disconnect from voice channels after inactivity ([7072df2](https://github.com/gdsantana/RatoMusicBot/commit/7072df29185ba0acaca969a5601eaafcf9c2be26))
* publica imagens no GHCR e atualiza o homelab por release ([#43](https://github.com/gdsantana/RatoMusicBot/issues/43)) ([df9dadf](https://github.com/gdsantana/RatoMusicBot/commit/df9dadf45eb9986d48455483d485f67be56d9de9))
* queued management ([eb01786](https://github.com/gdsantana/RatoMusicBot/commit/eb0178640e91f5fbfaaa9310cf8de1a59a39612c))
* synchronize Discord playback state via SSE ([1ea633e](https://github.com/gdsantana/RatoMusicBot/commit/1ea633eb84c98f31ea5be7713d2ca91ef65bfca5))
* update API communication documentation and remove obsolete stream notes ([d67899a](https://github.com/gdsantana/RatoMusicBot/commit/d67899a99e6225fdecff1dd24a19045170dca9ca))
* **web:** adiciona loader nas transicoes ([ecae9ae](https://github.com/gdsantana/RatoMusicBot/commit/ecae9ae61f0b7255c04f5b210361cbca33d05cb1))
* **web:** adota componentes shadcn ([34cdb93](https://github.com/gdsantana/RatoMusicBot/commit/34cdb93deb56094be20975576b3253c1e8fb9a5e))
* **web:** melhora a interface visual ([4d2a319](https://github.com/gdsantana/RatoMusicBot/commit/4d2a31920c9b2951a49430af1c34e20e322d862e))


### Bug Fixes

* ajust select guild validation just for when selected discord as output target ([6712e55](https://github.com/gdsantana/RatoMusicBot/commit/6712e5548dd37b18afe0bab50710cbd6fd9c8c1b))
* replace broken YouTube stream with yt-dlp download for Discord ([40d238d](https://github.com/gdsantana/RatoMusicBot/commit/40d238df1b8ace6c02301ec9139c2b45cf1c52f6))
* replace pnpm setup script with action in deploy workflow ([77b0ef9](https://github.com/gdsantana/RatoMusicBot/commit/77b0ef9c7f02bf319fb7f655334338ccbc5e87ec))
* update Node.js version to 22.13.0 in deploy workflow ([fe4dfa6](https://github.com/gdsantana/RatoMusicBot/commit/fe4dfa65578e85cacb9b463f0c264c78a6649a82))
