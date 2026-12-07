import { APIError, AuthenticationError, PermissionDeniedError } from "openai";
import { ConfigError, config } from "../lib/config";
import {
  activeRecipientEmails,
  activeSources,
  knownPages,
  clearPageCache,
  markNotified,
  markRejected,
  markSourcesFetched,
  opportunitiesByLinks,
  recordTriage,
  savePageAnalysis,
  unreportedOpportunities,
  upsertSeenPages,
  type ActiveSource,
  type OpportunityWrite,
  type UnreportedRow,
} from "../lib/db/pipelineRepo";
import { estimateCostUsd, type AiUsage } from "../lib/domain/cost";
import { normaliseDeadline } from "../lib/domain/deadline";
import { applyGuards, shouldRenotify, type GuardedOpportunity } from "../lib/domain/guards";
import { snippetHash } from "../lib/domain/hash";
import { opportunityKeys } from "../lib/domain/links";
import { FIT_MEDIUM, fitLevel, splitForReport } from "../lib/domain/ranking";
import { nextRecheckAt, pageStatus } from "../lib/domain/recheck";
import { localDate } from "../lib/domain/schedule";
import { classifyPage, selectPages, type Freshness } from "../lib/domain/select";
import { filterCandidateUrl, hostOf } from "../lib/domain/urlFilter";
import { getEmailTemplate } from "../lib/db/emailTemplate";
import { groupBySource, renderReport, type ReportData, type ReportItem } from "../lib/email/report";
import { formatDate } from "../lib/format";
import { htmlToText, httpPageFetcher } from "../lib/services/fetchPage";
import { resolveSmtpForSending } from "../lib/db/smtpSettings";
import { setRunProgress } from "../lib/runs";
import { fromEnv, fromSmtpSettings, smtpMailer } from "../lib/services/mailer";
import { openaiProvider } from "../lib/services/openai";
import { serperSearch } from "../lib/services/serper";
import type { AiProvider, Mailer, NarrativeItem, PageFetcher, SearchProvider } from "../lib/services/types";
import type { Settings } from "../lib/settings";

export interface PipelineContext {
  runId: number;
  settings: Settings;
  signal: AbortSignal;
}

export interface PipelineResult {
  status: "success" | "skipped" | "failed";
  /** Shown on /runs: why a run was skipped or failed, or what it chose not to do. */
  note?: string;
  sitesScanned: number;
  pagesAnalyzed: number;
  opportunitiesFound: number;
  opportunitiesNew: number;
  emailSentAt: string | null;
  recipientsCount: number | null;
  costUsd: number;
}

export interface PipelineDeps {
  search: () => SearchProvider;
  ai: () => AiProvider;
  fetcher: () => PageFetcher;
  mailer: () => Mailer;
  now: () => Date;
  log: (msg: string) => void;
}

/** Real adapters, created on first use so a missing key fails the stage that needs it with a clear message. */
export async function defaultDeps(runId: number): Promise<PipelineDeps> {
  const once = <T>(make: () => T) => {
    let v: T | undefined;
    return () => (v ??= make());
  };
  const smtpDoc = await resolveSmtpForSending();
  return {
    search: once(() => serperSearch()),
    ai: once(() => openaiProvider()),
    fetcher: once(() => httpPageFetcher()),
    mailer: once(() => smtpMailer(smtpDoc ? fromSmtpSettings(smtpDoc) : fromEnv())),
    now: () => new Date(),
    log: (msg) => console.log(`[run ${runId}] ${msg}`),
  };
}

const TRIAGE_BATCH = 60;
const EXTRACT_CONCURRENCY = 3;

/** Errors that will fail every subsequent call too: stop the run rather than burn through every page. */
function isFatal(err: unknown): boolean {
  return (
    err instanceof ConfigError ||
    err instanceof AuthenticationError ||
    err instanceof PermissionDeniedError ||
    (err instanceof APIError && (err.status === 404 || err.status === 400) && /model/i.test(err.message)) ||
    (err instanceof Error && err.name === "AbortError") ||
    (err instanceof Error && /rejected the API key/.test(err.message))
  );
}

interface Candidate {
  url: string;
  title: string;
  snippet: string;
  hash: string;
  source: ActiveSource;
  domain: string;
  freshness: Freshness;
}

async function pool<T>(items: T[], limit: number, signal: AbortSignal, fn: (item: T) => Promise<void>) {
  let next = 0;
  let fatal: unknown = null;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length && !fatal) {
      signal.throwIfAborted();
      const item = items[next++]!;
      try {
        await fn(item);
      } catch (err) {
        if (isFatal(err) || signal.aborted) fatal ??= err;
        else throw err;
      }
    }
  });
  await Promise.all(workers);
  if (fatal) throw fatal;
}

export async function runPipeline(ctx: PipelineContext, injected?: PipelineDeps): Promise<PipelineResult> {
  const deps = injected ?? (await defaultDeps(ctx.runId));
  const { settings, signal, runId } = ctx;
  const now = deps.now();
  const today = localDate(now, settings.schedule.timezone);
  const usage: AiUsage[] = [];
  const ai = { model: settings.ai.model_extract, orgProfile: settings.org_profile, today, signal };
  const result: PipelineResult = {
    status: "success",
    sitesScanned: 0,
    pagesAnalyzed: 0,
    opportunitiesFound: 0,
    opportunitiesNew: 0,
    emailSentAt: null,
    recipientsCount: null,
    costUsd: 0,
  };
  const finish = (r: Partial<PipelineResult> = {}) => ({ ...result, ...r, costUsd: estimateCostUsd(usage) });

  // ── 1. Discover ────────────────────────────────────────────────────────────
  const sources = await activeSources();
  if (sources.length === 0) return finish({ status: "skipped", note: "No active websites to scan. Add or switch on a website." });

  const byDomain = new Map<string, ActiveSource[]>();
  for (const s of sources) byDomain.set(s.domain, [...(byDomain.get(s.domain) ?? []), s]);
  const domainList = [...byDomain.keys()];
  await setRunProgress(runId, `Searching websites (0/${domainList.length})…`);

  const seen = new Map<string, Omit<Candidate, "freshness">>();
  const filtered: { url: string; title: string; reason: string }[] = [];
  const searchErrors: string[] = [];
  const fetchedSourceIds: number[] = [];
  let domainIndex = 0;
  for (const [domain, group] of byDomain) {
    signal.throwIfAborted();
    domainIndex++;
    await setRunProgress(runId, `Searching websites (${domainIndex}/${domainList.length}): ${domain}`, {
      sites_scanned: result.sitesScanned,
    });
    try {
      const results = await deps.search().search(`${settings.search.query} site:${domain}`, settings.search.results_per_site, signal);
      result.sitesScanned++;
      fetchedSourceIds.push(...group.map((s) => s.id));
      for (const r of results) {
        const f = filterCandidateUrl(r.link);
        if (!f.ok) {
          filtered.push({ url: r.link, title: r.title, reason: f.reason });
          continue;
        }
        if (seen.has(f.url)) continue;
        // Attribute the page to the source whose URL is the longest prefix of it, else the first on the host.
        const source = [...group].sort((a, b) => b.url.length - a.url.length).find((s) => f.url.startsWith(s.url)) ?? group[0]!;
        seen.set(f.url, { url: f.url, title: r.title, snippet: r.snippet, hash: snippetHash(r.title, r.snippet), source, domain: hostOf(f.url) });
      }
    } catch (err) {
      if (isFatal(err)) throw err;
      searchErrors.push(`${domain}: ${(err as Error).message}`);
      deps.log(`search failed for ${domain}: ${(err as Error).message}`);
    }
  }
  await markSourcesFetched(fetchedSourceIds);
  if (result.sitesScanned === 0) throw new Error(`Every website search failed. First error — ${searchErrors[0]}`);
  deps.log(`discovered ${seen.size} candidate pages on ${result.sitesScanned} sites (${filtered.length} filtered out)`);
  await setRunProgress(runId, `Found ${seen.size} candidate pages on ${result.sitesScanned} sites`, {
    sites_scanned: result.sitesScanned,
  });

  const known = await knownPages([...seen.keys()]);
  const candidates: Candidate[] = [...seen.values()].map((c) => ({ ...c, freshness: classifyPage(known.get(c.url), c.hash, now) }));
  await upsertSeenPages(candidates.map((c) => ({ url: c.url, sourceId: c.source.id, domain: c.domain, title: c.title })));
  await recordTriage(runId, filtered.map((f) => ({ url: f.url, title: f.title, decision: "filtered", reason: f.reason })));

  // ── 2. Triage: only pages that would be read if approved ──────────────────
  const eligible = candidates.filter((c) => c.freshness.kind !== "unchanged").sort((a, b) => (a.url < b.url ? -1 : 1));
  const approved: Candidate[] = [];
  const touchedUrls: string[] = [];
  const triageTotal = Math.max(1, Math.ceil(eligible.length / TRIAGE_BATCH));
  for (let i = 0; i < eligible.length; i += TRIAGE_BATCH) {
    signal.throwIfAborted();
    const batchNo = Math.floor(i / TRIAGE_BATCH) + 1;
    await setRunProgress(
      runId,
      `Triaging pages with AI (${Math.min(i + TRIAGE_BATCH, eligible.length)}/${eligible.length}, batch ${batchNo}/${triageTotal})…`,
      { sites_scanned: result.sitesScanned },
    );
    const batch = eligible.slice(i, i + TRIAGE_BATCH);
    const { decisions, usage: u } = await deps.ai().triage(
      batch.map((c) => ({ url: c.url, title: c.title, snippet: c.snippet })),
      ai,
    );
    usage.push(u);
    const byUrl = new Map(decisions.map((d) => [d.url, d]));
    await recordTriage(
      runId,
      batch.map((c) => {
        const d = byUrl.get(c.url)!;
        return { url: c.url, title: c.title, decision: d.read ? "read" : "reject", reason: d.reason };
      }),
    );
    const rejected = batch.filter((c) => !byUrl.get(c.url)!.read);
    for (const c of rejected) touchedUrls.push(c.url);
    await markRejected(
      rejected.map((c) => ({ url: c.url, reason: byUrl.get(c.url)!.reason, snippetHash: c.hash })),
      nextRecheckAt("rejected", now, settings.recheck),
    );
    approved.push(...batch.filter((c) => byUrl.get(c.url)!.read));
  }
  deps.log(`triage: ${approved.length} of ${eligible.length} eligible pages approved (${candidates.length - eligible.length} unchanged)`);

  // ── 3. Select ──────────────────────────────────────────────────────────────
  const selected = selectPages(approved, settings.limits.max_pages_per_run);
  for (const p of selected) touchedUrls.push(p.url);
  await setRunProgress(
    runId,
    selected.length
      ? `Reading ${selected.length} page${selected.length === 1 ? "" : "s"} (0/${selected.length})…`
      : "No pages selected to read; preparing report…",
    { sites_scanned: result.sitesScanned },
  );

  // ── 4–5. Extract, guard, persist ───────────────────────────────────────────
  let extractFailures = 0;
  let lastExtractError = "";
  let extractDone = 0;
  const foundLinksThisRun: string[] = [];
  await pool(selected, EXTRACT_CONCURRENCY, signal, async (page) => {
    try {
      const text = await deps.fetcher().fetchText(page.url, settings.ai.max_chars_per_page, signal);
      const { items, usage: u } = await deps.ai().extract({ url: page.url, domain: page.domain, title: page.title, text }, ai);
      usage.push(u);

      const kept: GuardedOpportunity[] = [];
      for (const raw of items) {
        const g = applyGuards(raw, today, { requireEvidence: settings.scoring.require_evidence });
        if (g.keep) kept.push(g.value);
      }
      const keys = opportunityKeys(page.url, kept.map((k) => k.item));
      const writes: OpportunityWrite[] = kept.map((k, i) => ({
        link: keys[i]!,
        payload: { ...k.item, guards_applied: k.applied },
        deadlineNorm: k.deadlineNorm,
        fitScore: k.item.fit_score,
      }));
      const status = pageStatus(kept, today, settings.recheck);
      const saved = await savePageAnalysis({
        pageUrl: page.url,
        sourceId: page.source.id,
        snippetHash: page.hash,
        status,
        nextRecheckAt: nextRecheckAt(status, now, settings.recheck),
        items: writes,
        renotify: shouldRenotify,
      });
      foundLinksThisRun.push(...writes.map((w) => w.link));
      result.pagesAnalyzed++;
      result.opportunitiesFound += writes.length;
      result.opportunitiesNew += saved.inserted;
      deps.log(`read ${page.url}: ${items.length} extracted, ${writes.length} kept, ${saved.inserted} new → ${status}`);
    } catch (err) {
      if (isFatal(err) || signal.aborted) throw err;
      extractFailures++;
      lastExtractError = (err as Error).message;
      deps.log(`could not read ${page.url}: ${lastExtractError}`);
    } finally {
      extractDone++;
      await setRunProgress(
        runId,
        `Reading pages (${extractDone}/${selected.length}): ${page.domain}`,
        {
          sites_scanned: result.sitesScanned,
          pages_analyzed: result.pagesAnalyzed,
          opportunities_found: result.opportunitiesFound,
          opportunities_new: result.opportunitiesNew,
        },
      );
    }
  });
  if (selected.length > 0 && extractFailures === selected.length) {
    throw new Error(`Every page read failed (${extractFailures}). Last error — ${lastExtractError}`);
  }

  // ── 6–7. Rank, render, send, mark ──────────────────────────────────────────
  const notes: string[] = [];
  if (searchErrors.length) notes.push(`${searchErrors.length} website search(es) failed.`);
  if (extractFailures) notes.push(`${extractFailures} page(s) could not be read and will be retried next run.`);

  await setRunProgress(runId, "Preparing report and email…", {
    sites_scanned: result.sitesScanned,
    pages_analyzed: result.pagesAnalyzed,
    opportunities_found: result.opportunitiesFound,
    opportunities_new: result.opportunitiesNew,
  });

  const unreportedAll = await unreportedOpportunities(today);
  const includeLow = settings.email.include_low_fit !== false;
  let toReport = includeLow ? unreportedAll : unreportedAll.filter((o) => o.fit_score >= FIT_MEDIUM);
  const skippedLow = unreportedAll.length - toReport.length;

  if (toReport.length === 0 && !settings.email.send_when_empty) {
    notes.push("Nothing new to report, so no email was sent.");
    if (skippedLow) notes.push(`${skippedLow} low-fit opportunit${skippedLow === 1 ? "y was" : "ies were"} held back.`);
    // When low-fit reporting is off, drop page cache so the next run scans these pages again
    // instead of waiting for the normal recheck interval.
    if (!includeLow) {
      const cleared = await clearPageCache(touchedUrls);
      if (cleared) notes.push(`Cleared cache on ${cleared} page(s) so the next run will scan them again.`);
    }
    return finish({ note: notes.join(" ") });
  }

  // Always-send with nothing open: still mail what this run extracted (low / closed), for pilot visibility.
  if (toReport.length === 0 && settings.email.send_when_empty) {
    const foundThisRun = await opportunitiesByLinks(foundLinksThisRun, { unnotifiedOnly: true });
    const pool = includeLow ? foundThisRun : foundThisRun.filter((o) => o.fit_score >= FIT_MEDIUM);
    if (pool.length) {
      toReport = pool;
      notes.push("No open opportunities; the report includes what this run found (may be low fit or already closed).");
    } else {
      notes.push("No opportunities to list; sending an empty report because “Always send a report” is on.");
    }
  } else if (skippedLow) {
    notes.push(`${skippedLow} low-fit opportunit${skippedLow === 1 ? "y was" : "ies were"} left out of the email.`);
  }

  const recipients = await activeRecipientEmails();
  result.recipientsCount = recipients.length;
  if (recipients.length === 0) {
    notes.push("No active recipients, so the report was not sent; its opportunities stay unreported.");
    return finish({ note: notes.join(" ") });
  }

  const { featured, others } = splitForReport(toReport, settings.scoring.min_fit_to_feature);
  const narrativeInput = (r: UnreportedRow): NarrativeItem => ({
    link: r.link,
    opportunity_name: r.payload.opportunity_name,
    donor: r.payload.donor,
    deadline: r.deadline_norm ?? r.payload.deadline,
    fit_score: r.fit_score,
    summary: r.payload.summary,
    fit_reason: r.payload.fit_reason,
  });
  let summary = fallbackSummary(featured.length, toReport.length, settings.scoring.min_fit_to_feature);
  const notesByLink = new Map<string, { headline: string; action_note: string }>();
  if (toReport.length > 0) {
    try {
      await setRunProgress(runId, `Writing report narrative for ${toReport.length} opportunities…`);
      const { narrative, usage: u } = await deps.ai().narrate(
        { featured: featured.map(narrativeInput), others: others.map(narrativeInput), minFit: settings.scoring.min_fit_to_feature },
        { ...ai, model: settings.ai.model_rank },
      );
      usage.push(u);
      if (narrative.executive_summary.trim()) summary = narrative.executive_summary.trim();
      for (const n of narrative.items) notesByLink.set(n.link, n);
    } catch (err) {
      if (signal.aborted) throw err;
      deps.log(`narrative failed, using plain summary: ${(err as Error).message}`);
    }
  }

  const runStart = now.getTime();
  const toItem = (r: UnreportedRow): ReportItem => {
    const n = notesByLink.get(r.link);
    const rolling = !r.deadline_norm && normaliseDeadline(r.payload.deadline, today).rolling;
    return {
      link: r.link,
      opportunityName: r.payload.opportunity_name,
      donor: r.payload.donor,
      category: r.payload.category,
      sector: r.payload.sector,
      region: r.payload.region,
      deadline: r.deadline_norm ? formatDate(r.deadline_norm) : rolling ? "Rolling" : r.payload.deadline,
      deadlineNorm: r.deadline_norm,
      daysLeft: r.deadline_norm ? Math.round((Date.parse(`${r.deadline_norm}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86_400_000) : null,
      grantValue: r.payload.grant_value,
      eligibility: r.payload.eligibility,
      summary: r.payload.summary,
      fitScore: r.fit_score,
      fitLevel: fitLevel(r.fit_score),
      fitReason: r.payload.fit_reason,
      headline: n?.headline ?? null,
      actionNote: n?.action_note ?? null,
      isNew: new Date(r.first_seen).getTime() >= runStart,
      sourceName: r.source_name,
      sourceUrl: r.source_url,
    };
  };
  const featuredItems = featured.map(toItem);
  const otherItems = others.map(toItem);
  const allItems = [...featuredItems, ...otherItems];
  const deadlineNotes = allItems
    .filter((i) => i.deadline)
    .slice(0, 8)
    .map((i) => `${i.opportunityName} — deadline ${i.deadline} (${i.donor ?? "unknown donor"}).`);
  const tpl = (await getEmailTemplate()).doc;
  const data: ReportData = {
    runId,
    reportDate: formatDate(today),
    monitoringCycle: `Every ${settings.schedule.every_n_days} day${settings.schedule.every_n_days === 1 ? "" : "s"}`,
    subjectPrefix: settings.email.subject_prefix,
    consoleUrl: config.appBaseUrl(),
    executiveSummary: summary,
    minFitToFeature: settings.scoring.min_fit_to_feature,
    featured: featuredItems,
    others: otherItems,
    bySource: groupBySource(allItems),
    stats: { sitesScanned: result.sitesScanned, pagesAnalyzed: result.pagesAnalyzed, newOpportunities: result.opportunitiesNew },
    notes: deadlineNotes,
  };
  const { subject, html } = renderReport(data, tpl);

  try {
    await setRunProgress(runId, `Sending email to ${recipients.length} recipient${recipients.length === 1 ? "" : "s"}…`);
    await deps.mailer().send({ to: recipients, subject, html, text: htmlToText(html, config.appBaseUrl()) });
  } catch (err) {
    if (err instanceof ConfigError) throw err;
    deps.log(`email failed: ${(err as Error).message}`);
    return finish({
      status: "failed",
      note: `The report email could not be sent: ${(err as Error).message}. Its ${toReport.length} opportunities stay unreported and will be included next run.`,
    });
  }
  const sentAt = deps.now();
  const marked = await markNotified(toReport.map((r) => r.link));
  deps.log(`emailed ${recipients.length} recipient(s); marked ${marked} opportunities reported`);
  return finish({ emailSentAt: sentAt.toISOString(), note: notes.length ? notes.join(" ") : undefined });
}

function fallbackSummary(featured: number, total: number, minFit: number): string {
  if (total === 0) return "No new funding opportunities were found in this run.";
  if (featured === 0) return `${total} new opportunit${total === 1 ? "y was" : "ies were"} found, but there are no strongly matching opportunities in this batch (none scored ${minFit} or more).`;
  return `${total} new opportunit${total === 1 ? "y was" : "ies were"} found; ${featured} ${featured === 1 ? "is a strong match" : "are strong matches"} and appear${featured === 1 ? "s" : ""} first.`;
}
