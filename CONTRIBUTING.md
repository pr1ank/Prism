# Contributing to PRISM

Use Node.js 22.13 or newer. Run `npm ci`, `npm run check`, and `npm run demo`. Install LibreOffice and Chromium to exercise real exports. Keep tests independent of API keys and paid providers.

Changes to analysis need source fixtures and evidence assertions. Changes to presentation layouts need actual PPTX/PDF generation and visual review. Do not claim correctness from ZIP integrity or page counts alone. Preserve the distinction between source observations, inferred behavior, unknown facts and suggested future work.

Do not execute analyzed source or add automatic cloud uploads. Do not put API keys in tests, fixtures, examples or snapshots. New providers must use the shared structured output and evidence checks. Keep raw provider errors out of logs.

Open a pull request describing the user-facing behavior, relevant limits and validation performed. Avoid unrelated formatting changes. The package remains private until release checks are complete.

## Release checklist

1. Recheck `npm view prism-code-story` and choose a name you are authorized to publish.
2. Never publish under the unrelated `prism` name.
3. Run CI on all supported operating systems, including real PDF conversion.
4. Run live Gemini, OpenAI and local Ollama smoke tests using maintainer credentials.
5. Inspect representative decks across all themes in PowerPoint and LibreOffice.
6. Run `npm audit`, `npm pack --dry-run`, and install the tarball in a clean directory.
7. Update version and validation notes. Remove `private: true` only for an intentional release.
