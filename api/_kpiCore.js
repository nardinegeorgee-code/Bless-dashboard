/**
 * Field KPIs, the pure part: shared by the server (api/_kpi.js) and the page (src/kpi.js), so picking a day,
 * a week or a salesperson recalculates in the browser without asking Odoo again. No imports, no Node or browser APIs.
 *
 * Everything comes from Odoo; nobody types anything:
 *  - the plan = visits planned in Odoo (bless.visit) for a day, with what to push at each customer;
 *  - customers who need a visit but have none planned in the next days;
 *  - weekly and monthly scorecards per salesperson: leading (visits, proven visits, coverage, products carried,
 *    reorders, slabs) and lagging (orders, invoiced against target, cash collected).
 * Every rule and threshold is in KRULES so it can be changed in one place.
 */

export const KRULES = {
  lateX: 1.5, // a customer is Late when the days since the last order pass 1.5 × their usual gap
  dueX: 0.8, // ... and Due from 0.8 × their usual gap
  coreN: 30, // the core range = the 30 products the most customers bought in the last 90 days
  lowPen: 0.3, // under 30% of the core range = "add products"
  closeAbs: 20000, closePct: 0.25, // a trader is close to the next slab when the gap is under 20,000 EGP or 25% of it
  lookAhead: 7, // "needs a visit" looks at the plan for the next 7 working days
  vat: 0.14, // collected money includes VAT; invoiced is before VAT
  caps: { A: 4, B: 2, C: 1 }, // visits a month by class (Odoo's company settings win when set)
  pace: [[1.05, 'Ahead'], [0.95, 'On track'], [0.8, 'Behind']], // else At risk; same as the Live tracker
};

const DAY = 86400000;
const n0 = (v) => (typeof v === 'number' && isFinite(v) ? v : 0);
export const addD = (d, k) => new Date(Date.parse(d + 'T00:00:00Z') + k * DAY).toISOString().slice(0, 10);
const dn = (d) => Math.round(Date.parse(d + 'T00:00:00Z') / DAY);
export const isFri = (d) => new Date(d + 'T00:00:00Z').getUTCDay() === 5;
export const workDays = (a, b) => { let n = 0; for (let d = a; d <= b; d = addD(d, 1)) if (!isFri(d)) n++; return n; };
/** The Saturday that starts the week of d (BLESS's week starts on Saturday). */
export const weekStart = (d) => addD(d, -((new Date(d + 'T00:00:00Z').getUTCDay() + 1) % 7));
export const workDaysFrom = (d, n) => { const out = []; let x = d; while (out.length < n) { if (!isFri(x)) out.push(x); x = addD(x, 1); } return out; };
export const slabIndex = (ladder, v) => { let i = -1; (ladder || []).forEach((x, j) => { if (v >= x.from) i = j; }); return i; };
export const paceOf = (achieved, share) => {
  if (achieved === null || !share) return '';
  if (achieved >= 1) return 'Hit';
  const r = achieved / share; for (const [t, l] of KRULES.pace) if (r >= t) return l; return 'At risk';
};

/**
 * One line per customer with everything the plan needs. Pure; memoised by the page.
 * raw: see buildKpi() in api/_kpi.js.
 */
export function customers(raw) {
  const T = raw.today, ms = raw.mStart, pms = raw.pmStart, caps = { ...KRULES.caps, ...(raw.caps || {}) };
  const coreSet = new Set(raw.core || []), coreN = (raw.core || []).length;
  const C = raw.custs.map((c, i) => ({ i, ...c, invM: 0, netM: 0, grossM: 0, grossPM: 0, ordersM: 0, orderedPM: false, collected: 0, done: 0, provenDone: 0, planned: [], doneDays: [] }));
  for (const [d, , ci, net, gross] of raw.orders) {
    const c = C[ci]; if (!c) continue;
    if (d >= ms) { c.netM += net; c.grossM += gross; c.ordersM++; } else if (d >= pms) { c.grossPM += gross; c.orderedPM = true; }
  }
  for (const [d, , ci, net] of raw.inv) { const c = C[ci]; if (c && d >= ms) c.invM += net; }
  for (const [d, ci, a] of raw.pay) { const c = C[ci]; if (c && d >= ms) c.collected += a; }
  for (const [d, , ci, st, , , loc] of raw.visits) {
    const c = C[ci]; if (!c) continue;
    if (st === 2 && d >= ms && d <= T) { c.done++; c.doneDays.push(d); if (loc && c.proven) c.provenDone++; }
    if (st !== 2 && d >= T) c.planned.push(d);
  }
  for (const c of C) {
    c.cap = caps[c.cls] || 0;
    c.since = c.last ? dn(T) - dn(c.last) : null;
    c.reorder = !c.last ? 'Never ordered' : !c.gap ? 'New rhythm' : c.since > c.gap * KRULES.lateX ? 'Late' : c.since >= c.gap * KRULES.dueX ? 'Due' : 'OK';
    c.dueIn = c.last && c.gap ? Math.round(c.gap - c.since) : null; // days until the usual reorder day (negative = past it)
    // slabs: traders by what they bought this month (with VAT, before discount); pharmacies per order
    c.slab = null;
    if (c.cat === 'trader' && raw.trader && raw.trader.length) {
      const now = slabIndex(raw.trader, c.grossM), prev = slabIndex(raw.trader, c.grossPM), nx = raw.trader[now + 1];
      const gap = nx ? Math.max(0, nx.from - c.grossM) : 0;
      c.slab = { now, prev, next: nx ? now + 1 : null, nextFrom: nx ? nx.from : null, gap, close: !!nx && gap <= Math.max(KRULES.closeAbs, nx.from * KRULES.closePct), up: now > prev && c.grossM > 0, bonusNow: now >= 0 ? raw.trader[now].bonus : 0, bonusNext: nx ? nx.bonus : null };
    }
    c.pen = coreN && c.skus ? c.skus.filter((p) => coreSet.has(p)).length / coreN : null;
    c.pitch = coreN ? (raw.core || []).filter((p) => !(c.skus || []).includes(p)).slice(0, 3) : [];
    c.dueCash = Math.max(0, n0(c.dueMonth));
    c.collectGoal = c.collected + c.dueCash; // what should be collected this month: what came in + what falls due by month end
    c.collectPct = c.collectGoal ? c.collected / c.collectGoal : null;
    c.nextLate = !!(c.next && c.next < T);
    // what to push at this customer, most important first
    const why = [];
    if (n0(c.overdue) > 0) why.push({ k: 'cash', t: 'Collect overdue money', v: c.overdue });
    if (c.reorder === 'Late') why.push({ k: 'late', t: 'Late to reorder', v: c.avg3 || 0 });
    else if (c.reorder === 'Due') why.push({ k: 'due', t: 'Reorder due now', v: c.avg3 || 0 });
    if (c.slab && c.slab.close && c.slab.gap > 0) why.push({ k: 'slab', t: 'Close to the next slab', v: c.slab.gap });
    if (c.pen !== null && c.skus && c.skus.length && c.pen < KRULES.lowPen) why.push({ k: 'range', t: 'Carries few of our products', v: 0 });
    if (c.reorder === 'Never ordered') why.push({ k: 'first', t: 'No order yet: get the first one', v: 0 });
    if (c.dueCash > 0 && !(n0(c.overdue) > 0)) why.push({ k: 'cashdue', t: 'Money falls due this month', v: c.dueCash });
    c.why = why;
    c.focus = why[0] ? why[0].t : 'Keep in touch';
  }
  return C;
}

const repOk = (rep, r) => rep === null || rep === undefined || rep === '' || r === +rep;

/** The plan of one day: every visit planned in Odoo, with the customer's situation and what to push. */
export function planOf(raw, C, day, rep) {
  const rows = [];
  for (const [d, r, ci, st, ord, amt, , vid] of raw.visits) {
    if (d !== day || !repOk(rep, r)) continue;
    const c = C[ci]; if (!c) continue;
    const warn = [];
    if (c.cap && c.done >= c.cap && st !== 2) warn.push('Already visited ' + c.done + ' times this month (class ' + c.cls + ' needs ' + c.cap + ')');
    if (!c.why.length && st !== 2) warn.push('Nothing urgent here: is this the best use of the visit?');
    if (!c.proven) warn.push('Shop page link or phone missing in Odoo: the visit will not count as proven');
    rows.push({ rep: r, c, st, ord: !!ord, amt, warn, vid });
  }
  rows.sort((a, b) => a.rep - b.rep || (b.c.why[0] ? 1 : 0) - (a.c.why[0] ? 1 : 0) || n0(b.c.overdue) + n0(b.c.avg3) - (n0(a.c.overdue) + n0(a.c.avg3)));
  return rows;
}

/** Customers who need a visit (late reorder, overdue money, next-visit date passed, close to a slab) with none planned soon. */
export function missing(raw, C, rep) {
  const days = workDaysFrom(raw.today, KRULES.lookAhead), last = days[days.length - 1];
  return C.filter((c) => repOk(rep, c.rep) && (c.reorder === 'Late' || c.reorder === 'Due' || n0(c.overdue) > 0 || c.nextLate || (c.slab && c.slab.close && c.slab.gap > 0)))
    .filter((c) => !c.planned.some((d) => d <= last))
    .map((c) => ({ c, value: n0(c.overdue) + (c.reorder === 'Late' || c.reorder === 'Due' ? n0(c.avg3) : 0) + (c.slab && c.slab.close ? c.slab.gap : 0) }))
    .sort((a, b) => b.value - a.value);
}

/** Leading and lagging figures per salesperson between two days (a week, or the month so far). */
export function scorecard(raw, C, from, to) {
  const by = new Map(), g = (r) => { if (!by.has(r)) by.set(r, { planned: 0, soFar: 0, done: 0, proven: 0, ordered: 0, visitAmt: 0, shops: new Set(), buyers: new Set(), orders: 0, inv: 0, collected: 0, newC: 0 }); return by.get(r); };
  for (const [d, r, ci, st, ord, amt, loc] of raw.visits) {
    if (d < from || d > to) continue; const x = g(r);
    x.planned++; if (d <= raw.today) x.soFar++;
    if (st === 2) { x.done++; x.shops.add(ci); if (loc && C[ci] && C[ci].proven) x.proven++; if (ord) { x.ordered++; x.visitAmt += n0(amt); } }
  }
  for (const [d, r, ci, net] of raw.orders) if (d >= from && d <= to) { const x = g(r); x.orders += net; x.buyers.add(ci); }
  for (const [d, r, , net] of raw.inv) if (d >= from && d <= to) g(r).inv += net;
  for (const [d, ci, a] of raw.pay) if (d >= from && d <= to && C[ci]) g(C[ci].rep).collected += a;
  for (const c of C) if (c.first && c.first >= from && c.first <= to) g(c.rep).newC++;
  return by;
}

/** The month so far, per person in the sales plan (and anyone else who sold). */
export function month(raw, C) {
  const T = raw.today, wdAll = workDays(raw.mStart, raw.mEnd), wdDone = workDays(raw.mStart, T), share = wdAll ? wdDone / wdAll : 0;
  const sc = scorecard(raw, C, raw.mStart, T), G = raw.goals || {};
  const rows = (raw.people || []).map((p) => ({ ...p })).filter((p) => p.rep >= 0 || p.target);
  const inPlan = new Set(rows.map((p) => p.rep));
  for (const [r, x] of sc) if (!inPlan.has(r) && r >= 0 && (x.inv || x.orders || x.done)) rows.push({ name: raw.reps[r] || 'Unknown', rep: r, target: 0, ground: true, other: true });
  const out = rows.map((p) => {
    const x = (p.rep >= 0 && sc.get(p.rep)) || { planned: 0, soFar: 0, done: 0, proven: 0, ordered: 0, visitAmt: 0, shops: new Set(), buyers: new Set(), orders: 0, inv: 0, collected: 0, newC: 0 };
    const mine = p.rep >= 0 ? C.filter((c) => c.rep === p.rep) : [];
    const classed = mine.filter((c) => c.cap), capSum = classed.reduce((a, c) => a + c.cap, 0), capHit = classed.reduce((a, c) => a + Math.min(c.done, c.cap), 0);
    const active = mine.filter((c) => c.skus && c.skus.length && c.pen !== null);
    const pmBuyers = mine.filter((c) => c.orderedPM), again = pmBuyers.filter((c) => c.ordersM > 0);
    const traders = mine.filter((c) => c.slab);
    const achieved = p.target ? x.inv / p.target : null;
    const vGoal = p.ground && G.visits ? G.visits : 0;
    const newGoal = G.newPct ? Math.ceil((mine.length * G.newPct) / 100) : 0;
    return {
      name: p.name, rep: p.rep, other: !!p.other, unmatched: p.rep < 0, target: p.target || 0,
      // lagging
      inv: x.inv, achieved, pace: paceOf(achieved, share), projected: share ? x.inv / share : 0, left: p.target ? Math.max(0, p.target - x.inv) : 0,
      perDay: p.target && wdAll - wdDone > 0 ? Math.max(0, p.target - x.inv) / (wdAll - wdDone) : 0,
      orders: x.orders, collected: x.collected, cashRatio: x.inv ? x.collected / (x.inv * (1 + KRULES.vat)) : null,
      collectGoal: mine.reduce((a, c) => a + c.collectGoal, 0), overdue: mine.reduce((a, c) => a + n0(c.overdue), 0),
      // leading
      done: x.done, proven: x.proven, vGoal, vPace: vGoal && share ? x.proven / (vGoal * share) : null,
      buyers: x.buyers.size, uGoal: G.unique || 0,
      coverage: capSum ? capHit / capSum : null, capSum, capHit,
      pen: active.length ? active.reduce((a, c) => a + c.pen, 0) / active.length : null,
      reorderRate: pmBuyers.length ? again.length / pmBuyers.length : null, pmBuyers: pmBuyers.length, again: again.length,
      late: mine.filter((c) => c.reorder === 'Late').length,
      close: traders.filter((c) => c.slab.close && c.slab.gap > 0).length, up: traders.filter((c) => c.slab.up).length, traders: traders.length,
      newC: x.newC, newGoal, strike: x.done ? x.ordered / x.done : null, customers: mine.length,
    };
  });
  const sum = (f) => out.reduce((a, r) => a + n0(r[f]), 0), tTarget = sum('target'), tInv = sum('inv');
  const team = { name: 'Team', target: tTarget, inv: tInv, achieved: tTarget ? tInv / tTarget : null, projected: share ? tInv / share : 0, orders: sum('orders'), collected: sum('collected'), collectGoal: sum('collectGoal'), overdue: sum('overdue'), done: sum('done'), proven: sum('proven'), vGoal: sum('vGoal'), buyers: sum('buyers'), uGoal: out.filter((r) => !r.other).length * (G.unique || 0), late: sum('late'), close: sum('close'), up: sum('up'), newC: sum('newC'), newGoal: sum('newGoal') };
  team.pace = paceOf(team.achieved, share); team.cashRatio = tInv ? team.collected / (tInv * (1 + KRULES.vat)) : null; team.vPace = team.vGoal && share ? team.proven / (team.vGoal * share) : null;
  const capS = out.reduce((a, r) => a + r.capSum, 0); team.coverage = capS ? out.reduce((a, r) => a + r.capHit, 0) / capS : null;
  const pm = out.reduce((a, r) => a + r.pmBuyers, 0); team.reorderRate = pm ? out.reduce((a, r) => a + r.again, 0) / pm : null;
  const act = C.filter((c) => c.skus && c.skus.length && c.pen !== null); team.pen = act.length ? act.reduce((a, c) => a + c.pen, 0) / act.length : null;
  return { rows: out, team, wdAll, wdDone, share };
}
