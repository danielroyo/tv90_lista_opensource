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

### Fase 2 — Gerenciador `/lista` Modular & Performance (`lista/`)
- **Migração para ES Modules Nativos:**
  - Fatiar `lista/app.js` (~2.240 linhas) e scripts auxiliares em módulos com responsabilidades claras: `api.js`, `state.js`, `utils/dom.js`, `tabs/config.js`, `tabs/canais.js`, `tabs/grade.js`, `tabs/fontes.js`, `tabs/revisao.js` e `tabs/buscar.js`.
  - Eliminar o acoplamento global implícito via `window.TV90_MGR` / `window.TV90_FONTES`.
- **Consolidação Visual e de CSS (`lista/style.css`):**
  - Auditar e unificar classes de pills, badges, barras de filtro, botões de ação, modais e células de tabela entre todas as abas (`Config`, `Canais`, `Grade`, `Fontes`, `Revisão` e `Buscar`), eliminando duplicações.
- **Performance de UI & Escala:**
  - Eliminar o redraw completo da tabela ao clicar em checkboxes de seleção.
  - Pré-indexar strings normalizadas (ignorando acentos) + proteção contra ReDoS no filtro Regex e busca com `Map` ($O(1)$).
  - Paginação e filtragem no backend para `/api/review` (evitando trafegar e renderizar dezenas de milhares de itens de uma vez).

### Fase 3 — Player Modular, Higienização & Correções de Transmissão (`index.html`)
- **Higienização e Desacoplamento de Assets (~25.7k linhas):**
  - Externalizar o CSS (~2.000 linhas) e mídias em Base64 (~2 MB, como moldura da TV e texturas) para arquivos estáticos com cache longo.
  - Remover código morto (resquícios de DOM/flags dos jogos antigos removidos, modais desativados, XHR síncrono de fallback e `document.write` do Cast).
- **Arquitetura Modular Compatível com Smart TVs:**
  - Dividir a lógica do player por domínio (`core`, `playback`, `scheduler`, `broadcast/commercials`, `effects`, `ui/osd`, `integrations/remote`), centralizando o ciclo de vida de timers e preservando `_loadSeq`/`_trSeq`/`_reloadSeq` e todos os contratos públicos em `window.*`.
- **Correções Funcionais na Transmissão:**
  - **Turno `MADRUGADA`:** corrigir `currentPeriodCode()` e `videoEligible()` no player para reconhecer e filtrar `MADRUGADA` corretamente no modo `Ao Vivo` (evitando que vídeos exclusivos da madrugada toquem durante o dia).
  - **Filtro de Links Quebrados:** consumir os `dead_links` confirmados no boot/sorteio do player para não sortear vídeos sabidamente fora do ar.
  - **Plantão & Corujão Configuráveis:** remover IDs e canais hardcoded no JavaScript, permitindo gerenciar pools de Plantão e vídeos de Corujão por emissora.

---

## 2. Próximas Entregas de Produto (Pós-Base Modular)

### 1. Zapping Instantâneo / Buffer Inteligente de Canais Vizinhos
- Com o núcleo de `playback` desacoplado na Fase 3, reestruturar o pré-carregamento aquecendo em background os canais adjacentes (`CH+` e `CH-`) para reduzir o tempo de troca de canal a quase zero, sem vazamento de áudio nem conflito de timers.

### 2. Repaginada do Controle Remoto (`/controle`)
- **Modernização visual e novos controles no celular (`/controle`):**
  - Adicionar botões `◄◄` (`REW`) e `►►` (`FF`) e acesso rápido à **`Sessão Especial`**.
  - Mini-guia no celular mostrando o que está passando em cada emissora antes de zapear.

### 3. Skin "TV Canguru" (TV + Videocassete Embutido) & Entrada Especial VHS
- **Nova skin/moldura diegética inspirada nas TVs Canguru anos 90 (TV + VCR):**
  - Adicionar os botões físicos **`REW`**, **`FF`** e acesso à **`Sessão Especial`** (com LED indicador aceso quando ativa) na parte inferior da moldura da TV.
  - **Slot de fita VHS interativo:** animação e transição mecânica própria ao clicar/inserir a fita como jeito especial e temático de entrar no **Canal 99 — VHS** (abrindo espaço para evoluir a experiência VHS no futuro).

---

## 3. Ideias Futuras (Backlog)

- **Dashboard de Estatísticas & Matriz de Cobertura 2D (`/lista`):**
  - Evoluir e refazer os indicadores atuais de `Dias` e `Horários` da aba `Canais` em um painel analítico completo: heatmap cruzado **`Dia × Turno`** (revelando buracos reais de programação no modo Ao Vivo por emissora), métricas de saúde do acervo, distribuição por tipo/duração e ranking de programas.
- **Grade por Blocos Rígidos + Eventos Sazonais de Calendário:**
  - Grade inspirada no FieldStation42 com blocos de 30min/1h preenchidos automaticamente com vinhetas e comerciais para fechar a hora cheia.
  - **Programação Sazonal Automática:** regras por janela de calendário que destacam ou injetam conteúdos e comerciais temáticos conforme a época do ano (ex.: Natal em Dezembro, Carnaval em Fevereiro, Dia das Crianças/Halloween em Outubro, Copa do Mundo) sem precisar editar a grade manualmente.
- **Peso de sorteio (`weight`) por vídeo/programa:**
  - Campo numérico opcional `weight` (padrão `1`, ex.: `0.25` a `5`) por vídeo ou herdado do `show_name` com override manual, trocando o `Math.random()` uniforme por sorteio ponderado para equilibrar programas com centenas de episódios vs. especiais raros, comerciais clássicos e vinhetas.
- **Logo por emissora:**
  - Upload com redimensionamento leve no navegador (ex.: 64×64 WebP/PNG) para exibir no `/lista/`, no OSD da TV, como marca d'água retrô no canto da tela e no futuro Guide Channel.
- **Canal Guia de Programação (Guide Channel):**
  - Canal dedicado (ex.: Canal 03 ou 98) inspirado nos guias de TV a cabo dos anos 90 (e no Guide Channel do FieldStation42), exibindo em tela retrô a grade do que está passando ao vivo em cada emissora com trilha sonora de fundo.
