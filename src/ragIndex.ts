import {
  KeywordSearch,
  QueryValidationError,
  Store,
  defineSchema,
  textField,
  type CompiledSchema,
  type Condition,
  type KeywordSearchOptions,
  type KeywordSearchResult,
  type SchemaFieldInput,
  type StoreOptions,
} from "@kapoorlabs/kiara-ts";
import { chunkText } from "./chunker.js";
import { hashingEmbedder, tokenizeWords } from "./embedder.js";
import { cosineSimilarity } from "./vectorMath.js";
import type {
  DocRow,
  EmbeddingFunction,
  RagDocument,
  RetrieveOptions,
  RetrieveResult,
} from "./types.js";

export interface KiaraRagIndexOptions<TMeta extends object> {
  /**
   * Kiara field builders describing the metadata fields of your documents,
   * for example `[numberField("year"), textField("category")]`. The chunk
   * `text` field is always added automatically. Pass the builders inline so
   * they adopt the index's row type.
   */
  readonly fields?: readonly SchemaFieldInput<DocRow<TMeta>>[];
  /** Embedding function. Defaults to a dependency-free hashing embedder. */
  readonly embed?: EmbeddingFunction;
  /** Target maximum chunk length in characters. Default 1000. */
  readonly chunkSize?: number;
  /** Trailing characters carried between chunks. Default 150. */
  readonly chunkOverlap?: number;
  /** Default candidate limit for retrieve(). Default 200. */
  readonly candidateLimit?: number;
  /** Extra options forwarded to the Kiara `Store`. */
  readonly storeOptions?: StoreOptions;
}

/**
 * A retrieval index that pairs Kiara TS — structured metadata filters and
 * typo-tolerant keyword search — with a lazy, locally cached embedding and
 * cosine ranking stage. Nothing ever leaves the process.
 */
export class KiaraRagIndex<TMeta extends object> {
  private readonly schema: CompiledSchema<DocRow<TMeta>>;
  private readonly embed: EmbeddingFunction;
  private readonly chunkSize: number;
  private readonly chunkOverlap: number;
  private readonly defaultCandidateLimit: number;
  private readonly storeOptions: StoreOptions | undefined;

  private rows: DocRow<TMeta>[] = [];
  private store: Store<DocRow<TMeta>> | null = null;
  private storeDirty = false;
  // Embeddings are a pure function of the chunk text, so caching by text is
  // safe even when Kiara hands back copied row objects.
  private readonly vectorCache = new Map<string, number[]>();
  // Term -> number of rows containing the term, computed lazily for query
  // expansion and invalidated whenever the corpus changes.
  private termStats: Map<string, number> | null = null;

  constructor(options: KiaraRagIndexOptions<TMeta> = {}) {
    this.schema = defineSchema<DocRow<TMeta>>([
      // `oneEditAway` enables Kiara's typo correction for query keywords, so
      // fuzzy matching works without any extra configuration.
      textField("text", { caseInsensitive: true, oneEditAway: true }),
      ...(options.fields ?? []),
    ]);
    this.embed = options.embed ?? hashingEmbedder();
    this.chunkSize = options.chunkSize ?? 1000;
    this.chunkOverlap = options.chunkOverlap ?? 150;
    this.defaultCandidateLimit = options.candidateLimit ?? 200;
    this.storeOptions = options.storeOptions;
  }

  /** Number of indexed chunks. */
  get chunkCount(): number {
    return this.rows.length;
  }

  /**
   * Adds documents: each one is chunked, and every chunk becomes a Kiara row
   * (`metadata` fields plus `text`). Indexing is cheap and lazy — the Kiara
   * store is (re)built on the next retrieve, and chunks are embedded only
   * when a query actually selects them.
   */
  async addDocuments(documents: readonly RagDocument<TMeta>[]): Promise<void> {
    for (const document of documents) {
      const metadata = (document.metadata ?? {}) as TMeta;
      const pieces = chunkText(document.text, {
        size: this.chunkSize,
        overlap: this.chunkOverlap,
      });
      for (const piece of pieces) {
        this.rows.push({ ...metadata, text: piece });
      }
    }
    this.storeDirty = true;
    this.termStats = null;
  }

  /** Removes all documents and cached embeddings. */
  clear(): void {
    this.rows = [];
    this.vectorCache.clear();
    this.store = null;
    this.storeDirty = false;
    this.termStats = null;
  }

  /** Term -> number of rows containing it, computed once per corpus state. */
  private termDocFrequency(): Map<string, number> {
    if (this.termStats === null) {
      const stats = new Map<string, number>();
      for (const row of this.rows) {
        for (const term of new Set(tokenizeWords(row.text))) {
          stats.set(term, (stats.get(term) ?? 0) + 1);
        }
      }
      this.termStats = stats;
    }
    return this.termStats;
  }

  /**
   * Runs the retrieval pipeline: a Kiara keyword stage (structured `where`
   * conditions plus typo-tolerant matching) feeds a cosine ranking stage —
   * either lexical-only (`mode: "lexical"`) or fused with a corpus-wide
   * semantic channel (`mode: "auto"`, default). With `expand`, the first
   * pass seeds a pseudo-relevance-feedback second pass. Invalid `where`
   * conditions are reported through `result.error` instead of throwing,
   * mirroring the kiara-react hooks.
   */
  async retrieve(
    query: string,
    options: RetrieveOptions<TMeta> = {},
  ): Promise<RetrieveResult<TMeta>> {
    const base = await this.retrieveBase(query, options);

    if (
      !options.expand ||
      base.error !== null ||
      base.strategy !== "hybrid" ||
      base.results.length === 0
    ) {
      return base;
    }
    return this.expandAndRerank(query, options, base);
  }

  /**
   * Pseudo-relevance feedback: harvest terms from the top-ranked chunks
   * (data-driven stopword gate: no term occurring in more than half of the
   * corpus is eligible), rerun the pipeline with the expanded query, and
   * fuse both passes with reciprocal-rank fusion. Requires a lexical anchor
   * (`strategy: "hybrid"`) — with no keyword signal there is nothing to
   * expand from, so semantic-fallback results are returned untouched.
   */
  private async expandAndRerank(
    query: string,
    options: RetrieveOptions<TMeta>,
    base: RetrieveResult<TMeta>,
  ): Promise<RetrieveResult<TMeta>> {
    const queryTerms = new Set(tokenizeWords(query));
    const docFrequency = this.termDocFrequency();
    const halfCorpus = this.rows.length / 2;

    const candidates = new Map<string, number>();
    for (const chunk of base.results.slice(0, 2)) {
      for (const term of new Set(tokenizeWords(chunk.document.text))) {
        if (queryTerms.has(term) || (docFrequency.get(term) ?? 0) > halfCorpus) {
          continue;
        }
        candidates.set(term, (candidates.get(term) ?? 0) + 1);
      }
    }

    const expansionTerms = [...candidates.entries()]
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .slice(0, 5)
      .map(([term]) => term);

    if (expansionTerms.length === 0) {
      return base;
    }

    const second = await this.retrieveBase(
      [...queryTerms, ...expansionTerms].join(" "),
      options,
    );

    // Reciprocal-rank fusion of the original and expanded passes. The
    // reported `score` stays the cosine similarity of the winning chunk.
    const K = 60;
    const fused = new Map<string, { chunk: (typeof base.results)[number]; score: number }>();
    base.results.forEach((chunk, index) => {
      fused.set(chunk.document.text, { chunk, score: 1 / (K + index) });
    });
    second.results.forEach((chunk, index) => {
      const prior = fused.get(chunk.document.text);
      const score = 1 / (K + index);
      fused.set(chunk.document.text, {
        chunk,
        score: prior === undefined ? score : prior.score + score,
      });
    });

    return {
      results: [...fused.values()]
        .sort((a, b) => b.score - a.score || b.chunk.score - a.chunk.score)
        .slice(0, options.topK ?? 5)
        .map((entry) => ({
          document: entry.chunk.document,
          score: entry.chunk.score,
        })),
      strategy: "hybrid-expanded",
      matchedKeywords: second.matchedKeywords,
      correctedKeywords: second.correctedKeywords,
      candidatesConsidered: second.candidatesConsidered,
      error: second.error,
    };
  }

  /**
   * Single retrieval pass: Kiara applies the structured `where` conditions
   * and typo-tolerant keyword matching, then either the surviving lexical
   * candidates are re-ranked by cosine similarity ("lexical") or the whole
   * filter-passing corpus is ranked by cosine and fused with the keyword
   * ranking ("auto", default).
   */
  private async retrieveBase(
    query: string,
    options: RetrieveOptions<TMeta>,
  ): Promise<RetrieveResult<TMeta>> {
    const store = this.ensureStore();
    const topK = options.topK ?? 5;
    const candidateLimit = options.candidateLimit ?? this.defaultCandidateLimit;
    const conditions = options.where ?? [];
    const match = options.match ?? "best";
    const mode = options.mode ?? "auto";

    const keywordStage = this.runKeywordStage(store, query, conditions, candidateLimit, match);
    if (keywordStage instanceof QueryValidationError) {
      return {
        results: [],
        strategy: "lexical",
        matchedKeywords: [],
        correctedKeywords: {},
        candidatesConsidered: 0,
        error: keywordStage,
      };
    }

    if (mode === "lexical") {
      return this.rankLexicalResults(keywordStage, query, topK);
    }

    // "auto": rank every filter-passing row by cosine similarity and fuse the
    // two channel rankings. Vectors are cached per chunk text, so the corpus
    // is embedded once over the index's lifetime.
    const semanticRows =
      conditions.length > 0 ? store.search([...conditions], candidateLimit) : store.queryAll();
    const [queryVector] = await this.embedTexts([query]);
    await this.embedRows(semanticRows);

    const semanticRanked = semanticRows
      .map((row) => ({ row, score: this.cosineTo(queryVector, row.text) }))
      .sort((a, b) => b.score - a.score);

    if (keywordStage.results.length === 0) {
      // With "minimum" semantics an empty result is the precise answer (no
      // row contains every keyword), so only the recall-oriented "best" mode
      // gets the semantic rescue.
      const rescue = match === "best" && query.trim() !== "";
      return {
        results: rescue
          ? semanticRanked.slice(0, topK).map((entry) => ({ document: entry.row, score: entry.score }))
          : [],
        strategy: rescue ? "semantic-fallback" : "lexical",
        matchedKeywords: keywordStage.matchedKeywords,
        correctedKeywords: keywordStage.correctedKeywords,
        candidatesConsidered: semanticRanked.length,
        error: null,
      };
    }

    // Reciprocal-rank fusion of the lexical and semantic channels. The
    // reported `score` stays the cosine similarity of the semantic channel.
    const K = 60;
    const lexRank = new Map<string, number>();
    keywordStage.results.forEach((row, index) => {
      if (!lexRank.has(row.text)) lexRank.set(row.text, index);
    });
    const semanticRank = new Map<string, { row: DocRow<TMeta>; score: number; rank: number }>();
    semanticRanked.forEach((entry, index) => {
      if (!semanticRank.has(entry.row.text)) {
        semanticRank.set(entry.row.text, { ...entry, rank: index });
      }
    });

    const entries = [...semanticRank.values()];
    for (const row of keywordStage.results) {
      if (!semanticRank.has(row.text)) {
        // Defensive: a lexical candidate outside the semantic channel (both
        // apply the same conditions, so this should not happen).
        await this.embedRows([row]);
        entries.push({ row, score: this.cosineTo(queryVector, row.text), rank: Number.MAX_SAFE_INTEGER });
      }
    }

    const results = entries
      .map((entry) => {
        const lex = lexRank.get(entry.row.text);
        const fusedScore = 1 / (K + entry.rank) + (lex === undefined ? 0 : 1 / (K + lex));
        return { ...entry, fusedScore };
      })
      .sort((a, b) => b.fusedScore - a.fusedScore || b.score - a.score)
      .slice(0, topK)
      .map((entry) => ({ document: entry.row, score: entry.score }));

    return {
      results,
      strategy: "hybrid",
      matchedKeywords: keywordStage.matchedKeywords,
      correctedKeywords: keywordStage.correctedKeywords,
      candidatesConsidered: semanticRanked.length,
      error: null,
    };
  }

  /**
   * Runs Kiara's keyword stage, returning validation errors as values.
   */
  private runKeywordStage(
    store: Store<DocRow<TMeta>>,
    query: string,
    conditions: readonly Condition<DocRow<TMeta>>[],
    candidateLimit: number,
    match: "best" | "minimum",
  ): KeywordSearchResult<DocRow<TMeta>> | QueryValidationError {
    const keywordSearch = new KeywordSearch(store);
    // Kiara rejects empty condition lists, so an inactive filter is expressed
    // by omitting `conditions` entirely.
    const searchOptions: KeywordSearchOptions<DocRow<TMeta>> = {
      limit: candidateLimit,
      ...(conditions.length > 0 ? { conditions: [...conditions] } : {}),
    };
    try {
      return match === "minimum"
        ? keywordSearch.minimumMatch(query, searchOptions)
        : keywordSearch.bestMatch(query, searchOptions);
    } catch (error) {
      if (error instanceof QueryValidationError) {
        return error;
      }
      throw error;
    }
  }

  /**
   * Pure lexical mode: Kiara candidates re-ranked by cosine similarity.
   */
  private async rankLexicalResults(
    keywordResult: KeywordSearchResult<DocRow<TMeta>>,
    query: string,
    topK: number,
  ): Promise<RetrieveResult<TMeta>> {
    const candidateRows = keywordResult.results;
    if (candidateRows.length === 0) {
      return {
        results: [],
        strategy: "lexical",
        matchedKeywords: keywordResult.matchedKeywords,
        correctedKeywords: keywordResult.correctedKeywords,
        candidatesConsidered: 0,
        error: null,
      };
    }

    const [queryVector] = await this.embedTexts([query]);
    await this.embedRows(candidateRows);

    const scored = candidateRows.map((row) => ({
      row,
      score: this.cosineTo(queryVector, row.text),
    }));
    scored.sort((a, b) => b.score - a.score);

    return {
      results: scored.slice(0, topK).map((candidate) => ({
        document: candidate.row,
        score: candidate.score,
      })),
      strategy: "lexical",
      matchedKeywords: keywordResult.matchedKeywords,
      correctedKeywords: keywordResult.correctedKeywords,
      candidatesConsidered: candidateRows.length,
      error: null,
    };
  }

  /** Embeds any rows whose chunk text is not cached yet. */
  private async embedRows(rows: readonly DocRow<TMeta>[]): Promise<void> {
    const uncached = rows.filter((row) => !this.vectorCache.has(row.text));
    if (uncached.length === 0) {
      return;
    }
    const vectors = await this.embedTexts(uncached.map((row) => row.text));
    uncached.forEach((row, i) => {
      const vector = vectors[i];
      if (vector) {
        this.vectorCache.set(row.text, vector);
      }
    });
  }

  private cosineTo(queryVector: readonly number[], text: string): number {
    const vector = this.vectorCache.get(text);
    return vector === undefined ? 0 : cosineSimilarity(queryVector, vector);
  }

  /**
   * Builds (or rebuilds) the prepared Kiara store from the current rows.
   */
  private ensureStore(): Store<DocRow<TMeta>> {
    if (this.store === null || this.storeDirty) {
      const store = new Store(this.schema, this.storeOptions);
      store.loadRows(this.rows);
      store.prepare();
      this.store = store;
      this.storeDirty = false;
    }
    return this.store;
  }

  private async embedTexts(texts: readonly string[]): Promise<number[][]> {
    const vectors = await this.embed(texts);
    if (vectors.length !== texts.length) {
      throw new Error("The embedding function must return exactly one vector per input text");
    }
    return vectors;
  }
}

/**
 * Creates a client-side RAG retrieval index. Works with zero arguments:
 * a default dependency-free hashing embedder powers the ranking stage, and
 * metadata filters become available as soon as you describe `fields`.
 */
export function createRagIndex<TMeta extends object = Record<string, unknown>>(
  options: KiaraRagIndexOptions<TMeta> = {},
): KiaraRagIndex<TMeta> {
  return new KiaraRagIndex<TMeta>(options);
}