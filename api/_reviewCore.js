/**
 * Sales review, the pure part: shared by the server (api/_review.js) and the page (src/review.js), so every
 * filter recalculates in the browser without asking Odoo again. No imports, no Node or browser APIs.
 *
 * Sales review: the monthly sales meeting, built live from Odoo (replaces the Growth radar tab).
 * Covers the last 12 full months plus the month so far: monthly sales with and without the four big accounts,
 * why the last month moved, customers and products per salesperson, order size against reorder timing,
 * week of the month, the product tree, a forecast per customer for this month, the target by team with
 * the customers to call first, and stock cover.
 * Every rule and threshold is in RULES so it can be changed in one place.
 */

const DAY = 86400000;

export const RULES = {
  months: 12, // full months shown before the current month
  big: /^\s*الحافظ/, // the four Al-Hafez accounts (customer name starts with الحافظ)
  bigLabel: 'the four Al-Hafez accounts',
  ecomCust: /noon|amazon|jumia|نون|امازون|أمازون/i, // online marketplaces (switch on the page, off by default)
  shopTeam: /e-?commerce|online|shopify|website|اون ?لاين/i, // the web shop: end users, not distributors (switch, off by default)
  oldTeam: ['abdelrahman shawky', 'mohamed helal', 'el sayed taha', 'mahmoud reda'], // the old salesperson team
  chance: 0.3, // a customer with at least this chance is "forecast to order"
  decay: 0.8, // each month further back counts 0.8 times the month after it
  prior: 0.5, priorWeight: 0.5, // a gentle starting guess so a brand-new customer is not 0% or 100%
  spendMonths: 4, // typical monthly spend = median of the last 4 months with an order
  winbackDays: 30, winbackOrders: 2,
  backtest: 3, // months used to test the forecast
  planMonths: 6, // team and member shares come from the last 6 full months
  sizes: [0, 1000, 2500, 5000, 10000, 30000],
  sizeLabels: ['Under 1K', '1K–2.5K', '2.5K–5K', '5K–10K', '10K–30K', '30K and more'],
  waits: [7, 14, 30, 60, 90],
  waitLabels: ['0–7 days', '8–14', '15–30', '31–60', '61–90', 'Over 90', 'None yet'],
  vat: 0.14, // Odoo list prices include VAT
};

/* ---------- small helpers ---------- */
const n0 = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : 0);
const dnum = (s) => Math.round(Date.parse(String(s).slice(0, 10) + 'T00:00:00Z') / DAY);
const mkey = (d) => String(d).slice(0, 7);
const addM = (k, n) => { const [y, m] = k.split('-').map(Number), t = new Date(Date.UTC(y, m - 1 + n, 1)); return t.toISOString().slice(0, 7); };
const dim = (k) => { const [y, m] = k.split('-').map(Number); return new Date(Date.UTC(y, m, 0)).getUTCDate(); };
const qOf = (k) => { const [y, m] = k.split('-').map(Number); return `Q${Math.ceil(m / 3)} ${y}`; };
const median = (a) => { if (!a.length) return 0; const s = [...a].sort((x, y) => x - y), h = s.length >> 1; return s.length % 2 ? s[h] : (s[h - 1] + s[h]) / 2; };
const sum = (a, f) => a.reduce((x, v) => x + (f ? f(v) : v), 0);
const mostOf = (arr) => { const m = new Map(); for (const v of arr) if (v) m.set(v, (m.get(v) || 0) + 1); let best = '', n = -1; for (const [k, c] of m) if (c > n) { best = k; n = c; } return best; };
const r2 = (v) => Math.round(v * 100) / 100;
const weekOf = (d) => Math.min(3, Math.floor((Number(String(d).slice(8, 10)) - 1) / 7));
export const short = (name) => String(name || '').replace(/^\s*\[[^\]]*\]\s*/, '').replace(/^BLESS\s+/i, '').replace(/\s+/g, ' ').trim();

/** Product group from the product code (F-101 shampoo, F-104 leave-in cream ...), then from the name. */
export function groupOf(name) {
  const s = String(name || ''), code = ((s.match(/^\s*\[([^\]]+)\]/) || [])[1] || '').replace(/\s/g, '').toUpperCase(), x = s.toLowerCase();
  const byCode = [[/^F-101/, 'Shampoo'], [/^F-102/, 'Conditioner'], [/^F-103/, 'Leave-in conditioner'], [/^F-104/, 'Leave-in cream'], [/^F-105/, 'Hair gel'], [/^F-106/, 'Oils'], [/^F-107/, 'Shower gel'],
    [/^F-20101/, 'Satin bonnets'], [/^F-2010[23]/, 'Satin pillowcases'], [/^F-20104/, 'Satin scrunchies'], [/^F-202/, 'Brush, comb and other'], [/^F-3/, 'Oils']];
  // Offers, bundles and kits are their own group, whatever products they contain.
  if (/\boffer\b|\bbundle\b|\bkit\b|buy\s*1\s*get\s*1|\bfree gift\b|عرض|باقة|بوكس/i.test(s)) return 'Offers and bundles';
  for (const [re, g] of byCode) if (re.test(code)) return g;
  if (/shower\s*gel|شاور/.test(x)) return 'Shower gel';
  if (/leave.?in.*cream|defining cream|كريم/.test(x)) return 'Leave-in cream';
  if (/leave.?in/.test(x)) return 'Leave-in conditioner';
  if (/conditioner|بلسم/.test(x)) return 'Conditioner';
  if (/shampoo|شامبو/.test(x)) return 'Shampoo';
  if (/\bgel\b|جل/.test(x)) return 'Hair gel';
  if (/bonnet/.test(x)) return 'Satin bonnets';
  if (/pillow/.test(x)) return 'Satin pillowcases';
  if (/scrunch/.test(x)) return 'Satin scrunchies';
  if (/brush|comb|مشط|فرشا/.test(x)) return 'Brush, comb and other';
  if (/oil|زيت/.test(x)) return 'Oils';
  return 'Other';
}

/* ---------- the analysis ---------- */
export const CH_DIST = 0, CH_SHOP = 1, CH_MARKET = 2;
export const chanOf = (cust, team) => (RULES.ecomCust.test(cust || '') ? CH_MARKET : RULES.shopTeam.test(team || '') ? CH_SHOP : CH_DIST);

/**
 * raw (sent by the server, compact):
 *   { today, months:[13 month keys], custs:[name], reps:[name], teams:[name], prods:[name],
 *     orders:[[ci, 'YYYY-MM-DD', ri, ti, net, inv(0 none|1 to invoice|2 invoiced), name]],
 *     lines:[[ci, ri, ti, mi, pi, qty, value]]  (order lines added up per customer, salesperson, team, month, product),
 *     targets:[[rep, monthly]] }
 * opts: { from, to (month keys), only:[month keys] (optional hand-picked months), shop, market, big (include each), custs:[names] or null, rep, team }
 */
export function analyse(raw, opts = {}) {
  const R = RULES, T = String(raw.today).slice(0, 10), cur = mkey(T), allM = raw.months, aIdx = new Map(allM.map((k, i) => [k, i]));
  const from = opts.from && aIdx.has(opts.from) ? opts.from : allM[0], to = opts.to && aIdx.has(opts.to) && opts.to >= from ? opts.to : cur;
  const only = opts.only && opts.only.length ? new Set(opts.only) : null; // a hand-picked set of months (may skip months)
  const months = allM.filter((k) => k >= from && k <= to && (!only || only.has(k))), full = months.filter((k) => k !== cur), inFrame = new Set(months);
  const isOld = (rep) => R.oldTeam.includes(String(rep || '').trim().toLowerCase());
  const pickC = opts.custs && opts.custs.length ? new Set(opts.custs) : null;
  const keepCh = (ch) => ch === CH_DIST || (ch === CH_SHOP && opts.shop) || (ch === CH_MARKET && opts.market);
  const pass = (cust, rep, team, ch, big) => keepCh(ch) && (opts.big !== false || !big) && (!pickC || pickC.has(cust)) && (!opts.rep || rep === opts.rep) && (!opts.team || team === opts.team);
  const C = raw.custs, RP = raw.reps, TM = raw.teams, PR = raw.prods;
  const bigC = C.map((c) => R.big.test(c));
  const allO = raw.orders.map((r, id) => { const cust = C[r[0]], team = TM[r[3]] || '', ch = chanOf(cust, team); return { id, ci: r[0], cust, d: r[1], m: mkey(r[1]), rep: RP[r[2]] || 'No salesperson', team, net: r[4], inv: r[5] === 2 ? 'invoiced' : r[5] === 1 ? 'to invoice' : 'no', name: r[6], ch, big: bigC[r[0]] }; })
    .filter((o) => o.net > 0 && o.d <= T && aIdx.has(o.m));
  const left = { shop: 0, market: 0 }; for (const o of allO) if (inFrame.has(o.m) && !keepCh(o.ch)) left[o.ch === CH_SHOP ? 'shop' : 'market'] += o.net;
  const OF = allO.filter((o) => pass(o.cust, o.rep, o.team, o.ch, o.big)); // every filter except the time frame
  const O = OF.filter((o) => inFrame.has(o.m));
  const LF = raw.lines.map((r) => { const cust = C[r[0]], rep = RP[r[1]] || 'No salesperson', team = TM[r[2]] || '', ch = chanOf(cust, team), prod = PR[r[4]]; return { cust, rep, team, ch, big: bigC[r[0]], m: allM[r[3]], prod, p: short(prod), g: groupOf(prod), qty: r[5], v: r[6] }; })
    .filter((l) => l.qty > 0 && l.v > 0 && l.m && pass(l.cust, l.rep, l.team, l.ch, l.big));
  const L = LF.filter((l) => inFrame.has(l.m));

  // one order per customer per day
  const dayRows = (os) => { const m = new Map(); for (const o of os) { const k = o.cust + '|' + o.d, x = m.get(k) || { cust: o.cust, d: o.d, n: dnum(o.d), m: o.m, amt: 0, big: o.big, top: 0, rep: '', team: '' }; x.amt += o.net; if (o.net > x.top) { x.top = o.net; x.rep = o.rep; x.team = o.team; } m.set(k, x); } return [...m.values()].sort((a, b) => a.n - b.n); };
  const DF = dayRows(OF), D = DF.filter((x) => inFrame.has(x.m));

  // ---- customers in the time frame
  const custNames = [...new Set(O.map((o) => o.cust))], cIdx = new Map(custNames.map((c, i) => [c, i])), mIdx = new Map(months.map((k, i) => [k, i]));
  const byCustO = new Map(); for (const o of O) { const a = byCustO.get(o.cust) || []; a.push(o); byCustO.set(o.cust, a); }
  const byCustD = new Map(); for (const x of D) { const a = byCustD.get(x.cust) || []; a.push(x); byCustD.set(x.cust, a); }
  const customers = custNames.map((c) => {
    const os = byCustO.get(c) || [], ds = byCustD.get(c) || [], s = months.map(() => 0), o = months.map(() => 0);
    for (const x of ds) { const i = mIdx.get(x.m); s[i] += x.amt; o[i] += 1; }
    const rep = mostOf(os.map((x) => x.rep));
    return { c, big: R.big.test(c), rep, team: mostOf(os.map((x) => x.team)) || 'No team', old: isOld(rep), s: s.map(r2), o, tot: r2(sum(s)), n: ds.length, last: ds.length ? ds[ds.length - 1].d : '' };
  });

  // ---- order size against the wait for the next order (the wait can look past the time frame)
  const qList = [...new Set(months.map(qOf))], sizeRows = [], perCust = new Map();
  for (const x of DF) { const a = perCust.get(x.cust) || []; a.push(x); perCust.set(x.cust, a); }
  for (const [c, ds] of perCust) ds.forEach((x, i) => {
    if (!inFrame.has(x.m)) return;
    const nx = ds[i + 1], wait = nx ? nx.n - x.n : null;
    let si = 0; for (let k = R.sizes.length - 1; k >= 0; k--) if (x.amt >= R.sizes[k]) { si = k; break; }
    sizeRows.push([si, qList.indexOf(qOf(x.m)), wait, cIdx.get(c), x.big ? 1 : 0]);
  });

  // ---- headline, monthly, products, salespeople, weeks
  const monthly = months.map((k) => { const os = O.filter((o) => o.m === k), ds = D.filter((x) => x.m === k); return { k, sales: r2(sum(os, (o) => o.net)), big: r2(sum(os.filter((o) => o.big), (o) => o.net)), orders: ds.length, clients: new Set(ds.map((x) => x.cust)).size }; });
  const sales = sum(O, (o) => o.net), byCust = new Map(); for (const o of O) byCust.set(o.cust, (byCust.get(o.cust) || 0) + o.net);
  const topC = [...byCust.entries()].sort((a, b) => b[1] - a[1]);
  const kpi = { sales: r2(sales), fullSales: r2(sum(O.filter((o) => o.m !== cur), (o) => o.net)), orders: D.length, customers: byCust.size, avg: D.length ? r2(sales / D.length) : 0,
    big: r2(sum(O.filter((o) => o.big), (o) => o.net)), top10: r2(sum(topC.slice(0, 10), (x) => x[1])), topCust: topC[0] ? { c: topC[0][0], v: r2(topC[0][1]) } : null, products: new Set(L.map((l) => l.p)).size };

  // why the last full month of the time frame moved (the month before may be outside the frame)
  const fullAll = allM.filter((k) => k !== cur && k <= to), B = fullAll[fullAll.length - 1] || months[months.length - 1], A = allM[aIdx.get(B) - 1] || B;
  const mOf = (k) => { const os = OF.filter((o) => o.m === k), ds = DF.filter((x) => x.m === k); return { k, sales: r2(sum(os, (o) => o.net)), big: r2(sum(os.filter((o) => o.big), (o) => o.net)), orders: ds.length, clients: new Set(ds.map((x) => x.cust)).size }; };
  const gm = (k) => { const m = new Map(); for (const l of LF) if (l.m === k) m.set(l.g, (m.get(l.g) || 0) + l.v); return m; };
  const gA = gm(A), gB = gm(B), groupsCh = [...new Set([...gA.keys(), ...gB.keys()])].map((g) => ({ g, a: r2(gA.get(g) || 0), b: r2(gB.get(g) || 0) })).sort((x, y) => Math.abs(y.b - y.a) - Math.abs(x.b - x.a));
  const wk = (k) => [0, 1, 2, 3].map((w) => { const os = OF.filter((o) => o.m === k && weekOf(o.d) === w); return { big: r2(sum(os.filter((o) => o.big), (o) => o.net)), rest: r2(sum(os.filter((o) => !o.big), (o) => o.net)) }; });
  const cm = (k) => { const m = new Map(); for (const o of OF) if (o.m === k) m.set(o.cust, (m.get(o.cust) || 0) + o.net); return m; };
  const cA = cm(A), cB = cm(B), movers = [...new Set([...cA.keys(), ...cB.keys()])].map((c) => ({ c, a: r2(cA.get(c) || 0), b: r2(cB.get(c) || 0), big: R.big.test(c) }));
  const change = { a: A, b: B, ma: mOf(A), mb: mOf(B), weeksA: wk(A), weeksB: wk(B), groups: groupsCh.slice(0, 12),
    down: movers.filter((x) => x.b < x.a).sort((x, y) => (x.b - x.a) - (y.b - y.a)).slice(0, 8), up: movers.filter((x) => x.b > x.a).sort((x, y) => (y.b - y.a) - (x.b - x.a)).slice(0, 8) };

  const curQ = qOf(cur), repNames = [...new Set(O.map((o) => o.rep))];
  const reps = repNames.map((rep) => {
    const os = O.filter((o) => o.rep === rep), ds = D.filter((x) => x.rep === rep);
    const clients = months.map((k) => new Set(os.filter((o) => o.m === k).map((o) => o.cust)).size);
    const Sq = qList.map((q) => new Set(os.filter((o) => qOf(o.m) === q).map((o) => o.cust))), first = new Map();
    for (const o of [...os].sort((a, b) => (a.d < b.d ? -1 : 1))) if (!first.has(o.cust)) first.set(o.cust, qOf(o.m));
    const quarters = qList.map((q, i) => { const s = Sq[i], nw = [...s].filter((c) => first.get(c) === q).length; return { q, new: nw, repeat: s.size - nw, lost: i ? [...Sq[i - 1]].filter((c) => !s.has(c)).length : null }; });
    const qi = qList.length - 1, lostNow = qi > 0 ? [...Sq[qi - 1]].filter((c) => !Sq[qi].has(c)) : [];
    const lostList = lostNow.map((c) => { const co = os.filter((o) => o.cust === c); return { c, last: co.reduce((a, o) => (o.d > a ? o.d : a), ''), v: r2(sum(co, (o) => o.net)) }; }).sort((a, b) => b.v - a.v).slice(0, 10);
    const top10 = [...os].sort((a, b) => b.net - a.net).slice(0, 10).map((o) => ({ name: o.name, c: o.cust, d: o.d, v: r2(o.net), inv: o.inv }));
    const pm = new Map(); for (const l of L) if (l.rep === rep) { const x = pm.get(l.p) || { p: l.p, g: l.g, u: 0, v: 0, by: new Map() }; x.u += l.qty; x.v += l.v; const b = x.by.get(l.cust) || { c: l.cust, u: 0, v: 0 }; b.u += l.qty; b.v += l.v; x.by.set(l.cust, b); pm.set(l.p, x); }
    const prods = [...pm.values()].sort((a, b) => b.v - a.v);
    return { rep, old: isOld(rep), sales: r2(sum(os, (o) => o.net)), orders: os.length, invoiced: os.filter((o) => o.inv === 'invoiced').length, orderDays: ds.length, customers: new Set(os.map((o) => o.cust)).size,
      clients, quarters, lostList, top10, prodTotal: r2(sum(prods, (x) => x.v)), nProducts: prods.length, prods: prods.map((x) => ({ p: x.p, g: x.g, u: Math.round(x.u), v: r2(x.v), by: [...x.by.values()].sort((m, n) => n.v - m.v).map((d) => ({ c: d.c, u: Math.round(d.u), v: r2(d.v) })) })) };
  }).sort((a, b) => b.sales - a.sales);

  const gmap = new Map();
  for (const l of L) { const g = gmap.get(l.g) || { g: l.g, u: 0, v: 0, p: new Map() }; g.u += l.qty; g.v += l.v; const p = g.p.get(l.p) || { p: l.p, u: 0, v: 0 }; p.u += l.qty; p.v += l.v; g.p.set(l.p, p); gmap.set(l.g, g); }
  const tree = [...gmap.values()].map((g) => ({ g: g.g, u: Math.round(g.u), v: r2(g.v), prods: [...g.p.values()].sort((a, b) => b.v - a.v).map((p) => ({ p: p.p, u: Math.round(p.u), v: r2(p.v) })) })).sort((a, b) => b.v - a.v);

  // products used, not used and stopped (the catalogue = everything sold to the included channels in the whole period)
  const catM = new Map();
  for (const r of raw.lines) { const cust = C[r[0]], ch = chanOf(cust, TM[r[2]] || ''); if (!keepCh(ch) || !(r[6] > 0)) continue; const prod = PR[r[4]], x = catM.get(prod) || { p: short(prod), g: groupOf(prod), v: 0, buyers: new Set() }; x.v += r[6]; x.buyers.add(r[0]); catM.set(prod, x); }
  const usedSet = new Set(L.map((l) => l.prod));
  const notUsed = [...catM.entries()].filter(([prod]) => !usedSet.has(prod)).map(([, x]) => ({ p: x.p, g: x.g, v: r2(x.v), buyers: x.buyers.size })).sort((a2, b2) => b2.v - a2.v);
  const toI = aIdx.get(to), recent = new Set(allM.slice(Math.max(0, toI - 2), toI + 1)), earlier = new Map(), recentSet = new Set();
  for (const l of LF) { const i = aIdx.get(l.m); if (i > toI) continue; if (recent.has(l.m)) recentSet.add(l.prod); else { const x = earlier.get(l.prod) || { p: l.p, g: l.g, v: 0, u: 0, last: '' }; x.v += l.v; x.u += l.qty; if (l.m > x.last) x.last = l.m; earlier.set(l.prod, x); } }
  const stopped = [...earlier.entries()].filter(([prod]) => !recentSet.has(prod)).map(([, x]) => ({ p: x.p, g: x.g, v: r2(x.v), u: Math.round(x.u), last: x.last })).sort((a2, b2) => b2.v - a2.v);
  const catList = [...catM.values()].map((x) => ({ p: x.p, g: x.g, v: r2(x.v), buyers: x.buyers.size })).sort((a2, b2) => b2.v - a2.v);
  const prodUse = { catalog: catM.size, used: usedSet.size, notUsed, stopped, recent: [...recent], catList };

  const weeks = months.map((k) => ({ k, w: [0, 1, 2, 3].map((w) => { const ds = D.filter((x) => x.m === k && weekOf(x.d) === w); const len = w < 3 ? 7 : dim(k) - 21; return { orders: ds.length, sales: r2(sum(ds, (x) => x.amt)), days: k === cur ? Math.max(0, Math.min(len, Number(T.slice(8, 10)) - w * 7)) : len }; }) }));

  // ---- forecast for the current month: whole history, every filter except the time frame; old team left out
  const F = allM.length - 1, fcust = new Map();
  for (const x of DF) { const c = fcust.get(x.cust) || { c: x.cust, big: x.big, ms: allM.map(() => 0), od: [], os: [] }; c.ms[aIdx.get(x.m)] += x.amt; c.od.push(x); fcust.set(x.cust, c); }
  for (const o of OF) { const c = fcust.get(o.cust); if (c) c.os.push(o); }
  for (const c of fcust.values()) { c.rep = mostOf(c.os.map((o) => o.rep)); c.team = mostOf(c.os.map((o) => o.team)) || 'No team'; c.last = c.od.length ? c.od[c.od.length - 1].d : ''; c.n = c.od.length; }
  const chanceAt = (c, idx) => {
    let f0 = -1; for (let k = 0; k < idx; k++) if (c.ms[k] > 0) { f0 = k; break; }
    if (f0 < 0) return null;
    let a = 0, w = 0; for (let k = f0 + 1; k < idx; k++) { const wt = Math.pow(R.decay, idx - 1 - k); w += wt; if (c.ms[k] > 0) a += wt; }
    return (a + R.prior * R.priorWeight) / (w + R.priorWeight);
  };
  const spendAt = (c, idx) => median(c.ms.slice(0, idx).filter((v) => v > 0).slice(-R.spendMonths));
  const pool = [...fcust.values()].filter((c) => !isOld(c.rep));
  const fc = pool.map((c) => { const p = chanceAt(c, F); if (p === null) return null; const spend = spendAt(c, F); return { c: c.c, big: c.big, rep: c.rep, team: c.team, p: r2(p), spend: r2(spend), exp: r2(p * spend), will: p >= R.chance, mtd: r2(c.ms[F]), last: c.last, n: c.n, since: dnum(T) - dnum(c.last || T), s: c.ms.map(r2) }; }).filter(Boolean);
  const backtest = [];
  for (let b = 1; b <= R.backtest; b++) {
    const idx = F - b; if (idx < 2) break;
    let ok = 0, n = 0, pred = 0, act = 0, hit = 0;
    for (const c of pool) { const p = chanceAt(c, idx); if (p === null) continue; const yes = p >= R.chance, did = c.ms[idx] > 0; n++; if (yes === did) ok++; if (yes) pred++; if (did) act++; if (yes && did) hit++; }
    backtest.push({ k: allM[idx], acc: n ? r2((ok / n) * 100) : null, n, pred, act, hit });
  }
  const forecast = { month: cur, months: allM, mTot: allM.map((k, i) => r2(sum(pool, (c) => c.ms[i]))), list: fc.sort((a, b) => b.exp - a.exp), backtest, will: fc.filter((x) => x.will).length,
    worth: r2(sum(fc.filter((x) => x.will), (x) => x.spend)), expected: r2(sum(fc, (x) => x.exp)), already: fc.filter((x) => x.mtd > 0).length, alreadyV: r2(sum(fc, (x) => x.mtd)),
    left: [...new Set([...fcust.values()].filter((c) => isOld(c.rep)).map((c) => c.rep))] };

  // ---- target by team (last 6 full months, every filter except the time frame)
  const planM = new Set(allM.filter((k) => k !== cur).slice(-R.planMonths)), teams = new Map();
  for (const o of OF) if (planM.has(o.m)) {
    const c = fcust.get(o.cust); if (!c) continue;
    const t = teams.get(c.team) || { team: c.team, sales: 0, members: new Map(), oldSales: 0 };
    t.sales += o.net; if (isOld(o.rep)) t.oldSales += o.net; else t.members.set(o.rep, (t.members.get(o.rep) || 0) + o.net); teams.set(c.team, t);
  }
  const fcByTeam = new Map(); for (const x of fc) { const a = fcByTeam.get(x.team) || []; a.push(x); fcByTeam.set(x.team, a); }
  const plan = [...teams.values()].map((t) => {
    const list = fcByTeam.get(t.team) || [], mem = [...t.members.entries()].sort((a, b) => b[1] - a[1]), mTot = sum(mem, (x) => x[1]);
    return { team: t.team, sales: r2(t.sales), oldSales: r2(t.oldSales), expected: r2(sum(list, (x) => x.exp)),
      members: mem.map(([rep, v]) => ({ rep, v: r2(v), share: mTot ? r2(v / mTot) : 0, exp: r2(sum(list.filter((x) => x.rep === rep), (x) => x.exp)) })),
      protect: list.filter((x) => x.will).sort((a, b) => b.exp - a.exp).slice(0, 40),
      winback: list.filter((x) => !x.will && x.n >= R.winbackOrders && x.since >= R.winbackDays).sort((a, b) => b.spend - a.spend).slice(0, 40) };
  }).filter((t) => t.sales > 0).sort((a, b) => b.sales - a.sales);
  let target = 0; for (const [rep, v] of raw.targets || []) if (!isOld(rep) && (!opts.rep || rep === opts.rep)) target += n0(v);

  // ---- this month so far (every filter except the time frame)
  const dayN = Number(T.slice(8, 10)), lf = allM[F - 1];
  const pace = { k: cur, mtd: r2(sum(OF.filter((o) => o.m === cur), (o) => o.net)), lastSame: r2(sum(OF.filter((o) => o.m === lf && Number(o.d.slice(8, 10)) <= dayN), (o) => o.net)),
    lastFull: r2(sum(OF.filter((o) => o.m === lf), (o) => o.net)), day: dayN, dim: dim(cur), orders: DF.filter((x) => x.m === cur).length };

  return { today: T, months, allMonths: allM, cur, full, quarters: qList, from, to, left: { shop: r2(left.shop), market: r2(left.market) },
    rules: { chance: R.chance, bigLabel: R.bigLabel, sizeLabels: R.sizeLabels, waitLabels: R.waitLabels, waits: R.waits, winbackDays: R.winbackDays, oldTeam: R.oldTeam },
    core: { kpi, monthly, change, reps, tree, weeks, prodUse }, customers, sizeRows, forecast, plan, target: r2(target), pace };
}

/** Customers, salespeople and teams the filters can offer (from the whole period). */
export function filterLists(raw) {
  const C = raw.custs, TM = raw.teams, RP = raw.reps, seen = raw.custs.map(() => ({ v: 0, ch: CH_DIST })), reps = new Map(), teams = new Map();
  for (const r of raw.orders) { if (!(r[4] > 0)) continue; const ch = chanOf(C[r[0]], TM[r[3]]), s = seen[r[0]]; s.v += r[4]; s.ch = ch; const rep = RP[r[2]] || 'No salesperson', tm = TM[r[3]] || ''; reps.set(rep, (reps.get(rep) || 0) + r[4]); if (tm) teams.set(tm, (teams.get(tm) || 0) + r[4]); }
  return { custs: C.map((c, i) => ({ c, v: seen[i].v, ch: seen[i].ch, big: RULES.big.test(c) })).filter((x) => x.v > 0).sort((a, b) => b.v - a.v),
    reps: [...reps.entries()].sort((a, b) => b[1] - a[1]).map((x) => x[0]), teams: [...teams.entries()].sort((a, b) => b[1] - a[1]).map((x) => x[0]) };
}
