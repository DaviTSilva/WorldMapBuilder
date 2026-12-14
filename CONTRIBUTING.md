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

## Branches and pull requests

The project follows a light git flow:

| Branch | Purpose |
|---|---|
| `main` | Released, tested code. Only updated by a PR from `develop`, after the whole set of changes has been tested together. |
| `develop` | Integration branch. Every change lands here first. |
| `feat/…`, `fix/…`, `docs/…`, `ci/…` | One branch per change, cut from `develop`, merged back into `develop` by PR after review. |

CI runs on every PR to `develop` or `main` and on every push to them. When a change depends on another that is still in review, branch from that one and say so in the PR description.

## Commit messages

Imperative, short subject (`render: curve nation labels along medial axis`), body explaining *why*.
