# 0005 — Interchangeable LLM providers, with a manual fallback

**Status:** Accepted

## Context

Users have different access: an Anthropic or OpenAI key, a local Ollama, a Claude Code login, or nothing at all. Requiring one specific paid API would exclude many of the intended users and make the tool impossible to try offline.

## Decision

One function, `complete({ system, user, prefix })`, with providers behind it: Anthropic (streaming, prompt caching of the story), any OpenAI-compatible endpoint (OpenRouter, Gemini, LM Studio...), Ollama, the `claude` CLI, and **manual**. `auto` picks the first available in that order.

In manual mode the call throws a `ManualStep`; the stage writes the full prompt to `projects/<name>/manual/<stage>.prompt.md` and tells the user which answer file to save. Re-running continues from there.

## Consequences

- The tool always works, even with no key and no network for the language model.
- The same prompts drive every provider, so results are comparable across models.
- Manual mode doubles as a debugging tool and as an integration point: an agent such as Claude Code can act as the model by reading the prompt file and writing the answer (see `skill/world-map-builder/SKILL.md`; the `ember-reach` example was produced this way).
- Provider-specific features (streaming progress, caching) are optional enhancements, not requirements.
