export interface ChunkerOptions {
  /** Target maximum chunk length in characters. Default 1000. */
  readonly size?: number;
  /** Trailing characters carried into the next chunk. Default 150. */
  readonly overlap?: number;
}

const SENTENCE_PATTERN = /[^.!?\n]+[.!?]*\s*/g;

/**
 * Splits text into overlapping chunks, preferring sentence boundaries and
 * hard-splitting oversized sentences. Chunk length is a target: a chunk may
 * run slightly over `size` when a trailing sentence pushes past it.
 */
export function chunkText(text: string, options: ChunkerOptions = {}): string[] {
  const size = options.size ?? 1000;
  if (size < 1) {
    throw new RangeError("chunk size must be at least 1");
  }
  // Overlap is clamped so the hard-split advance step always moves forward.
  const overlap = Math.min(options.overlap ?? 150, Math.floor(size / 2));
  const trimmed = text.trim();
  if (trimmed.length === 0) {
    return [];
  }

  const sentences = trimmed.match(SENTENCE_PATTERN) ?? [trimmed];
  const chunks: string[] = [];
  let current = "";

  const pushCurrent = (): void => {
    const piece = current.trim();
    if (piece.length > 0) {
      chunks.push(piece);
    }
  };

  for (const sentence of sentences) {
    if (sentence.length > size) {
      if (current.length > 0) {
        pushCurrent();
        current = "";
      }
      let start = 0;
      while (start < sentence.length) {
        const piece = sentence.slice(start, start + size).trim();
        if (piece.length > 0) {
          chunks.push(piece);
        }
        if (start + size >= sentence.length) {
          break;
        }
        start += size - overlap;
      }
      continue;
    }
    if (current.length > 0 && current.length + sentence.length > size) {
      pushCurrent();
      current = overlap > 0 ? trailingWords(current, overlap) : "";
    }
    current += sentence;
  }
  pushCurrent();
  return chunks;
}

/**
 * Last `count` characters of `text`, aligned to a word start when possible.
 */
function trailingWords(text: string, count: number): string {
  const slice = text.slice(-count);
  const spaceIndex = slice.indexOf(" ");
  return spaceIndex === -1 ? slice : slice.slice(spaceIndex + 1);
}