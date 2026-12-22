import { createRagIndex, numberField, Operator, textField } from "../src/index.js";
import type { Condition, DocRow, RetrieveOptions, RetrieveResult } from "../src/index.js";
import { sampleDocuments } from "./sampleDocs.js";
import type { DocMeta } from "./sampleDocs.js";

type Row = DocRow<DocMeta>;

const index = createRagIndex<DocMeta>({
  fields: [numberField("year"), textField("category", { caseInsensitive: true })],
});

const form = document.querySelector<HTMLFormElement>("#search-form")!;
const queryInput = document.querySelector<HTMLInputElement>("#query")!;
const categorySelect = document.querySelector<HTMLSelectElement>("#category")!;
const yearSelect = document.querySelector<HTMLSelectElement>("#year")!;
const statsEl = document.querySelector<HTMLDivElement>("#stats")!;
const resultsEl = document.querySelector<HTMLDivElement>("#results")!;

let indexElapsed = 0;

function buildConditions(): Condition<Row>[] {
  const conditions: Condition<Row>[] = [];
  if (yearSelect.value) {
    conditions.push({ field: "year", operator: Operator.GREATER_THAN_EQUAL, values: [Number(yearSelect.value)] });
  }
  if (categorySelect.value) {
    conditions.push({ field: "category", operator: Operator.EQUAL, values: [categorySelect.value] });
  }
  return conditions;
}

async function runSearch(): Promise<void> {
  const query = queryInput.value.trim();
  if (!query) return;

  const conditions = buildConditions();
  const options: RetrieveOptions<DocMeta> = conditions.length > 0 ? { where: conditions } : {};

  const started = performance.now();
  const result = await index.retrieve(query, options);
  const elapsed = Math.max(1, Math.round(performance.now() - started));

  render(query, result, elapsed);
}

function render(query: string, result: RetrieveResult<DocMeta>, elapsed: number): void {
  if (result.error) {
    statsEl.textContent = `Invalid filter: ${result.error.message}`;
    resultsEl.replaceChildren();
    return;
  }

  statsEl.textContent =
    `${result.candidatesConsidered} candidate(s) after Kiara filtering · ` +
    `${result.results.length} ranked · ${elapsed} ms · indexed ${sampleDocuments.length} docs in ${indexElapsed} ms`;

  const corrections = Object.entries(result.correctedKeywords);
  const correctionNote =
    corrections.length > 0
      ? `Corrected: ${corrections.map(([from, to]) => `"${from}" → "${to}"`).join(", ")}`
      : "";

  const cards = result.results.map((chunk) => {
    const card = document.createElement("div");
    card.className = "hit";

    const text = document.createElement("div");
    text.textContent = chunk.document.text;
    card.append(text);

    const scoreBar = document.createElement("div");
    scoreBar.className = "score-bar";
    scoreBar.style.width = `${Math.max(2, Math.round(Math.max(0, chunk.score) * 100))}%`;
    card.append(scoreBar);

    const meta = document.createElement("div");
    meta.className = "meta";
    meta.textContent = `${chunk.document.category} · ${chunk.document.year} · score ${chunk.score.toFixed(3)}`;
    card.append(meta);

    return card;
  });

  const children: Node[] = [];
  if (correctionNote) {
    const note = document.createElement("p");
    note.className = "correction";
    note.textContent = correctionNote;
    children.push(note);
  }
  if (cards.length === 0) {
    const empty = document.createElement("p");
    empty.className = "empty";
    empty.textContent = `No chunks matched "${query}" — try removing a filter.`;
    children.push(empty);
  }
  children.push(...cards);

  resultsEl.replaceChildren(...children);
}

// Index (no embeddings yet — chunks embed lazily on first retrieve), wire up
// the form, then run an initial search so the demo shows value immediately.
void (async () => {
  const started = performance.now();
  await index.addDocuments(sampleDocuments);
  indexElapsed = Math.round(performance.now() - started);

  form.addEventListener("submit", (event) => {
    event.preventDefault();
    void runSearch();
  });

  queryInput.value = "paymnt terms";
  void runSearch();
})();