// Retrieval quality harness. Run after `npm run build`:
//   node eval/run.mjs --label <name> --modes lexical,auto,hybrid,expand [--embedder transformers]
// Appends one JSON line per (label, mode) to eval/results.jsonl.
import { createRagIndex, numberField, textField, Operator } from "../dist/index.js";
import { docs, queries } from "./data.mjs";
import { parseArgs } from "node:util";
import { appendFileSync } from "node:fs";

const { values } = parseArgs({
  options: {
    label: { type: "string", default: "run" },
    modes: { type: "string", default: "lexical" },
    embedder: { type: "string", default: "hashing" },
    topK: { type: "string", default: "5" },
  },
});

const topK = Number(values.topK);
const modes = values.modes.split(",").map((m) => m.trim()).filter(Boolean);

function modeOptions(mode) {
  switch (mode) {
    case "lexical": return { mode: "lexical" };
    case "auto": return {}; // "auto" is the library default
    case "hybrid": return { mode: "hybrid" };
    case "expand": return { mode: "hybrid", expand: true };
    default: throw new Error(`Unknown mode: ${mode}`);
  }
}

async function buildIndex() {
  const options = {
    fields: [numberField("id"), numberField("year"), textField("category", { caseInsensitive: true })],
  };
  if (values.embedder === "transformers") {
    const { transformersEmbedder } = await import("../dist/index.js");
    options.embed = transformersEmbedder();
  }
  const index = createRagIndex(options);
  const started = performance.now();
  await index.addDocuments(docs.map(({ id, category, year, text }) => ({ text, metadata: { id, category, year } })));
  const indexMs = Math.round(performance.now() - started);
  return { index, indexMs };
}

// The mode under test is applied uniformly; filtered queries add `where` on top.
async function evaluate(index, mode) {
  const perType = {};
  const latencies = [];
  let zeroResultQueries = 0;

  for (const query of queries) {
    const options = { ...modeOptions(mode), topK };
    if (query.where) {
      options.where = query.where.map((c) => ({ ...c, operator: Operator[c.operator] }));
    }

    const started = performance.now();
    const result = await index.retrieve(query.q, options);
    latencies.push(performance.now() - started);

    const got = result.results.map((r) => r.document.id);
    const hits = query.relevant.filter((id) => got.includes(id)).length;
    const recall = hits / query.relevant.length;
    const firstRelevantRank = got.findIndex((id) => query.relevant.includes(id));
    const rr = firstRelevantRank === -1 ? 0 : 1 / (firstRelevantRank + 1);

    perType[query.type] ??= { n: 0, recallSum: 0, rrSum: 0 };
    perType[query.type].n += 1;
    perType[query.type].recallSum += recall;
    perType[query.type].rrSum += rr;
    if (result.results.length === 0) zeroResultQueries += 1;
  }

  const summary = {};
  let recallAll = 0;
  let rrAll = 0;
  let nAll = 0;
  for (const [type, s] of Object.entries(perType)) {
    summary[type] = {
      recallAt5: +(s.recallSum / s.n).toFixed(3),
      mrr: +(s.rrSum / s.n).toFixed(3),
      n: s.n,
    };
    recallAll += s.recallSum;
    rrAll += s.rrSum;
    nAll += s.n;
  }
  summary.all = {
    recallAt5: +(recallAll / nAll).toFixed(3),
    mrr: +(rrAll / nAll).toFixed(3),
  };

  return {
    label: values.label,
    embedder: values.embedder,
    mode,
    topK,
    perType: summary,
    zeroResultQueries,
    avgLatencyMs: +(latencies.reduce((a, b) => a + b, 0) / latencies.length).toFixed(2),
    p95LatencyMs: +quantile(latencies, 0.95).toFixed(2),
  };
}

function quantile(values, q) {
  const s = [...values].sort((a, b) => a - b);
  const pos = (s.length - 1) * q;
  const base = Math.floor(pos);
  const rest = pos - base;
  return s[base + 1] !== undefined ? s[base] + rest * (s[base + 1] - s[base]) : s[base];
}

const { index, indexMs } = await buildIndex();
const report = { indexMs, modes: [] };
for (const mode of modes) {
  const result = await evaluate(index, mode);
  report.modes.push(result);
  appendFileSync(new URL("./results.jsonl", import.meta.url), JSON.stringify(result) + "\n");
}

// Pretty-print
console.log(`\n=== ${values.label} (embedder: ${values.embedder}, ${docs.length} docs indexed in ${indexMs} ms) ===`);
for (const m of report.modes) {
  const row = (t) =>
    m.perType[t]
      ? `recall@5=${m.perType[t].recallAt5.toFixed(2)} mrr=${m.perType[t].mrr.toFixed(2)}`
      : "n/a";
  console.log(
    `mode=${m.mode.padEnd(8)} | lexical(${m.perType.lexical?.n ?? 0}): ${row("lexical")}` +
      ` | paraphrase(${m.perType.paraphrase?.n ?? 0}): ${row("paraphrase")}` +
      ` | filtered(${m.perType.filtered?.n ?? 0}): ${row("filtered")}` +
      ` | ALL recall@5=${m.perType.all.recallAt5.toFixed(2)} mrr=${m.perType.all.mrr.toFixed(2)}` +
      ` | avg ${m.avgLatencyMs} ms p95 ${m.p95LatencyMs} ms zero-result ${m.zeroResultQueries}`,
  );
}