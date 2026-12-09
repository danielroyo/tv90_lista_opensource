---
date: 2026-12-09
topic: Roadmap de Evolução — TV90 Gerenciador (/lista/) & Player
author: Daniel & Antigravity
branch: fontes_manager
---

# Roadmap — TV90

## Melhorias de UI/UX (Concluídas):

- [x] Esconder o ID do Vídeo nas tabelas Grade Atual e Revisão (mantido no tooltip e modais).
- [x] Paginação minimalista (`<` e `>`) com `title` / `aria-label` em todas as abas.
- [x] Responsividade para tablet vertical com scroll horizontal, primeira coluna travada (`sticky left-0`) e `whitespace-nowrap` em pills, horários e ações.
- [x] **Aba Canais:**
  - [x] Escala de 4 cores (cinza, vermelho, amarelo, verde) em Dias e Horários baseada na razão sobre a média do próprio canal (com `%` no tooltip).
  - [x] Pills de Dias e Horários centralizadas.
  - [x] Controles do card superior invertidos (`Todos / Ativos / Inativos / Busca` na esquerda e criação de canal na direita).
- [x] **Aba Grade Atual:**
  - [x] Ordem dos filtros unificada (`Busca / Duração Min-Max / Programa / Tipo / Emissora / Dia / Horário / Flag / Canal YT`), com busca `-palavra` e toggle Regex (`.*`).
  - [x] Pills clicáveis para alternar `Incluir` / `≠ Exceto`, com `Limpar filtros` na frente da linha de pills.
  - [x] Largura das colunas ajustada (Programa `222px`, Canal/Emissora `84px`, Canal YT `78px`, Ações `74px`).
  - [x] `Checar Erros` no topo direito, com confirmação antes de executar, progresso exibido apenas durante a execução e botão `X` para interromper e salvar erros parciais; filtro `Erros (N)`.
  - [x] Modal Editar Vídeos com nome do vídeo no topo, ordem `Programa, Tipo, Emissora, Dia, Horários, Flags` e pills coloridas (com estado `keep` em lote).
- [x] **Aba Revisão:**
  - [x] Filtros unificados no mesmo padrão da Grade Atual (`Busca / Duração Min-Max / Programa / Tipo / Emissora / Dia / Horário / Flag / Fonte`), com pills `Incluir / ≠ Exceto` e busca com `-palavra` / Regex (`.*`).
  - [x] `"Todos na Fila"` transformado em botão toggle com ícone de alerta + badge numérico (desligado por padrão).
  - [x] Campo **Tipo** incluído no Preview na ordem `Programa / Tipo / Emissora / Dia / Horário / Flag`.


---

## Evolução de Grade, Canais & Modo VCR (Fases)

### Fase 2 — Identidade de Emissora & Canal 40 — Locadora / VHS
- **Vinhetas de transição por emissora (`vinheta` / bumps)**:
  - Permitir cadastrar vídeos curtos (2–60s) do tipo `vinheta` associados a cada emissora (ex.: plim-plim da Globo, vinheta do SBT, Manchete, MTV).
  - Integrar ao fluxo de intervalo do player: `[Programa] → [Vinheta da emissora] → [Comerciais] → [Vinheta] → [Próximo Programa]`, com fallback silencioso caso a emissora ainda não tenha vinhetas cadastradas.
- **Canal 40 — Locadora / VHS (como canal normal inicialmente)**:
  - Criar o Canal 40 dedicado a `filme` (mantendo 100% YouTube gerenciado pelo `/lista/`).
  - Regra própria de início: ao sintonizar, sortear `startOffset` apenas no **comecinho** do filme (ex.: 0% a 10% da duração ou primeiros 3–5 min), evitando cair no final/meio avançado.
  - Suporte a vinhetas temáticas de locadora antes do filme (ex.: *"Rebobine antes de devolver"* / *"Pirataria é crime"*).

### Fase 3 — Controles VCR (Teclado + `/controle`) & Filtros Minimalistas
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

### Fase 4 — Skin "TV Canguru" (TV + Videocassete Embutido)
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
- **Grade por blocos rígidos com preenchimento automático**: inspirada no FieldStation42 (blocos de 30min/1h preenchidos automaticamente com vinhetas e comerciais para fechar a hora cheia).
