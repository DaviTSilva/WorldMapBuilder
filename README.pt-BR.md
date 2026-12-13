# WorldMapBuilder

**Entregue uma história, receba um mapa.**

O WorldMapBuilder lê qualquer texto que descreva um mundo (bíblia de jogo, capítulo de livro, notas de RPG) e o transforma num mapa de fantasia pronto. Um modelo de linguagem deduz a política e a geografia física. A ferramenta então pinta o terreno com um modelo Stable Diffusion local e desenha por cima, em **SVG em camadas** editável, as fronteiras, cidades, rios, rótulos, legenda e bússola.

![The Ember Reach: mapa gerado a partir de uma história de duas páginas](docs/images/hero-ember-reach.jpg)

<sub>*The Ember Reach*, gerado a partir de [uma história de duas páginas](examples/ember-reach/story.md). Cada nação, cidade, rio e fronteira vem do texto ou está marcada como proposta, com justificativa, no [documento de geografia](examples/ember-reach/02-geography.md).</sub>

## Por que é interessante

Pedir a um modelo de imagem "um mapa de fantasia do meu mundo" falha de jeitos previsíveis: a costa muda a cada geração, o texto vira rabisco e nada garante que a capital fique no rio onde a história diz que ela fica. O WorldMapBuilder trata o problema como **geração estruturada + renderização determinística**:

- **O LLM escreve dados, não imagens.** Ele produz o `world.json`: polígonos, cadeias de picos, rios e cidades, cada um com sua justificativa. Um **validador** confere a geometria: cidades em terra, rios que terminam no mar, nações vizinhas que compartilham vértices exatos. Um **autofix** corrige deslizes pequenos, e os erros que restam voltam ao modelo como instruções concretas de reparo.
- **O modelo de imagem fica cercado.** A geometria vira um esboço com relevo sombreado e um guia de linhas. O **SDXL + ControlNet** pinta *sobre* esse guia, e por isso a pintura respeita a costa e as cordilheiras dos dados.
- **Tudo em que o leitor precisa confiar é vetor.** Fronteiras, nomes e símbolos nunca são pintados. Eles são desenhados depois, a partir do mesmo `world.json`, com um posicionador de rótulos que evita colisões. A arte pode ser refeita ou trocada de estilo sem quebrar o mapa.

![Pipeline: esboço, guia, pintura, refino, composição](docs/images/pipeline-ember-reach.jpg)

## Resultados

| | ember-reach | vesper |
|---|---|---|
| História → mundo validado | 0 erros, 1 aviso intencional | 0 erros |
| Rótulos / sem colisão | 35 / **100 %** | 28 / **93 %** |
| Esboço + relevo (CPU) | 1,6 s | 1,4 s |
| Composição do SVG | < 0,1 s | < 0,1 s |
| Pintar uma variante (RTX 3060 Ti) | ~40 s | ~38 s |
| Refino ×1,5 | 77 s | 77 s |

Os números vêm do `npm run eval`, que o CI repete a cada push, e de execuções reais na GPU. O método, o checklist de fidelidade à história e as limitações estão em [docs/EVALUATION.md](docs/EVALUATION.md).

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
node wmb.mjs add meu-mundo capitulo-novo.md    # depois: a análise é refeita
node wmb.mjs import-base meu-mundo base.png      # opcional: costa tirada de uma imagem aprovada
node wmb.mjs analyze meu-mundo        # história → world.json validado
node wmb.mjs sketch  meu-mundo
node wmb.mjs art     meu-mundo --seeds 1,2,3,4
node wmb.mjs pick    meu-mundo 3
node wmb.mjs refine  meu-mundo
node wmb.mjs compose meu-mundo --width 4800
```

## Arquitetura e qualidade

- **Pipeline baseado em arquivos.** Cada etapa lê e grava em `projects/<nome>/`. Etapas concluídas são reaproveitadas, inclusive as chamadas ao LLM.
- **Node ESM com uma única dependência de runtime** (`@resvg/resvg-js`). São cerca de 5.000 linhas legíveis, que incluem o servidor HTTP, o encoder PNG, o gerador de relevo, a geometria e o posicionamento de rótulos.
- **Provedores intercambiáveis** atrás de uma única função `ask()`: Anthropic (com prompt caching), APIs compatíveis com OpenAI, Ollama, Claude Code e modo manual.
- **70 testes offline**, entre eles o ciclo completo de análise contra um **LLM simulado** que responde com geometria propositalmente quebrada. O teste confirma o autofix, o reparo e a retomada sem chamadas novas ao modelo.
- **Snapshots SHA-256** do esboço, guia, relevo e overlay detectam mudanças não intencionais na renderização.
- **CI** com lint, formatação e testes em Ubuntu e Windows, nas versões 20 e 22 do Node.

Leia [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) e as [ADRs](docs/adr/README.md) (decisões de arquitetura com contexto e trade-offs).

## Como o projeto foi construído

Eu concebi e dirigi o projeto e o desenvolvi com o **Claude Code** como par de programação. Engenharia assistida por IA faz parte do que o projeto demonstra. As decisões, os trade-offs e a verificação são meus e estão registrados: as ADRs guardam o raciocínio, os testes e snapshots fixam o comportamento e os números em [EVALUATION.md](docs/EVALUATION.md) vêm de execuções reais.

## Licenças

O código usa a licença MIT. Os modelos **não** são redistribuídos: o setup os baixa do Hugging Face sob as licenças deles, *SDXL base 1.0* (CreativeML Open RAIL++-M) e *ControlNet-Union-SDXL ProMax* (Apache-2.0). O ComfyUI (GPL-3.0) é instalado como programa separado.

*Read in [English](README.md).*
