# Retrieval quality evaluation

This document measures how well `kiara-rag` retrieves, using a reproducible
harness — so the product's claims are numbers, not adjectives.

## Methodology

- **Corpus** (`eval/data.mjs`): 36 short documents across four categories
  (hr, finance, engineering, product), each with `category` and `year` metadata.
- **Queries**: 15, in three classes:
  - **lexical** (6) — keywords overlap the target document ("net payment terms invoice days").
  - **paraphrase** (6) — same meaning, near-zero keyword overlap ("time away from work allowance").
  - **filtered** (3) — paraphrases plus a structured `where` condition.
- **Metrics**: recall@5 and MRR per class, average/p95 latency, zero-result count.
- The harness (`eval/run.mjs`) imports the built library, so every measurement
  reflects shipped code: `npm run build` then `node eval/run.mjs --label <name>`.

## Headline numbers (36-doc corpus)

| Configuration | lexical R@5 | paraphrase R@5 | filtered R@5 | overall R@5 | overall MRR |
|---|---|---|---|---|---|
| v0.1.0 baseline (lexical-only, hashing embedder) | 1.00 | **0.00** | 0.67 | 0.53 | 0.53 |
| + hybrid fusion (v0.2.0 default, hashing) | 1.00 | 0.17 | 1.00 | 0.67 | 0.60 |
| + MiniLM semantic embedder (pluggable seam) | 1.00 | **0.67** | 1.00 | **0.87** | 0.66 |
| + query expansion `expand: true` (opt-in) | 1.00 | **0.83** | 0.67 | 0.87 | 0.68 |

Warm latency stays in single-digit milliseconds throughout (p95 ≤ 5 ms on the
36-doc corpus; see scale numbers below).

## What each iteration proved

1. **Hybrid fusion (architecture fix).** Ranking the whole filter-passing
   corpus by cosine and fusing with Kiara's keyword ranking (reciprocal-rank
   fusion) lifted overall recall 0.53 → 0.67 *without a semantic embedder* —
   and fixed filtered recall 0.67 → 1.00, because fusion no longer depends on
   the keyword stage finding a hit. With zero keyword overlap, though, the
   hashing embedder's token-based "semantics" could only reach 0.17.
2. **Pluggable embedder (the real lever).** Swapping in MiniLM
   (`transformersEmbedder()`, one line) lifted paraphrase recall 0.00 → 0.67
   and overall recall to 0.87. The bottleneck was never the pipeline — it was
   the representation. The library's seam made the upgrade a config change.
3. **Query expansion (mixed, opt-in).** Pseudo-relevance feedback lifted
   paraphrase recall to 0.83 but regressed one filtered query (precision
   cost) and did nothing under the hashing embedder. It ships **off by
   default**, documented as a knob to measure on your own corpus — not a
   default we claim universally helps.

## Scale benchmark (10,000 documents, `eval/scale.mjs`)

| Metric | hashing embedder | MiniLM embedder |
|---|---|---|
| Indexing 10k docs (chunking) | 6 ms | 6 ms |
| First hybrid query (embeds whole corpus, one-time) | 0.15 s | **19.3 s** |
| Warm lexical query | 0.14 ms | 1.4 ms |
| Warm hybrid query (vectors cached) | 3.6 ms avg / 5.3 ms p95 | 8.0 ms avg / 9.4 ms p95 |
| Filtered semantic fallback | 7 ms | 8 ms |

The 19.3 s one-time warm-up is the honest price of running MiniLM locally —
the same price an embedding-API-based stack hides by uploading your entire
corpus to someone else's servers instead.

## Known limitations (measured, not hidden)

- **The default hashing embedder cannot do semantics.** With zero keyword
  overlap its ceiling is low; semantic recall requires a real embedder. The
  library is honest about this: it ships token-aware defaults, and the
  semantic seam is one line away.
- **Query expansion can reduce precision.** Measure before enabling.
- **Kiara's keyword stage matches stopwords confidently** (e.g. "from", "a"
  match documents). Hybrid mode neutralizes this for retrieval ordering, but
  `strategy` in results tells you which channel won — read it.
- **MiniLM warm-up is real** (~2 s per 1k chunks on Apple Silicon). For
  browser use, embed lazily — the library already does — and cache vectors.