# Setup guide

## What gets installed (and why)

| Piece | What it is | Why WorldMapBuilder needs it | Size |
|---|---|---|---|
| **Node.js 20.16+** | JavaScript runtime | Runs WorldMapBuilder itself (analysis, geometry, SVG). Two npm dependencies: `@resvg/resvg-js` (SVG→PNG, prebuilt binary) and `pdfjs-dist` (reads PDF stories). | ~30 MB |
| **Git** | version control | `comfy-cli` clones ComfyUI with it | small |
| **uv** | single-binary Python manager | Creates an isolated Python 3.12 so nothing touches your system Python. Downloaded automatically. | ~20 MB |
| **comfy-cli** | official ComfyUI command-line installer | Installs ComfyUI and picks the PyTorch build that matches your GPU/driver (CUDA 13.0 on current NVIDIA drivers) | small |
| **ComfyUI** | node-based Stable-Diffusion engine with an HTTP API | The painter. WorldMapBuilder talks to it through its API; it starts it on demand and stops it afterwards. | ~1 GB + PyTorch ~3 GB |
| **SDXL 1.0 base** `sd_xl_base_1.0.safetensors` | image model | Paints terrain in the chosen style | 6.94 GB |
| **ControlNet Union SDXL ProMax** `controlnet-union-sdxl-promax.safetensors` | control model | Locks the painting to the guide line-art (coasts, ranges, rivers) so the AI cannot move the geography | 2.51 GB |

Total ≈ 15–20 GB of disk. **Install on an SSD**: ComfyUI streams model weights from disk, and on a spinning HDD the first painting can take 10+ minutes instead of ~1 (setup and doctor warn when the target is an HDD). Models live in `comfyui/ComfyUI/models/{checkpoints,controlnet}`.

## One-command install

```
Windows:      setup.cmd            (installs Node.js with winget if missing)
macOS/Linux:  ./setup.sh
any OS:       node wmb.mjs setup
```

Options (`node wmb.mjs setup ...`):

| Flag | Meaning |
|---|---|
| `--prefix <dir>` | where to put ComfyUI (default `./comfyui`) |
| `--fresh` | ignore any ComfyUI found on the machine and install a new one |
| `--models-only` | keep the ComfyUI that was found, only fetch missing models |
| `--models-dir <dir>` | take the two model files from this folder instead of downloading (offline / second computer). Hard-linked when on the same disk (instant, no extra space), copied otherwise |

Behaviour:
1. Looks for an existing ComfyUI: a previous WorldMapBuilder install, **Comfy Desktop**, or `COMFY_DIR`. If found, it is reused and only the missing models are added.
2. Otherwise installs uv → Python 3.12 venv → comfy-cli → `comfy install --nvidia --fast-deps` (or `--m-series` / `--cpu`).
3. Model downloads start immediately and run **in parallel** with the install (6 connections, resumable in 64 MB pieces; sizes are verified). `HF_ENDPOINT=https://hf-mirror.com` switches to a mirror, `HF_TOKEN` is sent if set.
4. Writes `wmb.config.json` and runs `wmb doctor`.

Time budget on ~150 Mbit/s: uv + Python 1 min · comfy-cli + ComfyUI + PyTorch 4–6 min · models 9.4 GB ≈ 8–10 min (overlapping) → **~12–15 min**. On 50 Mbit/s expect ~30 min — the download is the bottleneck, nothing else. You can pre-download the two files once and use `--models-dir` on other machines.

## Verify

```
node wmb.mjs doctor      # checks Node, GPU, ComfyUI, models, nodes, language-model provider
node wmb.mjs selftest    # runs the bundled example end-to-end (first run is slower: models load)
```

## Language model for the analysis step

WorldMapBuilder chooses the provider automatically in this order: `ANTHROPIC_API_KEY` → `OPENAI_API_KEY` → local Ollama → `claude` CLI → manual. Force one with `--provider` or `WMB_LLM_PROVIDER`.

| Provider | Variables |
|---|---|
| `anthropic` | `ANTHROPIC_API_KEY`; optional `WMB_LLM_MODEL` (default `claude-sonnet-5-5`) |
| `openai` | `OPENAI_API_KEY`, `WMB_LLM_MODEL` (required), optional `WMB_LLM_BASE_URL` (OpenRouter, LM Studio, vLLM, Gemini's OpenAI endpoint…) |
| `ollama` | `WMB_LLM_MODEL` (e.g. `qwen2.5:32b`); local models under ~30B often need extra repair rounds |
| `claude-cli` | needs the `claude` command logged in (Claude Code) — no key |
| `manual` | no key: `wmb analyze <name>` writes `projects/<name>/manual/<stage>.prompt.md`; paste it into any chat model and save the reply as the file named in the message (`01-digest.json`, `02-geography.md`, `world.json`); run the command again to continue |

Cost/size: a typical story needs 3 calls (~8 k + ~16 k + ~25 k output tokens) plus 0–3 short repair calls. Long stories (>150 k characters) are truncated.

## No NVIDIA GPU / small GPU / remote GPU

- **Remote or cloud ComfyUI**: `COMFY_URL=http://host:8188` (any ComfyUI that has the two models and a recent version). Auto-start is skipped when the server is reachable.
- **6 GB GPU**: add `"extraArgs": ["--lowvram"]` under `comfy` in `wmb.config.json`; use `--scale 1.25` in `refine`.
- **No AI at all**: run `analyze → sketch → compose`. The composed map uses the hill-shaded sketch as its art. Still a complete, labelled SVG.

## Using an existing ComfyUI

Open it normally (it listens on `127.0.0.1:8188`) — WorldMapBuilder will use that server. Or set `comfy.dir` + `comfy.python` in `wmb.config.json` (or `COMFY_DIR`, `COMFY_PYTHON`) to let it start and stop ComfyUI itself. It needs the nodes `SetUnionControlNetType`, `ControlNetApplyAdvanced`, `VAEEncodeTiled`, `VAEDecodeTiled` (ComfyUI ≥ 0.3 has them). Model file names are configurable (`comfy.checkpoint`, `comfy.controlnet`), so you may use another SDXL checkpoint you prefer.

## Manual install (if the script cannot be used)

```bash
pip install comfy-cli
comfy --workspace=./comfyui/ComfyUI install --nvidia          # or --amd / --m-series / --cpu
# models → comfyui/ComfyUI/models/checkpoints/sd_xl_base_1.0.safetensors
#        → comfyui/ComfyUI/models/controlnet/controlnet-union-sdxl-promax.safetensors
#   https://huggingface.co/stabilityai/stable-diffusion-xl-base-1.0/resolve/main/sd_xl_base_1.0.safetensors
#   https://huggingface.co/xinsir/controlnet-union-sdxl-1.0/resolve/main/diffusion_pytorch_model_promax.safetensors   (rename on save)
npm install
node wmb.mjs doctor --write
```

## Troubleshooting

| Symptom | Fix |
|---|---|
| `ComfyUI is not running ... cannot be auto-started` | run `wmb doctor --write`, or open ComfyUI, or set `COMFY_URL` |
| ComfyUI keeps running after a command | intentional: the models stay loaded so the next step starts in seconds. `node wmb.mjs comfy stop` stops it (only a server WorldMapBuilder started; set `"keepAlive": false` under `comfy` to stop after every command) |
| First painting takes minutes | the models are loading from disk to GPU; later runs are ~20–40 s per variant, refine ~90 s on an RTX 3060 Ti |
| Out-of-memory in refine | `wmb refine <name> --scale 1.25`, or `extraArgs: ["--lowvram"]` |
| Stray scribbles that look like text in the sea | pick another seed/variant; they are SDXL artefacts and do not affect the SVG labels |
| `validation: N error(s)` after analysis | open the `world.json` tab in Studio (or `wmb check <name>`); the messages say exactly which element and what is wrong |
| Download is slow / blocked | `HF_ENDPOINT=<mirror>`; or download the two files by browser and use `--models-dir` |
| Corporate proxy | the downloader uses Node's https without proxy support; use `--models-dir` |
| Windows: "file in use" when deleting an install made with `--models-dir` | the model files are hard links to the source copy; while another ComfyUI (e.g. Comfy Desktop) has that source open, Windows refuses to delete any link to it. Close that ComfyUI, then delete. Deleting the link never removes the source copy |
| Labels use a different font than in the preview | install *Cormorant Garamond* and *Source Sans 3* (free, Google Fonts) or drop `.ttf` files into `assets/fonts/` for the PNG export; the SVG falls back to Georgia/serif |
