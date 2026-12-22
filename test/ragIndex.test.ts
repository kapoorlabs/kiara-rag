import { describe, expect, it } from "vitest";
import {
  chunkText,
  cosineSimilarity,
  createRagIndex,
  hashingEmbedder,
  numberField,
  Operator,
  textField,
} from "../src/index.js";
import type { Condition, DocRow, EmbeddingFunction, RagDocument } from "../src/index.js";

interface DocMeta {
  category: string;
  year: number;
}

const DOCS: RagDocument<DocMeta>[] = [
  {
    text: "Our payment terms are net 30 days after the invoice date. Late payments accrue interest at 2 percent per month.",
    metadata: { category: "finance", year: 2023 },
  },
  {
    text: "Employees receive 25 paid vacation days per calendar year, plus public holidays.",
    metadata: { category: "hr", year: 2024 },
  },
  {
    text: "Customers may return any unopened product within 30 days of purchase for a full refund.",
    metadata: { category: "finance", year: 2024 },
  },
  {
    text: "The public API allows 100 requests per minute per API key. Higher limits require an enterprise plan.",
    metadata: { category: "engineering", year: 2023 },
  },
  {
    text: "Remote employees get a home office stipend of 300 USD per calendar year.",
    metadata: { category: "hr", year: 2023 },
  },
];

describe("createRagIndex", () => {
  it("works with zero configuration", async () => {
    const index = createRagIndex();
    await index.addDocuments([
      { text: "Our payment terms are net 30 days after the invoice date." },
      { text: "Employees receive 25 paid vacation days per calendar year." },
      { text: "The public API allows 100 requests per minute per API key." },
    ]);

    const result = await index.retrieve("invoice payment deadline");

    expect(result.error).toBeNull();
    expect(result.results.length).toBeGreaterThan(0);
    expect(result.results[0]?.document.text).toContain("payment terms");
  });

  it("narrows candidates with structured filters before ranking", async () => {
    const index = createRagIndex<DocMeta>({
      fields: [numberField("year"), textField("category", { caseInsensitive: true })],
    });
    await index.addDocuments(DOCS);

    const result = await index.retrieve("vacation days", {
      where: [{ field: "year", operator: Operator.GREATER_THAN_EQUAL, values: [2024] }],
    });

    expect(result.error).toBeNull();
    expect(result.results[0]?.document.text).toContain("vacation");
  });

  it("rescues filtered-out keyword misses via semantic fallback", async () => {
    const index = createRagIndex<DocMeta>({
      fields: [numberField("year"), textField("category", { caseInsensitive: true })],
    });
    await index.addDocuments(DOCS);

    // No engineering row mentions "vacation": the keyword stage comes back
    // empty, so auto mode falls back to semantic ranking — but strictly
    // within the filter.
    const result = await index.retrieve("vacation", {
      where: [{ field: "category", operator: Operator.EQUAL, values: ["engineering"] }],
    });

    expect(result.error).toBeNull();
    expect(result.strategy).toBe("semantic-fallback");
    expect(result.results.length).toBeGreaterThan(0);
    for (const chunk of result.results) {
      expect(chunk.document.category).toBe("engineering");
    }
  });

  it("strict lexical mode still returns an empty result set", async () => {
    const index = createRagIndex<DocMeta>({
      fields: [numberField("year"), textField("category", { caseInsensitive: true })],
    });
    await index.addDocuments(DOCS);

    const result = await index.retrieve("vacation", {
      mode: "lexical",
      where: [{ field: "category", operator: Operator.EQUAL, values: ["engineering"] }],
    });

    expect(result.error).toBeNull();
    expect(result.results).toHaveLength(0);
    expect(result.strategy).toBe("lexical");
  });

  it("fuses lexical and semantic channels in auto mode", async () => {
    const index = createRagIndex<DocMeta>({
      fields: [numberField("year"), textField("category", { caseInsensitive: true })],
    });
    await index.addDocuments(DOCS);

    const result = await index.retrieve("paymnt terms");

    expect(result.error).toBeNull();
    expect(result.strategy).toBe("hybrid");
    expect(result.results[0]?.document.text).toContain("payment terms");
    expect(result.correctedKeywords["paymnt"]).toBe("payment");
  });

  it("expands queries via pseudo-relevance feedback when asked", async () => {
    const index = createRagIndex<DocMeta>({
      fields: [numberField("year"), textField("category", { caseInsensitive: true })],
    });
    await index.addDocuments(DOCS);

    const result = await index.retrieve("paymnt terms", { expand: true });

    expect(result.error).toBeNull();
    expect(result.strategy).toBe("hybrid-expanded");
    expect(result.results[0]?.document.text).toContain("payment terms");
  });

  it("returns no results for an empty query without fallback", async () => {
    const index = createRagIndex<DocMeta>({
      fields: [numberField("year"), textField("category", { caseInsensitive: true })],
    });
    await index.addDocuments(DOCS);

    const result = await index.retrieve("   ");

    expect(result.error).toBeNull();
    expect(result.results).toHaveLength(0);
  });

  it("corrects typos without extra configuration", async () => {
    const index = createRagIndex<DocMeta>({
      fields: [numberField("year"), textField("category", { caseInsensitive: true })],
    });
    await index.addDocuments(DOCS);

    const result = await index.retrieve("paymnt temrs");

    expect(result.results[0]?.document.text).toContain("payment terms");
    expect(result.correctedKeywords["paymnt"]).toBe("payment");
  });

  it("switches between best-match and minimum-match modes", async () => {
    const index = createRagIndex<DocMeta>({
      fields: [numberField("year"), textField("category", { caseInsensitive: true })],
    });
    await index.addDocuments(DOCS);

    const best = await index.retrieve("vacation stipend");
    const minimum = await index.retrieve("vacation stipend", { match: "minimum" });

    // No single row contains both keywords, so "best" still finds the row
    // matching one of them while "minimum" (every keyword) finds none.
    expect(best.results.length).toBeGreaterThan(0);
    expect(minimum.results).toHaveLength(0);

    // When rows do contain every keyword, minimum-match finds them all.
    const both = await index.retrieve("calendar year", { match: "minimum" });
    expect(both.results.length).toBeGreaterThan(0);
  });

  it("reports invalid conditions as an error value instead of throwing", async () => {
    const index = createRagIndex<DocMeta>({
      fields: [numberField("year"), textField("category", { caseInsensitive: true })],
    });
    await index.addDocuments(DOCS);

    const invalid = [{ field: "nonexistent", operator: Operator.EQUAL, values: ["x"] }] as unknown as Condition<
      DocRow<DocMeta>
    >[];

    const result = await index.retrieve("vacation", { where: invalid });

    expect(result.error).not.toBeNull();
    expect(result.results).toHaveLength(0);
  });

  it("only embeds candidate chunks, and caches their vectors", async () => {
    const embeddedTexts: string[] = [];
    const base = hashingEmbedder(64);
    const countingEmbedder: EmbeddingFunction = async (texts) => {
      embeddedTexts.push(...texts);
      return base(texts);
    };

    const index = createRagIndex<DocMeta>({ embed: countingEmbedder });
    await index.addDocuments(DOCS);

    await index.retrieve("vacation days");
    const afterFirst = embeddedTexts.length;
    expect(afterFirst).toBeGreaterThan(1);

    await index.retrieve("vacation days");
    expect(embeddedTexts.length).toBe(afterFirst + 1);
  });
});

describe("chunkText", () => {
  it("splits long text into overlapping sentence chunks", () => {
    const sentences = Array.from({ length: 12 }, (_, i) => `Sentence number ${i} talks about topic ${i}.`);
    const text = sentences.join(" ");

    const chunks = chunkText(text, { size: 120, overlap: 30 });

    expect(chunks.length).toBeGreaterThan(1);
    for (const chunk of chunks) {
      expect(chunk.length).toBeLessThanOrEqual(120 + 30);
    }
    expect(chunks[0]).toContain("topic 0");
    expect(chunks[chunks.length - 1]).toContain("topic 11");
  });

  it("returns the original text as a single chunk when it fits", () => {
    const chunks = chunkText("Short and sweet.");

    expect(chunks).toHaveLength(1);
    expect(chunks[0]).toContain("Short and sweet.");
  });

  it("returns an empty list for empty text", () => {
    expect(chunkText("   ")).toHaveLength(0);
  });
});

describe("hashingEmbedder", () => {
  it("is deterministic and L2-normalized", async () => {
    const embed = hashingEmbedder();

    const [a] = await embed(["The quick brown fox"]);
    const [b] = await embed(["The quick brown fox"]);

    expect(a).toEqual(b);
    const norm = Math.sqrt(a!.reduce((sum, value) => sum + value * value, 0));
    expect(norm).toBeCloseTo(1, 5);
  });

  it("produces different vectors for different texts", async () => {
    const embed = hashingEmbedder();
    const [a] = await embed(["payment terms"]);
    const [b] = await embed(["vacation policy"]);

    expect(cosineSimilarity(a!, b!)).toBeLessThan(0.99);
  });
});