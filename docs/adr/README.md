# Architecture Decision Records

Short records of the decisions that shaped WorldMapBuilder: the context, what was decided, and what it cost.
Format: [Michael Nygard's ADR template](https://cognitect.com/blog/2011/11/15/documenting-architecture-decisions).

| # | Decision | Status |
|---|---|---|
| [0001](0001-world-json-single-source-of-truth.md) | `world.json` is the single source of truth; the painting carries no text | Accepted |
| [0002](0002-staged-analysis-with-validator-in-the-loop.md) | Staged LLM analysis with a code validator in the loop | Accepted |
| [0003](0003-conditioning-the-painter.md) | Condition the painter with a hill-shaded sketch and a line-art guide | Accepted |
| [0004](0004-node-zero-dependencies.md) | Node.js with one runtime dependency | Accepted, amended by 0007 |
| [0005](0005-provider-abstraction-with-manual-fallback.md) | Interchangeable LLM providers, with a manual fallback | Accepted |
| [0006](0006-local-comfyui-managed-by-the-tool.md) | Local ComfyUI, installed and kept warm by the tool | Accepted |
| [0007](0007-pdf-input-with-pdfjs.md) | Read PDF stories with pdf.js | Accepted |
