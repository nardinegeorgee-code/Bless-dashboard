/**
 * Sales review: the monthly sales meeting, built live from Odoo (replaces the Growth radar tab).
 * Covers the last 12 full months plus the month so far: monthly sales with and without the four big accounts,
 * why the last month moved, customers and products per salesperson, order size against reorder timing,
 * week of the month, the product tree, a forecast per customer for this month, the target by team with
 * the customers to call first, and stock cover.
 * Every rule and threshold is in RULES so it can be changed in one place.
 */
import { call, sr, nm, nid, fieldsOf } from './_odoo.js';
import { loadTargets } from './_targets.js';

const DAY = 86400000;

export const RULES = {
  months: 12, // full months shown before the current month
  big: /^\s*الحافظ/, // the four Al-Hafez accounts (customer name starts with الحافظ)
  bigLabel: 'the four Al-Hafez accounts',
  ecomCust: /noon|amazon|jumia|نون|امازون|أمازون/i, // online marketplaces, left out of the whole review
  ecomTeam: /e-?commerce|online|shopify|website|اون ?لاين/i, // web shop orders are end users, not distributors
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
    [/^F-20101/, 'Satin bonnets'], [/^F-2010[23]/, 'Satin pillowcases'], [/^F-20104/, 'Satin scrunchies'], [/^F-202/, 'Brush, comb and other'], [/^F-3/, 'Offers and oils']];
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
  if (/oil|offer|زيت|عرض/.test(x)) return 'Offers and oils';
  return 'Other';
}

/* ---------- the analysis (pure, so it can be tested without Odoo) ---------- */
/**
 * orders: [{id, name, d:'YYYY-MM-DD', cust, rep, team, net, inv:'invoiced'|'to invoice'|'no'}]
 * lines:  [{oid, prod, qty, v}]   stock: [{prod, qty, list, cost}] or null   targets: Map(rep -> monthly) or null
 */
export function analyse({ orders, lines, today, targets, stock }) {
  const R = RULES, T = String(today).slice(0, 10), cur = mkey(T), full = [];
  for (let i = R.months; i >= 1; i--) full.push(addM(cur, -i));
  const months = [...full, cur], mIdx = new Map(months.map((k, i) => [k, i])), start = months[0] + '-01';
  const isOld = (rep) => R.oldTeam.includes(String(rep || '').trim().toLowerCase());
  const all = orders.filter((o) => o.net > 0 && o.d >= start && o.d <= T).map((o) => ({ ...o, m: mkey(o.d), ecom: R.ecomCust.test(o.cust) || R.ecomTeam.test(o.team || ''), big: R.big.test(o.cust), old: isOld(o.rep) }));
  const O = all.filter((o) => !o.ecom), ecomSales = sum(all.filter((o) => o.ecom), (o) => o.net);
  const byId = new Map(O.map((o) => [o.id, o]));
  const Lall = lines.filter((l) => l.qty > 0 && l.v > 0 && l.prod);
  const L = Lall.filter((l) => byId.has(l.oid)).map((l) => { const o = byId.get(l.oid); return { ...l, o, g: groupOf(l.prod), p: short(l.prod) }; });

  // ---- customers (one copy; the page filters the big accounts itself)
  const custNames = [...new Set(O.map((o) => o.cust))];
  const cIdx = new Map(custNames.map((c, i) => [c, i]));
  const days = new Map(); // one order per customer per day
  for (const o of O) {
    const k = o.cust + '|' + o.d, x = days.get(k) || { cust: o.cust, d: o.d, n: dnum(o.d), m: o.m, amt: 0, big: o.big, reps: [], teams: [], top: 0, rep: '' };
    x.amt += o.net; x.reps.push(o.rep); x.teams.push(o.team); if (o.net > x.top) { x.top = o.net; x.rep = o.rep; }
    days.set(k, x);
  }
  const D = [...days.values()].sort((a, b) => a.n - b.n);
  const custs = custNames.map((c) => ({ c, big: R.big.test(c), od: [], orders: [] }));
  for (const x of D) custs[cIdx.get(x.cust)].od.push(x);
  for (const o of O) custs[cIdx.get(o.cust)].orders.push(o);
  for (const c of custs) {
    c.rep = mostOf(c.orders.map((o) => o.rep)); c.team = mostOf(c.orders.map((o) => o.team)) || 'No team';
    c.ms = months.map(() => 0); c.mo = months.map(() => 0);
    for (const x of c.od) { const i = mIdx.get(x.m); c.ms[i] += x.amt; c.mo[i] += 1; }
    c.tot = sum(c.ms); c.n = c.od.length; c.last = c.od.length ? c.od[c.od.length - 1].d : '';
  }
  const customers = custs.map((c) => ({ c: c.c, big: c.big, rep: c.rep, team: c.team, old: isOld(c.rep), s: c.ms.map(r2), o: c.mo, tot: r2(c.tot), n: c.n, last: c.last }));

  // ---- order size against the wait for the next order (one row per order day)
  const qList = [...new Set(months.map(qOf))];
  const sizeRows = [];
  for (const c of custs) c.od.forEach((x, i) => {
    const nx = c.od[i + 1], wait = nx ? nx.n - x.n : null;
    let si = 0; for (let k = R.sizes.length - 1; k >= 0; k--) if (x.amt >= R.sizes[k]) { si = k; break; }
    sizeRows.push([si, qList.indexOf(qOf(x.m)), wait, cIdx.get(c.c), x.big ? 1 : 0, dnum(T) - x.n]);
  });

  // ---- the parts that change with the "without the big accounts" switch
  const core = (ex) => {
    const Ox = ex ? O.filter((o) => !o.big) : O, Lx = ex ? L.filter((l) => !l.o.big) : L, Dx = ex ? D.filter((x) => !x.big) : D;
    const monthly = months.map((k) => { const os = Ox.filter((o) => o.m === k), ds = Dx.filter((x) => x.m === k); return { k, sales: r2(sum(os, (o) => o.net)), big: r2(sum(os.filter((o) => o.big), (o) => o.net)), orders: ds.length, clients: new Set(ds.map((x) => x.cust)).size }; });
    const sales = sum(Ox, (o) => o.net), byCust = new Map(); for (const o of Ox) byCust.set(o.cust, (byCust.get(o.cust) || 0) + o.net);
    const topC = [...byCust.entries()].sort((a, b) => b[1] - a[1]);
    const kpi = { sales: r2(sales), fullSales: r2(sum(Ox.filter((o) => o.m !== cur), (o) => o.net)), orders: Dx.length, customers: byCust.size, avg: Dx.length ? r2(sales / Dx.length) : 0,
      big: r2(sum(Ox.filter((o) => o.big), (o) => o.net)), top10: r2(sum(topC.slice(0, 10), (x) => x[1])), topCust: topC[0] ? { c: topC[0][0], v: r2(topC[0][1]) } : null, products: new Set(Lx.map((l) => l.p)).size };

    // why the last full month moved
    const lf = full[full.length - 1], pf = full[full.length - 2], gm = (k) => { const m = new Map(); for (const l of Lx) if (l.o.m === k) m.set(l.g, (m.get(l.g) || 0) + l.v); return m; };
    const gA = gm(pf), gB = gm(lf), groupsCh = [...new Set([...gA.keys(), ...gB.keys()])].map((g) => ({ g, a: r2(gA.get(g) || 0), b: r2(gB.get(g) || 0) })).sort((x, y) => Math.abs(y.b - y.a) - Math.abs(x.b - x.a));
    const wk = (k) => [0, 1, 2, 3].map((w) => { const os = Ox.filter((o) => o.m === k && weekOf(o.d) === w); return { big: r2(sum(os.filter((o) => o.big), (o) => o.net)), rest: r2(sum(os.filter((o) => !o.big), (o) => o.net)) }; });
    const cm = (k) => { const m = new Map(); for (const o of Ox) if (o.m === k) m.set(o.cust, (m.get(o.cust) || 0) + o.net); return m; };
    const cA = cm(pf), cB = cm(lf), movers = [...new Set([...cA.keys(), ...cB.keys()])].map((c) => ({ c, a: r2(cA.get(c) || 0), b: r2(cB.get(c) || 0), big: R.big.test(c) }));
    const change = { a: pf, b: lf, weeksA: wk(pf), weeksB: wk(lf), groups: groupsCh.slice(0, 12),
      down: movers.filter((x) => x.b < x.a).sort((x, y) => (x.b - x.a) - (y.b - y.a)).slice(0, 8), up: movers.filter((x) => x.b > x.a).sort((x, y) => (y.b - y.a) - (x.b - x.a)).slice(0, 8) };

    // salespeople
    const repNames = [...new Set(Ox.map((o) => o.rep))];
    const curQ = qOf(cur);
    const reps = repNames.map((rep) => {
      const os = Ox.filter((o) => o.rep === rep), ds = Dx.filter((x) => x.rep === rep);
      const clients = months.map((k) => new Set(os.filter((o) => o.m === k).map((o) => o.cust)).size);
      const Sq = qList.map((q) => new Set(os.filter((o) => qOf(o.m) === q).map((o) => o.cust))), first = new Map();
      for (const o of [...os].sort((a, b) => (a.d < b.d ? -1 : 1))) if (!first.has(o.cust)) first.set(o.cust, qOf(o.m));
      const quarters = qList.map((q, i) => { const s = Sq[i], nw = [...s].filter((c) => first.get(c) === q).length; return { q, new: nw, repeat: s.size - nw, lost: i ? [...Sq[i - 1]].filter((c) => !s.has(c)).length : null }; });
      const qi = qList.indexOf(curQ), lostNow = qi > 0 ? [...Sq[qi - 1]].filter((c) => !Sq[qi].has(c)) : [];
      const lostList = lostNow.map((c) => { const co = os.filter((o) => o.cust === c); return { c, last: co.reduce((a, o) => (o.d > a ? o.d : a), ''), v: r2(sum(co, (o) => o.net)) }; }).sort((a, b) => b.v - a.v).slice(0, 10);
      const top10 = [...os].sort((a, b) => b.net - a.net).slice(0, 10).map((o) => ({ name: o.name, c: o.cust, d: o.d, v: r2(o.net), inv: o.inv }));
      const pm = new Map(); for (const l of Lx) if (l.o.rep === rep) { const x = pm.get(l.p) || { p: l.p, g: l.g, u: 0, v: 0 }; x.u += l.qty; x.v += l.v; pm.set(l.p, x); }
      const prods = [...pm.values()].sort((a, b) => b.v - a.v), pTot = sum(prods, (x) => x.v);
      return { rep, old: isOld(rep), sales: r2(sum(os, (o) => o.net)), orders: os.length, invoiced: os.filter((o) => o.inv === 'invoiced').length, orderDays: ds.length, customers: new Set(os.map((o) => o.cust)).size,
        clients, quarters, lostList, top10, prodTotal: r2(pTot), nProducts: prods.length, prods: prods.slice(0, 40).map((x) => ({ p: x.p, g: x.g, u: Math.round(x.u), v: r2(x.v) })) };
    }).sort((a, b) => b.sales - a.sales);

    // product tree
    const gmap = new Map();
    for (const l of Lx) { const g = gmap.get(l.g) || { g: l.g, u: 0, v: 0, p: new Map() }; g.u += l.qty; g.v += l.v; const p = g.p.get(l.p) || { p: l.p, u: 0, v: 0 }; p.u += l.qty; p.v += l.v; g.p.set(l.p, p); gmap.set(l.g, g); }
    const tree = [...gmap.values()].map((g) => ({ g: g.g, u: Math.round(g.u), v: r2(g.v), prods: [...g.p.values()].sort((a, b) => b.v - a.v).map((p) => ({ p: p.p, u: Math.round(p.u), v: r2(p.v) })) })).sort((a, b) => b.v - a.v);

    // week of the month
    const weeks = months.map((k) => ({ k, w: [0, 1, 2, 3].map((w) => { const ds = Dx.filter((x) => x.m === k && weekOf(x.d) === w); const len = w < 3 ? 7 : dim(k) - 21; return { orders: ds.length, sales: r2(sum(ds, (x) => x.amt)), days: k === cur ? Math.max(0, Math.min(len, Number(T.slice(8, 10)) - w * 7)) : len }; }) }));

    return { kpi, monthly, change, reps, tree, weeks };
  };

  // ---- forecast for the current month (old salesperson team and its customers left out)
  const F = months.length - 1;
  const chanceAt = (c, idx) => {
    let first = -1; for (let k = 0; k < idx; k++) if (c.ms[k] > 0) { first = k; break; }
    if (first < 0) return null;
    let a = 0, w = 0; for (let k = first + 1; k < idx; k++) { const wt = Math.pow(R.decay, idx - 1 - k); w += wt; if (c.ms[k] > 0) a += wt; }
    return (a + R.prior * R.priorWeight) / (w + R.priorWeight);
  };
  const spendAt = (c, idx) => median(c.ms.slice(0, idx).filter((v) => v > 0).slice(-R.spendMonths));
  const pool = custs.filter((c) => !isOld(c.rep));
  const fc = pool.map((c) => { const p = chanceAt(c, F); if (p === null) return null; const spend = spendAt(c, F); return { ci: cIdx.get(c.c), rep: c.rep, team: c.team, big: c.big, p: r2(p), spend: r2(spend), exp: r2(p * spend), will: p >= R.chance, mtd: r2(c.ms[F]), last: c.last, n: c.n, since: dnum(T) - dnum(c.last || T) }; }).filter(Boolean);
  const backtest = [];
  for (let b = 1; b <= R.backtest; b++) {
    const idx = F - b; if (idx < 2) break;
    let ok = 0, n = 0, pred = 0, act = 0, hit = 0;
    for (const c of pool) { const p = chanceAt(c, idx); if (p === null) continue; const yes = p >= R.chance, did = c.ms[idx] > 0; n++; if (yes === did) ok++; if (yes) pred++; if (did) act++; if (yes && did) hit++; }
    backtest.push({ k: months[idx], acc: n ? r2((ok / n) * 100) : null, n, pred, act, hit });
  }
  const forecast = { month: cur, list: fc.sort((a, b) => b.exp - a.exp), backtest, will: fc.filter((x) => x.will).length, worth: r2(sum(fc.filter((x) => x.will), (x) => x.spend)), expected: r2(sum(fc, (x) => x.exp)),
    already: fc.filter((x) => x.mtd > 0).length, alreadyV: r2(sum(fc, (x) => x.mtd)), left: [...new Set(custs.filter((c) => isOld(c.rep)).map((c) => c.rep))] };

  // ---- target by team, and who to call
  const planM = full.slice(-R.planMonths), planSet = new Set(planM), teams = new Map();
  for (const o of O) if (planSet.has(o.m)) {
    const c = custs[cIdx.get(o.cust)], t = teams.get(c.team) || { team: c.team, sales: 0, members: new Map(), oldSales: 0 };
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
  let target = 0; if (targets) for (const [rep, v] of targets) if (!isOld(rep)) target += n0(v);

  // ---- this month so far
  const dayN = Number(T.slice(8, 10)), lf = full[full.length - 1];
  const mtd = sum(O.filter((o) => o.m === cur), (o) => o.net), lastSame = sum(O.filter((o) => o.m === lf && Number(o.d.slice(8, 10)) <= dayN), (o) => o.net);
  const pace = { k: cur, mtd: r2(mtd), lastSame: r2(lastSame), lastFull: r2(sum(O.filter((o) => o.m === lf), (o) => o.net)), day: dayN, dim: dim(cur), orders: D.filter((x) => x.m === cur).length };

  // ---- stock cover
  let stockOut = null;
  if (stock && stock.length) {
    const t30 = dnum(T) - 30, t90 = dnum(T) - 90, s30 = sum(all.filter((o) => dnum(o.d) > t30), (o) => o.net), u90 = new Map();
    const allById = new Map(all.map((o) => [o.id, o]));
    for (const l of Lall) { const o = allById.get(l.oid); if (o && dnum(o.d) > t90) { const p = short(l.prod); u90.set(p, (u90.get(p) || 0) + l.qty); } }
    const items = stock.filter((s) => s.qty > 0).map((s) => { const p = short(s.prod), perDay = (u90.get(p) || 0) / 90; return { p, g: groupOf(s.prod), q: Math.round(s.qty), atSale: r2(s.qty * s.list / (1 + R.vat)), atCost: r2(s.qty * s.cost), cover: perDay ? Math.round(s.qty / perDay) : null }; });
    const atSale = sum(items, (x) => x.atSale), byG = new Map(); for (const x of items) byG.set(x.g, (byG.get(x.g) || 0) + x.atSale);
    stockOut = { atSale: r2(atSale), atCost: r2(sum(items, (x) => x.atCost)), units: sum(items, (x) => x.q), items: items.length, sales30: r2(s30), days: s30 ? Math.round((atSale / s30) * 30) : null,
      groups: [...byG.entries()].map(([g, v]) => ({ g, v: r2(v) })).sort((a, b) => b.v - a.v), top: items.sort((a, b) => b.atSale - a.atSale).slice(0, 15), slow: items.filter((x) => x.cover === null || x.cover > 365).sort((a, b) => b.atSale - a.atSale).slice(0, 10) };
  }

  return { today: T, months, cur, full, quarters: qList, rules: { chance: R.chance, bigLabel: R.bigLabel, sizeLabels: R.sizeLabels, waitLabels: R.waitLabels, waits: R.waits, winbackDays: R.winbackDays, oldTeam: R.oldTeam },
    ecomSales: r2(ecomSales), all: core(false), ex: core(true), customers, sizeRows, forecast, plan, target: r2(target), pace, stock: stockOut };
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
  return { ...analyse({ orders, lines, today: T, targets, stock }), notes };
}

export function reviewSections(cfg, ctx, { section }) {
  return [section('review', 'Sales review', 'review', () => buildReview(cfg, ctx.today))];
}
