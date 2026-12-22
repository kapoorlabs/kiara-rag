/**
 * Scale benchmark: builds a synthetic corpus (default 10,000 docs) and
 * measures indexing cost and per-query latency for the lexical and hybrid
 * channels, including the one-time semantic warm-up cost.
 *
 *   node eval/scale.mjs [--docs 10000] [--embedder hashing|transformers] [--queries 50]
 *
 * Synthetic docs are 2-3 sentence HR/finance/engineering/product blurbs so
 * keyword queries have realistic hit rates.
 */
import { createRagIndex, hashingEmbedder, transformersEmbedder, numberField, textField } from "../dist/index.js";

const args = process.argv.slice(2);
const flag = (name, fallback) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && args[i + 1] ? args[i + 1] : fallback;
};
const TOTAL = Number(flag("docs", 10000));
const QUERIES = Number(flag("queries", 50));
const embedderName = flag("embedder", "hashing");

const SUBJECTS = {
  hr: ["vacation policy", "parental leave", "expense reimbursement", "onboarding checklist", "salary bands", "remote work stipend", "performance review", "benefits enrollment", "sabbatical request"],
  finance: ["invoice payment terms", "quarterly budget forecast", "tax filing deadline", "vendor contract renewal", "payroll schedule", "purchase order approval", "expense audit", "cash flow report", "procurement limits"],
  engineering: ["database migration plan", "api rate limiting", "ci pipeline flakiness", "kubernetes cluster autoscaling", "cache invalidation strategy", "incident postmortem template", "service latency budget", "schema change review", "deploy rollback steps"],
  product: ["pricing page experiment", "user onboarding funnel", "churn survey results", "feature request triage", "beta program feedback", "roadmap prioritization", "usability study findings", "activation metrics", "conversion tracking"],
};
const CATEGORIES = Object.keys(SUBJECTS);
const FILLER = "the team reviewed this in the weekly sync and documented the outcome for future reference ";

function makeDoc(i) {
  const category = CATEGORIES[i % CATEGORIES.length];
  const subject = SUBJECTS[category][i % SUBJECTS[category].length];
  const text = `${subject}: internal note ${i}. ${FILLER.repeat(1 + (i % 3))}Year ${2020 + (i % 5)}.`;
  return { text, metadata: { id: i, category, year: 2020 + (i % 5) } };
}

const embedder = embedderName === "transformers" ? transformersEmbedder() : hashingEmbedder();
const embed = embedder;

const docs = [];
for (let i = 0; i < TOTAL; i++) docs.push(makeDoc(i));

console.log(`=== scale benchmark: ${TOTAL} docs, ${QUERIES} queries, embedder=${embedderName} ===`);

const index = createRagIndex({
  fields: [numberField("id"), numberField("year"), textField("category", { caseInsensitive: true })],
  embed,
});

let t0 = performance.now();
await index.addDocuments(docs);
console.log(`addDocuments (chunking): ${Math.round(performance.now() - t0)} ms`);

// First hybrid query embeds the whole corpus — the one-time semantic warm-up.
const warmQueries = ["vacation policy", "invoice payment terms", "database migration", "pricing experiment", "incident postmortem"];
t0 = performance.now();
await index.retrieve(warmQueries[0]);
const warmupMs = performance.now() - t0;
console.log(`first hybrid query (embeds whole corpus): ${(warmupMs / 1000).toFixed(2)} s`);

// Warm lexical + hybrid latency over many queries.
const lexicalTimes = [];
const hybridTimes = [];
for (let i = 0; i < QUERIES; i++) {
  const q = warmQueries[i % warmQueries.length];
  let t = performance.now();
  await index.retrieve(q, { mode: "lexical" });
  lexicalTimes.push(performance.now() - t);
  t = performance.now();
  await index.retrieve(q);
  hybridTimes.push(performance.now() - t);
}
const p = (arr, pctile) => arr.slice().sort((a, b) => a - b)[Math.floor(arr.length * pctile)] ?? arr[arr.length - 1];
const avg = (arr) => arr.reduce((a, b) => a + b, 0) / arr.length;
console.log(`lexical  mode: avg ${avg(lexicalTimes).toFixed(2)} ms  p95 ${p(lexicalTimes, 0.95).toFixed(2)} ms`);
console.log(`hybrid   mode: avg ${avg(hybridTimes).toFixed(2)} ms  p95 ${p(hybridTimes, 0.95).toFixed(2)} ms  (vectors cached)`);

// Filtered semantic fallback (keyword stage empty, filters apply).
t0 = performance.now();
const fb = await index.retrieve("time away from work", {
  where: [{ field: "category", operator: "EQUAL", values: ["hr"] }],
});
console.log(`filtered semantic fallback: ${Math.round(performance.now() - t0)} ms, ${fb.results.length} results, strategy=${fb.strategy}`);