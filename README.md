<p align="center">
  <img src="https://raw.githubusercontent.com/notafunnyguysudo/tv90_lista_opensource/refs/heads/main/cover.png" alt="TV90 — reconstrução independente" width="500">
</p>

# TV90 — reconstrução independente

## Sobre o projeto

A TV90 foi uma ideia muito interessante: uma espécie de televisão online, com canais, programação e uma interface que remetia à experiência de navegar pelos canais de TV. Em vez de simplesmente reunir vídeos em uma página, o projeto propunha uma programação organizada, com identidade própria e aquele clima de televisão de outras épocas.

Por considerar a proposta original especialmente criativa e interessante, tomei a liberdade de criar esta reconstrução independente e portátil, buscando preservar a experiência visual e a organização da TV90 para que esse material histórico não se perdesse.

## O que aconteceu com a TV90?

Com o passar do tempo, o site original deixou de estar disponível da mesma forma, e parte dos vídeos que compunham sua programação também saiu do ar. Isso tornou mais difícil revisitar a experiência e consultar o catálogo original.

Para recuperar parte desse trabalho, a playlist e os registros da programação foram resgatados a partir de capturas preservadas no **Internet Archive / Wayback Machine**, com o auxílio de ferramentas de inteligência artificial na análise, recuperação e organização das informações.

A recuperação inicial reuniu **1.002 registros**. Ao verificar os vídeos, porém, constatou-se que aproximadamente 200 deles já não estavam disponíveis no YouTube. Esse levantamento acabou servindo também como ponto de partida para uma nova etapa: procurar outros vídeos relacionados, identificar conteúdos que pudessem complementar a programação e ampliar gradualmente o catálogo para além do material recuperado inicialmente.

Assim, este projeto não se limita a reproduzir uma lista antiga: ele também funciona como uma base de pesquisa e preservação, ajudando a localizar conteúdos que ainda podem ser encontrados e a reconstruir, tanto quanto possível, o acervo associado à proposta original.

## Como executar localmente

O projeto pode ser executado diretamente no próprio computador, sem precisar acessar uma hospedagem. Basta clicar em "Baixar esse site", que baixará um arquivo chamado **`canal90tv.html`** e abri-lo em um navegador. Essa versão foi preparada para permitir a consulta local da interface e do catálogo, mantendo a experiência acessível mesmo quando o site original não estiver disponível. A reprodução dos vídeos, entretanto, depende de eles continuarem acessíveis no YouTube e de uma conexão com a internet.

## Modo TV com controle pelo celular

Na TV original, ao abrir o site numa Smart TV aparecia um QR code: escaneando com o celular, ele virava um controle remoto para ligar a TV, trocar canais e modos e mudar o volume. O `index.html` já tem o lado da TV desse recurso; a pasta `servidor/` traz a parte que faltava:

- **`servidor/server.js`**: servidor Node.js que serve o site e faz a "ponte" (WebSocket) entre a TV e os celulares.
- **`cast/controle.html`**: o controle remoto que abre no celular.
- **`qr/index.html`**: página para digitar o código de 4 números mostrado na TV (alternativa ao QR code).
- **`cast/tv-extra.js`**: mostra o QR code na tela da TV e envia ao celular modo, volume e lista de canais.

Para rodar (precisa do [Node.js](https://nodejs.org) 18 ou mais novo):

```sh
cd servidor
npm install
npm start
```

Depois abra `http://IP-DO-COMPUTADOR:8090` no navegador da TV (ela é detectada e entra no modo TV sozinha). Também dá para forçar o modo TV em qualquer navegador com `http://IP-DO-COMPUTADOR:8090/?sala`. No celular, escaneie o QR code ou acesse `IP-DO-COMPUTADOR:8090/qr` e digite o código. O celular precisa estar na mesma rede da TV e do computador.

O controle tem liga/desliga, canal +/−, volume +/−, mudo, teclado numérico, lista de canais, os modos Clássico/Ao Vivo/Kids/Música, navegação no menu da TV (setas, OK, voltar), legenda, relógio e timer. Vários celulares podem controlar a mesma TV, e o código continua o mesmo quando a TV recarrega a página.

Configuração opcional por variáveis de ambiente: `PORT` (padrão `8090`), `SITE_DIR` (pasta do site, padrão a pasta do repositório) e `DATA_FILE` (onde ficam salvas as TVs pareadas, padrão `servidor/data/salas.json`).

### Com Docker

Para rodar num servidor caseiro (ou em qualquer máquina com [Docker](https://docs.docker.com/get-docker/)) sem instalar o Node.js:

```sh
docker compose up -d --build
```

O site fica em `http://IP-DO-COMPUTADOR:8090` (e o gerenciador de lista em `http://IP-DO-COMPUTADOR:8090/lista/`). Para usar outra porta, troque o lado esquerdo de `"8090:8090"` no `docker-compose.yml`. As TVs pareadas (`salas.json`), a lista editada (`tv90_lista.json`), fontes e fila de revisão ficam salvos diretamente na pasta local `./data` (mapeada para `/data` no container), permitindo recriar ou apagar o container sem perder alterações. Para atualizar depois de um `git pull`, rode o mesmo comando de novo.

## Modificações deste fork

Sobre a base histórica de [`notafunnyguysudo/tv90_lista_opensource`](https://github.com/notafunnyguysudo/tv90_lista_opensource), o servidor Docker e controle remoto de [`KsmKayk/tv90_lista_opensource`](https://github.com/KsmKayk/tv90_lista_opensource) e ideias/acervo inicial de fontes de [`tvsaudadeseternas/tvsaudadeseternas.github.io`](https://github.com/tvsaudadeseternas/tvsaudadeseternas.github.io), este repositório adiciona um gerenciador completo em **`/lista/`** para manter a programação sem editar arquivos manualmente nem reconstruir o container:

- **Gerenciador de Grade (`/lista/` — aba `Grade Atual`)**:
  - Tabela com cabeçalho fixo (*sticky*), ordenação por qualquer coluna, paginação padrão de 100 itens e badges coloridos por emissora, dia, horário e flags (`Kids` / `Música`).
  - Busca textual e filtros multi-valor com *pills* removíveis (Programa com *autocomplete*, Emissora, Dia, Horário e Flag).
  - **Preview de vídeo** ao clicar no título (ou `▶`) e abertura do canal do YouTube em nova aba ao clicar no nome do canal.
  - **Edição individual e em lote** com seleção parcial estilo Excel (*indeterminate* / `— Manter atual —`), preservando campos não alterados, além de exclusão em lote com confirmação.
  - **`+ Adicionar` em 2 etapas** via `yt-dlp` (com fallback automático via `oEmbed` + edição manual para vídeos com restrição de idade), detectando duplicados e permitindo classificar linha a linha antes de salvar.
  - **Importar e Exportar (`Grade JSON/TSV`, `Fontes JSON`, `Backup Completo JSON`)**: na importação, faz pré-análise contra a base atual (chave composta `id + canal + dia + horarios`), permite filtrar por emissora, escolher itens em checklist manual e aplicar nos modos **Só novos (Mesclar)**, **Atualizar duplicados** ou **Substituir tudo**.
  - **Checador de links mortos**: verifica em lote via `oEmbed` quais vídeos estão indisponíveis/privados (`OFFLINE`) sem apagar nada automaticamente, limpando o status conforme os vídeos são removidos.
- **Fontes Monitoradas (aba `Fontes` · `servidor/fontes.js`)**:
  - Cadastro de canais e playlists do YouTube com padrão sugerido, limites configuráveis livres para **1ª sync** e **demais syncs**, **duração mínima/máxima (em minutos)**, **Regras Globais** + regras adicionais por fonte, ordenação nas colunas, **Log da última sincronização** e agendamento automático por **dias da semana + horário exato**.
- **Fila de Revisão e Ignorados (aba `Revisão`)**:
  - Colunas separadas (**Vídeo**, **Fonte**, **Duração**), filtros por Fonte, Duração e Emissora, ordenação por coluna, **exclusão direta (`🗑`)** sem passar por Ignorados e **edição/aprovação rápida dentro do modal de Preview**.
- **Performance & Player**:
  - Entrega dinâmica de `/tv90_lista_completa.js` e respostas JSON grandes comprimidas com **`gzip`** nativo (`zlib`), além do controle de volume pelo *scroll* do mouse na TV.
- **Persistência desacoplada do container (`./data`)**:
  - `tv90_lista_completa.json` permanece na raiz apenas como *seed* inicial; todas as alterações ao vivo são gravadas em `./data/` (ignorado no `.gitignore`) e servidas dinamicamente em `/tv90_lista_completa.js` assim que a página da TV é atualizada.

## Sobre o conteúdo e os direitos autorais

Este é um projeto independente, sem vínculo, afiliação, parceria ou autorização do Canal 90 ou de seus responsáveis. A iniciativa é uma homenagem à ideia original e uma tentativa de preservar e tornar acessível sua estrutura histórica.

O projeto não hospeda nem distribui os arquivos de vídeo. O catálogo contém links que direcionam para vídeos disponibilizados no YouTube, plataforma que mantém seus próprios mecanismos para denúncias e solicitações de remoção de conteúdo protegido por direitos autorais. Caso algum titular de direitos ou responsável pelo conteúdo se sinta incomodado com a presença de determinado link, poderá utilizar os mecanismos oficiais do YouTube para solicitar a análise e, quando aplicável, a remoção do vídeo. O projeto respeitará solicitações legítimas relacionadas ao conteúdo referenciado.

## Sobre a versão reconstruída

Durante a adaptação, alguns elementos do projeto original foram retirados ou ajustados. **A seção/pedido de doações foi removida**, assim como outros elementos que não eram necessários para a finalidade desta reconstrução.

A intenção é manter o foco na experiência de navegação, nos canais, na programação e na descoberta dos vídeos, sem apresentar esta versão como se fosse o serviço original.

---

**Em resumo:** esta é uma reconstrução independente, feita por apreço à ideia da TV90. A proposta é preservar sua memória, recuperar o que ainda pode ser recuperado e ampliar o catálogo com referências a vídeos que continuam disponíveis, respeitando os mecanismos de direitos autorais da plataforma onde eles estão hospedados.
