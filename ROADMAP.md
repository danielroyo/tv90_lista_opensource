---
date: 2026-12-08
topic: Roadmap de Evolução — TV90 Gerenciador (/lista/) & Player
author: Daniel & Antigravity
branch: fontes_manager
---

# Roadmap — TV90

Lista de melhorias e funcionalidades planejadas para a evolução do gerenciador `/lista/`, do backend (`servidor/server.js`, `servidor/fontes.js`) e do player da TV (`index.html`).

*(Concluídos recentemente: Blocos 1 e 3 completos, paginação nas 3 abas + fix da barra flutuante `0 selecionados`, **Bloco A** [gzip + importação composta/granular] e **Bloco B** [evolução completa da aba Fontes].)*

---

## 📺 Bloco C — Player da TV (`index.html`) & Integração com `/lista/`

- **Reuso contínuo do `YT.Player` no desktop (`loadVideoById`)**:
  - Ativar a reutilização do mesmo `<iframe>` no desktop durante a troca de canais em vez de destruí-lo e recriá-lo a cada zapping (validando atualização de `duration`, `title`, proporção/aspect-ratio e áudio), deixando a troca de canais mais rápida.
- **Auto-report passivo de vídeos quebrados/bloqueados**:
  - Conectar `skipBrokenVideo` no `index.html` ao backend (`POST` silencioso no `servidor/fontes.js` → `dead_links.json`) quando o player detectar erro real de reprodução (`onError` 100/101/150/153, `duration=0`, timeout).
  - Diferenciar visualmente no `/lista/` a flag de motivo (`OFFLINE` vs `EMBED_BLOCKED`), mantendo todos agrupados sob o mesmo filtro **Indisponíveis**.
- **Atalho "Abrir no YouTube" no segundo exato**:
  - Ação/atalho que lê `currentTime` do vídeo atual, pausa ou desliga a TV para evitar áudio duplicado e abre `youtube.com/watch?v=<id>#t=<sec>s` em nova aba.
- **Reorganizar pastas `cast/` + `qr/` em `remote/`**:
  - Unificar os arquivos do modo TV e controle remoto (`cast/*` e `qr/index.html`) em uma única pasta `remote/`, mantendo no `servidor/server.js` as rotas `/cast`, `/qr` e `/controle` funcionando sem quebrar links.
