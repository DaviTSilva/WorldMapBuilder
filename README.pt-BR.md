# WorldMapBuilder

**Entregue uma história, receba um mapa.**

O WorldMapBuilder lê qualquer texto que descreva um mundo (bíblia de jogo, romance, notas de RPG) e o transforma num mapa de fantasia pronto. Um modelo de linguagem deduz a política e a geografia física. A ferramenta então pinta o terreno com um modelo Stable Diffusion local e desenha por cima, em **SVG em camadas** editável, as fronteiras, cidades, rios, rótulos, legenda e bússola.

![A Ilha do Tesouro: mapa gerado a partir do romance inteiro de Stevenson](docs/images/hero-treasure-island.jpg)

<sub>*A Ilha do Tesouro*, mapeada a partir do [romance inteiro](examples/treasure-island/) (Stevenson, 1883, domínio público) com a versão 0.3.1. O Claude leu o livro pelo Claude Code CLI e escreveu a geografia. A ilha, os rios e as matas foram desenhados por código a partir desse plano. A pintura e cada nome, rota e símbolo são desta ferramenta. As poucas edições manuais estão listadas no [README do exemplo](examples/treasure-island/README.md).</sub>

## Como funciona

Pedir a um modelo de imagem "um mapa de fantasia do meu mundo" falha de jeitos previsíveis: a costa muda a cada geração, o texto vira rabisco e nada garante que a capital fique no rio onde a história diz que ela fica. O WorldMapBuilder trata o problema como **geração estruturada + renderização determinística**:

- **O modelo de linguagem escreve dados, não imagens.** Ele lê a história, raciocina um projeto de geografia em prosa e escreve um **plano de terreno** (massas de terra, serras, rios, lagos, vales, clima) e o `world.json` (nações, cidades, rotas, marcos, regiões), cada item com sua justificativa. Um **validador** confere o resultado contra a geometria e contra a história: cidades em terra, rios que terminam no mar, uma vila que a história põe num vale de fato num vale. Um **autofix** corrige deslizes pequenos, e os erros que restam voltam ao modelo como instruções concretas de reparo.
- **O código desenha a terra.** Um mapa de altura cuja curva de nível é a costa, rios que descem pelo relevo com meandros e deltas, e biomas definidos por latitude, ventos, sombra de chuva e correntes oceânicas. O modelo nunca desenha o litoral.
- **O modelo de imagem fica cercado.** A terra vira um esboço com relevo sombreado e um guia de linhas, e o **SDXL + ControlNet** pinta textura e cor *sobre* eles, por isso a pintura respeita a costa e o relevo dos dados.
- **Tudo em que o leitor precisa confiar é vetor.** Costa, rios, montanhas, árvores, fronteiras, nomes e símbolos são desenhados sobre a pintura a partir do mesmo `world.json`, com um posicionador de rótulos que nunca deixa textos se sobreporem. A arte pode ser refeita ou trocada de estilo sem quebrar o mapa.
- **Livros longos cabem.** Uma varredura sem modelo escolhe os trechos que dizem onde as coisas ficam, e um romance de 372 000 caracteres ou uma saga de milhões é lido num único excerto.

![Pipeline: esboço, guia, pintura, mapa final](docs/images/pipeline-ember-reach.jpg)

<sub>Da esquerda para a direita: o esboço com relevo desenhado a partir do plano de terreno, o guia do ControlNet, a pintura e o mapa final. *The Ember Reach*, a partir de [uma história de duas páginas](examples/ember-reach-terrain/story.md).</sub>

![The Ember Reach: mapa gerado a partir de uma história de duas páginas](docs/images/hero-ember-reach.jpg)

<sub>*The Ember Reach* (0.3.1). Cada nação, cidade, rio e fronteira vem do texto ou está marcada como proposta, com justificativa, no [documento de geografia](examples/ember-reach-terrain/02-geography.md).</sub>

## Resultados

| | treasure-island | ember-reach-terrain | vesper |
|---|---|---|---|
| Fonte | um romance de 372 000 caracteres | uma história de duas páginas | um `world.json` escrito à mão |
| História → mundo validado | 0 erros | 0 erros | 0 erros |
| Rótulos / sem colisão | 73 / **100 %** | 52 / **100 %** | 32 / **100 %** |
| Problemas no QA da composição | 2 | 7 | 5 |
| Esboço + relevo (CPU) | 2,5 s | 3,1 s | 2,3 s |
| Composição do SVG | 0,6 s | 1,6 s | 0,1 s |
| Pintar uma variante (RTX 3060 Ti) | ~40 s | ~40 s | ~40 s |

Os números vêm do `npm run eval`, que o CI repete a cada push, do QA que cada `compose` roda e de execuções reais na GPU. O método, o checklist de fidelidade à história e as limitações estão em [docs/EVALUATION.md](docs/EVALUATION.md).

<table>
<tr>
<td width="50%"><img src="docs/images/detail-treasure-island.jpg" alt="Detalhe em resolução real: Captain Kidd's Anchorage e Skeleton Island"><br><sub>Recorte em resolução real da <i>Ilha do Tesouro</i>: o nome do ancoradouro fica no ancoradouro, o baixio é nomeado ao lado do pontilhado, e a paliçada, a White Rock e o morro da Skeleton Island estão onde o livro os põe.</sub></td>
<td width="50%"><img src="docs/images/detail-ember-reach.jpg" alt="Detalhe do posicionamento de rótulos"><br><sub>Recorte em resolução real do <i>Ember Reach</i>: a cidade-estado de Brask no seu passo sob o Mount Kesh, com os nomes de estrada, mina, cachoeira e rio arranjados uns em volta dos outros.</sub></td>
</tr>
</table>

![Mapa de exemplo Vesper, rótulos em português](docs/images/hero-vesper.jpg)

<sub>*Vesper*: um mapa 16:9 em português, renderizado a partir de um `world.json` escrito à mão. Legenda e rótulos seguem o idioma do mundo.</sub>

## Começo rápido

**Requisitos:** Node.js 20+, Git, ~25 GB livres e GPU NVIDIA com ≥ 8 GB de VRAM. Também dá para apontar `COMFY_URL` para um ComfyUI remoto. Sem GPU, todas as etapas menos a pintura funcionam, e o mapa usa o esboço sombreado como arte.

```bash
git clone https://github.com/DaviTSilva/WorldMapBuilder.git
cd WorldMapBuilder
./setup.sh                    # Windows: dois cliques em setup.cmd
node wmb.mjs doctor           # verifica tudo e diz como corrigir o que falta
node wmb.mjs studio           # interface web em http://127.0.0.1:8787
```

O `setup` instala uv → Python 3.12 → comfy-cli → ComfyUI com o PyTorch certo para a sua GPU. Enquanto isso, baixa os dois modelos (9,4 GB) em paralelo. Com ~150 Mbit/s leva de 12 a 15 minutos, e pode ser rodado de novo se for interrompido. Se você já tem ComfyUI ou ComfyUI Desktop, o `doctor --write` detecta e reaproveita.

**Modelo de linguagem:** use qualquer uma destas opções: `ANTHROPIC_API_KEY`, uma API compatível com OpenAI (`OPENAI_API_KEY` + `WMB_LLM_MODEL`), Ollama, Claude Code (detectado automaticamente) ou o **modo manual**, em que a ferramenta gera os prompts e você cola as respostas de qualquer chat.

O **[Guia de uso](docs/USER_GUIDE.md)** (em inglês) mostra uma execução completa com capturas de tela. Instalações offline, em nuvem ou manuais e a solução de problemas estão em [docs/SETUP.md](docs/SETUP.md).

![Studio](docs/images/studio-final.jpg)

## Linha de comando

```bash
node wmb.mjs build minha-historia.md --style dark-fantasy   # tudo de uma vez
node wmb.mjs new meu-mundo biblia.md resumo.md lore/ --aspect 16:9   # vários arquivos ou pastas
node wmb.mjs new meu-livro meu-romance.pdf --aspect 3:2              # .md .txt .docx .html .pdf
node wmb.mjs add meu-mundo capitulo-novo.md    # depois: a análise é refeita
node wmb.mjs import-base meu-mundo base.png      # opcional: costa tirada de uma imagem aprovada
node wmb.mjs analyze meu-mundo        # história → plano de terreno + world.json validado
node wmb.mjs terrain meu-mundo        # redesenha terra, rios e biomas depois de editar o plano
node wmb.mjs metrics meu-mundo        # métricas de forma
node wmb.mjs sketch  meu-mundo
node wmb.mjs art     meu-mundo --seeds 1,2,3,4
node wmb.mjs pick    meu-mundo 3
node wmb.mjs refine  meu-mundo
node wmb.mjs compose meu-mundo --width 4800
node wmb.mjs critique meu-mundo       # um modelo com visão revisa a pintura
```

## Arquitetura e qualidade

- **Pipeline baseado em arquivos.** Cada etapa lê e grava em `projects/<nome>/`. Etapas concluídas são reaproveitadas, inclusive as chamadas ao LLM.
- **Node ESM com duas dependências de runtime**: `@resvg/resvg-js` para SVG→PNG e `pdfjs-dist` para ler histórias em PDF. São cerca de 5.000 linhas legíveis, que incluem o servidor HTTP, o encoder PNG, o gerador de relevo, a geometria e o posicionamento de rótulos.
- **Provedores intercambiáveis** atrás de uma única função `ask()`: Anthropic (com prompt caching), APIs compatíveis com OpenAI, Ollama, Claude Code e modo manual.
- **171 testes offline**, entre eles o ciclo completo de análise contra um **LLM simulado** que responde com geometria propositalmente quebrada. O teste confirma o autofix, o reparo e a retomada sem chamadas novas ao modelo.
- **Snapshots SHA-256** do esboço, guia, relevo e overlay detectam mudanças não intencionais na renderização.
- **CI** com lint, formatação e testes em Ubuntu e Windows, nas versões 20 e 22 do Node.

Leia [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) e as [ADRs](docs/adr/README.md) (decisões de arquitetura com contexto e trade-offs).

## Limitações e próximos passos

- **O posicionamento de rótulos é guloso.** Os nomes nunca se sobrepõem, mas num ponto lotado um nome ainda pode cruzar uma linha ou ficar de fora. O QA relata cada caso.
- **A etapa do mundo varia entre execuções.** Em quatro execuções na *Ilha do Tesouro*, duas desenharam uma ilha ruim. Rodar a etapa de novo (`analyze --redo world`) e ficar com a melhor resolve.
- **A cobertura compara nomes de forma estrita.** Um lugar mostrado com um nome mais longo ("stockade" como "Stockade & log-house") ainda aparece como faltando.
- **O modo antigo em que o modelo desenha a costa** (`analyze --no-terrain`) gera terra retangular. A 0.3.2 vai corrigir isso.
- **Próximos passos:** a 0.3.2 para esse modo, depois a 0.4 com símbolos mais bonitos, variados e específicos e pacotes temáticos, e então novos estilos visuais, um ou dois por versão.

## Versões

O que cada versão mudou, com mapas de antes e depois e os trade-offs, está nas **[notas de versão](docs/EVOLUTION.md)** (em inglês). A lista linha a linha está no [CHANGELOG](CHANGELOG.md).

- **[0.3.1](docs/EVOLUTION.md#031-maps-that-follow-the-story-2026-12-16): mapas que seguem a história.** Correções e melhorias encontradas ao mapear romances publicados: picos solitários, vales e lagos compridos desenhados como o texto descreve, nomes de região do tamanho da área que nomeiam, entrada em PDF.
- **[0.3.0](docs/EVOLUTION.md#030-an-illustrated-readable-final-map-2026-12-15): um romance inteiro, um mapa legível.** Livros longos lidos por um excerto geográfico; rios, montanhas e árvores vetoriais nítidos sobre uma pintura só de textura; rótulos que nunca se sobrepõem; QA da composição.
- **[0.2.0](docs/EVOLUTION.md#020-terrain-first-2026-12-13): terreno primeiro.** O modelo escreve um plano de terreno e o código desenha costa, rios e clima.
- **[0.1.0](docs/EVOLUTION.md#010-a-story-becomes-a-map-2026-12-13): uma história vira mapa.** O pipeline de cinco etapas, o validador com ciclo de reparo, cinco provedores de modelo e o instalador de um comando.

## Como o projeto foi construído

Eu concebi e dirigi o projeto e o desenvolvi com o **Claude Code** como par de programação. Engenharia assistida por IA faz parte do que o projeto demonstra. As decisões, os trade-offs e a verificação são meus e estão registrados: as ADRs guardam o raciocínio, os testes e snapshots fixam o comportamento e os números em [EVALUATION.md](docs/EVALUATION.md) vêm de execuções reais. As [notas de versão](docs/EVOLUTION.md) contam, versão por versão, o que mudou, o que atrapalhou e como foi resolvido.

## Licenças

O código usa a licença MIT. Os modelos **não** são redistribuídos: o setup os baixa do Hugging Face sob as licenças deles, *SDXL base 1.0* (CreativeML Open RAIL++-M) e *ControlNet-Union-SDXL ProMax* (Apache-2.0). O ComfyUI (GPL-3.0) é instalado como programa separado.

*Read in [English](README.md).*
