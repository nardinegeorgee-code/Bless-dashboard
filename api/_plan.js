import { db } from './_lib.js';
import { call, sr, nm, nid } from './_odoo.js';

/* Targets & plan (Odoo › BLESS field › Targets & plan).
   1. Suggests each rep's monthly target for the next 12 months: their recent run rate (last 3 complete months)
      × the month's season index × a growth % chosen on the page. The Super Admin edits and saves the Hub's targets
      (table rep_plan); BLESS's own targets in Odoo (bless.field.target) are shown next to them and never written.
   2. For each rep, what to do this month to reach the target: distributors to move up a discount band, monthly
      levels not reached yet, regular buyers who have not ordered this month, customers to win back, and shops in
      their zones that never ordered. Each action carries an expected value before VAT, so the list shows how much
      of the gap it covers. Read only on Odoo. */

const TZ = process.env.DASHBOARD_TZ || 'Africa/Cairo';
const VAT = 1.14;
const DAY = 86400000;
const n0 = (v) => (typeof v === 'number' && isFinite(v) ? v : 0);
const SYSTEM = /^(odoobot|__system__|public user|administrator|no salesperson)$/i;
const ONLINE = /^(SHOP|ECOM)$/i;
const cairoDay = (utc) => { if (!utc) return ''; const ms = Date.parse(String(utc).replace(' ', 'T') + (String(utc).length > 10 ? 'Z' : 'T00:00:00Z')); return isFinite(ms) ? new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(ms)) : ''; };
const todayC = () => new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
const mAdd = (m, k) => { const d = new Date(Date.UTC(+m.slice(0, 4), +m.slice(5, 7) - 1 + k, 1)); return d.toISOString().slice(0, 7); };
const addD = (d, k) => new Date(Date.parse(d + 'T00:00:00Z') + k * DAY).toISOString().slice(0, 10);
const monthEnd = (m) => new Date(Date.UTC(+m.slice(0, 4), +m.slice(5, 7), 0)).toISOString().slice(0, 10);
const workDays = (a, b) => { let n = 0; for (let d = a; d <= b; d = addD(d, 1)) if (new Date(d + 'T00:00:00Z').getUTCDay() !== 5) n++; return n; };
const median = (a) => { const s = a.filter((x) => x > 0).sort((x, y) => x - y); return s.length ? s[Math.floor(s.length / 2)] : 0; };

let ready;
export function ensurePlan() {
  if (!ready) {
    const q = db();
    ready = q`CREATE TABLE IF NOT EXISTS rep_plan (rep TEXT NOT NULL, month DATE NOT NULL, amount NUMERIC NOT NULL, updated_at BIGINT, updated_by TEXT, PRIMARY KEY (rep, month))`;
    ready.catch(() => { ready = null; });
  }
  return ready;
}
export async function loadPlan(fromMonth, toMonth) {
  await ensurePlan();
  const rows = await db()`SELECT rep, to_char(month, 'YYYY-MM') AS m, amount FROM rep_plan WHERE month >= ${fromMonth + '-01'} AND month <= ${toMonth + '-01'}`;
  const out = {}; for (const r of rows) { (out[r.rep] = out[r.rep] || {})[r.m] = Number(r.amount); }
  return out;
}
/** Save a rep's targets: months = { 'YYYY-MM': amount or null (null removes) }. */
export async function savePlan(rep, months, by) {
  await ensurePlan();
  const q = db(); let n = 0;
  for (const [m, v] of Object.entries(months || {})) {
    if (!/^\d{4}-\d{2}$/.test(m)) continue;
    if (v === null || v === '' || !(Number(v) >= 0)) { await q`DELETE FROM rep_plan WHERE rep = ${rep} AND month = ${m + '-01'}`; continue; }
    await q`INSERT INTO rep_plan (rep, month, amount, updated_at, updated_by) VALUES (${rep}, ${m + '-01'}, ${Math.round(Number(v))}, ${Date.now()}, ${by || ''}) ON CONFLICT (rep, month) DO UPDATE SET amount = EXCLUDED.amount, updated_at = EXCLUDED.updated_at, updated_by = EXCLUDED.updated_by`;
    n++;
  }
  return n;
}
/** The Hub's target for one month, by rep (used by the live tracker when Odoo has no target). */
export async function planMonth(m) { try { const p = await loadPlan(m, m); const out = new Map(); for (const [r, x] of Object.entries(p)) if (x[m]) out.set(r, x[m]); return out; } catch (e) { return new Map(); } }

/** Pure: suggestions and action plans from plain rows (testable without Odoo). */
export function analysePlan({ today, orders, bands, partners, zoneRep, levels, odooTargets, plan }) {
  const curM = today.slice(0, 7), months = Array.from({ length: 12 }, (_, i) => mAdd(curM, i));
  const done = Array.from({ length: 12 }, (_, i) => mAdd(curM, -12 + i)); // the last 12 complete months
  const bandRate = new Map(bands.map((b) => [b.id, n0(b.rate) / (n0(b.rate) > 1 ? 100 : 1)]));
  const byCat = new Map(); for (const b of bands) { if (!byCat.has(b.category)) byCat.set(b.category, []); byCat.get(b.category).push(b); }
  for (const l of byCat.values()) l.sort((a, b) => a.min_total - b.min_total);
  const P = new Map(partners.map((p) => [p.id, p]));

  // per rep per month, per customer per month
  const R = new Map(), C = new Map(), co = new Map();
  for (const o of orders) {
    const m = o.day.slice(0, 7), rep = o.rep, cid = o.partner, net = n0(o.amount_untaxed), rate = bandRate.get(o.band) || 0, gross = n0(o.amount_total) / (1 - Math.min(0.9, rate));
    if (!R.has(rep)) R.set(rep, { months: {}, so: 0, customers: new Set() });
    const r = R.get(rep); r.months[m] = (r.months[m] || 0) + net; if (m === curM) r.so += net; r.customers.add(cid);
    co.set(m, (co.get(m) || 0) + net);
    const k = rep + '|' + cid; if (!C.has(k)) C.set(k, { rep, cid, months: {}, gross: {}, last: '', first: '' });
    const c = C.get(k); c.months[m] = (c.months[m] || 0) + net; c.gross[m] = (c.gross[m] || 0) + gross; if (o.day > c.last) c.last = o.day; if (!c.first || o.day < c.first) c.first = o.day;
  }
  // season index from the company's field sales (needs a full year)
  const have = done.filter((m) => co.get(m) > 0), mean = have.length ? have.reduce((a, m) => a + co.get(m), 0) / have.length : 0;
  const season = {}; for (const m of months) { const last = mAdd(m, -12); season[m] = have.length >= 12 && mean && co.get(last) ? Math.min(1.3, Math.max(0.7, co.get(last) / mean)) : 1; }

  const wdAll = workDays(curM + '-01', monthEnd(curM)), wdDone = workDays(curM + '-01', today), wdLeft = Math.max(0, wdAll - wdDone);
  const firstOrders = []; for (const c of C.values()) if (c.first && c.first.slice(0, 7) >= done[0]) firstOrders.push(c.months[c.first.slice(0, 7)] || 0);
  const medFirst = median(firstOrders);

  const reps = new Set([...R.keys(), ...Object.keys(odooTargets), ...Object.keys(plan)]);
  const people = [...reps].filter((n) => n && !SYSTEM.test(n)).map((name) => {
    const r = R.get(name) || { months: {}, so: 0, customers: new Set() };
    const last3 = done.slice(-3).map((m) => r.months[m] || 0), active = last3.filter((v) => v > 0);
    const base = active.length ? last3.reduce((a, v) => a + v, 0) / 3 : 0;
    const last12 = done.reduce((a, m) => a + (r.months[m] || 0), 0);
    const history = done.map((m) => ({ m, v: r.months[m] || 0 }));
    const target = (plan[name] || {})[curM] ?? odooTargets[name]?.[curM] ?? null;

    // the action plan for this month
    const acts = [];
    const mine = [...C.values()].filter((c) => c.rep === name);
    const lv = new Map(levels.map((l) => [l.partner, l]));
    for (const c of mine) {
      const p = P.get(c.cid) || {}, six = done.slice(-6), act6 = six.filter((m) => c.months[m] > 0);
      const avgNet = act6.length ? act6.reduce((a, m) => a + c.months[m], 0) / act6.length : 0, avgGross = act6.length ? act6.reduce((a, m) => a + c.gross[m], 0) / act6.length : 0;
      const nowNet = c.months[curM] || 0, nowGross = c.gross[curM] || 0, since = c.last ? Math.round((Date.parse(today) - Date.parse(c.last)) / DAY) : 999;
      const cands = [];
      const L = lv.get(c.cid);
      if (L && !L.reached && L.state === 'approved' && L.to_go > 0) { const b = bands.find((x) => x.id === L.band); const rate = bandRate.get(L.band) || 0; cands.push({ kind: 'level', value: (L.to_go * (1 - rate)) / VAT, why: `Chose the level ${b ? b.label + ' from ' + Math.round(b.min_total).toLocaleString('en-US') : ''} this month and needs ${Math.round(L.to_go).toLocaleString('en-US')} EGP more (with VAT, before discount) to reach it${b && b.bonus_pct ? ' and earn a ' + b.bonus_pct + '% bonus' : ''}.`, ask: `${Math.round(L.to_go).toLocaleString('en-US')} EGP (with VAT)` }); }
      const cat = byCat.get(p.bless_discount_category) || [], ref = Math.max(avgGross, nowGross);
      const next = cat.find((b) => b.min_total > ref), cur = [...cat].reverse().find((b) => b.min_total <= ref);
      if (next && avgGross > 0 && ref >= next.min_total * 0.55) {
        const rate = n0(next.rate) / (n0(next.rate) > 1 ? 100 : 1), up = (next.min_total * (1 - rate)) / VAT - Math.max(avgNet, nowNet);
        if (up > 0) cands.push({ kind: 'band', value: up, why: `Buys about ${Math.round(ref).toLocaleString('en-US')} EGP a month (with VAT, before discount)${cur ? ', on ' + cur.label : ''}. From ${Math.round(next.min_total).toLocaleString('en-US')} EGP they get ${next.label}${next.bonus_pct ? ' and a ' + next.bonus_pct + '% bonus' : ''}: one bigger order, or that level for the month.`, ask: `${Math.round(next.min_total).toLocaleString('en-US')} EGP (with VAT)` });
      }
      if (act6.length >= 3 && nowNet < avgNet * 0.5 && since < 75) cands.push({ kind: 'usual', value: avgNet - nowNet, why: `Ordered in ${act6.length} of the last 6 months, about ${Math.round(avgNet).toLocaleString('en-US')} EGP a month; ${nowNet ? 'only ' + Math.round(nowNet).toLocaleString('en-US') + ' so far' : 'nothing yet'} this month.`, ask: `about ${Math.round(avgNet).toLocaleString('en-US')} EGP` });
      if (since >= 60 && since <= 240 && avgNet > 0) cands.push({ kind: 'winback', value: avgNet * 0.5, why: `Last order ${since} days ago; used to buy about ${Math.round(avgNet).toLocaleString('en-US')} EGP a month. Worth a visit to find out why.`, ask: 'a first order back' });
      if (!cands.length) continue;
      const best = cands.sort((a, b) => b.value - a.value)[0];
      acts.push({ ...best, customer: p.display_name || 'Customer ' + c.cid, cls: p.bless_class || '', overdue: p.bless_next_visit && p.bless_next_visit < today ? p.bless_next_visit : '', last: c.last, avg: Math.round(avgNet), now: Math.round(nowNet), also: cands.slice(1).map((x) => x.kind) });
    }
    // shops in their zones that never ordered (a first order is worth about the median first order, one in three succeeds)
    const bought = new Set(mine.map((c) => c.cid));
    const fresh = partners.filter((p) => zoneRep.get(nid(p.bless_zone_id)) === name && !bought.has(p.id)).sort((a, b) => (a.bless_class || 'Z').localeCompare(b.bless_class || 'Z')).slice(0, 8);
    for (const p of fresh) acts.push({ kind: 'new', value: medFirst / 3, customer: p.display_name, cls: p.bless_class || '', overdue: p.bless_next_visit && p.bless_next_visit < today ? p.bless_next_visit : '', why: `In ${name.split(' ')[0]}'s zone and never ordered${p.bless_class ? ' (class ' + p.bless_class + ')' : ''}. A typical first order is about ${Math.round(medFirst).toLocaleString('en-US')} EGP.`, ask: 'a first order', avg: 0, now: 0, also: [] });
    acts.sort((a, b) => b.value - a.value);
    const rate = base && wdAll ? base / wdAll : 0, pace = r.so + rate * wdLeft, gap = target ? Math.max(0, target - r.so) : null;
    let cum = 0; for (const a of acts) { cum += a.value; a.value = Math.round(a.value); a.cum = Math.round(cum); }
    const stretch = Math.round(r.so + rate * wdLeft * 0.6 + acts.slice(0, 12).reduce((s, a) => s + a.value, 0));
    return { name, base: Math.round(base), last12: Math.round(last12), history, customers: r.customers.size, soFar: Math.round(r.so), target, gap: gap === null ? null : Math.round(gap), pace: Math.round(pace), stretch, wdLeft, actions: acts.slice(0, 25), odoo: odooTargets[name] || {}, plan: plan[name] || {} };
  }).filter((p) => p.base || p.target || p.soFar || Object.keys(p.plan).length || Object.keys(p.odoo).length).sort((a, b) => b.last12 - a.last12);
  return { months, curM, season, people, wdAll, wdDone, wdLeft, seasonKnown: have.length >= 12 };
}

export async function buildPlan(cfg) {
  const today = todayC(), curM = today.slice(0, 7), from = mAdd(curM, -15) + '-01 00:00:00';
  const safe = (p) => p.catch(() => []);
  const [orders, bands, chans, zones, levels, tg] = await Promise.all([
    sr(cfg, 'sale.order', [['state', '=', 'sale'], ['user_id', '!=', false], ['date_order', '>=', from]], ['user_id', 'partner_id', 'date_order', 'amount_untaxed', 'amount_total', 'bless_band_id', 'bless_channel_id', 'bless_channel'], { app: 'Sales', limit: 60000 }),
    safe(sr(cfg, 'bless.discount.band', [['active', '=', true]], ['category', 'date_from', 'date_to', 'min_total', 'rate', 'bonus_pct', 'label'], { limit: 200 })),
    safe(sr(cfg, 'bless.sales.channel', [['active', 'in', [true, false]]], ['code'], { limit: 50 })),
    safe(sr(cfg, 'bless.zone', [], ['user_id'], { limit: 300 })),
    safe(sr(cfg, 'bless.discount.level', [['month', '=', curM + '-01']], ['partner_id', 'band_id', 'state', 'month_total', 'reached', 'to_go'], { limit: 3000 })),
    safe(sr(cfg, 'bless.field.target', [['month', '>=', curM + '-01'], ['month', '<=', mAdd(curM, 11) + '-01']], ['user_id', 'month', 'amount'], { limit: 3000 })),
  ]);
  const code = new Map(chans.map((c) => [c.id, c.code || '']));
  const field = orders.filter((o) => !o.bless_channel && !ONLINE.test(code.get(nid(o.bless_channel_id)) || ''));
  const ids = [...new Set(field.map((o) => nid(o.partner_id)))];
  const zoneRep = new Map(zones.map((z) => [z.id, nm(z.user_id)]));
  const parts = await safe(sr(cfg, 'res.partner', ['|', ['id', 'in', ids], ['bless_zone_id', '!=', false]], ['display_name', 'bless_discount_category', 'bless_zone_id', 'bless_class', 'bless_next_visit'], { limit: 20000 }));
  const odooTargets = {}; for (const t of tg) { const n = nm(t.user_id); if (n) (odooTargets[n] = odooTargets[n] || {})[String(t.month).slice(0, 7)] = n0(t.amount); }
  let plan = {}; try { plan = await loadPlan(curM, mAdd(curM, 11)); } catch (e) { /* no database */ }
  const valid = bands.filter((b) => (!b.date_from || b.date_from <= today) && (!b.date_to || b.date_to >= today));
  const out = analysePlan({
    today, plan, odooTargets, zoneRep, partners: parts, bands: valid,
    orders: field.map((o) => ({ rep: nm(o.user_id), partner: nid(o.partner_id), day: cairoDay(o.date_order), amount_untaxed: o.amount_untaxed, amount_total: o.amount_total, band: nid(o.bless_band_id) })).filter((o) => o.day),
    levels: levels.map((l) => ({ partner: nid(l.partner_id), band: nid(l.band_id), state: l.state, reached: !!l.reached, to_go: n0(l.to_go), month_total: n0(l.month_total) })),
  });
  return { ...out, today, bands: valid.map((b) => ({ category: b.category, from: b.min_total, label: b.label, bonus: b.bonus_pct })) };
}

export function planSections(cfg, { section }) {
  return [section('plan', 'Targets & plan', 'plan', () => buildPlan(cfg))];
}
