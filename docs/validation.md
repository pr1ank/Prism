# Validation record

Validated locally on 2026-12-27 with Windows, Node.js 24.12.0, TypeScript 5.9.3, an installed Chrome browser and LibreOffice 26.8.3.1.

## Completed

- TypeScript build completed with strict checking.
- 54 tests passed across six test files, including real PPTX-to-PDF conversion with LibreOffice and real Mermaid SVG rendering.
- Dependency audit reported zero vulnerabilities for the development tree and for an isolated installed tarball. PptxGenJS and SVGO compile into bundled vendor modules so their patched transitive dependencies survive consumer installation.
- Generated `prism-output/presentation.pptx` and `prism-output/presentation.pdf` from `examples/taskboard` using offline static analysis.
- Both files contain nine slides/pages. PPTX XML and relationship files parsed successfully. Each slide retains editable text, and the package includes two SVG diagrams.
- Rendered all nine PDF pages using PyMuPDF and visually inspected each page. No unintended text clipping or overlap was found. The automated text-boundary check found no text outside the page.
- Generated and visually inspected six additional slides with long synthetic copy across split, cards, stack, timeline, comparison and closing layouts. Full copy remains in speaker notes when visible excerpts are shortened.
- Exercised all five modes and five themes in automated layout/package tests.
- Packed the CLI and installed a tarball in an isolated consumer directory. The installed executable reports version 1.0.0 and generated an eleven-slide technical presentation and matching PDF from the Python fixture.
- Ran provider contract tests with mocked Gemini, OpenAI and Ollama HTTP responses, plus a fixture provider through chunk reasoning and cache reuse.

The visual review found and fixed two SVG compatibility issues: HTML labels were absent in image/PDF renderers, and Office did not consistently apply Mermaid's CSS selectors. PRISM now requests native SVG text, expands CSS into attributes, and rejects remaining HTML labels. The final review used the corrected outputs.

## Reproduce this workspace run

The workspace-local LibreOffice copy is under `.tools/libreoffice`; it is ignored by Git and is not part of the npm package. It was extracted from the official Document Foundation Windows MSI. No global installation or system configuration change is required for this copy.

```powershell
$env:PRISM_SOFFICE = (Resolve-Path '.tools/libreoffice/program/soffice.com').Path
$env:PUPPETEER_EXECUTABLE_PATH = 'C:/Program Files/Google/Chrome/Application/chrome.exe'
npm run check
node dist/cli/index.js examples/taskboard --offline --no-interactive --output prism-output --force
python scripts/inspect_outputs.py prism-output
```

The optional inspection script requires `pymupdf`. Its rendered pages and JSON report go under `tmp/rendered`. For the long-copy fixture, run `node scripts/review-layouts.mjs`, then `python scripts/inspect_outputs.py tmp/layout-review --renders tmp/layout-renders`.

## Remaining release validation and limits

- No paid-provider API calls or live Ollama model runs were performed. Use maintainer credentials and an installed local model for those smoke tests before release. Protocol mocks do not guarantee model availability or quality.
- Windows was executed here. Linux/macOS CI jobs are configured but have not been run in this workspace.
- The generated deck was converted with LibreOffice and reviewed as rendered PDF pages. It was not manually opened in Microsoft PowerPoint. Verify Office-specific editing and rendering before a public release.
- Visual review covered the dark sample and a dark layout stress fixture. Other themes passed generation tests but have not each received a full visual review.
- Non-JavaScript/TypeScript extraction remains heuristic. Local import resolution covers JS/TS relative imports, not aliases, cross-language calls, dynamic imports, runtime workflows or full deployment topology.
- Static analysis observes declarations. AI output remains inferred even when its citations are valid. Neither proves runtime behavior, market fit or business outcomes.
- Filename-based screenshot selection and automatic redaction require human review.
- Large repositories use explicit bounded coverage. No performance claim is made for repositories beyond the tested fixtures.
- npm `prism` is occupied by another project. `prism-code-story` is an unpublished candidate, and `private: true` prevents accidental publication. Recheck the registry and complete the release checklist before publishing.
