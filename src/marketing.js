/* Marketing plan (route "mkt"): one plan per year → 4 quarters → 12 months.
 * Each month: idea of the month, occasion, hero product, extra fields, sections of items (activations, branding,
 * facelift, content, offers + any the Super Admin adds; each item with owner, due date, status, channel, link,
 * budget category, planned and actual cost), budget by category, KPIs, results.
 * "Customize" lets the Super Admin rename, hide, reorder and add sections, budget categories and month fields.
 * Super Admin edits, CEO reads. Server: api/_marketing.js through /api/data?mk=... Styles are prefixed .mk-. */
let H = { api: async () => ({}), esc: (s) => String(s ?? ''), users: () => [], route: () => '', toast: () => {} };
export function initMarketing(h) { H = { ...H, ...h }; }

const ST = { idea: ['Idea', 'mk-s-idea'], planned: ['Planned', 'mk-s-plan'], progress: ['In progress', 'mk-s-prog'], done: ['Done', 'mk-s-done'], cancelled: ['Cancelled', 'mk-s-canc'] };
const MON = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const PAL = ['#B9577D', '#3B82F6', '#E0952B', '#1F9D74', '#8B5CF6', '#0EA5B7', '#C2453D', '#7A2F64', '#9A8AA0', '#D97706', '#4F7D2C', '#64748B'];
const mk2 = (n) => String(n).padStart(2, '0');
const qOf = (m) => Math.ceil(m / 3);
const rnd = () => Math.random().toString(36).slice(2, 10).replace(/[^a-z0-9]/g, 'x');

const M = { year: new Date().getFullYear(), data: null, err: '', busy: false, view: 'board', m: null, q: null, draft: null, dirty: false, saving: false, products: null, qf: 0, bud: 'plan' };
const e = (s) => H.esc(s);
const int = (v) => Math.round(v || 0).toLocaleString('en-US');
const egp = (v) => (v ? 'EGP ' + int(v) : '–');
const short = (v) => { const a = Math.abs(v || 0); return !a ? '–' : a >= 1e6 ? (a / 1e6).toFixed(a >= 1e7 ? 1 : 2).replace(/\.?0+$/, '') + 'M' : a >= 1e3 ? Math.round(a / 1e3) + 'K' : int(a); };
const sum = (a, f) => a.reduce((x, v) => x + (Number(f ? f(v) : v) || 0), 0);
const clone = (o) => JSON.parse(JSON.stringify(o || {}));
const edit = () => !!(M.data && M.data.canEdit);
const plan = () => (M.data && M.data.plan) || { year: {}, quarters: {}, months: {} };
const month = (m) => plan().months[mk2(m)] || {};
const conf = () => (M.view === 'settings' && M.draft) || (M.data && M.data.settings) || { sections: [], cats: [], fields: [] };
const secs = (all) => (conf().sections || []).filter((s) => all || !s.hidden);
const cats = () => conf().cats || [];
const catOf = (k) => cats().find((c) => c.k === k);
const catColor = (k) => { const i = cats().findIndex((c) => c.k === k); return i < 0 ? '#9A8AA0' : PAL[i % PAL.length]; };
const items = (mo) => secs(true).flatMap((s) => (mo[s.k] || []).map((x) => ({ ...x, sec: s.k })));
/** Budget of a month by category: typed amount wins, else what the items add up to. '_none' = items with no category. */
function byCat(mo) {
  const its = items(mo), A = mo.alloc || {}, keys = [...cats().map((c) => c.k), '_none'];
  return keys.map((k) => {
    const mine = its.filter((x) => (k === '_none' ? !x.cat || !catOf(x.cat) : x.cat === k)), a = A[k] || {};
    const ip = sum(mine, (x) => x.cost), is = sum(mine, (x) => x.spent);
    return { k, label: k === '_none' ? 'Not classified' : catOf(k).label, itemsPlan: ip, itemsSpent: is, plan: a.plan || ip, actual: a.actual || is, typedPlan: a.plan || 0, typedActual: a.actual || 0, n: mine.length };
  });
}
const allocated = (mo) => sum(byCat(mo), (c) => c.plan);
const mBudget = (mo) => mo.budget || allocated(mo); // the ceiling when one is set, else what is allocated
const mSpent = (mo) => sum(byCat(mo), (c) => c.actual) || mo.actual || 0;
const when = (ms) => (ms ? new Date(ms).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Africa/Cairo' }) : '');
const fDate = (d) => (d ? new Date(d + 'T12:00:00Z').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' }) : '');
const card = (title, body, extra = '', note = '', cls = '') => `<section class="panel rv-card mk-card ${cls}"><div class="rv-ch"><h2>${title}</h2>${extra}</div>${body}${note ? `<p class="rv-note">${note}</p>` : ''}</section>`;
const tile = (l, v, sub, cls = '') => `<div class="rv-tile ${cls}"><span class="rv-tl">${e(l)}</span><b class="rv-tv">${v}</b>${sub ? `<span class="rv-ts">${sub}</span>` : ''}</div>`;
const nowYM = () => { const d = new Date(Date.now() + 2 * 3600000); return [d.getUTCFullYear(), d.getUTCMonth() + 1]; };
const heroesOf = (x) => (x && Array.isArray(x.heroes) && x.heroes.length ? x.heroes : x && x.hero ? [x.hero] : []);
const heroChips = (x, max = 4) => { const h = heroesOf(x); return h.length ? `<span class="mk-heroes">${h.slice(0, max).map((p) => `<span class="mk-hero">★ ${e(p)}</span>`).join('')}${h.length > max ? `<span class="mk-more">+${h.length - max} more</span>` : ''}</span>` : ''; };
/** Several hero products: chips with ✕, a box to add more (pick from the Catalogue list or type, then Enter or Add). */
function heroPicker(big) {
  const h = heroesOf(M.draft);
  if (!edit()) return h.length ? heroChips(M.draft, 99) : none;
  return `<div class="mk-hp">${h.length ? `<div class="mk-heroes">${h.map((p, i) => `<span class="mk-hero mk-hchip">★ ${e(p)}<button type="button" data-mk="hero-del" data-i="${i}" aria-label="Remove ${e(p)}">✕</button></span>`).join('')}</div>` : ''}
    <div class="mk-hadd"><input class="input${big ? ' mk-big' : ''}" data-mkhero="1" placeholder="${h.length ? 'Add another product' : 'Pick or type a product'}" list="mk-prod"><button type="button" class="btn sm" data-mk="hero-add">+ Add</button></div></div>`;
}
const safeUrl = (u) => (/^https?:\/\//i.test(u || '') ? u : '');

/* ---------- loading and saving ---------- */
async function load(year) {
  M.busy = true; M.err = ''; draw();
  try { M.data = await H.api('GET', '/api/data?mk=get&year=' + (year || M.year)); M.year = M.data.year; } catch (err) { M.err = err.message; }
  M.busy = false; draw();
}
async function loadProducts() {
  if (M.products) return; M.products = [];
  try { const c = await H.api('GET', '/api/odoo?catalog=1', null, 60000); M.products = [...new Set((c.items || []).map((x) => x.name).filter(Boolean))].sort(); draw(); } catch (err) { /* the list is only a helper */ }
}
const partOf = (view) => (view === 'month' ? month(M.m) : view === 'quarter' ? plan().quarters['Q' + M.q] : view === 'settings' ? M.data.settings : plan().year);
async function save() {
  if (!M.draft || M.saving) return;
  document.querySelectorAll('[data-mkhero]').forEach((i) => { const v = i.value.trim(); if (!v) return; const h = heroesOf(M.draft).slice(); if (!h.some((x) => x.toLowerCase() === v.toLowerCase())) h.push(v); M.draft.heroes = h; M.draft.hero = h.join(', '); i.value = ''; }); // typed but not added yet
  const part = M.view, body = { action: part, year: M.year, data: M.draft, at: M.draft.at || 0 };
  if (part === 'month') body.m = M.m; if (part === 'quarter') body.q = M.q;
  M.saving = true; draw();
  try {
    const r = await H.api('POST', '/api/data?mk=1', body);
    M.data = { ...M.data, plan: r.plan, at: r.at, by: r.by, years: [...new Set([...(M.data.years || []), M.year])].sort() };
    if (r.plan.settings) M.data.settings = r.plan.settings;
    M.draft = clone(partOf(part)); M.dirty = false; H.toast('Saved.');
  } catch (err) { H.toast(err.message); }
  M.saving = false; draw();
}
function leaveOk() { return !M.dirty || confirm('You have changes that are not saved. Leave without saving?'); }
function open(view, n) {
  if (!leaveOk()) return;
  M.view = view; M.dirty = false;
  if (view === 'month') M.m = n; else if (view === 'quarter') M.q = n;
  M.draft = view === 'board' ? null : clone(partOf(view));
  if (view === 'settings') { M.draft.sections = M.draft.sections || []; M.draft.cats = M.draft.cats || []; M.draft.fields = M.draft.fields || []; }
  if ((view === 'month' || view === 'quarter') && edit()) loadProducts();
  draw(); window.scrollTo(0, 0);
}

export function mkEnter() {
  const v = document.getElementById('view'); if (!v) return;
  v.innerHTML = '<div id="mk-root"></div>';
  if (!M.data || M.data.year !== M.year) load(); else draw();
}

/* ---------- drawing ---------- */
function draw() {
  const root = document.getElementById('mk-root'); if (!root) return;
  const y0 = window.scrollY, ae = document.activeElement, af = ae && ae.dataset && ae.dataset.mkf;
  if (M.err && !M.data) { root.innerHTML = `<div class="empty"><b>Could not load the marketing plan</b><span>${e(M.err)}</span><button class="btn" data-mk="reload">Try again</button></div>`; return; }
  if (!M.data) { root.innerHTML = '<div class="empty"><b>Loading…</b><span>Reading the marketing plan.</span></div>'; return; }
  root.innerHTML = M.view === 'month' ? monthView() : M.view === 'quarter' ? quarterView() : M.view === 'year' ? yearView() : M.view === 'settings' ? settingsView() : board();
  window.scrollTo(0, y0);
  if (af) { const n = root.querySelector(`[data-mkf="${af}"]`); if (n) n.focus({ preventScroll: true }); }
  root.querySelectorAll('textarea.mk-auto').forEach((t) => { t.style.height = 'auto'; t.style.height = Math.max(38, t.scrollHeight + 2) + 'px'; });
}

function yearBar() {
  const ys = [...new Set([...(M.data.years || []), M.year, nowYM()[0], nowYM()[0] + 1])].sort();
  return `<div class="mk-years"><button class="btn sm ghost" data-mk="year" data-v="${M.year - 1}" aria-label="Previous year">‹</button><div class="seg">${ys.map((y) => `<button type="button" class="${y === M.year ? 'on' : ''}" data-mk="year" data-v="${y}">${y}</button>`).join('')}</div><button class="btn sm ghost" data-mk="year" data-v="${M.year + 1}" aria-label="Next year">›</button></div>`;
}
const none = '<span class="mk-none">–</span>';
function chips(list, max = 3) {
  if (!list || !list.length) return none;
  return `<ul class="mk-cl">${list.slice(0, max).map((x) => `<li class="${(ST[x.status] || ST.planned)[1]}"><i></i><span>${e(x.t || x.d)}</span></li>`).join('')}${list.length > max ? `<li class="mk-more">+${list.length - max} more</li>` : ''}</ul>`;
}

function board() {
  const P = plan(), Y = P.year || {}, [cy, cm] = nowYM();
  const all = Array.from({ length: 12 }, (_, i) => month(i + 1)), its = all.flatMap(items);
  const planned = sum(all, mBudget), sp = sum(all, mSpent), done = its.filter((x) => x.status === 'done').length;
  const yb = Y.budget || 0, empty = !Object.keys(P.months || {}).length && !Y.theme && !Object.keys(P.quarters || {}).length;
  const prev = (M.data.years || []).filter((y) => y < M.year).pop();
  const ms = M.qf ? [1, 2, 3].map((i) => (M.qf - 1) * 3 + i) : Array.from({ length: 12 }, (_, i) => i + 1);
  const qs = M.qf ? [M.qf] : [1, 2, 3, 4];
  const rows = [
    ['Occasion', (m) => (m.occasion ? `<span class="mk-occ">${e(m.occasion)}</span>` : none)],
    ['Idea of the month', (m) => (m.idea ? `<b class="mk-idea">${e(m.idea)}</b>` : none)],
    ['Hero products', (m) => heroChips(m, M.qf ? 6 : 3) || none],
    ...(conf().fields || []).map((f) => [f.label, (m) => ((m.fields || {})[f.k] ? `<span class="mk-fv">${e(m.fields[f.k])}</span>` : none)]),
    ...secs().map((s) => [s.label, (m) => chips(m[s.k], M.qf ? 6 : 3)]),
    ['Budget', (m) => (mBudget(m) || mSpent(m) ? `<span class="mk-bud"><b>${egp(mBudget(m))}</b>${mSpent(m) ? `<small>spent ${egp(mSpent(m))}</small>` : ''}</span>` : none)],
    ['KPIs', (m) => ((m.kpis || []).length ? `<ul class="mk-kl">${m.kpis.slice(0, 3).map((k) => `<li>${e(k.name)}${k.target ? ` <b>${e(k.target)}</b>` : ''}${k.actual ? ` <small>→ ${e(k.actual)}</small>` : ''}</li>`).join('')}</ul>` : none)],
  ];
  const qcard = (q) => {
    const Q = P.quarters['Q' + q] || {}, mq = [1, 2, 3].map((i) => month((q - 1) * 3 + i)), b = Q.budget || sum(mq, mBudget);
    return `<button class="mk-q${cy === M.year && qOf(cm) === q ? ' now' : ''}" data-mk="open" data-view="quarter" data-n="${q}"><span class="mk-qn">Q${q}<small>${MON[(q - 1) * 3].slice(0, 3)} – ${MON[(q - 1) * 3 + 2].slice(0, 3)}</small></span>
      <b class="mk-qt">${Q.theme ? e(Q.theme) : '<span class="mk-none">No theme yet</span>'}</b>${Q.objective ? `<span class="mk-qo">${e(Q.objective)}</span>` : ''}
      <span class="mk-qf">${heroChips(Q, 3)}<span>${b ? egp(b) : ''}</span></span><span class="mk-qe">${edit() ? 'Edit quarter →' : 'Open quarter →'}</span></button>`;
  };
  const isNow = (n) => cy === M.year && cm === n;
  const head1 = qs.map((q) => `<th colspan="3" class="mk-qh"><button data-mk="open" data-view="quarter" data-n="${q}">Q${q}${P.quarters['Q' + q] && P.quarters['Q' + q].theme ? ` · ${e(P.quarters['Q' + q].theme)}` : ''}</button></th>`).join('');
  const head2 = ms.map((n, i) => `<th class="mk-mh${isNow(n) ? ' now' : ''}${i % 3 === 0 ? ' qs' : ''}"><button data-mk="open" data-view="month" data-n="${n}">${M.qf ? MON[n - 1] : MON[n - 1].slice(0, 3)}</button></th>`).join('');
  const body = rows.map(([l, f]) => `<tr><th class="mk-rl">${e(l)}</th>${ms.map((n, i) => `<td class="mk-cell${isNow(n) ? ' now' : ''}${i % 3 === 0 ? ' qs' : ''}" data-mk="open" data-view="month" data-n="${n}">${f(month(n))}</td>`).join('')}</tr>`).join('');
  const qSeg = `<div class="seg">${[[0, 'Full year'], [1, 'Q1'], [2, 'Q2'], [3, 'Q3'], [4, 'Q4']].map(([v, l]) => `<button type="button" class="${M.qf === v ? 'on' : ''}" data-mk="qf" data-v="${v}">${l}</button>`).join('')}</div>`;
  return `<div class="rvw mk">
    <header class="rv-hero mk-hero-h"><div><p class="eyebrow">Marketing plan · ${M.year}${edit() ? '' : ' · read only'}</p><h1>${Y.theme ? e(Y.theme) : `Marketing plan ${M.year}`}</h1>
      <p class="muted">${Y.goals ? e(Y.goals).replace(/\n/g, '<br>') : 'Plan every quarter and every month in one place: the idea of the month, the hero product, activations, branding, facelift, content, offers, budget and KPIs.'}</p>
      ${M.data.at ? `<p class="mk-upd">Last change ${e(when(M.data.at))}${M.data.by ? ' by ' + e(M.data.by) : ''}</p>` : ''}</div>
      <div class="mk-acts">${yearBar()}<div class="mk-btns">${edit() ? `<button class="btn sm" data-mk="open" data-view="year">${Y.theme || Y.goals ? 'Edit year goals' : 'Set year theme & goals'}</button>${M.data.canCustomize ? '<button class="btn sm" data-mk="open" data-view="settings">⚙ Customize sections, fields & budget</button>' : ''}` : ''}<button class="btn sm ghost" data-mk="csv">Download CSV</button><button class="btn sm ghost" data-mk="print">Print</button></div></div></header>
    ${M.busy ? '<p class="muted">Loading…</p>' : ''}
    ${empty && edit() ? `<div class="panel soft mk-start"><b>${M.year} is empty.</b><span class="muted">Click any month or quarter below to start filling it in${prev ? `, or start from the ${prev} plan (themes, ideas, hero products, sections and the list of items are copied; dates, status and money spent are not)` : ''}.</span>${prev ? `<button class="btn sm" data-mk="copy" data-v="${prev}">Start from ${prev}</button>` : ''}</div>` : ''}
    ${P.sample ? `<div class="panel soft mk-sample"><div><b>✨ This is a sample plan.</b><span class="muted">It shows how a full year looks when filled in. Holiday dates are approximate. Change anything you like, keep it as your plan, or remove it.</span></div>${edit() ? `<div class="mk-btns"><button class="btn sm primary" data-mk="keep">Keep it as my plan</button><button class="btn sm ghost" data-mk="clear">Remove the sample</button></div>` : ''}</div>` : ''}
    <div class="rv-tiles">${tile('Year budget', egp(yb || planned), yb ? `${egp(planned)} planned in the months` : 'sum of the months')}${tile('Spent so far', egp(sp), yb || planned ? `${Math.round((sp / (yb || planned)) * 100) || 0}% of the budget` : '')}${tile('Planned items', int(its.length), `${int(done)} done · ${int(its.filter((x) => x.status === 'progress').length)} in progress`)}${tile('Months planned', `${all.filter((m) => m.idea || items(m).length).length} / 12`, 'with an idea or at least one item', 'rv-hi')}</div>
    <div class="mk-qs">${[1, 2, 3, 4].map(qcard).join('')}</div>
    ${card('The year at a glance', `<div class="tablewrap mk-gw"><table class="mk-grid${M.qf ? ' mk-wide' : ''}"><thead><tr><th class="mk-rl mk-corner" rowspan="2"></th>${head1}</tr><tr>${head2}</tr></thead><tbody>${body}</tbody></table></div>
      <div class="mk-legend">${Object.values(ST).map(([l, c]) => `<span class="${c}"><i></i>${l}</span>`).join('')}</div>`, qSeg, `${edit() ? 'Click any cell to fill in or change that month. Add your own rows with ⚙ Customize.' : 'Click any cell to see the whole month.'} The current month is highlighted.`)}
    ${budgetBoard(ms)}
  </div>`;
}

/** Budget by category: categories down, months across, with quarter and year totals. */
function budgetBoard(ms) {
  const B = ms.map((n) => byCat(month(n))), keys = [...cats().map((c) => c.k), '_none'];
  const f = M.bud === 'actual' ? (c) => c.actual : (c) => c.plan;
  const used = keys.filter((k, ki) => B.some((b) => f(b[ki])) || k !== '_none');
  if (!B.some((b) => b.some((c) => c.plan || c.actual))) return card('Budget by category', `<p class="muted">No budget yet. In each month, give every item a budget category and a cost, or type an amount per category in the month's budget table.</p>`, '');
  const qT = (ki, q) => sum(ms.filter((n) => qOf(n) === q).map((n) => f(byCat(month(n))[ki])));
  const qsShown = [...new Set(ms.map(qOf))];
  const rowsH = used.map((k) => {
    const ki = keys.indexOf(k), vals = B.map((b) => f(b[ki])), tot = sum(vals);
    return `<tr><th class="mk-rl"><i class="mk-dot" style="--c:${catColor(k)}"></i>${e(k === '_none' ? 'Not classified' : catOf(k).label)}</th>${vals.map((v, i) => `<td class="num${i % 3 === 0 ? ' qs' : ''}">${v ? short(v) : none}</td>`).join('')}${qsShown.length > 1 ? qsShown.map((q) => `<td class="num mk-qt2">${short(qT(ki, q))}</td>`).join('') : ''}<td class="num"><b>${short(tot)}</b></td></tr>`;
  }).join('');
  const totals = B.map((b) => sum(b, f)), grand = sum(totals);
  const bars = used.map((k) => { const ki = keys.indexOf(k), v = sum(B.map((b) => f(b[ki]))); return v ? `<i style="--c:${catColor(k)};flex:${v}" title="${e(k === '_none' ? 'Not classified' : catOf(k).label)}: EGP ${int(v)} (${Math.round((v / grand) * 100)}%)"></i>` : ''; }).join('');
  const share = used.map((k) => { const ki = keys.indexOf(k), v = sum(B.map((b) => f(b[ki]))); return v ? `<span><i class="mk-dot" style="--c:${catColor(k)}"></i>${e(k === '_none' ? 'Not classified' : catOf(k).label)} <b>${Math.round((v / grand) * 100)}%</b></span>` : ''; }).join('');
  const seg = `<div class="seg">${[['plan', 'Planned'], ['actual', 'Spent']].map(([v, l]) => `<button type="button" class="${M.bud === v ? 'on' : ''}" data-mk="bud" data-v="${v}">${l}</button>`).join('')}</div>`;
  return card('Budget by category', `${grand ? `<div class="mk-share">${bars}</div><div class="mk-sharel">${share}</div>` : '<p class="muted">Nothing spent yet.</p>'}
    <div class="tablewrap"><table class="mk-grid mk-bt"><thead><tr><th class="mk-rl">EGP</th>${ms.map((n, i) => `<th class="num mk-mh${i % 3 === 0 ? ' qs' : ''}">${MON[n - 1].slice(0, 3)}</th>`).join('')}${qsShown.length > 1 ? qsShown.map((q) => `<th class="num mk-mh">Q${q}</th>`).join('') : ''}<th class="num mk-mh">Total</th></tr></thead>
    <tbody>${rowsH}<tr class="mk-tot"><th class="mk-rl">Total</th>${totals.map((v, i) => `<td class="num${i % 3 === 0 ? ' qs' : ''}"><b>${short(v)}</b></td>`).join('')}${qsShown.length > 1 ? qsShown.map((q) => `<td class="num"><b>${short(sum(ms.filter((n) => qOf(n) === q).map((n) => sum(byCat(month(n)), f))))}</b></td>`).join('') : ''}<td class="num"><b>${short(grand)}</b></td></tr></tbody></table></div>`,
  seg, 'A category\'s amount is what you typed for it in the month, else the total of the items in that category. Change the categories with ⚙ Customize.');
}

/* ---------- editors ---------- */
const val = (v) => e(v ?? '');
const inp = (f, v, ph = '', cls = '', type = 'text') => (edit() ? `<input class="input ${cls}" type="${type}" data-mkf="${f}" value="${val(v)}" placeholder="${e(ph)}"${type === 'number' ? ' min="0" step="any" inputmode="decimal"' : ''}>` : `<span class="mk-ro ${cls}">${v ? e(type === 'number' ? int(v) : v) : none}</span>`);
const area = (f, v, ph = '', rows = 3) => (edit() ? `<textarea class="textarea" rows="${rows}" data-mkf="${f}" placeholder="${e(ph)}">${val(v)}</textarea>` : `<p class="mk-ro mk-pre">${v ? e(v) : none}</p>`);
const field = (label, html, hint = '') => `<label class="mk-f"><span class="mk-fl">${e(label)}</span>${html}${hint && edit() ? `<small class="muted">${e(hint)}</small>` : ''}</label>`;
const mini = (label, html) => `<label class="mk-mini"><span>${e(label)}</span>${html}</label>`;

function saveBar(what) {
  if (!edit()) return '';
  return `<div class="mk-save${M.dirty ? ' dirty' : ''}"><span>${M.dirty ? 'Changes not saved yet' : M.draft && M.draft.at ? `Saved ${e(when(M.draft.at))}${M.draft.by ? ' by ' + e(M.draft.by) : ''}` : 'Nothing saved yet'}</span><div><button class="btn sm ghost" data-mk="discard" ${M.dirty ? '' : 'disabled'}>Discard changes</button><button class="btn sm primary" data-mk="save" ${M.saving ? 'disabled' : ''}>${M.saving ? 'Saving…' : 'Save ' + what}</button></div></div>`;
}
const catSelect = (f, v) => `<select class="input" data-mkf="${f}"><option value="">Choose a category</option>${cats().map((c) => `<option value="${e(c.k)}" ${v === c.k ? 'selected' : ''}>${e(c.label)}</option>`).join('')}${v && !catOf(v) ? `<option value="${e(v)}" selected>(removed category)</option>` : ''}</select>`;
function itemsCard(s) {
  const k = s.k, list = M.draft[k] || [];
  const c = sum(list, (x) => x.cost), sp = sum(list, (x) => x.spent);
  const row = (x, i) => edit()
    ? `<div class="mk-it ${(ST[x.status] || ST.planned)[1]}"><div class="mk-it1"><input class="input mk-itt" data-mkf="${k}.${i}.t" value="${val(x.t)}" placeholder="What (e.g. Sampling day at Seoudi Zayed)"><select class="input mk-its" data-mkf="${k}.${i}.status">${Object.entries(ST).map(([v, [l]]) => `<option value="${v}" ${(x.status || 'planned') === v ? 'selected' : ''}>${l}</option>`).join('')}</select><button class="btn sm ghost mk-del" data-mk="del" data-sec="${k}" data-i="${i}" title="Remove" aria-label="Remove">✕</button></div>
      <div class="mk-it2">${mini('Owner', `<input class="input" data-mkf="${k}.${i}.owner" value="${val(x.owner)}" placeholder="Who" list="mk-users">`)}${mini('Due date', `<input class="input" type="date" data-mkf="${k}.${i}.due" value="${val(x.due)}">`)}${mini('Channel / place', `<input class="input" data-mkf="${k}.${i}.where" value="${val(x.where)}" placeholder="Instagram, pharmacy, mall…" list="mk-where">`)}${mini('Link', `<input class="input" type="url" data-mkf="${k}.${i}.link" value="${val(x.link)}" placeholder="https://… brief, design, post">`)}</div>
      <div class="mk-it2">${mini('Budget category', catSelect(`${k}.${i}.cat`, x.cat))}${mini('Planned cost (EGP)', `<input class="input" type="number" min="0" step="any" inputmode="decimal" data-mkf="${k}.${i}.cost" value="${x.cost || ''}" placeholder="0">`)}${mini('Actual cost (EGP)', `<input class="input" type="number" min="0" step="any" inputmode="decimal" data-mkf="${k}.${i}.spent" value="${x.spent || ''}" placeholder="0">`)}<span></span></div>
      <textarea class="textarea mk-itd mk-auto" rows="1" data-mkf="${k}.${i}.d" placeholder="Details: where, who, what we need, the brief">${val(x.d)}</textarea></div>`
    : `<div class="mk-it ro ${(ST[x.status] || ST.planned)[1]}"><div class="mk-it1"><b>${e(x.t)}</b><span class="mk-st">${(ST[x.status] || ST.planned)[0]}</span></div><div class="mk-meta">${x.owner ? `<span>👤 ${e(x.owner)}</span>` : ''}${x.due ? `<span>📅 ${e(fDate(x.due))}</span>` : ''}${x.where ? `<span>📍 ${e(x.where)}</span>` : ''}${x.cat && catOf(x.cat) ? `<span><i class="mk-dot" style="--c:${catColor(x.cat)}"></i>${e(catOf(x.cat).label)}</span>` : ''}${x.cost ? `<span>Planned ${egp(x.cost)}</span>` : ''}${x.spent ? `<span>Spent ${egp(x.spent)}</span>` : ''}${safeUrl(x.link) ? `<a href="${e(x.link)}" target="_blank" rel="noopener">🔗 Open link</a>` : ''}</div>${x.d ? `<p class="mk-pre muted">${e(x.d)}</p>` : ''}</div>`;
  const noun = s.label.replace(/ & .*/, '').replace(/s$/, '').toLowerCase();
  return card(e(s.label), `${list.length ? `<div class="mk-its-l">${list.map(row).join('')}</div>` : `<p class="muted mk-emptyl">${edit() ? 'Nothing yet.' : 'Nothing planned.'}</p>`}
    ${edit() ? `<button class="btn sm mk-add" data-mk="add" data-sec="${k}">+ Add ${e(noun)}</button>` : ''}`,
  c || sp ? `<span class="mk-sum">${c ? 'Planned ' + egp(c) : ''}${c && sp ? ' · ' : ''}${sp ? 'Spent ' + egp(sp) : ''}</span>` : '', edit() ? e(s.hint || '') : '');
}
function kpiCard(note) {
  const list = M.draft.kpis || [];
  const body = edit()
    ? `${list.length ? '<div class="mk-kr mk-krh"><span>KPI</span><span>Target</span><span>Actual</span><span></span></div>' : ''}${list.map((k, i) => `<div class="mk-kr"><input class="input" data-mkf="kpis.${i}.name" value="${val(k.name)}" placeholder="KPI (e.g. Reach, Sell-out units, New followers)"><input class="input" data-mkf="kpis.${i}.target" value="${val(k.target)}" placeholder="Target"><input class="input" data-mkf="kpis.${i}.actual" value="${val(k.actual)}" placeholder="Actual"><button class="btn sm ghost mk-del" data-mk="del" data-sec="kpis" data-i="${i}" aria-label="Remove">✕</button></div>`).join('')}<button class="btn sm mk-add" data-mk="add" data-sec="kpis">+ Add KPI</button>`
    : list.length ? `<div class="tablewrap"><table class="dt"><thead><tr><th>KPI</th><th class="num">Target</th><th class="num">Actual</th></tr></thead><tbody>${list.map((k) => `<tr><td>${e(k.name)}</td><td class="num">${e(k.target || '–')}</td><td class="num"><b>${e(k.actual || '–')}</b></td></tr>`).join('')}</tbody></table></div>` : '<p class="muted">No KPIs set.</p>';
  return card('KPIs & results', body, '', note);
}
function productsList() { return M.products && M.products.length ? `<datalist id="mk-prod">${M.products.map((p) => `<option value="${e(p)}">`).join('')}</datalist>` : ''; }
function helperLists() {
  const users = H.users().filter((u) => u.active !== false).map((u) => u.username);
  const wh = ['Instagram', 'TikTok', 'Facebook', 'YouTube', 'Website', 'Shopify', 'Pharmacies', 'Key accounts', 'Supermarkets', 'Mall', 'University', 'Distributors', 'Out of home', 'Event'];
  return `<datalist id="mk-users">${users.map((u) => `<option value="${e(u)}">`).join('')}</datalist><datalist id="mk-where">${wh.map((u) => `<option value="${e(u)}">`).join('')}</datalist>${productsList()}`;
}

function budgetCard(d) {
  const B = byCat(d), alloc = allocated(d), spentT = sum(B, (c) => c.actual), ceil = d.budget || 0;
  const shown = B.filter((c) => c.k !== '_none' || c.n || c.typedPlan || c.typedActual);
  const row = (c) => `<tr><td><i class="mk-dot" style="--c:${catColor(c.k)}"></i>${e(c.label)}${c.n ? ` <small class="muted">${c.n} item${c.n > 1 ? 's' : ''}</small>` : ''}</td>
    <td class="num muted">${c.itemsPlan ? int(c.itemsPlan) : '–'}</td>
    <td class="num">${edit() ? `<input class="input mk-num" type="number" min="0" step="any" inputmode="decimal" data-mkf="alloc.${c.k}.plan" value="${c.typedPlan || ''}" placeholder="${c.itemsPlan ? int(c.itemsPlan) : '0'}">` : `<b>${c.plan ? int(c.plan) : '–'}</b>`}</td>
    <td class="num">${edit() ? `<input class="input mk-num" type="number" min="0" step="any" inputmode="decimal" data-mkf="alloc.${c.k}.actual" value="${c.typedActual || ''}" placeholder="${c.itemsSpent ? int(c.itemsSpent) : '0'}">` : `<b>${c.actual ? int(c.actual) : '–'}</b>`}</td>
    <td class="num ${c.plan && c.actual > c.plan ? 'mk-over' : ''}">${c.plan || c.actual ? int(c.plan - c.actual) : '–'}</td></tr>`;
  return card('Budget by category', `${field('Budget ceiling for the month (EGP, optional)', inp('budget', d.budget || '', 'e.g. 200000', '', 'number'), 'The total you were given. Then split it by category below.')}
    <div class="tablewrap"><table class="dt mk-bc"><thead><tr><th>Category</th><th class="num">Items add up to</th><th class="num">Planned</th><th class="num">Spent</th><th class="num">Left</th></tr></thead>
    <tbody>${shown.map(row).join('')}<tr class="mk-tot"><td><b>Total</b></td><td class="num muted">${int(sum(B, (c) => c.itemsPlan))}</td><td class="num"><b>${int(alloc)}</b></td><td class="num"><b>${int(spentT)}</b></td><td class="num ${alloc && spentT > alloc ? 'mk-over' : ''}"><b>${int(alloc - spentT)}</b></td></tr></tbody></table></div>
    <div class="rv-tiles sm">${ceil ? tile('Ceiling', egp(ceil), alloc > ceil ? `<span style="color:var(--danger)">allocated ${egp(alloc)}: over by ${egp(alloc - ceil)}</span>` : `${egp(alloc)} allocated · ${egp(ceil - alloc)} free`) : ''}${tile('Planned', egp(alloc), 'sum of the categories')}${tile('Spent', egp(spentT), alloc && spentT ? `${Math.round((spentT / alloc) * 100)}% of the plan` : '')}${tile('Left', egp(Math.max(0, (ceil || alloc) - spentT)), spentT > (ceil || alloc) && (ceil || alloc) ? `<span style="color:var(--danger)">over by ${egp(spentT - (ceil || alloc))}</span>` : '')}</div>`,
  '', edit() ? 'Leave Planned or Spent empty to use what the items in that category add up to (shown in grey). Items without a category are counted as Not classified.' : '');
}

function monthView() {
  const n = M.m, d = M.draft, q = qOf(n), Q = plan().quarters['Q' + q] || {};
  const fl = conf().fields || [];
  return `<div class="rvw mk mk-ed">${helperLists()}
    <div class="mk-nav"><button class="btn sm ghost" data-mk="open" data-view="board">← Back to the year</button><div class="mk-pn"><button class="btn sm ghost" data-mk="open" data-view="month" data-n="${n - 1}" ${n > 1 ? '' : 'disabled'}>‹ ${n > 1 ? MON[n - 2].slice(0, 3) : ''}</button><button class="btn sm ghost" data-mk="open" data-view="month" data-n="${n + 1}" ${n < 12 ? '' : 'disabled'}>${n < 12 ? MON[n].slice(0, 3) : ''} ›</button></div></div>
    <header class="rv-hero"><div><p class="eyebrow">Marketing plan · Q${q}${Q.theme ? ' · ' + e(Q.theme) : ''}</p><h1>${MON[n - 1]} ${M.year}</h1>${Q.objective ? `<p class="muted">Quarter objective: ${e(Q.objective)}</p>` : ''}</div></header>
    ${saveBar('month')}
    <div class="mk-two">
      ${card('💡 The idea of the month', `${field('The idea', inp('idea', d.idea, 'One line, e.g. "Back to school, back to your curls"', 'mk-big'))}${field('Why this idea, the story behind it', area('why', d.why, 'The insight, the message, the tone, the call to action', 3))}${field('Occasion / season', inp('occasion', d.occasion, 'e.g. Ramadan, Mother\'s Day, Summer, Black Friday'))}`, '', '', 'mk-ideac')}
      ${card('★ Hero products', `${field('Hero products', heroPicker(true), 'The products every activity this month pushes. Add as many as you need; the list comes from the Catalogue.')}${field('Why these products now', area('heroWhy', d.heroWhy, 'Season, stock, margin, new launch, what we want people to try', 3))}`, '', '', 'mk-heroc')}
    </div>
    ${fl.length ? card('More about this month', `<div class="mk-fg">${fl.map((f) => field(f.label, f.long ? area('fields.' + f.k, (d.fields || {})[f.k], '', 3) : inp('fields.' + f.k, (d.fields || {})[f.k]))).join('')}</div>`, edit() ? '<button class="btn sm ghost" data-mk="open" data-view="settings">⚙ Change these fields</button>' : '') : edit() ? `<div class="mk-tip">Need more fields here (a tagline, a hashtag, the influencer of the month…)? <button class="btn sm ghost" data-mk="open" data-view="settings">⚙ Add your own fields and sections</button></div>` : ''}
    ${secs().map(itemsCard).join('')}
    ${budgetCard(d)}
    ${kpiCard('Set the target before the month starts and fill in the actual at the end.')}
    <div class="mk-two">${card('Results & lessons', area('results', d.results, 'What worked, what did not, what to repeat next year', 4))}${card('Notes', area('notes', d.notes, 'Anything else: suppliers, links, approvals needed', 4))}</div>
    ${saveBar('month')}
  </div>`;
}

function quarterView() {
  const q = M.q, d = M.draft, ms = [1, 2, 3].map((i) => (q - 1) * 3 + i);
  const sub = ms.map((n) => { const m = month(n); return `<button class="mk-qm" data-mk="open" data-view="month" data-n="${n}"><b>${MON[n - 1]}</b><span>${m.idea ? '💡 ' + e(m.idea) : '<span class="mk-none">No idea yet</span>'}</span>${heroChips(m, 3)}<span class="muted">${items(m).length} items · ${egp(mBudget(m))}</span></button>`; }).join('');
  const mb = sum(ms.map(month), mBudget);
  return `<div class="rvw mk mk-ed">${helperLists()}
    <div class="mk-nav"><button class="btn sm ghost" data-mk="open" data-view="board">← Back to the year</button><div class="mk-pn"><button class="btn sm ghost" data-mk="open" data-view="quarter" data-n="${q - 1}" ${q > 1 ? '' : 'disabled'}>‹ Q${q - 1 || ''}</button><button class="btn sm ghost" data-mk="open" data-view="quarter" data-n="${q + 1}" ${q < 4 ? '' : 'disabled'}>Q${q < 4 ? q + 1 : ''} ›</button></div></div>
    <header class="rv-hero"><div><p class="eyebrow">Marketing plan · ${M.year}</p><h1>Q${q} · ${MON[ms[0] - 1]} to ${MON[ms[2] - 1]}</h1></div></header>
    ${saveBar('quarter')}
    ${card('The quarter', `${field('Theme of the quarter', inp('theme', d.theme, 'e.g. "Summer-proof hair"', 'mk-big'))}${field('Objective', area('objective', d.objective, 'What this quarter must achieve: awareness, launch, sell-out, distribution…', 3))}${field('Hero products of the quarter', heroPicker(false))}${field('Quarter budget (EGP)', inp('budget', d.budget || '', mb ? `Months add up to ${int(mb)}` : '', '', 'number'), 'Leave empty to use the total of the three months.')}`)}
    ${kpiCard('Quarter KPIs: the few numbers that say whether the quarter worked.')}
    ${card('Notes', area('notes', d.notes, 'Approvals, agencies, risks', 3))}
    ${card('Months in this quarter', `<div class="mk-qms">${sub}</div>`)}
    ${budgetBoard(ms)}
    ${saveBar('quarter')}
  </div>`;
}

function yearView() {
  const d = M.draft;
  return `<div class="rvw mk mk-ed">
    <div class="mk-nav"><button class="btn sm ghost" data-mk="open" data-view="board">← Back to the year</button></div>
    <header class="rv-hero"><div><p class="eyebrow">Marketing plan</p><h1>${M.year}: theme & goals</h1></div></header>
    ${saveBar('year')}
    ${card('The year', `${field('Theme of the year', inp('theme', d.theme, 'e.g. "Bless every curl"', 'mk-big'))}${field('Goals', area('goals', d.goals, 'Three to five goals for the year: brand awareness, share of shelf, sell-out growth, new lines…', 5))}${field('Year marketing budget (EGP)', inp('budget', d.budget || '', 'e.g. 2000000', '', 'number'), 'Leave empty to use the total of the months.')}`)}
    ${saveBar('year')}
  </div>`;
}

/** Customize: sections (rows of items), budget categories and extra month fields. */
function settingsView() {
  const d = M.draft, BUILT = ['activations', 'branding', 'facelift', 'content', 'offers'];
  const ALL = Array.from({ length: 12 }, (_, i) => month(i + 1));
  const used = (k) => ALL.filter((m) => (m[k] || []).length).length;
  const usedCat = (k) => ALL.filter((m) => items(m).some((x) => x.cat === k) || (m.alloc || {})[k]).length;
  const usedF = (k) => ALL.filter((m) => (m.fields || {})[k]).length;
  const mo = (n) => (n ? `<small class="muted mk-used">Used in ${n} month${n > 1 ? 's' : ''}</small>` : '');
  const mv = (list, i) => `<button class="btn sm ghost" data-mk="mv" data-list="${list}" data-i="${i}" data-d="-1" ${i ? '' : 'disabled'} aria-label="Move up">↑</button><button class="btn sm ghost" data-mk="mv" data-list="${list}" data-i="${i}" data-d="1" ${i < d[list].length - 1 ? '' : 'disabled'} aria-label="Move down">↓</button>`;
  const secRows = d.sections.map((s, i) => `<div class="mk-sr${s.hidden ? ' off' : ''}"><input class="input" data-mkf="sections.${i}.label" value="${val(s.label)}" placeholder="Section name"><input class="input" data-mkf="sections.${i}.hint" value="${val(s.hint)}" placeholder="What goes here (shown as a hint)"><label class="mk-chk"><input type="checkbox" data-mkc="sections.${i}.hidden" ${s.hidden ? '' : 'checked'}> Show</label><span class="mk-sb">${mv('sections', i)}${BUILT.includes(s.k) ? '<span class="mk-tag" title="Built-in sections can be hidden, not deleted">built-in</span>' : `<button class="btn sm ghost mk-del" data-mk="rm" data-list="sections" data-i="${i}" data-used="${used(s.k)}" aria-label="Delete">✕</button>`}</span>${mo(used(s.k))}</div>`).join('');
  const catRows = d.cats.map((c, i) => `<div class="mk-sr mk-cr"><i class="mk-dot lg" style="--c:${PAL[i % PAL.length]}"></i><input class="input" data-mkf="cats.${i}.label" value="${val(c.label)}" placeholder="Category name"><span class="mk-sb">${mv('cats', i)}<button class="btn sm ghost mk-del" data-mk="rm" data-list="cats" data-i="${i}" data-used="${usedCat(c.k)}" aria-label="Delete">✕</button></span>${mo(usedCat(c.k))}</div>`).join('');
  const fRows = d.fields.map((f, i) => `<div class="mk-sr mk-fr"><input class="input" data-mkf="fields.${i}.label" value="${val(f.label)}" placeholder="Field name, e.g. Tagline"><label class="mk-chk"><input type="checkbox" data-mkc="fields.${i}.long" ${f.long ? 'checked' : ''}> Long text</label><span class="mk-sb">${mv('fields', i)}<button class="btn sm ghost mk-del" data-mk="rm" data-list="fields" data-i="${i}" data-used="${usedF(f.k)}" aria-label="Delete">✕</button></span>${mo(usedF(f.k))}</div>`).join('');
  const sugg = (list, opts) => { const left = opts.filter((o) => !d[list].some((x) => (x.label || '').toLowerCase() === o.toLowerCase())); return left.length ? `<div class="mk-sugg"><span class="muted">Quick add:</span>${left.map((o) => `<button class="btn sm ghost" data-mk="addcfg" data-list="${list}" data-label="${e(o)}">+ ${e(o)}</button>`).join('')}</div>` : ''; };
  return `<div class="rvw mk mk-ed">
    <div class="mk-nav"><button class="btn sm ghost" data-mk="open" data-view="board">← Back to the year</button></div>
    <header class="rv-hero"><div><p class="eyebrow">Marketing plan · ${M.year}</p><h1>Customize the plan</h1><p class="muted">Choose what every month is made of. This setup is kept with ${M.year}; a year without its own setup uses the nearest year's.</p></div></header>
    ${saveBar('setup')}
    ${card('Sections', `<p class="muted">Each section is a row in the year table and a list of items in every month (with owner, date, status, channel, link, budget category and cost). Rename, hide, reorder, or add your own.</p><div class="mk-sl">${secRows}</div><button class="btn sm mk-add" data-mk="addcfg" data-list="sections">+ Add a section</button>${sugg('sections', ['Influencers', 'PR & media', 'Sampling', 'Trade marketing', 'Paid ads', 'CRM & WhatsApp', 'Launches', 'Partnerships', 'Events', 'Website & e-commerce'])}`)}
    ${card('Budget categories', `<p class="muted">Every item gets one category, and every month has a budget table by category. The year page adds them up month by month.</p><div class="mk-sl">${catRows}</div><button class="btn sm mk-add" data-mk="addcfg" data-list="cats">+ Add a category</button>${sugg('cats', ['Digital ads (Meta)', 'TikTok ads', 'Google ads', 'Photography', 'Video production', 'Packaging', 'Listing fees', 'Merchandise', 'Transport'])}`)}
    ${card('Extra fields for each month', `<p class="muted">Your own fields next to the idea and hero product. Each one becomes a row in the year table.</p><div class="mk-sl">${fRows || '<p class="muted">None yet.</p>'}</div><button class="btn sm mk-add" data-mk="addcfg" data-list="fields">+ Add a field</button>${sugg('fields', ['Tagline', 'Hashtag', 'Key message', 'Target audience', 'Influencer of the month', 'Colour / mood', 'Competitor activity', 'Channel focus'])}`)}
    ${saveBar('setup')}
  </div>`;
}

/* ---------- CSV ---------- */
function csv() {
  const q = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`, fl = conf().fields || [];
  const out = [['Month', 'Quarter', 'Idea of the month', 'Hero products', ...fl.map((f) => f.label), 'Section', 'Item', 'Details', 'Owner', 'Due', 'Status', 'Channel / place', 'Budget category', 'Planned cost', 'Actual cost', 'Link'].map(q).join(',')];
  for (let n = 1; n <= 12; n++) {
    const m = month(n), base = [MON[n - 1], 'Q' + qOf(n), m.idea, heroesOf(m).join(', '), ...fl.map((f) => (m.fields || {})[f.k] || '')];
    const its = items(m);
    if (!its.length && (m.idea || heroesOf(m).length)) out.push([...base, '', '', '', '', '', '', '', '', '', '', ''].map(q).join(','));
    for (const x of its) out.push([...base, (secs(true).find((s) => s.k === x.sec) || {}).label, x.t, x.d, x.owner, x.due, (ST[x.status] || ST.planned)[0], x.where, x.cat && catOf(x.cat) ? catOf(x.cat).label : '', x.cost || '', x.spent || '', x.link].map(q).join(','));
  }
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['﻿' + out.join('\n')], { type: 'text/csv' })); a.download = `Bless marketing plan ${M.year}.csv`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}

/* ---------- events ---------- */
function setPath(o, path, v) {
  const ks = path.split('.'); let t = o;
  for (let i = 0; i < ks.length - 1; i++) { const k = /^\d+$/.test(ks[i]) ? +ks[i] : ks[i]; if (t[k] == null) t[k] = /^\d+$/.test(ks[i + 1]) ? [] : {}; t = t[k]; }
  t[ks[ks.length - 1]] = v;
}
function markDirty() {
  if (M.dirty) return; M.dirty = true;
  document.querySelectorAll('.mk-save').forEach((b) => { b.classList.add('dirty'); const s = b.querySelector('span'); if (s) s.textContent = 'Changes not saved yet'; const d = b.querySelector('[data-mk="discard"]'); if (d) d.disabled = false; });
}
function addHero(inpEl) {
  const v = (inpEl && inpEl.value || '').trim(); if (!v) { if (inpEl) inpEl.focus(); return; }
  const h = heroesOf(M.draft).slice();
  if (!h.some((x) => x.toLowerCase() === v.toLowerCase())) h.push(v);
  M.draft.heroes = h; M.draft.hero = h.join(', '); M.dirty = true; draw();
  const n = document.querySelector('[data-mkhero]'); if (n) n.focus();
}
function addCfg(list, label) {
  const d = M.draft;
  if (list === 'sections') d.sections.push({ k: 'c_' + rnd(), label: label || '', hint: '', hidden: false });
  else if (list === 'cats') d.cats.push({ k: 'k' + rnd(), label: label || '' });
  else d.fields.push({ k: 'f_' + rnd(), label: label || '', long: false });
  M.dirty = true; draw();
  if (!label) { const all = [...document.querySelectorAll(`[data-mkf^="${list}."][data-mkf$=".label"]`)]; if (all.length) all[all.length - 1].focus(); }
}
document.addEventListener('click', (ev) => {
  const b = ev.target.closest && ev.target.closest('[data-mk]'); if (!b || H.route() !== 'mkt') return;
  const a = b.dataset.mk;
  if (a === 'reload') load();
  else if (a === 'year') { const y = +b.dataset.v; if (y && y !== M.year && leaveOk()) { M.year = y; M.view = 'board'; M.dirty = false; load(y); } }
  else if (a === 'open') { const n = b.dataset.n ? +b.dataset.n : null; open(b.dataset.view, n); }
  else if (a === 'qf') { M.qf = +b.dataset.v; draw(); }
  else if (a === 'bud') { M.bud = b.dataset.v; draw(); }
  else if (a === 'save') save();
  else if (a === 'discard') { if (confirm('Discard your changes?')) { M.dirty = false; open(M.view, M.view === 'month' ? M.m : M.q); } }
  else if (a === 'add') { const k = b.dataset.sec; M.draft[k] = [...(M.draft[k] || []), k === 'kpis' ? { name: '', target: '', actual: '' } : { t: '', d: '', owner: '', status: 'planned', due: '', cost: 0, spent: 0, cat: '', where: '', link: '' }]; M.dirty = true; draw(); const last = [...document.querySelectorAll(`[data-mkf^="${k}."]`)].filter((x) => /\.(t|name)$/.test(x.dataset.mkf)).pop(); if (last) last.focus(); }
  else if (a === 'del') { const k = b.dataset.sec, i = +b.dataset.i, x = (M.draft[k] || [])[i]; if (x && (x.t || x.name || x.d) && !confirm(`Remove "${x.t || x.name || 'this'}"?`)) return; M.draft[k].splice(i, 1); M.dirty = true; draw(); }
  else if (a === 'addcfg') addCfg(b.dataset.list, b.dataset.label || '');
  else if (a === 'mv') { const l = M.draft[b.dataset.list], i = +b.dataset.i, j = i + +b.dataset.d; if (j < 0 || j >= l.length) return; [l[i], l[j]] = [l[j], l[i]]; M.dirty = true; draw(); }
  else if (a === 'rm') { const l = M.draft[b.dataset.list], i = +b.dataset.i, n = +b.dataset.used || 0; if (n && !confirm(`"${l[i].label}" is used in ${n} month${n > 1 ? 's' : ''}. Delete it anyway? ${b.dataset.list === 'cats' ? 'Those items become Not classified.' : 'What was written there is kept but no longer shown.'}`)) return; l.splice(i, 1); M.dirty = true; draw(); }
  else if (a === 'copy') { const from = +b.dataset.v; if (!confirm(`Start ${M.year} from the ${from} plan? Themes, ideas, hero products, sections and the list of items are copied; dates, status and money spent are not.`)) return; H.api('POST', '/api/data?mk=1', { action: 'copy', year: M.year, from }).then(() => { H.toast(`${M.year} started from ${from}.`); load(); }).catch((err) => H.toast(err.message)); }
  else if (a === 'keep') { H.api('POST', '/api/data?mk=1', { action: 'keep', year: M.year }).then(() => { H.toast(`The plan is now your ${M.year} plan.`); load(); }).catch((err) => H.toast(err.message)); }
  else if (a === 'clear') { if (!confirm(`Remove the sample plan for ${M.year}? Everything in ${M.year}, including any changes you made to it, is deleted.`)) return; H.api('POST', '/api/data?mk=1', { action: 'clear', year: M.year }).then(() => { H.toast('Sample removed.'); load(); }).catch((err) => H.toast(err.message)); }
  else if (a === 'hero-add') addHero(b.closest('.mk-hadd').querySelector('[data-mkhero]'));
  else if (a === 'hero-del') { const h = heroesOf(M.draft).slice(); h.splice(+b.dataset.i, 1); M.draft.heroes = h; M.draft.hero = h.join(', '); M.dirty = true; draw(); }
  else if (a === 'csv') csv();
  else if (a === 'print') window.print();
});
document.addEventListener('input', (ev) => {
  const t = ev.target; if (!t || !t.dataset || !M.draft || H.route() !== 'mkt') return;
  if (t.dataset.mkc) { const p = t.dataset.mkc; setPath(M.draft, p, /\.hidden$/.test(p) ? !t.checked : t.checked); markDirty(); const r = t.closest('.mk-sr'); if (r && /\.hidden$/.test(p)) r.classList.toggle('off', !t.checked); return; }
  const f = t.dataset.mkf; if (!f) return;
  let v = t.value;
  if (t.type === 'number') v = v === '' ? 0 : Math.max(0, Number(v) || 0);
  setPath(M.draft, f, v); markDirty();
  if (t.tagName === 'SELECT' && /\.status$/.test(f)) { const it = t.closest('.mk-it'); if (it) it.className = 'mk-it ' + (ST[v] || ST.planned)[1]; }
  if (t.tagName === 'TEXTAREA' && t.classList.contains('mk-auto')) { t.style.height = 'auto'; t.style.height = t.scrollHeight + 2 + 'px'; }
});
// numbers and categories change the budget table: redraw when the field is left, not on every key
document.addEventListener('change', (ev) => { const t = ev.target; if (!t || !t.dataset || H.route() !== 'mkt' || M.view !== 'month') return; const f = t.dataset.mkf || ''; if (t.type === 'number' || /\.cat$/.test(f)) setTimeout(draw, 0); });
window.addEventListener('beforeunload', (ev) => { if (M.dirty && H.route() === 'mkt') { ev.preventDefault(); ev.returnValue = ''; } });
document.addEventListener('keydown', (ev) => { const t = ev.target; if (ev.key === 'Enter' && t && t.dataset && t.dataset.mkhero && H.route() === 'mkt') { ev.preventDefault(); addHero(t); } });
// picking a product from the Catalogue list adds it straight away
document.addEventListener('input', (ev) => { const t = ev.target; if (!t || !t.dataset || !t.dataset.mkhero || H.route() !== 'mkt' || !M.products) return; if (ev.inputType === 'insertReplacementText' || (ev.inputType == null && M.products.includes(t.value))) addHero(t); });
document.addEventListener('keydown', (ev) => { if ((ev.ctrlKey || ev.metaKey) && ev.key === 's' && H.route() === 'mkt' && M.draft && edit()) { ev.preventDefault(); save(); } });
export function mkLeaveOk() { return H.route() !== 'mkt' || leaveOk(); }
export function mkClean() { M.dirty = false; }
