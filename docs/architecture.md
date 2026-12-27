# PRISM architecture

```mermaid
flowchart LR
  CLI[Commander / prompts] --> Scanner[Bounded source scanner]
  Scanner --> Index[AST and heuristic evidence index]
  Index --> Review[Sanitized payload + digest]
  Review --> Consent[Cloud consent / local choice]
  Consent --> AI[Gemini / OpenAI / Ollama]
  Index --> Static[Static narrative]
  AI --> Validate[Schema + evidence validation]
  Validate --> Planner[Mode + layout planner]
  Static --> Planner
  Planner --> PPTX[Editable PPTX]
  Index --> Mermaid[Mermaid SVG + PNG]
  Mermaid --> PPTX
  PPTX --> LO[LibreOffice]
  LO --> PDF[Matching PDF]
```

`src/types.ts` defines the validated configuration and narrative contract. The scanner returns sanitized text in memory. The intelligence engine owns evidence, observations, dependency recognition and local module edges. No analyzer dynamically imports repository files.

The provider layer uses the native Node fetch API. Provider endpoints are fixed, redirects are rejected, response bytes are bounded and error bodies are never logged. Authentication is passed in headers. A request has a timeout and up to two transient retries. Invalid structured output gets one retry using the same inspected prompt. The cache key includes the provider, model, prompt and system instructions.

Evidence IDs derive from path, line, kind and observed value. Each AI chunk has an allowlist of IDs. The output validator rejects unknown citations, unsupported business claims, and factual claims with no evidence. AI `verified` statuses are downgraded to `inferred`. Confidence is an annotation, not a calibrated probability. Static `verified` means a source declaration was observed, not that runtime functionality was tested.

The slide planner is deterministic given the validated narrative. AI adapts the amount of content through its features and workflow lists; the planner balances sections across slides with up to four claims, or six compact stack rows. It never accepts arbitrary executable layout code, SVG, URLs or Mermaid from the model. Diagram strings come from static observations with restricted labels. The SVG normalizer expands CSS into presentation attributes for Office compatibility and rejects HTML labels.

The export transaction takes a per-output lock and writes to a sibling staging directory. It validates the PPTX structure and PDF page count before renaming the stage to the destination. Force replacement preserves the previous directory as a backup. A failed or interrupted run removes its own stage. A process killed without cleanup may leave a stale lock or stage; users can remove it after confirming no active PRISM process owns it.

## Extension points

- Add dependency rules in `scanner/dependencyAnalyzer.ts` and configuration recognition in the intelligence layer.
- Add an `AIProvider` implementation returning the common narrative JSON contract.
- Add modes in `templates/index.ts` and section behavior in `presentation/slidePlanner.ts`.
- Add a palette in `presentation/themes/index.ts` without changing layout code.
- Add language parsers behind the evidence interface. A future Tree-sitter adapter should preserve locations and keep native installation optional.

## Limits

Default scanning is bounded to 5,000 files / 8 MB / 128 KB per file. AI context is bounded to eight requests of 24,000 evidence characters each. This is a character budget, not a tokenizer-specific guarantee. Schema and system instructions add overhead. Large repositories produce an explicit partial-coverage report. Evidence is prioritized as documentation, routes, models, dependencies, deployment, pages, imports and symbols.

The graph is a local source-import graph. It does not model deployment topology, database calls or control flow unless supported by explicit evidence. Non-JS/TS imports are listed but not resolved into the graph. Screenshots are selected by filename and size or explicitly supplied by the user; PRISM cannot prove they match the current product. It labels their provenance for review.
