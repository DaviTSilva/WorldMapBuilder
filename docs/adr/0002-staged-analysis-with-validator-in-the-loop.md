# 0002 — Staged LLM analysis with a code validator in the loop

**Status:** Accepted

## Context

Asking a model to go from a story straight to coordinates fails predictably: named places are dropped, explicit facts are contradicted ("the river runs north" drawn running south), rivers end inland, nations overlap, cities sit in the sea. The model cannot see its own output, so it cannot notice these errors.

## Decision

Split the task into stages with one job each, and check the result with code:

1. **Digest** (extraction only, with quotes as evidence, contradictions and gaps listed explicitly).
2. **Geography design** in Markdown, reasoning in causal order (winds → mountains → rain shadow → rivers → resources → borders → cities). Human-readable and editable.
3. **Geometry** (`world.json`).
4. **Validate → autofix → repair**: a validator written for a model to read (each message names the element, the problem in map units and the expected fix); deterministic fixes first; the remaining errors are sent back to the model, up to three rounds, keeping the best attempt.

## Consequences

- Each prompt is focused, and the intermediate files make failures diagnosable ("the digest missed the river" vs "the geometry misplaced it").
- A human can intervene where judgement matters: edit `02-geography.md`, then `--redo world`.
- Small numeric slips cost nothing (autofix) instead of a model round trip.
- Three to five model calls instead of one; mitigated by prompt caching of the story prefix and by resumability (finished stages are never re-run).
- The validator is the contract: it is unit-tested, and a mock-LLM integration test proves that a broken answer converges to a clean one.
