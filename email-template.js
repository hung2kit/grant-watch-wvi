// Dựng email HTML — bố cục báo cáo, responsive mobile
const bundle = $('15. Gom payload tổng hợp').first().json;
const rows = bundle.rows || [];

if (rows.length === 0) {
  return [{ json: { skip: true, subject: '', html: '', links: [] } }];
}

function safeParse(txt){
  if (!txt) return {};
  let t = String(txt).trim().replace(/^```(json)?/i,'').replace(/```$/,'').trim();
  try { return JSON.parse(t); } catch(e){}
  const s = t.indexOf('{'), e2 = t.lastIndexOf('}');
  if (s >= 0 && e2 > s){ try { return JSON.parse(t.slice(s, e2+1)); } catch(e){} }
  return {};
}

const final = safeParse($input.first()?.json?.choices?.[0]?.message?.content || '');
const byLink = new Map(rows.map(r => [r.link, r]));

// ---- thứ tự cuối
let ordered = [];
const used = new Set();
for (const r of (Array.isArray(final.ranked) ? final.ranked : [])){
  const b = byLink.get(r && r.link);
  if (b && !used.has(b.link)){
    used.add(b.link);
    ordered.push({ ...b, final_score: Number(b.fit_score)||0, note: r.note || '' });
    ordered.sort((a,b) => (Number(b.final_score||0) - Number(a.final_score||0)) || (a.link < b.link ? -1 : 1));
  }
}
for (const r of rows.slice().sort((a,b)=>Number(b.fit_score||0)-Number(a.fit_score||0))){
  if (!used.has(r.link)){ used.add(r.link); ordered.push({ ...r, final_score: r.fit_score, note: '' }); }
}

// ---- top 5
// Top 5 = 5 cơ hội điểm cao nhất trong danh sách đã xếp hạng
const headlineBy = new Map();
for (const t of (Array.isArray(final.top5) ? final.top5 : [])){
  if (t && t.link) headlineBy.set(t.link, t);
}
const top5 = ordered
  .slice()
  .sort((a,b) => Number(b.final_score||0) - Number(a.final_score||0))
  .slice(0,5)
  .map(o => {
    const t = headlineBy.get(o.link);
    return { ...o,
      headline: (t && t.headline) || o.opportunity_name,
      why_fit:  (t && t.why_fit)  || o.fit_reason };
  });

// ---- danh sách site đã quét (để hiện cả site 0 kết quả)
let scanned = [];
try { scanned = $('5. Chuẩn hoá danh sách website').all().map(i => i.json); } catch(e){ scanned = []; }

function domainOf(u){
  let s = String(u||'').trim().replace(/^https?:\/\//i,'');
  s = s.split('/')[0].split('?')[0].split('#')[0].toLowerCase();
  if (s.startsWith('www.')) s = s.slice(4);
  return s;
}

// ---- gom theo nguồn
const groups = new Map();
for (const s of scanned){
  const key = domainOf(s.site_url);
  if (!key) continue;
  groups.set(key, { key, label: s.site_name || key, site_url: s.site_url, items: [] });
}
for (const o of ordered){
  const key = domainOf(o.source || o.link);
  if (!groups.has(key)) groups.set(key, { key, label: o.donor || key, site_url: o.source || o.link, items: [] });
  groups.get(key).items.push(o);
}
// nhãn nguồn: ưu tiên tên donor xuất hiện nhiều nhất
for (const g of groups.values()){
  if (g.items.length){
    const count = {};
    for (const it of g.items){ const d = (it.donor||'').trim(); if (d) count[d] = (count[d]||0)+1; }
    const best = Object.keys(count).sort((a,b)=>count[b]-count[a])[0];
    if (best) g.label = best;
  }
}
const groupList = Array.from(groups.values()).sort((a,b)=>{
  const ma = Math.max(0, ...a.items.map(x=>Number(x.final_score)||0));
  const mb = Math.max(0, ...b.items.map(x=>Number(x.final_score)||0));
  return mb - ma;
});

// ---- helpers
function esc(s){ return String(s==null?'':s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;'); }
function na(s){ const v = String(s==null?'':s).trim(); return v ? v : 'N/A'; }
function trunc(s,n){ s = String(s==null?'':s); return s.length>n ? s.slice(0,n-1).trim()+'…' : s; }
function rel(score){
  const s = Number(score||0);
  if (s >= 75) return { label:'High',   bg:'#e6f4ea', color:'#1e7e34' };
  if (s >= 55) return { label:'Medium', bg:'#fff4e0', color:'#b8860b' };
  return { label:'Low', bg:'#f1f2f4', color:'#6b7280' };
}

const now = new Date();
const p2 = n => String(n).padStart(2,'0');
const reportDate = `${now.getFullYear()}-${p2(now.getMonth()+1)}-${p2(now.getDate())}`;
const sitesScanned = groupList.length;

const ORANGE = '#e8551f';
const NAVY   = '#1f2937';

// ---- TOP 5 (xếp dọc, mỗi cơ hội 1 thẻ)
const topCards = top5.map((d, idx) => {
  const r = rel(d.final_score);
  return `
  <tr><td style="padding:0 0 12px 0;">
    <table width="100%" cellpadding="0" cellspacing="0" style="border:1px solid #e3e8ef;border-radius:8px;background:#fff;">
      <tr><td class="px" style="padding:16px 18px;">
        <table width="100%" cellpadding="0" cellspacing="0"><tr>
          <td width="28" valign="top" style="padding-right:10px;">
            <div style="width:24px;height:24px;line-height:24px;text-align:center;background:${ORANGE};color:#fff;border-radius:50%;font-size:12px;font-weight:bold;">${idx+1}</div>
          </td>
          <td valign="top">
            <div style="font-size:15px;font-weight:bold;color:${NAVY};line-height:1.35;">${esc(d.headline || d.opportunity_name)}</div>
            <div style="font-size:12px;color:#6b7280;margin-top:4px;">${esc(na(d.donor))}</div>
          </td>
        </tr></table>

        <table width="100%" cellpadding="0" cellspacing="0" style="margin-top:12px;">
          <tr>
            <td class="meta" width="34%" valign="top" style="padding-right:10px;">
              <div style="font-size:11px;font-weight:bold;color:${NAVY};">Grant Amount</div>
              <div style="font-size:12px;color:#4b5563;margin-top:2px;">${esc(na(d.grant_value))}</div>
            </td>
            <td class="meta" width="40%" valign="top" style="padding-right:10px;">
              <div style="font-size:11px;font-weight:bold;color:${NAVY};">Deadline</div>
              <div style="font-size:12px;color:#4b5563;margin-top:2px;">${esc(na(d.deadline))}</div>
            </td>
            <td class="meta" width="26%" valign="top">
              <div style="font-size:11px;font-weight:bold;color:${NAVY};">Relevance</div>
              <div style="margin-top:4px;"><span style="display:inline-block;padding:3px 10px;border-radius:11px;font-size:11px;background:${r.bg};color:${r.color};">${r.label}</span></div>
            </td>
          </tr>
        </table>

        <div style="margin-top:12px;border-left:3px solid ${ORANGE};background:#fdf4ef;padding:10px 12px;font-size:12px;color:#4b5563;line-height:1.5;">
          <b style="color:${NAVY};">Why this is relevant:</b> ${esc(d.why_fit || d.summary)}
        </div>

        <div style="margin-top:12px;">
          <a href="${esc(d.link)}" style="display:inline-block;background:${ORANGE};color:#fff;text-decoration:none;padding:10px 18px;border-radius:5px;font-size:12px;font-weight:bold;">View Funding Opportunity →</a>
        </div>
      </td></tr>
    </table>
  </td></tr>`;
}).join('');

// ---- BẢNG THEO NGUỒN (5 cột: No. / Funding Source / Grant Opportunities / Total / Relevance)
const sourceRows = groupList.map((g, i) => {
  const maxScore = Math.max(0, ...g.items.map(x=>Number(x.final_score)||0));
  const r = rel(maxScore);
  const list = g.items.length
    ? g.items.map(o => {
        const ri = rel(o.final_score);
        return `
        <div style="padding:6px 0;border-bottom:1px solid #f1f2f4;">
          <a href="${esc(o.link)}" style="color:${ORANGE};text-decoration:none;font-weight:bold;font-size:12px;">${esc(trunc(na(o.opportunity_name),90))}</a>
          <div style="font-size:11px;color:#6b7280;margin-top:3px;">
            <span style="display:inline-block;padding:1px 7px;border-radius:9px;font-size:10px;background:${ri.bg};color:${ri.color};">${ri.label}</span>
            &nbsp;Deadline: ${esc(na(o.deadline))}
          </div>
        </div>`;
      }).join('')
    : `<span style="font-size:12px;color:#9ca3af;">No opportunities found</span>`;

  return `
  <tr>
    <td style="padding:10px;border-bottom:1px solid #eef1f5;font-size:12px;color:#4b5563;text-align:center;" valign="top">${i+1}</td>
    <td style="padding:10px;border-bottom:1px solid #eef1f5;font-size:12px;" valign="top">
      <a href="${esc(g.site_url)}" style="color:${NAVY};text-decoration:none;font-weight:bold;">${esc(g.label)}</a>
    </td>
    <td style="padding:10px;border-bottom:1px solid #eef1f5;" valign="top">${list}</td>
    <td style="padding:10px;border-bottom:1px solid #eef1f5;font-size:12px;color:#4b5563;text-align:center;" valign="top">${g.items.length}</td>
    <td style="padding:10px;border-bottom:1px solid #eef1f5;text-align:center;" valign="top">
      <span style="display:inline-block;padding:3px 10px;border-radius:11px;font-size:11px;background:${r.bg};color:${r.color};">${r.label}</span>
    </td>
  </tr>`;
}).join('');

// ---- NOTES
let notes = Array.isArray(final.notes) ? final.notes.filter(Boolean).map(String) : [];
if (notes.length === 0){
  notes = ordered
    .filter(o => o.deadline && String(o.deadline).trim())
    .slice(0, 8)
    .map(o => `${na(o.opportunity_name)} — deadline ${na(o.deadline)} (${na(o.donor)}).`);
}
const notesHtml = notes.length
  ? `<ul style="margin:0;padding-left:18px;">${notes.map(n=>`<li style="font-size:12px;color:#4b5563;line-height:1.6;margin-bottom:6px;">${esc(n)}</li>`).join('')}</ul>`
  : `<div style="font-size:12px;color:#9ca3af;">No additional notes.</div>`;

const html = `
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
<div style="background:#f5f7fa;padding:0;margin:0;font-family:Arial,Helvetica,sans-serif;">
<table class="wrap" width="800" cellpadding="0" cellspacing="0" align="center" style="max-width:800px;width:100%;background:#fff;">

  <tr><td class="px" style="background:${ORANGE};padding:22px 28px;">
    <div style="font-size:12px;font-weight:bold;color:#ffe3d5;letter-spacing:.6px;">WORLD VISION INTERNATIONAL IN VIETNAM</div>
    <div class="h1" style="font-size:24px;font-weight:bold;color:#fff;margin-top:6px;">Grant Opportunities Report</div>
    <div style="font-size:13px;color:#ffe3d5;margin-top:4px;">Automated monitoring and analysis of new funding opportunities</div>
  </td></tr>

  <tr><td class="px" style="background:#fbf2ee;padding:12px 28px;font-size:12px;color:#4b5563;border-bottom:1px solid #eee;">
    <b style="color:${NAVY};">Report Date:</b> ${reportDate} &nbsp;•&nbsp; <b style="color:${NAVY};">Monitoring Cycle:</b> Every 2 days
  </td></tr>

  <tr><td class="px" style="padding:22px 28px 6px;">
    <div style="font-size:15px;font-weight:bold;color:${NAVY};margin-bottom:12px;">Overview</div>
    <table width="100%" cellpadding="0" cellspacing="0"><tr>
      <td class="stat" width="50%" style="padding-right:8px;">
        <div style="border:1px solid #f0d9ce;border-top:3px solid ${ORANGE};border-radius:6px;background:#fdf7f4;padding:16px;text-align:center;">
          <div style="font-size:28px;font-weight:bold;color:${ORANGE};">${sitesScanned}</div>
          <div style="font-size:12px;color:#6b7280;margin-top:2px;">Websites Scanned</div>
        </div>
      </td>
      <td class="stat" width="50%" style="padding-left:8px;">
        <div style="border:1px solid #f0d9ce;border-top:3px solid ${ORANGE};border-radius:6px;background:#fdf7f4;padding:16px;text-align:center;">
          <div style="font-size:28px;font-weight:bold;color:${ORANGE};">${ordered.length}</div>
          <div style="font-size:12px;color:#6b7280;margin-top:2px;">Funding Opportunities Identified</div>
        </div>
      </td>
    </tr></table>
  </td></tr>

  ${final.insight ? `
  <tr><td class="px" style="padding:14px 28px 0;">
    <div style="border-left:4px solid ${ORANGE};background:#fdf4ef;padding:14px 16px;">
      <div style="font-size:12px;font-weight:bold;color:${ORANGE};letter-spacing:.5px;margin-bottom:8px;">EXECUTIVE SUMMARY</div>
      <div style="font-size:12px;color:#4b5563;line-height:1.65;">${esc(final.insight)}</div>
    </div>
  </td></tr>` : ''}

  <tr><td class="px" style="padding:22px 28px 6px;">
    <div style="font-size:15px;font-weight:bold;color:${NAVY};border-bottom:1px solid #e5e7eb;padding-bottom:8px;margin-bottom:14px;">Top 5 Funding Opportunities for WVIV</div>
    <table width="100%" cellpadding="0" cellspacing="0">${topCards}</table>
  </td></tr>

  <tr><td class="px" style="padding:14px 28px 6px;">
    <div style="font-size:15px;font-weight:bold;color:${NAVY};border-bottom:1px solid #e5e7eb;padding-bottom:8px;margin-bottom:12px;">Results by Source</div>
    <table class="tbl" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;border:1px solid #eef1f5;">
      <thead><tr style="background:${ORANGE};color:#fff;">
        <th style="padding:10px;font-size:12px;text-align:center;width:36px;">No.</th>
        <th style="padding:10px;font-size:12px;text-align:left;">Funding Source</th>
        <th style="padding:10px;font-size:12px;text-align:left;">Grant Opportunities</th>
        <th style="padding:10px;font-size:12px;text-align:center;width:50px;">Total</th>
        <th style="padding:10px;font-size:12px;text-align:center;width:80px;">Relevance</th>
      </tr></thead>
      <tbody>${sourceRows}</tbody>
    </table>
  </td></tr>

  <tr><td class="px" style="padding:22px 28px 10px;">
    <div style="font-size:15px;font-weight:bold;color:${NAVY};border-bottom:1px solid #e5e7eb;padding-bottom:8px;margin-bottom:12px;">Notes</div>
    ${notesHtml}
  </td></tr>

  <tr><td class="px" style="background:#3d3d3d;padding:18px 28px;">
    <div style="font-size:13px;font-weight:bold;color:#fff;">World Vision International in Vietnam</div>
    <div style="font-size:11px;color:#c9c9c9;margin-top:5px;line-height:1.5;">AI-generated findings should be verified against official funding sources before any application or funding decision is made.</div>
  </td></tr>

</table>nhờ
</div>`;

return [{ json: {
  skip: false,
  subject: `[Funding Alert] ${ordered.length} new funding opportunities for WVIV — ${reportDate}`,
  html,
  links: ordered.map(o => o.link)
} }];