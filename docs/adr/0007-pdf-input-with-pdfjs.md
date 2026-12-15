# 0007 — Read PDF stories with pdf.js

**Status:** Accepted (amends [0004](0004-node-zero-dependencies.md))

## Context

Most finished manuscripts and published books reach a writer as a PDF. Until 0.3 the tool refused PDF and asked for a `.txt` export; the first test with a long published novel needed a hand-run Python script to turn the PDF into text. Users should not have to do that.

Getting good text out of a PDF is not the same as reading a `.docx`. A PDF stores positioned glyph runs, not paragraphs: fonts with their own encodings or `ToUnicode` maps, compressed object streams, cross-reference streams, ligatures, running heads and page numbers. A small in-house reader (in the spirit of the `.docx` one) would handle simple files and fail on many real books.

## Decision

- Add **`pdfjs-dist`** (Mozilla's PDF.js, Apache-2.0, pure JavaScript) as a second runtime dependency, and use only its text layer.
- Load it lazily, so a run that reads no PDF never imports it; open files with script evaluation, font loading and XFA turned off.
- Keep the layout logic in-house (`src/core/pdf.mjs`, tested on generated PDFs): rebuild lines from glyph positions, drop running heads, footers and page numbers that repeat at page edges, join wrapped lines into paragraphs (wider gap, indent, dialogue dash, short line after a full stop), rejoin words split by a hyphen (keeping Portuguese and Spanish clitics such as `disse-lhe`), and mark chapter headings (larger type, or "Chapter IV") with `#`, which the excerpt stage uses.
- Pin a 5.4.x release: it needs Node ≥ 20.16, so the engine floor moves from 20 to 20.16. Newer majors need Node 22.

## Consequences

- `wmb new`, `wmb add`, `wmb build` and the Studio accept `.pdf`; folders pick PDFs up too.
- A scanned PDF with no text layer and a password-protected PDF fail with a message that says what to do (OCR it, remove the password).
- The supply-chain surface is two packages (pdf.js also brings `@napi-rs/canvas` as an optional prebuilt binary, used only for rendering pages, which this tool never does). `npm audit` runs in CI.
- `readStory` and `Project.importStory` became asynchronous.
