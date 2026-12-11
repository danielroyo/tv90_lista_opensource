# Diagnóstico Técnico Consolidado — TV90

**Objetivo do documento:** Consolidar a auditoria técnica estática do projeto TV90 (arquitetura, segurança, integridade de dados, performance, SOLID/Clean Code e escopo de testes) como base para geração de roadmap executável e refatoração evolutiva.  
**Restrição operacional:** Não reescrever o projeto do zero. Adotar refatoração evolutiva preservando o comportamento atual.

---

## 1. Diagnóstico de Arquitetura

### Pontos fortes a preservar
- Dependência externa única (`ws`).
- Gravação atômica via arquivo temporário + `rename`.
- Injeção de dependências já iniciada em `servidor/fontes.js` (`createFontesManager`).
- Escape de HTML consistente no cliente (`esc()`).
- WebSocket com heartbeat e reconexão com backoff.
- Container Docker executando como usuário não-root.

### Problemas estruturais
- **Monólitos com acoplamento alto:**
  - `servidor/server.js` (~1.400 linhas): concentra HTTP, roteamento (`rota` com ~800 linhas de `if` encadeados), regras da grade, parser de TSV, scraping (`yt-dlp`), persistência, estáticos e ponte WebSocket.
  - `lista/app.js` (~1.250–2.300 linhas): concentra filtros, tabelas, modais, importação, edição em lote, canais, métricas e chamadas de API em um único fluxo.
  - `index.html` (~27.378 linhas / 2,78 MB): mistura lógica de TV, menus, Cast, conquistas, jogos e ~2 MB de mídia em base64.
- **Estado global e acoplamento implícito:** Frontend sem ES Modules comunicando via `window.*` (`window.TV90_MGR`, `window.TV90_FONTES`, etc.), dependendo da ordem de carregamento de scripts.
- **Fonte de verdade duplicada:** Enums, chave de duplicata (`videoDupKey`) e parser de TSV duplicados entre cliente e servidor (com divergências já existentes).
- **Modelo de dados frágil:** Dados desnormalizados (3.559 entradas para 3.268 IDs únicos), identidade baseada em posição de array (`canal::id::índice`) e inicialização frágil em `fontesMgr` dependente de TDZ (*Temporal Dead Zone*).
- **Arquivos e documentação defasados:** `README.md` referencia `cast/` e `qr/` em vez de `remote/`; `servidor/data/tv90_lista.json` é cópia obsoleta de `data/tv90_lista.json`.

---

## 2. Problemas Técnicos Identificados

### Críticos (resolver antes de qualquer refatoração)
1. **Segurança das APIs e CSRF:**
   - Endpoints administrativos (`/api/lista/*`, `/api/canais/*`, `/api/review/*`, `/api/fontes/*`) abertos sem autenticação/autorização.
   - Handlers fazem `JSON.parse` do corpo cru sem validar `Content-Type` nem `Origin`, expondo rotas `POST` (incluindo `mode: replace`) a CSRF mesmo em `localhost:8090`.
   - Pareamento do controle remoto usa código de 4 dígitos sem rate limit em `/ponte/code?c=`.
   - **WebSocket não valida `Origin`.**
2. **SSRF no `yt-dlp`:**
   - URLs de importação e `PATCH /api/fontes/:id` aceitam `http(s)` sem restrição de domínio (permite acesso a rede interna / SSRF).
3. **Risco real de perda de dados:**
   - `rename` executado sem `fsync`.

### Importantes (bugs funcionais, integridade e operação)
1. **Integridade de dados:**
   - **Chaves posicionais em lote:** Ações em lote usam índice calculado no `GET /api/lista`; qualquer mutação concorrente desloca índices e altera o vídeo errado.
   - **Mover vídeos entre canais descarta itens em silêncio:** Dedup no destino usa apenas `id`, removendo da origem sem inserir no destino e ainda somando no contador `updated`.
   - **Backup/restauração incompleto:** `replace` perde `ativo` dos canais e ignora `showTypes`; merge de fontes ignora `globalRules`.
   - **Referências órfãs de canal:** Renomear/excluir canais não atualiza fontes, regras nem fila de revisão; `addVideosToLista` recria canais excluídos.
   - **Ciclo de vídeos mortos incompleto:** Player não consome `TV90_REMOVIDOS` e erros transitórios de rede (`timeout`, `travado`) são gravados como `OFFLINE` permanente.
2. **I/O síncrono e memória:**
   - `fs.readFileSync`, `fs.writeFileSync` e `fs.renameSync` travam o event loop (especialmente com `review.json` de 14,6 MB).
   - `runYtDlp` acumula todo `stdout`/`stderr` em memória sem limite explícito de tamanho ou itens.
3. **Promessas e erros não tratados:**
   - ~205 blocos `catch {}` vazios no player.
4. **Operação em Docker:**
   - `yt-dlp` preso à versão do repositório Alpine sem rotina de atualização.
   - `HEALTHCHECK` consulta apenas arquivo estático (`/qr`), ignorando falhas de escrita ou lista vazia.

### Melhorias
- **Performance na UI:** **Cada clique em checkbox redesenha a tabela inteira.**
- **`lerCorpo`:** Concatena chunks como string (risco com caracteres multibyte) e devolve `null` ao estourar limite em vez de retornar `413`.
- **Busca:** Não normaliza acentos no modo texto e aceita regex do usuário sem proteção contra ReDoS.
- **Nomenclatura e UX:** Mistura PT/EN e `snake_case`/`camelCase`; `alert()` misturado com modais; revisar ciclo de vida de `AudioContext`/Canvas nos jogos.

---

## 3. Violações de SOLID / Clean Code

| Princípio | Onde | Como corrigir |
|---|---|---|
| **SRP** (Responsabilidade Única) | `server.js`, `servidor/fontes.js`, `lista/app.js`, `index.html` | Separar backend em `routes/`, `services/`, `repositories/` e `websocket/`; no frontend, dividir em ES Modules por aba/funcionalidade |
| **OCP** (Aberto/Fechado) | `rota` (~800 linhas de `if`), enums espalhados, modos do player | Tabela de rotas (método + path → handler), módulo único de enums e contratos de registro para módulos do player |
| **ISP** (Segregação de Interface) | `window.TV90_MGR` expõe ~25 funções para consumidores que usam poucas; `createFontesManager` mistura HTTP com domínio | Expor interfaces mínimas por consumidor; separar camada de roteamento (`handleApi`) do serviço de domínio |
| **DIP** (Inversão de Dependência) | Handlers chamando `spawn('yt-dlp')`, `fetch`, `fs` síncrono e globais diretamente | Replicar injeção de dependências (`store`, `youtube`, `clock`) já iniciada em `createFontesManager` |
| **DRY** (Não se repetir) | `videoDupKey`, parser de TSV, `lerCorpo + JSON.parse + try/catch` repetido ~25x | Centralizar regras em módulo compartilhado ou endpoint `/api/meta`; criar middleware/helper único para leitura de JSON |
| **Números mágicos** | Espalhados no servidor e cliente: `16384`, `30 MB`, `120 s`, concorrência `12` e `6`, `6000 ms`, `30 cmds/s`, `150 ms` | Extrair para objeto/módulo central de configuração com nomes semânticos e valores documentados |

---

## 4. Oportunidades de Performance

### Alto retorno imediato
- **Busca e seleção:** Pré-indexar strings normalizadas no fetch e usar `Map` por chave em vez de `find()` em loop ($O(K \times N)$).
- **HTTP e estáticos:** Adicionar `ETag` e compressão (`gzip`/`brotli`) no `index.html` (2,78 MB → ~1,58 MB) e arquivos estáticos.
- **I/O assíncrono e streaming:** Migrar `fs.*Sync` para `fs/promises` com debounce nas gravações; processar `stdout` do `yt-dlp` em streaming por linha com limite de saída e concorrência configurável (2–3).

### Evolução sob demanda (conforme escala)
- **Paginação e filtro no backend para `/api/review`:** Evitar baixar e re-renderizar ~19,9 mil itens (~1 MB gzip) a cada ação na Revisão.
- **Externalização de mídia no player:** Extrair ~2 MB de base64 do `index.html` para arquivos com cache longo e carregar jogos/extras sob demanda.
- **Persistência:** Manter JSON por enquanto; avaliar NDJSON ou SQLite apenas se a fila de revisão ultrapassar ~50 mil itens.

---

## 5. Propostas de Novas Funcionalidades

| Funcionalidade | Descrição | Valor agregado |
|---|---|---|
| **Snapshots automáticos + Restauração completa** | Backup rotativo antes de ações destrutivas e diário, restaurando `ativo`, `showTypes` e `globalRules`, com desfazer | Elimina o maior risco de perda de dados |
| **Auditoria / Validador de integridade** | Checagem contínua de `SEG_A_SEX`, vídeos sem tipo/programa, IDs divergentes, referências órfãs e buracos de cobertura | Transforma correções manuais em validação permanente |
| **Quarentena de vídeos mortos** | Marcar vídeo como morto só após $N$ falhas, remover do bundle do player, retestar periodicamente e permitir restaurar | Fecha o ciclo de `dead-report` sem falsos positivos |
| **Auth leve + proteção CSRF** | PIN/token para `/lista` e `/api/*`, validação de `Origin`/`Content-Type` e rate limit no pareamento | Corrige vulnerabilidades críticas sem prejudicar o uso em LAN |
| **Central de tarefas + SSE** | Fila unificada para sync, importação e dead-check com cancelamento e progresso via Server-Sent Events | Elimina polling, race conditions e dessincronização entre abas |

---

## 6. Estratégia e Escopo de Testes (Pré-requisito para Refatoração)

Criar suíte de testes de caracterização utilizando `node:test` (nativo do Node) e os JSONs reais como fixtures **antes** de iniciar refatorações estruturais.

### Cenários prioritários obrigatórios
- [ ] Seleção aleatória de vídeos.
- [ ] Troca de canais.
- [ ] Filtros de programação (incluindo `SEG_A_SEX`, dia, horário e busca textual).
- [ ] Persistência (leitura, escrita atômica, falha de gravação e arquivo corrompido).
- [ ] Importação e exportação (incluindo `replace`, `merge`, `ativo`, `showTypes` e `globalRules`).
- [ ] Pareamento de dispositivos (código, token de sala e rate limit).
- [ ] Comunicação WebSocket (conexão, validação de `Origin`, heartbeat e comandos).
- [ ] Execução e compatibilidade do player em Smart TVs.

---

## 7. Diretrizes para Geração do Novo Roadmap

### Travas técnicas (o que NÃO fazer agora)
- **Não** reescrever `index.html` (player) — alto risco de regressão.
- **Não** migrar para TypeScript, React/Vue ou SQLite antes de modularizar o JavaScript atual com ES Modules.

### Ordem lógica recomendada de fases
1. **Fase 0 — Estanque de risco e correções rápidas:** Validação de domínio (allowlist SSRF) nas URLs do `yt-dlp`, `Content-Type`/`Origin` (HTTP e WS), `fsync` na gravação atômica, `/healthz` real no Docker e remoção de redraw completo da tabela ao clicar em checkbox.
2. **Fase 1 — Integridade de dados + Suíte de testes:** `uid` estável no lugar de índice, `videoDupKey` única, correção da movimentação entre canais e backup completo, referência de canal por ID e implementação dos testes prioritários (`node:test`).
3. **Fase 2 — Modularização (Backend e Gerenciador):** Quebrar `server.js` em camadas (`routes/`, `services/`, `repositories/`, `websocket/`), extrair números mágicos para config central, migrar para `fs/promises`, criar wrapper único de `fetch` e migrar `lista/` para ES Modules com interfaces enxutas (fim dos `window.*`).
4. **Fase 3 — Escala e Funcionalidades:** Paginação em `/api/review`, Central de tarefas + SSE, quarentena de vídeos mortos, auditoria da biblioteca e auth leve.
5. **Fase 4 — Player (`index.html`) e Normalização:** Análise prévia das dependências internas do player, externalização de mídia base64, isolamento de jogos/menus sob demanda e separação de vídeo vs. colocação na grade.