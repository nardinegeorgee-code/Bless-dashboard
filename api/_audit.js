/* Numbers check (Super Admin): asks Odoo for its own totals so the dashboard can be compared with what Odoo shows.
 * GET /api/odoo?audit=1&from=YYYY-MM-DD&to=YYYY-MM-DD
 * Reports: which Odoo, database and login the dashboard uses, that login's companies and access groups,
 * and official totals (sales orders, invoices, income in the books) computed several ways:
 * with and without VAT, day edges in UTC (what the dashboard uses) and in Cairo time (what Odoo screens use),
 * the login's own company only and all its companies. */
import { call, fieldsOf } from './_odoo.js';
import { db } from './_lib.js';
import { MIME } from './_catalog.js';

const n0 = (v) => (typeof v === 'number' && isFinite(v) ? v : 0);
const r2 = (v) => Math.round(n0(v) * 100) / 100;
const nm = (v) => (Array.isArray(v) ? String(v[1] || '') : '');
// Cairo is UTC+2 (no daylight saving since 2014 except 2023+ summers: +3 from late April to late October)
function cairoOffset(d) {
  const y = Number(d.slice(0, 4)), t = Date.parse(d + 'T12:00:00Z');
  if (y < 2023) return 2;
  const lastFri = (m) => { const x = new Date(Date.UTC(y, m + 1, 0)); while (x.getUTCDay() !== 5) x.setUTCDate(x.getUTCDate() - 1); return x.getTime(); };
  const lastThu = (m) => { const x = new Date(Date.UTC(y, m + 1, 0)); while (x.getUTCDay() !== 4) x.setUTCDate(x.getUTCDate() - 1); return x.getTime(); };
  return t >= lastFri(3) && t <= lastThu(9) + 86400000 ? 3 : 2;
}
const utcStr = (ms) => new Date(ms).toISOString().slice(0, 19).replace('T', ' ');
const cairoStart = (d) => utcStr(Date.parse(d + 'T00:00:00Z') - cairoOffset(d) * 3600000);
const cairoEnd = (d) => utcStr(Date.parse(d + 'T23:59:59Z') - cairoOffset(d) * 3600000);

/** Sum fields over a domain the way Odoo's own reports do (grouped in the database). */
async function agg(cfg, model, domain, fields, ctx = {}) {
  const context = { lang: 'en_US', ...ctx };
  try {
    const g = await call(cfg, model, 'formatted_read_group', [domain], { groupby: [], aggregates: [...fields.map((f) => f + ':sum'), '__count'], context });
    const x = g[0] || {}; const out = { count: n0(x.__count) }; for (const f of fields) out[f] = r2(x[f + ':sum']); return out;
  } catch (e1) {
    const g = await call(cfg, model, 'read_group', [domain, fields.map((f) => f + ':sum'), []], { context });
    const x = g[0] || {}; const out = { count: n0(x.__count ?? x.count) }; for (const f of fields) out[f] = r2(x[f]); return out;
  }
}

export async function audit(cfg, q) {
  const today = new Date().toISOString().slice(0, 10);
  const from = /^\d{4}-\d{2}-\d{2}$/.test(q.from || '') ? q.from : today.slice(0, 8) + '01';
  const to = /^\d{4}-\d{2}-\d{2}$/.test(q.to || '') ? q.to : today;
  const out = { odoo: { url: cfg.url, db: cfg.db, login: cfg.login }, period: { from, to }, notes: [] };

  // who the dashboard is in Odoo
  const ver = await call(cfg, 'ir.module.module', 'search_read', [[['name', '=', 'base']]], { fields: ['latest_version'], limit: 1 }).catch(() => []);
  out.odoo.version = ver[0] ? ver[0].latest_version : '';
  // field names differ between Odoo versions (groups_id became group_ids in 19): ask only for the ones that exist
  const uf = await fieldsOf(cfg, 'res.users').catch(() => null);
  const want = ['name', 'company_id', 'company_ids', 'tz', 'groups_id', 'group_ids', 'all_group_ids'].filter((f) => !uf || uf.has(f));
  let me = {};
  try { me = (await call(cfg, 'res.users', 'search_read', [[['login', '=', cfg.login]]], { fields: want, limit: 1, context: { active_test: false } }))[0] || {}; }
  catch (e) { out.notes.push('Login details: ' + String(e.message || e).slice(0, 160)); }
  const companyIds = me.company_ids || [];
  out.odoo.user = me.name || '';
  out.odoo.tz = me.tz || '(not set: Odoo uses UTC for this login)';
  out.odoo.company = nm(me.company_id);
  const comps = companyIds.length ? await call(cfg, 'res.company', 'read', [companyIds, ['name']], { context: { allowed_company_ids: companyIds } }).catch(() => []) : [];
  out.odoo.companies = comps.map((c) => c.name);
  const gids = me.all_group_ids || me.groups_id || me.group_ids || [];
  if (gids.length) {
    const groups = await call(cfg, 'res.groups', 'read', [gids, ['full_name', 'name']]).catch(() => []);
    out.odoo.groups = groups.map((g) => g.full_name || g.name).filter((g) => /sales|account|invoic|inventory|purchase|employee|admin|settings|multi/i.test(g)).sort();
  }
  const allCtx = companyIds.length ? { allowed_company_ids: [me.company_id ? me.company_id[0] : companyIds[0], ...companyIds.filter((c) => !me.company_id || c !== me.company_id[0])] } : {};

  // Sales orders: confirmed, by order date
  const soDom = (a, b) => [['state', 'in', ['sale', 'done']], ['date_order', '>=', a], ['date_order', '<=', b]];
  const soF = ['amount_untaxed', 'amount_total'];
  const safe = (p, what) => p.catch((e) => { out.notes.push(what + ': ' + String(e.message || e).slice(0, 160)); return null; });
  const [soUtc, soCairo, soAll] = await Promise.all([
    safe(agg(cfg, 'sale.order', soDom(from + ' 00:00:00', to + ' 23:59:59'), soF), 'Sales orders'),
    safe(agg(cfg, 'sale.order', soDom(cairoStart(from), cairoEnd(to)), soF), 'Sales orders'),
    safe(agg(cfg, 'sale.order', soDom(cairoStart(from), cairoEnd(to)), soF, allCtx), 'Sales orders, all companies'),
  ]);
  out.salesOrders = { dashboardWay: soUtc, odooScreens: soCairo, allCompanies: soAll };
  // shipping and service lines, which Odoo's sales dashboard keeps out of "Sales"
  try {
    const lf = await fieldsOf(cfg, 'sale.order.line'), leaves = [];
    if (lf.has('is_delivery')) leaves.push(['is_delivery', '=', true]);
    if (lf.has('product_type')) leaves.push(['product_type', '=', 'service']);
    if (leaves.length) {
      const svc = await agg(cfg, 'sale.order.line', [['order_id.state', 'in', ['sale', 'done']], ['order_id.date_order', '>=', cairoStart(from)], ['order_id.date_order', '<=', cairoEnd(to)], ['price_subtotal', '>', 0], ...(leaves.length === 2 ? ['|', ...leaves] : leaves)], ['price_subtotal']);
      out.salesOrders.services = svc.price_subtotal;
      if (soCairo) out.salesOrders.sales = r2(soCairo.amount_untaxed - svc.price_subtotal);
    }
  } catch (e) { out.notes.push('Shipping and services: ' + String(e.message || e).slice(0, 160)); }

  // Customer invoices and credit notes (posted), by invoice date
  const invF = ['amount_untaxed_signed', 'amount_total_signed', 'amount_residual_signed'];
  const invDom = (types) => [['move_type', 'in', types], ['state', '=', 'posted'], ['invoice_date', '>=', from], ['invoice_date', '<=', to]];
  const [inv, refunds, invAll, drafts] = await Promise.all([
    safe(agg(cfg, 'account.move', invDom(['out_invoice']), invF), 'Invoices'),
    safe(agg(cfg, 'account.move', invDom(['out_refund']), invF), 'Credit notes'),
    safe(agg(cfg, 'account.move', invDom(['out_invoice', 'out_refund']), invF, allCtx), 'Invoices, all companies'),
    safe(agg(cfg, 'account.move', [['move_type', 'in', ['out_invoice', 'out_refund']], ['state', '=', 'draft'], ['invoice_date', '>=', from], ['invoice_date', '<=', to]], invF), 'Draft invoices'),
  ]);
  out.invoices = { invoices: inv, creditNotes: refunds, net: inv && refunds ? { count: inv.count + refunds.count, amount_untaxed_signed: r2(inv.amount_untaxed_signed + refunds.amount_untaxed_signed), amount_total_signed: r2(inv.amount_total_signed + refunds.amount_total_signed) } : null, allCompanies: invAll, drafts };

  // The books: income and expense accounts in the period (what the P&L shows)
  try {
    const accs = await call(cfg, 'account.account', 'search_read', [[]], { fields: ['code', 'account_type'], limit: 5000, context: allCtx });
    const ids = (t) => accs.filter((a) => t.includes(a.account_type)).map((a) => a.id);
    const lines = (t, ctx) => agg(cfg, 'account.move.line', [['account_id', 'in', ids(t)], ['parent_state', '=', 'posted'], ['date', '>=', from], ['date', '<=', to]], ['balance'], ctx);
    const [income, otherIncome, cogs, expense, incomeAll] = await Promise.all([lines(['income']), lines(['income_other']), lines(['expense_direct_cost']), lines(['expense', 'expense_depreciation']), lines(['income'], allCtx)]);
    out.books = { revenue: -income.balance, otherIncome: -otherIncome.balance, costOfSales: cogs.balance, expenses: expense.balance, revenueAllCompanies: -incomeAll.balance };
  } catch (e) { out.notes.push('Books: ' + String(e.message || e).slice(0, 160)); }

  // Product pictures: for the best sellers of the period, where a picture would come from
  try {
    const lines = await call(cfg, 'sale.order.line', 'read_group', [[['order_id.state', 'in', ['sale', 'done']], ['order_id.date_order', '>=', cairoStart(from)], ['order_id.date_order', '<=', cairoEnd(to)], ['product_id', '!=', false]], ['price_subtotal:sum'], ['product_id']], { orderby: 'price_subtotal desc', limit: 8 }).catch(() => call(cfg, 'sale.order.line', 'formatted_read_group', [[['order_id.state', 'in', ['sale', 'done']], ['order_id.date_order', '>=', cairoStart(from)], ['order_id.date_order', '<=', cairoEnd(to)], ['product_id', '!=', false]]], { groupby: ['product_id'], aggregates: ['price_subtotal:sum'], order: 'price_subtotal:sum desc', limit: 8 }));
    const ids = lines.map((g) => (Array.isArray(g.product_id) ? g.product_id[0] : g.product_id)).filter(Boolean).slice(0, 8);
    const pf = await fieldsOf(cfg, 'product.product'), f = pf.has('image_512') ? 'image_512' : pf.has('image_256') ? 'image_256' : '';
    const prods = ids.length ? await call(cfg, 'product.product', 'read', [ids, ['display_name', 'default_code', ...(f ? [f] : [])]]) : [];
    let cat = new Map();
    try { const rows = await db()`SELECT key, photo FROM catalog_items WHERE photo IS NOT NULL AND key = ANY(${ids.map((i) => 'o' + i)})`; cat = new Map(rows.map((r) => [r.key, r.photo && r.photo.url])); } catch (e) { /* none */ }
    out.pictures = { field: f || '(none)', products: prods.map((p) => { const b = f && typeof p[f] === 'string' ? p[f] : ''; return { id: p.id, name: p.display_name, code: p.default_code || '', catalogue: !!cat.get('o' + p.id), odoo: b ? (MIME.find(([x]) => b.startsWith(x)) || ['', 'unknown (' + b.slice(0, 6) + ')'])[1] : 'none', kb: b ? Math.round((b.length * 3) / 4 / 1024) : 0 }; }) };
  } catch (e) { out.notes.push('Pictures: ' + String(e.message || e).slice(0, 160)); }
  // How many rows each big query would return over 12 months (the dashboard reads at most 5,000 unless a page asks for more)
  const y0 = new Date(Date.parse(today) - 365 * 86400000).toISOString().slice(0, 10);
  const cnt = (model, dom) => call(cfg, model, 'search_count', [dom]).catch(() => null);
  out.rows12m = {
    salesOrders: await cnt('sale.order', [['state', 'in', ['sale', 'done']], ['date_order', '>=', y0]]),
    salesOrderLines: await cnt('sale.order.line', [['order_id.state', 'in', ['sale', 'done']], ['order_id.date_order', '>=', y0]]),
    customerInvoices: await cnt('account.move', [['move_type', 'in', ['out_invoice', 'out_refund']], ['state', '=', 'posted'], ['invoice_date', '>=', y0]]),
    invoiceLines: await cnt('account.move.line', [['move_id.move_type', 'in', ['out_invoice', 'out_refund']], ['parent_state', '=', 'posted'], ['date', '>=', y0], ['display_type', '=', 'product']]),
    journalItems: await cnt('account.move.line', [['parent_state', '=', 'posted'], ['date', '>=', y0]]),
    openCustomerInvoices: await cnt('account.move', [['move_type', '=', 'out_invoice'], ['state', '=', 'posted'], ['payment_state', 'in', ['not_paid', 'partial']]]),
  };
  return out;
}
