-- Editable email report template (single-row document, same pattern as settings).
CREATE TABLE IF NOT EXISTS email_template (
  id         int PRIMARY KEY DEFAULT 1,
  doc        jsonb NOT NULL,
  version    int NOT NULL DEFAULT 1,
  updated_at timestamptz DEFAULT now(),
  updated_by text,
  CONSTRAINT email_template_single_row CHECK (id = 1)
);

INSERT INTO email_template (id, doc) VALUES (1, '{
  "org_eyebrow": "WORLD VISION INTERNATIONAL IN VIETNAM",
  "report_title": "Grant Opportunities Report",
  "report_subtitle": "Automated monitoring and analysis of new funding opportunities",
  "overview_heading": "Overview",
  "stat_sites_label": "Websites Scanned",
  "stat_opps_label": "Funding Opportunities Identified",
  "summary_heading": "EXECUTIVE SUMMARY",
  "top_heading": "Top 5 Funding Opportunities for WVIV",
  "by_source_heading": "Results by Source",
  "notes_heading": "Notes",
  "why_label": "Why this is relevant:",
  "button_label": "View Funding Opportunity →",
  "col_source": "Funding Source",
  "col_opportunities": "Grant Opportunities",
  "col_total": "Total",
  "col_relevance": "Relevance",
  "empty_source": "No opportunities found",
  "empty_notes": "No additional notes.",
  "footer_org": "World Vision International in Vietnam",
  "footer_disclaimer": "AI-generated findings should be verified against official funding sources before any application or funding decision is made.",
  "monitoring_label": "Monitoring Cycle",
  "subject_template": "{prefix} {count} new funding opportunities for WVIV — {date}",
  "brand_color": "#ff6b00",
  "ink_color": "#1f2937"
}'::jsonb)
ON CONFLICT (id) DO NOTHING;
