/* Employees' salaries page (Odoo tab "salaries", Super Admin only). Data from api/_salaries.js. Styles reuse .rv-/.cf-. */
let H = { money: (v) => String(Math.round(v)), esc: (s) => String(s ?? ''), rerender: () => {} };
export function initSalaries(h) { H = { ...H, ...h }; }

const S = { q: '', dept: '', sort: 'paid', page: 0, sel: null, uPage: 0, inactive: false };
let SEC = null;
const e = (s) => H.esc(s), money = (v) => H.money(v);
const M = (v) => { const a = Math.abs(v || 0), s = v < 0 ? '−' : ''; return a >= 1e6 ? s + (a / 1e6).toFixed(2) + 'M' : a >= 1e3 ? s + (a / 1e3).toFixed(a >= 1e5 ? 0 : 1) + 'K' : s + Math.round(a); };
const int = (v) => Math.round(v || 0).toLocaleString('en-US');
const mLabel = (k, long) => new Date(k + '-15T12:00:00Z').toLocaleDateString('en-GB', { month: long ? 'long' : 'short', year: long ? 'numeric' : '2-digit', timeZone: 'UTC' });
const fDate = (d) => (d ? new Date(d + 'T12:00:00Z').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }) : '–');
const sum = (a, f) => a.reduce((x, v) => x + (f ? f(v) : v), 0);
const seg = (act, cur, opts) => `<div class="seg" role="group">${opts.map(([v, l]) => `<button type="button" class="${String(cur) === String(v) ? 'on' : ''}" data-sl="${act}" data-v="${e(v)}">${e(l)}</button>`).join('')}</div>`;
const tile = (l, v, sub, cls = '') => `<div class="rv-tile ${cls}"><span class="rv-tl">${e(l)}</span><b class="rv-tv">${v}</b>${sub ? `<span class="rv-ts">${sub}</span>` : ''}</div>`;
const card = (title, body, extra = '', note = '') => `<section class="panel rv-card"><div class="rv-ch"><h2>${e(title)}</h2>${extra}</div>${body}${note ? `<p class="rv-note">${note}</p>` : ''}</section>`;
const pager = (act, page, pages) => (pages > 1 ? `<div class="rv-pager"><button class="btn sm" data-sl="${act}" data-v="${page - 1}" ${page ? '' : 'disabled'}>Prev</button><span class="muted">Page ${page + 1} of ${pages}</span><button class="btn sm" data-sl="${act}" data-v="${page + 1}" ${page + 1 < pages ? '' : 'disabled'}>Next</button></div>` : '');

function rows() {
  const ms = SEC.months, cur = ms[ms.length - 1], lf = ms[ms.length - 2], by = new Map();
  for (const p of SEC.pays) if (p[0]) { const a = by.get(p[0]) || []; a.push(p); by.set(p[0], a); }
  const slips = new Map(); for (const s of SEC.payslips) { const a = slips.get(s.emp) || []; a.push(s); slips.set(s.emp, a); }
  return SEC.employees.map((x) => {
    const ps = by.get(x.id) || [], mon = ms.map((k) => sum(ps.filter((p) => p[1].startsWith(k)), (p) => p[2])), paidM = mon.filter((v) => v > 0);
    return { ...x, ps, mon, total: sum(mon), last: mon[ms.length - 2], now: mon[ms.length - 1], avg: paidM.length ? sum(paidM) / paidM.length : 0, slips: slips.get(x.id) || [], cur, lf };
  });
}

export function salariesPage(sec) {
  if (sec.error) return `<div class="empty"><b>Could not read salaries</b><span>${e(sec.error)}</span><button class="btn" data-act="od-refresh">Try again</button></div>`;
  if (!sec.employees) return `<div class="empty"><b>Nothing to show</b><span>The report came back empty.</span></div>`;
  SEC = sec;
  const all = rows(), ms = sec.months, lf = ms[ms.length - 2];
  const active = all.filter((x) => x.active), wages = sum(active, (x) => x.wage), paid12 = sum(all, (x) => x.total), unmatched = sec.pays.filter((p) => !p[0]), unV = sum(unmatched, (p) => p[2]);
  const depts = [...new Set(all.map((x) => x.dept))].sort();
  const q = S.q.trim().toLowerCase();
  let list = all.filter((x) => (S.inactive || x.active || x.total > 0) && (!S.dept || x.dept === S.dept) && (!q || x.name.toLowerCase().includes(q) || x.job.toLowerCase().includes(q)));
  const key = { paid: (x) => -x.total, wage: (x) => -x.wage, last: (x) => -x.last, name: null }[S.sort];
  list = key ? list.sort((a, b) => key(a) - key(b)) : list.sort((a, b) => a.name.localeCompare(b.name));
  const per = 20, pages = Math.ceil(list.length / per), page = Math.min(S.page, Math.max(0, pages - 1)), show = list.slice(page * per, page * per + per);
  const sel = S.sel !== null ? all.find((x) => x.id === S.sel) : null;
  return `<div class="rvw">
    <header class="rv-hero"><div><p class="eyebrow">Employees' salaries · only you can see this page</p><h1>Employees' salaries</h1>
      <p class="muted">${sec.hasContracts ? 'Salary = the wage on the employee\'s contract in Odoo. ' : ''}${sec.hasSlips ? 'Payslips are shown when there are any. ' : ''}Paid = staff payments from bank and cash (salaries, bonuses, commissions, advances, social insurance), matched to the employee by their contact or by their name in the payment description.</p></div></header>
    ${(sec.notes || []).length ? `<div class="rv-warn">${sec.notes.map(e).join('<br>')}</div>` : ''}
    <div class="rv-tiles">${tile('Employees', int(active.length), `${int(all.length - active.length)} archived`)}${tile('Monthly salaries on contracts', wages ? 'EGP ' + M(wages) : '–', wages ? `${int(active.filter((x) => x.wage).length)} employees with a salary in Odoo` : 'no salaries recorded in Odoo')}${tile('Paid to staff, ' + ms.length + ' months', 'EGP ' + M(paid12 + unV), `EGP ${M(paid12)} matched to employees`)}${tile('Paid in ' + mLabel(lf, true), 'EGP ' + M(sum(all, (x) => x.last) + sum(unmatched.filter((p) => p[1].startsWith(lf)), (p) => p[2])), '', 'rv-hi')}</div>
    ${card('Every employee', `<div class="rv-tools"><input class="input rv-search" type="search" placeholder="Search a name or job" value="${e(S.q)}" data-sli="q"><select class="input rv-pick" data-sli="dept"><option value="">All departments</option>${depts.map((d) => `<option ${d === S.dept ? 'selected' : ''}>${e(d)}</option>`).join('')}</select>${seg('sort', S.sort, [['paid', 'Most paid'], ['wage', 'Highest salary'], ['last', 'Paid last month'], ['name', 'A–Z']])}<label class="rv-chk"><input type="checkbox" data-sli="inactive" ${S.inactive ? 'checked' : ''}> Show archived employees with no payments</label></div>
      <div class="tablewrap"><table class="dt"><thead><tr><th>Employee</th><th>Department</th><th>Job</th><th class="num">Salary</th><th class="num">Paid ${e(mLabel(lf))}</th><th class="num">Paid this month</th><th class="num">Average month paid</th><th class="num">Paid, ${ms.length} months</th></tr></thead><tbody>
      ${show.map((x) => `<tr class="rv-click${S.sel === x.id ? ' rv-selrow' : ''}" data-sl="sel" data-v="${x.id}"><td><bdi>${e(x.name)}</bdi>${x.active ? '' : ' <span class="rv-old">Archived</span>'}</td><td class="muted">${e(x.dept)}</td><td class="muted">${e(x.job || '–')}</td><td class="num">${x.wage ? `<b>${money(x.wage)}</b>` : '–'}</td><td class="num">${x.last ? money(x.last) : '–'}</td><td class="num">${x.now ? money(x.now) : '–'}</td><td class="num">${x.avg ? money(x.avg) : '–'}</td><td class="num"><b>${x.total ? money(x.total) : '–'}</b></td></tr>`).join('')}</tbody></table></div>${pager('page', page, pages)}`, '',
      'Click an employee for their payments month by month. Paid can be higher than the salary in a month with a bonus or an advance, and lower when part of the salary is paid outside bank and cash.')}
    ${sel ? detail(sel) : ''}
    ${unmatchedCard(unmatched, unV)}</div>`;
}

function detail(x) {
  const ms = SEC.months, mx = Math.max(1, ...x.mon, x.wage || 0, ...x.slips.map((s) => s.net));
  const net = (k) => sum(x.slips.filter((s) => s.m === k), (s) => s.net);
  const chart = `<div class="cf-g sm" style="--n:${ms.length}">${ms.map((k, i) => `<div class="cf-gm" title="${e(mLabel(k, true))}: paid ${e(money(x.mon[i]))}${x.slips.length ? ', payslip ' + e(money(net(k))) : ''}"><div class="cf-gb">${x.slips.length ? `<i class="inv" style="height:${(net(k) / mx * 100).toFixed(1)}%"></i>` : ''}<i class="in" style="height:${(x.mon[i] / mx * 100).toFixed(1)}%"></i></div><span class="cf-net">${x.mon[i] ? e(M(x.mon[i])) : ''}</span><span class="rv-cl">${e(mLabel(k))}</span></div>`).join('')}</div>
    <div class="rv-legend"><span><i class="rv-sw cf-in"></i>Paid</span>${x.slips.length ? '<span><i class="rv-sw cf-inv"></i>Payslip (net)</span>' : ''}${x.wage ? `<span>Salary on ${e(x.wageFrom.toLowerCase())}: ${e(money(x.wage))} a month</span>` : ''}</div>`;
  const ps = [...x.ps].sort((a, b) => (a[1] < b[1] ? 1 : -1)), per = 15, pages = Math.ceil(ps.length / per), page = Math.min(S.uPage, Math.max(0, pages - 1));
  const kinds = new Map(); for (const p of x.ps) kinds.set(p[3], (kinds.get(p[3]) || 0) + p[2]);
  return card(x.name, `<div class="rv-tiles sm">${tile('Salary', x.wage ? money(x.wage) : '–', x.wage ? `${x.wageFrom}${x.contractStart ? ' since ' + fDate(x.contractStart) : ''}` : 'no salary recorded in Odoo')}${tile('Paid, ' + ms.length + ' months', 'EGP ' + M(x.total), `${int(x.ps.length)} payments`)}${tile('Average month paid', x.avg ? 'EGP ' + M(x.avg) : '–', `${x.mon.filter((v) => v > 0).length} months with a payment`)}${tile('Department', e(x.dept), e(x.job))}</div>
    ${chart}
    ${kinds.size ? `<div class="rv-by"><span class="rv-byl">What was paid</span>${[...kinds.entries()].sort((a, b) => b[1] - a[1]).map(([k, v]) => `<span class="rv-byc"><b>${e(k)}</b> ${e(M(v))}</span>`).join('')}</div>` : ''}
    ${ps.length ? `<div class="tablewrap"><table class="dt"><thead><tr><th>Date</th><th>Booked against</th><th>Description</th><th>Paid from</th><th>Entry</th><th class="num">Amount</th></tr></thead><tbody>${ps.slice(page * per, page * per + per).map((p) => `<tr><td>${e(fDate(p[1]))}</td><td>${e(p[3])}</td><td class="muted"><bdi>${e(p[5])}</bdi></td><td class="muted">${e(p[6])}</td><td class="mono">${e(p[7])}</td><td class="num"><b>${money(p[2])}</b></td></tr>`).join('')}</tbody></table></div>${pager('uPage', page, pages)}` : '<p class="muted">No staff payments matched to this employee. Their salary may be paid in one bank transfer for everyone, or booked without their name.</p>'}`,
    '<button class="btn sm" data-sl="sel" data-v="">Close</button>');
}

function unmatchedCard(list, tot) {
  if (!list.length) return '';
  const g = new Map(); for (const p of list) { const k = p[4] || p[5] || p[3] || 'No description'; const x = g.get(k) || { k, v: 0, n: 0, acc: p[3] }; x.v += p[2]; x.n++; g.set(k, x); }
  const rowsG = [...g.values()].sort((a, b) => b.v - a.v), per = 15, pages = Math.ceil(rowsG.length / per), page = Math.min(S.uPage, Math.max(0, pages - 1));
  return card('Staff payments not matched to an employee', `<p class="muted">EGP ${e(money(tot))} in ${int(list.length)} payments: whole-payroll transfers, daily workers, or payments whose description has no employee name.</p>
    <div class="tablewrap"><table class="dt"><thead><tr><th>Paid to / description</th><th>Booked against</th><th class="num">Payments</th><th class="num">Amount</th></tr></thead><tbody>${rowsG.slice(page * per, page * per + per).map((x) => `<tr><td><bdi>${e(x.k)}</bdi></td><td class="muted">${e(x.acc)}</td><td class="num">${int(x.n)}</td><td class="num"><b>${money(x.v)}</b></td></tr>`).join('')}</tbody></table></div>${pager('uPage', page, pages)}`, '',
    'To have these counted under the right person, put the employee as the contact on the payment in Odoo, or write their full name in the description.');
}

document.addEventListener('click', (ev) => {
  const b = ev.target.closest && ev.target.closest('[data-sl]'); if (!b || !SEC) return;
  const a = b.dataset.sl, v = b.dataset.v;
  if (a === 'sort') { S.sort = v; S.page = 0; }
  else if (a === 'page') S.page = +v;
  else if (a === 'uPage') S.uPage = +v;
  else if (a === 'sel') { S.sel = v === '' || S.sel === +v ? null : +v; S.uPage = 0; }
  else return;
  H.rerender();
});
document.addEventListener('input', (ev) => {
  const t = ev.target, k = t && t.dataset && t.dataset.sli; if (!k || !SEC) return;
  if (k === 'q') { S.q = t.value; S.page = 0; const pos = t.selectionStart; H.rerender(); const n = document.querySelector('[data-sli="q"]'); if (n) { n.focus(); n.setSelectionRange(pos, pos); } return; }
  if (k === 'dept') S.dept = t.value; else if (k === 'inactive') S.inactive = t.checked;
  S.page = 0; H.rerender();
});
