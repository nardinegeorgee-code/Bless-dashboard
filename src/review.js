/* Sales review page (Odoo tab "review"): the monthly sales meeting, live from Odoo.
 * Data comes from api/_review.js. All filters and sliders recalculate in the browser. Styles are prefixed .rv-. */
import { analyse, filterLists, CH_SHOP, CH_MARKET } from '../api/_reviewCore.js';

let H = { money: (v) => String(Math.round(v)), esc: (s) => String(s ?? ''), rerender: () => {} };
export function initReview(h) { H = { ...H, ...h }; }

const R = { ch: 'overview', ex: false, m: null, sort: 'sales', rep: null, repView: 'orders', prodAll: false, prodPage: 0, grp: null, treeBy: 'v', treePage: 0,
  repM: [], puView: 'not', puPage: 0, q: -1, size: null, wk: 'sales', wkMode: 'day', wkMonth: null, cq: '', cPage: 0, cBy: 'o', fcF: '', fcQ: '', fcPage: 0, fcSel: null, team: null, target: null, split: null, stockDays: 100 };
let SEC = null, RAW = null, LISTS = null, MEMO = { key: '', val: null };
/* Filters (all recalculate in the browser). Online channels are off by default, like the meeting deck. */
const F = { preset: 'all', from: '', to: '', shop: false, market: false, big: true, custs: [], rep: '', team: '' };
function frame() {
  const all = RAW.months, cur = all[all.length - 1], full = all.slice(0, -1), y = cur.slice(0, 4) + '-01';
  if (F.preset === '6') return [full[Math.max(0, full.length - 6)], cur];
  if (F.preset === '3') return [full[Math.max(0, full.length - 3)], cur];
  if (F.preset === 'ytd') return [all.find((k) => k >= y) || all[0], cur];
  if (F.preset === 'm') return [cur, cur];
  if (F.preset === 'custom') return [F.from || all[0], F.to && F.to >= (F.from || all[0]) ? F.to : cur];
  return [all[0], cur];
}
function compute() {
  const [from, to] = frame(), opts = { from, to, shop: F.shop, market: F.market, big: F.big, custs: F.custs, rep: F.rep, team: F.team }, key = JSON.stringify(opts);
  if (MEMO.key !== key || MEMO.raw !== RAW) MEMO = { key, raw: RAW, val: analyse(RAW, opts) };
  return MEMO.val;
}

/* ---------- formatting ---------- */
const e = (s) => H.esc(s);
const M = (v) => { const a = Math.abs(v || 0), s = v < 0 ? '−' : ''; return a >= 1e6 ? s + (a / 1e6).toFixed(2) + 'M' : a >= 1e3 ? s + (a / 1e3).toFixed(a >= 1e5 ? 0 : 1) + 'K' : s + Math.round(a); };
const money = (v) => H.money(v);
const int = (v) => Math.round(v || 0).toLocaleString('en-US');
const pc = (v, d = 0) => (v === null || v === undefined || !isFinite(v) ? '–' : (v * 100).toFixed(d) + '%');
const ch = (a, b) => (a ? (b - a) / a : null);
const delta = (a, b, goodDown) => { const c = ch(a, b); if (c === null) return ''; const good = goodDown ? c <= 0 : c >= 0; return `<span class="rv-d ${good ? 'up' : 'down'}">${c >= 0 ? '▲' : '▼'} ${Math.abs(c * 100).toFixed(1)}%</span>`; };
const mLabel = (k, long) => new Date(k + '-15T12:00:00Z').toLocaleDateString('en-GB', { month: long ? 'long' : 'short', year: long ? 'numeric' : '2-digit', timeZone: 'UTC' });
const fDate = (d) => (d ? new Date(d + 'T12:00:00Z').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }) : '–');
const sum = (a, f) => a.reduce((x, v) => x + (f ? f(v) : v), 0);
const median = (a) => { if (!a.length) return null; const s = [...a].sort((x, y) => x - y), h = s.length >> 1; return s.length % 2 ? s[h] : (s[h - 1] + s[h]) / 2; };
const seg = (act, cur, opts) => `<div class="seg" role="group">${opts.map(([v, l]) => `<button type="button" class="${String(cur) === String(v) ? 'on' : ''}" data-rv="${act}" data-v="${e(v)}">${e(l)}</button>`).join('')}</div>`;
const tile = (l, v, sub, cls = '') => `<div class="rv-tile ${cls}"><span class="rv-tl">${e(l)}</span><b class="rv-tv">${v}</b>${sub ? `<span class="rv-ts">${sub}</span>` : ''}</div>`;
const card = (title, body, extra = '', note = '') => `<section class="panel rv-card"><div class="rv-ch"><h2>${e(title)}</h2>${extra}</div>${body}${note ? `<p class="rv-note">${note}</p>` : ''}</section>`;
const pager = (act, page, pages) => (pages > 1 ? `<div class="rv-pager"><button class="btn sm" data-rv="${act}" data-v="${page - 1}" ${page ? '' : 'disabled'}>Prev</button><span class="muted">Page ${page + 1} of ${pages}</span><button class="btn sm" data-rv="${act}" data-v="${page + 1}" ${page + 1 < pages ? '' : 'disabled'}>Next</button></div>` : '');
const heat = (v, max) => (max ? `style="--h:${Math.min(1, v / max).toFixed(3)}"` : '');
const D = () => SEC.core;
const NOBIG = () => !F.big;
const oldTag = (old) => (old ? ' <span class="rv-old">Old</span>' : '');

/* Stacked columns: items [{label, a (bottom), b (top), dash, sel, act, v, title}] */
function cols(items, opts = {}) {
  const max = Math.max(1, ...items.map((x) => (x.a || 0) + (x.b || 0) + (x.dash || 0)));
  return `<div class="rv-cols" style="--n:${items.length}">${items.map((x) => {
    const t = (x.a || 0) + (x.b || 0), hA = ((x.a || 0) / max) * 100, hB = ((x.b || 0) / max) * 100, hD = ((x.dash || 0) / max) * 100;
    return `<button type="button" class="rv-col${x.sel ? ' sel' : ''}" ${x.act ? `data-rv="${x.act}" data-v="${e(x.v)}"` : 'tabindex="-1"'} title="${e(x.title || '')}">
      <span class="rv-cv">${opts.fmt ? opts.fmt(t + (x.dash || 0)) : M(t + (x.dash || 0))}</span>
      <span class="rv-cbar">${x.dash ? `<i class="rv-dash" style="height:${hD}%"></i>` : ''}${x.b ? `<i class="rv-b" style="height:${hB}%"></i>` : ''}<i class="rv-a" style="height:${hA}%"></i></span>
      <span class="rv-cl">${e(x.label)}</span></button>`;
  }).join('')}</div>`;
}
const legend = (items) => `<div class="rv-legend">${items.map(([c, l]) => `<span><i class="rv-sw ${c}"></i>${e(l)}</span>`).join('')}</div>`;
const hbar = (share, label, value, sub = '') => `<div class="rv-hb"><div class="rv-hbt"><span>${label}</span><b>${value}</b></div><div class="rv-hbtrack"><i style="width:${Math.max(0.5, Math.min(100, share * 100)).toFixed(1)}%"></i></div>${sub ? `<span class="rv-hbs">${sub}</span>` : ''}</div>`;

/* ---------- page ---------- */
const CHAPTERS = [['overview', 'Overview'], ['change', 'Month change'], ['people', 'Salespeople'], ['products', 'Products'], ['timing', 'Order timing'], ['forecast', 'This month forecast'], ['plan', 'Target by team'], ['stock', 'Stock']];
export function reviewPage(sec) {
  if (sec.error) return `<div class="empty"><b>Could not build the sales review</b><span>${e(sec.error)}</span><button class="btn" data-act="od-refresh">Try again</button></div>`;
  if (!sec.raw) return `<div class="empty"><b>Nothing to show</b><span>The report came back empty.</span></div>`;
  if (RAW !== sec.raw) { RAW = sec.raw; LISTS = filterLists(RAW); }
  SEC = { ...compute(), stock: sec.stock, notes: sec.notes || [] };
  const ms = SEC.months, range = ms.length === 1 ? mLabel(ms[0], true) + (ms[0] === SEC.cur ? ' so far' : '') : `${mLabel(ms[0], true)} to ${mLabel(ms[ms.length - 1], true)}${ms.includes(SEC.cur) ? ' (so far)' : ''}`;
  const out = [!F.shop && SEC.left.shop ? `the Shopify web shop (${M(SEC.left.shop)})` : '', !F.market && SEC.left.market ? `Noon and Amazon (${M(SEC.left.market)})` : ''].filter(Boolean);
  const timeless = ['forecast', 'plan', 'stock'].includes(R.ch);
  const body = { overview, change, people, products, timing, forecast, plan, stock }[R.ch]();
  return `<div class="rvw">
    <header class="rv-hero"><div><p class="eyebrow">Sales review · live from Odoo</p><h1>Sales performance and ${e(mLabel(SEC.cur, true).split(' ')[0])} forecast</h1>
      <p class="muted">${e(range)}. Untaxed sales of confirmed orders.${out.length ? ` Left out: ${e(out.join(' and '))}.` : ''} All of a customer's orders on the same day count as one order.</p></div></header>
    ${filterBar(timeless)}
    <nav class="subtabs pills rv-nav" aria-label="Sales review chapters">${CHAPTERS.map(([k, l], i) => `<button class="subtab${R.ch === k ? ' on' : ''}" data-rv="ch" data-v="${k}"><span class="rv-num">${i + 1}</span>${l}</button>`).join('')}</nav>
    ${SEC.notes.length ? `<div class="rv-warn">${SEC.notes.map(e).join('<br>')}</div>` : ''}
    ${SEC.core.kpi.orders || timeless ? body : `<div class="empty"><b>No orders match these filters</b><span>Widen the time frame or remove a filter.</span><button class="btn sm" data-rv="f-reset">Clear all filters</button></div>`}</div>`;
}

/* ---------- filter bar ---------- */
function filterBar(timeless) {
  const all = RAW.months, [from, to] = frame(), opt = (k, sel) => `<option value="${k}" ${k === sel ? 'selected' : ''}>${e(mLabel(k, true))}</option>`;
  const chOk = (ch) => ch === 0 || (ch === CH_SHOP && F.shop) || (ch === CH_MARKET && F.market);
  const custOpts = LISTS.custs.filter((x) => chOk(x.ch) && (F.big || !x.big) && !F.custs.includes(x.c)).slice(0, 3000);
  const active = (F.preset !== 'all' ? 1 : 0) + (F.shop ? 1 : 0) + (F.market ? 1 : 0) + (F.big ? 0 : 1) + F.custs.length + (F.rep ? 1 : 0) + (F.team ? 1 : 0);
  const k = SEC.core.kpi;
  return `<section class="panel rv-filters" aria-label="Filters">
    <div class="rv-frow"><span class="rv-fl">Time frame</span>${seg('f-preset', F.preset, [['all', 'Last 12 months'], ['6', 'Last 6'], ['3', 'Last 3'], ['ytd', 'This year'], ['m', 'This month'], ['custom', 'Choose months']])}
      ${F.preset === 'custom' ? `<label class="rv-sel">From <select class="input" data-rvi="f-from">${all.map((m) => opt(m, from)).join('')}</select></label><label class="rv-sel">to <select class="input" data-rvi="f-to">${all.filter((m) => m >= from).map((m) => opt(m, to)).join('')}</select></label>` : ''}</div>
    <div class="rv-frow"><span class="rv-fl">Include</span>
      <label class="rv-chk"><input type="checkbox" checked disabled> Distributors and pharmacies</label>
      <label class="rv-chk"><input type="checkbox" data-rvi="f-shop" ${F.shop ? 'checked' : ''}> Shopify web shop</label>
      <label class="rv-chk"><input type="checkbox" data-rvi="f-market" ${F.market ? 'checked' : ''}> Noon and Amazon</label>
      <label class="rv-chk"><input type="checkbox" data-rvi="f-big" ${F.big ? 'checked' : ''}> The four Al-Hafez accounts</label></div>
    <div class="rv-frow"><span class="rv-fl">Who</span>
      <select class="input rv-pick" data-rvi="f-rep" aria-label="Salesperson"><option value="">All salespeople</option>${LISTS.reps.map((r) => `<option ${r === F.rep ? 'selected' : ''}>${e(r)}</option>`).join('')}</select>
      <select class="input rv-pick" data-rvi="f-team" aria-label="Team"><option value="">All teams</option>${LISTS.teams.map((t) => `<option ${t === F.team ? 'selected' : ''}>${e(t)}</option>`).join('')}</select>
      <input class="input rv-pick rv-cin" list="rv-clist" data-rvi="f-cust" placeholder="Add a distributor or customer…" aria-label="Add a distributor or customer"><datalist id="rv-clist">${custOpts.map((x) => `<option value="${e(x.c)}"></option>`).join('')}</datalist>
      ${F.custs.map((c) => `<span class="rv-chip">${e(c)}<button type="button" data-rv="f-cust-x" data-v="${e(c)}" aria-label="Remove ${e(c)}">×</button></span>`).join('')}</div>
    <div class="rv-fsum"><span>${e(String(SEC.months.length))} month${SEC.months.length === 1 ? '' : 's'} · EGP ${e(M(k.sales))} · ${int(k.orders)} orders · ${int(k.customers)} customers${timeless ? ' · <b>the time frame does not apply to this chapter</b> (it always uses the whole history)' : ''}</span>
      ${active ? `<button class="btn sm" data-rv="f-reset">Clear all filters</button>` : ''}</div>
  </section>`;
}

/* 1. Overview */
function overview() {
  const d = D(), k = d.kpi, mo = d.monthly, fullM = mo.filter((x) => x.k !== SEC.cur), full = fullM.length ? fullM : mo, P = SEC.pace;
  const best = [...full].sort((a, b) => b.sales - a.sales)[0], lf = d.change.mb, pf = d.change.ma;
  const tree = d.tree, top = tree[0], treeTot = sum(tree, (x) => x.v);
  const target = R.target ?? (SEC.target || null);
  const proj = P.day ? (P.mtd / P.day) * P.dim : 0, left = P.dim - P.day;
  const sel = R.m !== null ? mo.find((x) => x.k === R.m) : null;
  const items = mo.map((x) => ({ label: mLabel(x.k), a: x.sales - x.big, b: x.big, sel: R.m === x.k, act: 'm', v: x.k, title: `${mLabel(x.k, true)}: ${money(x.sales)}` }));
  const bullets = [
    `Best month: <b>${e(mLabel(best.k, true))}</b> at <b>${e(M(best.sales))}</b>${!NOBIG() && best.big ? ` (${e(M(best.sales - best.big))} without ${e(SEC.rules.bigLabel)})` : ''}.`,
    `${e(mLabel(lf.k, true))} was <b>${e(M(lf.sales))}</b>, ${lf.sales >= pf.sales ? 'up' : 'down'} <b>${e(M(Math.abs(lf.sales - pf.sales)))}</b> (${e(pc(Math.abs(ch(pf.sales, lf.sales) || 0), 0))}) on ${e(mLabel(pf.k, true))}.${!NOBIG() ? ` The four accounts went ${e(M(pf.big))} → ${e(M(lf.big))}; everyone else ${e(M(pf.sales - pf.big))} → ${e(M(lf.sales - lf.big))}.` : ''}`,
    !NOBIG() ? `${e(SEC.rules.bigLabel[0].toUpperCase() + SEC.rules.bigLabel.slice(1))} bought <b>${e(M(k.big))}</b>, <b>${e(pc(k.big / k.sales))}</b> of all sales. ${full.length > 1 ? `Their share swings from ${e(pc(Math.min(...full.filter((x) => x.sales).map((x) => x.big / x.sales))))} to ${e(pc(Math.max(...full.filter((x) => x.sales).map((x) => x.big / x.sales))))} a month.` : ''}` : `Without the four accounts, the top 10 customers hold <b>${e(pc(k.top10 / k.sales))}</b> of sales.`,
    top ? `<b>${e(top.g)}</b> is <b>${e(pc(top.v / treeTot))}</b> of product sales${tree[1] ? `, with ${e(tree[1].g.toLowerCase())} next at ${e(pc(tree[1].v / treeTot))}` : ''}.` : '',
    `This month so far: <b>${e(M(P.mtd))}</b> in ${P.day} days, against <b>${e(M(P.lastSame))}</b> by the same day last month. ${SEC.forecast.will} customers are forecast to order this month.`,
  ].filter(Boolean);
  return `<div class="rv-tiles">
      ${tile('Sales in this time frame', 'EGP ' + M(k.sales), `${int(k.orders)} orders · ${int(k.customers)} customers`)}
      ${tile('Average order', money(k.avg), 'per customer order day')}
      ${NOBIG() ? tile('Top 10 customers', pc(k.top10 / k.sales), 'share of sales') : tile('The four accounts', pc(k.big / k.sales), 'EGP ' + M(k.big) + ' of sales', 'rv-hi')}
      ${tile('Biggest customer', k.topCust ? pc(k.topCust.v / k.sales) : '–', k.topCust ? e(k.topCust.c) : '')}
    </div>
    <div class="rv-two">
      ${card('What the numbers say', `<ul class="rv-bul">${bullets.map((b) => `<li>${b}</li>`).join('')}</ul>`)}
      ${card(`${mLabel(SEC.cur, true)} so far`, `<div class="rv-pace"><div><span class="rv-tl">Sales to day ${P.day} of ${P.dim}</span><b class="rv-tv">EGP ${e(M(P.mtd))}</b>${delta(P.lastSame, P.mtd)} <span class="muted">vs ${e(M(P.lastSame))} by day ${P.day} last month</span></div>
        <div><span class="rv-tl">At this pace the month ends at</span><b class="rv-tv sm">EGP ${e(M(proj))}</b></div>
        ${target ? `<div class="rv-prog"><i style="width:${Math.min(100, (P.mtd / target) * 100).toFixed(1)}%"></i></div><p class="muted">${e(pc(P.mtd / target))} of the ${e(M(target))} target. ${target > P.mtd && left > 0 ? `Needs <b>${e(M((target - P.mtd) / left))}</b> a day for the remaining ${left} days.` : target <= P.mtd ? 'Target reached.' : ''}</p>` : `<p class="muted">No monthly targets are set for this month. Set them on the Salespeople tab, or move the target slider on "Target by team".</p>`}</div>`)}
    </div>
    ${card('Monthly sales' + (NOBIG() ? ' without the four accounts' : ', with and without the four accounts'), `${NOBIG() ? '' : legend([['a', 'Everyone else'], ['b', 'The four accounts']])}${cols(items)}
      ${sel ? (() => { const i = mo.indexOf(sel), pv = mo[i - 1]; return `<div class="rv-detail"><b>${e(mLabel(sel.k, true))}${sel.k === SEC.cur ? ' (so far)' : ''}</b><div class="rv-dg">
        <span>Sales<b>${money(sel.sales)}</b>${pv ? delta(pv.sales, sel.sales) : ''}</span>${NOBIG() ? '' : `<span>The four accounts<b>${money(sel.big)}</b>${e(pc(sel.sales ? sel.big / sel.sales : 0))} of the month</span><span>Without them<b>${money(sel.sales - sel.big)}</b>${pv ? delta(pv.sales - pv.big, sel.sales - sel.big) : ''}</span>`}
        <span>Orders<b>${int(sel.orders)}</b>${pv ? delta(pv.orders, sel.orders) : ''}</span><span>Customers<b>${int(sel.clients)}</b>${pv ? delta(pv.clients, sel.clients) : ''}</span></div></div>`; })() : '<p class="rv-hint">Click a month to see its sales, the change on the month before, the share of the four accounts, orders and customers.</p>'}`)}`;
}

/* 2. Month change */
function change() {
  const d = D(), c = d.change, A = c.ma, B = c.mb, diff = B.sales - A.sales;
  const noBig = NOBIG() || !(A.big || B.big);
  const wk = (w, k) => w.map((x, i) => ({ label: `${mLabel(k).split(' ')[0]} W${i + 1}`, a: x.rest, b: x.big, title: `${['1–7', '8–14', '15–21', '22–end'][i]} ${mLabel(k, true)}` }));
  const weeks = [...wk(c.weeksA, c.a), ...wk(c.weeksB, c.b)], wTot = sum(c.weeksA, (x) => x.big + x.rest), peak = c.weeksA.map((x) => x.big + x.rest), pk = peak.indexOf(Math.max(...peak));
  const gRows = c.groups.map((g) => `<tr><td>${e(g.g)}</td><td class="num">${e(M(g.a))}</td><td class="num">${e(M(g.b))}</td><td class="num ${g.b >= g.a ? 'rv-up' : 'rv-down'}">${g.b >= g.a ? '+' : '−'}${e(M(Math.abs(g.b - g.a)))}</td><td class="num">${delta(g.a, g.b)}</td></tr>`).join('');
  const mv = (list) => list.map((x) => `<tr><td>${e(x.c)}${x.big ? ' <span class="rv-old">Big 4</span>' : ''}</td><td class="num">${e(M(x.a))}</td><td class="num">${e(M(x.b))}</td><td class="num ${x.b >= x.a ? 'rv-up' : 'rv-down'}">${x.b >= x.a ? '+' : '−'}${e(M(Math.abs(x.b - x.a)))}</td></tr>`).join('');
  return `<div class="rv-big"><div class="rv-bign ${diff < 0 ? 'down' : 'up'}">${diff < 0 ? '−' : '+'}${e(pc(Math.abs(ch(A.sales, B.sales) || 0)))}</div><div><h2>Why sales ${diff < 0 ? 'fell' : 'rose'} from ${e(mLabel(c.a, true).split(' ')[0])} to ${e(mLabel(c.b, true).split(' ')[0])}</h2><p class="muted">${e(M(A.sales))} → ${e(M(B.sales))}, ${e(M(Math.abs(diff)))} ${diff < 0 ? 'less' : 'more'}.</p></div></div>
    ${noBig ? '' : `<div class="rv-tiles">${tile('The four accounts', `${M(A.big)} → ${M(B.big)}`, delta(A.big, B.big), 'rv-hi')}${tile('Everyone else', `${M(A.sales - A.big)} → ${M(B.sales - B.big)}`, delta(A.sales - A.big, B.sales - B.big))}${tile('Orders', `${int(A.orders)} → ${int(B.orders)}`, delta(A.orders, B.orders))}${tile('Customers', `${int(A.clients)} → ${int(B.clients)}`, delta(A.clients, B.clients))}</div>`}
    ${card('Weekly sales, ' + mLabel(c.a, true) + ' and ' + mLabel(c.b, true), `${noBig ? '' : legend([['a', 'Everyone else'], ['b', 'The four accounts']])}${cols(weeks)}`, '', `The busiest week of ${e(mLabel(c.a, true))} was week ${pk + 1} at ${e(M(peak[pk]))}, ${e(pc(wTot ? peak[pk] / wTot : 0))} of the month. Weeks are days 1–7, 8–14, 15–21 and 22 to the end of the month.`)}
    <div class="rv-two">${card('Product groups that moved most', `<div class="tablewrap"><table class="dt"><thead><tr><th>Group</th><th class="num">${e(mLabel(c.a))}</th><th class="num">${e(mLabel(c.b))}</th><th class="num">Change</th><th class="num">%</th></tr></thead><tbody>${gRows}</tbody></table></div>`)}
    ${card('Customers who moved most', `<h3 class="rv-h3">Bought less</h3><div class="tablewrap"><table class="dt"><thead><tr><th>Customer</th><th class="num">${e(mLabel(c.a))}</th><th class="num">${e(mLabel(c.b))}</th><th class="num">Change</th></tr></thead><tbody>${mv(c.down)}</tbody></table></div><h3 class="rv-h3">Bought more</h3><div class="tablewrap"><table class="dt"><thead><tr><th>Customer</th><th class="num">${e(mLabel(c.a))}</th><th class="num">${e(mLabel(c.b))}</th><th class="num">Change</th></tr></thead><tbody>${mv(c.up)}</tbody></table></div>`)}</div>`;
}

/* 3. Salespeople */
function people() {
  const d = D(), months = SEC.months, qs = SEC.quarters.slice(-3), qOff = SEC.quarters.length - qs.length;
  let reps = [...d.reps]; if (R.sort === 'cust') reps.sort((a, b) => b.customers - a.customers); else if (R.sort === 'name') reps.sort((a, b) => a.rep.localeCompare(b.rep));
  const maxC = Math.max(1, ...reps.flatMap((r) => r.clients));
  const tot = (q, f) => sum(d.reps, (r) => r.quarters[qOff + q][f] || 0);
  const rows = reps.map((r) => `<tr class="${r.old ? 'rv-oldrow' : ''}${R.rep === r.rep ? ' rv-selrow' : ''}"><td><button class="rv-link" data-rv="rep" data-v="${e(r.rep)}">${e(r.rep)}</button>${oldTag(r.old)}</td>
    ${r.clients.map((v, i) => `<td class="num rv-heat" ${heat(v, maxC)}>${v ? `<button class="rv-cell" data-rv="repm" data-v="${e(r.rep)}|${months[i]}" title="${e(r.rep)}, ${e(mLabel(months[i], true))}">${v}</button>` : ''}</td>`).join('')}
    ${qs.map((q, i) => { const x = r.quarters[qOff + i]; return `<td class="num rv-q">${x.new || ''}</td><td class="num">${x.repeat || ''}</td><td class="num rv-lost">${x.lost || ''}</td>`; }).join('')}
    <td class="num"><b>${e(M(r.sales))}</b></td></tr>`).join('');
  const sel = R.rep && repSel();
  return `${card('Customers per salesperson by month and quarter', `<div class="rv-tools">${seg('sort', R.sort, [['sales', 'Biggest sales'], ['cust', 'Most customers'], ['name', 'Name A–Z']])}<span class="muted">Click a name, or a number to open that person on that month.</span></div>
    <div class="tablewrap"><table class="dt rv-ppl"><thead><tr><th rowspan="2">Salesperson</th><th colspan="${months.length}" class="rv-gh">Customers who ordered each month</th>${qs.map((q) => `<th colspan="3" class="rv-gh">${e(q)}</th>`).join('')}<th rowspan="2" class="num">Sales</th></tr>
    <tr>${months.map((k) => `<th class="num">${e(mLabel(k).split(' ')[0])}</th>`).join('')}${qs.map(() => '<th class="num rv-q">New</th><th class="num">Repeat</th><th class="num">Lost</th>').join('')}</tr></thead>
    <tbody>${rows}</tbody><tfoot><tr><td><b>All</b></td>${months.map((k, i) => `<td class="num">${int(sum(d.reps, (r) => r.clients[i]))}</td>`).join('')}${qs.map((q, i) => `<td class="num rv-q">${int(tot(i, 'new'))}</td><td class="num">${int(tot(i, 'repeat'))}</td><td class="num">${int(tot(i, 'lost'))}</td>`).join('')}<td class="num"><b>${e(M(sum(d.reps, (r) => r.sales)))}</b></td></tr></tfoot></table></div>`, '',
    `New = first order with that salesperson in this period. Lost = ordered with them the quarter before but not in this quarter. The first quarter counts everyone as new because the data starts there, and the current quarter is not finished, so its Lost figure will fall as customers order again. Rows marked <span class="rv-old">Old</span> are the old salesperson team.`)}
    ${sel ? repDetail(sel) : ''}`;
}
function repSel() {
  const base = D().reps.find((r) => r.rep === R.rep); if (!R.repM.length) return base;
  const [from, to] = frame(), A = analyse(RAW, { from, to, only: R.repM, shop: F.shop, market: F.market, big: F.big, custs: F.custs, rep: R.rep, team: F.team });
  return A.core.reps.find((r) => r.rep === R.rep) || { ...base, sales: 0, orders: 0, invoiced: 0, customers: 0, nProducts: 0, prods: [], prodTotal: 0, top10: [], lostList: [], none: true };
}
function repDetail(r) {
  const ms = SEC.months, pick = R.repM, label = pick.length ? pick.map((k) => mLabel(k, true)).join(', ') : 'the whole time frame';
  const mbar = `<div class="rv-mbar"><span class="rv-fl">Months</span><button type="button" class="rv-mchip${pick.length ? '' : ' on'}" data-rv="repm-all">All months</button>${ms.map((k) => `<button type="button" class="rv-mchip${pick.includes(k) ? ' on' : ''}" data-rv="repm-t" data-v="${k}">${e(mLabel(k))}</button>`).join('')}<span class="muted rv-mhint">Click one month, or several to add them together.</span></div>`;
  const tabs = seg('repView', R.repView, [['orders', 'Top 10 orders'], ['lost', 'Lost customers'], ['prods', 'Products']]);
  let body = '';
  if (R.repView === 'orders') body = `<div class="tablewrap"><table class="dt"><thead><tr><th>Order</th><th>Customer</th><th>Date</th><th class="num">Untaxed</th><th>Invoice</th></tr></thead><tbody>${r.top10.map((o) => `<tr><td class="mono">${e(o.name)}</td><td>${e(o.c)}</td><td>${e(fDate(o.d))}</td><td class="num">${money(o.v)}</td><td><span class="st st-${o.inv === 'invoiced' ? 'ok' : o.inv === 'to invoice' ? 'warn' : 'bad'}">${o.inv === 'invoiced' ? 'Invoiced' : o.inv === 'to invoice' ? 'To invoice' : 'No invoice'}</span></td></tr>`).join('')}</tbody></table></div>`;
  else if (R.repView === 'lost') body = r.lostList.length ? `<p class="muted">Customers who ordered last quarter and not yet this quarter, biggest first.</p><div class="tablewrap"><table class="dt"><thead><tr><th>Customer</th><th>Last order</th><th class="num">Sales in this period</th></tr></thead><tbody>${r.lostList.map((x) => `<tr><td>${e(x.c)}</td><td>${e(fDate(x.last))}</td><td class="num">${money(x.v)}</td></tr>`).join('')}</tbody></table></div>` : '<p class="muted">No lost customers this quarter.</p>';
  else {
    const sold = r.prods, have = new Set(sold.map((x) => x.p)), zero = (D().prodUse.catList || []).filter((x) => !have.has(x.p)).map((x) => ({ ...x, zero: true }));
    const mode = R.prodAll === 2 ? 2 : R.prodAll ? 1 : 0, all = mode === 2 ? zero : mode === 1 ? [...sold, ...zero] : sold.slice(0, 10);
    const per = 12, pages = Math.ceil(all.length / per), page = Math.min(R.prodPage, Math.max(0, pages - 1)), list = mode ? all.slice(page * per, page * per + per) : all;
    const top10 = sum(sold.slice(0, 10), (x) => x.v), other = r.prodTotal - top10, cat = sold.length + zero.length;
    const row = (x) => {
      if (x.zero) return `<div class="rv-prow rv-zero">${hbar(0, e(x.p), '0 · <span class="rv-nosold">Not sold</span>', e(x.g))}<div class="rv-by"><span class="rv-byl">Not sold by ${e(r.rep)} in these months</span><span class="rv-byc">Company sales <b>${e(M(x.v))}</b></span><span class="rv-byc">bought by <b>${int(x.buyers)}</b> customer${x.buyers === 1 ? '' : 's'}</span></div></div>`;
      const key = r.rep + '|' + x.p, open = R.byOpen === key, by = x.by || [], show = open ? by : by.slice(0, 3);
      return `<div class="rv-prow">${hbar(r.prodTotal ? x.v / r.prodTotal : 0, e(x.p), `${e(M(x.v))} · ${e(pc(r.prodTotal ? x.v / r.prodTotal : 0, 1))}`, `${int(x.u)} units · ${e(x.g)}`)}
          <div class="rv-by"><span class="rv-byl">${by.length} distributor${by.length === 1 ? '' : 's'}</span>${show.map((d) => `<span class="rv-byc" title="${e(d.c)}: ${int(d.u)} units, ${e(money(d.v))}"><b><bdi>${e(d.c)}</bdi></b> <span dir="ltr">${int(d.u)} units · ${e(M(d.v))}</span></span>`).join('')}${by.length > 3 ? `<button type="button" class="rv-link" data-rv="byOpen" data-v="${e(key)}">${open ? 'Show fewer' : `+${by.length - 3} more`}</button>` : ''}</div></div>`;
    };
    body = `<div class="rv-puhead"><div><b>${int(sold.length)}</b><span>products sold</span></div><div class="no"><b>${int(zero.length)}</b><span>products not sold</span></div><div><b>${e(pc(cat ? sold.length / cat : 0))}</b><span>of the ${int(cat)} products the company sells</span></div></div>
      <div class="rv-tools">${seg('prodAll', mode, [[0, 'Top 10'], [1, `All products (${cat})`], [2, `Not sold (${zero.length})`]])}<span class="muted">Top 10 = ${e(pc(r.prodTotal ? top10 / r.prodTotal : 0))} of their product sales${mode === 1 ? ' · products not sold are at the end' : ''}</span></div>
      <div class="rv-hbs-list">${list.map(row).join('')}
      ${!mode && other > 0 ? hbar(other / r.prodTotal, 'All other products', `${e(M(other))} · ${e(pc(other / r.prodTotal, 1))}`) : ''}${mode === 2 && !zero.length ? '<p class="muted">Every product the company sells was sold.</p>' : ''}</div>${mode ? pager('prodPage', page, pages) : ''}`;
  }
  return card(r.rep + (r.old ? ' (old team)' : '') + ' · ' + label, `${mbar}${r.none ? '<p class="muted">No orders in the months picked.</p>' : ''}<div class="rv-tiles sm">${tile('Sales', 'EGP ' + M(r.sales))}${tile('Orders', int(r.orders), `${int(r.invoiced)} fully invoiced (${pc(r.orders ? r.invoiced / r.orders : 0)})`)}${tile('Customers', int(r.customers))}${tile('Products sold', int(r.nProducts))}</div>${tabs}${body}`, `<button class="btn sm" data-rv="rep" data-v="">Close</button>`,
    'An order counts as invoiced only when all of it is invoiced. Order counts here are sales order numbers, so they are higher than the customer-day counts elsewhere.');
}

/* 4. Products */
function products() {
  const t = D().tree, by = R.treeBy, tot = sum(t, (x) => x[by]), totV = sum(t, (x) => x.v), list = [...t].sort((a, b) => b[by] - a[by]);
  const g = (R.grp && t.find((x) => x.g === R.grp)) || list[0];
  const prods = [...g.prods].sort((a, b) => b[by] - a[by]), per = 10, pages = Math.ceil(prods.length / per), page = Math.min(R.treePage, Math.max(0, pages - 1)), show = prods.slice(page * per, page * per + per);
  const val = (x) => (by === 'u' ? int(x.u) + ' units' : 'EGP ' + M(x.v));
  const U = D().prodUse;
  return `<div class="rv-tiles">${tile('All products', 'EGP ' + M(totV), `${int(sum(t, (x) => x.u))} units · ${t.length} groups`)}${tile('Products used', `${int(U.used)} of ${int(U.catalog)}`, `${pc(U.catalog ? U.used / U.catalog : 0)} of the products sold · ${int(U.notUsed.length)} not used`, 'rv-hi')}${list.slice(0, 2).map((x) => tile(x.g, pc(x.v / totV), `EGP ${M(x.v)} · ${int(x.u)} units`)).join('')}</div>
    ${card('Product sales tree', `<div class="rv-tools">${seg('treeBy', by, [['v', 'Sales value'], ['u', 'Units']])}</div><div class="rv-tree"><div class="rv-tcol">${list.map((x) => `<button class="rv-tnode${x.g === g.g ? ' on' : ''}" data-rv="grp" data-v="${e(x.g)}">${hbar(tot ? x[by] / tot : 0, e(x.g), e(val(x)), `${e(pc(x.v / totV, 1))} of sales · ${x.prods.length} product${x.prods.length === 1 ? '' : 's'}`)}</button>`).join('')}</div>
      <div class="rv-tcol"><h3 class="rv-h3">${e(g.g)}</h3>${show.map((p) => hbar(g[by] ? p[by] / g[by] : 0, e(p.p), e(val(p)), `${int(p.u)} units · EGP ${M(p.v)} · ${pc(p.v / totV, 1)} of all sales`)).join('')}${pager('treePage', page, pages)}</div></div>`, '',
    'Groups follow the product codes (F-101 shampoo, F-104 leave-in cream, F-201 satin ...). Offers, bundles and kits (any name with offer, bundle, kit or buy 1 get 1) have their own group, Offers and bundles. Bonus discount lines are left out. Sachets sell in large numbers, so switch to Sales value to rank by money.')}
    ${prodUseCard(U)}`;
}

function prodUseCard(U) {
  const nv = R.puView === 'not', list = nv ? U.notUsed : U.stopped, per = 12, pages = Math.ceil(list.length / per), page = Math.min(R.puPage, Math.max(0, pages - 1)), show = list.slice(page * per, page * per + per);
  const r3 = U.recent.map((k) => mLabel(k)).join(', ');
  const rows = nv
    ? show.map((x) => `<tr><td>${e(x.p)}</td><td class="muted">${e(x.g)}</td><td class="num">${e(M(x.v))}</td><td class="num">${int(x.buyers)}</td></tr>`).join('')
    : show.map((x) => `<tr><td>${e(x.p)}</td><td class="muted">${e(x.g)}</td><td>${e(mLabel(x.last, true))}</td><td class="num">${int(x.u)}</td><td class="num">${e(M(x.v))}</td></tr>`).join('');
  const head = nv ? '<tr><th>Product</th><th>Group</th><th class="num">Company sales</th><th class="num">Customers who buy it</th></tr>' : '<tr><th>Product</th><th>Group</th><th>Last bought</th><th class="num">Units before</th><th class="num">Sales before</th></tr>';
  return card('Products not used and products stopped', `<div class="rv-tools">${seg('puView', R.puView, [['not', `Not used (${U.notUsed.length})`], ['stop', `Stopped (${U.stopped.length})`]])}<span class="muted">${nv ? 'Products the company sells that were not sold under these filters in this time frame. Best sellers first: these are the easiest to add.' : `Bought before, but not in the last 3 months of the time frame (${e(r3)}).`}</span></div>
    ${list.length ? `<div class="tablewrap"><table class="dt"><thead>${head}</thead><tbody>${rows}</tbody></table></div>${pager('puPage', page, pages)}` : `<p class="muted">${nv ? 'Every product was sold.' : 'No products stopped.'}</p>`}`, '',
    'The product list is everything sold to the included channels in the whole period (last 12 months and this month). Pick a salesperson, team or distributor in the filters to see their own gaps.');
}

/* 5. Order timing */
function timing() {
  const rows = SEC.sizeRows.filter((x) => R.q < 0 || x[1] === R.q), W = SEC.rules.waits, nB = SEC.rules.waitLabels.length;
  const bin = (w) => { if (w === null) return nB - 1; for (let i = 0; i < W.length; i++) if (w <= W[i]) return i; return W.length; };
  const grid = SEC.rules.sizeLabels.map(() => Array(nB).fill(0)); for (const x of rows) grid[x[0]][bin(x[2])]++;
  const maxCell = Math.max(1, ...grid.map((r) => Math.max(...r.slice(0, -1))));
  const sizeRows = SEC.rules.sizeLabels.map((l, i) => { const rs = rows.filter((x) => x[0] === i), done = rs.filter((x) => x[2] !== null); return { l, i, n: rs.length, med: median(done.map((x) => x[2])), re: rs.length ? done.length / rs.length : null }; });
  const pool = R.size === null ? rows : rows.filter((x) => x[0] === R.size), cc = new Map(); for (const x of pool) cc.set(x[3], (cc.get(x[3]) || 0) + 1);
  const topC = [...cc.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([ci, n]) => `${e((SEC.customers[ci] || {}).c || '')} (${n})`);
  const heatTable = `<div class="tablewrap"><table class="dt rv-heatt"><thead><tr><th>Order size</th>${SEC.rules.waitLabels.map((l) => `<th class="num">${e(l)}</th>`).join('')}<th class="num">Orders</th><th class="num">Median wait</th><th class="num">Reordered</th></tr></thead><tbody>
    ${sizeRows.map((s) => `<tr class="${R.size === s.i ? 'rv-selrow' : ''}"><td><button class="rv-link" data-rv="size" data-v="${s.i}">${e(s.l)}</button></td>${grid[s.i].map((v, j) => `<td class="num ${j === nB - 1 ? 'rv-none' : 'rv-heat'}" ${j === nB - 1 ? '' : heat(v, maxCell)}>${v || ''}</td>`).join('')}<td class="num">${int(s.n)}</td><td class="num"><b>${s.med === null ? '–' : Math.round(s.med) + ' d'}</b></td><td class="num">${pc(s.re)}</td></tr>`).join('')}</tbody></table></div>`;
  // week of the month
  const wkAll = D().weeks, fullW = wkAll.filter((m) => m.k !== SEC.cur), full = fullW.length ? fullW : wkAll, months = R.wkMonth ? wkAll.filter((x) => x.k === R.wkMonth) : full, f = R.wk === 'sales' ? 'sales' : 'orders';
  const w4 = [0, 1, 2, 3].map((i) => { const v = sum(months, (m) => m.w[i][f]), dd = sum(months, (m) => m.w[i].days); return R.wkMode === 'day' ? (dd ? v / dd : 0) : v; });
  const best = w4.indexOf(Math.max(...w4)), fmt = R.wk === 'sales' ? M : (v) => (R.wkMode === 'day' ? v.toFixed(1) : int(v));
  const wkCols = cols(w4.map((v, i) => ({ label: ['Week 1 (1–7)', 'Week 2 (8–14)', 'Week 3 (15–21)', 'Week 4 (22–end)'][i], a: v, sel: i === best })), { fmt });
  const mMax = Math.max(1, ...wkAll.flatMap((m) => m.w.map((x) => x[f])));
  const mTable = `<div class="tablewrap"><table class="dt"><thead><tr><th>Month</th><th class="num">W1</th><th class="num">W2</th><th class="num">W3</th><th class="num">W4</th><th class="num">Total</th></tr></thead><tbody>
    <tr class="${R.wkMonth ? '' : 'rv-selrow'}"><td><button class="rv-link" data-rv="wkMonth" data-v="">All full months</button></td>${[0, 1, 2, 3].map((i) => `<td class="num">${R.wk === 'sales' ? M(sum(full, (m) => m.w[i].sales)) : int(sum(full, (m) => m.w[i].orders))}</td>`).join('')}<td class="num"><b>${R.wk === 'sales' ? M(sum(full, (m) => sum(m.w, (x) => x.sales))) : int(sum(full, (m) => sum(m.w, (x) => x.orders)))}</b></td></tr>
    ${wkAll.map((m) => `<tr class="${R.wkMonth === m.k ? 'rv-selrow' : ''}"><td><button class="rv-link" data-rv="wkMonth" data-v="${m.k}">${e(mLabel(m.k, true))}${m.k === SEC.cur ? ' (so far)' : ''}</button></td>${m.w.map((x) => `<td class="num rv-heat" ${heat(x[f], mMax)}>${R.wk === 'sales' ? M(x.sales) : int(x.orders)}</td>`).join('')}<td class="num">${R.wk === 'sales' ? M(sum(m.w, (x) => x.sales)) : int(sum(m.w, (x) => x.orders))}</td></tr>`).join('')}</tbody></table></div>`;
  return `${card('Order size and the wait for the next order', `<div class="rv-tools">${seg('q', R.q, [[-1, 'All quarters'], ...SEC.quarters.map((q, i) => [i, q])])}</div>${heatTable}
      <div class="rv-detail"><b>${R.size === null ? 'All order sizes' : e(SEC.rules.sizeLabels[R.size])}${R.q >= 0 ? ' · ' + e(SEC.quarters[R.q]) : ''}</b><span class="muted">${int(pool.length)} orders from ${int(cc.size)} customers. Most orders: ${topC.join(', ') || '–'}.</span></div>`, '',
    'The wait is the days from an order to the same customer\'s next order. "None yet" means no later order so far: recent orders have simply had less time, so read it with that in mind. Darker cells are the most common wait for that size.')}
    ${card('Orders and sales by week of the month', `<div class="rv-tools">${seg('wk', R.wk, [['sales', 'Sales value'], ['orders', 'Orders']])}${seg('wkMode', R.wkMode, [['day', 'Per day'], ['total', 'Total']])}<span class="muted">${R.wkMonth ? e(mLabel(R.wkMonth, true)) : 'All full months'}</span></div>${wkCols}${mTable}`, '',
    'Week 4 runs from day 22 to the end of the month, so it has 7 to 10 days. Use Per day to compare weeks fairly. Click a month to see its four weeks.')}
    ${custTable()}`;
}
function custTable() {
  const q = R.cq.trim().toLowerCase(), months = SEC.months, list = SEC.customers.filter((c) => (!q || c.c.toLowerCase().includes(q) || c.rep.toLowerCase().includes(q))).sort((a, b) => b.tot - a.tot);
  const per = 15, pages = Math.ceil(list.length / per), page = Math.min(R.cPage, Math.max(0, pages - 1)), show = list.slice(page * per, page * per + per), byS = R.cBy === 's';
  return card('Customers by month', `<div class="rv-tools"><input class="input rv-search" type="search" placeholder="Search a customer or salesperson" value="${e(R.cq)}" data-rvi="cq">${seg('cBy', R.cBy, [['o', 'Orders'], ['s', 'Sales value']])}<span class="muted">${int(list.length)} customers</span></div>
    <div id="rv-cust"><div class="tablewrap"><table class="dt"><thead><tr><th>Customer</th><th>Salesperson</th>${months.map((k) => `<th class="num">${e(mLabel(k).split(' ')[0])}</th>`).join('')}<th class="num">Orders</th><th class="num">Sales</th></tr></thead><tbody>
    ${show.map((c) => `<tr><td>${e(c.c)}${c.big ? ' <span class="rv-old">Big 4</span>' : ''}</td><td class="muted">${e(c.rep)}</td>${months.map((k, i) => `<td class="num">${byS ? (c.s[i] ? M(c.s[i]) : '') : c.o[i] || ''}</td>`).join('')}<td class="num">${int(c.n)}</td><td class="num"><b>${e(M(c.tot))}</b></td></tr>`).join('')}</tbody></table></div>${pager('cPage', page, pages)}</div>`);
}

/* 6. Forecast */
function forecast() {
  const FC = SEC.forecast, q = R.fcQ.trim().toLowerCase();
  let list = FC.list; if (R.fcF === 'will') list = list.filter((x) => x.will); else if (R.fcF === 'not') list = list.filter((x) => !x.will); else if (R.fcF === 'done') list = list.filter((x) => x.mtd > 0);
  if (q) list = list.filter((x) => x.c.toLowerCase().includes(q) || x.rep.toLowerCase().includes(q));
  const bt = FC.backtest.filter((x) => x.acc !== null), acc = bt.length ? sum(bt, (x) => x.acc) / bt.length : null;
  const months = FC.months, mTot = FC.mTot;
  const chart = cols(months.map((k, i) => (i === months.length - 1 ? { label: mLabel(k) + ' ▸', a: mTot[i], dash: Math.max(0, FC.worth - mTot[i]), title: 'Solid: ordered so far. Dashed: forecast still to come.' } : { label: mLabel(k), a: mTot[i] })));
  const per = 15, pages = Math.ceil(list.length / per), page = Math.min(R.fcPage, Math.max(0, pages - 1)), show = list.slice(page * per, page * per + per);
  return `<div class="rv-tiles">${tile('Forecast to order', int(FC.will), `of ${int(FC.list.length)} customers`, 'rv-hi')}${tile('Their typical month', 'EGP ' + M(FC.worth), 'if each orders their usual amount')}${tile('Expected value', 'EGP ' + M(FC.expected), 'chance × typical month, all customers')}${tile('Already ordered this month', int(FC.already), 'EGP ' + M(FC.alreadyV))}${tile('Forecast accuracy', acc === null ? '–' : acc.toFixed(0) + '%', bt.map((x) => `${mLabel(x.k)} ${x.acc.toFixed(0)}%`).join(' · '))}</div>
    ${card('Monthly order value of these customers', `${legend([['a', 'Ordered'], ['dash', 'Forecast still to come']])}${chart}`)}
    ${card('Order forecast by customer', `<div class="rv-tools">${seg('fcF', R.fcF, [['', 'All'], ['will', 'Forecast to order'], ['not', 'Not forecast'], ['done', 'Already ordered this month']])}<input class="input rv-search" type="search" placeholder="Search a customer or salesperson" value="${e(R.fcQ)}" data-rvi="fcQ"></div>
      <div id="rv-fc">${fcList(show, page, pages)}</div>`, '',
    `A customer's chance is how often they ordered in the months after their first order, with recent months counting more. At ${pc(SEC.rules.chance)} or more they are forecast to order. Their typical month is the median of their last 4 months with an order. Accuracy is tested by forecasting each of the last ${bt.length} months without seeing it. The old salesperson team and their customers are left out${FC.left.length ? ` (${FC.left.map(e).join(', ')})` : ''}. The time frame does not change the forecast; the other filters do.`)}`;
}
function fcList(show, page, pages) {
  const months = SEC.forecast.months;
  return `<div class="tablewrap"><table class="dt"><thead><tr><th>Customer</th><th>Salesperson</th><th>Team</th><th>Chance</th><th class="num">Typical month</th><th class="num">Expected</th><th>Last order</th><th class="num">This month so far</th></tr></thead><tbody>
    ${show.map((x) => { const c = x, open = R.fcSel === x.c, mx = Math.max(1, ...c.s, x.spend); return `<tr class="rv-click${open ? ' rv-selrow' : ''}" data-rv="fcSel" data-v="${e(x.c)}"><td>${e(c.c)}${c.big ? ' <span class="rv-old">Big 4</span>' : ''}</td><td>${e(x.rep)}</td><td class="muted">${e(x.team)}</td>
      <td><span class="rv-chance ${x.will ? 'yes' : ''}"><i style="width:${(x.p * 100).toFixed(0)}%"></i></span> ${pc(x.p)}</td><td class="num">${money(x.spend)}</td><td class="num">${money(x.exp)}</td><td>${e(fDate(x.last))}</td><td class="num">${x.mtd ? money(x.mtd) : '–'}</td></tr>
      ${open ? `<tr class="rv-exp"><td colspan="8"><div class="rv-spark">${c.s.map((v, i) => `<span title="${e(mLabel(months[i], true))}: ${e(money(v))}"><i style="height:${((v / mx) * 100).toFixed(0)}%"></i><em>${e(mLabel(months[i]).split(' ')[0])}</em></span>`).join('')}<span class="fc" title="Forecast: ${e(money(x.spend))} at a ${pc(x.p)} chance"><i style="height:${((x.spend / mx) * 100).toFixed(0)}%"></i><em>Forecast</em></span></div><p class="muted">${int(c.n)} order days in this period · ${int(x.since)} days since the last order.</p></td></tr>` : ''}`; }).join('')}</tbody></table></div>${pager('fcPage', page, pages)}`;
}

/* 7. Target by team */
function planState() {
  const P = SEC.plan, sales = sum(P, (t) => t.sales), last3 = SEC.forecast.mTot.slice(-4, -1).map((v) => ({ sales: v })), avg3 = sum(last3, (m) => m.sales) / Math.max(1, last3.length);
  const def = SEC.target || Math.ceil((avg3 * 1.2) / 5e5) * 5e5, total = R.target ?? def;
  const split = R.split || Object.fromEntries(P.map((t) => [t.team, sales ? t.sales / sales : 1 / P.length]));
  return { P, total, def, split };
}
function plan() {
  const { total, def } = planState(), max = Math.max(def * 2, total, 1e6);
  return `${card('Target for ' + mLabel(SEC.cur, true), `<div class="rv-slider"><label>Monthly target <b id="rv-tgt">EGP ${e(M(total))}</b></label><input type="range" min="0" max="${Math.round(max)}" step="100000" value="${Math.round(total)}" data-rvi="target"><span class="muted">${SEC.target ? 'Starts at the sum of the monthly targets set for each salesperson.' : 'No targets are set, so it starts at 1.2 times the average of the last 3 months.'}</span></div>`)}
    <div id="rv-plan">${planBody()}</div>`;
}
function planBody() {
  const { P, total, split } = planState(), team = R.team || (P[0] && P[0].team);
  const rows = P.map((t) => { const tg = total * (split[t.team] || 0), risk = Math.max(0, tg - t.expected); return { ...t, tg, risk, cov: tg ? t.expected / tg : null }; });
  const exp = sum(rows, (t) => t.expected), sel = rows.find((t) => t.team === team) || rows[0];
  const lst = (l, empty) => (l.length ? `<div class="tablewrap"><table class="dt"><thead><tr><th>Customer</th><th>Salesperson</th><th>Chance</th><th class="num">Typical</th><th>Last order</th></tr></thead><tbody>${l.slice(0, 15).map((x) => `<tr><td>${e(x.c)}</td><td>${e(x.rep)}</td><td>${pc(x.p)}</td><td class="num">${e(M(x.spend))}</td><td>${e(fDate(x.last))}</td></tr>`).join('')}</tbody></table></div>` : `<p class="muted">${empty}</p>`);
  return `<div class="rv-tiles">${tile('Target', 'EGP ' + M(total))}${tile('Expected from current ordering', 'EGP ' + M(exp), pc(total ? exp / total : 0) + ' of the target')}${tile('Must come from lapsed and new orders', 'EGP ' + M(Math.max(0, total - exp)), '', 'rv-hi')}</div>
    <div class="rv-teams">${rows.map((t) => `<div class="rv-team${t.team === sel.team ? ' on' : ''}"><button class="rv-teamh" data-rv="team" data-v="${e(t.team)}"><b>${e(t.team)}</b><span>${e(pc(split[t.team] || 0))} of the target</span></button>
      <div class="rv-slider sm"><input type="range" min="0" max="100" step="1" value="${Math.round((split[t.team] || 0) * 100)}" data-rvi="split" data-team="${e(t.team)}" aria-label="Share of the target for ${e(t.team)}"></div>
      <div class="rv-tg"><span>Target<b>${e(M(t.tg))}</b></span><span>Expected<b>${e(M(t.expected))}</b></span><span class="risk">At risk<b>${e(M(t.risk))}</b></span></div>
      <div class="rv-prog"><i style="width:${Math.min(100, (t.cov || 0) * 100).toFixed(0)}%"></i></div><p class="muted">Current patterns cover ${e(pc(t.cov))}.</p>
      <table class="dt rv-mem"><tbody>${t.members.map((m) => `<tr><td>${e(m.rep)}</td><td class="num">${e(pc(m.share))}</td><td class="num">${e(M(t.tg * m.share))}</td><td class="num muted" title="Expected from their customers">${e(M(m.exp))}</td></tr>`).join('')}</tbody></table></div>`).join('')}</div>
    <p class="rv-note">Each team's share starts from its sales in the last 6 full months; drag a team's slider to change it (the others adjust). Each member's share of the team target follows their share of the team's sales. "Expected" adds up each customer's chance × typical month. The old salesperson team is left out and their share goes to the rest of their team.</p>
    ${sel ? card(`Where ${sel.team} should focus`, `<p>${e(sel.team)} needs <b>${e(M(sel.tg))}</b>; current ordering should bring about <b>${e(M(sel.expected))}</b>, so <b>${e(M(sel.risk))}</b> has to come from lapsed customers and new orders. Call the Protect list first, then the Win back list.</p>
      <div class="rv-stack"><div><h3 class="rv-h3">Protect: likely to order (${sel.protect.length})</h3>${lst(sel.protect, 'Nobody in this team is forecast to order.')}</div><div><h3 class="rv-h3">Win back: repeat customers gone quiet (${sel.winback.length})</h3>${lst(sel.winback, 'No repeat customers have gone quiet.')}</div></div>`, '', `Win back = 2 or more orders, nothing for ${SEC.rules.winbackDays} days or more and under a ${pc(SEC.rules.chance)} chance. Their typical month is the most they are likely to bring back, not a forecast.`) : ''}`;
}

/* 8. Stock */
function stock() {
  const S = SEC.stock; if (!S) return card('Stock', '<p class="muted">Stock could not be read from Odoo.</p>');
  return `<div class="rv-tiles">${tile('Stock at sales price', 'EGP ' + M(S.atSale), 'list price without VAT')}${tile('Stock at cost', 'EGP ' + M(S.atCost), `${int(S.units)} units · ${int(S.items)} products`)}${tile('Sales, last 30 days', 'EGP ' + M(S.sales30), 'all customers')}${tile('Days of stock', S.days === null ? '–' : int(S.days), 'at the last 30 days\' pace', 'rv-hi')}</div>
    ${card('Sales needed to bring stock down', `<div class="rv-slider"><label>Target days of stock <b id="rv-sdays">${R.stockDays} days</b></label><input type="range" min="30" max="200" step="5" value="${R.stockDays}" data-rvi="stockDays"></div><div id="rv-stock">${stockBody()}</div>`, '',
      'Days of stock = average stock × 31 ÷ the month\'s sales, both at sales price. Without restocking, stock falls by what is sold, so the average is the start minus half the month\'s sales.')}
    <div class="rv-stack">${card('Stock by product group', `<div class="rv-hbs-list">${S.groups.map((g) => hbar(S.atSale ? g.v / S.atSale : 0, e(g.g), 'EGP ' + e(M(g.v)), pc(S.atSale ? g.v / S.atSale : 0, 1))).join('')}</div>`)}
    ${card('Biggest stock positions', `<div class="tablewrap"><table class="dt"><thead><tr><th>Product</th><th class="num">Units</th><th class="num">At sales price</th><th class="num">Days of cover</th></tr></thead><tbody>${S.top.map((x) => `<tr><td>${e(x.p)}</td><td class="num">${int(x.q)}</td><td class="num">${e(M(x.atSale))}</td><td class="num ${x.cover === null || x.cover > 180 ? 'rv-down' : ''}">${x.cover === null ? 'No sales' : int(x.cover)}</td></tr>`).join('')}</tbody></table></div>`, '', 'Days of cover = units in stock ÷ units sold per day over the last 90 days.')}</div>`;
}
function stockBody() {
  const S = SEC.stock, D_ = R.stockDays, noRe = (31 * S.atSale) / (D_ + 15.5), flat = (31 * S.atSale) / D_, tgt = R.target ?? SEC.target;
  const daysAt = (x) => (x ? Math.round(((S.atSale - x / 2) * 31) / x) : null);
  return `<div class="rv-tiles">${tile('No new stock bought', 'EGP ' + M(noRe), `ends the month with EGP ${M(Math.max(0, S.atSale - noRe))} of stock`)}${tile('Stock held flat by restocking', 'EGP ' + M(flat), 'sales needed this month')}${tgt ? tile('At the monthly target', daysAt(tgt) === null ? '–' : int(daysAt(tgt)) + ' days', `EGP ${M(tgt)} target, no restocking`) : ''}</div>`;
}

/* ---------- events ---------- */
function filtered() { Object.assign(R, reset, { q: -1, split: null, team: null, repM: [] }); H.rerender(); }
const reset = { puPage: 0, m: null, rep: null, prodPage: 0, treePage: 0, size: null, wkMonth: null, cPage: 0, fcPage: 0, fcSel: null };
document.addEventListener('click', (ev) => {
  const b = ev.target.closest && ev.target.closest('[data-rv]'); if (!b || !SEC || !document.querySelector('.rvw')) return;
  const a = b.dataset.rv, v = b.dataset.v;
  if (a === 'f-preset') { F.preset = v; if (v === 'custom') { const [f0, t0] = [RAW.months[0], RAW.months[RAW.months.length - 1]]; F.from = F.from || f0; F.to = F.to || t0; } filtered(); return; }
  if (a === 'f-cust-x') { F.custs = F.custs.filter((c) => c !== v); filtered(); return; }
  if (a === 'f-reset') { Object.assign(F, { preset: 'all', from: '', to: '', shop: false, market: false, big: true, custs: [], rep: '', team: '' }); filtered(); return; }
  if (a === 'ch') { R.ch = v; Object.assign(R, reset); H.rerender(); window.scrollTo(0, 0); return; }
  if (a === 'm') R.m = R.m === v ? null : v;
  else if (a === 'sort') R.sort = v;
  else if (a === 'rep') { R.rep = R.rep === v || !v ? null : v; R.prodPage = 0; R.repM = []; }
  else if (a === 'repm') { const [rp, m] = v.split('|'); R.rep = rp; R.repM = [m]; R.prodPage = 0; H.rerender(); const el = document.querySelector('.rv-mbar'); if (el) el.scrollIntoView({ block: 'center', behavior: 'smooth' }); return; }
  else if (a === 'repm-all') R.repM = [];
  else if (a === 'repm-t') { R.repM = R.repM.includes(v) ? R.repM.filter((k) => k !== v) : [...R.repM, v].sort(); R.prodPage = 0; }
  else if (a === 'repView') R.repView = v;
  else if (a === 'prodAll') { R.prodAll = +v; R.prodPage = 0; }
  else if (a === 'prodPage') R.prodPage = +v;
  else if (a === 'treeBy') { R.treeBy = v; R.treePage = 0; }
  else if (a === 'grp') { R.grp = v; R.treePage = 0; }
  else if (a === 'treePage') R.treePage = +v;
  else if (a === 'byOpen') R.byOpen = R.byOpen === v ? null : v;
  else if (a === 'puView') { R.puView = v; R.puPage = 0; }
  else if (a === 'puPage') R.puPage = +v;
  else if (a === 'q') R.q = +v;
  else if (a === 'size') R.size = R.size === +v ? null : +v;
  else if (a === 'wk') R.wk = v;
  else if (a === 'wkMode') R.wkMode = v;
  else if (a === 'wkMonth') R.wkMonth = v || null;
  else if (a === 'cBy') R.cBy = v;
  else if (a === 'cPage') R.cPage = +v;
  else if (a === 'fcF') { R.fcF = R.fcF === v ? '' : v; R.fcPage = 0; }
  else if (a === 'fcPage') R.fcPage = +v;
  else if (a === 'fcSel') R.fcSel = R.fcSel === v ? null : v;
  else if (a === 'team') R.team = v;
  else return;
  H.rerender();
});
document.addEventListener('input', (ev) => {
  const t = ev.target, k = t && t.dataset && t.dataset.rvi; if (!k || !SEC) return;
  if (k && k.startsWith('f-')) {
    if (k === 'f-cust') { const v = t.value.trim(), hit = LISTS && LISTS.custs.find((x) => x.c === v); if (!hit) return; if (!F.custs.includes(v)) F.custs.push(v); }
    else if (k === 'f-from') F.from = t.value; else if (k === 'f-to') F.to = t.value;
    else if (k === 'f-shop') F.shop = t.checked; else if (k === 'f-market') F.market = t.checked; else if (k === 'f-big') F.big = t.checked;
    else if (k === 'f-rep') F.rep = t.value; else if (k === 'f-team') F.team = t.value;
    filtered(); return;
  }
  if (k === 'cq') { R.cq = t.value; R.cPage = 0; const box = document.getElementById('rv-cust'); if (box) { const tmp = document.createElement('div'); tmp.innerHTML = custTable(); const nb = tmp.querySelector('#rv-cust'); if (nb) box.innerHTML = nb.innerHTML; } return; }
  if (k === 'fcQ') { R.fcQ = t.value; R.fcPage = 0; const box = document.getElementById('rv-fc'); if (box) { const tmp = document.createElement('div'); tmp.innerHTML = forecast(); const nb = tmp.querySelector('#rv-fc'); if (nb) box.innerHTML = nb.innerHTML; } return; }
  if (k === 'target') { R.target = +t.value; const l = document.getElementById('rv-tgt'); if (l) l.textContent = 'EGP ' + M(R.target); const box = document.getElementById('rv-plan'); if (box) box.innerHTML = planBody(); return; }
  if (k === 'split') {
    const { P, split } = planState(), team = t.dataset.team, nv = Math.max(0, Math.min(1, +t.value / 100)), others = P.filter((x) => x.team !== team), rest = sum(others, (x) => split[x.team] || 0);
    const ns = { [team]: nv }; for (const o of others) ns[o.team] = rest ? ((split[o.team] || 0) / rest) * (1 - nv) : (1 - nv) / Math.max(1, others.length);
    R.split = ns; R.team = team;
    document.querySelectorAll('[data-rvi="split"]').forEach((el) => { const tm = el.dataset.team; if (tm !== team) el.value = Math.round((ns[tm] || 0) * 100); const lab = el.closest('.rv-team') && el.closest('.rv-team').querySelector('.rv-teamh span'); if (lab) lab.textContent = pc(ns[tm] || 0) + ' of the target'; });
    return;
  }
  if (k === 'stockDays') { R.stockDays = +t.value; const l = document.getElementById('rv-sdays'); if (l) l.textContent = R.stockDays + ' days'; const box = document.getElementById('rv-stock'); if (box) box.innerHTML = stockBody(); }
});
document.addEventListener('change', (ev) => { const t = ev.target; if (t && t.dataset && t.dataset.rvi === 'split' && SEC) { const box = document.getElementById('rv-plan'); if (box) box.innerHTML = planBody(); } });
