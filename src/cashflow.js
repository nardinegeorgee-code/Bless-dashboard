/* Cash flow page (Odoo tab "cash"): data from api/_cashflow.js, worked out here so filters are instant.
 * Four parts that share one filter bar: Overview, Money in, Money out, Customers owe.
 * Reuses the Sales review styles (.rv-) plus a few .cf- ones. */
import { chanOf, CH_MARKET, CH_SHOP } from '../api/_reviewCore.js';

let H = { money: (v) => String(Math.round(v)), esc: (s) => String(s ?? ''), rerender: () => {} };
export function initCash(h) { H = { ...H, ...h }; }

const S = {
  tab: 'overview', preset: 'all', from: '', to: '',
  src: { b2b: true, shop: false, market: true }, rep: '', bank: '',
  // money out
  wk: null, wkm: null, wkPage: 0, wkBy: 'list', wkQ: '',
  // money in
  inBy: 'list', inQ: '', inPage: 0, inKind: '',
  // customers owe
  q: '', sort: 'left', page: 0, sel: null, view: 'open', mPage: 0,
};
let RAW = null, MEMO = { key: '', val: null };
const DAY = 86400000;
// Couriers and payment companies that collect the Shopify orders and pay us in bulk
const COLLECTOR = /paymob|bosta|abc[- ]|cargo|aramex|mylerz|valu|fawry|shopify|end ?user/i;
// Settlements on a shopper's account through a courier or gateway statement: paid, but the cash comes later from the collector
const COURIER_J = /cargo|courier|bosta|paymob|aramex|mylerz|statement|shopify/i;
const SRC = [['b2b', 'Distributors and pharmacies'], ['shop', 'Shopify orders (made automatically)'], ['market', 'Noon, Amazon and online end users']];
const SRC_SHORT = { b2b: 'Distributors', shop: 'Shopify', market: 'Noon & Amazon' };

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
const hb = (l, v, max, sub = '', cls = '') => `<div class="rv-hb ${cls}"><div class="rv-hbt"><span><bdi>${e(l)}</bdi></span><b>${sub || e(money(v))}</b></div><div class="rv-hbtrack"><i style="width:${Math.max(0.5, (Math.abs(v) / (max || 1)) * 100).toFixed(1)}%"></i></div></div>`;
const exportBtn = (what) => `<button class="btn sm ghost" data-cf="csv" data-v="${what}">Download CSV</button>`;
const AGE = [['Not due yet', -1e9, 0], ['1–30 days late', 1, 30], ['31–60', 31, 60], ['61–90', 61, 90], ['91–180', 91, 180], ['Over 180 days', 181, 1e9]];
const Lb = (i) => (RAW.labels || [])[i] || '';
const SRC_CLS = { b2b: 'cf-s-b2b', shop: 'cf-s-shop', market: 'cf-s-mkt' };
const srcChip = (s) => `<span class="cf-src ${SRC_CLS[s]}">${e(SRC_SHORT[s])}</span>`;

/* ---------- the numbers ---------- */
function frame() {
  const all = RAW.months, cur = all[all.length - 1], full = all.slice(0, -1);
  if (S.preset === '6') return [full[Math.max(0, full.length - 6)], cur];
  if (S.preset === '3') return [full[Math.max(0, full.length - 3)], cur];
  if (S.preset === 'ytd') return [all.find((k) => k >= cur.slice(0, 4) + '-01') || all[0], cur];
  if (S.preset === 'm') return [cur, cur];
  if (S.preset === 'lm') return [full[full.length - 1], full[full.length - 1]];
  if (S.preset === 'custom') { const f = S.from || all[0]; return [f, S.to && S.to >= f ? S.to : cur]; }
  return [all[0], cur];
}
/** Where each invoice and each customer comes from. */
function sources() {
  if (RAW._src) return RAW._src;
  const P = RAW.partners, T = RAW.teams, C = RAW.creators || [];
  const invSrc = RAW.inv.map((r) => {
    const ch = chanOf(P[r[0]], T[r[7]]);
    if (ch === CH_MARKET) return 'market';
    if (r[9] === 1) return 'shop';
    return ch === CH_MARKET ? 'market' : ch === CH_SHOP ? 'shop' : 'b2b';
  });
  const votes = P.map(() => ({ b2b: 0, shop: 0, market: 0 }));
  RAW.inv.forEach((r, i) => { votes[r[0]][invSrc[i]]++; });
  const partSrc = P.map((p, i) => { const v = votes[i]; if (chanOf(p, '') === CH_MARKET) return 'market'; if (COLLECTOR.test(p)) return 'shop'; if (v.b2b + v.shop + v.market === 0) return 'b2b'; return v.shop >= v.b2b && v.shop >= v.market ? 'shop' : v.market > v.b2b ? 'market' : 'b2b'; });
  const repOfP = P.map(() => []); RAW.inv.forEach((r) => repOfP[r[0]].push(RAW.reps[r[6]]));
  const partRep = repOfP.map(mostOf);
  const botBy = mostOf(RAW.inv.filter((r, i) => invSrc[i] === 'shop').map((r) => C[r[8]]));
  RAW._src = { invSrc, partSrc, partRep, botBy, nShop: invSrc.filter((x) => x === 'shop').length };
  return RAW._src;
}
function compute() {
  const [from, to] = frame(), key = JSON.stringify([from, to, S.src, S.rep, S.bank]);
  if (MEMO.key === key && MEMO.raw === RAW) return MEMO.val;
  const T = RAW.today, tn = dnum(T), P = RAW.partners, months = RAW.months.filter((k) => k >= from && k <= to), inF = (d) => d.slice(0, 7) >= from && d.slice(0, 7) <= to;
  const start = from + '-01', SR = sources(), bankOk = (j) => !S.bank || j === S.bank;
  const keepP = (pi) => S.src[SR.partSrc[pi]] && (!S.rep || SR.partRep[pi] === S.rep);
  const invI = RAW.inv.map((r, i) => i).filter((i) => S.src[SR.invSrc[i]] && (!S.rep || RAW.reps[RAW.inv[i][6]] === S.rep));
  const inv = invI.map((i) => RAW.inv[i]);
  const pay = RAW.pay.filter((r) => keepP(r[0]) && (r[5] === 1 || bankOk(r[4])));
  // customer receipts, every source (to show what each source brings and what is switched off)
  const bySrc = { b2b: 0, shop: 0, market: 0 }, bySrcM = months.map(() => ({ b2b: 0, shop: 0, market: 0 }));
  for (const r of RAW.pay) { if (r[5] === 1 || r[2] <= 0 || !inF(r[1]) || !bankOk(r[4])) continue; if (S.rep && SR.partRep[r[0]] !== S.rep) continue; const s = SR.partSrc[r[0]]; bySrc[s] += r[2]; const mi = months.indexOf(r[1].slice(0, 7)); if (mi >= 0) bySrcM[mi][s] += r[2]; }
  // per customer
  const rows = new Map(), get = (pi) => { let x = rows.get(pi); if (!x) { x = { pi, name: P[pi], src: SR.partSrc[pi], invoiced: 0, nInv: 0, paid: 0, nPay: 0, adj: 0, left: 0, overdue: 0, oldest: 0, lastPay: '', lastPayV: 0, reps: [], inv90: 0, after: 0, age: AGE.map(() => 0) }; rows.set(pi, x); } return x; };
  for (const r of inv) {
    const x = get(r[0]), d = r[1], due = r[2], total = r[3], left = r[4];
    if (inF(d)) { x.invoiced += total; if (total > 0) x.nInv++; }
    if (d >= start) x.after += total;
    if (tn - dnum(d) <= 90) x.inv90 += total;
    x.left += left; x.reps.push(RAW.reps[r[6]]);
    if (left > 0.005) { const late = due ? tn - dnum(due) : 0; if (late > 0) { x.overdue += left; x.oldest = Math.max(x.oldest, late); } const ai = AGE.findIndex((a) => late >= a[1] && late <= a[2]); x.age[ai < 0 ? 0 : ai] += left; }
  }
  for (const r of pay) {
    const x = get(r[0]), d = r[1], v = r[2], cash = r[5] !== 1 || COURIER_J.test(r[4] || '');
    if (inF(d)) { if (cash) { x.paid += v; x.nPay++; } else x.adj += v; }
    if (d >= start) x.after -= v;
    if (cash && v > 0 && d >= x.lastPay) { x.lastPayV = d === x.lastPay ? x.lastPayV + v : v; x.lastPay = d; }
  }
  const list = [...rows.values()].map((x) => ({ ...x, rep: mostOf(x.reps), opening: x.left - x.after, days: x.inv90 > 0 ? Math.round(x.left / (x.inv90 / 90)) : null })).filter((x) => x.invoiced || x.paid || Math.abs(x.left) > 0.5);
  // money in that is not from customers (loans, owners, other), and money out
  const cin = (RAW.cin || []).filter((r) => r[2] !== 'Customers' && bankOk(Lb(r[6])));
  const out = RAW.out.filter((r) => bankOk(Lb(r[6])));
  const monthly = months.map((k, mi) => {
    const cust = sum(pay.filter((r) => r[5] !== 1 && r[1].startsWith(k) && r[2] > 0), (r) => r[2]);
    const refunds = -sum(pay.filter((r) => r[5] !== 1 && r[1].startsWith(k) && r[2] < 0), (r) => r[2]);
    const other = sum(cin.filter((r) => r[0].startsWith(k)), (r) => r[1]), cout = sum(out.filter((r) => r[0].startsWith(k)), (r) => r[1]);
    return { k, inv: sum(inv.filter((r) => r[1].startsWith(k)), (r) => r[3]), cin: cust, refunds, other, cout, net: cust + other - cout - refunds, src: bySrcM[mi] };
  });
  // bank and cash at each month end: today's balances, walked back with every bank and cash movement (all sources)
  const bal = RAW.balances || [], today = sum(bal.filter((b) => b[2] === 'bank' || b[2] === 'cash' || b[2] === 'cheques'), (b) => b[1]);
  let closing = null;
  if (bal.length && !S.bank) {
    const net = (k) => sum((RAW.cin || []).filter((r) => r[0].startsWith(k)), (r) => r[1]) - sum(RAW.out.filter((r) => r[0].startsWith(k)), (r) => r[1]);
    const all = RAW.months, total = sum(bal, (b) => b[1]), end = {}; let run = total;
    for (let i = all.length - 1; i >= 0; i--) { end[all[i]] = run; run -= net(all[i]); }
    closing = months.map((k) => end[k]);
  }
  const open = inv.filter((r) => r[4] > 0.005), due = [['Overdue', -1e9, -1], ['Due in the next 7 days', 0, 7], ['8–30 days', 8, 30], ['31–60 days', 31, 60], ['Later', 61, 1e9]].map(([l, lo, hi]) => ({ l, v: sum(open.filter((r) => { const dd = r[2] ? dnum(r[2]) - tn : 0; return dd >= lo && dd <= hi; }), (r) => r[4]) }));
  const age = AGE.map((a, i) => ({ l: a[0], v: sum(list, (x) => x.age[i]) }));
  const outKinds = {}; for (const r of out) if (inF(r[0])) outKinds[r[2]] = (outKinds[r[2]] || 0) + r[1];
  const otherIn = {}; for (const r of cin) if (inF(r[0])) otherIn[r[2]] = (otherIn[r[2]] || 0) + r[1];
  const kinds = Object.entries(outKinds).sort((a, b) => b[1] - a[1]).map((x) => x[0]);
  const outByMonth = months.map((k) => { const o = {}; for (const r of out) if (r[0].startsWith(k)) o[r[2]] = (o[r[2]] || 0) + r[1]; return o; });
  // salespeople: what their customers owe and paid
  const reps = new Map(); for (const x of list) { const k = x.rep || 'No salesperson', y = reps.get(k) || { k, n: 0, invoiced: 0, paid: 0, left: 0, overdue: 0 }; y.n++; y.invoiced += x.invoiced; y.paid += x.paid; y.left += x.left; y.overdue += x.overdue; reps.set(k, y); }
  // money in by bank and cash box (customer receipts + other money in)
  const inBank = new Map(); const addB = (j, v) => { const k = j || 'Not named'; inBank.set(k, (inBank.get(k) || 0) + v); };
  for (const r of pay) if (r[5] !== 1 && r[2] > 0 && inF(r[1])) addB(r[4], r[2]);
  for (const r of cin) if (inF(r[0])) addB(Lb(r[6]), r[1]);
  const t = { otherIn: sum(Object.values(otherIn)), inv: sum(monthly, (m) => m.inv), cin: sum(monthly, (m) => m.cin), refunds: sum(monthly, (m) => m.refunds), cout: sum(monthly, (m) => m.cout), left: sum(list, (x) => Math.max(0, x.left)), credit: sum(list, (x) => Math.min(0, x.left)), overdue: sum(list, (x) => x.overdue), customers: list.filter((x) => x.left > 0.5).length, late: list.filter((x) => x.overdue > 0.5).length };
  t.net = t.cin + t.otherIn - t.cout - t.refunds;
  const off = Object.keys(S.src).filter((k) => !S.src[k]);
  const val = { from, to, months, list, monthly, closing, bal, today, due, age, outKinds, kinds, outByMonth, otherIn, inv, pay, cin, out, bySrc, off, reps: [...reps.values()].sort((a, b) => b.left - a.left), inBank: [...inBank.entries()].sort((a, b) => b[1] - a[1]), tot: t,
    offOwed: sum(RAW.inv.filter((r, i) => !S.src[SR.invSrc[i]] && r[4] > 0), (r) => r[4]) };
  MEMO = { key, raw: RAW, val };
  return val;
}

/* ---------- page ---------- */
export function cashPage(sec) {
  if (sec.error) return `<div class="empty"><b>Could not read the cash flow</b><span>${e(sec.error)}</span><button class="btn" data-act="od-refresh">Try again</button></div>`;
  if (!sec.raw) return `<div class="empty"><b>Nothing to show</b><span>The report came back empty.</span></div>`;
  if (RAW !== sec.raw) { RAW = sec.raw; S.sel = null; MEMO = { key: '', val: null }; }
  const A = compute(), range = A.months.length === 1 ? mLabel(A.months[0], true) : `${mLabel(A.from, true)} to ${mLabel(A.to, true)}`;
  const tabs = [['overview', 'Overview'], ['in', 'Money in'], ['out', 'Money out'], ['owed', 'Customers owe']];
  const body = S.tab === 'in' ? inTab(A) : S.tab === 'out' ? outTab(A) : S.tab === 'owed' ? owedTab(A) : overviewTab(A);
  return `<div class="rvw">
    <header class="rv-hero"><div><p class="eyebrow">Cash flow · live from Odoo</p><h1>Cash flow</h1>
      <p class="muted">${e(range)}. Money that actually came into and left the banks and cash boxes in Odoo Accounting, what customers owe today, and when it falls due. Amounts include VAT, because that is what is paid.</p></div></header>
    ${filters(A)}
    ${(sec.notes || []).length ? `<div class="rv-warn">${sec.notes.map(e).join('<br>')}</div>` : ''}
    <nav class="cf-tabs" role="tablist">${tabs.map(([k, l]) => `<button role="tab" class="${S.tab === k ? 'on' : ''}" data-cf="tab" data-v="${k}">${e(l)}</button>`).join('')}</nav>
    ${S.rep || S.bank ? `<div class="cf-active"><span>Showing only</span>${S.rep ? `<span class="cf-chip">Salesperson: <b>${e(S.rep)}</b><button data-cf="unrep" aria-label="Show every salesperson">×</button></span>` : ''}${S.bank ? `<span class="cf-chip">Bank or cash box: <b>${e(S.bank)}</b><button data-cf="unbank" aria-label="Show every bank">×</button></span>` : ''}<button class="btn sm" data-cf="unall">← Back to everyone</button></div>` : ''}
    ${body}</div>`;
}

function filters(A) {
  const all = RAW.months, opt = (k, sel) => `<option value="${k}" ${k === sel ? 'selected' : ''}>${e(mLabel(k, true))}</option>`, SR = sources();
  const reps = [...new Set(RAW.reps.filter(Boolean))].sort();
  const banks = [...new Set([...RAW.pay.filter((r) => r[5] !== 1).map((r) => r[4]), ...RAW.out.map((r) => Lb(r[6])), ...(RAW.cin || []).map((r) => Lb(r[6]))].filter(Boolean))].sort();
  const offHint = (k) => (!S.src[k] && A.bySrc[k] > 0.5 ? ` <span class="muted">(EGP ${M(A.bySrc[k])} received${k === 'shop' ? `, ${int(SR.nShop)} invoices` : ''})</span>` : '');
  return `<section class="panel rv-filters cf-filters">
    <div class="rv-frow"><span class="rv-fl">Time frame</span>${seg('preset', S.preset, [['all', 'Last 12 months'], ['6', 'Last 6'], ['3', 'Last 3'], ['ytd', 'This year'], ['lm', 'Last month'], ['m', 'This month'], ['custom', 'Choose months']])}
      ${S.preset === 'custom' ? `<label class="rv-sel">From <select class="input" data-cfi="from">${all.map((m) => opt(m, A.from)).join('')}</select></label><label class="rv-sel">to <select class="input" data-cfi="to">${all.filter((m) => m >= A.from).map((m) => opt(m, A.to)).join('')}</select></label>` : ''}</div>
    <div class="rv-frow"><span class="rv-fl">Customers</span>${SRC.map(([k, l]) => `<label class="rv-chk"><input type="checkbox" data-cfi="src" data-k="${k}" ${S.src[k] ? 'checked' : ''}> ${e(l)}${offHint(k)}</label>`).join('')}</div>
    <div class="rv-frow"><span class="rv-fl">Narrow to</span>
      <label class="rv-sel">Salesperson <select class="input" data-cfi="rep"><option value="">Everyone</option>${reps.map((r) => `<option ${S.rep === r ? 'selected' : ''}>${e(r)}</option>`).join('')}</select></label>
      <label class="rv-sel">Bank or cash box <select class="input" data-cfi="bank"><option value="">All of them</option>${banks.map((b) => `<option ${S.bank === b ? 'selected' : ''}>${e(b)}</option>`).join('')}</select></label>
      ${S.rep || S.bank || !S.src.b2b || S.src.shop || !S.src.market || S.preset !== 'all' ? '<button class="btn sm ghost" data-cf="reset">Clear filters</button>' : ''}</div>
    ${SR.nShop ? `<p class="rv-note cf-fnote">Shopify orders: ${int(SR.nShop)} invoices made automatically by the Shopify connector (Shopify sales team${SR.botBy ? `, created under <b>${e(SR.botBy)}</b>` : ''}), one per web order. Each order is closed when the courier's statement (ABC Cargo) is booked; the cash reaches the bank later from the couriers and payment companies (Paymob, Bosta, ABC, Shopify-End user), which count as Shopify money in. Noon and Amazon orders (made by OdooBot) have their own switch.</p>` : ''}
  </section>`;
}

/* ---------- Overview ---------- */
function overviewTab(A) {
  const t = A.tot, coll = t.inv > 0 ? t.cin / t.inv : null;
  const mx = Math.max(1, ...A.monthly.map((m) => Math.max(m.cin + m.other, m.cout, m.inv)));
  const bars = `<div class="cf-g" style="--n:${A.monthly.length}">${A.monthly.map((m) => `<div class="cf-gm" title="${e(mLabel(m.k, true))}: invoiced ${e(money(m.inv))}, cash in ${e(money(m.cin + m.other))}, cash out ${e(money(m.cout))}"><div class="cf-gb"><i class="inv" style="height:${(Math.max(0, m.inv) / mx * 100).toFixed(1)}%"></i><i class="in" style="height:${((m.cin + m.other) / mx * 100).toFixed(1)}%"></i><i class="out" style="height:${(m.cout / mx * 100).toFixed(1)}%"></i></div><span class="cf-net ${m.net >= 0 ? 'up' : 'down'}">${m.net >= 0 ? '+' : ''}${e(M(m.net))}</span><span class="rv-cl">${e(mLabel(m.k))}</span></div>`).join('')}</div>
    <div class="rv-legend"><span><i class="rv-sw cf-inv"></i>Invoiced</span><span><i class="rv-sw cf-in"></i>Cash in</span><span><i class="rv-sw cf-out"></i>Cash out</span><span>Number under each month = net cash (in minus out)</span></div>`;
  const row = (l, f, cls = '', fmt = M) => `<tr class="${cls}"><td>${l}</td>${A.monthly.map((m, i) => `<td class="num">${(() => { const v = f(m, i); return v === null || v === undefined ? '–' : Math.abs(v) < 0.5 ? '' : e(fmt(v)); })()}</td>`).join('')}<td class="num"><b>${(() => { const v = f(null); return v === null || v === undefined ? '' : e(fmt(v)); })()}</b></td></tr>`;
  const tot = (k) => sum(A.monthly, (m) => m[k]);
  const table = `<div class="tablewrap"><table class="dt cf-mt"><thead><tr><th></th>${A.months.map((k) => `<th class="num">${e(mLabel(k))}</th>`).join('')}<th class="num">Total</th></tr></thead><tbody>
    ${row('Invoiced', (m) => (m ? m.inv : tot('inv')), 'cf-dim')}
    ${row('<b>Cash in from customers</b>', (m) => (m ? m.cin : tot('cin')), 'cf-inr')}
    ${S.src.b2b ? row('&nbsp;&nbsp;Distributors and pharmacies', (m) => (m ? m.src.b2b : sum(A.monthly, (x) => x.src.b2b)), 'cf-sub') : ''}
    ${S.src.shop ? row('&nbsp;&nbsp;Shopify orders', (m) => (m ? m.src.shop : sum(A.monthly, (x) => x.src.shop)), 'cf-sub') : ''}
    ${S.src.market ? row('&nbsp;&nbsp;Noon, Amazon, online', (m) => (m ? m.src.market : sum(A.monthly, (x) => x.src.market)), 'cf-sub') : ''}
    ${row('Other money in', (m) => (m ? m.other : tot('other')), 'cf-inr')}
    ${row('Money paid back to customers', (m) => (m ? -m.refunds : -tot('refunds')), 'cf-outr')}
    ${row('<b>Cash out</b>', (m) => (m ? -m.cout : -tot('cout')), 'cf-outr')}
    ${A.kinds.slice(0, 5).map((k, ki) => row('&nbsp;&nbsp;' + e(k), (m, i) => (m ? -(A.outByMonth[i][k] || 0) : -A.outKinds[k]), 'cf-sub')).join('')}
    ${row('<b>Net cash</b>', (m) => (m ? m.net : A.tot.net), 'cf-netr')}
    ${A.closing ? row('Bank and cash at month end, after overdrafts', (m, i) => (m ? A.closing[i] : null), 'cf-bal') : ''}
    ${row('Collected', (m) => (m ? (m.inv > 0 ? m.cin / m.inv : null) : coll), 'cf-dim', (v) => pc(v))}
  </tbody></table></div>`;
  const outTot = sum(Object.values(A.outKinds)), outMx = Math.max(1, ...Object.values(A.outKinds));
  const inParts = [...(S.src.b2b ? [['Distributors and pharmacies', A.bySrc.b2b]] : []), ...(S.src.shop ? [['Shopify orders', A.bySrc.shop]] : []), ...(S.src.market ? [['Noon, Amazon, online', A.bySrc.market]] : []), ...Object.entries(A.otherIn)].sort((a, b) => b[1] - a[1]), inMx = Math.max(1, ...inParts.map((x) => x[1]));
  return `<div class="rv-tiles">
      ${A.bal.length ? (() => { const od = sum(A.bal.filter((b) => b[2] === 'od'), (b) => b[1]); return tile('Bank and cash today', 'EGP ' + M(A.today), `banks, cash boxes and cheques${od < -0.5 ? ` · overdraft and loans EGP ${M(-od)}` : ''}`, A.today < 0 ? 'rv-hi' : ''); })() : ''}
      ${tile('Cash in', 'EGP ' + M(t.cin + t.otherIn), `customers EGP ${M(t.cin)} · collected ${pc(coll)} of invoiced`)}
      ${tile('Cash out', 'EGP ' + M(t.cout + t.refunds), A.kinds.slice(0, 2).map((k) => `${k.toLowerCase()} ${M(A.outKinds[k])}`).join(' · '))}
      ${tile('Net cash', (t.net >= 0 ? '+' : '−') + 'EGP ' + M(Math.abs(t.net)), `${A.months.length} month${A.months.length === 1 ? '' : 's'}`, t.net >= 0 ? '' : 'rv-hi')}
      ${tile('Owed to us today', 'EGP ' + M(t.left), `EGP ${M(t.overdue)} overdue · ${int(t.late)} customers late`, t.overdue > t.left / 2 ? 'rv-hi' : '')}</div>
    ${card('Month by month', bars + table, exportBtn('months'), 'Cash in from customers is money received on their accounts through banks, cash boxes and cheques. Cash out is every payment from banks and cash boxes; money moved between our own banks and cash boxes is not counted. Month-end bank and cash is worked back from today\'s balances and covers all customers whatever the filters.')}
    <div class="rv-two">
      ${card('Where the money came from', `<div class="rv-hbs-list">${inParts.map(([l, v]) => hb(l, v, inMx, `${e(M(v))} · ${pc(v / Math.max(1, t.cin + t.otherIn))}`)).join('')}</div>`, '<button class="btn sm" data-cf="tab" data-v="in">Details</button>')}
      ${card('Where the money went', `<div class="rv-hbs-list">${A.kinds.slice(0, 8).map((k) => hb(k, A.outKinds[k], outMx, `${e(M(A.outKinds[k]))} · ${pc(A.outKinds[k] / Math.max(1, outTot))}`, k === 'Salaries and staff' ? 'cf-sal' : 'cf-o')).join('')}</div>`, '<button class="btn sm" data-cf="tab" data-v="out">Details</button>')}
    </div>
    ${A.bal.length ? balancesCard(A) : ''}`;
}
function balancesCard(A) {
  const groups = [['bank', 'Banks'], ['cash', 'Cash boxes and car cash'], ['cheques', 'Cheques waiting to be cashed'], ['od', 'Overdrafts and bank loans'], ['transit', 'Still to be matched (outstanding, suspense, collectors)']];
  return card('Bank and cash today', `<div class="cf-bals">${groups.map(([k, l]) => { const g = A.bal.filter((b) => b[2] === k); if (!g.length) return ''; return `<div class="cf-balg"><div class="cf-balh"><span>${e(l)}</span><b>${e(money(sum(g, (b) => b[1])))}</b></div>${g.map((b) => `<div class="cf-balr"><bdi>${e(b[0])}</bdi><span class="${b[1] < 0 ? 'rv-down' : ''}">${e(money(b[1]))}</span></div>`).join('')}</div>`; }).join('')}</div>`, '',
    'Balances in Odoo as of today (posted entries). "Bank and cash today" adds banks, cash boxes and cheques only. Overdrafts and loans are money the banks lent. "Still to be matched" is money recorded as paid or received that has not yet been matched to a bank statement or handed in by collectors; the accountant should clear these.');
}

/* ---------- Money in ---------- */
function inRows(A) {
  const inF = (d) => d.slice(0, 7) >= A.from && d.slice(0, 7) <= A.to, SR = sources();
  const rows = [
    ...A.pay.filter((r) => r[5] !== 1 && r[2] > 0 && inF(r[1])).map((r) => ({ d: r[1], v: r[2], kind: 'Customers', src: SR.partSrc[r[0]], who: RAW.partners[r[0]], into: r[4], doc: r[3], label: '', pi: r[0] })),
    ...A.cin.filter((r) => inF(r[0])).map((r) => ({ d: r[0], v: r[1], kind: r[2], src: '', who: Lb(r[4]), into: Lb(r[6]), doc: r[5], label: r[7] || Lb(r[3]) })),
  ];
  const q = S.inQ.trim().toLowerCase();
  return rows.filter((r) => (!S.inKind || (S.inKind === 'Customers' ? r.kind === 'Customers' : r.kind === S.inKind)) && (!q || `${r.who} ${r.doc} ${r.label} ${r.into}`.toLowerCase().includes(q)));
}
function inTab(A) {
  const t = A.tot, all = inRows(A), tot = sum(all, (r) => r.v);
  const kinds = [['', 'Everything'], ['Customers', 'Customers'], ...Object.keys(A.otherIn).map((k) => [k, k])];
  // by month and source
  const srcRows = SRC.filter(([k]) => S.src[k]);
  const table = `<div class="tablewrap"><table class="dt cf-mt"><thead><tr><th></th>${A.months.map((k) => `<th class="num">${e(mLabel(k))}</th>`).join('')}<th class="num">Total</th></tr></thead><tbody>
    ${srcRows.map(([k, l]) => `<tr><td>${e(l)}</td>${A.monthly.map((m) => `<td class="num">${m.src[k] > 0.5 ? e(M(m.src[k])) : ''}</td>`).join('')}<td class="num"><b>${e(M(A.bySrc[k]))}</b></td></tr>`).join('')}
    ${Object.keys(A.otherIn).map((k) => `<tr><td>${e(k)}</td>${A.months.map((mk) => { const v = sum(A.cin.filter((r) => r[2] === k && r[0].startsWith(mk)), (r) => r[1]); return `<td class="num">${v > 0.5 ? e(M(v)) : ''}</td>`; }).join('')}<td class="num"><b>${e(M(A.otherIn[k]))}</b></td></tr>`).join('')}
    <tr class="cf-netr"><td><b>All money in</b></td>${A.monthly.map((m) => `<td class="num"><b>${e(M(m.cin + m.other))}</b></td>`).join('')}<td class="num"><b>${e(M(t.cin + t.otherIn))}</b></td></tr></tbody></table></div>`;
  const bankMx = Math.max(1, ...A.inBank.map((x) => x[1]));
  // top payers
  const payers = new Map(); for (const r of all) if (r.kind === 'Customers') { const x = payers.get(r.who) || { who: r.who, src: r.src, v: 0, n: 0, last: '' }; x.v += r.v; x.n++; if (r.d > x.last) x.last = r.d; payers.set(r.who, x); }
  const top = [...payers.values()].sort((a, b) => b.v - a.v).slice(0, 12), topMx = Math.max(1, ...top.map((x) => x.v));
  let detail;
  if (S.inBy === 'list') {
    const list = [...all].sort((a, b) => (a.d < b.d ? 1 : a.d > b.d ? -1 : b.v - a.v)), per = 25, pages = Math.ceil(list.length / per), page = Math.min(S.inPage, Math.max(0, pages - 1));
    detail = `<div class="tablewrap"><table class="dt"><thead><tr><th>Date</th><th>From</th><th>Type</th><th>Paid into</th><th>Entry</th><th class="num">Amount</th></tr></thead><tbody>${list.slice(page * per, page * per + per).map((r) => `<tr${r.pi !== undefined ? ` class="rv-click" data-cf="selgo" data-v="${r.pi}"` : ''}><td>${e(fDate(r.d))}</td><td><bdi>${e(r.who || '–')}</bdi>${r.label && r.kind !== 'Customers' ? `<div class="muted cf-lab"><bdi>${e(r.label)}</bdi></div>` : ''}</td><td>${r.src ? srcChip(r.src) : `<span class="cf-src cf-s-oth">${e(r.kind)}</span>`}</td><td class="muted">${e(r.into || '–')}</td><td class="mono">${e(r.doc)}</td><td class="num"><b>${money(r.v)}</b></td></tr>`).join('')}</tbody></table></div>${pager('inPage', page, pages)}`;
  } else {
    const key = S.inBy === 'into' ? 'into' : 'who', m = new Map(); for (const r of all) { const k = r[key] || '–', x = m.get(k) || { k, v: 0, n: 0 }; x.v += r.v; x.n++; m.set(k, x); }
    const g = [...m.values()].sort((a, b) => b.v - a.v), mx = Math.max(1, ...g.map((x) => x.v));
    detail = `<div class="rv-hbs-list">${g.slice(0, 40).map((x) => hb(x.k, x.v, mx, `${e(money(x.v))} · ${x.n} receipt${x.n === 1 ? '' : 's'}`)).join('')}</div>`;
  }
  return `<div class="rv-tiles">${tile('All money in', 'EGP ' + M(t.cin + t.otherIn), `${int(all.length)} receipts in this view`)}${tile('From customers', 'EGP ' + M(t.cin), `collected ${pc(t.inv ? t.cin / t.inv : null)} of EGP ${M(t.inv)} invoiced`)}${tile('Other money in', 'EGP ' + M(t.otherIn), Object.keys(A.otherIn).join(', ').toLowerCase() || 'none')}${tile('Paid back to customers', 'EGP ' + M(t.refunds), 'refunds through banks and cash boxes')}</div>
    ${card('Money in by month', table, exportBtn('inmonths'))}
    <div class="rv-two">${card('Received into', `<div class="rv-hbs-list">${A.inBank.slice(0, 12).map(([k, v]) => hb(k, v, bankMx, `${e(M(v))} · ${pc(v / Math.max(1, t.cin + t.otherIn))}`)).join('') || '<p class="muted">Nothing received.</p>'}</div>`)}
      ${card('Biggest payers', `<div class="rv-hbs-list">${top.map((x) => hb(x.who, x.v, topMx, `${e(M(x.v))} · ${x.n} payment${x.n === 1 ? '' : 's'}, last ${e(fDate(x.last))}`)).join('') || '<p class="muted">No customer payments.</p>'}</div>`)}</div>
    ${card('Every receipt', `<div class="rv-tools"><input class="input rv-search" type="search" placeholder="Search a customer, entry or bank" value="${e(S.inQ)}" data-cfi="inQ">${seg('inKind', S.inKind, kinds)}</div>
      <div class="rv-tools">${seg('inBy', S.inBy, [['list', 'Every receipt'], ['who', 'By who paid'], ['into', 'By bank or cash box']])}<span class="muted">${int(all.length)} receipts · ${e(money(tot))}</span>${exportBtn('in')}</div>
      <div id="cf-inlist">${detail}</div>`, '', 'Click a customer payment to open that customer\'s statement.')}`;
}

/* ---------- Money out ---------- */
function outTab(A) {
  const tot = sum(Object.values(A.outKinds)), mx = Math.max(1, ...Object.values(A.outKinds));
  if (!tot) return card('Money out', '<p class="muted">No payments in this time frame.</p>');
  const inF = (d) => d.slice(0, 7) >= A.from && d.slice(0, 7) <= A.to;
  const pays = A.out.filter((r) => inF(r[0])), payees = new Map();
  for (const r of pays) { const k = Lb(r[4]) || '(no name)'; const x = payees.get(k) || { k, v: 0, n: 0, kinds: [] }; x.v += r[1]; x.n++; x.kinds.push(r[2]); payees.set(k, x); }
  const top = [...payees.values()].filter((x) => x.k !== '(no name)').sort((a, b) => b.v - a.v).slice(0, 12), topMx = Math.max(1, ...top.map((x) => x.v));
  const bars = A.kinds.map((k) => `<button class="cf-hbb${S.wk === k ? ' on' : ''}" data-cf="wk" data-v="${e(k)}">${hb(k, A.outKinds[k], mx, `${e(money(A.outKinds[k]))} · ${pc(A.outKinds[k] / tot)}`, k === 'Salaries and staff' ? 'cf-sal' : 'cf-o')}</button>`).join('');
  const table = `<div class="tablewrap"><table class="dt"><thead><tr><th>Paid for</th>${A.months.map((k) => `<th class="num">${e(mLabel(k))}</th>`).join('')}<th class="num">Total</th></tr></thead><tbody>${A.kinds.map((k) => `<tr class="${S.wk === k ? 'rv-selrow' : ''}"><td><button class="rv-link" data-cf="wk" data-v="${e(k)}">${e(k)}</button></td>${A.outByMonth.map((o, i) => `<td class="num${S.wk === k && S.wkm === A.months[i] ? ' cf-cellon' : ''}">${o[k] ? `<button class="rv-cell" data-cf="wkm" data-v="${e(k)}|${A.months[i]}">${e(M(o[k]))}</button>` : ''}</td>`).join('')}<td class="num"><b>${e(M(A.outKinds[k]))}</b></td></tr>`).join('')}
    <tr class="cf-netr"><td><b>All cash out</b></td>${A.outByMonth.map((o) => `<td class="num"><b>${e(M(sum(Object.values(o))))}</b></td>`).join('')}<td class="num"><b>${e(M(tot))}</b></td></tr></tbody></table></div>`;
  return `<div class="rv-tiles">${tile('All cash out', 'EGP ' + M(tot), `${int(pays.length)} payments`)}${A.kinds.slice(0, 3).map((k) => tile(k, 'EGP ' + M(A.outKinds[k]), pc(A.outKinds[k] / tot) + ' of cash out')).join('')}</div>
    <div class="rv-two">${card('What the money was for', `<div class="rv-hbs-list">${bars}</div>`, '', 'Click a group to see every payment in it.')}
      ${card('Paid the most', `<div class="rv-hbs-list">${top.map((x) => hb(x.k, x.v, topMx, `${e(M(x.v))} · ${x.n} payment${x.n === 1 ? '' : 's'} · ${e(mostOf(x.kinds).toLowerCase())}`)).join('')}</div>`)}</div>
    ${card('By month', table, exportBtn('outmonths'), 'Click a number to see the payments behind it.')}
    ${outDetail(A)}`;
}
function outRows(A) {
  const inF = (d) => d.slice(0, 7) >= A.from && d.slice(0, 7) <= A.to, q = S.wkQ.trim().toLowerCase();
  return A.out.filter((r) => (!S.wk || r[2] === S.wk) && (S.wkm ? r[0].startsWith(S.wkm) : inF(r[0]))).map((r) => ({ d: r[0], v: r[1], kind: r[2], acc: Lb(r[3]), who: Lb(r[4]), doc: r[5] || '', from: Lb(r[6]), label: r[7] || '' }))
    .filter((r) => !q || `${r.who} ${r.acc} ${r.label} ${r.doc} ${r.from}`.toLowerCase().includes(q));
}
function outDetail(A) {
  const rows = outRows(A), tot = sum(rows, (r) => r.v), title = `${S.wk || 'Every payment'}${S.wkm ? ' · ' + mLabel(S.wkm, true) : ''}`;
  let body;
  if (S.wkBy === 'list') {
    const list = [...rows].sort((a, b) => (a.d < b.d ? 1 : a.d > b.d ? -1 : b.v - a.v)), per = 25, pages = Math.ceil(list.length / per), page = Math.min(S.wkPage, Math.max(0, pages - 1));
    body = `<div class="tablewrap"><table class="dt"><thead><tr><th>Date</th><th>Paid to</th><th>For</th><th>Booked against</th><th>Paid from</th><th>Entry</th><th class="num">Amount</th></tr></thead><tbody>${list.slice(page * per, page * per + per).map((r) => `<tr><td>${e(fDate(r.d))}</td><td><bdi>${e(r.who || '–')}</bdi>${r.label ? `<div class="muted cf-lab"><bdi>${e(r.label)}</bdi></div>` : ''}</td><td><span class="cf-src cf-s-oth">${e(r.kind)}</span></td><td class="muted">${e(r.acc)}</td><td class="muted">${e(r.from)}</td><td class="mono">${e(r.doc)}</td><td class="num"><b>${money(r.v)}</b></td></tr>`).join('') || '<tr><td colspan="7" class="muted">Nothing matches.</td></tr>'}</tbody></table></div>${pager('wkPage', page, pages)}`;
  } else {
    const key = S.wkBy, m = new Map(); for (const r of rows) { const k = r[key] || '–'; const x = m.get(k) || { k, v: 0, n: 0 }; x.v += r.v; x.n++; m.set(k, x); }
    const g = [...m.values()].sort((a, b) => b.v - a.v), mx = Math.max(1, ...g.map((x) => x.v));
    body = `<div class="rv-hbs-list">${g.slice(0, 40).map((x) => hb(x.k, x.v, mx, `${e(money(x.v))} · ${pc(tot ? x.v / tot : 0)} · ${x.n} payment${x.n === 1 ? '' : 's'}`)).join('')}</div>`;
  }
  return card(title, `<div class="rv-tools"><input class="input rv-search" type="search" placeholder="Search who was paid, account, description or entry" value="${e(S.wkQ)}" data-cfi="wkQ">${seg('wkBy', S.wkBy, [['list', 'Every payment'], ['who', 'By who was paid'], ['acc', 'By account'], ['from', 'By bank or cash box']])}</div>
    <div class="rv-tools"><span class="muted">${int(rows.length)} payments · ${e(money(tot))}</span>${S.wk ? `<button class="btn sm" data-cf="wk" data-v="">All groups</button>` : ''}${S.wkm ? `<button class="btn sm" data-cf="wkm" data-v="${e(S.wk || '')}|">Whole time frame</button>` : ''}${exportBtn('out')}</div>
    <div id="cf-outlist">${body}</div>`, '', 'Each payment is put under what it was booked against in Odoo: supplier accounts are Suppliers; salary, wage, social insurance, bonus and commission accounts are Salaries and staff; and so on. A payment booked against several accounts is shared between them.');
}

/* ---------- Customers owe ---------- */
function owedTab(A) {
  const t = A.tot, dueMax = Math.max(1, ...A.due.map((x) => x.v)), ageMax = Math.max(1, ...A.age.map((x) => x.v));
  const repMx = Math.max(1, ...A.reps.map((x) => x.left));
  const reps = `<div class="tablewrap"><table class="dt"><thead><tr><th>Salesperson</th><th class="num">Customers</th><th class="num">Invoiced</th><th class="num">Collected</th><th class="num">Collected %</th><th class="num">Owed today</th><th class="num">Overdue</th><th style="width:22%"></th></tr></thead><tbody>${A.reps.filter((x) => Math.abs(x.left) > 0.5 || x.invoiced).slice(0, 25).map((x) => `<tr class="rv-click${S.rep && S.rep === x.k ? ' rv-selrow' : ''}" data-cf="reppick" data-v="${e(x.k === 'No salesperson' ? '' : x.k)}"><td>${e(x.k)}</td><td class="num">${int(x.n)}</td><td class="num">${e(M(x.invoiced))}</td><td class="num">${e(M(x.paid))}</td><td class="num">${pc(x.invoiced > 0 ? x.paid / x.invoiced : null)}</td><td class="num"><b>${e(M(x.left))}</b></td><td class="num ${x.overdue > 0.5 ? 'rv-down' : ''}">${x.overdue > 0.5 ? e(M(x.overdue)) : '–'}</td><td><div class="rv-hbtrack cf-split"><i style="width:${Math.max(0, (x.left - x.overdue) / repMx * 100).toFixed(1)}%"></i><i class="late" style="width:${Math.max(0, x.overdue / repMx * 100).toFixed(1)}%"></i></div></td></tr>`).join('')}</tbody></table></div>`;
  return `<div class="rv-tiles">${tile('Owed to us today', 'EGP ' + M(t.left), `${int(t.customers)} customers${t.credit < -0.5 ? ` · in credit EGP ${M(-t.credit)}` : ''}`)}${tile('Overdue', 'EGP ' + M(t.overdue), `${pc(t.left ? t.overdue / t.left : 0)} of what is owed · ${int(t.late)} customers`, 'rv-hi')}${tile('Due in the next 7 days', 'EGP ' + M(A.due[1].v), 'expected soon')}${tile('Over 90 days late', 'EGP ' + M(A.age[4].v + A.age[5].v), 'hardest to collect', A.age[5].v > 0.5 ? 'rv-hi' : '')}</div>
    ${A.off.length && A.offOwed > 0.5 ? `<p class="rv-note">Not included here: EGP ${e(M(A.offOwed))} owed by ${A.off.map((k) => SRC_SHORT[k]).join(' and ')} customers (switched off in the filters).</p>` : ''}
    <div class="rv-two">${card('When it falls due', `<div class="rv-hbs-list">${A.due.map((x, i) => hb(x.l, x.v, dueMax, '', i === 0 ? 'cf-late' : '')).join('')}</div>`, '', 'Open customer invoices by their due date.')}
      ${card('How late it is', `<div class="rv-hbs-list">${A.age.map((x, i) => hb(x.l, x.v, ageMax, '', i ? 'cf-late' : '')).join('')}</div>`)}</div>
    ${card('By salesperson', reps, S.rep ? '<button class="btn sm" data-cf="unall">← Every salesperson</button>' : '', S.rep ? 'Click the salesperson again, or Every salesperson, to see everyone.' : 'Collected % = paid ÷ invoiced in the time frame. Click a salesperson to narrow the whole page to their customers.')}
    ${distTable(A)}
    ${S.sel !== null ? statement(A) : ''}`;
}
function distTable(A) {
  const q = S.q.trim().toLowerCase();
  let list = A.list.filter((x) => !q || x.name.toLowerCase().includes(q) || (x.rep || '').toLowerCase().includes(q));
  const by = { left: (x) => -x.left, overdue: (x) => -x.overdue, invoiced: (x) => -x.invoiced, paid: (x) => -x.paid, late: (x) => -x.oldest, name: null };
  list = S.sort === 'name' ? list.sort((a, b) => a.name.localeCompare(b.name)) : list.sort((a, b) => by[S.sort](a) - by[S.sort](b));
  const per = 15, pages = Math.ceil(list.length / per), page = Math.min(S.page, Math.max(0, pages - 1)), show = list.slice(page * per, page * per + per);
  return card('Customers: invoiced, paid and left', `<div class="rv-tools"><input class="input rv-search" type="search" placeholder="Search a customer or salesperson" value="${e(S.q)}" data-cfi="q">${seg('sort', S.sort, [['left', 'Most left'], ['overdue', 'Most overdue'], ['late', 'Longest late'], ['invoiced', 'Most invoiced'], ['paid', 'Most paid'], ['name', 'A–Z']])}<span class="muted">${int(list.length)} customers</span>${exportBtn('cust')}</div>
    <div id="cf-dist"><div class="tablewrap"><table class="dt"><thead><tr><th>Customer</th><th>Salesperson</th><th class="num">Invoiced</th><th class="num">Paid</th><th>Last payment</th><th class="num">Left today</th><th class="num">Overdue</th><th class="num">Oldest late</th><th class="num">Days of sales owed</th></tr></thead><tbody>
    ${show.map((x) => `<tr class="rv-click${S.sel === x.pi ? ' rv-selrow' : ''}" data-cf="sel" data-v="${x.pi}"><td><bdi>${e(x.name)}</bdi>${x.src !== 'b2b' ? ' ' + srcChip(x.src) : ''}</td><td class="muted">${e(x.rep || '–')}</td><td class="num">${e(M(x.invoiced))}</td><td class="num">${e(M(x.paid))}</td><td>${x.lastPay ? `${e(fDate(x.lastPay))} · ${e(M(x.lastPayV))}` : '<span class="rv-down">No payment</span>'}</td><td class="num"><b>${e(M(x.left))}</b></td><td class="num ${x.overdue > 0.5 ? 'rv-down' : ''}">${x.overdue > 0.5 ? e(M(x.overdue)) : '–'}</td><td class="num ${x.oldest > 60 ? 'rv-down' : ''}">${x.oldest ? x.oldest + ' d' : '–'}</td><td class="num">${x.days === null ? '–' : int(x.days)}</td></tr>`).join('')}</tbody></table></div>${pager('page', page, pages)}</div>`, '',
    'Invoiced and paid are for the time frame; left, overdue and oldest late are as of today. Days of sales owed = what is left ÷ their average daily invoicing over the last 90 days. Click a row for the full statement.');
}
function statement(A) {
  const x = A.list.find((r) => r.pi === S.sel); if (!x) return '';
  const pi = x.pi, start = A.from + '-01', end = A.to + '-31';
  const moves = [...A.inv.filter((r) => r[0] === pi && r[1] >= start && r[1] <= end).map((r) => ({ d: r[1], doc: r[5], kind: r[3] >= 0 ? 'Invoice' : 'Credit note', debit: r[3] > 0 ? r[3] : 0, credit: r[3] < 0 ? -r[3] : 0, due: r[2], left: r[4] })),
    ...A.pay.filter((r) => r[0] === pi && r[1] >= start && r[1] <= end).map((r) => ({ d: r[1], doc: r[3], kind: r[5] === 1 && !COURIER_J.test(r[4] || '') ? 'Adjustment (' + (r[4] || 'journal') + ')' : r[2] >= 0 ? (r[5] === 1 ? 'Paid through ' + r[4] : 'Payment') : 'Money paid back', debit: r[2] < 0 ? -r[2] : 0, credit: r[2] > 0 ? r[2] : 0, journal: r[4] }))].sort((a, b) => (a.d < b.d ? -1 : a.d > b.d ? 1 : a.kind.localeCompare(b.kind)));
  let bal = x.opening; for (const m of moves) { bal += m.debit - m.credit; m.bal = bal; }
  const open = A.inv.filter((r) => r[0] === pi && Math.abs(r[4]) > 0.005).sort((a, b) => (a[2] || '9') < (b[2] || '9') ? -1 : 1), tn = dnum(RAW.today);
  const pays = moves.filter((m) => m.kind === 'Payment' || m.kind.startsWith('Paid through'));
  const ms = A.months, mInv = ms.map((k) => sum(moves.filter((m) => m.d.startsWith(k)), (m) => m.debit)), mPay = ms.map((k) => sum(moves.filter((m) => m.d.startsWith(k)), (m) => m.credit)), mx = Math.max(1, ...mInv, ...mPay);
  const chart = `<div class="cf-g sm" style="--n:${ms.length}">${ms.map((k, i) => `<div class="cf-gm" title="${e(mLabel(k, true))}: invoiced ${e(money(mInv[i]))}, paid ${e(money(mPay[i]))}"><div class="cf-gb"><i class="inv" style="height:${(mInv[i] / mx * 100).toFixed(1)}%"></i><i class="in" style="height:${(mPay[i] / mx * 100).toFixed(1)}%"></i></div><span class="rv-cl">${e(mLabel(k))}</span></div>`).join('')}</div><div class="rv-legend"><span><i class="rv-sw cf-inv"></i>Invoiced</span><span><i class="rv-sw cf-in"></i>Paid</span></div>`;
  const per = 20, list = S.view === 'moves' ? moves : S.view === 'pays' ? pays : open, pages = Math.ceil(list.length / per), page = Math.min(S.mPage, Math.max(0, pages - 1)), show = list.slice(page * per, page * per + per);
  let table = '';
  if (S.view === 'open') table = open.length ? `<table class="dt"><thead><tr><th>Invoice</th><th>Date</th><th>Due</th><th class="num">Total</th><th class="num">Left</th><th class="num">Days late</th></tr></thead><tbody>${show.map((r) => { const late = r[2] ? tn - dnum(r[2]) : 0; return `<tr><td class="mono">${e(r[5])}</td><td>${e(fDate(r[1]))}</td><td>${e(fDate(r[2]))}</td><td class="num">${money(r[3])}</td><td class="num"><b>${money(r[4])}</b></td><td class="num ${late > 0 ? 'rv-down' : ''}">${late > 0 ? late : 'not due'}</td></tr>`; }).join('')}</tbody></table>` : '<p class="muted">Nothing is left to pay.</p>';
  else if (S.view === 'pays') table = pays.length ? `<table class="dt"><thead><tr><th>Date</th><th>Payment</th><th>Paid into</th><th class="num">Amount</th></tr></thead><tbody>${show.map((m) => `<tr><td>${e(fDate(m.d))}</td><td class="mono">${e(m.doc)}</td><td class="muted">${e(m.journal || '–')}</td><td class="num"><b>${money(m.credit)}</b></td></tr>`).join('')}</tbody></table>` : '<p class="muted">No payments in this time frame.</p>';
  else table = `<table class="dt"><thead><tr><th>Date</th><th>What</th><th>Number</th><th class="num">Invoiced</th><th class="num">Paid</th><th class="num">Balance</th></tr></thead><tbody>${page === 0 ? `<tr class="cf-open"><td>${e(fDate(start))}</td><td colspan="4">Balance at the start of the time frame</td><td class="num"><b>${money(x.opening)}</b></td></tr>` : ''}${show.map((m) => `<tr><td>${e(fDate(m.d))}</td><td>${e(m.kind)}</td><td class="mono">${e(m.doc)}</td><td class="num">${m.debit ? money(m.debit) : ''}</td><td class="num ${m.credit ? 'rv-up' : ''}">${m.credit ? money(m.credit) : ''}</td><td class="num"><b>${money(m.bal)}</b></td></tr>`).join('')}</tbody></table>`;
  return `<div id="cf-stmt">${card(x.name, `<div class="rv-tiles sm">${tile('Invoiced', 'EGP ' + M(x.invoiced), `${int(x.nInv)} invoices in the time frame`)}${tile('Paid', 'EGP ' + M(x.paid), `${int(x.nPay)} payments · last ${x.lastPay ? fDate(x.lastPay) : 'never'}`)}${tile('Left today', 'EGP ' + M(x.left), x.overdue > 0.5 ? `EGP ${M(x.overdue)} overdue, oldest ${x.oldest} days` : 'nothing overdue', x.overdue > 0.5 ? 'rv-hi' : '')}${tile('Days of sales owed', x.days === null ? '–' : int(x.days), 'unpaid ÷ average daily invoicing, last 90 days')}</div>
    ${chart}
    <div class="rv-tools">${seg('view', S.view, [['open', `Open invoices (${open.length})`], ['pays', `Payments (${pays.length})`], ['moves', `Statement (${moves.length})`]])}${x.rep ? `<span class="muted">Salesperson: ${e(x.rep)}</span>` : ''}${exportBtn('stmt')}</div>
    <div class="tablewrap">${table}</div>${pager('mPage', page, pages)}`, '<button class="btn sm" data-cf="sel" data-v="">Close</button>',
    'The statement starts from the balance at the start of the time frame (worked out back from what is owed today) and adds invoices and subtracts payments in date order. Adjustments are entries on the customer account that are not bank or cash, such as write-offs, opening balances or netting; they change the balance but are not counted as paid.')}</div>`;
}

/* ---------- CSV ---------- */
function csv(what) {
  const A = compute(), q = (v) => { const s = String(v ?? ''); return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; }, r2 = (v) => Math.round((v || 0) * 100) / 100;
  let head = [], rows = [], name = what;
  if (what === 'months') { head = ['Month', 'Invoiced', 'Cash in from customers', 'Other money in', 'Paid back to customers', 'Cash out', 'Net cash', 'Bank and cash at month end']; rows = A.monthly.map((m, i) => [m.k, r2(m.inv), r2(m.cin), r2(m.other), r2(m.refunds), r2(m.cout), r2(m.net), A.closing ? r2(A.closing[i]) : '']); }
  else if (what === 'inmonths') { head = ['Month', ...SRC.filter(([k]) => S.src[k]).map((x) => x[1]), 'Other money in']; rows = A.monthly.map((m) => [m.k, ...SRC.filter(([k]) => S.src[k]).map(([k]) => r2(m.src[k])), r2(m.other)]); }
  else if (what === 'outmonths') { head = ['Paid for', ...A.months, 'Total']; rows = A.kinds.map((k) => [k, ...A.outByMonth.map((o) => r2(o[k])), r2(A.outKinds[k])]); }
  else if (what === 'in') { head = ['Date', 'From', 'Type', 'Paid into', 'Entry', 'Description', 'Amount']; rows = inRows(A).sort((a, b) => (a.d < b.d ? -1 : 1)).map((r) => [r.d, r.who, r.src ? SRC_SHORT[r.src] : r.kind, r.into, r.doc, r.label, r2(r.v)]); }
  else if (what === 'out') { head = ['Date', 'Paid to', 'For', 'Booked against', 'Paid from', 'Entry', 'Description', 'Amount']; rows = outRows(A).sort((a, b) => (a.d < b.d ? -1 : 1)).map((r) => [r.d, r.who, r.kind, r.acc, r.from, r.doc, r.label, r2(r.v)]); }
  else if (what === 'cust') { head = ['Customer', 'Type', 'Salesperson', 'Invoiced', 'Paid', 'Last payment', 'Left today', 'Overdue', 'Oldest late (days)', 'Days of sales owed']; rows = A.list.sort((a, b) => b.left - a.left).map((x) => [x.name, SRC_SHORT[x.src], x.rep, r2(x.invoiced), r2(x.paid), x.lastPay, r2(x.left), r2(x.overdue), x.oldest || '', x.days ?? '']); }
  else if (what === 'stmt') { const x = A.list.find((r) => r.pi === S.sel); if (!x) return; name = 'statement ' + x.name; head = ['Date', 'What', 'Number', 'Invoiced', 'Paid']; rows = [...A.inv.filter((r) => r[0] === x.pi).map((r) => [r[1], r[3] >= 0 ? 'Invoice' : 'Credit note', r[5], r[3] > 0 ? r2(r[3]) : '', r[3] < 0 ? r2(-r[3]) : '']), ...A.pay.filter((r) => r[0] === x.pi).map((r) => [r[1], r[5] === 1 ? 'Adjustment' : r[2] >= 0 ? 'Payment' : 'Money paid back', r[3], r[2] < 0 ? r2(-r[2]) : '', r[2] > 0 ? r2(r[2]) : ''])].sort((a, b) => (a[0] < b[0] ? -1 : 1)); }
  const text = '﻿' + [head, ...rows].map((r) => r.map(q).join(',')).join('\n');
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type: 'text/csv;charset=utf-8' })); a.download = `Cash flow - ${name} - ${A.from} to ${A.to}.csv`.replace(/[^\w .-]/g, ' '); document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
}

/* ---------- events ---------- */
const scrollTo = (id) => setTimeout(() => { const el = document.getElementById(id); el && el.scrollIntoView({ block: 'start', behavior: 'smooth' }); }, 30);
document.addEventListener('click', (ev) => {
  const b = ev.target.closest && ev.target.closest('[data-cf]'); if (!b || !RAW) return;
  const a = b.dataset.cf, v = b.dataset.v;
  if (a === 'csv') return csv(v);
  if (a === 'tab') { S.tab = v; H.rerender(); window.scrollTo({ top: 0 }); return; }
  if (a === 'preset') { S.preset = v; if (v === 'custom') { S.from = S.from || RAW.months[0]; S.to = S.to || RAW.months[RAW.months.length - 1]; } S.page = 0; S.mPage = 0; S.inPage = 0; S.wkPage = 0; S.wkm = null; }
  else if (a === 'reset') { S.preset = 'all'; S.src = { b2b: true, shop: false, market: true }; S.rep = ''; S.bank = ''; S.page = 0; S.sel = null; }
  else if (a === 'wk') { S.wk = !v || (S.wk === v && !S.wkm) ? null : v; S.wkm = null; S.wkPage = 0; H.rerender(); scrollTo('cf-outlist'); return; }
  else if (a === 'wkm') { const [k, m] = v.split('|'); S.wk = k || null; S.wkm = m || null; S.wkPage = 0; H.rerender(); scrollTo('cf-outlist'); return; }
  else if (a === 'wkBy') { S.wkBy = v; S.wkPage = 0; }
  else if (a === 'wkPage') S.wkPage = +v;
  else if (a === 'inBy') { S.inBy = v; S.inPage = 0; }
  else if (a === 'inKind') { S.inKind = v; S.inPage = 0; }
  else if (a === 'inPage') S.inPage = +v;
  else if (a === 'reppick') { S.rep = S.rep === v ? '' : v; S.page = 0; S.sel = null; }
  else if (a === 'unrep') { S.rep = ''; S.page = 0; S.sel = null; }
  else if (a === 'unbank') S.bank = '';
  else if (a === 'unall') { S.rep = ''; S.bank = ''; S.page = 0; S.sel = null; }
  else if (a === 'sort') { S.sort = v; S.page = 0; }
  else if (a === 'page') S.page = +v;
  else if (a === 'selgo') { S.tab = 'owed'; S.sel = +v; S.view = 'pays'; S.mPage = 0; H.rerender(); scrollTo('cf-stmt'); return; }
  else if (a === 'sel') { S.sel = v === '' || S.sel === +v ? null : +v; S.view = 'open'; S.mPage = 0; H.rerender(); if (S.sel !== null) scrollTo('cf-stmt'); return; }
  else if (a === 'view') { S.view = v; S.mPage = 0; }
  else if (a === 'mPage') S.mPage = +v;
  else return;
  H.rerender();
});
// typing in a search box redraws only its list, so the box keeps focus
const swap = (id, html) => { const box = document.getElementById(id); if (!box) return; const tmp = document.createElement('div'); tmp.innerHTML = html; const nb = tmp.querySelector('#' + id); if (nb) box.innerHTML = nb.innerHTML; };
document.addEventListener('input', (ev) => {
  const t = ev.target, k = t && t.dataset && t.dataset.cfi; if (!k || !RAW) return;
  if (k === 'q') { S.q = t.value; S.page = 0; swap('cf-dist', distTable(compute())); return; }
  if (k === 'inQ') { S.inQ = t.value; S.inPage = 0; swap('cf-inlist', inTab(compute())); return; }
  if (k === 'wkQ') { S.wkQ = t.value; S.wkPage = 0; swap('cf-outlist', outDetail(compute())); return; }
  if (k === 'from') S.from = t.value; else if (k === 'to') S.to = t.value;
  else if (k === 'src') { S.src = { ...S.src, [t.dataset.k]: t.checked }; S.sel = null; }
  else if (k === 'rep') { S.rep = t.value; S.sel = null; }
  else if (k === 'bank') S.bank = t.value;
  S.page = 0; S.mPage = 0; S.inPage = 0; S.wkPage = 0; H.rerender();
});
