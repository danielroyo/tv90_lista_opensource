---
date: 2026-12-13
topic: Roadmap de Evolução — TV90 Gerenciador (/lista/) & Player
author: Daniel & Antigravity
branch: main
---

# Roadmap — TV90

## Próximos passos

### 1. Repaginada do Controle Remoto (`/controle`)
- **Modernização visual e novos controles no celular (`/controle`):**
  - Adicionar botões `◄◄` (`REW`) e `►►` (`FF`) e acesso rápido à **`Sessão Especial`**.
  - Mini-guia no celular mostrando o que está passando em cada emissora antes de zapear.

### 2. Skin "TV Canguru" (TV + Videocassete Embutido)
- **Nova skin/moldura diegética inspirada nas TVs Canguru anos 90 (TV + VCR):**
  - Adicionar os botões físicos **`REW`**, **`FF`** e acesso à **`Sessão Especial`** (com LED indicador aceso quando ativa) na parte inferior da moldura da TV.
  - **Slot de fita VHS interativo**: clicar no slot funciona como entrada dedicada para o **Canal 99 — VHS** (entrada física/temática diferenciada).

---

## Ideias Futuras (Backlog)

- **Peso de sorteio (`weight`) por vídeo/programa**:
  - **Para que serve:** Equilibrar a frequência de aparição na grade da TV quando um programa ou canal tem centenas de episódios e acaba dominando o shuffle, ou para dar destaque a especiais raros, comerciais clássicos e vinhetas sem precisar duplicar entradas.
  - **Como funcionaria:** Campo numérico opcional `weight` (padrão `1`, ex.: `0.25` a `5`) salvo por vídeo — ou herdado do `show_name` com override manual por vídeo, seguindo o mesmo padrão do `tipo`. No player (`index.html`), a escolha aleatória passa a fazer sorteio ponderado (weighted random sampling) usando `weight` como peso relativo em vez de `Math.random()` uniforme, mantendo compatibilidade total (`weight = 1`) com todos os itens atuais.
- **Logo por emissora**: upload com redimensionamento leve no navegador (ex.: 64×64 WebP/PNG) para exibir no `/lista/`, no OSD da TV, como marca d'água retrô no canto da tela e no futuro Guide Channel.
- **Canal Guia de Programação (Guide Channel)**: canal dedicado (ex.: Canal 03 ou 98) inspirado nos guias de TV a cabo dos anos 90 (e no conceito de Guide Channel do FieldStation42), exibindo em tela retrô a grade do que está passando ao vivo em cada emissora com trilha de fundo.
- **Consolidação visual e de CSS no `/lista/`**: auditar e unificar classes de pills, badges, barras de filtro, botões de ação e células de tabela entre todas as abas (`Config`, `Canais`, `Grade`, `Fontes`, `Revisão` e `Buscar`), eliminando duplicações e garantindo 100% de consistência visual.
- **Grade por blocos rígidos com preenchimento automático**: inspirada no FieldStation42 (blocos de 30min/1h preenchidos automaticamente com vinhetas e comerciais para fechar a hora cheia).
