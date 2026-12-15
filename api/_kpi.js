/**
 * Field KPIs (Odoo › Sales › Field KPIs, Super Admin only): the daily plan, weekly and monthly scorecards,
 * built only from Odoo. Nobody types anything: visits come from BLESS's visits app (bless.visit), targets and
 * slab ladders from the Hub's Sales plan, money from invoices and the customer account lines.
 * The server reads Odoo and sends compact data; the analysis is in api/_kpiCore.js and runs in the browser.
 * Read only on Odoo.
 */
import { call, sr, nm, nid, fieldsOf } from './_odoo.js';
import { loadPolicy, matchPeople } from './_policy.js';
import { KRULES } from './_kpiCore.js';

const TZ = process.env.DASHBOARD_TZ || 'Africa/Cairo';
const DAY = 86400000;
const n0 = (v) => (typeof v === 'number' && isFinite(v) ? v : Number(v) || 0);
const r0 = (v) => Math.round(n0(v));
const SYSTEM = /^(odoobot|__system__|public user|administrator|no salesperson)$/i;
const fmtDay = new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' });
const cairoDay = (utc) => { if (!utc) return ''; const s = String(utc); const ms = Date.parse(s.length > 10 ? s.replace(' ', 'T') + 'Z' : s + 'T00:00:00Z'); return isFinite(ms) ? fmtDay.format(new Date(ms)) : ''; };
const addD = (d, k) => new Date(Date.parse(d + 'T00:00:00Z') + k * DAY).toISOString().slice(0, 10);
const mAdd = (m, k) => new Date(Date.UTC(+m.slice(0, 4), +m.slice(5, 7) - 1 + k, 1)).toISOString().slice(0, 7);
const monthEnd = (m) => new Date(Date.UTC(+m.slice(0, 4), +m.slice(5, 7), 0)).toISOString().slice(0, 10);
const median = (a) => { if (!a.length) return null; const s = [...a].sort((x, y) => x - y), h = s.length >> 1; return s.length % 2 ? s[h] : (s[h - 1] + s[h]) / 2; };
const safe = (p) => p.catch(() => []);

/** Pure: turn what Odoo sent into the compact shape the page works from (see api/_kpiCore.js). */
export function compactKpi({ today, policy, orders, lines, invoices, open, pays, visits, partners, zones, caps, firstBefore }) {
  const T = today, m = T.slice(0, 7), mStart = m + '-01', mEnd = monthEnd(m), pmStart = mAdd(m, -1) + '-01', d90 = addD(T, -90), d365 = addD(T, -365);
  const p3a = mAdd(m, -3) + '-01';
  const P = new Map(partners.map((p) => [p.id, p]));
  const zoneRep = new Map(zones.map((z) => [z.id, nm(z.user_id)]));
  // reps: everyone who sells or visits, in the order the plan lists them
  const R = [], rIdx = new Map(), rep = (n) => { const k = n && !SYSTEM.test(n) ? n : ''; if (!k) return -1; if (!rIdx.has(k)) { rIdx.set(k, R.length); R.push(k); } return rIdx.get(k); };
  const salesBy = new Map(); for (const o of orders) if (o.day >= mStart) salesBy.set(o.rep, (salesBy.get(o.rep) || 0) + o.net);
  const names = new Set([...orders.map((o) => o.rep), ...visits.map((v) => v.rep), ...invoices.map((i) => i.rep), ...zones.map((z) => nm(z.user_id))].filter(Boolean));
  const match = matchPeople(policy.people, names, salesBy);
  const people = policy.people.map((p) => { const o = match.get(p.name) || ''; const ch = policy.channels.find((c) => c.key === p.channel); return { name: p.name, odoo: o, rep: o ? rep(o) : -1, target: p.target, channel: ch ? ch.name : '', ground: p.channel === 'ground' || /ground|field/i.test(ch ? ch.name : '') }; });
  const nameOf = new Map(people.filter((p) => p.odoo).map((p) => [p.odoo, p.name]));

  // customers: anyone who ordered in the last 12 months, was visited or planned, owes money, or sits in a zone with a class
  const cat = (p) => p.bless_discount_category || (p.bless_outlet_type === 'distributor' ? 'trader' : p.bless_outlet_type === 'pharmacy' || p.bless_outlet_type === 'chain' ? 'pharmacy' : p.bless_outlet_type || '');
  const byCust = new Map(); const gc = (id) => { if (!byCust.has(id)) byCust.set(id, { days: new Set(), last: '', lastRep: '', m3: 0, skus: new Set() }); return byCust.get(id); };
  for (const o of orders) { if (!o.partner) continue; const c = gc(o.partner); c.days.add(o.day); if (o.day >= c.last) { c.last = o.day; c.lastRep = o.rep; } if (o.day >= p3a && o.day < mStart) c.m3 += o.gross / 3; }
  const ordById = new Map(orders.map((o) => [o.id, o]));
  const buyers = new Map(); // product -> customers who bought it in the last 90 days
  for (const l of lines) { const o = ordById.get(l.oid); if (!o || !o.partner || o.day < d90 || !l.prod) continue; gc(o.partner).skus.add(l.prod); if (!buyers.has(l.prod)) buyers.set(l.prod, new Set()); buyers.get(l.prod).add(o.partner); }
  const owe = new Map(); for (const x of open) { if (!x.partner) continue; const a = owe.get(x.partner) || { open: 0, overdue: 0, dueMonth: 0 }; a.open += x.left; if (x.due && x.due < T) a.overdue += x.left; if (!x.due || x.due <= mEnd) a.dueMonth += x.left; owe.set(x.partner, a); }
  const ids = new Set([...byCust.keys(), ...visits.map((v) => v.partner), ...owe.keys(), ...pays.map((p) => p.partner), ...invoices.map((i) => i.partner)].filter(Boolean));
  for (const p of partners) if (p.bless_zone_id && p.bless_class) ids.add(p.id);

  const PR = [], pIdx = new Map(), prod = (n) => { if (!pIdx.has(n)) { pIdx.set(n, PR.length); PR.push(n); } return pIdx.get(n); };
  const core = [...buyers.entries()].sort((a, b) => b[1].size - a[1].size).slice(0, KRULES.coreN).map(([n]) => prod(n));
  const custs = [], cIdx = new Map();
  for (const id of ids) {
    const p = P.get(id) || {}, c = byCust.get(id), z = nid(p.bless_zone_id);
    const days = c ? [...c.days].filter((d) => d >= d365).sort() : [];
    const gaps = []; for (let i = 1; i < days.length; i++) gaps.push((Date.parse(days[i]) - Date.parse(days[i - 1])) / DAY);
    const owner = (z && zoneRep.get(z)) || (c && c.lastRep) || '';
    const o = owe.get(id) || { open: 0, overdue: 0, dueMonth: 0 };
    cIdx.set(id, custs.length);
    custs.push({
      id, n: p.display_name || 'Customer ' + id, city: p.city || '', zone: nm(p.bless_zone_id), cls: p.bless_class ? String(p.bless_class).toUpperCase() : '', cat: cat(p), rep: rep(owner),
      next: p.bless_next_visit || '', proven: !!String(p.website || '').trim() && !!String(p.phone || p.mobile || p.bless_phone2 || '').trim(),
      last: c ? c.last : '', gap: gaps.length >= 2 ? Math.round(median(gaps)) : null, avg3: r0(c ? c.m3 : 0),
      skus: c ? [...c.skus].map(prod) : [], open: r0(o.open), overdue: r0(o.overdue), dueMonth: r0(o.dueMonth),
      first: c && c.last >= pmStart && !firstBefore.has(id) ? [...c.days].sort()[0] : '',
    });
  }
  const ci = (id) => (cIdx.has(id) ? cIdx.get(id) : -1);
  return {
    today: T, mStart, mEnd, pmStart, reps: R.map((n) => nameOf.get(n) || n), people: people.map(({ name, rep: r, target, channel, ground }) => ({ name, rep: r, target, channel, ground })),
    goals: { visits: policy.kpi.visits, unique: policy.kpi.unique, newPct: policy.kpi.newPct }, caps,
    trader: policy.trader.map((s) => ({ from: s.from, bonus: s.bonus, extra: s.extra })), pharmacy: policy.pharmacy.map((s) => ({ from: s.from, extra: s.extra })),
    prods: PR, core, custs,
    orders: orders.filter((o) => o.day >= pmStart && ci(o.partner) >= 0).map((o) => [o.day, rep(o.rep), ci(o.partner), r0(o.net), r0(o.gross)]),
    inv: invoices.filter((i) => ci(i.partner) >= 0 || i.rep).map((i) => [i.day, rep(i.rep), ci(i.partner), r0(i.net)]),
    pay: pays.filter((p) => ci(p.partner) >= 0).map((p) => [p.day, ci(p.partner), r0(p.amount)]),
    visits: visits.filter((v) => ci(v.partner) >= 0).map((v) => [v.day, rep(v.rep), ci(v.partner), v.state === 'done' ? 2 : v.state === 'in_progress' ? 1 : 0, v.order ? 1 : 0, r0(v.amount), v.loc ? 1 : 0, v.id || 0]),
  };
}

/* ---------- reading Odoo ---------- */
export async function buildKpi(cfg) {
  const T = fmtDay.format(new Date()), m = T.slice(0, 7), mStart = m + '-01', mEnd = monthEnd(m), from = addD(T, -366), d90 = addD(T, -91), notes = [];
  const ld = await loadPolicy(m), policy = ld.policy;
  const sof = await fieldsOf(cfg, 'sale.order').catch(() => new Set()), has = (f) => sof && sof.has(f);
  const ofields = ['name', 'user_id', 'partner_id', 'date_order', 'amount_untaxed', 'amount_total', ...['bless_channel', 'bless_band_id'].filter(has)];
  const [so, bands, zones, company] = await Promise.all([
    sr(cfg, 'sale.order', [['state', 'in', ['sale', 'done']], ['date_order', '>=', from + ' 00:00:00']], ofields, { app: 'Sales', limit: 80000 }),
    has('bless_band_id') ? safe(sr(cfg, 'bless.discount.band', [['active', 'in', [true, false]]], ['rate'], { limit: 500 })) : [],
    safe(sr(cfg, 'bless.zone', [], ['name', 'user_id'], { limit: 500 })),
    safe(call(cfg, 'res.company', 'search_read', [[]], { fields: ['bless_visits_a', 'bless_visits_b', 'bless_visits_c'], limit: 1 })),
  ]);
  if (so.length >= 80000) notes.push('More than 80,000 orders in the last year: only the first 80,000 were read.');
  const rate = new Map(bands.map((b) => [b.id, n0(b.rate) / (n0(b.rate) > 1 ? 100 : 1)]));
  // field sales only: online orders (Shopify, Noon, Amazon) are left out
  const orders = so.filter((o) => !o.bless_channel).map((o) => ({ id: o.id, name: o.name, rep: nm(o.user_id), partner: nid(o.partner_id), day: cairoDay(o.date_order), net: n0(o.amount_untaxed), gross: n0(o.amount_total) / (1 - Math.min(0.9, rate.get(nid(o.bless_band_id)) || 0)) })).filter((o) => o.day && o.day <= T);
  const repByName = new Map(orders.map((o) => [o.name, o.rep]));
  const cmp = company[0] || {}, caps = { A: n0(cmp.bless_visits_a) || KRULES.caps.A, B: n0(cmp.bless_visits_b) || KRULES.caps.B, C: n0(cmp.bless_visits_c) || KRULES.caps.C };

  const recent = orders.filter((o) => o.day >= d90).map((o) => o.id);
  const lines = [];
  for (let i = 0; i < recent.length; i += 4000) {
    const got = await safe(sr(cfg, 'sale.order.line', [['order_id', 'in', recent.slice(i, i + 4000)], ['product_uom_qty', '>', 0], ['price_subtotal', '>', 0]], ['order_id', 'product_id'], { limit: 100000 }));
    for (const l of got) lines.push({ oid: nid(l.order_id), prod: nm(l.product_id).replace(/^\s*\[[^\]]*\]\s*/, '').trim() });
  }

  const [inv, opn, recv, journals] = await Promise.all([
    safe(sr(cfg, 'account.move', [['move_type', 'in', ['out_invoice', 'out_refund']], ['state', '=', 'posted'], ['invoice_date', '>=', mAdd(m, -1) + '-01'], ['invoice_date', '<=', T]], ['partner_id', 'invoice_date', 'amount_untaxed_signed', 'invoice_origin', 'invoice_user_id'], { app: 'Invoicing', limit: 40000 })),
    safe(sr(cfg, 'account.move', [['move_type', '=', 'out_invoice'], ['state', '=', 'posted'], ['payment_state', 'in', ['not_paid', 'partial']]], ['partner_id', 'invoice_date_due', 'amount_residual'], { app: 'Invoicing', limit: 40000 })),
    safe(sr(cfg, 'account.move.line', [['account_id.account_type', '=', 'asset_receivable'], ['parent_state', '=', 'posted'], ['date', '>=', mAdd(m, -1) + '-01'], ['date', '<=', T], ['move_id.move_type', 'not in', ['out_invoice', 'out_refund']]], ['date', 'partner_id', 'debit', 'credit', 'journal_id'], { app: 'Invoicing', limit: 60000 })),
    safe(sr(cfg, 'account.journal', [], ['name', 'type'], { app: 'Invoicing', limit: 500 })),
  ]);
  const invoices = inv.map((x) => ({ partner: nid(x.partner_id), day: String(x.invoice_date || ''), net: n0(x.amount_untaxed_signed), rep: String(x.invoice_origin || '').split(/[,\s]+/).map((k) => repByName.get(k)).find(Boolean) || nm(x.invoice_user_id) })).filter((x) => x.day >= mStart);
  const open = opn.map((x) => ({ partner: nid(x.partner_id), due: x.invoice_date_due || '', left: Math.abs(n0(x.amount_residual)) })).filter((x) => x.left > 0.5);
  // money in: credits on the customer account from bank, cash or cheque journals (same rule as the Cash flow page)
  const jType = new Map(journals.map((j) => [j.id, j.type]));
  const isCash = (l) => ['bank', 'cash'].includes(jType.get(nid(l.journal_id))) || /notes? receivable|cheque|check|شيك|اوراق قبض|أوراق قبض/i.test(nm(l.journal_id));
  const pays = recv.filter(isCash).map((l) => ({ partner: nid(l.partner_id), day: String(l.date || ''), amount: n0(l.credit) - n0(l.debit) })).filter((p) => p.amount && p.day >= mStart);

  let visits = [];
  try {
    visits = (await sr(cfg, 'bless.visit', [['date', '>=', addD(mStart, -1) + ' 00:00:00'], ['date', '<=', addD(T, 14) + ' 23:59:59'], ['state', '!=', 'cancelled']], ['user_id', 'partner_id', 'date', 'state', 'outcome', 'order_amount', 'latitude', 'longitude', 'flagged', 'gps_suspicious', 'kind'], { app: 'BLESS visits', limit: 30000 }))
      .filter((v) => v.kind !== 'manager')
      .map((v) => ({ id: v.id, rep: nm(v.user_id), partner: nid(v.partner_id), day: cairoDay(v.date), state: v.state, order: v.outcome === 'order', amount: n0(v.order_amount), loc: !!(v.latitude || v.longitude) && !v.flagged && !v.gps_suspicious }))
      .filter((v) => v.day >= mStart && v.partner);
  } catch (e) { notes.push('Visits could not be read from Odoo (BLESS visits app): the plan and visit figures are empty.'); }

  // first order ever: this and last month's buyers who did not order before the year we read
  const firstBefore = new Set(), early = new Set(orders.filter((o) => o.day < mAdd(m, -1) + '-01').map((o) => o.partner));
  const fresh = [...new Set(orders.filter((o) => o.day >= mAdd(m, -1) + '-01').map((o) => o.partner).filter((id) => id && !early.has(id)))];
  for (const id of early) firstBefore.add(id);
  for (let i = 0; i < fresh.length; i += 500) for (const g of await safe(sr(cfg, 'sale.order', [['state', 'in', ['sale', 'done']], ['partner_id', 'in', fresh.slice(i, i + 500)], ['date_order', '<', from + ' 00:00:00']], ['partner_id'], { limit: 5000 }))) firstBefore.add(nid(g.partner_id));

  const pf = await fieldsOf(cfg, 'res.partner').catch(() => new Set());
  const pfields = ['display_name', 'city', ...['phone', 'mobile', 'website', 'bless_phone2', 'bless_zone_id', 'bless_class', 'bless_outlet_type', 'bless_discount_category', 'bless_next_visit'].filter((f) => pf && pf.has(f))];
  const ids = [...new Set([...orders.map((o) => o.partner), ...visits.map((v) => v.partner), ...open.map((x) => x.partner), ...pays.map((p) => p.partner), ...invoices.map((i) => i.partner)].filter(Boolean))];
  const partners = [];
  for (let i = 0; i < ids.length; i += 2000) partners.push(...(await safe(call(cfg, 'res.partner', 'read', [ids.slice(i, i + 2000), pfields]))));
  if (pf && pf.has('bless_zone_id') && pf.has('bless_class')) { const seen = new Set(ids); for (const z of await safe(sr(cfg, 'res.partner', [['bless_zone_id', '!=', false], ['bless_class', '!=', false]], pfields, { limit: 30000 }))) if (!seen.has(z.id)) partners.push(z); }

  const raw = compactKpi({ today: T, policy, orders, lines, invoices, open, pays, visits, partners, zones, caps, firstBefore });
  return { raw, notes, planFrom: ld.from || '' };
}

/* ---------- one customer (and one visit), read when the Super Admin opens it ---------- */
const VNOTES = ['note', 'notes', 'comment', 'comments', 'description', 'feedback', 'remarks', 'summary'];
export async function kpiDetail(cfg, pid, vid) {
  const T = fmtDay.format(new Date()), y1 = addD(T, -365);
  const pf = await fieldsOf(cfg, 'res.partner').catch(() => new Set());
  const pfields = ['display_name', 'city', 'street', ...['phone', 'mobile', 'bless_phone2', 'website', 'bless_zone_id', 'bless_class', 'bless_outlet_type', 'bless_discount_category', 'bless_next_visit', 'partner_latitude', 'partner_longitude', 'user_id'].filter((f) => pf && pf.has(f))];
  const vf = ['user_id', 'date', 'date_end', 'duration_min', 'state', 'outcome', 'reason_id', 'order_id', 'order_amount', 'collection_amount', 'met_role', 'distance_m', 'flagged', 'gps_suspicious', 'plan_source', 'kind', 'latitude', 'longitude', 'oos_product_ids', ...VNOTES];
  const [part, visit, orders, invoices, visits, lines] = await Promise.all([
    safe(call(cfg, 'res.partner', 'read', [[pid], pfields])),
    vid ? safe(sr(cfg, 'bless.visit', [['id', '=', vid]], vf, { limit: 1 })) : [],
    safe(sr(cfg, 'sale.order', [['partner_id', '=', pid], ['state', 'in', ['sale', 'done']]], ['name', 'date_order', 'amount_untaxed', 'amount_total', 'user_id', 'invoice_status'], { limit: 8, order: 'date_order desc' })),
    safe(sr(cfg, 'account.move', [['partner_id', '=', pid], ['move_type', '=', 'out_invoice'], ['state', '=', 'posted'], ['payment_state', 'in', ['not_paid', 'partial']]], ['name', 'invoice_date', 'invoice_date_due', 'amount_total', 'amount_residual'], { limit: 50, order: 'invoice_date_due asc' })),
    safe(sr(cfg, 'bless.visit', [['partner_id', '=', pid], ['state', '!=', 'cancelled']], ['user_id', 'date', 'state', 'outcome', 'order_amount', 'collection_amount', 'reason_id', 'duration_min', 'kind'], { limit: 10, order: 'date desc' })),
    safe(sr(cfg, 'sale.order.line', [['order_id.partner_id', '=', pid], ['order_id.state', 'in', ['sale', 'done']], ['order_id.date_order', '>=', y1 + ' 00:00:00'], ['price_subtotal', '>', 0]], ['product_id', 'product_uom_qty', 'price_subtotal'], { limit: 5000 })),
  ]);
  const p = part[0] || {}, v = visit[0] || null;
  const clean = (n) => String(n || '').replace(/^\s*\[[^\]]*\]\s*/, '').trim();
  const top = new Map(); for (const l of lines) { const k = clean(nm(l.product_id)); const t = top.get(k) || { qty: 0, amt: 0 }; t.qty += n0(l.product_uom_qty); t.amt += n0(l.price_subtotal); top.set(k, t); }
  // the last order's products, shown when this visit has no order of its own
  const lastLines = orders[0] ? await safe(sr(cfg, 'sale.order.line', [['order_id', '=', orders[0].id], ['product_uom_qty', '>', 0]], ['product_id', 'product_uom_qty', 'price_subtotal'], { limit: 200 })) : [];
  let vis = null;
  if (v) {
    const oid = nid(v.order_id);
    const [ol, oos] = await Promise.all([
      oid ? safe(sr(cfg, 'sale.order.line', [['order_id', '=', oid], ['product_uom_qty', '>', 0]], ['product_id', 'product_uom_qty', 'price_subtotal'], { limit: 200 })) : [],
      Array.isArray(v.oos_product_ids) && v.oos_product_ids.length ? safe(call(cfg, 'product.product', 'read', [v.oos_product_ids.slice(0, 60), ['display_name']])) : [],
    ]);
    vis = {
      rep: nm(v.user_id), start: v.date || '', end: v.date_end || '', mins: n0(v.duration_min) || null, state: v.state || '', outcome: v.outcome || '', reason: nm(v.reason_id), order: nm(v.order_id), amount: r0(v.order_amount), collected: r0(v.collection_amount), met: v.met_role || '', distance: v.distance_m === undefined || v.distance_m === false ? null : r0(v.distance_m), flagged: !!v.flagged || !!v.gps_suspicious, source: v.plan_source || '',
      lat: v.latitude || null, lng: v.longitude || null, note: VNOTES.map((f) => v[f]).filter((x) => typeof x === 'string' && x.trim()).join('\n').replace(/<[^>]+>/g, ' ').trim(),
      lines: ol.map((l) => ({ p: clean(nm(l.product_id)), q: n0(l.product_uom_qty), a: r0(l.price_subtotal) })), oos: oos.map((x) => clean(x.display_name)),
    };
  }
  return {
    customer: { name: p.display_name || '', street: p.street || '', city: p.city || '', zone: nm(p.bless_zone_id), cls: p.bless_class ? String(p.bless_class).toUpperCase() : '', type: p.bless_outlet_type || '', phone: p.phone || p.mobile || p.bless_phone2 || '', website: p.website || '', next: p.bless_next_visit || '', lat: p.partner_latitude || null, lng: p.partner_longitude || null, owner: nm(p.user_id) },
    visit: vis,
    orders: orders.map((o) => ({ name: o.name, day: cairoDay(o.date_order), net: r0(o.amount_untaxed), rep: nm(o.user_id), inv: o.invoice_status || '' })),
    invoices: invoices.map((i) => ({ name: i.name, day: i.invoice_date || '', due: i.invoice_date_due || '', total: r0(i.amount_total), left: r0(i.amount_residual), late: !!i.invoice_date_due && i.invoice_date_due < T })),
    visits: visits.filter((x) => x.kind !== 'manager').map((x) => ({ day: cairoDay(x.date), rep: nm(x.user_id), state: x.state, outcome: x.outcome || '', amount: r0(x.order_amount), collected: r0(x.collection_amount), reason: nm(x.reason_id), mins: n0(x.duration_min) || null })),
    lastLines: lastLines.map((l) => ({ p: clean(nm(l.product_id)), q: n0(l.product_uom_qty), a: r0(l.price_subtotal) })),
    top: [...top.entries()].sort((a, b) => b[1].amt - a[1].amt).slice(0, 10).map(([k, t]) => ({ p: k, q: Math.round(t.qty), a: r0(t.amt) })),
    today: T,
  };
}

export function kpiSections(cfg, ctx, { section }) {
  return [section('fkpi', 'Field KPIs', 'fkpi', () => buildKpi(cfg))];
}
