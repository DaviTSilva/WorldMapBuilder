# Contributing

Thanks for your interest! The project is small on purpose; these notes keep it that way.

## Development setup

```bash
npm install          # dev tools only (eslint, prettier); the runtime needs one package
npm run check        # lint + format check + tests — must pass before a PR
```

No GPU or API key is needed for development: the tests use a mock LLM server and never call ComfyUI.

## Where things live

See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md#source-layout). In short: `src/core` is pure and stage-agnostic, `src/analysis` talks to language models, `src/render` is deterministic SVG/PNG, `src/paint` talks to ComfyUI, `src/setup` installs and diagnoses.

## Conventions

- Plain Node ESM, no build step, no new runtime dependencies without an ADR in `docs/adr/`.
- `world.json` is the contract between stages; schema changes need `docs/WORLD_FORMAT.md` and `src/core/schema.mjs` updated together.
- Rendering changes: run `UPDATE_SNAPSHOTS=1 npm test`, look at the written diff images, and say in the PR why the output changed.
- Analysis/prompt changes: include the before/after of `npm run eval`.
- Quality gate: `npm test` fails if an example gets worse on the numbers in `tests/quality-baseline.json` (validator, labels, shape metrics). If a change improves them, refresh with `npm run quality -- --write` in the same PR.
- Formatting is Prettier's; don't hand-format.

## Commit messages

Imperative, short subject (`render: curve nation labels along medial axis`), body explaining *why*.
