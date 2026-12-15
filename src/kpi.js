/* Field KPIs page (Odoo tab "fkpi", Super Admin only): the daily plan, customers, weekly and monthly scorecards.
 * Data comes from api/_kpi.js; the analysis is api/_kpiCore.js and runs here, so every switch is instant.
 * Reuses the Sales review styles (.rv-) plus a few .kp- ones. */
import { KRULES, customers, planOf, missing, scorecard, month, weekStart, addD, workDaysFrom } from '../api/_kpiCore.js';

let H = { money: (v) => String(Math.round(v)), esc: (s) => String(s ?? ''), rerender: () => {} };
export function initKpi(h) { H = { ...H, ...h }; }

const S = { tp: 'month', lastView: '', rep: '', day: '', week: '', cf: 'all', q: '', page: 0, missAll: false, open: null };
let RAW = null, CUST = null;

/* ---------- formatting ---------- */
const e = (s) => H.esc(s);
const M = (v) => { const a = Math.abs(v || 0), s = v < 0 ? '−' : ''; return a >= 1e6 ? s + (a / 1e6).toFixed(2) + 'M' : a >= 1e3 ? s + (a / 1e3).toFixed(a >= 1e5 ? 0 : 1) + 'K' : s + Math.round(a); };
const pc = (v) => (v === null || v === undefined || !isFinite(v) ? '–' : Math.round(v * 100) + '%');
const int = (v) => Math.round(v || 0).toLocaleString('en-US');
const fDay = (d, long) => (d ? new Date(d + 'T12:00:00Z').toLocaleDateString('en-GB', long ? { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' } : { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' }) : '–');
const seg = (act, cur, opts) => `<div class="seg" role="group">${opts.map(([v, l]) => `<button type="button" class="${String(cur) === String(v) ? 'on' : ''}" data-kp="${act}" data-v="${e(v)}">${e(l)}</button>`).join('')}</div>`;
const tile = (l, v, sub, cls = '') => `<div class="rv-tile ${cls}"><span class="rv-tl">${e(l)}</span><b class="rv-tv">${v}</b>${sub ? `<span class="rv-ts">${sub}</span>` : ''}</div>`;
const card = (title, intro, body) => `<section class="panel rv-card"><div class="rv-ch"><h2>${e(title)}</h2></div>${intro ? `<p class="kp-intro">${intro}</p>` : ''}${body}</section>`;
const tone = (v, good, ok) => (v === null || v === undefined || !isFinite(v) ? '' : v >= good ? 'kp-ok' : v >= ok ? 'kp-warn' : 'kp-bad');
const paceCls = { Hit: 'kp-ok', Ahead: 'kp-ok', 'On track': 'kp-ok', Behind: 'kp-warn', 'At risk': 'kp-bad' };
const tag = (t, cls) => `<span class="kp-tag ${cls || ''}">${e(t)}</span>`;
const whyCls = { cash: 'bad', late: 'bad', due: 'warn', slab: 'good', range: 'info', first: 'info', cashdue: 'warn' };
const reorderTag = (c) => (c.reorder === 'Late' ? tag('Late', 'bad') : c.reorder === 'Due' ? tag('Due now', 'warn') : c.reorder === 'OK' ? tag('On rhythm', 'ok') : tag(c.reorder, ''));
const repName = (r) => (RAW.reps[r] || 'No salesperson');
const slabName = (i) => (i > 0 ? 'Slab ' + i : 'Base');
const slabTxt = (c) => { if (!c.slab) return '<span class="muted">–</span>'; const s = c.slab; const now = slabName(s.now); return s.next === null ? `${now} <span class="muted">(top)</span>` : `${now} → <b>${slabName(s.next)}</b><br><span class="${s.close ? 'kp-warn' : 'muted'}">${M(s.gap)} to go${s.close ? ' · close' : ''}</span>`; };
const prodNames = (list) => list.map((p) => RAW.prods[p]).filter(Boolean);

function data() { if (!CUST || CUST.raw !== RAW) { CUST = customers(RAW); CUST.raw = RAW; } return CUST; }
const repFilter = () => (S.rep === '' ? '' : +S.rep);

/* ---------- views ---------- */
function planView() {
  const C = data(), days = workDaysFrom(RAW.today, 7); if (!days.includes(S.day)) S.day = days[0];
  const rows = planOf(RAW, C, S.day, repFilter());
  const lab = (d, i) => (d === RAW.today ? 'Today' : i === 1 && days[0] === RAW.today ? 'Tomorrow' : fDay(d));
  const pick = seg('day', S.day, days.map((d, i) => [d, lab(d, i)]));
  const overdue = rows.reduce((a, r) => a + (r.c.overdue || 0), 0), reorder = rows.filter((r) => r.c.reorder === 'Late' || r.c.reorder === 'Due').length, close = rows.filter((r) => r.c.slab && r.c.slab.close && r.c.slab.gap > 0).length, warn = rows.filter((r) => r.warn.length).length;
  const done = rows.filter((r) => r.st === 2).length;
  const tiles = `<div class="rv-tiles sm">${tile('Visits planned', int(rows.length), done ? done + ' already done' : 'from the visits app')}${tile('Money to collect', M(overdue), 'overdue at these customers', overdue ? 'kp-tb' : '')}${tile('Should reorder', int(reorder), 'late or due now')}${tile('Close to next slab', int(close), 'traders')}${tile('Visits to check', int(warn), 'see the orange notes', warn ? 'kp-tw' : '')}</div>`;
  let body = '';
  if (!rows.length) body = `<div class="empty"><b>No visits planned for ${e(fDay(S.day, true))}</b><span>Visits appear here as soon as they are planned in Odoo's visits app.</span></div>`;
  else {
    const groups = new Map(); for (const r of rows) { if (!groups.has(r.rep)) groups.set(r.rep, []); groups.get(r.rep).push(r); }
    body = [...groups.entries()].map(([rep, list]) => `<h3 class="kp-who">${e(repName(rep))} <span class="muted">· ${list.length} visit${list.length > 1 ? 's' : ''}</span></h3><div class="tablewrap"><table class="dt kp-t"><thead><tr><th>Customer</th><th>What to push</th><th>Reorder</th><th>Slab</th><th class="num">Overdue</th><th>Products to pitch</th><th class="num">Visits this month</th></tr></thead><tbody>${list.map((r) => {
      const c = r.c, st = r.st === 2 ? tag(r.ord ? 'Done · order ' + M(r.amt) : 'Done · no order', r.ord ? 'ok' : '') : r.st === 1 ? tag('On the visit now', 'info') : '';
      return `<tr><td><b>${e(c.n)}</b><div class="muted kp-s">${[c.cls ? 'Class ' + c.cls : '', c.city].filter(Boolean).map(e).join(' · ')}</div>${st}${r.warn.map((w) => `<div class="kp-note">${e(w)}</div>`).join('')}</td>
        <td>${c.why.length ? c.why.map((w) => tag(w.t, whyCls[w.k])).join(' ') : '<span class="muted">Keep in touch</span>'}</td>
        <td>${reorderTag(c)}<div class="muted kp-s">${c.since !== null ? (c.since === 1 ? '1 day' : c.since + ' days') + ' since last order' : 'never ordered'}${c.gap ? ' · usually every ' + c.gap : ''}</div></td>
        <td>${slabTxt(c)}</td><td class="num ${c.overdue ? 'kp-bad' : ''}">${c.overdue ? M(c.overdue) : '–'}</td>
        <td class="kp-s">${prodNames(c.pitch).map(e).join('<br>') || '<span class="muted">–</span>'}</td>
        <td class="num ${c.cap && c.done >= c.cap ? 'kp-ok' : ''}">${c.done}${c.cap ? ' / ' + c.cap : ''}</td></tr>`;
    }).join('')}</tbody></table></div>`).join('');
  }
  const miss = missing(RAW, C, repFilter()), shown = S.missAll ? miss : miss.slice(0, 15);
  const missBody = miss.length ? `<div class="tablewrap"><table class="dt kp-t"><thead><tr><th>Customer</th><th>Salesperson</th><th>Why they need a visit</th><th class="num">Money at stake</th><th>Last visit plan</th></tr></thead><tbody>${shown.map(({ c, value }) => `<tr><td><b>${e(c.n)}</b><div class="muted kp-s">${[c.cls ? 'Class ' + c.cls : '', c.city].filter(Boolean).map(e).join(' · ')}</div></td><td>${e(repName(c.rep))}</td><td>${c.why.map((w) => tag(w.t, whyCls[w.k])).join(' ')}${c.nextLate ? ' ' + tag('Visit date passed (' + fDay(c.next) + ')', 'warn') : ''}</td><td class="num">${value ? M(value) : '–'}</td><td class="kp-s">${c.planned.length ? 'Next planned ' + e(fDay(c.planned.sort()[0])) : '<span class="muted">Nothing planned</span>'}</td></tr>`).join('')}</tbody></table></div>${miss.length > 15 ? `<p><button class="btn sm" data-kp="missAll">${S.missAll ? 'Show fewer' : 'Show all ' + miss.length}</button></p>` : ''}` : `<p class="muted">Everyone who needs a visit has one planned. 👍</p>`;
  return `<h2 class="kp-h">The visit plan</h2><div class="kp-bar"><span class="muted">Day:</span>${pick}</div>${tiles}
    ${card('The plan for ' + fDay(S.day, true), 'Every visit planned in Odoo for this day, with what each salesperson should push there. <b>Red</b> = most urgent, <b>orange</b> = worth checking.', body)}
    ${card('Missing from the plan', `Customers who need a visit (late to reorder, overdue money, close to a slab, or their visit date has passed) but have <b>no visit planned in the next ${KRULES.lookAhead} working days</b>. Biggest money first.`, missBody)}`;
}

const CF = [['all', 'All'], ['late', 'Late to reorder'], ['due', 'Due now'], ['cash', 'Overdue money'], ['slab', 'Close to a slab'], ['range', 'Few of our products'], ['never', 'Never ordered']];
function custView() {
  const C = data(), q = S.q.trim().toLowerCase(), rf = repFilter();
  const ok = (c) => S.cf === 'all' || (S.cf === 'late' && c.reorder === 'Late') || (S.cf === 'due' && c.reorder === 'Due') || (S.cf === 'cash' && c.overdue > 0) || (S.cf === 'slab' && c.slab && c.slab.close && c.slab.gap > 0) || (S.cf === 'range' && c.why.some((w) => w.k === 'range')) || (S.cf === 'never' && c.reorder === 'Never ordered');
  const list = C.filter((c) => (rf === '' || c.rep === rf) && ok(c) && (!q || c.n.toLowerCase().includes(q) || (c.city || '').toLowerCase().includes(q)))
    .sort((a, b) => (b.overdue + b.avg3 + b.netM) - (a.overdue + a.avg3 + a.netM));
  const per = 50, pages = Math.max(1, Math.ceil(list.length / per)); if (S.page >= pages) S.page = 0;
  const rows = list.slice(S.page * per, S.page * per + per).map((c) => `<tr><td><b>${e(c.n)}</b><div class="muted kp-s">${[c.cls ? 'Class ' + c.cls : '', c.city].filter(Boolean).map(e).join(' · ')}</div></td><td>${e(repName(c.rep))}</td><td>${reorderTag(c)}<div class="muted kp-s">${c.since !== null ? c.since + ' days' : ''}${c.gap ? ' · usual ' + c.gap : ''}</div></td><td class="num">${c.netM ? M(c.netM) : '–'}</td><td>${slabTxt(c)}</td><td class="num ${tone(c.pen, 0.5, KRULES.lowPen)}">${pc(c.pen)}</td><td class="num ${c.overdue ? 'kp-bad' : ''}">${c.overdue ? M(c.overdue) : '–'}</td><td class="num">${c.collectGoal ? M(c.collected) + ' / ' + M(c.collectGoal) : '–'}</td><td class="num">${c.done}${c.cap ? ' / ' + c.cap : ''}</td><td>${e(c.focus)}</td></tr>`).join('');
  const counts = Object.fromEntries(CF.map(([k]) => [k, 0])); for (const c of C) if (rf === '' || c.rep === rf) { counts.all++; if (c.reorder === 'Late') counts.late++; if (c.reorder === 'Due') counts.due++; if (c.overdue > 0) counts.cash++; if (c.slab && c.slab.close && c.slab.gap > 0) counts.slab++; if (c.why.some((w) => w.k === 'range')) counts.range++; if (c.reorder === 'Never ordered') counts.never++; }
  return `<div class="kp-bar">${seg('cf', S.cf, CF.map(([k, l]) => [k, `${l} (${counts[k]})`]))}<input class="input kp-q" type="search" placeholder="Search a customer or city" value="${e(S.q)}" data-kpi="q"></div>
  ${card('Customers this month', 'One line per customer. <b>Slab</b>: where a trader is this month and how much more they must buy (with VAT, before discount) to reach the next one. <b>Our products</b>: how many of our 30 best-selling products they bought in the last 90 days. <b>Collected / should collect</b>: cash received this month against what was due by month end.',
    `<div class="tablewrap"><table class="dt kp-t"><thead><tr><th>Customer</th><th>Salesperson</th><th>Reorder</th><th class="num">Bought this month</th><th>Slab</th><th class="num">Our products</th><th class="num">Overdue</th><th class="num">Collected / should collect</th><th class="num">Visits</th><th>Focus</th></tr></thead><tbody>${rows || '<tr><td colspan="10" class="muted">No customers match.</td></tr>'}</tbody></table></div>
    ${pages > 1 ? `<div class="rv-pager"><button class="btn sm" data-kp="page" data-v="${S.page - 1}" ${S.page ? '' : 'disabled'}>Prev</button><span class="muted">Page ${S.page + 1} of ${pages} · ${list.length} customers</span><button class="btn sm" data-kp="page" data-v="${S.page + 1}" ${S.page + 1 < pages ? '' : 'disabled'}>Next</button></div>` : ''}`)}`;
}

function weekView() {
  const C = data(); if (!S.week) S.week = weekStart(RAW.today);
  const from = S.week, to = addD(from, 6), sc = scorecard(RAW, C, from, to);
  const people = (RAW.people || []).filter((p) => p.rep >= 0); const seen = new Set(people.map((p) => p.rep));
  for (const [r, x] of sc) if (r >= 0 && !seen.has(r) && (x.done || x.inv || x.orders)) people.push({ name: RAW.reps[r], rep: r });
  const list = people.filter((p) => S.rep === '' || p.rep === +S.rep);
  const z = { planned: 0, soFar: 0, done: 0, proven: 0, ordered: 0, visitAmt: 0, shops: new Set(), buyers: new Set(), orders: 0, inv: 0, collected: 0, newC: 0 };
  const lead = list.map((p) => { const x = sc.get(p.rep) || z; return `<tr><td><b>${e(p.name)}</b></td><td class="num">${int(x.planned)}</td><td class="num">${int(x.done)}</td><td class="num ${tone(x.soFar ? x.done / x.soFar : null, 0.9, 0.7)}">${pc(x.soFar ? x.done / x.soFar : null)}</td><td class="num ${tone(x.done ? x.proven / x.done : null, 0.95, 0.8)}">${pc(x.done ? x.proven / x.done : null)}</td><td class="num">${int(x.shops.size)}</td><td class="num ${tone(x.done ? x.ordered / x.done : null, 0.5, 0.3)}">${pc(x.done ? x.ordered / x.done : null)}</td></tr>`; }).join('');
  const lag = list.map((p) => { const x = sc.get(p.rep) || z; return `<tr><td><b>${e(p.name)}</b></td><td class="num">${M(x.orders)}</td><td class="num">${M(x.visitAmt)}</td><td class="num">${M(x.inv)}</td><td class="num">${M(x.collected)}</td><td class="num">${int(x.buyers.size)}</td><td class="num">${int(x.newC)}</td></tr>`; }).join('');
  const nav = `<div class="kp-bar"><button class="btn sm" data-kp="week" data-v="${addD(from, -7)}">← Previous week</button><b>${e(fDay(from))} – ${e(fDay(to))}</b>${to < RAW.today ? `<button class="btn sm" data-kp="week" data-v="${addD(from, 7)}">Next week →</button>` : '<span class="muted">this week</span>'}</div>`;
  return `${nav}${card('Effort this week', '<b>Done vs planned</b> counts the days so far. <b>Proven</b> = the visit had a good location and the shop has its page link and phone in Odoo. <b>Ended in an order</b> = the salesperson marked the visit as an order.',
    `<div class="tablewrap"><table class="dt kp-t"><thead><tr><th>Salesperson</th><th class="num">Visits planned</th><th class="num">Visits done</th><th class="num">Done vs planned</th><th class="num">Proven</th><th class="num">Different shops</th><th class="num">Ended in an order</th></tr></thead><tbody>${lead}</tbody></table></div>`)}
  ${card('Results this week', 'Orders = confirmed orders before VAT (online orders left out). Invoiced = posted invoices minus credit notes, before VAT. Collected = cash, bank and cheques received from their customers.',
    `<div class="tablewrap"><table class="dt kp-t"><thead><tr><th>Salesperson</th><th class="num">Orders</th><th class="num">From visits</th><th class="num">Invoiced</th><th class="num">Collected</th><th class="num">Customers who ordered</th><th class="num">New customers</th></tr></thead><tbody>${lag}</tbody></table></div>`)}`;
}

function monthView() {
  const C = data(), mo = month(RAW, C), list = mo.rows.filter((r) => S.rep === '' || r.rep === +S.rep), t = mo.team;
  const tiles = `<div class="rv-tiles sm">${tile('Invoiced so far', M(t.inv), t.target ? pc(t.achieved) + ' of ' + M(t.target) : '', paceCls[t.pace] === 'kp-bad' ? 'kp-tb' : '')}${tile('Pace', e(t.pace || '–'), pc(mo.share) + ' of the working month gone')}${tile('Month end at this pace', M(t.projected), t.target ? pc(t.projected / t.target) + ' of target' : '')}${tile('Collected', M(t.collected), 'should collect ' + M(t.collectGoal))}${tile('Overdue now', M(t.overdue), 'owed past due date', t.overdue ? 'kp-tb' : '')}</div>`;
  const res = list.map((r) => `<tr><td><b>${e(r.name)}</b>${r.other ? ' <span class="muted kp-s">(not in the plan)</span>' : ''}${r.unmatched ? '<div class="kp-note">No Odoo salesperson matched: pick their Odoo name on the Sales plan page</div>' : ''}</td><td class="num">${r.target ? M(r.target) : '–'}</td><td class="num">${M(r.inv)}</td><td class="num">${pc(r.achieved)}</td><td><span class="kp-tag ${(paceCls[r.pace] || '').replace('kp-', '')}">${e(r.pace || '–')}</span></td><td class="num">${M(r.projected)}</td><td class="num">${r.target ? M(r.perDay) : '–'}</td><td class="num">${M(r.collected)}</td><td class="num ${tone(r.cashRatio, 0.9, 0.7)}">${pc(r.cashRatio)}</td></tr>`).join('');
  const drv = list.map((r) => `<tr><td><b>${e(r.name)}</b></td><td class="num ${tone(r.vPace, 1, 0.8)}">${int(r.proven)}${r.vGoal ? ' / ' + int(r.vGoal) : ''}</td><td class="num ${tone(r.uGoal ? r.buyers / r.uGoal : null, 1, 0.7)}">${int(r.buyers)}${r.uGoal ? ' / ' + r.uGoal : ''}</td><td class="num ${tone(r.coverage, mo.share * 0.9, mo.share * 0.6)}">${pc(r.coverage)}</td><td class="num ${tone(r.pen, 0.5, KRULES.lowPen)}">${pc(r.pen)}</td><td class="num ${tone(r.reorderRate, 0.8 * mo.share, 0.5 * mo.share)}">${pc(r.reorderRate)}</td><td class="num ${r.late ? 'kp-bad' : ''}">${int(r.late)}</td><td class="num">${int(r.close)}</td><td class="num">${int(r.up)}</td><td class="num">${int(r.newC)}${r.newGoal ? ' / ' + r.newGoal : ''}</td></tr>`).join('');
  return `${tiles}
  ${card('Results', `Measured on <b>invoiced before VAT</b>, the same as the Live tracker. <b>Pace</b> compares what is invoiced with how much of the working month has gone (${mo.wdDone} of ${mo.wdAll} days, Fridays off): Ahead, On track, Behind or At risk. <b>Cash vs invoiced</b> adds VAT to invoiced so the two compare fairly.`,
    `<div class="tablewrap"><table class="dt kp-t"><thead><tr><th>Salesperson</th><th class="num">Target</th><th class="num">Invoiced</th><th class="num">Achieved</th><th>Pace</th><th class="num">Month end at this pace</th><th class="num">Needed a day</th><th class="num">Collected</th><th class="num">Cash vs invoiced</th></tr></thead><tbody>${res}</tbody></table></div>`)}
  ${card('What is driving the results', `<b>Proven visits</b> against the Sales plan goal. <b>Customers who ordered</b> against the goal of different customers. <b>Class coverage</b>: visits made against what each class needs (A ${RAW.caps.A}, B ${RAW.caps.B}, C ${RAW.caps.C} a month). <b>Our products</b>: average share of our 30 best sellers each active customer carries. <b>Reorder rate</b>: last month's buyers who ordered again this month. <b>Slabs</b>: traders close to the next slab, and traders who moved up a slab against last month.`,
    `<div class="tablewrap"><table class="dt kp-t"><thead><tr><th>Salesperson</th><th class="num">Proven visits</th><th class="num">Customers who ordered</th><th class="num">Class coverage</th><th class="num">Our products</th><th class="num">Reorder rate</th><th class="num">Late to reorder</th><th class="num">Close to a slab</th><th class="num">Moved up a slab</th><th class="num">New customers</th></tr></thead><tbody>${drv}</tbody></table></div>`)}`;
}

function howView() {
  const li = (a) => `<ul class="kp-how">${a.map((x) => `<li>${x}</li>`).join('')}</ul>`;
  return `<div class="kp-howin"><p class="kp-intro">Everything here comes from Odoo by itself. Nobody needs to type or approve anything.</p>
    <h3 class="rv-h3">Your routine</h3>${li(['<b>Every morning: Today.</b> Check the visits and what each salesperson should push. Then look at <b>Missing from the plan</b> and ask for those visits to be added in Odoo.', '<b>Twice a week: Money.</b> Who owes money and has no visit planned.', '<b>Saturday: Team › This week.</b> Effort first (visits done, proven, orders from visits), then results (orders, invoiced, cash).', '<b>Mid-month and month end: Team › This month</b>, then <b>Monthly review</b> for the sales meeting.'])}
    <h3 class="rv-h3">Where each number comes from</h3>${li(['<b>Visits</b>: the BLESS visits app (planned, in progress, done, with location and outcome). Manager visits are left out.', '<b>Targets, visit goals and slab ladders</b>: your Sales plan page.', '<b>Orders</b>: confirmed sales orders before VAT. Online orders (Shopify, Noon, Amazon) are left out.', '<b>Invoiced</b>: posted invoices minus credit notes, before VAT.', '<b>Collected</b>: money received on customer accounts through bank, cash and cheques.', '<b>Salesperson of a customer</b>: the owner of the customer\'s zone, else whoever took their last order.'])}
    <h3 class="rv-h3">The rules</h3>${li([`<b>Late to reorder</b>: more than ${KRULES.lateX} × the customer\'s usual gap between orders since the last one. <b>Due now</b>: from ${KRULES.dueX} ×.`, `<b>Close to a slab</b>: a trader needs under ${M(KRULES.closeAbs)} EGP, or under ${KRULES.closePct * 100}% of the next slab, to reach it.`, `<b>Our products</b>: share of our ${KRULES.coreN} best-selling products (by number of customers, last 90 days) the customer bought in the last 90 days. Under ${KRULES.lowPen * 100}% = "carries few of our products". <b>Products to pitch</b> = the best sellers they don\'t buy yet.`, '<b>Should collect</b> this month = what came in + what is still open and falls due by month end.', '<b>Proven visit</b>: done, with a good location (not flagged), at a shop with its page link and phone in Odoo.', 'Numbers refresh with the daily sync at 18:00, or press Refresh numbers.'])}</div>`;
}

/* Today's headline: the month so far against target, so the plan sits next to the result it serves. */
function todayStrip() {
  const C = data(), mo = month(RAW, C), t = mo.team, need = mo.wdAll - mo.wdDone > 0 && t.target ? Math.max(0, t.target - t.inv) / (mo.wdAll - mo.wdDone) : 0;
  const cls = paceCls[t.pace] === 'kp-bad' ? 'kp-tb' : paceCls[t.pace] === 'kp-warn' ? 'kp-tw' : '';
  return `<div class="rv-tiles sm">${tile('Invoiced this month', M(t.inv), t.target ? pc(t.achieved) + ' of ' + M(t.target) + ' target' : '', cls)}${tile('Pace', e(t.pace || '–'), `day ${mo.wdDone} of ${mo.wdAll} working days`, cls)}${tile('Needed each working day', M(need), 'to reach the target')}${tile('Overdue money', M(t.overdue), 'owed past the due date', t.overdue ? 'kp-tb' : '')}</div>`;
}

function moneyView() {
  const C = data(), rf = repFilter(), mo = month(RAW, C), rows = mo.rows.filter((r) => !r.unmatched && (S.rep === '' || r.rep === +S.rep)), t = mo.team;
  const tiles = `<div class="rv-tiles sm">${tile('Overdue now', M(t.overdue), 'owed past the due date', t.overdue ? 'kp-tb' : '')}${tile('Should collect this month', M(t.collectGoal), 'collected + still due by month end')}${tile('Collected so far', M(t.collected), t.collectGoal ? pc(t.collected / t.collectGoal) + ' of what should come in' : '')}${tile('Cash vs invoiced', pc(t.cashRatio), 'collected ÷ invoiced with VAT')}</div>`;
  const per = rows.map((r) => `<tr><td><b>${e(r.name)}</b></td><td class="num ${r.overdue ? 'kp-bad' : ''}">${M(r.overdue)}</td><td class="num">${M(r.collectGoal)}</td><td class="num">${M(r.collected)}</td><td class="num ${tone(r.collectGoal ? r.collected / r.collectGoal : null, mo.share, mo.share * 0.6)}">${pc(r.collectGoal ? r.collected / r.collectGoal : null)}</td><td class="num ${tone(r.cashRatio, 0.9, 0.7)}">${pc(r.cashRatio)}</td></tr>`).join('');
  const owing = C.filter((c) => (rf === '' || c.rep === rf) && (c.overdue > 0 || c.dueCash > 0)).sort((a, b) => b.overdue - a.overdue || b.dueCash - a.dueCash);
  const pp = 30, pages = Math.max(1, Math.ceil(owing.length / pp)); if (S.page >= pages) S.page = 0;
  const list = owing.slice(S.page * pp, S.page * pp + pp).map((c) => { const nx = [...c.planned].sort()[0]; return `<tr><td><b>${e(c.n)}</b><div class="muted kp-s">${[c.cls ? 'Class ' + c.cls : '', c.city].filter(Boolean).map(e).join(' · ')}</div></td><td>${e(repName(c.rep))}</td><td class="num ${c.overdue ? 'kp-bad' : ''}">${c.overdue ? M(c.overdue) : '–'}</td><td class="num">${c.dueCash ? M(c.dueCash) : '–'}</td><td class="num">${c.collected ? M(c.collected) : '–'}</td><td class="num">${M(c.open)}</td><td>${nx ? e(fDay(nx)) : tag('No visit planned', c.overdue ? 'bad' : 'warn')}</td></tr>`; }).join('');
  return `${tiles}
  ${card('Each salesperson', '<b>Should collect</b> = what came in this month + what is still open and falls due by month end. <b>Cash vs invoiced</b> adds VAT to invoiced so the two compare fairly.',
    `<div class="tablewrap"><table class="dt kp-t"><thead><tr><th>Salesperson</th><th class="num">Overdue now</th><th class="num">Should collect</th><th class="num">Collected</th><th class="num">Collected %</th><th class="num">Cash vs invoiced</th></tr></thead><tbody>${per}</tbody></table></div>`)}
  ${card('Who owes money', 'Biggest overdue first. A customer who owes money with <b>no visit planned</b> is the first one to send someone to.',
    `<div class="tablewrap"><table class="dt kp-t"><thead><tr><th>Customer</th><th>Salesperson</th><th class="num">Overdue</th><th class="num">Due by month end</th><th class="num">Collected this month</th><th class="num">Owes in total</th><th>Next visit</th></tr></thead><tbody>${list || '<tr><td colspan="7" class="muted">Nobody owes money. 👍</td></tr>'}</tbody></table></div>
    ${pages > 1 ? `<div class="rv-pager"><button class="btn sm" data-kp="page" data-v="${S.page - 1}" ${S.page ? '' : 'disabled'}>Prev</button><span class="muted">Page ${S.page + 1} of ${pages} · ${owing.length} customers</span><button class="btn sm" data-kp="page" data-v="${S.page + 1}" ${S.page + 1 < pages ? '' : 'disabled'}>Next</button></div>` : ''}`)}`;
}

const VIEWS = {
  today: ['Today', 'Who is visiting whom today, and what to push at each customer. Check it before the team goes out.'],
  team: ['Team', 'How each salesperson is doing: effort first (visits), then results (sales and cash).'],
  cust: ['Customers', 'Every customer: who should reorder, who is close to the next slab, and which products to pitch.'],
  money: ['Money', 'Who owes money, what should come in this month, and what has come in.'],
};
/** view: today | team | cust | money (one per Commercial tab). */
export function kpiPage(sec, view) {
  if (sec.error) return `<div class="empty"><b>Could not read the numbers from Odoo</b><span>${e(sec.error)}</span><button class="btn" data-act="od-refresh">Try again</button></div>`;
  RAW = sec.raw; if (!RAW) return '<div class="empty"><b>Nothing to show</b></div>';
  const v = VIEWS[view] ? view : 'today'; if (S.lastView !== v) { S.page = 0; S.lastView = v; }
  const people = (RAW.people || []).filter((p) => p.rep >= 0);
  const reps = seg('rep', S.rep, [['', 'Everyone'], ...people.map((p) => [String(p.rep), p.name])]);
  const teamSeg = v === 'team' ? seg('tp', S.tp, [['month', 'This month'], ['week', 'This week']]) : '';
  const body = v === 'cust' ? custView() : v === 'money' ? moneyView() : v === 'team' ? (S.tp === 'week' ? weekView() : monthView()) : todayStrip() + planView();
  return `<div class="rvw kpw"><p class="kp-lead">${e(VIEWS[v][1])}</p>
    <div class="kp-bar">${teamSeg}<span class="muted">Salesperson:</span>${reps}</div>
    ${(sec.notes || []).map((n) => `<p class="rv-warn">${e(n)}</p>`).join('')}${body}
    <details class="kp-howbox"><summary>How these numbers work</summary>${howView()}</details></div>`;
}

document.addEventListener('click', (ev) => {
  const b = ev.target.closest && ev.target.closest('[data-kp]'); if (!b || !RAW || !document.querySelector('.kpw')) return;
  const a = b.dataset.kp, v = b.dataset.v;
  if (a === 'rep') { S.rep = v; S.page = 0; }
  else if (a === 'day') S.day = v;
  else if (a === 'tp') S.tp = v;
  else if (a === 'week') S.week = v;
  else if (a === 'cf') { S.cf = v; S.page = 0; }
  else if (a === 'page') S.page = +v;
  else if (a === 'missAll') S.missAll = !S.missAll;
  else return;
  H.rerender();
});
let qt = null;
document.addEventListener('input', (ev) => {
  const t = ev.target; if (!t || !t.dataset || t.dataset.kpi !== 'q' || !RAW) return;
  S.q = t.value; S.page = 0; clearTimeout(qt);
  qt = setTimeout(() => { H.rerender(); const el = document.querySelector('[data-kpi="q"]'); if (el) { el.focus(); el.setSelectionRange(el.value.length, el.value.length); } }, 250);
});
