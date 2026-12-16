import { db } from './_lib.js';
import { call, sr, nm, nid, fieldsOf } from './_odoo.js';

/* Sales plan & KPIs (Odoo › Sales › Sales plan).
   BLESS's monthly sales policy (the December 2026 briefing: 15M EGP, the channel split, each person's target, the KPIs,
   the pay ladder and the customer slabs) kept as an editable plan per month (table sales_policy, Super Admin only),
   measured against Odoo: each channel, each salesperson, each district (BLESS zone) and each distributor and pharmacy.
   Sales = confirmed orders before VAT, by the order's salesperson, in Cairo days. Read only on Odoo. */

const TZ = process.env.DASHBOARD_TZ || 'Africa/Cairo';
const DAY = 86400000;
const n0 = (v) => (typeof v === 'number' && isFinite(v) ? v : Number(v) || 0);
const SYSTEM = /^(odoobot|__system__|public user|administrator|no salesperson)$/i;
const cairoDay = (utc) => { if (!utc) return ''; const ms = Date.parse(String(utc).replace(' ', 'T') + (String(utc).length > 10 ? 'Z' : 'T00:00:00Z')); return isFinite(ms) ? new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(ms)) : ''; };
const todayC = () => new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
const mAdd = (m, k) => new Date(Date.UTC(+m.slice(0, 4), +m.slice(5, 7) - 1 + k, 1)).toISOString().slice(0, 7);
const addD = (d, k) => new Date(Date.parse(d + 'T00:00:00Z') + k * DAY).toISOString().slice(0, 10);
const monthEnd = (m) => new Date(Date.UTC(+m.slice(0, 4), +m.slice(5, 7), 0)).toISOString().slice(0, 10);
const workDays = (a, b) => { let n = 0; for (let d = a; d <= b; d = addD(d, 1)) if (new Date(d + 'T00:00:00Z').getUTCDay() !== 5) n++; return n; };
const low = (s) => String(s || '').toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, ' ').trim();

/** The plan from the December 2026 sales briefing (Bless_Sales_Policy__Targets.pdf). */
export const DEFAULT_POLICY = {
  total: 15000000,
  channels: [
    { key: 'ka', name: 'Key accounts', target: 7500000, match: 'key' },
    { key: 'ground', name: 'On-ground', target: 4500000, match: 'on ?ground|field' },
    { key: 'tele', name: 'Telesales', target: 2500000, match: 'tele' },
    { key: 'ecom', name: 'E-commerce', target: 500000, match: 'shopify|e-?commerce|noon|amazon|online|web' },
  ],
  people: [
    { name: 'Mariam', channel: 'ground', target: 2500000, odoo: '' },
    { name: 'Mina', channel: 'ground', target: 1250000, odoo: '' },
    { name: 'Mahmoud Ismail', channel: 'ground', target: 750000, odoo: '' },
    { name: 'Eriny', channel: 'tele', target: 1600000, odoo: '' },
    { name: 'Miranda', channel: 'tele', target: 900000, odoo: '' },
  ],
  kpi: { visits: 300, newPct: 5, unique: 30, kpi1: 3000, kpi2: 3000, kpi2Count: 26, kpi2From: 60, commission: 1, quarter: 1, quarterAt: 80 }, // KPI2: kpi2Count different customers ordered, from kpi2From % of target
  pay: [
    { from: 0, salary: 75, kpi1: false, commission: false },
    { from: 60, salary: 100, kpi1: false, commission: false },
    { from: 70, salary: 100, kpi1: true, commission: false },
    { from: 80, salary: 100, kpi1: true, commission: true },
  ],
  trader: [
    { from: 0, base: 30, extra: 0, bonus: 0 },
    { from: 40000, base: 30, extra: 3, bonus: 1 },
    { from: 80000, base: 30, extra: 3, bonus: 2 },
    { from: 120000, base: 30, extra: 3, bonus: 3 },
    { from: 160000, base: 30, extra: 3, bonus: 4 },
  ],
  pharmacy: [
    { from: 0, base: 20, extra: 0, bonus: 3 },
    { from: 1000, base: 20, extra: 10, bonus: 3 },
    { from: 3000, base: 20, extra: 15, bonus: 3 },
  ],
  offers: [
    { name: 'Star 1', price: 100 }, { name: 'Star 2', price: 100 }, { name: 'Star 3', price: 100 }, { name: 'Mini Me', price: 100 },
    { name: 'Shea', price: 100 }, { name: 'Activator', price: 100 }, { name: 'Argan', price: 100 }, { name: 'Shower & Go (6 offers)', price: 130 },
  ],
  districts: {},
  bonusItems: {},
};

/* ---------- storage ---------- */
let ready;
function ensure() {
  if (!ready) { ready = db()`CREATE TABLE IF NOT EXISTS sales_policy (month DATE PRIMARY KEY, data JSONB NOT NULL, updated_at BIGINT, updated_by TEXT)`; ready.catch(() => { ready = null; }); }
  return ready;
}
/** The plan of a month: its own, else the latest earlier one (copied), else the briefing's. */
export async function loadPolicy(m) {
  try {
    await ensure();
    const r = await db()`SELECT to_char(month, 'YYYY-MM') AS m, data, updated_at, updated_by FROM sales_policy WHERE month <= ${m + '-01'} ORDER BY month DESC LIMIT 1`;
    if (r[0]) return { policy: clean(r[0].data), from: r[0].m, own: r[0].m === m, updatedAt: Number(r[0].updated_at) || null, updatedBy: r[0].updated_by || '' };
  } catch (e) { /* no database: the briefing */ }
  return { policy: clean(DEFAULT_POLICY), from: '', own: false, updatedAt: null, updatedBy: '' };
}
const num = (v, d = 0, max = 1e10) => { const x = Number(v); return isFinite(x) && x >= 0 ? Math.min(max, x) : d; };
const txt = (v, n = 80) => String(v ?? '').trim().slice(0, n);
/** Keeps only what the page edits, with numbers as numbers. */
export function clean(p) {
  const d = DEFAULT_POLICY; p = p && typeof p === 'object' ? p : {};
  const arr = (a, def) => (Array.isArray(a) && a.length ? a : def).slice(0, 60);
  const channels = arr(p.channels, d.channels).map((c, i) => ({ key: txt(c.key, 20) || 'c' + i, name: txt(c.name, 40) || 'Channel ' + (i + 1), target: num(c.target), match: txt(c.match, 120) }));
  const keys = new Set(channels.map((c) => c.key));
  const people = (Array.isArray(p.people) ? p.people : d.people).slice(0, 60).map((x) => ({ name: txt(x.name, 60), channel: keys.has(x.channel) ? x.channel : channels[0].key, target: num(x.target), odoo: txt(x.odoo, 120) })).filter((x) => x.name);
  const k = { ...d.kpi, ...(p.kpi || {}) }; const kpi = {}; for (const key of Object.keys(d.kpi)) kpi[key] = num(k[key], d.kpi[key], 1e7);
  const ladder = (a, def, f) => arr(a, def).map(f).sort((x, y) => x.from - y.from);
  const pay = ladder(p.pay, d.pay, (x) => ({ from: num(x.from, 0, 1000), salary: num(x.salary, 100, 1000), kpi1: !!x.kpi1, commission: !!x.commission }));
  const slab = (x) => ({ from: num(x.from), base: num(x.base, 0, 100), extra: num(x.extra, 0, 100), bonus: num(x.bonus, 0, 100) });
  const districts = {}; for (const [z, v] of Object.entries(p.districts || {}).slice(0, 300)) if (v !== null && v !== '' && isFinite(Number(v))) districts[txt(z, 80)] = num(v);
  return {
    total: num(p.total, d.total), channels, people, kpi, pay,
    trader: ladder(p.trader, d.trader, slab), pharmacy: ladder(p.pharmacy, d.pharmacy, slab),
    offers: arr(p.offers, d.offers).map((o) => ({ name: txt(o.name, 60), price: num(o.price) })).filter((o) => o.name),
    districts, bonusItems: Object.fromEntries(Object.entries(p.bonusItems || {}).slice(0, 2000).filter(([k]) => /^(o\d+|c[a-z0-9]+)$/.test(k)).map(([k, v]) => [k, !!v])),
  };
}
export async function savePolicy(m, data, by) {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(String(m || ''))) throw new Error('Pick a month.');
  await ensure();
  const p = clean(data);
  await db()`INSERT INTO sales_policy (month, data, updated_at, updated_by) VALUES (${m + '-01'}, ${JSON.stringify(p)}::jsonb, ${Date.now()}, ${by || ''}) ON CONFLICT (month) DO UPDATE SET data = EXCLUDED.data, updated_at = EXCLUDED.updated_at, updated_by = EXCLUDED.updated_by`;
  return p;
}

/* ---------- pure analysis ---------- */
export const slabOf = (ladder, v) => { let s = null; for (const x of ladder) if (v >= x.from) s = x; return s; };
export const nextSlab = (ladder, v) => ladder.find((x) => x.from > v) || null;
export const payAt = (pol, pct) => slabOf(pol.pay, pct) || pol.pay[0];

/** Odoo name for each person in the plan: the one chosen, else the salesperson whose name starts with the same words. */
export function matchPeople(people, names, sales) {
  const used = new Set(), out = new Map();
  const cands = [...names].filter((n) => n && !SYSTEM.test(n));
  for (const p of people) if (p.odoo && cands.includes(p.odoo)) { out.set(p.name, p.odoo); used.add(p.odoo); }
  for (const p of people) {
    if (out.has(p.name)) continue;
    const w = low(p.name).split(' ').filter(Boolean); if (!w.length) continue;
    const hit = cands.filter((n) => !used.has(n)).filter((n) => { const nw = low(n).split(' '); return w.every((x, i) => (i === 0 ? nw[0] === x : nw.includes(x))); })
      .sort((a, b) => (sales.get(b) || 0) - (sales.get(a) || 0))[0];
    if (hit) { out.set(p.name, hit); used.add(hit); }
  }
  return out;
}

export function analysePolicy({ month, today, policy: pol, orders, prior, visits, partners, zones, chanName, firstBefore }) {
  const mStart = month + '-01', mEnd = monthEnd(month), cur = today.slice(0, 7);
  const state = month < cur ? 'past' : month > cur ? 'future' : 'now';
  const upto = state === 'now' ? today : state === 'past' ? mEnd : addD(mStart, -1);
  const wdAll = workDays(mStart, mEnd), wdDone = state === 'future' ? 0 : workDays(mStart, upto), wdLeft = wdAll - wdDone;
  const P = new Map(partners.map((p) => [p.id, p]));
  const zoneName = new Map(zones.map((z) => [z.id, z.name])), zoneRep = new Map(zones.map((z) => [z.id, nm(z.user_id)]));
  const rx = pol.channels.map((c) => { let r = null; try { r = c.match ? new RegExp(c.match, 'i') : null; } catch (e) { r = null; } return { key: c.key, r }; });
  const chanOf = (o) => { const n = o.bless_channel ? 'online ' + o.bless_channel : chanName.get(o.channel) || ''; const hit = rx.find((x) => x.r && x.r.test(n)); return hit ? hit.key : ''; };
  const pace = (v) => (state === 'now' && wdDone ? v + (v / wdDone) * wdLeft : v);

  // this month's orders
  const mine = orders.filter((o) => o.day >= mStart && o.day <= mEnd);
  const byRep = new Map(), byChan = new Map(), byZone = new Map(), byCust = new Map();
  const g = (m, k, f) => { if (!m.has(k)) m.set(k, f()); return m.get(k); };
  for (const o of mine) {
    const v = n0(o.amount_untaxed), ch = chanOf(o);
    const r = g(byRep, o.rep, () => ({ sales: 0, orders: 0, cust: new Set(), newC: new Set(), byCh: {} })); r.sales += v; r.orders++; r.cust.add(o.partner); r.byCh[ch] = (r.byCh[ch] || 0) + v;
    if (!firstBefore.has(o.partner)) r.newC.add(o.partner);
    const c = g(byChan, ch, () => ({ sales: 0, orders: 0 })); c.sales += v; c.orders++;
    const zid = o.zone || nid(P.get(o.partner)?.bless_zone_id);
    if (zid) { const z = g(byZone, zid, () => ({ sales: 0, orders: 0, cust: new Set(), reps: {} })); z.sales += v; z.orders++; z.cust.add(o.partner); z.reps[o.rep] = (z.reps[o.rep] || 0) + v; }
    const cu = g(byCust, o.partner, () => ({ net: 0, gross: 0, orders: [], rep: o.rep, reps: {} })); cu.net += v; cu.gross += n0(o.gross); cu.orders.push(n0(o.gross)); cu.reps[o.rep] = (cu.reps[o.rep] || 0) + v;
  }
  const total = mine.reduce((a, o) => a + n0(o.amount_untaxed), 0);
  const salesBy = new Map([...byRep.entries()].map(([k, v]) => [k, v.sales]));

  // the rep's customer data: customers in his zones and anyone he sold to in the 12 months before
  const data = new Map(); const add = (rep, cid) => { if (!rep || SYSTEM.test(rep)) return; if (!data.has(rep)) data.set(rep, new Set()); data.get(rep).add(cid); };
  for (const p of partners) { const r = zoneRep.get(nid(p.bless_zone_id)); if (r) add(r, p.id); }
  for (const o of prior) add(o.rep, o.partner);

  // visits: done, by the rep; proven = the shop's page link + its phone + the visit's location
  const V = new Map();
  for (const v of visits) {
    const rep = v.rep; if (!V.has(rep)) V.set(rep, { all: 0, proven: 0, noLink: 0, noPhone: 0, noLoc: 0, shops: new Set() });
    const x = V.get(rep), p = P.get(v.partner) || {}; x.all++; x.shops.add(v.partner);
    const link = !!String(p.website || '').trim(), phone = !!String(p.phone || p.mobile || p.bless_phone2 || '').trim(), loc = !!(v.lat || v.lng) && !v.flagged && !v.suspicious;
    if (link && phone && loc) x.proven++; if (!link) x.noLink++; if (!phone) x.noPhone++; if (!loc) x.noLoc++;
  }

  const names = new Set([...byRep.keys(), ...data.keys(), ...V.keys()]);
  const match = matchPeople(pol.people, names, salesBy);
  const K = pol.kpi;
  const people = pol.people.map((p) => {
    const odoo = match.get(p.name) || '', r = byRep.get(odoo) || { sales: 0, orders: 0, cust: new Set(), newC: new Set(), byCh: {} };
    const ch = pol.channels.find((c) => c.key === p.channel) || pol.channels[0];
    const pct = p.target ? (r.sales / p.target) * 100 : 0, fc = pace(r.sales), fcPct = p.target ? (fc / p.target) * 100 : 0;
    const vis = V.get(odoo) || { all: 0, proven: 0, noLink: 0, noPhone: 0, noLoc: 0, shops: new Set() };
    const base = (data.get(odoo) || new Set()).size, newGoal = Math.ceil((base * K.newPct) / 100), visitsApply = p.channel === 'ground' || /ground|field/i.test(ch.name);
    const earn = (pc, sales) => { const l = payAt(pol, pc); const unique = r.cust.size >= K.kpi2Count && pc >= K.kpi2From; return { from: l.from, salary: l.salary, kpi1: l.kpi1 ? K.kpi1 : 0, commission: l.commission ? Math.round((sales * K.commission) / 100) : 0, kpi2: unique ? K.kpi2 : 0 }; };
    const nextLvl = pol.pay.find((l) => l.from > pct);
    return {
      name: p.name, odoo, channel: ch.key, channelName: ch.name, target: p.target, sales: Math.round(r.sales), orders: r.orders, pct, forecast: Math.round(fc), fcPct,
      left: Math.max(0, Math.round(p.target - r.sales)), perDay: wdLeft ? Math.round(Math.max(0, p.target - r.sales) / wdLeft) : 0,
      unique: r.cust.size, newCust: r.newC.size, base, newGoal,
      visits: visitsApply ? { goal: K.visits, all: vis.all, proven: vis.proven, shops: vis.shops.size, noLink: vis.noLink, noPhone: vis.noPhone, noLoc: vis.noLoc, perDay: wdAll ? Math.round((K.visits / wdAll) * 10) / 10 : 0 } : null,
      payNow: earn(pct, r.sales), payAtPace: earn(fcPct, fc),
      next: nextLvl ? { from: nextLvl.from, need: Math.max(0, Math.round((nextLvl.from / 100) * p.target - r.sales)) } : null,
      other: Object.entries(r.byCh).filter(([k]) => k !== p.channel).map(([k, v]) => ({ channel: (pol.channels.find((c) => c.key === k) || {}).name || 'Other', sales: Math.round(v) })),
    };
  });
  const inPlan = new Set(people.map((p) => p.odoo).filter(Boolean));
  const outside = [...byRep.entries()].filter(([n]) => n && !inPlan.has(n) && !SYSTEM.test(n)).map(([n, r]) => ({ name: n, sales: Math.round(r.sales), orders: r.orders })).sort((a, b) => b.sales - a.sales);

  const channels = pol.channels.map((c) => { const a = byChan.get(c.key) || { sales: 0, orders: 0 }; const ps = people.filter((p) => p.channel === c.key); return { key: c.key, name: c.name, target: c.target, sales: Math.round(a.sales), orders: a.orders, pct: c.target ? (a.sales / c.target) * 100 : 0, forecast: Math.round(pace(a.sales)), people: ps.length, peopleTarget: ps.reduce((s, p) => s + p.target, 0) }; });
  const unmatched = byChan.get('') ? Math.round(byChan.get('').sales) : 0;

  // districts: BLESS zones. Suggested target = the zone rep's target × the zone's share of that rep's sales over the last 3 months
  const last3 = prior.filter((o) => o.day >= mAdd(month, -3) + '-01' && o.day < mStart);
  const zr = new Map(), rt = new Map();
  for (const o of last3) { const z = o.zone || nid(P.get(o.partner)?.bless_zone_id); if (!z) continue; const k = z + '|' + o.rep; zr.set(k, (zr.get(k) || 0) + n0(o.amount_untaxed)); rt.set(o.rep, (rt.get(o.rep) || 0) + n0(o.amount_untaxed)); }
  const tgtOf = new Map(people.filter((p) => p.odoo).map((p) => [p.odoo, p.target]));
  const custIn = new Map(); for (const p of partners) { const z = nid(p.bless_zone_id); if (z) custIn.set(z, (custIn.get(z) || 0) + 1); }
  const zoneIds = new Set([...zones.map((z) => z.id), ...byZone.keys()]);
  const districts = [...zoneIds].map((id) => {
    const name = zoneName.get(id) || 'Zone ' + id, owner = zoneRep.get(id) || '', a = byZone.get(id) || { sales: 0, orders: 0, cust: new Set(), reps: {} };
    let sug = 0; for (const [rep, t] of tgtOf) { const tot = rt.get(rep) || 0; if (tot && t) sug += (t * (zr.get(id + '|' + rep) || 0)) / tot; }
    if (!sug && owner && tgtOf.get(owner) && !rt.get(owner)) sug = tgtOf.get(owner) / Math.max(1, zones.filter((z) => nm(z.user_id) === owner).length);
    sug = sug >= 100000 ? Math.round(sug / 5000) * 5000 : Math.round(sug / 1000) * 1000;
    const set = pol.districts[name], target = set != null ? set : sug;
    const last = [...zr.entries()].filter(([k]) => k.startsWith(id + '|')).reduce((s, [, v]) => s + v, 0) / 3;
    const person = (people.find((p) => p.odoo === owner) || {}).name || owner;
    return { name, owner: person, target, suggested: sug, edited: set != null, sales: Math.round(a.sales), orders: a.orders, buyers: a.cust.size, customers: custIn.get(id) || 0, avg3: Math.round(last), pct: target ? (a.sales / target) * 100 : 0, forecast: Math.round(pace(a.sales)) };
  }).filter((d) => d.sales || d.target || d.customers).sort((a, b) => b.target - a.target || b.sales - a.sales);

  // customers by slab: distributors (traders) on the monthly purchase ladder, pharmacies per order
  const repName = (o) => (people.find((p) => p.odoo === o) || {}).name || o || '';
  const cat = (p) => p.bless_discount_category || (p.bless_outlet_type === 'distributor' ? 'trader' : p.bless_outlet_type === 'pharmacy' || p.bless_outlet_type === 'chain' ? 'pharmacy' : '');
  const custRows = [...byCust.entries()].map(([cid, c]) => { const p = P.get(cid) || {}; const main = Object.entries(c.reps).sort((a, b) => b[1] - a[1])[0]; return { cid, p, c, rep: repName(main ? main[0] : ''), zone: zoneName.get(nid(p.bless_zone_id)) || '', cat: cat(p) }; });
  // traders who bought in the last 3 months but not yet this month still count: they are the ones to move up
  const seen = new Set(custRows.map((x) => x.cid)), lastAvg = new Map();
  for (const o of last3) lastAvg.set(o.partner, (lastAvg.get(o.partner) || 0) + n0(o.gross) / 3);
  for (const [cid, v] of lastAvg) { const p = P.get(cid); if (!seen.has(cid) && p && cat(p) === 'trader' && v > 0) { const lr = last3.filter((o) => o.partner === cid).pop(); custRows.push({ cid, p, c: { net: 0, gross: 0, orders: [], reps: {} }, rep: repName(lr ? lr.rep : ''), zone: zoneName.get(nid(p.bless_zone_id)) || '', cat: 'trader' }); } }
  const distributors = custRows.filter((x) => x.cat === 'trader').map((x) => {
    const v = x.c.gross, s = slabOf(pol.trader, v), nx = nextSlab(pol.trader, v), avg = Math.round(lastAvg.get(x.cid) || 0);
    return { name: x.p.display_name || 'Customer ' + x.cid, rep: x.rep, zone: x.zone, city: x.p.city || '', purchases: Math.round(v), net: Math.round(x.c.net), orders: x.c.orders.length, avg3: avg, slab: s ? pol.trader.indexOf(s) : 0, bonus: s ? s.bonus : 0, extra: s ? s.extra : 0, next: nx ? { from: nx.from, need: Math.round(nx.from - v), bonus: nx.bonus } : null, bonusEgp: Math.round(v * ((s ? s.bonus : 0) / 100)) };
  }).sort((a, b) => b.purchases - a.purchases || b.avg3 - a.avg3);
  const top = pol.pharmacy[pol.pharmacy.length - 1];
  const pharmacies = custRows.filter((x) => x.cat === 'pharmacy').map((x) => {
    const os = x.c.orders, big = os.filter((v) => v >= top.from).length, best = Math.max(0, ...os), s = slabOf(pol.pharmacy, best);
    return { name: x.p.display_name || 'Customer ' + x.cid, rep: x.rep, zone: x.zone, cls: x.p.bless_class || '', orders: os.length, purchases: Math.round(x.c.gross), avgOrder: os.length ? Math.round(os.reduce((a, b) => a + b, 0) / os.length) : 0, top: big, best: Math.round(best), extra: s ? s.extra : 0 };
  }).sort((a, b) => b.purchases - a.purchases);
  const keyAccounts = custRows.filter((x) => x.cat === 'key_account' || x.cat === 'hyper').map((x) => ({ name: x.p.display_name || 'Customer ' + x.cid, rep: x.rep, type: x.cat === 'hyper' ? 'Hyper market' : 'Key account', sales: Math.round(x.c.net), orders: x.c.orders.length })).sort((a, b) => b.sales - a.sales);

  const slabCount = pol.trader.map((s, i) => ({ i, from: s.from, bonus: s.bonus, n: distributors.filter((d) => d.slab === i && d.purchases > 0).length }));
  const closeUp = distributors.filter((d) => d.next && d.purchases > 0).filter((d) => d.next.need <= Math.max(20000, d.next.from * 0.25)).length;
  const phOrders = pharmacies.reduce((a, p) => a + p.orders, 0), phTop = pharmacies.reduce((a, p) => a + p.top, 0);

  return {
    month, state, today, wdAll, wdDone, wdLeft, total: Math.round(total), target: pol.total, pct: pol.total ? (total / pol.total) * 100 : 0, forecast: Math.round(pace(total)),
    channels, unmatched, people, outside, districts, distributors: distributors.slice(0, 500), pharmacies: pharmacies.slice(0, 500), keyAccounts: keyAccounts.slice(0, 200),
    slabCount, closeUp, phOrders, phTop, odooNames: [...names].filter((n) => n && !SYSTEM.test(n)).sort(),
  };
}

/* ---------- Odoo ---------- */
export async function buildPolicy(cfg, month) {
  const today = todayC(), m = /^\d{4}-(0[1-9]|1[0-2])$/.test(month || '') ? month : today.slice(0, 7);
  const mStart = m + '-01', mEnd = monthEnd(m), from12 = mAdd(m, -12) + '-01';
  const safe = (p) => p.catch(() => []);
  const ld = await loadPolicy(m);
  const sof = await fieldsOf(cfg, 'sale.order').catch(() => new Set());
  const has = (f) => sof.has(f);
  const ofields = ['user_id', 'partner_id', 'date_order', 'amount_untaxed', 'amount_total', ...['bless_channel_id', 'bless_channel', 'bless_zone_id', 'bless_band_id'].filter(has)];
  const [orders, chans, zones, bands] = await Promise.all([
    sr(cfg, 'sale.order', [['state', 'in', ['sale', 'done']], ['date_order', '>=', addD(from12, -1) + ' 00:00:00'], ['date_order', '<=', mEnd + ' 23:59:59']], ofields, { app: 'Sales', limit: 80000 }),
    has('bless_channel_id') ? safe(sr(cfg, 'bless.sales.channel', [['active', 'in', [true, false]]], ['name', 'code'], { limit: 50 })) : [],
    safe(sr(cfg, 'bless.zone', [], ['name', 'user_id'], { limit: 300 })),
    has('bless_band_id') ? safe(sr(cfg, 'bless.discount.band', [['active', 'in', [true, false]]], ['rate'], { limit: 500 })) : [],
  ]);
  const rate = new Map(bands.map((b) => [b.id, n0(b.rate) / (n0(b.rate) > 1 ? 100 : 1)]));
  const rows = orders.map((o) => {
    const r = rate.get(nid(o.bless_band_id)) || 0;
    return { rep: nm(o.user_id), partner: nid(o.partner_id), day: cairoDay(o.date_order), amount_untaxed: o.amount_untaxed, gross: n0(o.amount_total) / (1 - Math.min(0.9, r)), channel: nid(o.bless_channel_id), bless_channel: o.bless_channel || '', zone: nid(o.bless_zone_id) };
  }).filter((o) => o.day && o.day <= mEnd);
  const cur = rows.filter((o) => o.day >= mStart), prior = rows.filter((o) => o.day >= from12 && o.day < mStart);
  const chanName = new Map(chans.map((c) => [c.id, `${c.name || ''} ${c.code || ''}`.trim()]));

  // first order ever: customers of this month who ordered before it
  const buyers = [...new Set(cur.map((o) => o.partner).filter(Boolean))];
  const firstBefore = new Set(prior.map((o) => o.partner));
  const unknown = buyers.filter((id) => !firstBefore.has(id));
  for (let i = 0; i < unknown.length; i += 500) {
    const got = await safe(sr(cfg, 'sale.order', [['state', 'in', ['sale', 'done']], ['partner_id', 'in', unknown.slice(i, i + 500)], ['date_order', '<', addD(from12, -1) + ' 00:00:00']], ['partner_id'], { limit: 5000 }));
    for (const g of got) firstBefore.add(nid(g.partner_id));
  }

  let visits = [];
  try {
    visits = (await sr(cfg, 'bless.visit', [['date', '>=', addD(mStart, -1) + ' 00:00:00'], ['date', '<=', mEnd + ' 23:59:59'], ['state', '=', 'done']], ['user_id', 'partner_id', 'date', 'latitude', 'longitude', 'flagged', 'gps_suspicious', 'kind'], { limit: 20000 }))
      .map((v) => ({ rep: nm(v.user_id), partner: nid(v.partner_id), day: cairoDay(v.date), lat: v.latitude, lng: v.longitude, flagged: !!v.flagged, suspicious: !!v.gps_suspicious, kind: v.kind })).filter((v) => v.day >= mStart && v.day <= mEnd && v.kind !== 'manager');
  } catch (e) { visits = []; }

  const pf = await fieldsOf(cfg, 'res.partner').catch(() => new Set());
  const pfields = ['display_name', 'city', ...['phone', 'mobile', 'website', 'bless_phone2', 'bless_zone_id', 'bless_class', 'bless_outlet_type', 'bless_discount_category'].filter((f) => pf.has(f))];
  const ids = [...new Set([...rows.map((o) => o.partner), ...visits.map((v) => v.partner)].filter(Boolean))];
  const partners = [];
  for (let i = 0; i < ids.length; i += 2000) partners.push(...(await safe(call(cfg, 'res.partner', 'read', [ids.slice(i, i + 2000), pfields]))));
  if (pf.has('bless_zone_id')) { const seen = new Set(ids); const zoned = await safe(sr(cfg, 'res.partner', [['bless_zone_id', '!=', false]], ['bless_zone_id'], { limit: 30000 })); for (const z of zoned) if (!seen.has(z.id)) partners.push(z); }

  const out = analysePolicy({ month: m, today, policy: ld.policy, orders: cur, prior, visits, partners, zones, chanName, firstBefore });
  return { ...out, policy: ld.policy, savedFrom: ld.from, own: ld.own, updatedAt: ld.updatedAt, updatedBy: ld.updatedBy, months: Array.from({ length: 7 }, (_, i) => mAdd(today.slice(0, 7), i - 4)) };
}

export function policySections(cfg, ctx, { section }) {
  return [section('policy', 'Sales plan & KPIs', 'policy', () => buildPolicy(cfg, ctx.pm))];
}

/* ---------- Price list (Odoo › Sales › Price list) ---------- */
/** The bonus items of the December policy: shower gels, hair gels, shea and argan leave-in cream 180 ml, shea and argan
    leave-in cream sachets 35 ml, shampoo sachets 10 ml. Offers, kits and bundles are never bonus items. */
export function isBonusDefault(name, line) {
  const x = String(name || '').toUpperCase();
  if (line === 'Offers and bundles' || /OFFER|\bKIT\b|\+|BUNDLE/.test(x)) return false;
  if (/SHOWER GEL/.test(x)) return true;
  if (/HAIR GEL/.test(x)) return true;
  if (/LEAVE IN CREAM/.test(x) && /SHEA|ARGAN/.test(x) && /\b180 ?ML/.test(x) && /JAR/.test(x)) return true;
  if (/LEAVE IN CREAM/.test(x) && /SHEA|ARGAN/.test(x) && /\b35 ?ML/.test(x)) return true;
  if (/SHAMPOO/.test(x) && /\b10 ?ML/.test(x)) return true;
  return false;
}
export async function buildPrices(month, catalogItems) {
  const today = todayC(), m = /^\d{4}-(0[1-9]|1[0-2])$/.test(month || '') ? month : today.slice(0, 7);
  const [ld, cat] = await Promise.all([loadPolicy(m), catalogItems()]);
  const pol = ld.policy;
  const items = cat.items.filter((i) => !i.hidden).map((i) => {
    const set = pol.bonusItems[i.key], auto = isBonusDefault(i.name, i.line);
    return { key: i.key, name: i.name, code: i.code, barcode: i.barcode, price: i.price, line: i.line, bonus: set === undefined ? auto : set, bonusAuto: auto, offer: i.line === 'Offers and bundles' };
  }).sort((a, b) => a.name.localeCompare(b.name));
  return { month: m, items, policy: pol, own: ld.own, savedFrom: ld.from, currency: cat.od.currency || '', warn: cat.od.warn || '', months: Array.from({ length: 7 }, (_, i) => mAdd(today.slice(0, 7), i - 4)) };
}
