export interface DocMeta {
  category: "hr" | "finance" | "engineering";
  year: number;
}

export const sampleDocuments = [
  {
    text: "Our payment terms are net 30 days after the invoice date. Late payments accrue interest at 2 percent per month.",
    metadata: { category: "finance", year: 2023 },
  },
  {
    text: "Invoices are issued on the first business day of each month and can be paid by bank transfer or corporate card.",
    metadata: { category: "finance", year: 2024 },
  },
  {
    text: "Employees receive 25 paid vacation days per calendar year, plus public holidays. Unused vacation days roll over once.",
    metadata: { category: "hr", year: 2025 },
  },
  {
    text: "Remote employees get a home office stipend of 300 USD per calendar year for chairs, desks and monitors.",
    metadata: { category: "hr", year: 2024 },
  },
  {
    text: "New hires are enrolled in the health insurance plan on their first day. Dependents can be added during open enrollment.",
    metadata: { category: "hr", year: 2023 },
  },
  {
    text: "The public API allows 100 requests per minute per API key. Higher rate limits require an enterprise plan.",
    metadata: { category: "engineering", year: 2025 },
  },
  {
    text: "Webhooks are delivered with exponential backoff for 24 hours. A delivery fails after 50 retry attempts.",
    metadata: { category: "engineering", year: 2024 },
  },
  {
    text: "All production deployments go through the CI pipeline and require one approving code review before release.",
    metadata: { category: "engineering", year: 2023 },
  },
  {
    text: "Customers may return any unopened product within 30 days of purchase for a full refund to the original payment method.",
    metadata: { category: "finance", year: 2025 },
  },
  {
    text: "Expense reports must be submitted within 60 days of the purchase date and include an itemized receipt.",
    metadata: { category: "finance", year: 2023 },
  },
  {
    text: "Single sign-on is available on the business plan and supports SAML and OIDC identity providers.",
    metadata: { category: "engineering", year: 2024 },
  },
  {
    text: "Parental leave grants 18 fully paid weeks to every parent, with an optional 12 additional weeks at half pay.",
    metadata: { category: "hr", year: 2025 },
  },
] as const;