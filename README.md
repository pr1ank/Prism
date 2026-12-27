<div align="center">

# PRISM
### Code in. Story out.

**Repository intelligence. Evidence-backed narratives. Editable presentations.**

[Getting started](#getting-started) · [Privacy](#privacy-and-evidence) · [Architecture](docs/architecture.md) · [Contributing](CONTRIBUTING.md)

</div>

PRISM turns a local software repository into a presentation for founders, engineers, students and product teams. It scans source and configuration, extracts declarations and relationships, and uses an optional language model to explain what the implementation means. Every factual claim links to repository evidence. Unknown business information stays unknown.

PRISM generates editable PowerPoint first, then uses LibreOffice to export the same slides to PDF. Nothing in the analyzed repository is executed.

## Getting started

Requires **Node.js 22.13+** and npm. Install LibreOffice for PDF export. Mermaid needs a Chromium browser, which Puppeteer normally downloads during dependency installation.

```bash
git clone <your-prism-repository-url>
cd Prism
npm ci
npm run build

# Runs without an API key or network inference
node dist/cli/index.js examples/taskboard --offline --no-interactive
```

To use the `prism` command locally:

```bash
npm link
cd /path/to/your/project
prism
```

The interactive CLI asks for a presentation mode and AI provider, writes the exact sanitized prompts to disk, and asks before sending them to a cloud provider. Non-interactive cloud runs require `--allow-cloud` or an approved payload hash. Ollama stays on loopback.

**npm naming:** `prism` is an existing, unrelated package (registry check: 2026-12-27). Do **not** run `npx prism` expecting this project. This repository uses the candidate package name `prism-code-story`, which returned 404 at that check. The executable remains `prism`. The package is deliberately `private: true` until a maintainer rechecks availability and publishes it. After publication, the command would be `npx --package prism-code-story prism`. No npm release has been published by this implementation.

## Choose a narrative

```bash
prism ./my-project --mode investor --theme startup
prism ./my-project --mode technical --theme dark
prism ./my-project --mode hackathon --theme minimal
prism ./my-project --mode product-demo --assets ./screenshots
prism ./my-project --mode overview --theme academic
```

| Mode | Emphasis |
| --- | --- |
| `investor` | Problem, product, features, differentiation, infrastructure, audience, business questions, potential roadmap |
| `technical` | Stack, source architecture, frontend, backend, data, APIs, workflows, integrations, deployment |
| `hackathon` | Problem, solution, implementation, demonstration, innovation, impact to validate |
| `product-demo` | Audience, workflows, features, supplied screenshots, implementation, possible next steps |
| `overview` | Product, capabilities, technology, architecture, repository counts, next steps |

Themes: `dark`, `minimal`, `startup`, `corporate`, `academic`. Content expands over additional slides when needed. Text remains editable; SVG diagrams have editable Mermaid source alongside the deck. Diagram nodes are embedded artwork, not individual PowerPoint shapes.

## AI providers

Interactive cloud runs prompt for a masked API key if it is missing from the environment, after you approve sending the payload. The key is kept only in the running process and is not saved to disk. For non-interactive runs, set keys in your shell or secret manager. PRISM does **not** load `.env` files or accept keys in JSON configuration.

```bash
export GEMINI_API_KEY="your-key"
prism . --provider gemini --mode overview

export OPENAI_API_KEY="your-key"
prism . --provider openai --model gpt-4.1-mini

ollama pull llama3.1:8b
prism . --provider ollama --model llama3.1:8b
```

PowerShell uses `$env:GEMINI_API_KEY = "your-key"`. Defaults: Gemini `gemini-2.5-flash`, OpenAI `gpt-4.1-mini`, Ollama `llama3.1:8b`. Model availability and quotas depend on your provider. Override with `--model` when needed. Ollama requires an already running local server. PRISM does not download or start models.

The provider implementations follow the documented [Gemini structured-output API](https://ai.google.dev/gemini-api/docs/structured-output), [OpenAI structured outputs](https://developers.openai.com/api/docs/guides/structured-outputs), and [Ollama generate API](https://docs.ollama.com/api/generate). Automated tests use mocked HTTP responses and a fixture provider. Live cloud inference requires your credentials and has not been validated against a paid account in this workspace.

### Review before sending

```bash
prism . --inspect --provider gemini --output ./prism-review
# Read prism-review/analysis/ai-payload.json, including the SHA-256 value.
prism . --provider gemini --approved-payload <sha256> --no-interactive --output ./prism-output
```

Use identical mode, model, context settings and exclusions for both runs. Exclude custom output/review directories inside the analyzed repository using `--exclude 'prism-review/**' 'prism-output/**'` or `.prismignore`, so their generated files cannot alter the reviewed input. Default `prism-output*` directories are always excluded. If the payload changes, hash approval fails before any request.

For automation where review is managed separately:

```bash
prism . --provider gemini --allow-cloud --no-interactive --format both
```

`--offline` uses only static observations and clearly marks unavailable product interpretation. It is useful for private projects, reproducible testing, and checking exports without credentials.

`prism --offline` analyzes your current working directory. To analyze another project, pass its path: `prism "C:/path/to/project" --offline`. The CLI prints the resolved folder. Offline decks use the root README for the product description and explicitly label documented capabilities as inferred; helper function names and imports do not establish product features or user workflows. For AI interpretation, omit `--offline` and choose a configured provider, including Ollama for local inference.

## Output

```text
prism-output/
  presentation.pptx
  presentation.pdf
  analysis/
    repository-summary.json
    features.json
    architecture.json
    product-analysis.json
    slide-content.json
    ai-payload.json
    run.json
  diagrams/
    architecture.mmd
    architecture.svg
    architecture.png
    workflow.mmd
    workflow.svg
    workflow.png
    mermaid-config.json
```

Speaker notes retain full claim text, confidence and file/line evidence. Visible slides use concise excerpts. `run.json` records coverage, warnings, provider, model, payload hash and PDF status. Output is staged and published only after validation. An existing nonempty directory requires `--force`, which preserves it as a timestamped backup. Interruptions discard incomplete staging output.

`--format pptx` skips PDF. `--format pdf` and `--format both` both retain the canonical PPTX. Missing LibreOffice or a failed conversion preserves the PPTX and returns exit code 2. PRISM never substitutes a separately designed PDF.

### Enable PDF and diagrams

- Windows: install LibreOffice, or set `PRISM_SOFFICE` to `C:\Program Files\LibreOffice\program\soffice.com`.
- macOS: install LibreOffice into `/Applications` (for example `brew install --cask libreoffice`).
- Linux: install your distribution's LibreOffice Impress package (for example `sudo apt install libreoffice-impress`).
- Custom installation: set `PRISM_SOFFICE` to the executable. No shell command strings are accepted.
- Missing Chromium: run `npx puppeteer browsers install chrome` from this checkout, or set `PUPPETEER_EXECUTABLE_PATH` to an installed Chrome/Chromium executable.

If Mermaid cannot render, PRISM produces a labeled SVG inventory and records a warning. It preserves the `.mmd` source so the actual diagram can be rendered later. Fonts and SVG behavior can differ across Office versions; inspect your final slides before presenting.

## Configuration

Place `prism.config.json` in the analyzed repository or pass `--config`. Configuration is JSON only and is never executed. CLI values override configuration. Paths in configuration resolve relative to the configuration file; CLI paths resolve from your working directory.

```json
{
  "mode": "technical",
  "provider": "gemini",
  "theme": "dark",
  "format": "both",
  "output": "prism-output",
  "exclude": ["fixtures/**", "prism-review/**"],
  "maxFileBytes": 128000,
  "maxFiles": 5000,
  "maxTotalBytes": 8000000,
  "contextChars": 24000,
  "maxChunks": 8
}
```

Use `.prismignore` for extra exclusions with `.gitignore` syntax. Root and nested `.gitignore` / `.prismignore` files are respected. Excluded parent directories stay excluded. Git global excludes and `.git/info/exclude` are not read. User globs cannot re-enable sensitive files or default excluded directories.

Run `prism --help` for all flags. Key controls include `--max-file-bytes`, `--max-files`, `--max-total-bytes`, `--context-chars`, `--max-chunks`, `--no-cache`, `--no-interactive`, `--force`, `--inspect`, and `--assets`.

Exit codes: **0** complete/requested inspection; **1** invalid input or generation error; **2** cloud consent needed or requested PDF unavailable; **130** interrupted.

## Privacy and evidence

- PRISM never executes repository scripts, build tools, imports or application code. Git runs only metadata commands. Mermaid and LibreOffice process PRISM-generated content.
- `.env*` (including examples), known credential files, keys, sensitive directories, dependency folders, binaries, large datasets and oversized files are excluded. Symlinks are not followed.
- Common inline keys, password assignments, authorization headers, JWTs and credential URLs are redacted before analysis, caching or output. **Redaction is heuristic, not a confidentiality guarantee.** Unrecognized secrets and proprietary code can remain. Review the payload and use exclusions or offline/Ollama mode as appropriate.
- Cloud providers receive bounded source excerpts, relative paths, line numbers and evidence IDs. Images, full repository archives, Git remotes, authors, history and absolute repository paths are not sent. The preview contains the exact system/user prompts used. Provider request envelopes also include the model and response schema.
- Repository prose is treated as untrusted data. LLM outputs are schema-checked, unknown evidence IDs are rejected, and AI claims are always labeled inferred. Citation validity does not prove that a cited line supports a model's interpretation. Human review remains necessary.
- Revenue, traction, market size, partnerships and competitive superiority are never established from source. The investor template explicitly identifies missing business information.
- `.prism-cache/` stores sanitized AI results locally using content-addressed keys. It contains repository-derived information. Use `--no-cache` or delete that directory to avoid retaining it. Output also contains source excerpts and should be shared deliberately.
- Ollama URLs are restricted to loopback and redirects are rejected. PRISM itself sends no telemetry. Configure Ollama separately to use a local model without cloud forwarding.

## How the intelligence works

1. **Scan:** stream candidate paths, apply exclusions, bound bytes and file counts, redact content.
2. **Extract:** parse JavaScript/TypeScript ASTs and inspect other languages with conservative patterns. Collect definitions, imports, API routes, data models, pages, manifests and deployment configuration. Conventional test, fixture, example and sample paths count toward scanned coverage but are excluded from the implementation index.
3. **Link:** resolve local JavaScript/TypeScript imports and attach deterministic evidence IDs with source locations. Dependency presence never implies completed functionality.
4. **Interpret:** partition evidence into bounded requests, ask your chosen model for structured narratives, validate citations and status, cache valid results, merge without a second unreviewed prompt.
5. **Design:** select the mode's story structure, paginate claims, choose layouts, render architecture and route diagrams, use existing screenshots when available.
6. **Export:** create editable PPTX, validate its package and slide count, convert via LibreOffice, validate matching PDF page count, then publish the output directory.

Supported recognition includes JS/TS, Python, Java, Go, Rust, C/C++, React, Next.js, Vue, Angular, Express, FastAPI, Django, Spring Boot, PostgreSQL, MongoDB, Redis, Docker, selected auth/cloud/API SDKs and common test/build tools. Detection is strongest for JavaScript/TypeScript. Other languages use heuristics and may miss aliased frameworks, dynamic routes, macros, generated source or unusual manifests. This is not whole-program analysis or a runtime verifier. Tree-sitter is not required in the MVP; the TypeScript compiler supplies the JS/TS AST while keeping installation portable.

## Development and validation

```bash
npm ci
npm run check
npm run demo
npm pack --dry-run
```

Tests cover scanning, nested ignore rules, symlinks, size limits, redaction, languages, dependencies, AST evidence, provider contracts, retries, cancellation, payload bounds, consent, output backups, all modes/themes, editable PPTX and PDF conversion. PDF tests run when LibreOffice is discoverable. CI targets Windows, macOS and Linux, but a checked-in workflow is not evidence those hosted jobs have passed. See [validation notes](docs/validation.md) for the actual workspace run and remaining limitations.

`npm-shrinkwrap.json` locks the development dependency tree. The build compiles PptxGenJS and SVGO with their patched JavaScript dependencies into `dist/vendor`, including third-party license notices, because consumer installs do not inherit this project's npm overrides. Update the lockfile and repeat the clean-consumer audit alongside dependency changes. `npm run format:check` checks source style.

This repository includes small Taskboard and Python API analysis fixtures under `examples/`. They are source inputs for the scanner, not production applications or claims about deployed products.

## License

[MIT](LICENSE). Contributions are welcome. Read [CONTRIBUTING.md](CONTRIBUTING.md) and [SECURITY.md](SECURITY.md).
