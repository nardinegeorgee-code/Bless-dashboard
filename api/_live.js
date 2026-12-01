import { call, sr, nm } from './_odoo.js';
import { loadTargets } from './_targets.js';
import { planMonth } from './_plan.js';

/* Live sales tracker: today, this week and this month for every salesperson, read live from Odoo.
   The target is measured on INVOICED before VAT (posted invoices minus credit notes), the same rule as the Salespeople tab.
   Dates are Cairo dates: Odoo stores times in UTC. The week starts on Saturday and Friday is the day off. */

const TZ = process.env.DASHBOARD_TZ || 'Africa/Cairo';
const OFF = [5]; // Friday (0 = Sunday)
const n0 = (v) => (typeof v === 'number' && isFinite(v) ? v : 0);
const DAY = 86400000;
const SYSTEM = /^(odoobot|__system__|public user|administrator|no salesperson)$/i; // not real salespeople: shown as a note, not as a card

/** 'YYYY-MM-DD HH:MM:SS' (UTC from Odoo) -> { day, time, ms } in the dashboard time zone. */
export function local(utc) {
  if (!utc) return null;
  const ms = Date.parse(String(utc).replace(' ', 'T') + (String(utc).length > 10 ? 'Z' : 'T00:00:00Z'));
  if (!isFinite(ms)) return null;
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date(ms)).map((x) => [x.type, x.value]));
  return { day: `${p.year}-${p.month}-${p.day}`, time: `${p.hour}:${p.minute}`, ms };
}
const ymd = (d) => d.toISOString().slice(0, 10);
const addD = (day, k) => ymd(new Date(Date.parse(day + 'T00:00:00Z') + k * DAY));
const dow = (day) => new Date(day + 'T00:00:00Z').getUTCDay();
const work = (day) => !OFF.includes(dow(day));
function workDays(a, b) { let n = 0; for (let d = a; d <= b; d = addD(d, 1)) if (work(d)) n++; return n; }
const monthEnd = (day) => ymd(new Date(Date.UTC(+day.slice(0, 4), +day.slice(5, 7), 0)));

/** The calendar for "now": month to date, week to date, the same point last month. */
export function calendar(nowMs = Date.now(), past = false) {
  if (past) { const t0 = local(new Date(nowMs).toISOString().slice(0, 19).replace('T', ' ')).day; nowMs = Date.parse(t0.slice(0, 8) + '01T00:00:00Z') - 3 * 3600000; } // 23:00 Cairo on the last day of last month: the month is complete
  const today = local(new Date(nowMs).toISOString().slice(0, 19).replace('T', ' ')).day;
  const mStart = today.slice(0, 8) + '01', mEnd = monthEnd(today);
  const wStart = addD(today, -((dow(today) + 1) % 7)); // back to Saturday
  const pm = new Date(Date.UTC(+today.slice(0, 4), +today.slice(5, 7) - 2, 1)), pmStart = ymd(pm), pmEnd = monthEnd(pmStart);
  const pmSame = pmStart.slice(0, 8) + String(Math.min(+today.slice(8, 10), +pmEnd.slice(8, 10))).padStart(2, '0');
  const wdTotal = workDays(mStart, mEnd), wdDone = workDays(mStart, today), wdLeft = Math.max(0, wdTotal - wdDone);
  // Today counts as half done while it is still a working day, so the expected line is fair in the morning.
  const hour = +new Intl.DateTimeFormat('en-GB', { timeZone: TZ, hour: '2-digit', hourCycle: 'h23' }).format(new Date(nowMs));
  const part = work(today) ? Math.min(1, Math.max(0, (hour - 9) / 9)) : 1; // a 9:00 to 18:00 day
  const wdElapsed = Math.max(0, wdDone - (work(today) ? 1 - part : 0));
  return { today, mStart, mEnd, wStart, pmStart, pmEnd, pmSame, wdTotal, wdDone, wdLeft, wdElapsed, expected: wdTotal ? wdElapsed / wdTotal : 0, from: addD(pmStart, -1), past };
}

/** Pure: everything on the page from plain rows, so it can be tested without Odoo. */
export function analyse({ cal, orders, quotes, invoices, targets, who, invWho, history, ext = new Map(), visits = [], measure = 'actual' }) {
  const R = new Map();
  const rep = (name) => {
    if (!R.has(name)) R.set(name, {
      name, target: targets.get(name) || 0,
      today: { orders: 0, sales: 0, quotes: 0, quoteValue: 0, invoiced: 0 }, week: { orders: 0, sales: 0, invoiced: 0 },
      month: { orders: 0, sales: 0, invoiced: 0, credit: 0, invoices: 0, distributors: new Set(), newDistributors: new Set(), days: new Set(), biggest: null },
      prevSame: { invoiced: 0, sales: 0 }, prevMonth: { invoiced: 0 },
      open: { quotes: 0, quoteValue: 0, toInvoice: 0 }, daily: new Map(), last: null, todayList: [], top: new Map(),
    });
    return R.get(name);
  };
  for (const t of targets.keys()) rep(t);
  for (const t of ext.keys()) rep(t);
  const recent = new Set(history.filter((h) => h.day >= addD(cal.today, -90) && h.day <= cal.today).map((h) => h.rep)); // sold in the last 90 days
  for (const n of recent) rep(n);
  const firstSeen = new Map(); // distributor -> first order day in the history window (before this month)
  for (const h of history) { const k = h.rep + '|' + h.customer; if (h.day < cal.mStart && (!firstSeen.has(k) || h.day < firstSeen.get(k))) firstSeen.set(k, h.day); }
  const feed = [];

  for (const o of orders) {
    const r = rep(who(o)), L = o.local, v = n0(o.amount_untaxed); if (!L) continue;
    if (L.day >= cal.mStart && L.day <= cal.today) {
      const m = r.month; m.orders++; m.sales += v; m.distributors.add(o.customer); m.days.add(L.day);
      if (!firstSeen.has(r.name + '|' + o.customer)) m.newDistributors.add(o.customer);
      if (!m.biggest || v > m.biggest.amount) m.biggest = { name: o.name, customer: o.customer, amount: v, day: L.day };
      const g = r.daily.get(L.day) || { sales: 0, invoiced: 0 }; g.sales += v; r.daily.set(L.day, g);
      const t = r.top.get(o.customer) || { name: o.customer, sales: 0, orders: 0 }; t.sales += v; t.orders++; r.top.set(o.customer, t);
      r.open.toInvoice += n0(o.to_invoice);
      if (L.day >= cal.wStart) { r.week.orders++; r.week.sales += v; }
      if (L.day === cal.today) { r.today.orders++; r.today.sales += v; r.todayList.push({ name: o.name, customer: o.customer, amount: v, time: L.time }); }
      if (!r.last || L.ms > r.last.ms) r.last = { ms: L.ms, day: L.day, time: L.time, what: 'order', name: o.name, customer: o.customer, amount: v };
      feed.push({ ms: L.ms, day: L.day, time: L.time, rep: r.name, kind: 'order', name: o.name, customer: o.customer, amount: v });
    } else if (L.day >= cal.pmStart && L.day <= cal.pmSame) r.prevSame.sales += v;
  }
  for (const q of quotes) {
    const r = rep(who(q)), L = q.local, v = n0(q.amount_untaxed); if (!L) continue;
    r.open.quotes++; r.open.quoteValue += v;
    if (L.day === cal.today) { r.today.quotes++; r.today.quoteValue += v; }
    if (L.day >= cal.mStart) {
      feed.push({ ms: L.ms, day: L.day, time: L.time, rep: r.name, kind: 'quote', name: q.name, customer: q.customer, amount: v });
      if (!r.last || L.ms > r.last.ms) r.last = { ms: L.ms, day: L.day, time: L.time, what: 'quotation', name: q.name, customer: q.customer, amount: v };
    }
  }
  for (const i of invoices) {
    const r = rep(invWho(i)), d = i.day, v = n0(i.amount); // amount is signed: credit notes are negative
    if (d >= cal.mStart && d <= cal.today) {
      r.month.invoiced += v; if (v < 0) r.month.credit += -v; else r.month.invoices++;
      const g = r.daily.get(d) || { sales: 0, invoiced: 0 }; g.invoiced += v; r.daily.set(d, g);
      if (d >= cal.wStart) r.week.invoiced += v;
      if (d === cal.today) r.today.invoiced += v;
    } else if (d >= cal.pmStart && d <= cal.pmEnd) { r.prevMonth.invoiced += v; if (d <= cal.pmSame) r.prevSame.invoiced += v; }
  }

  const V = new Map();
  for (const v of visits) {
    if (!v.day || v.day < cal.mStart || v.day > cal.mEnd) continue;
    rep(v.rep); const g = V.get(v.rep) || { done: 0, ordered: 0, mins: 0, timed: 0, flagged: 0, todayDone: 0, todayPlanned: 0, now: null, list: [], reasons: new Map() };
    if (v.state === 'done' || v.state === 'in_progress') {
      if (v.day <= cal.today) { g.done++; if (v.outcome === 'order') g.ordered++; if (v.mins > 0) { g.mins += v.mins; g.timed++; } if (v.flagged) g.flagged++; if (v.reason) g.reasons.set(v.reason, (g.reasons.get(v.reason) || 0) + 1); }
      if (v.day === cal.today) { g.todayDone++; g.list.push(v); }
      if (v.state === 'in_progress' && v.day === cal.today) g.now = v;
    } else if (v.state === 'planned' && v.day === cal.today) { g.todayPlanned++; g.list.push(v); }
    V.set(v.rep, g);
  }
  const days = []; for (let d = cal.mStart; d <= cal.mEnd; d = addD(d, 1)) days.push(d);
  const people = [...R.values()].map((r) => {
    const m = r.month, X = ext.get(r.name), t = X && X.target ? X.target : r.target, exp = cal.expected;
    const sales = X && X.sales !== null ? X.sales : m.sales, actual = X && X.actual !== null ? X.actual : m.invoiced;
    const ach = measure === 'sales' ? sales : actual;
    const pct = t ? (ach / t) * 100 : null, expPct = exp * 100;
    const rate = cal.wdElapsed > 0 ? ach / cal.wdElapsed : 0;
    const projected = cal.wdElapsed > 0.5 ? ach + rate * (cal.wdTotal - cal.wdElapsed) : null;
    const need = t ? Math.max(0, t - ach) : null, perDay = t && cal.wdLeft ? need / cal.wdLeft : null;
    const ratio = t && exp > 0 ? ach / (t * exp) : null;
    const g = V.get(r.name), vt = X ? X.visitTarget : 0, vd = X && X.visitsDone !== null ? X.visitsDone : g ? g.done : 0;
    const vis = g || vt ? { done: vd, target: vt, pct: vt ? (vd / vt) * 100 : null, made: g ? g.done : 0, strike: g && g.done ? (g.ordered / g.done) * 100 : null, avgMin: g && g.timed ? Math.round(g.mins / g.timed) : null, flagged: g ? g.flagged : 0, todayDone: g ? g.todayDone : 0, todayPlanned: g ? g.todayPlanned : 0, now: g && g.now ? { customer: g.now.customer, time: g.now.time } : null, today: g ? g.list.sort((a, b) => (a.time < b.time ? -1 : 1)).map((v) => ({ customer: v.customer, time: v.time, state: v.state, outcome: v.outcome, amount: v.amount, mins: v.mins, flagged: v.flagged })) : [], reasons: g ? [...g.reasons].sort((a, b) => b[1] - a[1]).slice(0, 3) : [] } : null;
    const status = !t ? 'none' : pct >= 100 ? 'hit' : ratio === null ? 'track' : ratio >= 1.05 ? 'ahead' : ratio >= 0.95 ? 'track' : ratio >= 0.8 ? 'behind' : 'risk';
    let cum = 0, cumS = 0; const totInv = [...r.daily.entries()].filter(([d]) => d <= cal.today).reduce((a, [, x]) => a + x.invoiced, 0), k = measure === 'sales' ? 0 : totInv > 0 && actual > 0 ? actual / totInv : 1;
    const curve = days.map((d) => { const g = r.daily.get(d); if (d <= cal.today) { cum += g ? (measure === 'sales' ? g.sales : g.invoiced * k) : 0; cumS += g ? g.sales : 0; } return { day: d, work: work(d), invoiced: d <= cal.today ? cum : null, sales: d <= cal.today ? cumS : null }; });
    const prevRef = measure === 'sales' ? r.prevSame.sales : r.prevSame.invoiced, vsPrev = prevRef ? (((measure === 'sales' ? m.sales : m.invoiced) - prevRef) / Math.abs(prevRef)) * 100 : null;
    return {
      name: r.name, target: t, status, pct, achieved: ach, sales, actual, salesPct: t ? (sales / t) * 100 : null, actualPct: t ? (actual / t) * 100 : null, visits: vis, fromOdoo: !!(X && X.target), expPct, projected, projectedPct: t && projected !== null ? (projected / t) * 100 : null, need, perDay,
      today: r.today, week: r.week, todayList: r.todayList.sort((a, b) => (a.time < b.time ? 1 : -1)),
      month: { orders: m.orders, sales: m.sales, invoiced: m.invoiced, credit: m.credit, invoices: m.invoices, distributors: m.distributors.size, newDistributors: [...m.newDistributors], activeDays: m.days.size, avgOrder: m.orders ? m.sales / m.orders : 0, biggest: m.biggest },
      prevSame: r.prevSame, prevMonth: r.prevMonth, vsPrev, open: r.open, last: r.last,
      idleDays: r.last ? Math.round((Date.parse(cal.today) - Date.parse(r.last.day)) / DAY) : null,
      curve, top: [...r.top.values()].sort((a, b) => b.sales - a.sales).slice(0, 5),
    };
  }).filter((p) => !SYSTEM.test(p.name) && (p.target || (p.visits && (p.visits.made || p.visits.target)) || p.month.orders || p.month.invoiced || p.open.quotes || p.prevMonth.invoiced || recent.has(p.name)));
  const system = [...R.values()].filter((r) => SYSTEM.test(r.name) && (r.month.orders || r.open.quotes)).map((r) => ({ name: r.name, orders: r.month.orders, sales: r.month.sales, quotes: r.open.quotes, quoteValue: r.open.quoteValue }));

  const sum = (f) => people.reduce((a, p) => a + n0(f(p)), 0);
  const team = {
    target: sum((p) => p.target), invoiced: sum((p) => p.achieved), actual: sum((p) => p.actual), salesAll: sum((p) => p.sales), visitsDone: sum((p) => p.visits && p.visits.done), visitTarget: sum((p) => p.visits && p.visits.target), visitsToday: sum((p) => p.visits && p.visits.todayDone), plannedToday: sum((p) => p.visits && p.visits.todayPlanned), onVisitNow: people.filter((p) => p.visits && p.visits.now).length, measure, sales: sum((p) => p.month.sales), orders: sum((p) => p.month.orders),
    todaySales: sum((p) => p.today.sales), todayOrders: sum((p) => p.today.orders), todayQuotes: sum((p) => p.today.quotes), todayInvoiced: sum((p) => p.today.invoiced),
    weekSales: sum((p) => p.week.sales), weekInvoiced: sum((p) => p.week.invoiced), openQuotes: sum((p) => p.open.quotes), openQuoteValue: sum((p) => p.open.quoteValue), toInvoice: sum((p) => p.open.toInvoice),
    prevSameInvoiced: sum((p) => (measure === 'sales' ? p.prevSame.sales : p.prevSame.invoiced)), projected: people.some((p) => p.projected !== null) ? sum((p) => p.projected) : null,
    activeToday: people.filter((p) => p.today.orders || p.today.quotes).length, people: people.length,
  };
  team.pct = team.target ? (team.invoiced / team.target) * 100 : null;
  team.vsPrev = team.prevSameInvoiced ? ((team.invoiced - team.prevSameInvoiced) / Math.abs(team.prevSameInvoiced)) * 100 : null;
  feed.sort((a, b) => b.ms - a.ms);
  return { people, team, feed: feed.slice(0, 40), system };
}

/** Which order fields name the salesperson: Odoo's Salesperson, or a custom Sales Representative field (never an approval or status field). */
async function repFields(cfg) {
  let meta = {}; try { meta = await call(cfg, 'sale.order', 'fields_get', [], { attributes: ['string', 'type', 'relation'] }); } catch (e) { /* user_id */ }
  const f = Object.entries(meta).filter(([k, x]) => ['many2one', 'char', 'selection'].includes(x.type) && x.relation !== 'crm.team' && (k === 'user_id' || (/sales\s*-?\s*(person|rep|man|agent)/i.test(String(x.string)) && !/approv|status|state|stage|confirm|check|manag|leader|customer|partner|current/i.test(String(x.string))))).map(([k]) => k);
  return { fields: f.length ? f : ['user_id'], meta };
}

export async function buildLive(cfg, nowMs = Date.now(), past = false, measure = 'actual') {
  const cal = calendar(nowMs, past), hFrom = addD(cal.mStart, -180);
  let { fields, meta } = await repFields(cfg);
  const bless = !!meta.bless_channel_id; // BLESS's Odoo 20: the rep an order counts for is always the standard Salesperson
  if (bless) fields = ['user_id'];
  const of = ['name', 'partner_id', 'date_order', 'amount_untaxed', 'state', 'create_date', ...fields, ...(meta.untaxed_amount_to_invoice ? ['untaxed_amount_to_invoice'] : [])];
  const [hist, quotes, invs] = await Promise.all([
    sr(cfg, 'sale.order', [['state', 'in', ['sale', 'done']], ['date_order', '>=', hFrom + ' 00:00:00']], of, { app: 'Sales', limit: 40000 }),
    sr(cfg, 'sale.order', [['state', 'in', ['draft', 'sent']], ['create_date', '>=', addD(cal.today, -60) + ' 00:00:00']], of, { app: 'Sales', limit: 5000 }),
    sr(cfg, 'account.move', [['move_type', 'in', ['out_invoice', 'out_refund']], ['state', '=', 'posted'], ['invoice_date', '>=', cal.pmStart]], ['name', 'partner_id', 'invoice_user_id', 'invoice_origin', 'invoice_date', 'amount_untaxed_signed'], { app: 'Accounting', limit: 20000 }).catch(() => []),
  ]);
  const val = (o, f) => { const v = o[f]; return Array.isArray(v) ? nm(v) : typeof v === 'string' ? v.trim() : ''; };
  const all = [...hist, ...quotes], filled = Object.fromEntries(fields.map((f) => [f, all.filter((o) => val(o, f)).length]));
  const order = [...fields].sort((a, b) => (a === 'user_id') - (b === 'user_id') || filled[b] - filled[a]);
  const who = (o) => { for (const f of order) if (val(o, f)) return val(o, f); return 'No salesperson'; };
  const shape = (o, dateField) => ({ ...o, customer: nm(o.partner_id) || 'Unknown', local: local(o[dateField]), to_invoice: n0(o.untaxed_amount_to_invoice) });
  const byName = new Map(hist.map((o) => [o.name, who(o)]));
  const invWho = (i) => { for (const ref of String(i.invoice_origin || '').split(/[,\s]+/)) if (byName.has(ref)) return byName.get(ref); return nm(i.invoice_user_id) || 'No salesperson'; };
  let targets = new Map(); try { targets = await loadTargets(); } catch (e) { /* no database */ }
  try { const pm = await planMonth(cal.mStart.slice(0, 7)); for (const [k, v] of pm) targets.set(k, v); } catch (e) { /* no plan */ } // the Hub's plan (Targets & plan) beats the old flat targets
  // BLESS's own monthly targets and visits (bless.field.target, bless.visit): the same figures as BLESS's «الحوافز» and Visits Desk
  const ext = new Map(); let visits = [], odooTargets = false;
  if (bless) {
    try {
      for (const t of await sr(cfg, 'bless.field.target', [['month', '=', cal.mStart]], ['user_id', 'amount', 'visit_target', 'achieved_sales', 'achieved_actual', 'visits_done'], { limit: 500 })) {
        const n = nm(t.user_id); if (!n) continue; odooTargets = true;
        ext.set(n, { target: n0(t.amount), visitTarget: n0(t.visit_target), sales: typeof t.achieved_sales === 'number' ? t.achieved_sales : null, actual: typeof t.achieved_actual === 'number' ? t.achieved_actual : null, visitsDone: typeof t.visits_done === 'number' ? t.visits_done : null });
      }
    } catch (e) { /* no rights on targets: the Hub's own targets are used */ }
    try {
      const vs = await sr(cfg, 'bless.visit', [['date', '>=', addD(cal.mStart, -1) + ' 00:00:00'], ['date', '<=', cal.mEnd + ' 23:59:59'], ['state', '!=', 'cancelled']], ['user_id', 'state', 'date', 'outcome', 'partner_id', 'duration_min', 'flagged', 'order_amount', 'reason_id'], { limit: 10000 });
      visits = vs.map((v) => { const L = local(v.date); return { rep: nm(v.user_id), state: v.state, day: L ? L.day : '', time: L ? L.time : '', outcome: v.outcome, customer: nm(v.partner_id), mins: n0(v.duration_min), flagged: !!v.flagged, amount: n0(v.order_amount), reason: nm(v.reason_id) }; });
    } catch (e) { /* no rights on visits */ }
  }
  const out = analyse({
    cal, targets: odooTargets ? new Map() : targets, who, invWho, ext, visits, measure,
    orders: hist.map((o) => shape(o, 'date_order')).filter((o) => o.local && o.local.day >= cal.pmStart),
    quotes: quotes.map((o) => shape(o, 'create_date')),
    invoices: invs.map((i) => ({ ...i, day: String(i.invoice_date || ''), amount: n0(i.amount_untaxed_signed) })),
    history: hist.map((o) => { const L = local(o.date_order); return { rep: who(o), customer: nm(o.partner_id) || 'Unknown', day: L ? L.day : '' }; }),
  });
  const used = order.filter((f) => filled[f]).map((f) => (meta[f] ? meta[f].string : f));
  return { ...out, cal, asOf: nowMs, bless, odooTargets, measure, source: used.length ? 'Salesperson read from: ' + used.join(', ') + '.' : '' };
}

export function liveSections(cfg, { section }, past, measure) {
  return [section('live', 'Live sales tracker', 'live', () => buildLive(cfg, Date.now(), past, measure === 'sales' ? 'sales' : 'actual'))];
}
