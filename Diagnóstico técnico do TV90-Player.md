# Diagnóstico Técnico Consolidado — TV90 (Player)

Este documento unifica a auditoria estrutural, o mapeamento de dependências internas e os problemas críticos de boot/performance do arquivo principal (`index.html`), servindo como base única para o plano de refatoração incremental do projeto.

---

## 1. Visão Geral e Diagnóstico Arquitetural

* **Dimensões:** `index.html` possui ~2,78 MB e 27.379 linhas. O bloco principal de JavaScript concentra ~15.287 linhas (~2,48 milhões de caracteres), ~479 funções nomeadas e ~1.976 declarações de variáveis (`const`, `let`, `var`).
* **Padrão Atual (Monólito Encapsulado):** O script principal roda em uma única IIFE (*Immediately Invoked Function Expression*) sintaticamente válida (`node --check`). Embora proteja o escopo global contra poluição acidental, todas as funcionalidades compartilham o mesmo ambiente léxico e dezenas de variáveis mutáveis.
* **Causa Raiz dos Problemas:** O gargalo não é apenas o tamanho do arquivo, mas o **alto acoplamento**. Fluxos como troca de canal (`changeChannel() → loadCurrentChannel() → handshake YouTube → signalVideoStarted() → timers/watchdog/histórico/OSD → goToNextVideoInChannel()`) misturam regras de programação, controle do iframe, interface e temporizadores.

### Áreas Funcionais Concentradas no Monólito
1. **Núcleo de Reprodução (Playback):** YouTube iframe, handshake, eventos, watchdog e recuperação de falhas.
2. **Programação e Seleção (Scheduler):** `CHANNELS`, elegibilidade, sorteio justo por `show_name`, regra 30%/70% de continuidade e memória de assistidos (`tv90_vistos`).
3. **Motor de Transmissão (Broadcast):** Programação realista, comerciais, Corujão, Plantão e checkpoints.
4. **Interface e Controles (UI):** Energia, canais, volume, OSD, configurações e menus (`umModel`, `renderMenu`, `handleMenuAction`, `attachMenuHandlers`).
5. **Jogos:** Pong, Snake e Enduro (loops de Canvas e áudio).
6. **Efeitos Visuais e Áudio:** CRT, chiado, antenas, chuva, VHS e `AudioContext`.
7. **Experiência e Gamificação:** Conquistas, tutoriais, histórico e estatísticas.
8. **Integrações:** Salas, controle remoto, pareamento, QR Code, teclado virtual e Chromecast.

---

## 2. Problemas Técnicos e Bugs Críticos Identificados

### A. Acoplamento e Ciclo de Vida
* **Reprodução acoplada à Programação:** O player decide o próximo vídeo, gerencia o iframe, trata erros e atualiza a UI nos mesmos fluxos interdependentes.
* **Jogos acoplados ao Núcleo:** O player consulta diretamente flags individuais (`pongActive`, `snakeActive`, `enduroActive`) em vez de uma interface unificada.
* **Menus acoplados ao Estado Interno:** Funções de menu leem e mutam estados internos de múltiplas áreas diretamente.
* **Timers Espalhados:** ~31 `setInterval`, ~198 `setTimeout` e ~11 `requestAnimationFrame` distribuídos sem gerenciamento centralizado de ciclo de vida/limpeza. *(Nota: os mecanismos existentes de proteção por sequência — `_loadSeq`, `_trSeq`, `_reloadSeq` — são positivos e devem ser preservados).*
* **Pré-carregamento Ambíguo:** `preEnabled()` retorna `false` (desativando `preSchedule()` e `preMake()`), enquanto `preBoot()` mantém fluxo próprio de pré-carregamento inicial. Necessita documentação antes de qualquer extração.

### B. Boot, Performance e Código Morto
* **XHR Síncrono no Fallback:** Caso `tv90_lista_completa.js` falhe, o boot usa `XMLHttpRequest` síncrono (`async = false`), travando a *main thread* (crítico em Smart TVs).
* **`document.write` no Chromecast:** Injeção bloqueante e depreciada do SDK do Google Cast quando `?cast` está presente.
* **Assets Inline e Código Morto:** Moldura da TV (`TV_FRAME_DATA_URL`) e imagens em Base64 embutidas direto no JS/HTML (sobrecarregando parse/memória), favicon duplicado, ~2.000 linhas de CSS monolítico e DOM/CSS mortos de interfaces desativadas (`#apoioCard`, `#modalBeer`, `#modalContact`).
* **Recálculo Excessivo de Layout:** `updateTvMaxHeight` acumula `ResizeObserver`, `MutationObserver`, múltiplos eventos de janela e `setInterval`.

---

## 3. Mapa Inicial de Estado e Contratos Globais

### Estados Centrais (Ponto de Partida)
| Estado | Alterado por | Consumido por | Responsabilidade Futura |
| :--- | :--- | :--- | :--- |
| `currentChannel` | Controle de canais e programação | Player, menus, OSD, aplicativo | **Scheduler** |
| `currentMode` | Configurações e seleção de modos | Scheduler, menus, player | **Mode Manager** |
| `powered` | Controle de energia | Player, jogos, efeitos, aplicativo | **TV Core** |
| `volume` | Controle de volume | Player, áudio, menus | **Audio / Playback** |
| `isTransitioning` | Fluxos de transição e reprodução | Player, menus, pré-carregamento | **Playback** |
| `pongActive` / `snakeActive` / `enduroActive` | Respectivos jogos | Player, controles, pré-carregamento | **GameManager** |

### Contratos de Integração (`window`) — Preservar Compatibilidade
* **Dados da Biblioteca:** `window.TV90_LIBRARY_JSON`, `window.TV90_REMOVIDOS`, `window.TV90_C90`, `window.TV90_COMMERCIAL_VIDEOS`.
* **API Pública Exposta:** `TV90_BRAIN_VER`, `tv90Ratio`, `tv90PreSet`, `tv90PreOn`, `antennaSignalLevel`, `antennaGame`, `rainGame`, `creditosAbrir`, `tv90DownloadStandaloneSite`, `tv90CelBack`, `tv90ApoioVisto`, `tv90Shortcut`, `openInfoModal`, `tv90IntroSound`, `tv90AppReveal`, `tv90AppHoldOn`, `salaStartIntro`, `salaSetVisual`, `salaGetVisual`, `salaClockOn`, `salaSetClock`, `tv90PairShown`, `tv90Pair`, `tv90OpenNumpad`, `salaTouchMenuClose`, `tv90AppKey`, `tv90AppBack`, `tv90Cast`, `tv90FsAsk`, `tv90StatLento`, `__onGCastApiAvailable`.

> **Regra de Ouro:** Essas interfaces devem permanecer intactas durante a refatoração para não quebrar controle remoto, aplicativo, salas e Chromecast. Internamente, passarão a delegar chamadas para controladores específicos.

---

## 4. Decisões Técnicas e Arquitetura Alvo

* **Não reescrever do zero:** Risco alto de regressão, especialmente em compatibilidade com Smart TVs.
* **Não migrar agora para React/Vue ou TypeScript:** Resolver primeiro fronteiras de responsabilidade e contratos em JavaScript nativo.
* **Compatibilidade de Entrega:** Modularizar o código-fonte, mas manter opção de gerar bundle clássico (sem exigir ES Modules nativos em TVs antigas).

### Módulos Alvo Propostos
`TV90 Core` · `Playback` · `Scheduler` · `Broadcast` · `UI` · `Games (GameManager)` · `Effects` · `Experience` · `Integrations` · `Shared Services (Timers, Persistência, Áudio, Eventos, Config)`

---

## 5. Roadmap de Refatoração Incremental

1. **Fase 1 — Preparação, Segurança e Higienização de Boot:**
   * Construir o **Mapa Completo de Estado e Dependências** (criação, escrita, leitura e módulo dono).
   * Documentar `preBoot()` vs `preEnabled()` e criar checklist/testes de regressão dos fluxos principais.
   * *Quick wins de baixo risco:* corrigir XHR síncrono, `document.write`, remover código morto de doação/contato e externalizar assets Base64.
2. **Fase 2 — Extrair Funcionalidades Independentes:** Efeitos visuais/sonoros, serviço de áudio, Jogos (criando o `GameManager`), conquistas e tutoriais.
3. **Fase 3 — Configurações e Interface:** Centralizar persistência e configurações; desacoplar apresentação de ações em menus e OSD.
4. **Fase 4 — Programação e Conteúdo:** Separar `Scheduler` e `Broadcast` (comerciais, programação realista, corujão, plantão) do motor de reprodução.
5. **Fase 5 — Núcleo de Reprodução (`Playback`):** Extrair YouTube iframe, handshake, watchdog, transições e padronizar ciclo de vida de timers preservando `_loadSeq`/`_trSeq`/`_reloadSeq`.
6. **Fase 6 — Integrações:** Isolar Chromecast, salas, pareamento e controle remoto mantendo os wrappers em `window`.
7. **Fase 7 — Otimização e Validação:** Medir memória/carregamento, avaliar *lazy loading* e validar em navegadores e Smart TVs.