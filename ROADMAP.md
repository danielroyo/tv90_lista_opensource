---
date: 2026-12-13
topic: Roadmap de Evolução — Refatoração SOLID, Correções & Novas Funcionalidades (TV90)
author: Daniel & Antigravity
branch: main
---

# Roadmap — TV90

## 1. Roteiro Principal — Refatoração SOLID / Clean Code & Correções de Base

O objetivo deste ciclo é modularizar os três monólitos atuais (`servidor/server.js`, `lista/app.js` e `index.html`) de forma incremental e sem regressão, corrigindo gargalos de integridade, performance e bugs de transmissão antes de empilhar novas funcionalidades grandes.

### ✅ Fase 1 — Backend SOLID, Segurança Local & Integridade (`servidor/`) — *Concluída*
- **Suíte de Testes Anti-Regressão (`node:test` + `smokeLive.js`):**
  - 17 testes automatizados cobrindo contratos HTTP/WS, `uid` estável, cascata de canais, backup/restore completo, escrita atômica, SSRF/Origin/413/rate-limit e quarentena de `dead_links`.
- **Divisão em Camadas (SRP / OCP / DIP):**
  - `servidor/config/`: constantes semânticas, limites, timeouts, allowlist do YouTube e fonte única para enums e `videoDupKey`.
  - `servidor/http/`: roteador declarativo `método + path → handler`, parse JSON com erro `413`/`415`, compressão `brotli`/`gzip`, validação de `Origin` e rate limiter.
  - `servidor/repositories/`: persistência assíncrona serializada (`fs/promises`) com gravação atômica + `fsync`, snapshots rotativos e restauração completa preservando `config`, `ativo`, `agregadorTipo`, `showTypes` e `globalRules`.
  - `servidor/services/`: regras de negócio desacopladas, correção do fallback `oEmbed` em `/api/lista/probe`, quarentena inteligente de `dead_links` (3 falhas reais do player ou confirmação `oEmbed` `404/401/403`, ignorando `timeout` transitório) e `yt-dlp` em streaming linha a linha.
  - `servidor/routes/` & `servidor/websocket/`: rotas organizadas por domínio e ponte WebSocket isolada (`ponteHub.js`) com proteção de `Origin` e rate limit em `/ponte/code`.
- **Integridade de Dados & Operação:**
  - Identificadores imutáveis `uid` (`v_<hex>`) substituindo chaves posicionais frágeis em ações em massa (mantendo retrocompatibilidade).
  - Movimentação entre canais sem descarte silencioso, renomeação de canal em cascata completa (grade, fontes, regras, revisão e ignorados) e escolha interativa na exclusão de canal (`Mover para UNKNOWN` vs `Excluir vídeos`).
  - Compressão `brotli`/`gzip`, `ETag` e `/healthz` real integrado ao `HEALTHCHECK` do Docker.

### ✅ Fase 2 — Gerenciador `/lista` Modular & Performance (`lista/`) — *Concluída*
- **Migração para ES Modules Nativos (`lista/main.js`):**
  - Scripts legados (`app.js`, `fontes.js`, `buscar.js`, `config.js`) substituídos por módulos limpos em `core/` (`api.js`, `state.js`), `utils/` (`dom.js`, `filters.js`, `table.js`), `modals/` (`commonModals.js`, `importModal.js`) e `tabs/` (`config.js`, `canais.js`, `grade.js`, `fontes.js`, `revisao.js`, `buscar.js`).
  - Eliminado 100% do acoplamento global implícito via `window.TV90_*` com comunicação via EventBus em `core/state.js`.
- **Consolidação Visual e de CSS (`lista/style.css`):**
  - CSS auditado e reduzido de ~2.007 para ~812 linhas unificando tokens, inputs, pills, badges, barras de filtro, botões, modais e sticky columns (incluindo correções de `.yt-chan-link` hover, `#searchTable` sticky e 12 colunas em `#canaisTable`).
- **Performance de UI & Escala:**
  - Seleção de checkboxes em $O(1)$ (`syncSelectionUI`) sem destruir/redesenhar o `tbody` nas 4 tabelas.
  - Índice `Map` (`itemsByKey`), pré-indexação `_search` ignorando acentos (no texto livre e no modo Regex) e proteção anti-ReDoS com testes automatizados em `node:test`.
  - Paginação, filtragem, ordenação, `facets` e `/api/review/ids` no backend para `/api/review`, com auto-save das edições inline e `reviewCounts` leves em `/api/fontes`.

### ✅ Fase 3 — Player Modular, Higienização & Correções de Transmissão (`index.html` + `player/`) — *Concluída*
- **Higienização e Desacoplamento de Assets (~25.7k linhas):**
  - Externalizar o CSS (~9.1k linhas brutas, limpando CSS órfão dos jogos antigos e do sistema de conquistas removido) e mídias em Base64 (moldura da TV, texturas e SFX) para arquivos estáticos em `player/assets/` com cache longo (`immutable`).
  - Remover código morto e legados descontinuados: resquícios de DOM/flags dos jogos antigos, **sistema de conquistas/selos** (removendo os PNGs em Base64, modais, toasts e lógica de desbloqueio), XHR síncrono de fallback, `document.write` bloqueante do Cast e rotina legada `tv90DownloadStandaloneSite`.
- **Arquitetura Modular Compatível com Smart TVs:**
  - Dividir a lógica do player por domínio (`core`, `scheduler`, `broadcast`, `playback`, `effects`, `ui`, `integrations`) sob `window.TV90`, centralizando o ciclo de vida de timers (`TimerRegistry`), desligando animações/canvas quando invisíveis e preservando `_loadSeq`/`_trSeq`/`_reloadSeq` e todos os contratos com `remote/tv-extra.js`.
- **Correções Funcionais na Transmissão:**
  - **Turno `MADRUGADA` (`00:00–04:59`) & Tela `FORA DO AR`:** corrigir `currentPeriodCode()` e `videoEligible()` no player para reconhecer e filtrar `MADRUGADA` corretamente no modo `Ao Vivo` (evitando que vídeos exclusivos da madrugada toquem durante o dia).
  - **Programa `Encerramento` & Fallback da Madrugada:** migrar os 7 vídeos clássicos de saída do ar para a grade (`tv90_lista.json`) como programa **`Encerramento`** em cada emissora. No modo `Ao Vivo`:
    - Se a emissora **não tiver** programação de `MADRUGADA`, toca o vídeo de `Encerramento` da emissora (se houver) e depois cai em **chiado baixo** com OSD `FORA DO AR` informando o horário de retorno.
    - Se a emissora **tiver** programação de `MADRUGADA`, a janela final **`04:30–04:59`** (faltando 30 min para as 05h) entra com o `Encerramento` da emissora seguido do `FORA DO AR` até as `05:00` (antes de abrir a programação da Manhã).
  - **Programa `Plantão` Dinâmico:** remover o `PLANTAO_ID` hardcoded do JS e passar a usar diretamente os vídeos já cadastrados na grade sob o programa **`Plantão`** (filtrando por emissora e sem acentos).
  - **Filtro de Links Quebrados:** consumir os `dead_links` confirmados no boot/sorteio do player para nunca sortear vídeos, comerciais ou vinhetas sabidamente fora do ar.

---

## 2. Próximas Entregas de Produto (Pós-Base Modular)

### 1. Zapping Rápido, Nova Estática Procedural & Anti-Drift (`Ao Vivo`)
- **Disparo imediato + Transição calibrada (`~750–900ms`):** iniciar o `loadVideoById` no milissegundo zero por trás da transição visual e aquecer em background os canais adjacentes (`CH+` e `CH-`) sem vazamento de áudio nem conflito de timers.
- **Visual de Estática Procedural + Áudios Originais TV90:** renderizar neve/estática procedural viva em `<canvas>` (`Uint32Array`, zero peso de arquivo e zero repetição visual, pausada fora das transições) combinada com os áudios originais encorpados da TV90.
- **Anti-Drift no Modo `Ao Vivo`:** watchdog suave que corrige desvios (`> 12s`, ex.: aba em background) via `seekTo` apenas na transmissão `Ao Vivo` normal (sem interferir em intervalos comerciais de meio de programa, Sessão Especial ou VHS).

### 2. Modal de Guia de Programação (EPG 24h — Atalho `G`) & Modo Cinema / Fullscreen CRT
- **Guia EPG em Modal (`G`):**
  - Substitui a ideia antiga de um canal separado de guia por um modal completo e rápido com abas por emissora, barra de progresso do programa `NO AR AGORA` (`Passaram / Restam`), botão `▶ Sintonizar` e projeção das próximas horas usando sorteio determinístico por dia/turno (`MANHA`, `TARDE`, `NOITE`, `MADRUGADA`).
  - **Horários exatos sem poluição visual:** os intervalos comerciais entram no cálculo matemático dos horários, mas ficam ocultos da listagem visual de programas.
  - **Crédito discreto à fonte:** link discreto para o vídeo/canal de arquivo original do YouTube dentro do Guia/info, sem poluir a tela principal da TV.
- **Modo Cinema / Teatro & Fullscreen com Filtro CRT:**
  - Toggle rápido (`Modo TV ↔ Modo Cinema`) que oculta o gabinete/moldura expandindo a área útil `16:9`, mantendo scanlines/vinheta CRT e o OSD retrô ativos — inclusive dentro do **Fullscreen real** (aplicando `requestFullscreen` no container da tela com `.crt-overlay` interno, e não apenas no `<iframe>`).

### 3. Repaginada do Controle Remoto (`/controle`)
- **Modernização visual e novos controles no celular (`/controle`):**
  - Adicionar botões `◄◄` (`REW`) e `►►` (`FF`), acesso rápido à **`Sessão Especial`** e integração com o **Mini-Guia EPG** mostrando o que está passando em cada emissora antes de zapear.

### 4. Skin "TV Canguru" (TV + Videocassete Embutido) & Estante VHS da Sala (Canal 99)
- **Nova skin/moldura diegética inspirada nas TVs Canguru anos 90 (TV + VCR):**
  - Adicionar os botões físicos **`REW`**, **`FF`** e acesso à **`Sessão Especial`** (com LED indicador aceso quando ativa) na parte inferior da moldura da TV.
- **Estante de Fitas VHS da Sala + Slot Interativo (leve, zero WebGL/3D pesado):**
  - Experiência própria e leve (CSS/WebP, compatível até com Smart TVs) integrada ao acervo real do **Canal 99 — VHS**: prateleira visual de fitas cassete geradas com as thumbs/títulos dos filmes da biblioteca (com opção de virar a caixa para ver detalhes/duração) e animação mecânica da fita entrando no bocal do VCR da TV Canguru com som de mecanismo e OSD `PLAY ► SP`.

### 5. PWA Instalável & Navegação D-Pad (Smart TV / Android TV)
- **App instalável (`manifest.json` + `sw.js`):**
  - Cachear apenas a casca estática do player (`index.html`, `player/style.css`, `player/js/*`, `player/assets/*`), mantendo `/api/*` e `/ponte/*` sempre em rede (`network-only`) para funcionar como app standalone em Android TV, celular e desktop.
- **Polimento de navegação D-Pad:**
  - Padronizar foco visual e navegação por controle remoto (`ArrowUp`/`ArrowDown`/`ArrowLeft`/`ArrowRight`, `Enter`, `Backspace`/`Esc`, `G` para Guia EPG e `F` para Fullscreen) nos menus do player, Sessão Especial e Modal EPG.

### 6. Seletor de Filtros CRT (Presets Visuais)
- **Evolução do toggle `Filtro retrô` (`no-crt-filter`):**
  - Substituir o modo único liga/desliga por um seletor leve de presets em CSS/overlay (compatível com Modo Cinema e Fullscreen): **`Limpo`**, **`Scanlines`** (padrão), **`Trinitron / Phosphor Dots`**, **`VHS Tracking`**, **`P&B`** e **`Fósforo Âmbar/Verde`**, respeitando `tv90-hidden` para pausar animações em segundo plano.

---

## 3. Ideias Futuras (Backlog)

- **Dashboard de Estatísticas & Matriz de Cobertura 2D (`/lista`):**
  - Evoluir e refazer os indicadores atuais de `Dias` e `Horários` da aba `Canais` em um painel analítico completo: heatmap cruzado **`Dia × Turno`** (revelando buracos reais de programação no modo Ao Vivo por emissora, inclusive `MADRUGADA` / `FORA DO AR`), métricas de saúde do acervo, distribuição por tipo/duração e ranking de programas.
- **Grade por Blocos Rígidos + Eventos Sazonais de Calendário:**
  - Grade inspirada no FieldStation42 com blocos de 30min/1h preenchidos automaticamente com vinhetas e comerciais para fechar a hora cheia.
  - **Programação Sazonal Automática:** regras por janela de calendário que destacam ou injetam conteúdos e comerciais temáticos conforme a época do ano (ex.: Natal em Dezembro, Carnaval em Fevereiro, Dia das Crianças/Halloween em Outubro, Copa do Mundo) sem precisar editar a grade manualmente.
- **Peso de sorteio (`weight`) por vídeo/programa:**
  - Campo numérico opcional `weight` (padrão `1`, ex.: `0.25` a `5`) por vídeo ou herdado do `show_name` com override manual, trocando o `Math.random()` uniforme por sorteio ponderado para equilibrar programas com centenas de episódios vs. especiais raros, comerciais clássicos e vinhetas.
- **Logo por emissora:**
  - Upload com redimensionamento leve no navegador (ex.: 64×64 WebP/PNG) para exibir no `/lista/`, no OSD da TV, como marca d'água retrô no canto da tela e nas abas do Modal de Guia EPG.
