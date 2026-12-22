export {
  createRagIndex,
  KiaraRagIndex,
  type KiaraRagIndexOptions,
} from "./ragIndex.js";
export { chunkText, type ChunkerOptions } from "./chunker.js";
export { hashingEmbedder, transformersEmbedder, tokenizeWords } from "./embedder.js";
export { cosineSimilarity, dotProduct, l2Normalize } from "./vectorMath.js";
export type {
  DocRow,
  EmbeddingFunction,
  RagDocument,
  RetrieveOptions,
  RetrieveResult,
  RetrievedChunk,
} from "./types.js";

// Re-exported so a quick start needs exactly one import.
export {
  booleanField,
  createCondition,
  defineSchema,
  enumField,
  longField,
  numberField,
  Operator,
  textField,
  type Condition,
  type Operator as OperatorType,
} from "@kapoorlabs/kiara-ts";