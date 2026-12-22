# kiara-rag

**Client-side RAG retrieval, powered by [Kiara](https://www.npmjs.com/package/@kapoorlabs/kiara-ts).** Structured filters narrow your corpus first — only then are the surviving chunks embedded and cosine-ranked. Everything runs in the browser (or Node): no vector database, no server round-trips, no API keys.

```
query + structured filters
        │
        ▼
┌─────────────────────────────┐   Kiara filters + typo-tolerant
│  1. Narrow (no embeddings)  │   keyword match — free, instant
└─────────────┬───────────────┘
              ▼  only candidates
┌─────────────────────────────┐
│  2. Embed candidates        │   lazily, cached per chunk text
└─────────────┬───────────────┘
              ▼
┌─────────────────────────────┐
│  3. Cosine re-rank          │   top-K chunks back as values
└─────────────────────────────┘
```

## Why it exists

A typical RAG pipeline sends every query to a server-side vector database. That adds latency, cost and infrastructure — even though a huge share of retrieval tasks (docs sites, policy handbooks, product FAQs, agent tool catalogs, offline apps) can be filtered down locally first. `kiara-rag` uses Kiara's structured indexes to do the narrowing **in the client**, so you embed (and pay for) only the handful of chunks that survive the filter.

## Quick start

```bash
npm install @kapoorlabs/kiara-rag
```

```ts
import { createRagIndex } from "@kapoorlabs/kiara-rag";

const index = createRagIndex();
await index.addDocuments([
  { text: "Our payment terms are net 30 days after the invoice date." },
  { text: "Employees receive 25 paid vacation days per calendar year." },
]);

const { results, correctedKeywords } = await index.retrieve("paymnt terms");
console.log(results[0]?.document.text); // "Our payment terms are net 30 days..."
console.log(correctedKeywords);         // { paymnt: "payment" }
```

No schema, no model download, no API key — the default embedder is a dependency-free feature-hashing embedder, and Kiara corrects typos in query keywords out of the box.

## Structured filters (the whole point)

Describe metadata fields once, then combine them freely on every query. Filters run **inside** Kiara before any embedding work:

```ts
import { createRagIndex, numberField, textField, Operator } from "@kapoorlabs/kiara-rag";

interface DocMeta {
  category: string;
  year: number;
}

const index = createRagIndex<DocMeta>({
  fields: [numberField("year"), textField("category", { caseInsensitive: true })],
});

await index.addDocuments(docs); // RagDocument<DocMeta>[]

const result = await index.retrieve("vacation days", {
  where: [{ field: "year", operator: Operator.GREATER_THAN_EQUAL, values: [2024] }],
});
```

Filters compose like database queries (`EQUAL`, `BETWEEN`, `CONTAINS_EITHER`, …) and errors come back **as values**, never thrown:

```ts
const result = await index.retrieve("vacation", { where: [/* invalid condition */] });
if (result.error) {
  console.log(result.error.message); // e.g. Unknown field "nonexistent" in condition.
}
```

## Choosing an embedder

| Embedder | Dependency | Quality | When to use |
| --- | --- | --- | --- |
| `hashingEmbedder()` (default) | none | lexical overlap | instant start, offline, tiny bundles |
| `transformersEmbedder()` | optional peer `@huggingface/transformers` | true semantic vectors | when meaning matters more than keywords |

```ts
import { createRagIndex, transformersEmbedder } from "@kapoorlabs/kiara-rag";

// Model weights load lazily from the local cache, in-process (WASM/WebGPU).
const index = createRagIndex({ embed: transformersEmbedder() });
```

Any `EmbeddingFunction` works — point `embed` at your own function and the caching/lazy-embedding behavior still applies.

## API at a glance

**`createRagIndex<TMeta>(options?)`** — options: `fields` (Kiara field builders), `embed` (embedding function), `chunkSize` (1000), `chunkOverlap` (150), `candidateLimit` (200), `storeOptions`.

**`index.addDocuments(documents)`** — chunks text on sentence boundaries and adds rows to the Kiara store. Nothing is embedded yet.

**`index.retrieve(query, options?)`** — options: `where` (Kiara conditions), `match` (`"best"` returns rows matching the most query keywords; `"minimum"` requires every keyword), `topK` (5), `candidateLimit` (200). Returns `{ results, matchedKeywords, correctedKeywords, candidatesConsidered, error }` — each result is `{ document, score }` with `document` being the original metadata plus the chunk `text`.

## Demo

```bash
npm install
npm run demo
```

opens a browser page where you can filter a sample corpus by category and year, watch the candidate count drop, and see typo corrections live.

## Development

```bash
npm run typecheck   # tsc over src, test and demo
npm test            # vitest
npm run build       # library -> dist/
npm run build:demo  # demo -> dist-demo/
```

## License

MIT — see [LICENSE](LICENSE).