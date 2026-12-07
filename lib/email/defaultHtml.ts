/** Default HTML shell. Dynamic chunks use {{placeholders}} filled at send time. */
export const DEFAULT_HTML_BODY = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>{{subject}}</title>
<style>
@media only screen and (max-width:620px){
  .wrap{width:100% !important;}
  .px{padding-left:14px !important;padding-right:14px !important;}
  .stat{display:block !important;width:100% !important;padding:0 0 10px 0 !important;}
  .meta{display:block !important;width:100% !important;padding:0 0 10px 0 !important;}
  .tbl td, .tbl th{font-size:11px !important;padding:8px 6px !important;}
  .h1{font-size:20px !important;}
}
</style>
</head>
<body style="margin:0;padding:0;background:#f5f7fa;font-family:Arial,Helvetica,sans-serif;color:{{ink}}">
<div style="background:#f5f7fa;padding:0;margin:0;">
<table class="wrap" width="800" cellpadding="0" cellspacing="0" align="center" style="max-width:800px;width:100%;background:#fff;">

  <tr><td class="px" style="background:{{brand}};padding:22px 28px;">
    <div style="font-size:12px;font-weight:bold;color:#ffe3d5;letter-spacing:.6px;">{{org_eyebrow}}</div>
    <div class="h1" style="font-size:24px;font-weight:bold;color:#fff;margin-top:6px;">{{report_title}}</div>
    <div style="font-size:13px;color:#ffe3d5;margin-top:4px;">{{report_subtitle}}</div>
  </td></tr>

  <tr><td class="px" style="background:#fbf2ee;padding:12px 28px;font-size:12px;color:#4b5563;border-bottom:1px solid #eee;">
    <b style="color:{{ink}};">Report Date:</b> {{report_date}} &nbsp;•&nbsp; <b style="color:{{ink}};">{{monitoring_label}}:</b> {{monitoring_cycle}}
  </td></tr>

  <tr><td class="px" style="padding:22px 28px 6px;">
    <div style="font-size:15px;font-weight:bold;color:{{ink}};margin-bottom:12px;">{{overview_heading}}</div>
    <table width="100%" cellpadding="0" cellspacing="0"><tr>
      <td class="stat" width="50%" style="padding-right:8px;">
        <div style="border:1px solid #f0d9ce;border-top:3px solid {{brand}};border-radius:6px;background:#fdf7f4;padding:16px;text-align:center;">
          <div style="font-size:28px;font-weight:bold;color:{{brand}};">{{sites_scanned}}</div>
          <div style="font-size:12px;color:#6b7280;margin-top:2px;">{{stat_sites_label}}</div>
        </div>
      </td>
      <td class="stat" width="50%" style="padding-left:8px;">
        <div style="border:1px solid #f0d9ce;border-top:3px solid {{brand}};border-radius:6px;background:#fdf7f4;padding:16px;text-align:center;">
          <div style="font-size:28px;font-weight:bold;color:{{brand}};">{{opportunities_count}}</div>
          <div style="font-size:12px;color:#6b7280;margin-top:2px;">{{stat_opps_label}}</div>
        </div>
      </td>
    </tr></table>
  </td></tr>

  {{summary_block}}
  {{top_block}}

  <tr><td class="px" style="padding:14px 28px 6px;">
    <div style="font-size:15px;font-weight:bold;color:{{ink}};border-bottom:1px solid #e5e7eb;padding-bottom:8px;margin-bottom:12px;">{{by_source_heading}}</div>
    <table class="tbl" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;border:1px solid #eef1f5;">
      <thead><tr style="background:{{brand}};color:#fff;">
        <th style="padding:10px;font-size:12px;text-align:center;width:36px;">No.</th>
        <th style="padding:10px;font-size:12px;text-align:left;">{{col_source}}</th>
        <th style="padding:10px;font-size:12px;text-align:left;">{{col_opportunities}}</th>
        <th style="padding:10px;font-size:12px;text-align:center;width:50px;">{{col_total}}</th>
        <th style="padding:10px;font-size:12px;text-align:center;width:80px;">{{col_relevance}}</th>
      </tr></thead>
      <tbody>{{source_rows}}</tbody>
    </table>
  </td></tr>

  <tr><td class="px" style="padding:22px 28px 10px;">
    <div style="font-size:15px;font-weight:bold;color:{{ink}};border-bottom:1px solid #e5e7eb;padding-bottom:8px;margin-bottom:12px;">{{notes_heading}}</div>
    {{notes_html}}
  </td></tr>

  <tr><td class="px" style="padding:8px 28px 16px;font-size:12px;">
    <a href="{{console_url}}/opportunities" style="color:{{brand}};font-weight:bold;text-decoration:none;">Review in Grant Watch →</a>
  </td></tr>

  <tr><td class="px" style="background:#3d3d3d;padding:18px 28px;">
    <div style="font-size:13px;font-weight:bold;color:#fff;">{{footer_org}}</div>
    <div style="font-size:11px;color:#c9c9c9;margin-top:5px;line-height:1.5;">{{footer_disclaimer}}</div>
    <div style="font-size:11px;color:#9a9a9a;margin-top:8px;">Run {{run_id}}.</div>
  </td></tr>

</table>
</div>
</body></html>`;

export const HTML_PLACEHOLDERS = [
  "{{subject}}",
  "{{brand}}",
  "{{ink}}",
  "{{org_eyebrow}}",
  "{{report_title}}",
  "{{report_subtitle}}",
  "{{report_date}}",
  "{{monitoring_label}}",
  "{{monitoring_cycle}}",
  "{{overview_heading}}",
  "{{sites_scanned}}",
  "{{opportunities_count}}",
  "{{stat_sites_label}}",
  "{{stat_opps_label}}",
  "{{summary_block}}",
  "{{top_block}}",
  "{{by_source_heading}}",
  "{{col_source}}",
  "{{col_opportunities}}",
  "{{col_total}}",
  "{{col_relevance}}",
  "{{source_rows}}",
  "{{notes_heading}}",
  "{{notes_html}}",
  "{{footer_org}}",
  "{{footer_disclaimer}}",
  "{{console_url}}",
  "{{run_id}}",
] as const;
