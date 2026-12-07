/** One funding opportunity as the extraction model returns it (stored verbatim in opportunities.payload). */
export interface ExtractedOpportunity {
  category: string | null;
  donor: string | null;
  opportunity_name: string;
  link: string | null;
  launch_date: string | null;
  deadline: string | null;
  is_expired: boolean;
  sector: string | null;
  region: string | null;
  grant_value: string | null;
  eligibility: string | null;
  summary: string | null;
  fit_score: number;
  fit_reason: string | null;
}

/** JSON schema for strict structured output; every field required, unknowns as null. */
export const EXTRACTED_OPPORTUNITY_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: [
    "category",
    "donor",
    "opportunity_name",
    "link",
    "launch_date",
    "deadline",
    "is_expired",
    "sector",
    "region",
    "grant_value",
    "eligibility",
    "summary",
    "fit_score",
    "fit_reason",
  ],
  properties: {
    category: { type: ["string", "null"], description: "Grant, Call for proposals, RFP, RFA, Tender, Fellowship, Prize…" },
    donor: { type: ["string", "null"] },
    opportunity_name: { type: "string" },
    link: { type: ["string", "null"], description: "Absolute URL of this specific opportunity, if it has its own page." },
    launch_date: { type: ["string", "null"], description: "As YYYY-MM-DD when a date is given." },
    deadline: { type: ["string", "null"], description: "As YYYY-MM-DD when a date is given, or the page's wording such as 'Rolling'." },
    is_expired: { type: "boolean" },
    sector: { type: ["string", "null"] },
    region: { type: ["string", "null"], description: "Countries or regions eligible or targeted." },
    grant_value: { type: ["string", "null"], description: "Amount and currency as written, e.g. 'USD 50,000–250,000'." },
    eligibility: { type: ["string", "null"] },
    summary: { type: ["string", "null"], description: "Two or three sentences." },
    fit_score: { type: "integer", minimum: 0, maximum: 100 },
    fit_reason: { type: ["string", "null"], description: "One or two sentences explaining the score against the organisation profile." },
  },
} as const;
