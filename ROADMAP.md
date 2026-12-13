---
date: 2026-12-09
topic: Roadmap de Evolução — TV90 Gerenciador (/lista/) & Player
author: Daniel & Antigravity
branch: fontes_manager
---

# Roadmap — TV90

## Próximos passos
- **Aba `Buscar` integrada no `/lista/` (YouTube Search → Fontes / Revisão)**:
  - **Barra de busca:** campo de pesquisa (texto ou operadores como `intitle:"..."`), seletor de Tipo (`Vídeos`, `Playlists`, `Canais`, `Todos`), Limite (`20`, `50`, `100`), checkbox `Ocultar já conhecidos` e filtro de duração (para `Vídeos`).
  - **Tabela de resultados:** Checkbox · **Título** (1ª coluna de dados, com preview para vídeo ou link externo para playlist/canal) · **Tipo** (badge `Vídeo` / `Playlist` / `Canal`) · **Duração / Info** · **Canal YT** · **Status local** (`Grade`, `Revisão`, `Ignorados`, `Fontes`) · **Ações**.
  - **Ações (por linha e em lote):** vídeos vão para a **Revisão** (`POST /api/review/import` com `sourceName = "Busca · <termo>"`); playlists/canais vão para **Fontes** (`POST /api/fontes`, salvos como inativos em lote ou abrindo o modal pré-preenchido no clique individual).
  - **Backend (`POST /api/search`):** busca via `yt-dlp --flat-playlist --dump-json` usando o filtro `sp` do YouTube quando houver tipo específico e cruzando IDs/URLs com a base atual.

---

## Evolução de Grade, Canais & Modo VCR (Fases)

### Fase 1 — Identidade de Emissora & Canal 40 — Locadora / VHS
- **Vinhetas de transição por emissora (`vinheta` / bumps)**:
  - Permitir cadastrar vídeos curtos (2–60s) do tipo `vinheta` associados a cada emissora (ex.: plim-plim da Globo, vinheta do SBT, Manchete, MTV).
  - Integrar ao fluxo de intervalo do player: `[Programa] → [Vinheta da emissora] → [Comerciais] → [Vinheta] → [Próximo Programa]`, com fallback silencioso caso a emissora ainda não tenha vinhetas cadastradas.
- **Canal 40 — Locadora / VHS (como canal normal inicialmente)**:
  - Criar o Canal 40 dedicado a `filme` (mantendo 100% YouTube gerenciado pelo `/lista/`).
  - Regra própria de início: ao sintonizar, sortear `startOffset` apenas no **comecinho** do filme (ex.: 0% a 10% da duração ou primeiros 3–5 min), evitando cair no final/meio avançado.
  - Suporte a vinhetas temáticas de locadora antes do filme (ex.: *"Rebobine antes de devolver"* / *"Pirataria é crime"*).

### Fase 2 — Controles VCR (Teclado + `/controle`) & Filtros Minimalistas
- **Atalhos de teclado estilo Videocassete (sem poluir a tela da TV)**:
  - **`REW` (Ver do começo)**: volta o vídeo atual para `00:00` (`seekTo(0)`) exibindo OSD retrô `◄◄ REW 00:00`.
  - **`FF` (Próximo vídeo)**: avança para o próximo vídeo do canal/filtro atual (`►► NEXT`) sem precisar trocar de canal.
  - **`PLAY/PAUSE` (ou `REC` — botão/atalho exato a definir) — Filtro / Modo Fita**: abre um menu OSD enxuto e translúcido no canto da tela (fonte `VT323`, sem pausar o vídeo de fundo), navegável por setas + Enter ou clique, com 3 opções diretas:
    1. **`TRAVAR NESTE PROGRAMA`** *(pré-selecionado)*: trava imediatamente no programa que está passando (ex.: apertar o botão 2x ou botão + Enter).
    2. **`FILTRAR TIPO NESTE CANAL`**: lista apenas os `tipos` disponíveis no canal atual (ex.: `DESENHO`, `SERIE`, `VARIEDADES`) para assistir só aquele gênero na emissora.
    3. **`ESCOLHER PROGRAMA (MARATONA)`**: linha de busca rápida (`BUSCAR: ___`) + lista de programas de toda a biblioteca (independente do canal), rodando episódios em sequência como playlist/fita.
  - **Comportamento ao ativar o filtro**:
    - O OSD fecha na hora e mostra aviso rápido de 3s (ex.: `► FITA: CHAVES` ou `► SBT · DESENHO`).
    - Se o vídeo atual já bate com o filtro, continua tocando sem cortar; se não bate, pula para o primeiro vídeo compatível (começando do `00:00` na maratona).
  - **`EJECT` (Sair do filtro)**: limpa o filtro/maratona ativa (`⏏ EJECT · TV AO VIVO`) e retorna imediatamente para a grade normal da TV ao vivo.
- **Espelhamento no Controle Remoto (`/controle`)**:
  - Expor os mesmos comandos (`REW`, `FF`, `PLAY/PAUSE` ou `REC`, `EJECT`) de forma discreta no celular, mantendo a tela da TV limpa.
- **Pontos a definir na implementação**:
  - Definir se o botão/atalho principal do modo fita/filtro será `PLAY/PAUSE` (toggle/reapertar) ou `REC`.
  - Definir se trocar de canal (`CH+` / `CH-`) durante uma maratona faz `EJECT` automático ou mantém o filtro até apertar `EJECT`.
  - Definir se durante o modo maratona os comerciais são pulados (estilo fita VHS) ou mantidos entre episódios.

### Fase 3 — Skin "TV Canguru" (TV + Videocassete Embutido)
- **Nova skin/moldura diegética inspirada nas TVs Canguru anos 90 (TV + VCR)**:
  - Adicionar os botões físicos **`REW`**, **`FF`**, **`PLAY/PAUSE` (ou `REC`)** (com LED indicador aceso quando há filtro/maratona ativa) e **`EJECT`** na parte inferior da moldura da TV, ligados diretamente às ações já validadas na Fase 3.
  - **Slot de fita VHS interativo**: clicar no slot funciona como entrada dedicada para o **Canal 40 — Locadora / VHS** (mesmo canal da Fase 2, mas com entrada física/temática diferenciada).

---

## Ideias Futuras (Backlog)

- **Peso de sorteio (`weight`) por vídeo/programa**:
  - **Para que serve:** Equilibrar a frequência de aparição na grade da TV quando um programa ou canal tem centenas de episódios e acaba dominando o shuffle, ou para dar destaque a especiais raros, comerciais clássicos e vinhetas sem precisar duplicar entradas.
  - **Como funcionaria:** Campo numérico opcional `weight` (padrão `1`, ex.: `0.25` a `5`) salvo por vídeo — ou herdado do `show_name` com override manual por vídeo, seguindo o mesmo padrão do `tipo`. No player (`index.html`), a escolha aleatória passa a fazer sorteio ponderado (weighted random sampling) usando `weight` como peso relativo em vez de `Math.random()` uniforme, mantendo compatibilidade total (`weight = 1`) com todos os itens atuais.
- **Logo por emissora**: upload com redimensionamento leve no navegador (ex.: 64×64 WebP/PNG) para exibir no `/lista/`, no OSD da TV, como marca d'água retrô no canto da tela e no futuro Guide Channel.
- **Canal Guia de Programação (Guide Channel)**: canal dedicado (ex.: Canal 03 ou 98) inspirado nos guias de TV a cabo dos anos 90 (e no conceito de Guide Channel do FieldStation42), exibindo em tela retrô a grade do que está passando ao vivo em cada emissora com trilha de fundo.
- **Consolidação visual e de CSS no `/lista/`**: auditar e unificar classes de pills, badges, barras de filtro, botões de ação e células de tabela entre todas as abas (`Canais`, `Grade`, `Fontes`, `Revisão` e `Buscar`), eliminando duplicações e garantindo 100% de consistência visual.
- **Grade por blocos rígidos com preenchimento automático**: inspirada no FieldStation42 (blocos de 30min/1h preenchidos automaticamente com vinhetas e comerciais para fechar a hora cheia).
