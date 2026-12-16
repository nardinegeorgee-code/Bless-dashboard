/* Pay & KPIs page (Odoo tab "pay", Commercial › Pay · الحوافز, Super Admin only).
 * Data from api/_pay.js: each person's salary, invoiced against target, the pay ladder level, KPI1, the 1% commission,
 * KPI2 (different customers), the month's total now and at this pace, and the quarter bonus. Styles: .py- plus .rv-/.kp- */
let H = { api: async () => ({}), esc: (s) => String(s ?? ''), toast: () => {}, rerender: () => {}, setMonth: () => {} };
export function initPay(h) { H = { ...H, ...h }; }
const P = { edit: '', show: 'now' };

const e = (s) => H.esc(s);
const bi = (en, ar) => `${e(en)} · <span class="wp-ar" lang="ar" dir="rtl">${e(ar)}</span>`;
const M = (v) => Math.round(v || 0).toLocaleString('en-US');
const K = (v) => { const a = Math.abs(v || 0); return a >= 1e6 ? (a / 1e6).toFixed(2).replace(/\.?0+$/, '') + 'M' : a >= 1e3 ? (a / 1e3).toFixed(a >= 1e5 ? 0 : 1).replace(/\.0$/, '') + 'K' : String(Math.round(a)); };
const pc = (v) => Math.round(v || 0) + '%';
const mName = (m) => new Date(m + '-15T00:00:00Z').toLocaleDateString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' });
const mShort = (m) => new Date(m + '-15T00:00:00Z').toLocaleDateString('en-GB', { month: 'short', timeZone: 'UTC' });
const tile = (l, v, sub, cls = '') => `<div class="rv-tile ${cls}"><span class="rv-tl">${e(l)}</span><b class="rv-tv">${v}</b>${sub ? `<span class="rv-ts">${sub}</span>` : ''}</div>`;
const tag = (t, c = '') => `<span class="kp-tag ${c}">${e(t)}</span>`;
const lvlTag = (pct) => (pct >= 80 ? tag('80%+', 'ok') : pct >= 70 ? tag('70%+', 'ok') : pct >= 60 ? tag('60%+', 'warn') : tag('below 60%', 'bad'));

function nextStep(r, rules, row) {
  if (row.future || !row.target) return '';
  const pct = row.live ? row.pace.pct : row.now.pct, inv = row.invoiced;
  const lvl = rules.pay.find((l) => l.from > row.now.pct);
  const bits = [];
  if (lvl) { const need = Math.max(0, Math.round((lvl.from / 100) * row.target - inv)); const gain = lvl.salary > row.now.salaryPct ? 'full salary' : lvl.commission ? `+1% of sales (≈${K((lvl.from / 100) * row.target * rules.commission / 100)})` : lvl.kpi1 ? `+KPI1 ${K(rules.kpi1)}` : ''; bits.push(`<b>${K(need)}</b> more invoiced → ${lvl.from}%${gain ? ': ' + gain : ''}`); }
  if (!row.now.kpi2ok && row.customers < rules.kpi2Count) bits.push(`<b>${rules.kpi2Count - row.customers}</b> more different customers → KPI2 ${K(rules.kpi2)}${row.now.pct < rules.kpi2From ? ` (needs ${rules.kpi2From}%)` : ''}`);
  return bits.length ? `<div class="py-next">${bits.join('<br>')}</div>` : pct >= 80 ? '<div class="py-next ok">Top level reached 👏</div>' : '';
}

export function payPage(sec) {
  if (sec.error) return `<div class="empty"><b>Could not work out the pay</b><span>${e(sec.error)}</span><button class="btn" data-act="od-refresh">Try again</button></div>`;
  const D = sec; if (!D.people) return '<div class="empty"><b>Nothing to show</b></div>';
  const R = D.rules, m = D.month, live = m === D.current;
  const months = []; { let y = +D.current.slice(0, 4), mo = +D.current.slice(5, 7); for (let i = 0; i < 6; i++) { months.push(`${y}-${String(mo).padStart(2, '0')}`); mo--; if (!mo) { mo = 12; y--; } } }
  const picker = `<div class="seg" role="group">${months.reverse().map((x) => `<button type="button" class="${x === m ? 'on' : ''}" data-py="month" data-v="${x}">${e(mShort(x))}${x === D.current ? ' · now' : ''}</button>`).join('')}</div>`;
  const showSeg = live ? `<div class="seg" role="group"><button type="button" class="${P.show === 'now' ? 'on' : ''}" data-py="show" data-v="now">${bi('If the month ended today', 'لو الشهر خلص النهارده')}</button><button type="button" class="${P.show === 'pace' ? 'on' : ''}" data-py="show" data-v="pace">${bi('At this pace', 'بنفس المعدل')}</button></div>` : '';
  const row = (p) => p.months.find((x) => x.month === m);
  const val = (r) => (live && P.show === 'pace' && r.pace ? r.pace : r.now);
  const rows = D.people.map((p) => ({ p, r: row(p) })).filter((x) => x.r && !x.r.future);
  const tot = rows.reduce((a, { r }) => { const v = val(r); a.total += v.total; a.bonus += v.bonus; a.salary += v.salary; a.top += v.pct >= 80 ? 1 : 0; return a; }, { total: 0, bonus: 0, salary: 0, top: 0 });
  const qOn = D.people.filter((p) => p.quarter.all80).length;
  const tiles = `<div class="rv-tiles sm">${tile('Total pay · إجمالي المستحق', K(tot.total), `EGP for ${mName(m)}`)}${tile('Salaries · المرتبات', K(tot.salary), 'after the 75% rule')}${tile('KPIs & commission · الحوافز', K(tot.bonus), 'KPI1 + 1% + KPI2')}${tile('At 80% or more · ٨٠٪ فأكثر', `${tot.top} / ${rows.length}`, 'people')}${tile(`Quarter bonus · حافز الربع (${D.quarter})`, `${qOn} / ${D.people.length}`, 'on track: every month 80%+', qOn ? '' : 'kp-tw')}</div>`;
  const noSal = D.people.filter((p) => !p.base).length;
  const table = `<section class="panel rv-card"><div class="rv-ch"><h2>${bi('Each salesperson', 'كل مندوب')} · ${e(mName(m))}</h2></div>
    <p class="kp-intro">Achievement = <b>invoiced before VAT</b> (invoices minus credit notes, online orders left out) ÷ monthly target from the Sales plan. ${live ? `Day ${D.wdDone} of ${D.wdAll} working days: “At this pace” stretches today's numbers to the end of the month.` : ''}${noSal ? ` <b class="kp-bad">${noSal} without a salary: click “Set” to type it.</b>` : ''}</p>
    <div class="tablewrap"><table class="dt kp-t py-t"><thead><tr><th>Person</th><th class="num">Total · الإجمالي</th><th class="num">Achieved</th><th class="num">Invoiced / target</th><th class="num">Salary · المرتب</th><th class="num">Salary paid</th><th class="num">KPI1</th><th class="num">1% sales</th><th class="num">Customers → KPI2</th></tr></thead><tbody>
    ${rows.map(({ p, r }) => {
      const v = val(r), ed = P.edit === p.name;
      const sal = ed ? `<span class="py-ed"><input class="input sm" type="number" min="0" step="100" data-pyi="sal" value="${p.base || ''}" placeholder="EGP"><button class="btn sm" data-py="save" data-v="${e(p.name)}">Save</button><button class="btn sm ghost" data-py="cancel">✕</button></span>` : `${p.base ? `<b>${M(p.base)}</b>` : '<span class="kp-bad">–</span>'} <button class="btn sm ghost" data-py="edit" data-v="${e(p.name)}">${p.base ? 'Change' : 'Set'}</button><div class="muted kp-s">${e(p.baseFrom || 'No salary found in Odoo')}</div>`;
      const inv = live && P.show === 'pace' ? r.paceInvoiced : r.invoiced, cust = live && P.show === 'pace' ? Math.round(r.customers * (D.wdAll / Math.max(1, D.wdDone))) : r.customers;
      return `<tr><td><b>${e(p.name)}</b><div class="muted kp-s">${e(p.odoo || 'not matched to Odoo')}</div>${nextStep(p, R, r)}</td><td class="num"><b class="py-tot">${M(v.total)}</b><div class="muted kp-s">EGP</div></td><td class="num"><b>${pc(v.pct)}</b><br>${lvlTag(v.pct)}</td><td class="num">${K(inv)} <span class="muted">/ ${K(r.target)}</span></td><td class="num">${sal}</td><td class="num">${M(v.salary)}<div class="muted kp-s">${v.salaryPct}%</div></td><td class="num ${v.kpi1 ? 'kp-ok' : 'muted'}">${v.kpi1 ? M(v.kpi1) : '–'}</td><td class="num ${v.commission ? 'kp-ok' : 'muted'}">${v.commission ? M(v.commission) : '–'}</td><td class="num">${cust} / ${R.kpi2Count}<div class="${v.kpi2 ? 'kp-ok' : 'muted'}">${v.kpi2 ? M(v.kpi2) : '–'}</div></td></tr>`;
    }).join('')}</tbody></table></div></section>`;
  const quarter = `<section class="panel rv-card"><div class="rv-ch"><h2>${bi(`Quarter bonus · ${D.quarter}`, 'حافز الربع')}</h2></div><p class="kp-intro">If every month of the quarter reaches ${R.quarterAt}% or more, the person gets ${R.quarter}% of the quarter's invoiced sales.</p>
    <div class="tablewrap"><table class="dt kp-t"><thead><tr><th>Person</th>${D.qMonths.map((x) => `<th class="num">${e(mShort(x))}</th>`).join('')}<th class="num">Quarter invoiced</th><th class="num">Quarter bonus</th></tr></thead><tbody>
    ${D.people.map((p) => `<tr><td><b>${e(p.name)}</b></td>${p.months.map((r) => `<td class="num">${r.future ? '<span class="muted">to come</span>' : `${pc(r.live ? r.pace.pct : r.now.pct)}${r.live ? '<div class="muted kp-s">at pace</div>' : ''}<br>${(r.live ? r.pace.pct : r.now.pct) >= R.quarterAt ? tag('✓', 'ok') : tag('✗', 'bad')}`}</td>`).join('')}<td class="num">${K(p.quarter.invoiced)}</td><td class="num">${p.quarter.bonus ? `<b class="kp-ok">${M(p.quarter.bonus)}</b>` : p.quarter.possible ? `<span class="kp-warn">≈ ${M(p.quarter.possible)}</span><div class="muted kp-s">if every month stays at ${R.quarterAt}%+</div>` : '<span class="muted">not this quarter</span>'}</td></tr>`).join('')}
    </tbody></table></div></section>`;
  const rules = `<details class="kp-howbox"><summary>${bi('The rules', 'القواعد')}</summary><div class="kp-howin"><table class="dt kp-t kp-mini"><thead><tr><th>Achieved</th><th>Salary</th><th>KPI1</th><th>1% of sales</th><th>KPI2</th></tr></thead><tbody>${R.pay.map((l) => `<tr><td>${l.from ? `${l.from}% or more` : 'below ' + (R.pay[1] ? R.pay[1].from : 60) + '%'}</td><td>${l.salary}%</td><td>${l.kpi1 ? M(R.kpi1) : '–'}</td><td>${l.commission ? R.commission + '%' : '–'}</td><td>${l.from >= R.kpi2From ? `${M(R.kpi2)} if ${R.kpi2Count}+ customers` : '–'}</td></tr>`).join('')}</tbody></table>
    <ul class="kp-how"><li><b>Achieved</b> = invoiced before VAT ÷ the person's monthly target on the Sales plan.</li><li><b>KPI2</b>: at least ${R.kpi2Count} <b>different</b> customers placed an order that month (a customer who orders twice counts once), from ${R.kpi2From}% achieved.</li><li><b>Quarter</b>: every month at ${R.quarterAt}%+ → ${R.quarter}% of the quarter's invoiced sales.</li><li><b>Salary</b>: the wage on their Odoo contract, unless you typed one here.</li><li>Targets and these rules are changed on <b>Targets & plan</b>.</li></ul></div></details>`;
  return `<div class="rvw pyw"><p class="kp-lead">${bi('What each salesperson earns this month and this quarter', 'مستحقات كل مندوب هذا الشهر وهذا الربع')}</p>
    <div class="kp-bar">${picker}${showSeg}</div>${(D.notes || []).map((n) => `<p class="rv-warn">${e(n)}</p>`).join('')}${tiles}${table}${quarter}${rules}</div>`;
}

document.addEventListener('click', (ev) => {
  const b = ev.target.closest && ev.target.closest('[data-py]'); if (!b || !document.querySelector('.pyw')) return;
  const a = b.dataset.py, v = b.dataset.v;
  if (a === 'month') { P.edit = ''; H.setMonth(v); return; }
  if (a === 'show') { P.show = v; H.rerender(); return; }
  if (a === 'edit') { P.edit = v; H.rerender(); setTimeout(() => document.querySelector('[data-pyi="sal"]')?.focus(), 30); return; }
  if (a === 'cancel') { P.edit = ''; H.rerender(); return; }
  if (a === 'save') {
    const el = document.querySelector('[data-pyi="sal"]'), amount = el ? el.value : '';
    H.api('POST', '/api/odoo', { action: 'pay-salary', person: v, amount }).then(() => { P.edit = ''; H.toast('Salary saved'); H.reload(); }).catch((err) => H.toast(err.message || 'Could not save'));
  }
});
