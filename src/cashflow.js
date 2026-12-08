/* Cash flow page (Odoo tab "cash"): data from api/_cashflow.js, worked out here so filters are instant.
 * Reuses the Sales review styles (.rv-) plus a few .cf- ones. */
import { chanOf } from '../api/_reviewCore.js';

let H = { money: (v) => String(Math.round(v)), esc: (s) => String(s ?? ''), rerender: () => {} };
export function initCash(h) { H = { ...H, ...h }; }

const S = { wk: null, wkm: null, wkPage: 0, wkBy: 'list', preset: 'all', from: '', to: '', online: false, q: '', sort: 'left', page: 0, sel: null, view: 'open', mPage: 0 };
let RAW = null, MEMO = { key: '', val: null };
const DAY = 86400000;

/* ---------- formatting ---------- */
const e = (s) => H.esc(s);
const money = (v) => H.money(v);
const M = (v) => { const a = Math.abs(v || 0), s = v < 0 ? '−' : ''; return a >= 1e6 ? s + (a / 1e6).toFixed(2) + 'M' : a >= 1e3 ? s + (a / 1e3).toFixed(a >= 1e5 ? 0 : 1) + 'K' : s + Math.round(a); };
const int = (v) => Math.round(v || 0).toLocaleString('en-US');
const pc = (v) => (v === null || v === undefined || !isFinite(v) ? '–' : (v * 100).toFixed(0) + '%');
const mLabel = (k, long) => new Date(k + '-15T12:00:00Z').toLocaleDateString('en-GB', { month: long ? 'long' : 'short', year: long ? 'numeric' : '2-digit', timeZone: 'UTC' });
const fDate = (d) => (d ? new Date(d + 'T12:00:00Z').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }) : '–');
const dnum = (d) => Math.round(Date.parse(d + 'T00:00:00Z') / DAY);
const sum = (a, f) => a.reduce((x, v) => x + (f ? f(v) : v), 0);
const seg = (act, cur, opts) => `<div class="seg" role="group">${opts.map(([v, l]) => `<button type="button" class="${String(cur) === String(v) ? 'on' : ''}" data-cf="${act}" data-v="${e(v)}">${e(l)}</button>`).join('')}</div>`;
const tile = (l, v, sub, cls = '') => `<div class="rv-tile ${cls}"><span class="rv-tl">${e(l)}</span><b class="rv-tv">${v}</b>${sub ? `<span class="rv-ts">${sub}</span>` : ''}</div>`;
const card = (title, body, extra = '', note = '') => `<section class="panel rv-card"><div class="rv-ch"><h2>${e(title)}</h2>${extra}</div>${body}${note ? `<p class="rv-note">${note}</p>` : ''}</section>`;
const pager = (act, page, pages) => (pages > 1 ? `<div class="rv-pager"><button class="btn sm" data-cf="${act}" data-v="${page - 1}" ${page ? '' : 'disabled'}>Prev</button><span class="muted">Page ${page + 1} of ${pages}</span><button class="btn sm" data-cf="${act}" data-v="${page + 1}" ${page + 1 < pages ? '' : 'disabled'}>Next</button></div>` : '');
const mostOf = (arr) => { const m = new Map(); for (const v of arr) if (v) m.set(v, (m.get(v) || 0) + 1); let b = '', n = -1; for (const [k, c] of m) if (c > n) { b = k; n = c; } return b; };
const AGE = [['Not due yet', -1e9, 0], ['1–30 days late', 1, 30], ['31–60', 31, 60], ['61–90', 61, 90], ['91–180', 91, 180], ['Over 180 days', 181, 1e9]];

/* ---------- the numbers ---------- */
function frame() {
  const all = RAW.months, cur = all[all.length - 1], full = all.slice(0, -1);
  if (S.preset === '6') return [full[Math.max(0, full.length - 6)], cur];
  if (S.preset === '3') return [full[Math.max(0, full.length - 3)], cur];
  if (S.preset === 'ytd') return [all.find((k) => k >= cur.slice(0, 4) + '-01') || all[0], cur];
  if (S.preset === 'm') return [cur, cur];
  if (S.preset === 'custom') { const f = S.from || all[0]; return [f, S.to && S.to >= f ? S.to : cur]; }
  return [all[0], cur];
}
function compute() {
  const [from, to] = frame(), key = [from, to, S.online].join('|');
  if (MEMO.key === key && MEMO.raw === RAW) return MEMO.val;
  const T = RAW.today, tn = dnum(T), P = RAW.partners, months = RAW.months.filter((k) => k >= from && k <= to), inF = (d) => d.slice(0, 7) >= from && d.slice(0, 7) <= to;
  const start = from + '-01';
  // a customer is "online" (Shopify web shop, Noon, Amazon) by its name or by the team on most of its invoices
  const teamsOf = P.map(() => []); for (const r of RAW.inv) teamsOf[r[0]].push(RAW.teams[r[7]]);
  const online = P.map((p, i) => chanOf(p, mostOf(teamsOf[i])) !== 0);
  const keep = (pi) => S.online || !online[pi];
  const inv = RAW.inv.filter((r) => keep(r[0])), pay = RAW.pay.filter((r) => keep(r[0]));
  const rows = new Map(), get = (pi) => { let x = rows.get(pi); if (!x) { x = { pi, name: P[pi], online: online[pi], invoiced: 0, nInv: 0, paid: 0, nPay: 0, adj: 0, left: 0, overdue: 0, oldest: 0, lastPay: '', lastPayV: 0, reps: [], inv90: 0, after: 0, age: AGE.map(() => 0) }; rows.set(pi, x); } return x; };
  for (const r of inv) {
    const x = get(r[0]), d = r[1], due = r[2], total = r[3], left = r[4];
    if (inF(d)) { x.invoiced += total; if (total > 0) x.nInv++; }
    if (d >= start) x.after += total;
    if (tn - dnum(d) <= 90) x.inv90 += total;
    x.left += left; x.reps.push(RAW.reps[r[6]]);
    if (left > 0.005) { const late = due ? tn - dnum(due) : 0; if (late > 0) { x.overdue += left; x.oldest = Math.max(x.oldest, late); } const ai = AGE.findIndex((a) => late >= a[1] && late <= a[2]); x.age[ai < 0 ? 0 : ai] += left; }
  }
  for (const r of pay) {
    const x = get(r[0]), d = r[1], v = r[2], cash = r[5] !== 1;
    if (inF(d)) { if (cash) { x.paid += v; x.nPay++; } else x.adj += v; }
    if (d >= start) x.after -= v;
    if (cash && v > 0 && d >= x.lastPay) { x.lastPayV = d === x.lastPay ? x.lastPayV + v : v; x.lastPay = d; }
  }
  const list = [...rows.values()].map((x) => ({ ...x, rep: mostOf(x.reps), opening: x.left - x.after, days: x.inv90 > 0 ? Math.round(x.left / (x.inv90 / 90)) : null })).filter((x) => x.invoiced || x.paid || Math.abs(x.left) > 0.5);
  const monthly = months.map((k) => ({ k, inv: sum(inv.filter((r) => r[1].startsWith(k)), (r) => r[3]), cin: sum(pay.filter((r) => r[5] !== 1 && r[1].startsWith(k) && r[2] > 0), (r) => r[2]), cout: sum(RAW.out.filter((r) => r[0].startsWith(k)), (r) => r[1]) }));
  const open = inv.filter((r) => r[4] > 0.005), due = [['Overdue', -1e9, -1], ['Due in the next 7 days', 0, 7], ['8–30 days', 8, 30], ['31–60 days', 31, 60], ['Later', 61, 1e9]].map(([l, lo, hi]) => ({ l, v: sum(open.filter((r) => { const dd = r[2] ? dnum(r[2]) - tn : 0; return dd >= lo && dd <= hi; }), (r) => r[4]) }));
  const age = AGE.map((a, i) => ({ l: a[0], v: sum(list, (x) => x.age[i]) }));
  const outKinds = {}; for (const r of RAW.out) if (inF(r[0])) outKinds[r[2]] = (outKinds[r[2]] || 0) + r[1];
  const otherIn = {}; for (const r of RAW.cin || []) if (inF(r[0]) && r[2] !== 'Customers') otherIn[r[2]] = (otherIn[r[2]] || 0) + r[1];
  const kinds = Object.entries(outKinds).sort((a, b) => b[1] - a[1]).map((x) => x[0]);
  const outByMonth = months.map((k) => { const o = {}; for (const r of RAW.out) if (r[0].startsWith(k)) o[r[2]] = (o[r[2]] || 0) + r[1]; return o; });
  const val = { from, to, months, list, monthly, due, age, outKinds, kinds, outByMonth, otherIn, inv, pay, tot: { otherIn: sum(Object.values(otherIn)), inv: sum(monthly, (m) => m.inv), cin: sum(monthly, (m) => m.cin), cout: sum(monthly, (m) => m.cout), left: sum(list, (x) => Math.max(0, x.left)), credit: sum(list, (x) => Math.min(0, x.left)), overdue: sum(list, (x) => x.overdue), customers: list.filter((x) => x.left > 0.5).length, late: list.filter((x) => x.overdue > 0.5).length }, onlineLeft: sum(RAW.inv.filter((r) => online[r[0]]), (r) => r[4]) };
  MEMO = { key, raw: RAW, val };
  return val;
}

/* ---------- page ---------- */
export function cashPage(sec) {
  if (sec.error) return `<div class="empty"><b>Could not read the cash flow</b><span>${e(sec.error)}</span><button class="btn" data-act="od-refresh">Try again</button></div>`;
  if (!sec.raw) return `<div class="empty"><b>Nothing to show</b><span>The report came back empty.</span></div>`;
  if (RAW !== sec.raw) { RAW = sec.raw; S.sel = null; }
  const A = compute(), t = A.tot, all = RAW.months, opt = (k, sel) => `<option value="${k}" ${k === sel ? 'selected' : ''}>${e(mLabel(k, true))}</option>`;
  const range = A.months.length === 1 ? mLabel(A.months[0], true) : `${mLabel(A.from, true)} to ${mLabel(A.to, true)}`;
  const coll = t.inv > 0 ? t.cin / t.inv : null;
  const mx = Math.max(1, ...A.monthly.map((m) => Math.max(m.cin, m.cout, m.inv)));
  const bars = `<div class="cf-g" style="--n:${A.monthly.length}">${A.monthly.map((m) => `<div class="cf-gm" title="${e(mLabel(m.k, true))}: invoiced ${e(money(m.inv))}, cash in ${e(money(m.cin))}, cash out ${e(money(m.cout))}"><div class="cf-gb"><i class="inv" style="height:${(m.inv / mx * 100).toFixed(1)}%"></i><i class="in" style="height:${(m.cin / mx * 100).toFixed(1)}%"></i><i class="out" style="height:${(m.cout / mx * 100).toFixed(1)}%"></i></div><span class="cf-net ${m.cin - m.cout >= 0 ? 'up' : 'down'}">${m.cin - m.cout >= 0 ? '+' : ''}${e(M(m.cin - m.cout))}</span><span class="rv-cl">${e(mLabel(m.k))}</span></div>`).join('')}</div>
    <div class="rv-legend"><span><i class="rv-sw cf-inv"></i>Invoiced</span><span><i class="rv-sw cf-in"></i>Cash in from customers</span><span><i class="rv-sw cf-out"></i>Cash out (all payments made)</span><span>Number under each month = cash in from customers minus cash out</span></div>`;
  const dueMax = Math.max(1, ...A.due.map((x) => x.v)), ageMax = Math.max(1, ...A.age.map((x) => x.v));
  const hb = (l, v, max, cls = '') => `<div class="rv-hb ${cls}"><div class="rv-hbt"><span>${e(l)}</span><b>${e(money(v))}</b></div><div class="rv-hbtrack"><i style="width:${Math.max(0.5, (v / max) * 100).toFixed(1)}%"></i></div></div>`;
  return `<div class="rvw">
    <header class="rv-hero"><div><p class="eyebrow">Cash flow · live from Odoo</p><h1>Cash flow and what customers owe</h1>
      <p class="muted">${e(range)}. Invoices and the money received on customer accounts in Odoo Accounting (bank, cash and cheques, including amounts matched straight from bank statements), with VAT, because that is what customers pay. "Left" is what is still unpaid today on their invoices.</p></div></header>
    <section class="panel rv-filters"><div class="rv-frow"><span class="rv-fl">Time frame</span>${seg('preset', S.preset, [['all', 'Last 12 months'], ['6', 'Last 6'], ['3', 'Last 3'], ['ytd', 'This year'], ['m', 'This month'], ['custom', 'Choose months']])}
      ${S.preset === 'custom' ? `<label class="rv-sel">From <select class="input" data-cfi="from">${all.map((m) => opt(m, A.from)).join('')}</select></label><label class="rv-sel">to <select class="input" data-cfi="to">${all.filter((m) => m >= A.from).map((m) => opt(m, A.to)).join('')}</select></label>` : ''}</div>
      <div class="rv-frow"><span class="rv-fl">Include</span><label class="rv-chk"><input type="checkbox" checked disabled> Distributors and pharmacies</label><label class="rv-chk"><input type="checkbox" data-cfi="online" ${S.online ? 'checked' : ''}> Shopify web shop, Noon and Amazon${!S.online && A.onlineLeft > 0.5 ? ` <span class="muted">(${e(M(A.onlineLeft))} owed)</span>` : ''}</label></div></section>
    ${(sec.notes || []).length ? `<div class="rv-warn">${sec.notes.map(e).join('<br>')}</div>` : ''}
    <div class="rv-tiles">${tile('Cash in from customers', 'EGP ' + M(t.cin), `invoiced EGP ${M(t.inv)} · collected ${pc(coll)}`)}${tile('Cash out', 'EGP ' + M(t.cout), A.kinds.slice(0, 3).map((k) => `${k.toLowerCase()} ${M(A.outKinds[k])}`).join(' · '))}${tile('Net cash', (t.cin + t.otherIn - t.cout >= 0 ? '+' : '−') + 'EGP ' + M(Math.abs(t.cin + t.otherIn - t.cout)), t.otherIn ? `incl. other money in EGP ${M(t.otherIn)} (${Object.keys(A.otherIn).join(', ').toLowerCase()})` : 'cash in minus cash out', t.cin + t.otherIn - t.cout >= 0 ? '' : 'rv-hi')}
      ${tile('Owed to us today', 'EGP ' + M(t.left), `${int(t.customers)} customers${t.credit < -0.5 ? ` · customers in credit EGP ${M(-t.credit)}` : ''}`)}${tile('Overdue today', 'EGP ' + M(t.overdue), `${pc(t.left ? t.overdue / t.left : 0)} of what is owed · ${int(t.late)} customers`, 'rv-hi')}</div>
    ${card('Cash in and out by month', bars, '', 'Cash out is everything paid from bank and cash: suppliers, salaries, rent, taxes, loans and other costs. Money moved between our own bank and cash accounts is not counted.')}
    ${whereCard(A)}
    <div class="rv-two">${card('When the money owed falls due', `<div class="rv-hbs-list">${A.due.map((x, i) => hb(x.l, x.v, dueMax, i === 0 ? 'cf-late' : '')).join('')}</div>`, '', 'Open customer invoices by their due date.')}
      ${card('How late the money owed is', `<div class="rv-hbs-list">${A.age.map((x, i) => hb(x.l, x.v, ageMax, i ? 'cf-late' : '')).join('')}</div>`)}</div>
    ${distTable(A)}
    ${S.sel !== null ? statement(A) : ''}</div>`;
}

function whereCard(A) {
  const tot = sum(Object.values(A.outKinds)), mx = Math.max(1, ...Object.values(A.outKinds));
  if (!tot) return '';
  const bars = A.kinds.map((k) => `<div class="rv-hb${k === 'Salaries and staff' ? ' cf-sal' : ''}"><div class="rv-hbt"><span>${e(k)}</span><b>${e(money(A.outKinds[k]))} · ${pc(A.outKinds[k] / tot)}</b></div><div class="rv-hbtrack"><i style="width:${Math.max(0.5, (A.outKinds[k] / mx) * 100).toFixed(1)}%"></i></div></div>`).join('');
  const table = `<div class="tablewrap"><table class="dt"><thead><tr><th>Paid for</th>${A.months.map((k) => `<th class="num">${e(mLabel(k))}</th>`).join('')}<th class="num">Total</th></tr></thead><tbody>${A.kinds.map((k) => `<tr class="${S.wk === k ? 'rv-selrow' : ''}"><td><button class="rv-link" data-cf="wk" data-v="${e(k)}">${e(k)}</button></td>${A.outByMonth.map((o, i) => `<td class="num${S.wk === k && S.wkm === A.months[i] ? ' cf-cellon' : ''}">${o[k] ? `<button class="rv-cell" data-cf="wkm" data-v="${e(k)}|${A.months[i]}">${e(M(o[k]))}</button>` : ''}</td>`).join('')}<td class="num"><b>${e(M(A.outKinds[k]))}</b></td></tr>`).join('')}
    <tr><td><b>All cash out</b></td>${A.outByMonth.map((o) => `<td class="num"><b>${e(M(sum(Object.values(o))))}</b></td>`).join('')}<td class="num"><b>${e(M(tot))}</b></td></tr></tbody></table></div>`;
  return card('Where the cash went', `<div class="rv-hbs-list">${bars}</div>${table}${S.wk ? wkDetail(A) : '<p class="rv-hint">Click a group to see every payment in it, or a month to see that month only.</p>'}`, '',
    'Each payment is put under what it was booked against in Odoo: supplier accounts are Suppliers; salary, wage, social insurance, bonus and commission accounts are Salaries and staff; and so on. A payment booked against several accounts is shared between them. If something is in the wrong group, the account name in Odoo decides it.');
}

function wkDetail(A) {
  const Lb = RAW.labels || [], inF = (d) => d.slice(0, 7) >= A.from && d.slice(0, 7) <= A.to;
  const rows = RAW.out.filter((r) => r[2] === S.wk && (S.wkm ? r[0].startsWith(S.wkm) : inF(r[0]))).map((r) => ({ d: r[0], v: r[1], acc: Lb[r[3]] || '', who: Lb[r[4]] || '', doc: r[5] || '', from: Lb[r[6]] || '', label: r[7] || '' }));
  const tot = sum(rows, (r) => r.v), title = `${S.wk}${S.wkm ? ' · ' + mLabel(S.wkm, true) : ''}`;
  const group = (key) => { const m = new Map(); for (const r of rows) { const k = r[key] || '–'; const x = m.get(k) || { k, v: 0, n: 0 }; x.v += r.v; x.n++; m.set(k, x); } return [...m.values()].sort((a, b) => b.v - a.v); };
  let body;
  if (S.wkBy === 'list') {
    const list = [...rows].sort((a, b) => (a.d < b.d ? 1 : -1)), per = 20, pages = Math.ceil(list.length / per), page = Math.min(S.wkPage, Math.max(0, pages - 1));
    body = `<div class="tablewrap"><table class="dt"><thead><tr><th>Date</th><th>Paid to</th><th>Booked against</th><th>Description</th><th>Paid from</th><th>Entry</th><th class="num">Amount</th></tr></thead><tbody>${list.slice(page * per, page * per + per).map((r) => `<tr><td>${e(fDate(r.d))}</td><td><bdi>${e(r.who || '–')}</bdi></td><td>${e(r.acc)}</td><td class="muted"><bdi>${e(r.label)}</bdi></td><td class="muted">${e(r.from)}</td><td class="mono">${e(r.doc)}</td><td class="num"><b>${money(r.v)}</b></td></tr>`).join('')}</tbody></table></div>${pager('wkPage', page, pages)}`;
  } else {
    const g = group(S.wkBy === 'acc' ? 'acc' : S.wkBy === 'who' ? 'who' : 'from'), mx = Math.max(1, ...g.map((x) => x.v));
    body = `<div class="rv-hbs-list">${g.slice(0, 30).map((x) => `<div class="rv-hb"><div class="rv-hbt"><span><bdi>${e(x.k)}</bdi></span><b>${e(money(x.v))} · ${pc(tot ? x.v / tot : 0)}</b></div><div class="rv-hbtrack"><i style="width:${Math.max(0.5, (x.v / mx) * 100).toFixed(1)}%"></i></div><span class="rv-hbs">${x.n} payment${x.n === 1 ? '' : 's'}</span></div>`).join('')}</div>`;
  }
  return `<div class="rv-detail cf-wk"><div class="rv-ch"><b>${e(title)}: ${e(money(tot))} in ${int(rows.length)} payments</b><button class="btn sm" data-cf="wk" data-v="">Close</button></div>
    <div class="rv-tools">${seg('wkBy', S.wkBy, [['list', 'Every payment'], ['acc', 'By account'], ['who', 'By who was paid'], ['from', 'By bank or cash box']])}${S.wkm ? `<button class="btn sm" data-cf="wkm" data-v="${e(S.wk)}|">Whole time frame</button>` : ''}</div>${body}</div>`;
}

function distTable(A) {
  const q = S.q.trim().toLowerCase();
  let list = A.list.filter((x) => !q || x.name.toLowerCase().includes(q) || (x.rep || '').toLowerCase().includes(q));
  const by = { left: (x) => -x.left, overdue: (x) => -x.overdue, invoiced: (x) => -x.invoiced, paid: (x) => -x.paid, late: (x) => -x.oldest, name: null };
  list = S.sort === 'name' ? list.sort((a, b) => a.name.localeCompare(b.name)) : list.sort((a, b) => by[S.sort](a) - by[S.sort](b));
  const per = 15, pages = Math.ceil(list.length / per), page = Math.min(S.page, Math.max(0, pages - 1)), show = list.slice(page * per, page * per + per);
  return card('Distributors: invoiced, paid and left', `<div class="rv-tools"><input class="input rv-search" type="search" placeholder="Search a distributor or salesperson" value="${e(S.q)}" data-cfi="q">${seg('sort', S.sort, [['left', 'Most left'], ['overdue', 'Most overdue'], ['late', 'Longest late'], ['invoiced', 'Most invoiced'], ['paid', 'Most paid'], ['name', 'A–Z']])}<span class="muted">${int(list.length)} customers</span></div>
    <div id="cf-dist"><div class="tablewrap"><table class="dt"><thead><tr><th>Distributor</th><th>Salesperson</th><th class="num">Invoiced</th><th class="num">Paid</th><th>Last payment</th><th class="num">Left today</th><th class="num">Overdue</th><th class="num">Oldest late</th><th class="num">Days of sales owed</th></tr></thead><tbody>
    ${show.map((x) => `<tr class="rv-click${S.sel === x.pi ? ' rv-selrow' : ''}" data-cf="sel" data-v="${x.pi}"><td><bdi>${e(x.name)}</bdi></td><td class="muted">${e(x.rep || '–')}</td><td class="num">${e(M(x.invoiced))}</td><td class="num">${e(M(x.paid))}</td><td>${x.lastPay ? `${e(fDate(x.lastPay))} · ${e(M(x.lastPayV))}` : '<span class="rv-down">No payment</span>'}</td><td class="num"><b>${e(M(x.left))}</b></td><td class="num ${x.overdue > 0.5 ? 'rv-down' : ''}">${x.overdue > 0.5 ? e(M(x.overdue)) : '–'}</td><td class="num ${x.oldest > 60 ? 'rv-down' : ''}">${x.oldest ? x.oldest + ' d' : '–'}</td><td class="num">${x.days === null ? '–' : int(x.days)}</td></tr>`).join('')}</tbody></table></div>${pager('page', page, pages)}</div>`, '',
    'Invoiced and paid are for the time frame; left, overdue and oldest late are as of today. Days of sales owed = what is left ÷ their average daily invoicing over the last 90 days (how many days of their buying is still unpaid). Click a row for the full statement.');
}

function statement(A) {
  const x = A.list.find((r) => r.pi === S.sel); if (!x) return '';
  const pi = x.pi, start = A.from + '-01', end = A.to + '-31';
  const moves = [...A.inv.filter((r) => r[0] === pi && r[1] >= start && r[1] <= end).map((r) => ({ d: r[1], doc: r[5], kind: r[3] >= 0 ? 'Invoice' : 'Credit note', debit: r[3] > 0 ? r[3] : 0, credit: r[3] < 0 ? -r[3] : 0, due: r[2], left: r[4] })),
    ...A.pay.filter((r) => r[0] === pi && r[1] >= start && r[1] <= end).map((r) => ({ d: r[1], doc: r[3], kind: r[5] === 1 ? 'Adjustment (' + (r[4] || 'journal') + ')' : r[2] >= 0 ? 'Payment' : 'Money paid back', debit: r[2] < 0 ? -r[2] : 0, credit: r[2] > 0 ? r[2] : 0, journal: r[4] }))].sort((a, b) => (a.d < b.d ? -1 : a.d > b.d ? 1 : a.kind.localeCompare(b.kind)));
  let bal = x.opening; for (const m of moves) { bal += m.debit - m.credit; m.bal = bal; }
  const open = A.inv.filter((r) => r[0] === pi && Math.abs(r[4]) > 0.005).sort((a, b) => (a[2] || '9') < (b[2] || '9') ? -1 : 1), tn = dnum(RAW.today);
  const pays = moves.filter((m) => m.kind === 'Payment');
  const ms = A.months, mInv = ms.map((k) => sum(moves.filter((m) => m.d.startsWith(k)), (m) => m.debit)), mPay = ms.map((k) => sum(moves.filter((m) => m.d.startsWith(k)), (m) => m.credit)), mx = Math.max(1, ...mInv, ...mPay);
  const chart = `<div class="cf-g sm" style="--n:${ms.length}">${ms.map((k, i) => `<div class="cf-gm" title="${e(mLabel(k, true))}: invoiced ${e(money(mInv[i]))}, paid ${e(money(mPay[i]))}"><div class="cf-gb"><i class="inv" style="height:${(mInv[i] / mx * 100).toFixed(1)}%"></i><i class="in" style="height:${(mPay[i] / mx * 100).toFixed(1)}%"></i></div><span class="rv-cl">${e(mLabel(k))}</span></div>`).join('')}</div><div class="rv-legend"><span><i class="rv-sw cf-inv"></i>Invoiced</span><span><i class="rv-sw cf-in"></i>Paid</span></div>`;
  const per = 20, list = S.view === 'moves' ? moves : S.view === 'pays' ? pays : open, pages = Math.ceil(list.length / per), page = Math.min(S.mPage, Math.max(0, pages - 1)), show = list.slice(page * per, page * per + per);
  let table = '';
  if (S.view === 'open') table = open.length ? `<table class="dt"><thead><tr><th>Invoice</th><th>Date</th><th>Due</th><th class="num">Total</th><th class="num">Left</th><th class="num">Days late</th></tr></thead><tbody>${show.map((r) => { const late = r[2] ? tn - dnum(r[2]) : 0; return `<tr><td class="mono">${e(r[5])}</td><td>${e(fDate(r[1]))}</td><td>${e(fDate(r[2]))}</td><td class="num">${money(r[3])}</td><td class="num"><b>${money(r[4])}</b></td><td class="num ${late > 0 ? 'rv-down' : ''}">${late > 0 ? late : 'not due'}</td></tr>`; }).join('')}</tbody></table>` : '<p class="muted">Nothing is left to pay.</p>';
  else if (S.view === 'pays') table = pays.length ? `<table class="dt"><thead><tr><th>Date</th><th>Payment</th><th>Paid into</th><th class="num">Amount</th></tr></thead><tbody>${show.map((m) => `<tr><td>${e(fDate(m.d))}</td><td class="mono">${e(m.doc)}</td><td class="muted">${e(m.journal || '–')}</td><td class="num"><b>${money(m.credit)}</b></td></tr>`).join('')}</tbody></table>` : '<p class="muted">No payments in this time frame.</p>';
  else table = `<table class="dt"><thead><tr><th>Date</th><th>What</th><th>Number</th><th class="num">Invoiced</th><th class="num">Paid</th><th class="num">Balance</th></tr></thead><tbody>${page === 0 ? `<tr class="cf-open"><td>${e(fDate(start))}</td><td colspan="4">Balance at the start of the time frame</td><td class="num"><b>${money(x.opening)}</b></td></tr>` : ''}${show.map((m) => `<tr><td>${e(fDate(m.d))}</td><td>${e(m.kind)}</td><td class="mono">${e(m.doc)}</td><td class="num">${m.debit ? money(m.debit) : ''}</td><td class="num ${m.credit ? 'rv-up' : ''}">${m.credit ? money(m.credit) : ''}</td><td class="num"><b>${money(m.bal)}</b></td></tr>`).join('')}</tbody></table>`;
  return card(x.name, `<div class="rv-tiles sm">${tile('Invoiced', 'EGP ' + M(x.invoiced), `${int(x.nInv)} invoices in the time frame`)}${tile('Paid', 'EGP ' + M(x.paid), `${int(x.nPay)} payments · last ${x.lastPay ? fDate(x.lastPay) : 'never'}`)}${tile('Left today', 'EGP ' + M(x.left), x.overdue > 0.5 ? `EGP ${M(x.overdue)} overdue, oldest ${x.oldest} days` : 'nothing overdue', x.overdue > 0.5 ? 'rv-hi' : '')}${tile('Days of sales owed', x.days === null ? '–' : int(x.days), 'unpaid ÷ average daily invoicing, last 90 days')}</div>
    ${chart}
    <div class="rv-tools">${seg('view', S.view, [['open', `Open invoices (${open.length})`], ['pays', `Payments (${pays.length})`], ['moves', `Statement (${moves.length})`]])}${x.rep ? `<span class="muted">Salesperson: ${e(x.rep)}</span>` : ''}</div>
    <div class="tablewrap">${table}</div>${pager('mPage', page, pages)}`, '<button class="btn sm" data-cf="sel" data-v="">Close</button>',
    'The statement starts from the balance at the start of the time frame (worked out back from what is owed today) and adds invoices and subtracts payments in date order. Adjustments are entries on the customer account that are not bank or cash, such as write-offs, opening balances or netting; they change the balance but are not counted as paid.');
}

/* ---------- events ---------- */
document.addEventListener('click', (ev) => {
  const b = ev.target.closest && ev.target.closest('[data-cf]'); if (!b || !RAW) return;
  const a = b.dataset.cf, v = b.dataset.v;
  if (a === 'preset') { S.preset = v; if (v === 'custom') { S.from = S.from || RAW.months[0]; S.to = S.to || RAW.months[RAW.months.length - 1]; } S.page = 0; S.mPage = 0; }
  else if (a === 'wk') { S.wk = !v || (S.wk === v && !S.wkm) ? null : v; S.wkm = null; S.wkPage = 0; }
  else if (a === 'wkm') { const [k, m] = v.split('|'); S.wk = k; S.wkm = m || null; S.wkPage = 0; }
  else if (a === 'wkBy') { S.wkBy = v; S.wkPage = 0; }
  else if (a === 'wkPage') S.wkPage = +v;
  else if (a === 'sort') { S.sort = v; S.page = 0; }
  else if (a === 'page') S.page = +v;
  else if (a === 'sel') { S.sel = v === '' || S.sel === +v ? null : +v; S.view = 'open'; S.mPage = 0; H.rerender(); if (S.sel !== null) { const el = document.querySelectorAll('.rv-card'); el[el.length - 1] && el[el.length - 1].scrollIntoView({ block: 'start', behavior: 'smooth' }); } return; }
  else if (a === 'view') { S.view = v; S.mPage = 0; }
  else if (a === 'mPage') S.mPage = +v;
  else return;
  H.rerender();
});
document.addEventListener('input', (ev) => {
  const t = ev.target, k = t && t.dataset && t.dataset.cfi; if (!k || !RAW) return;
  if (k === 'q') { S.q = t.value; S.page = 0; const box = document.getElementById('cf-dist'); if (box) { const tmp = document.createElement('div'); tmp.innerHTML = distTable(compute()); const nb = tmp.querySelector('#cf-dist'); if (nb) box.innerHTML = nb.innerHTML; } return; }
  if (k === 'from') S.from = t.value; else if (k === 'to') S.to = t.value; else if (k === 'online') { S.online = t.checked; S.sel = null; }
  S.page = 0; S.mPage = 0; H.rerender();
});
