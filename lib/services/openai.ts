import OpenAI from "openai";
import { z } from "zod";
import { config } from "../config";
import type { AiUsage } from "../domain/cost";
import { EXTRACTED_OPPORTUNITY_SCHEMA, type ExtractedOpportunity } from "../domain/opportunity";
import type { AiCommon, AiProvider, Narrative, TriageDecision } from "./types";

type JsonSchema = Record<string, unknown>;

const PROFILE_FALLBACK =
  "No organisation profile has been written yet. Assume an international NGO working on child wellbeing, education, health, WASH, livelihoods and emergency response in low- and middle-income countries.";

function profile(p: string) {
  return p.trim() || PROFILE_FALLBACK;
}

const isReasoningModel = (m: string) => /^(gpt-5|o\d)/.test(m);

const text = z.string().nullable().catch(null);
const extractedItem: z.ZodType<ExtractedOpportunity> = z.object({
  category: text,
  donor: text,
  opportunity_name: z.string().trim().min(1),
  link: text,
  launch_date: text,
  deadline: text,
  is_expired: z.boolean().catch(false),
  sector: text,
  region: text,
  grant_value: text,
  eligibility: text,
  summary: text,
  fit_score: z.number().catch(0),
  fit_reason: text,
});

export class AiError extends Error {}

export function openaiProvider(apiKey = config.openaiApiKey()): AiProvider {
  const client = new OpenAI({ apiKey, maxRetries: 3, timeout: 10 * 60_000 });

  async function call<T>(args: {
    opts: AiCommon;
    name: string;
    schema: JsonSchema;
    validate: z.ZodType<T>;
    system: string;
    user: string;
    webSearchDomain?: string;
  }): Promise<{ data: T; usage: AiUsage }> {
    const { opts } = args;
    const res = await client.responses.create(
      {
        model: opts.model,
        input: [
          { role: "developer", content: args.system },
          { role: "user", content: args.user },
        ],
        ...(args.webSearchDomain
          ? {
              tools: [
                {
                  type: "web_search" as const,
                  filters: { allowed_domains: [args.webSearchDomain] },
                  search_context_size: "medium" as const,
                },
              ],
            }
          : {}),
        ...(isReasoningModel(opts.model) ? { reasoning: { effort: "low" as const } } : {}),
        text: { format: { type: "json_schema", name: args.name, schema: args.schema, strict: true } },
      },
      { signal: opts.signal },
    );
    const usage: AiUsage = {
      model: res.model ?? opts.model,
      inputTokens: res.usage?.input_tokens ?? 0,
      cachedInputTokens: res.usage?.input_tokens_details?.cached_tokens ?? 0,
      outputTokens: res.usage?.output_tokens ?? 0,
      webSearchCalls: (res.output ?? []).filter((o) => o.type === "web_search_call").length,
    };
    let parsed: unknown;
    try {
      parsed = JSON.parse(res.output_text);
    } catch {
      throw new AiError(`The model returned malformed JSON for ${args.name} (status ${res.status}).`);
    }
    const valid = args.validate.safeParse(parsed);
    if (!valid.success) throw new AiError(`The model's ${args.name} response did not match the expected shape.`);
    return { data: valid.data, usage };
  }

  return {
    async triage(candidates, opts) {
      const { data, usage } = await call({
        opts,
        name: "triage",
        schema: {
          type: "object",
          additionalProperties: false,
          required: ["decisions"],
          properties: {
            decisions: {
              type: "array",
              items: {
                type: "object",
                additionalProperties: false,
                required: ["index", "read", "reason"],
                properties: {
                  index: { type: "integer" },
                  read: { type: "boolean" },
                  reason: { type: "string" },
                },
              },
            },
          },
        },
        validate: z.object({ decisions: z.array(z.object({ index: z.number().int(), read: z.boolean(), reason: z.string() })) }),
        system: [
          "You screen search results for a grants team before anyone spends time reading them.",
          "For each result decide whether the page is worth a full read: it likely describes or lists one or more specific funding opportunities (grants, calls for proposals, RFPs, RFAs, NOFOs, programme tenders, fellowships, prizes) that an organisation like the one profiled could apply for, open now or recently.",
          "Do not read: job vacancies; news or blog posts that only mention funding; events and webinars; announcements of past awards or lists of grantees; annual reports; consumer or household subsidies (home energy, boilers, cars, personal hardship); funding for individuals' private needs; test, placeholder or login pages; generic pages with no specific opportunity.",
          "When genuinely unsure, choose read: a wrongly rejected page is a missed grant.",
          "reason: at most 15 words, plain language, saying what the page is (e.g. 'Job advert for a finance officer', 'Open call for child protection grants in Asia').",
          "Return exactly one decision per result, using its index.",
        ].join("\n"),
        user: `Organisation profile:\n${profile(opts.orgProfile)}\n\nToday: ${opts.today}\n\nSearch results:\n${candidates
          .map((c, i) => `[${i}] ${c.url}\nTitle: ${c.title}\nSnippet: ${c.snippet}`)
          .join("\n\n")}`,
      });
      const byIndex = new Map(data.decisions.map((d) => [d.index, d]));
      const decisions: TriageDecision[] = candidates.map((c, i) => {
        const d = byIndex.get(i);
        // A result the model skipped is read rather than silently dropped.
        return d
          ? { url: c.url, read: d.read, reason: d.reason.trim() || (d.read ? "Worth reading" : "Not relevant") }
          : { url: c.url, read: true, reason: "No triage decision returned; read to be safe" };
      });
      return { decisions, usage };
    },

    async extract(page, opts) {
      const { data, usage } = await call({
        opts,
        name: "extraction",
        schema: {
          type: "object",
          additionalProperties: false,
          required: ["opportunities"],
          properties: { opportunities: { type: "array", items: EXTRACTED_OPPORTUNITY_SCHEMA } },
        },
        validate: z.object({ opportunities: z.array(z.unknown()) }),
        webSearchDomain: page.domain,
        system: [
          "You extract funding opportunities from a donor's web page for a grants team.",
          "Extract every distinct funding opportunity the page describes or lists. A page may have none, one, or many.",
          "Use only what the page (or a detail page it links to on the same site) actually states. Never guess dates, amounts or eligibility; use null when something is not stated.",
          "Write dates as YYYY-MM-DD when a date is given. For deadlines with no date, copy the page's wording (e.g. 'Rolling').",
          "link: the opportunity's own detail page if it has one, as an absolute URL; otherwise null.",
          "fit_score (0–100) against the organisation profile: 75+ strong match on sector, geography and eligibility; 55–74 partial match; below 55 weak. Use 0 when it has expired or the organisation is clearly ineligible.",
          "fit_reason: one or two plain sentences. Say plainly if the organisation is ineligible, the region is not covered, or applicants are restricted.",
          "If the page lists no specific opportunity (e.g. a general funding policy page), return an empty list.",
        ].join("\n"),
        user: [
          `Organisation profile:\n${profile(opts.orgProfile)}`,
          `Today: ${opts.today}`,
          `Page: ${page.url}${page.title ? `\nTitle: ${page.title}` : ""}`,
          page.text
            ? `Text snapshot of the page (may be truncated or miss content rendered by JavaScript; use web search on ${page.domain} to open the live page or linked detail pages if details are missing):\n"""\n${page.text}\n"""`
            : `The page could not be fetched directly. Use web search on ${page.domain} to read ${page.url}.`,
        ].join("\n\n"),
      });
      const items = data.opportunities.flatMap((o) => {
        const r = extractedItem.safeParse(o);
        return r.success ? [r.data] : [];
      });
      return { items, usage };
    },

    async narrate(input, opts) {
      const { data, usage } = await call<Narrative>({
        opts,
        name: "report_narrative",
        schema: {
          type: "object",
          additionalProperties: false,
          required: ["executive_summary", "items"],
          properties: {
            executive_summary: { type: "string" },
            items: {
              type: "array",
              items: {
                type: "object",
                additionalProperties: false,
                required: ["link", "headline", "action_note"],
                properties: { link: { type: "string" }, headline: { type: "string" }, action_note: { type: "string" } },
              },
            },
          },
        },
        validate: z.object({
          executive_summary: z.string(),
          items: z.array(z.object({ link: z.string(), headline: z.string(), action_note: z.string() })),
        }),
        system: [
          "You write the narrative for an internal funding-opportunities email to a grants team.",
          "The order and selection of items is already decided; do not rank, reorder, add or drop anything.",
          "executive_summary: 2–4 sentences on what is in this batch and what deserves attention first. If no item is featured, say plainly that there are no strongly matching opportunities in this batch.",
          "For each featured item write a headline (max 12 words, what the opportunity is) and an action_note (one sentence: the concrete next step and any deadline pressure).",
          "Be factual; do not invent amounts, dates or eligibility.",
        ].join("\n"),
        user: `Organisation profile:\n${profile(opts.orgProfile)}\n\nToday: ${opts.today}\nFeature threshold: fit ${input.minFit}+\n\nFeatured items:\n${
          input.featured.length ? JSON.stringify(input.featured, null, 1) : "(none)"
        }\n\nOther unreported items (${input.others.length}):\n${JSON.stringify(
          input.others.slice(0, 30).map((o) => ({ name: o.opportunity_name, donor: o.donor, fit: o.fit_score, deadline: o.deadline })),
        )}`,
      });
      return { narrative: data, usage };
    },
  };
}
