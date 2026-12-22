// Evaluation corpus: 36 short docs, 4 categories. ids are stable and used as
// relevance judgments by the runner.

export const docs = [
  // hr (1-9)
  { id: 1, category: "hr", year: 2025, text: "Employees receive 25 paid vacation days per calendar year, plus public holidays." },
  { id: 2, category: "hr", year: 2024, text: "Remote employees get a home office stipend of 300 USD per year for desks, chairs and monitors." },
  { id: 3, category: "hr", year: 2023, text: "New hires are enrolled in the health insurance plan on their first day." },
  { id: 4, category: "hr", year: 2025, text: "Parental leave grants 18 fully paid weeks, with 12 more weeks at half pay." },
  { id: 5, category: "hr", year: 2024, text: "Unused vacation days roll over once at the end of the year." },
  { id: 6, category: "hr", year: 2023, text: "The company provides free lunch every weekday and a snack bar in the cafeteria." },
  { id: 7, category: "hr", year: 2024, text: "Annual performance reviews happen in January and decide the yearly bonus." },
  { id: 8, category: "hr", year: 2023, text: "Travel for work is booked through the corporate portal; flights above 800 USD need manager approval." },
  { id: 9, category: "hr", year: 2025, text: "Standing desks and ergonomic chairs can be requested from facilities." },

  // finance (10-18)
  { id: 10, category: "finance", year: 2023, text: "Our payment terms are net 30 days after the invoice date." },
  { id: 11, category: "finance", year: 2025, text: "Customers may return any unopened product within 30 days of purchase for a full refund." },
  { id: 12, category: "finance", year: 2024, text: "Invoices are issued on the first business day of each month and can be paid by bank transfer." },
  { id: 13, category: "finance", year: 2023, text: "Late payments accrue interest at 2 percent per month after the due date." },
  { id: 14, category: "finance", year: 2024, text: "Expense reports must be submitted within 60 days and include itemized receipts." },
  { id: 15, category: "finance", year: 2025, text: "The monthly subscription costs 49 USD per seat and is billed annually." },
  { id: 16, category: "finance", year: 2023, text: "Purchase orders above 5000 USD require two signatures from the finance team." },
  { id: 17, category: "finance", year: 2024, text: "Payroll runs on the 25th of each month; corrections close three days earlier." },
  { id: 18, category: "finance", year: 2025, text: "Tax documents are mailed every February and available as PDF downloads." },

  // engineering (19-27)
  { id: 19, category: "engineering", year: 2025, text: "The public API allows 100 requests per minute per API key." },
  { id: 20, category: "engineering", year: 2024, text: "Webhooks are delivered with exponential backoff for 24 hours; a delivery fails after 50 attempts." },
  { id: 21, category: "engineering", year: 2023, text: "All production deployments go through the CI pipeline and require one approving review." },
  { id: 22, category: "engineering", year: 2024, text: "Single sign-on supports SAML and OIDC identity providers on the business plan." },
  { id: 23, category: "engineering", year: 2023, text: "Database backups run nightly and are retained for 35 days in encrypted storage." },
  { id: 24, category: "engineering", year: 2024, text: "The staging environment refreshes from production data every Sunday night." },
  { id: 25, category: "engineering", year: 2025, text: "Rate limiting returns HTTP 429 with a Retry-After header." },
  { id: 26, category: "engineering", year: 2023, text: "Kubernetes clusters auto-scale between 3 and 12 nodes based on CPU load." },
  { id: 27, category: "engineering", year: 2025, text: "Structured logs ship to the observability pipeline with 30 day retention." },

  // product (28-36)
  { id: 28, category: "product", year: 2024, text: "The mobile app supports offline mode and syncs when a connection returns." },
  { id: 29, category: "product", year: 2025, text: "Two-factor authentication can be enforced for every member of the workspace." },
  { id: 30, category: "product", year: 2023, text: "Audit logs are available on the enterprise plan and cover 18 months of activity." },
  { id: 31, category: "product", year: 2024, text: "Custom domains can be attached to any workspace after email verification." },
  { id: 32, category: "product", year: 2025, text: "The import wizard migrates CSV and Excel files with automatic column mapping." },
  { id: 33, category: "product", year: 2023, text: "Bulk editing supports up to 500 rows at once from the list view." },
  { id: 34, category: "product", year: 2024, text: "Templates let teams standardize recurring project structures in one click." },
  { id: 35, category: "product", year: 2025, text: "Guest access is limited to read-only sharing of single boards." },
  { id: 36, category: "product", year: 2023, text: "Keyboard shortcuts cover every action; press the question mark key to open the cheat sheet." },
];

/**
 * Three query classes:
 *  - lexical:    query keywords overlap the target doc (Kiara's home turf)
 *  - paraphrase: same meaning as the target, ~zero keyword overlap (the
 *                known weakness under test)
 *  - filtered:   lexical or paraphrase plus a structured `where` condition
 */
export const queries = [
  // lexical
  { id: "L1", type: "lexical", q: "net payment terms invoice days", relevant: [10] },
  { id: "L2", type: "lexical", q: "return unopened product refund purchase", relevant: [11] },
  { id: "L3", type: "lexical", q: "api requests per minute key", relevant: [19] },
  { id: "L4", type: "lexical", q: "webhook backoff delivery attempts", relevant: [20] },
  { id: "L5", type: "lexical", q: "expense reports receipts submitted", relevant: [14] },
  { id: "L6", type: "lexical", q: "backup nightly encrypted retained", relevant: [23] },

  // paraphrase (no keyword overlap with the target)
  { id: "P1", type: "paraphrase", q: "time away from work allowance", relevant: [1] },
  { id: "P2", type: "paraphrase", q: "budget for furniture in my apartment", relevant: [2] },
  { id: "P3", type: "paraphrase", q: "medical coverage start for staff", relevant: [3] },
  { id: "P4", type: "paraphrase", q: "break after having a baby", relevant: [4] },
  { id: "P5", type: "paraphrase", q: "getting throttled when calling too often", relevant: [19] },
  { id: "P6", type: "paraphrase", q: "moving my old sheets into the tool", relevant: [32] },

  // filtered
  { id: "F1", type: "filtered", q: "invoice issued month", relevant: [12],
    where: [{ field: "year", operator: "GREATER_THAN_EQUAL", values: [2024] }] },
  { id: "F2", type: "filtered", q: "refund window", relevant: [11],
    where: [{ field: "category", operator: "EQUAL", values: ["finance"] }] },
  { id: "F3", type: "filtered", q: "time away from work", relevant: [1],
    where: [{ field: "category", operator: "EQUAL", values: ["hr"] }] },
];