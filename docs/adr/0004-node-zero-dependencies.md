# 0004 — Node.js with one runtime dependency

**Status:** Accepted; amended by [0007](0007-pdf-input-with-pdfjs.md), which adds `pdfjs-dist` to read PDF stories

## Context

The tool is meant to be downloaded by non-developers (writers, game masters) and set up in under 20 minutes on Windows, macOS or Linux. The painting side already requires Python, PyTorch and ComfyUI; the orchestration side should add as little as possible.

## Decision

- Write the orchestrator, renderer, installer and web UI in modern Node.js (ES modules, Node ≥ 20).
- Allow one runtime dependency, **`@resvg/resvg-js`** (prebuilt binaries), to rasterise SVG without a browser.
- Implement the small things in-house: `.docx` reading (a ~30-line zip reader + inflate), PNG encoding, the HTTP server, Server-Sent Events, the resumable downloader.

## Consequences

- `npm install` is fast and has no native build step; the supply-chain surface is one package.
- The same SVG renders identically on every OS (no font hinting or browser differences beyond installed fonts).
- In-house code must be tested and kept small; it is (each piece is under ~150 lines).
- Dev-only tooling (ESLint, Prettier) is used for quality and does not ship to users.
