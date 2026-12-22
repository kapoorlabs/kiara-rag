# kiara-rag — implementation plan

> Goal: an open-source, simple-and-easy retrieval library where **Kiara DB does the narrowing and a lazy embedding stage does the ranking** — useful straight out of the box, zero network requests in the default path.

## Positioning

Idea #3 of the Kapoor Labs Kiara project list: a **client-side RAG pre-filter**. Most RAG stacks pay a server round-trip for every query. Kiara's structured filters and typo-tolerant keyword search can eliminate 90–99% of the corpus in the client before anything is embedded — cutting latency, cost and infrastructure to zero for the growing class of in-browser and offline AI apps.

## Milestones

### M0 — Core library & scaffold ✅ (this commit)

- [x] Package scaffold: `package.json`, strict TS configs, vitest, CI workflow, MIT license
- [x] `chunkText` — sentence-boundary chunking with overlap
- [x] `hashingEmbedder` — zero-dependency FNV-1a feature-hashing embedder (default)
- [x] `transformersEmbedder` — lazy optional-peer adapter for `@huggingface/transformers`
- [x] `KiaraRagIndex` — Kiara schema per document shape, conditions applied inside the keyword stage, vectors cached per chunk text, chunks embedded only when a query selects them
- [x] Errors-as-values (`result.error`) for invalid `where` conditions, mirroring the kiara-react hooks
- [x] `oneEditAway` on the text field → typo correction works with zero configuration
- [x] 12 vitest cases covering zero-config use, filter narrowing, typo correction, best/minimum match, error-as-values, lazy embedding, chunker and embedder units
- [x] Vite demo (`npm run demo`): filter selects + live candidate counts + correction notes
- [x] Validated: `typecheck` ✓ · `test` 12/12 ✓ · `build` ✓ · `build:demo` ✓

### M1 — Hardening & credibility

- [ ] **Semantic fallback**: when the lexical stage returns zero candidates, fall back to `store.search`/`queryAll` + pure cosine ranking so paraphrases ("paid time off" → vacation doc) still retrieve
- [ ] Keyword suggestions: surface Kiara's suggestion machinery for query autocomplete
- [ ] Benchmarks: 1k/10k/50k docs — measure filter→retrieve latency and embedding savings vs embed-everything; publish numbers in the README
- [ ] Browser + Node integration tests (Playwright) for the WASM transformers path
- [ ] Example recipes: markdown docs site search, chat-with-PDF (client-side)

### M2 — React layer & docs

- [ ] `useKiaraRag` hook + `<RagSearch>` component extracted from the demo (kiara-react integration)
- [ ] Docs site (VitePress) with live, in-browser playground — the docs *are* the demo
- [ ] One-command starter template (`npm create kiara-rag`)

### M3 — Ecosystem showcases

- [ ] Hugging Face model catalog browser (filter 100k models client-side)
- [ ] Agent trace/tool explorer running fully offline
- [ ] Field-app example: disaster-response document search with no connectivity

## Success metrics

- **Time-to-value**: working filtered retrieval < 60 seconds after `npm install` (no API keys, no model downloads)
- **Latency**: < 50 ms warm `retrieve()` on 10k docs
- **Cost**: zero network requests in the default path
- **Adoption**: demo → GitHub star → `npm install` funnel tracked in M2

## Repository promotion

This scaffold lives in `kiara-react/kapoor-labs-potential-guide/kiara-rag/`. When ready:

```bash
gh repo create kapoorlabs/kiara-rag --public --source . --description "Client-side RAG retrieval: Kiara filters narrow the corpus before anything gets embedded."
```