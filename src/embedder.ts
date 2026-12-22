import { l2Normalize } from "./vectorMath.js";
import type { EmbeddingFunction } from "./types.js";

const FNV_OFFSET_BASIS = 0x811c9dc5;
const FNV_PRIME = 0x01000193;

function fnv1a(text: string, seed: number): number {
  let hash = (FNV_OFFSET_BASIS ^ seed) >>> 0;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, FNV_PRIME) >>> 0;
  }
  return hash;
}

/**
 * Splits text into lowercase word tokens, matching how the default hashing
 * embedder sees chunk text. Exported so features like query expansion can
 * analyze text consistently with the default embedder.
 */
export function tokenizeWords(text: string): string[] {
  return text
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((token) => token.length > 0);
}

/**
 * Dependency-free feature-hashing embedder, used as the default so the index
 * works with zero configuration, zero downloads and zero API keys. It hashes
 * unigrams and bigrams into a fixed-dimension vector that supports the
 * cosine re-ranking stage. Swap in `transformersEmbedder` (or any
 * `EmbeddingFunction`) for true semantic vectors.
 */
export function hashingEmbedder(dimensions = 256): EmbeddingFunction {
  if (dimensions < 1) {
    throw new RangeError("dimensions must be at least 1");
  }
  return async (texts) =>
    texts.map((text) => {
      const vector = new Array<number>(dimensions).fill(0);
      const tokens = tokenizeWords(text);
      const features = [...tokens];
      for (let i = 0; i + 1 < tokens.length; i++) {
        features.push(`${tokens[i]} ${tokens[i + 1]}`);
      }
      for (const feature of features) {
        const index = fnv1a(feature, 0) % dimensions;
        const sign = (fnv1a(feature, 1) & 1) === 0 ? 1 : -1;
        vector[index] += sign;
      }
      return l2Normalize(vector);
    });
}

interface FeatureExtractionPipeline {
  (
    texts: readonly string[],
    options: { pooling: "mean"; normalize: boolean },
  ): Promise<{ tolist(): number[][] }>;
}

/**
 * Local embedding adapter backed by `@huggingface/transformers` (optional
 * peer dependency). The model runs in-browser or in Node via WASM/WebGPU, so
 * nothing leaves the device. Install it with:
 * `npm install @huggingface/transformers`.
 */
export function transformersEmbedder(model = "Xenova/all-MiniLM-L6-v2"): EmbeddingFunction {
  let pipeline: Promise<FeatureExtractionPipeline> | null = null;
  return async (texts) => {
    if (pipeline === null) {
      // Non-literal specifier keeps the optional dependency lazy: the module
      // is only resolved when this embedder is actually used.
      const moduleName = "@huggingface/transformers";
      const { pipeline: createPipeline } = await import(moduleName);
      pipeline = createPipeline("feature-extraction", model) as Promise<FeatureExtractionPipeline>;
    }
    const extractor = await pipeline;
    const output = await extractor(texts, { pooling: "mean", normalize: true });
    return output.tolist();
  };
}