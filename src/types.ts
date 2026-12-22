import type { Condition, QueryValidationError } from "@kapoorlabs/kiara-ts";

/**
 * A document to index: chunkable text plus optional structured metadata.
 * Metadata fields must be described by the `fields` option of
 * `createRagIndex` so they can be used in `where` conditions.
 */
export interface RagDocument<TMeta extends object> {
  text: string;
  metadata?: TMeta;
}

/**
 * The Kiara row shape: metadata fields plus the chunk `text` field that
 * Kiara indexes for keyword search.
 */
export type DocRow<TMeta extends object> = TMeta & { text: string };

/**
 * Computes one embedding vector per input text, in input order.
 * Implementations must return vectors of consistent dimensionality for a
 * given index, and the same text should always produce the same vector.
 */
export type EmbeddingFunction = (texts: readonly string[]) => Promise<number[][]>;

export interface RetrieveOptions<TMeta extends object> {
  /**
   * Structured Kiara conditions applied inside Kiara before any embedding
   * work happens. Only rows passing these conditions can be retrieved.
   */
  readonly where?: readonly Condition<DocRow<TMeta>>[];
  /**
   * Kiara keyword strategy: `"best"` returns rows matching the largest
   * number of query keywords (falling back to the best partial match),
   * `"minimum"` only returns rows containing every keyword.
   * Default `"best"`.
   */
  readonly match?: "best" | "minimum";
  /**
   * Retrieval strategy. `"lexical"` uses only Kiara's keyword stage.
   * `"auto"` (default) additionally ranks the whole filter-passing corpus by
   * cosine similarity and fuses both channel rankings, so queries with weak
   * keyword overlap can still retrieve through the semantic channel — and
   * semantic-only ranking kicks in when the keyword stage finds nothing.
   */
  readonly mode?: "lexical" | "auto";
  /**
   * Pseudo-relevance feedback: when the first pass produces results with a
   * lexical anchor (`strategy: "hybrid"`), terms harvested from the top
   * chunks extend the query and the pipeline reruns; both passes are fused.
   * Off by default.
   */
  readonly expand?: boolean;
  /** Maximum number of chunks to return. Default 5. */
  readonly topK?: number;
  /** Maximum number of lexical candidates Kiara may return. Default 200. */
  readonly candidateLimit?: number;
}

export interface RetrievedChunk<TMeta extends object> {
  /** The matching Kiara row: metadata fields plus the chunk `text`. */
  readonly document: DocRow<TMeta>;
  /** Cosine similarity between the query and this chunk (-1 to 1, higher is better). */
  readonly score: number;
}

export interface RetrieveResult<TMeta extends object> {
  /** Top-ranked chunks after the ranking stage. */
  readonly results: readonly RetrievedChunk<TMeta>[];
  /** Which retrieval channel produced this result set. */
  readonly strategy: "lexical" | "semantic-fallback" | "hybrid" | "hybrid-expanded";
  /** Query keywords that matched the corpus. */
  readonly matchedKeywords: readonly string[];
  /** Typo corrections Kiara applied, keyed by the original query keyword. */
  readonly correctedKeywords: Readonly<Record<string, string>>;
  /** Number of lexical candidates that reached the ranking stage. */
  readonly candidatesConsidered: number;
  /** Kiara validation error for the `where` conditions, or `null`. */
  readonly error: QueryValidationError | null;
}