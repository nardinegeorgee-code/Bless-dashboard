/* Numbers check (Super Admin, route "odcheck"): Odoo's own totals next to what the dashboard shows, with the reason for any gap.
 * Data: /api/odoo?audit=1&from&to (api/_audit.js) and the dashboard's Sales tab for the same month. */
let H = { api: async () => ({}), esc: (s) => String(s ?? ''), route: () => '' };
export function initCheck(h) { H = { ...H, ...h }; }

const C = { month: '', busy: false, err: '', a: null, dash: null };
const e = (s) => H.esc(s);
const money = (v) => (v === null || v === undefined || !isFinite(v) ? '–' : 'EGP ' + Math.round(v).toLocaleString('en-US'));
const int = (v) => (v === null || v === undefined ? '–' : Math.round(v).toLocaleString('en-US'));
const ym = (d) => d.toISOString().slice(0, 7);
const months = () => { const out = [], d = new Date(); d.setUTCDate(15); for (let i = 0; i < 12; i++) { out.push(ym(d)); d.setUTCMonth(d.getUTCMonth() - 1); } return [...out, 'ytd']; };
const label = (k) => k === 'ytd' ? 'This year so far' : new Date(k + '-15T12:00:00Z').toLocaleDateString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' });
const lastDay = (k) => { const [y, m] = k.split('-').map(Number); return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10); };

function tilesOf(res) {
  const out = {}; const walk = (o) => { if (!o || typeof o !== 'object') return; if (Array.isArray(o)) return o.forEach(walk); if (Array.isArray(o.tiles)) for (const t of o.tiles) if (t && t.label) out[t.label] = t.value; for (const k of Object.keys(o)) if (k !== 'breakdown' && k !== 'daily') walk(o[k]); };
  walk(res); return out;
}

async function load() {
  const k = C.month || months()[0]; C.month = k; C.busy = true; C.err = ''; draw();
  const today = new Date().toISOString().slice(0, 10), from = k === 'ytd' ? today.slice(0, 4) + '-01-01' : k + '-01', to = k === 'ytd' || k === months()[0] ? today : lastDay(k);
  try {
    const [a, d] = await Promise.all([H.api('GET', `/api/odoo?audit=1&from=${from}&to=${to}`), H.api('GET', `/api/odoo?tab=sales&from=${from}&to=${to}&refresh=1`).catch((x) => ({ error: x.message }))]);
    C.a = a; C.dash = tilesOf(d);
  } catch (x) { C.err = x.message; }
  C.busy = false; draw();
}

export function checkEnter() { if (!C.a && !C.busy) load(); else draw(); }

function row(what, odoo, dash, why, f = money) {
  const diff = odoo !== null && dash !== null && dash !== undefined && odoo !== undefined ? dash - odoo : null;
  const ok = diff !== null && Math.abs(diff) < Math.max(1, Math.abs(odoo) * 0.005);
  return `<tr><td><b>${what}</b></td><td class="num">${f(odoo)}</td><td class="num">${dash === undefined ? '<span class="muted">not shown</span>' : f(dash)}</td><td class="num ${diff === null ? '' : ok ? 'rv-up' : 'rv-down'}">${diff === null ? '' : ok ? '✓ same' : (diff > 0 ? '+' : '−') + f(Math.abs(diff)).replace('EGP ', '')}</td><td class="muted ck-why">${why}</td></tr>`;
}

function draw() {
  const root = document.getElementById('live'); if (!root || H.route() !== 'odcheck') return;
  const a = C.a, D = C.dash || {};
  let body = '';
  if (C.busy) body = '<div class="panel"><p class="muted">Asking Odoo… this takes 10–30 seconds.</p></div>';
  else if (C.err) body = `<div class="rv-warn">${e(C.err)}</div>`;
  else if (a) {
    const o = a.odoo || {}, so = a.salesOrders || {}, iv = a.invoices || {}, bk = a.books || {}, rc = a.rows12m || {};
    const multi = (o.companies || []).length > 1, allDiff = so.allCompanies && so.odooScreens && Math.abs(so.allCompanies.amount_total - so.odooScreens.amount_total) > 1;
    const edge = so.dashboardWay && so.odooScreens && Math.abs(so.dashboardWay.amount_total - so.odooScreens.amount_total) > 1;
    const vat = so.odooScreens ? so.odooScreens.amount_total - so.odooScreens.amount_untaxed : 0;
    const findings = [
      `<li><b>VAT.</b> The dashboard's order and invoice values are <b>before VAT</b>, like Odoo's Sales Analysis, Invoice Analysis and Profit and Loss. Odoo's Sales Orders and Invoices <i>lists</i> show the Total <b>with VAT</b>, ${money(vat)} more on orders in ${e(label(C.month))}. What customers still owe stays with VAT, as Odoo's Amount Due.</li>`,
      edge ? `<li><b>Where a day starts.</b> Until today the dashboard cut days at midnight UTC (2 a.m. in Cairo). Odoo uses Cairo time. That moved ${money(Math.abs(so.dashboardWay.amount_total - so.odooScreens.amount_total))} of orders into the wrong month for ${e(label(C.month))}. <b>Fixed now</b>: the dashboard uses Cairo time.</li>` : '',
      multi ? `<li><b>Companies.</b> The dashboard's Odoo login has ${o.companies.length} companies (${o.companies.map(e).join(', ')}) and reads <b>${e(o.company)}</b>${allDiff ? `. With every company, orders would be ${money(so.allCompanies.amount_total)} instead of ${money(so.odooScreens.amount_total)}` : ''}. If you look at Odoo with more companies ticked, Odoo shows more.</li>` : '',
      iv.drafts && iv.drafts.count ? `<li><b>Draft invoices.</b> ${int(iv.drafts.count)} invoices dated in this month are still <b>draft</b> (${money(iv.drafts.amount_total_signed)}). Odoo's lists show them unless you filter "Posted"; the dashboard counts posted invoices only.</li>` : '',
      `<li><b>Orders vs invoices vs books.</b> Three different numbers that are all "sales": confirmed <i>orders</i> (by order date), <i>invoices</i> (by invoice date, minus credit notes) and <i>revenue in the books</i> (income accounts, which also hold manual entries and exclude VAT). They rarely match each other; compare each one with its own Odoo screen.</li>`,
      Object.values(rc).some((v) => v > 5000) ? `<li><b>Rows cut off.</b> Several Odoo lists have more than 5,000 rows in a year (${Object.entries(rc).filter(([, v]) => v > 5000).map(([k, v]) => `${e(k.replace(/([A-Z])/g, ' $1').toLowerCase())}: ${int(v)}`).join(', ')}). Pages that read without asking for more got only the first 5,000. <b>Fixed now</b>: the dashboard reads every row.</li>` : '',
    ].filter(Boolean).join('');
    body = `
    <section class="panel rv-card"><div class="rv-ch"><h2>What we found</h2></div><ul class="ck-find">${findings}</ul></section>
    <section class="panel rv-card"><div class="rv-ch"><h2>${e(label(C.month))}: Odoo next to the dashboard</h2></div>
      <div class="tablewrap"><table class="dt"><thead><tr><th>Number</th><th class="num">Odoo says</th><th class="num">Dashboard shows</th><th class="num">Difference</th><th>Where to see it in Odoo</th></tr></thead><tbody>
      ${row('Confirmed sales orders', so.odooScreens && so.odooScreens.count, D['Confirmed orders'], 'Sales → Orders, filter Sales Orders and Order Date in the month', int)}
      ${row('Order value, with VAT', so.odooScreens && so.odooScreens.amount_total, undefined, 'Sales → Orders, sum of the Total column')}
      ${row('Sales: before VAT, without shipping and services', so.sales ?? null, D['Order value'], 'Odoo\'s Sales dashboard (All Sales), Sales tile')}
      ${row('Shipping and services', so.services ?? null, undefined, 'Odoo\'s Sales dashboard: Shipping and services, not in the sales')}
      ${row('Order value, before VAT', so.odooScreens && so.odooScreens.amount_untaxed, undefined, 'Sales → Reporting → Sales, measure Untaxed Total')}
      ${row('Invoiced, with VAT (minus credit notes)', iv.net && iv.net.amount_total_signed, undefined, 'Invoicing → Customers → Invoices, Posted, Invoice Date in the month, sum of Total')}
      ${row('Invoiced, before VAT (minus credit notes)', iv.net && iv.net.amount_untaxed_signed, D['Invoiced'], 'Invoicing → Reporting → Invoice Analysis, Untaxed Total')}
      ${row('Credit notes', iv.creditNotes && iv.creditNotes.amount_total_signed, undefined, 'Invoicing → Customers → Credit Notes')}
      ${row('Revenue in the books', bk.revenue, undefined, 'Accounting → Reporting → Profit and Loss, Operating Income')}
      ${row('Cost of sales in the books', bk.costOfSales, undefined, 'Profit and Loss, Cost of Revenue')}
      ${row('Expenses in the books', bk.expenses, undefined, 'Profit and Loss, Expenses')}
      </tbody></table></div>
      <p class="rv-note">Odoo figures are Odoo's own totals for ${e((a.period || {}).from)} to ${e((a.period || {}).to)}, Cairo time, read just now. "Not shown" means the dashboard has no tile with that exact number; the Sales tab shows the before-VAT versions.</p></section>
    <div class="rv-two">
      <section class="panel rv-card"><div class="rv-ch"><h2>The Odoo the dashboard reads</h2></div><div class="ck-kv">
        <span>Address</span><b>${e(o.url)}</b><span>Database</span><b>${e(o.db)}</b><span>Login</span><b>${e(o.login)} (${e(o.user)})</b>
        <span>Company read</span><b>${e(o.company)}</b><span>Companies it has</span><b>${(o.companies || []).map(e).join(', ') || '–'}</b><span>Time zone</span><b>${e(o.tz)}</b>
        <span>Odoo version</span><b>${e(o.version || '–')}</b></div>
        ${(o.groups || []).length ? `<p class="rv-note">Access: ${o.groups.map(e).join(' · ')}</p>` : ''}</section>
      <section class="panel rv-card"><div class="rv-ch"><h2>Rows in the last 12 months</h2></div><div class="ck-kv">
        ${Object.entries(rc).map(([k, v]) => `<span>${e(k.replace(/([A-Z])/g, ' $1').replace(/^./, (c) => c.toUpperCase()))}</span><b class="${v > 5000 ? 'rv-down' : ''}">${int(v)}</b>`).join('')}</div>
        <p class="rv-note">Red = more than 5,000, which the dashboard used to cut off.</p></section>
    </div>
    ${a.pictures ? `<section class="panel rv-card"><div class="rv-ch"><h2>Product pictures: best sellers of the period</h2></div><div class="tablewrap"><table class="dt"><thead><tr><th>Product</th><th>Code</th><th>Catalogue photo</th><th>Picture in Odoo</th><th>Test</th></tr></thead><tbody>${a.pictures.products.map((p) => `<tr><td>${e(p.name)}</td><td class="mono">${e(p.code)}</td><td>${p.catalogue ? '✓' : '–'}</td><td>${e(p.odoo)}${p.kb ? ' · ' + p.kb + ' KB' : ''}</td><td><img src="/api/odoo?catalog=img&id=${p.id}" width="40" height="40" style="object-fit:cover;border-radius:6px;background:#eee" alt="" onerror="this.replaceWith(document.createTextNode('does not load'))"></td></tr>`).join('')}</tbody></table></div><p class="rv-note">Picture field read: ${e(a.pictures.field)}. "Test" loads each picture the way the product tables do.</p></section>` : ''}
    ${(a.notes || []).length ? `<div class="rv-warn">${a.notes.map(e).join('<br>')}</div>` : ''}`;
  }
  root.innerHTML = `<div class="rvw"><header class="rv-hero"><div><p class="eyebrow">Super Admin · Odoo</p><h1>Numbers check</h1><p class="muted">Odoo's own totals for a month, next to what the dashboard shows, and why they differ.</p></div></header>
    <section class="panel rv-filters"><div class="rv-frow"><span class="rv-fl">Month</span><select class="input" data-ck="month" style="width:auto">${months().map((k) => `<option value="${k}" ${k === C.month ? 'selected' : ''}>${e(label(k))}</option>`).join('')}</select><button class="btn sm" data-ck="reload" ${C.busy ? 'disabled' : ''}>Check again</button></div></section>
    ${body}</div>`;
}

document.addEventListener('change', (ev) => { const t = ev.target; if (t && t.dataset && t.dataset.ck === 'month') { C.month = t.value; load(); } });
document.addEventListener('click', (ev) => { const b = ev.target.closest && ev.target.closest('[data-ck=reload]'); if (b) load(); });
