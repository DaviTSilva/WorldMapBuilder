# 0006 — Local ComfyUI, installed and kept warm by the tool

**Status:** Accepted

## Context

Painting needs SDXL and a ControlNet (9.4 GB of weights), PyTorch built for the user's GPU, and a runtime that can execute the graph. Asking users to install Python, pick a CUDA build and assemble ComfyUI by hand would break the 20-minute setup goal. Loading the models also takes 30–200 s, which made every step slow when the server was started and stopped per command.

## Decision

- Use **ComfyUI** as the execution engine through its HTTP API, with graphs built in code (`src/paint/workflows.mjs`).
- `wmb setup` reuses an existing ComfyUI if it finds one (Comfy Desktop, an earlier install, `COMFY_DIR`); otherwise it installs **uv** into `.tools/`, a private Python 3.12 venv, **comfy-cli**, and lets `comfy install` choose the matching PyTorch. The models download in parallel with the install (6 range connections each, resumable).
- Keep an auto-started server **alive** between commands (`comfy.keepAlive`); record its PID; `wmb comfy stop` stops it. A server the user started is never touched.
- Warn when models would live on a spinning disk.

## Consequences

- One command from zero to a working painter in ~15 minutes on a typical connection; nothing installed system-wide.
- After the first step, every painting step skips the model load.
- A background process keeps ~2–5 GB of VRAM/RAM until stopped; this is documented and reported by `wmb comfy status`.
- Remote or cloud ComfyUI also works by setting `COMFY_URL`.
