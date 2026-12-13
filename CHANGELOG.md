# Changelog

All notable changes to this project. Format: [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

## [0.1.0] — 2026-12-13

First public release.

### Added
- Five-stage pipeline: analyse (LLM) → sketch → paint (ComfyUI SDXL + ControlNet Union) → refine → compose (layered SVG/PNG).
- Staged analysis (digest → geography design → world.json) with validator, autofix and up to three repair rounds; finished stages are reused.
- Providers: Anthropic (prompt caching), OpenAI-compatible, Ollama, Claude Code CLI, manual paste-by-hand.
- Collision-aware label placement with layout statistics; legend translations (en, pt, es, fr, de, it) and per-world overrides.
- Studio browser UI with live job log, world.json editor with live validation, variant picker and deep links.
- One-command installer (uv → Python → comfy-cli → ComfyUI) with parallel resumable model downloads; `doctor` with HDD detection and ComfyUI Desktop reuse.
- ComfyUI kept warm between steps; all seeds queued at once.
- Examples `vesper` (hand-authored, Portuguese) and `ember-reach` (manual-provider run with every intermediate answer).
- Tests: geometry, validator, mock-LLM analysis loop, rendering thresholds, Studio security, golden-output snapshots. CI on Ubuntu and Windows.
