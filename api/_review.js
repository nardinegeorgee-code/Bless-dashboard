/**
 * Sales review: the monthly sales meeting, built live from Odoo (replaces the Growth radar tab).
 * The server reads Odoo and sends compact data; the analysis itself is in api/_reviewCore.js and runs in the
 * browser, so the page's filters (channels, customers, salesperson, team, time frame) recalculate at once.
 * Stock cover does not depend on the filters and is worked out here.
 */
import { call, sr, nm, nid, fieldsOf } from './_odoo.js';
import { loadTargets } from './_targets.js';
import { RULES, short, groupOf } from './_reviewCore.js';

export { analyse } from './_reviewCore.js';

const DAY = 86400000;
const n0 = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : 0);
const r2 = (v) => Math.round(v * 100) / 100;
const dnum = (s) => Math.round(Date.parse(String(s).slice(0, 10) + 'T00:00:00Z') / DAY);
const mkey = (d) => String(d).slice(0, 7);
const addM = (k, n) => { const [y, m] = k.split('-').map(Number), t = new Date(Date.UTC(y, m - 1 + n, 1)); return t.toISOString().slice(0, 7); };

/** Turn orders and lines into the compact shape the page expects (see analyse() in api/_reviewCore.js). Pure. */
export function compact({ orders, lines, today, targets }) {
  const T = String(today).slice(0, 10), cur = mkey(T), months = [];
  for (let i = RULES.months; i >= 0; i--) months.push(addM(cur, -i));
  const mIdx = new Map(months.map((k, i) => [k, i])), idx = () => { const list = [], map = new Map(); return { list, at: (v) => { if (!map.has(v)) { map.set(v, list.length); list.push(v); } return map.get(v); } }; };
  const C = idx(), RP = idx(), TM = idx(), PR = idx(), byId = new Map(), out = [];
  for (const o of orders) {
    if (!(o.net > 0) || !mIdx.has(mkey(o.d)) || o.d > T) continue;
    const row = [C.at(o.cust), o.d, RP.at(o.rep), TM.at(o.team || ''), r2(o.net), o.inv === 'invoiced' ? 2 : o.inv === 'to invoice' ? 1 : 0, o.name];
    out.push(row); byId.set(o.id, row);
  }
  const agg = new Map();
  for (const l of lines) {
    const o = byId.get(l.oid); if (!o || !(l.qty > 0) || !(l.v > 0) || !l.prod) continue;
    const k = [o[0], o[2], o[3], mIdx.get(mkey(o[1])), PR.at(l.prod)].join(','), a = agg.get(k);
    if (a) { a[5] += l.qty; a[6] += l.v; } else agg.set(k, [o[0], o[2], o[3], mIdx.get(mkey(o[1])), PR.at(l.prod), l.qty, l.v]);
  }
  return { today: T, months, custs: C.list, reps: RP.list, teams: TM.list, prods: PR.list, orders: out,
    lines: [...agg.values()].map((a) => [a[0], a[1], a[2], a[3], a[4], Math.round(a[5] * 100) / 100, r2(a[6])]), targets: targets ? [...targets.entries()].map(([k, v]) => [k, n0(v)]) : [] };
}

/** Stock value and cover (all customers, all channels). Pure. */
export function stockCover({ orders, lines, today, stock }) {
  if (!stock || !stock.length) return null;
  const T = String(today).slice(0, 10), t30 = dnum(T) - 30, t90 = dnum(T) - 90, byId = new Map(orders.map((o) => [o.id, o])), u90 = new Map();
  const s30 = orders.filter((o) => o.net > 0 && dnum(o.d) > t30 && o.d <= T).reduce((a, o) => a + o.net, 0);
  for (const l of lines) { const o = byId.get(l.oid); if (o && l.qty > 0 && dnum(o.d) > t90) { const p = short(l.prod); u90.set(p, (u90.get(p) || 0) + l.qty); } }
  const items = stock.filter((s) => s.qty > 0).map((s) => { const p = short(s.prod), perDay = (u90.get(p) || 0) / 90; return { p, g: groupOf(s.prod), q: Math.round(s.qty), atSale: r2((s.qty * s.list) / (1 + RULES.vat)), atCost: r2(s.qty * s.cost), cover: perDay ? Math.round(s.qty / perDay) : null }; });
  const atSale = items.reduce((a, x) => a + x.atSale, 0), byG = new Map(); for (const x of items) byG.set(x.g, (byG.get(x.g) || 0) + x.atSale);
  return { atSale: r2(atSale), atCost: r2(items.reduce((a, x) => a + x.atCost, 0)), units: items.reduce((a, x) => a + x.q, 0), items: items.length, sales30: r2(s30), days: s30 ? Math.round((atSale / s30) * 30) : null,
    groups: [...byG.entries()].map(([g, v]) => ({ g, v: r2(v) })).sort((a, b) => b.v - a.v), top: [...items].sort((a, b) => b.atSale - a.atSale).slice(0, 15) };
}

/* ---------- reading Odoo ---------- */
export async function buildReview(cfg, today) {
  const T = String(today).slice(0, 10), start = addM(mkey(T), -RULES.months) + '-01', notes = [];
  const tz = process.env.DASHBOARD_TZ || 'Africa/Cairo', local = new Intl.DateTimeFormat('en-CA', { timeZone: tz });
  const dayOf = (s) => { const t = Date.parse(String(s).replace(' ', 'T') + 'Z'); return Number.isFinite(t) ? local.format(new Date(t)) : String(s).slice(0, 10); };
  let meta = {}; try { meta = await call(cfg, 'sale.order', 'fields_get', [], { attributes: ['string', 'type', 'relation'] }); } catch (err) { /* user_id below */ }
  // Same rule as the Salespeople tab: a field that names the real person wins over Odoo's Salesperson login.
  const repFields = Object.entries(meta).filter(([k, f]) => ['many2one', 'char', 'selection'].includes(f.type) && f.relation !== 'crm.team' && (k === 'user_id' || (/sales\s*-?\s*(person|rep|man|agent)/i.test(String(f.string)) && !/approv|status|state|stage|confirm|check|manag|leader|customer|partner|current/i.test(String(f.string))))).map(([k]) => k);
  if (!repFields.length) repFields.push('user_id');
  const hasTeam = !Object.keys(meta).length || 'team_id' in meta;
  const dom = [['state', 'in', ['sale', 'done']], ['date_order', '>=', start + ' 00:00:00']];
  const stockP = (async () => {
    const pf = await fieldsOf(cfg, 'product.product').catch(() => null);
    const f = ['display_name', 'qty_available', 'list_price', 'standard_price', 'type'].filter((x) => !pf || pf.has(x));
    return (await sr(cfg, 'product.product', [['qty_available', '>', 0]], f, { app: 'Inventory', limit: 5000 })).filter((p) => p.type !== 'service')
      .map((p) => ({ prod: p.display_name, qty: n0(p.qty_available), list: n0(p.list_price), cost: n0(p.standard_price) }));
  })().catch((e) => { notes.push('Stock could not be read: ' + String(e.message || e).slice(0, 160)); return null; });
  const [ro, rl, stock, targets] = await Promise.all([
    sr(cfg, 'sale.order', dom, ['name', 'partner_id', ...repFields, ...(hasTeam ? ['team_id'] : []), 'amount_untaxed', 'date_order', 'invoice_status'], { app: 'Sales', limit: 40000 }),
    sr(cfg, 'sale.order.line', [['order_id.state', 'in', ['sale', 'done']], ['order_id.date_order', '>=', start + ' 00:00:00']], ['order_id', 'product_id', 'product_uom_qty', 'price_subtotal'], { app: 'Sales', limit: 120000 }),
    stockP,
    loadTargets().catch(() => null),
  ]);
  // Count a company's contacts under the company.
  const pids = [...new Set(ro.map((o) => nid(o.partner_id)).filter(Boolean))], part = new Map();
  for (let i = 0; i < pids.length; i += 500) {
    try { for (const g of await call(cfg, 'res.partner', 'read', [pids.slice(i, i + 500), ['commercial_partner_id']])) part.set(g.id, nm(g.commercial_partner_id)); } catch (err) { break; }
  }
  const val = (o, f) => { const v = o[f]; return Array.isArray(v) ? nm(v) : typeof v === 'string' ? v.trim() : ''; };
  const filled = Object.fromEntries(repFields.map((f) => [f, ro.filter((o) => val(o, f)).length])), order = [...repFields].sort((a, b) => (a === 'user_id') - (b === 'user_id') || filled[b] - filled[a]);
  const who = (o) => { for (const f of order) if (val(o, f)) return val(o, f); return 'No salesperson'; };
  const orders = ro.map((o) => ({ id: o.id, name: o.name, d: dayOf(o.date_order), cust: part.get(nid(o.partner_id)) || nm(o.partner_id) || 'Unknown', rep: who(o), team: nm(o.team_id), net: n0(o.amount_untaxed),
    inv: o.invoice_status === 'invoiced' ? 'invoiced' : o.invoice_status === 'to invoice' ? 'to invoice' : 'no' }));
  // Delivery fees and other services are not products.
  const prodIds = [...new Set(rl.map((l) => nid(l.product_id)).filter(Boolean))], service = new Set();
  for (let i = 0; i < prodIds.length; i += 500) {
    try { for (const g of await call(cfg, 'product.product', 'read', [prodIds.slice(i, i + 500), ['type']])) if (g.type === 'service') service.add(g.id); } catch (err) { break; }
  }
  const lines = rl.filter((l) => !service.has(nid(l.product_id))).map((l) => ({ oid: nid(l.order_id), prod: nm(l.product_id), qty: n0(l.product_uom_qty), v: n0(l.price_subtotal) }));
  if (ro.length >= 40000) notes.push('There are more than 40,000 orders in this period, so only the first 40,000 were read.');
  if (rl.length >= 120000) notes.push('There are more than 120,000 order lines in this period, so product figures are incomplete.');
  if (!hasTeam) notes.push('Sales orders have no sales team field in this Odoo, so the team plan groups everyone together.');
  return { raw: compact({ orders, lines, today: T, targets }), stock: stockCover({ orders, lines, today: T, stock }), notes };
}

export function reviewSections(cfg, ctx, { section }) {
  return [section('review', 'Sales review', 'review', () => buildReview(cfg, ctx.today))];
}
