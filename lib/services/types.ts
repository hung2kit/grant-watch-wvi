import type { AiUsage } from "../domain/cost";
import type { ExtractedOpportunity } from "../domain/opportunity";

export interface SearchResult {
  title: string;
  link: string;
  snippet: string;
}

export interface SearchProvider {
  search(query: string, num: number, signal?: AbortSignal): Promise<SearchResult[]>;
}

export interface TriageCandidate {
  url: string;
  title: string;
  snippet: string;
}

export interface TriageDecision {
  url: string;
  read: boolean;
  reason: string;
}

export interface PageForExtraction {
  url: string;
  domain: string;
  title: string | null;
  /** Plain-text snapshot of the page, already truncated; null if it could not be fetched. */
  text: string | null;
}

export interface NarrativeItem {
  link: string;
  opportunity_name: string;
  donor: string | null;
  deadline: string | null;
  fit_score: number;
  summary: string | null;
  fit_reason: string | null;
}

export interface Narrative {
  executive_summary: string;
  items: { link: string; headline: string; action_note: string }[];
}

export interface AiCommon {
  model: string;
  orgProfile: string;
  today: string;
  signal?: AbortSignal;
}

export interface AiProvider {
  triage(candidates: TriageCandidate[], opts: AiCommon): Promise<{ decisions: TriageDecision[]; usage: AiUsage }>;
  extract(page: PageForExtraction, opts: AiCommon): Promise<{ items: ExtractedOpportunity[]; usage: AiUsage }>;
  narrate(
    input: { featured: NarrativeItem[]; others: NarrativeItem[]; minFit: number },
    opts: AiCommon,
  ): Promise<{ narrative: Narrative; usage: AiUsage }>;
}

export interface PageFetcher {
  /** Returns a plain-text rendering of the page (links kept as "text [url]"), or null when unavailable. */
  fetchText(url: string, maxChars: number, signal?: AbortSignal): Promise<string | null>;
}

export interface MailMessage {
  to: string[];
  subject: string;
  html: string;
  text: string;
}

export interface Mailer {
  send(msg: MailMessage): Promise<{ messageId: string }>;
}
