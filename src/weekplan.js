/* Weekly plan (route "wplan"): salespeople plan next week's visits by day, area and customer with the order and cash
 * they expect; district managers plan their own, join visits, comment, edit, approve or send back; the Super Admin
 * sees everyone and sets who manages whom. Server: api/_weekplan.js through /api/data?wp=... Styles: .wp- */
let H = { api: async () => ({}), esc: (s) => String(s ?? ''), toast: () => {}, route: () => '' };
export function initWeekplan(h) { H = { ...H, ...h }; }

const OBJ = [['reorder', 'إعادة الطلب', 'blue'], ['collect', 'تحصيل المستحقات', 'red'], ['slab', 'الوصول للشريحة التالية', 'purple'], ['products', 'إضافة منتجات جديدة', 'green'], ['first', 'أول طلبية', 'teal'], ['winback', 'استرجاع العميل', 'orange'], ['relation', 'متابعة وتواصل', 'gray'], ['other', 'أخرى', 'gray']];
const OBJM = Object.fromEntries(OBJ.map(([k, l, c]) => [k, { l, c }]));
const goalsOf = (o) => (Array.isArray(o) ? o : String(o || '').split(',')).filter((k) => OBJM[k]);
const goalCls = (c) => (c === 'red' ? 'bad' : c === 'green' ? 'ok' : c === 'orange' ? 'warn' : 'info');
const goalTags = (o) => (goalsOf(o).length ? goalsOf(o) : ['other']).map((k) => `<span class="kp-tag ${goalCls(OBJM[k].c)}" lang="ar" dir="rtl">${e(OBJM[k].l)}</span>`).join(' ');
const STATUS = { none: ['Not started · لم تبدأ', ''], draft: ['Draft · مسودة', ''], submitted: ['Waiting for approval · في انتظار الاعتماد', 'warn'], changes: ['Sent back for changes · مطلوب تعديل', 'bad'], approved: ['Approved · معتمدة', 'ok'] };
/** A heading in English and Arabic. */
const bi = (en, ar) => `${e(en)} · <span class="wp-ar" lang="ar" dir="rtl">${e(ar)}</span>`;
const W = { an: { weeks: 8, who: '', ex: true, data: null, busy: false }, me: null, err: '', week: '', who: '', view: 'person', group: 'day', data: null, actual: null, team: null, cust: null, found: null, form: null, res: null, cq: '', carea: '', far: null, open: new Set(), back: false, busy: false, settings: false };

/* ---------- small helpers ---------- */
const e = (s) => H.esc(s);
const DAY = 86400000;
const addD = (d, k) => new Date(Date.parse(d + 'T00:00:00Z') + k * DAY).toISOString().slice(0, 10);
const cairoToday = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
const weekOf = (d) => addD(d, -((new Date(d + 'T00:00:00Z').getUTCDay() + 1) % 7));
const days = (wk) => [0, 1, 2, 3, 4, 5, 6].map((k) => addD(wk, k)).filter((d) => new Date(d + 'T00:00:00Z').getUTCDay() !== 5);
const fD = (d, o = { weekday: 'short', day: 'numeric', month: 'short' }) => (d ? new Date(d + 'T12:00:00Z').toLocaleDateString('en-GB', { ...o, timeZone: 'UTC' }) : '');
const when = (ms) => (ms ? new Date(ms).toLocaleString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Africa/Cairo' }) : '');
const M = (v) => { const a = Math.abs(v || 0); return !a ? '–' : a >= 1e6 ? (a / 1e6).toFixed(2).replace(/\.?0+$/, '') + 'M' : a >= 1e3 ? (a / 1e3).toFixed(a >= 1e5 ? 0 : 1).replace(/\.0$/, '') + 'K' : String(Math.round(a)); };
const sum = (a, f) => a.reduce((x, v) => x + (Number(f(v)) || 0), 0);
const nameOf = (id) => { if (W.me && id === W.me.me.id) return 'You'; const n = W.data && W.data.names && W.data.names[id]; if (n) return n; const p = W.me && W.me.people.find((x) => x.id === id); return p ? p.name : 'someone'; };
const tag = (t, c = '') => `<span class="kp-tag ${c}">${e(t)}</span>`;
const tile = (l, v, sub, cls = '') => `<div class="rv-tile ${cls}"><span class="rv-tl">${e(l)}</span><b class="rv-tv">${v}</b>${sub ? `<span class="rv-ts">${sub}</span>` : ''}</div>`;
const seg = (act, cur, opts) => `<div class="seg" role="group">${opts.map(([v, l]) => `<button type="button" class="${String(cur) === String(v) ? 'on' : ''}" data-wp="${act}" data-v="${e(v)}">${e(l)}</button>`).join('')}</div>`;
const isPlanner = (role) => role === 'salesperson' || role === 'district_manager';
const live = () => document.getElementById('live');
function draw() { const el = live(); if (el && H.route() === 'wplan') el.innerHTML = page(); }
async function run(fn) { try { W.busy = true; await fn(); } catch (err) { H.toast(err.message || 'Something went wrong', 'err'); } finally { W.busy = false; } }

/* ---------- loading ---------- */
export async function wpEnter() {
  if (!live()) return;
  live().innerHTML = '<div class="empty"><b>Loading your weekly plan…</b></div>';
  try { W.me = await H.api('GET', '/api/data?wp=me'); } catch (err) { live().innerHTML = `<div class="empty"><b>Could not open the weekly plan</b><span>${e(err.message)}</span></div>`; return; }
  const t = W.me.today || cairoToday(), wd = new Date(t + 'T00:00:00Z').getUTCDay();
  if (!W.week) W.week = wd >= 3 && wd <= 5 ? addD(weekOf(t), 7) : weekOf(t); // from Wednesday on, people plan next week
  const self = W.me.people.find((p) => p.id === W.me.me.id);
  if (!W.who) { W.view = W.me.canManage || !self ? 'team' : 'person'; W.who = self ? self.id : (W.me.people[0] || {}).id || ''; }
  await reload();
}
async function reload() {
  if (W.view === 'analysis') { await loadAnalysis(); return; }
  if (W.view === 'team') { W.team = await H.api('GET', '/api/data?wp=team&week=' + W.week).catch((err) => ({ err: err.message, rows: [] })); draw(); return; }
  if (!W.who) { draw(); return; }
  W.data = await H.api('GET', `/api/data?wp=week&user=${encodeURIComponent(W.who)}&week=${W.week}`).catch((err) => ({ err: err.message }));
  W.actual = null; draw();
  if (W.data && !W.data.err && W.week <= (W.me.today || cairoToday()) && W.data.visits.length) {
    H.api('GET', `/api/data?wp=actual&user=${encodeURIComponent(W.who)}&week=${W.week}`).then((a) => { W.actual = a; draw(); }).catch(() => {});
  }
}
async function loadCust() {
  const key = W.who;
  if (W.cust && W.cust.key === key) return;
  W.cust = { key, loading: true, list: [] }; drawForm();
  const r = await H.api('GET', `/api/data?wp=cust&user=${encodeURIComponent(W.who)}`).catch((err) => ({ err: err.message, list: [] }));
  if (W.cust && W.cust.key === key) { W.cust = { key, ...r }; drawForm(); }
}
/** Any customer in Odoo whose name, reference or city matches, as the person types. */
async function findCust(q) {
  q = q.trim(); if (q.length < 2) { W.found = null; drawForm(); return; }
  if (W.found && W.found.q === q) return;
  W.found = { q, loading: true, list: [] }; drawForm();
  const r = await H.api('GET', `/api/data?wp=cust&user=${encodeURIComponent(W.who)}&cq=${encodeURIComponent(q)}`).catch((err) => ({ err: err.message, list: [] }));
  if (W.found && W.found.q === q) { W.found = { q, ...r }; drawForm(); }
}

/* ---------- team view (managers) ---------- */
function teamView() {
  const t = W.team || { rows: [] }; if (t.err) return `<p class="rv-warn">${e(t.err)}</p>`;
  const rows = t.rows, wait = rows.filter((r) => r.status === 'submitted').length, done = rows.filter((r) => ['submitted', 'approved'].includes(r.status)).length;
  const late = (r) => !['submitted', 'approved'].includes(r.status) && Date.now() > t.due;
  return `<div class="rv-tiles sm">${tile('Plans in · الخطط المستلمة', `${done} / ${rows.length}`, 'submitted or approved')}${tile('Waiting for you · في انتظارك', wait, 'to approve or send back', wait ? 'kp-tw' : '')}${tile('Visits planned · الزيارات المخططة', sum(rows, (r) => r.visits), sum(rows, (r) => r.customers) + ' customers')}${tile('Orders expected · الطلبيات المتوقعة', M(sum(rows, (r) => r.expOrder)), 'EGP before VAT')}${tile('Cash expected · التحصيل المتوقع', M(sum(rows, (r) => r.expCollect)), 'EGP')}</div>
  <section class="panel rv-card"><div class="rv-ch"><h2>${bi("Everyone's plan for this week", 'خطط الفريق لهذا الأسبوع')}</h2></div><p class="kp-intro">Plans are due on <b>${e(when(t.due - 60000))}</b>. Click a person to open their week, comment, change visits, or approve.</p>
  <div class="tablewrap"><table class="dt kp-t"><thead><tr><th>Person</th><th>Plan</th><th class="num">Visits</th><th class="num">Customers</th><th class="num">Areas</th><th class="num">Orders expected</th><th class="num">Cash expected</th><th class="num">You join</th><th class="num">Comments</th></tr></thead><tbody>
  ${rows.map((r) => `<tr class="kp-row" data-wp="person" data-v="${e(r.user)}"><td><b>${e(r.name)}</b><div class="muted kp-s">${r.role === 'district_manager' ? 'District manager' : 'Salesperson'}</div></td><td>${r.example ? tag('Example · مثال', 'info') + ' ' : ''}${tag(STATUS[r.status][0], STATUS[r.status][1])}${late(r) ? ' ' + tag('Late', 'bad') : ''}${r.submittedAt ? `<div class="muted kp-s">sent ${e(when(r.submittedAt))}</div>` : ''}</td><td class="num">${r.visits}</td><td class="num">${r.customers}</td><td class="num">${r.zones}</td><td class="num">${M(r.expOrder)}</td><td class="num">${M(r.expCollect)}</td><td class="num">${r.joint || '–'}</td><td class="num">${r.comments || '–'}</td></tr>`).join('') || '<tr><td colspan="9" class="muted">Nobody to show yet. The Super Admin decides which salespeople each district manager looks after (Settings).</td></tr>'}
  </tbody></table></div></section>`;
}

/* ---------- one person's week ---------- */
function statusBar(d) {
  const w = d.week, st = STATUS[w.status] || STATUS.draft, late = Date.now() > w.due && !['submitted', 'approved'].includes(w.status);
  const last = [...d.comments].reverse().find((c) => !c.visit && !c.day);
  let text = '', btn = '';
  if (w.status === 'draft' || w.status === 'none') text = `Due <b>${e(when(w.due - 60000))}</b>${late ? ' · <b class="kp-bad">late</b>' : ''}`;
  if (w.status === 'submitted') text = `Sent ${e(when(w.submittedAt))}${w.submittedAt > w.due ? ' · <b class="kp-bad">after the deadline</b>' : ''} · waiting for approval`;
  if (w.status === 'changes') text = `${e(nameOf(w.decidedBy))} sent it back${last ? ': “' + e(last.body) + '”' : ''}`;
  if (w.status === 'approved') text = `Approved by ${e(nameOf(w.decidedBy))} on ${e(when(w.decidedAt))}`;
  if (d.can.own && ['draft', 'none', 'changes'].includes(w.status)) btn += `<button class="btn" data-wp="submit" ${d.visits.length ? '' : 'disabled'}>${w.status === 'changes' ? bi('Send again', 'إرسال مرة أخرى') : bi('Submit for approval', 'إرسال للاعتماد')}</button>`;
  if (d.can.manage && w.status === 'submitted') btn += `<button class="btn" data-wp="approve">${bi('Approve', 'اعتماد')}</button><button class="btn ghost" data-wp="backopen">${bi('Send back', 'إرجاع للتعديل')}</button>`;
  if (d.can.manage && w.status === 'changes') btn += `<button class="btn ghost" data-wp="approve">Approve as it is</button>`;
  if (d.can.manage && w.status === 'approved') btn += `<button class="btn ghost sm" data-wp="reopen">Unlock</button>`;
  const back = W.back ? `<div class="wp-back"><textarea class="input" rows="2" data-wpi="back" placeholder="What should change? (they see this)"></textarea><div><button class="btn" data-wp="sendback">Send back</button> <button class="btn ghost" data-wp="backclose">Cancel</button></div></div>` : '';
  return `<div class="wp-status ${st[1]}"><div>${w.example ? tag('Example · مثال', 'info') + ' ' : ''}${tag(st[0], st[1])} <span>${text}</span></div><div class="wp-btns">${btn}</div></div>${back}`;
}
function actualOf(v) {
  const a = W.actual; if (!a || !a.linked) return '';
  const hit = a.visits.filter((x) => x.partner === v.partnerId), same = hit.find((x) => x.day === v.day), any = same || hit[0];
  const ord = a.ordered[v.partnerId] || 0, today = W.me.today || cairoToday();
  if (any) return `<div class="wp-act ok">✓ Visited ${e(fD(any.day))}${any.day !== v.day ? ' (planned ' + e(fD(v.day)) + ')' : ''}${any.amount ? ' · order ' + M(any.amount) : ''}${any.collected ? ' · cash ' + M(any.collected) : ''}${ord ? ` · orders this week ${M(ord)}${v.expOrder ? ' of ' + M(v.expOrder) + ' expected' : ''}` : ''}</div>`;
  if (v.day < today) return `<div class="wp-act bad">✗ Not visited${ord ? ' · but ordered ' + M(ord) : ''}</div>`;
  return '';
}
const RES = { done: ['Visited', 'تمت الزيارة', 'ok'], missed: ['Not visited', 'لم تتم الزيارة', 'bad'], moved: ['Postponed', 'تأجلت', 'warn'] };
function resultBlock(v, d) {
  const today = d.today || W.me.today || cairoToday(), r = v.result, can = d.can.result;
  if (v.day > today) return '';
  if (W.res && W.res.id === v.id) {
    const f = W.res;
    return `<div class="wp-res wp-resf"><b>${bi('What happened', 'ماذا حدث')}</b>
      ${seg('rst', f.status, Object.entries(RES).map(([k, [en, ar]]) => [k, en + ' · ' + ar]))}
      <div class="wp-two"><div><label class="wp-l">${bi('Order taken (EGP, before VAT)', 'الطلبية الفعلية (جنيه قبل الضريبة)')}</label><input class="input" type="number" min="0" step="100" data-wpi="rorder" value="${f.order || ''}" placeholder="${v.expOrder ? 'expected ' + v.expOrder : '0'}"></div>
      <div><label class="wp-l">${bi('Cash collected (EGP)', 'المبلغ المحصل (جنيه)')}</label><input class="input" type="number" min="0" step="100" data-wpi="rcash" value="${f.cash || ''}" placeholder="${v.expCollect ? 'expected ' + v.expCollect : '0'}"></div></div>
      <label class="wp-l">${bi('Comment', 'تعليق')}</label><textarea class="input" rows="3" data-wpi="rnote" placeholder="What happened? Who did you meet, what did they say, what is next? · ماذا حدث؟">${e(f.note || '')}</textarea>
      <p class="wp-btns"><button class="btn" data-wp="rsave">${bi('Save', 'حفظ')}</button> <button class="btn ghost" data-wp="rcancel">${bi('Cancel', 'إلغاء')}</button></p></div>`;
  }
  if (!r) return can ? `<div class="wp-res empty"><button class="btn sm" data-wp="ropen" data-v="${v.id}">✎ ${bi('Write what happened', 'اكتب ما حدث')}</button></div>` : `<div class="wp-res empty muted kp-s">${bi('No result written yet', 'لم تُكتب النتيجة بعد')}</div>`;
  const [en, ar, cls] = RES[r.status] || RES.done;
  const vs = (a, x) => (x ? ` <span class="muted">/ ${M(x)} ${bi('expected', 'متوقع')}</span>` : '');
  return `<div class="wp-res ${cls}"><div class="wp-resh">${tag(en + ' · ' + ar, cls)}${r.order || v.expOrder ? `<span>${bi('Order', 'الطلبية')} <b>${M(r.order)}</b>${vs(r.order, v.expOrder)}</span>` : ''}${r.cash || v.expCollect ? `<span>${bi('Cash', 'التحصيل')} <b>${M(r.cash)}</b>${vs(r.cash, v.expCollect)}</span>` : ''}${can ? `<button class="btn sm ghost" data-wp="ropen" data-v="${v.id}">${bi('Edit', 'تعديل')}</button>` : ''}</div>
    ${r.note ? `<div class="wp-resn" dir="auto">${e(r.note)}</div>` : ''}<div class="muted kp-s">${e(nameOf(r.by))} · ${e(when(r.at))}</div></div>`;
}
function visitCard(v, d, ro) {
  const cm = d.comments.filter((c) => c.visit === v.id), open = W.open.has(v.id);
  const edited = v.updatedBy && v.updatedBy !== v.user ? `<span class="kp-tag info">Changed by ${e(nameOf(v.updatedBy))}</span>` : '';
  const acts = ro ? '' : `<div class="wp-acts">${d.can.edit ? `<button class="btn sm ghost" data-wp="edit" data-v="${v.id}">Edit</button><select class="input sm" data-wpc="move" data-v="${v.id}" aria-label="Move to another day">${days(W.week).map((x) => `<option value="${x}" ${x === v.day ? 'selected' : ''}>${e(fD(x))}</option>`).join('')}</select><button class="btn sm ghost" data-wp="del" data-v="${v.id}">Delete</button>` : ''}${d.can.manage && W.me.me.role !== 'ceo' ? `<button class="btn sm ${v.joint === W.me.me.id ? '' : 'ghost'}" data-wp="join" data-v="${v.id}">${v.joint === W.me.me.id ? '✓ I\'ll join' : 'Join this visit'}</button>` : ''}<button class="btn sm ghost" data-wp="cm" data-v="${v.id}">💬 ${cm.length || ''}</button></div>`;
  return `<div class="wp-v" id="wpv-${v.id}"><div class="wp-vh"><div><b>${e(v.partner)}</b><div class="muted kp-s">${[v.cls ? 'Class ' + v.cls : '', v.zone, v.city].filter(Boolean).map(e).join(' · ')}${ro ? ' · ' + e(fD(v.day)) : ''}</div></div><div class="wp-exp"><span>${bi('Order', 'الطلبية')} <b>${M(v.expOrder)}</b></span><span>${bi('Cash', 'التحصيل')} <b>${M(v.expCollect)}</b></span></div></div>
    <div>${goalTags(v.objective)}${v.joint ? ' ' + tag(v.joint === W.me.me.id ? 'You will join' : 'With ' + nameOf(v.joint), 'ok') : ''} ${edited}</div>
    ${v.products ? `<div class="wp-line"><span>${bi('Push', 'منتجات')}</span>${e(v.products)}</div>` : ''}${v.note ? `<div class="wp-line"><span>${bi('Note', 'ملاحظة')}</span>${e(v.note)}</div>` : ''}${actualOf(v)}${resultBlock(v, d)}${acts}
    ${open ? `<div class="wp-cm">${cm.map((c) => `<div class="wp-c"><b>${e(nameOf(c.user))}</b> <span class="muted kp-s">${e(when(c.at))}</span><div>${e(c.body)}</div></div>`).join('')}${d.can.comment ? `<div class="wp-cadd"><input class="input" data-wpi="c${v.id}" placeholder="Comment on this visit"><button class="btn sm" data-wp="say" data-v="${v.id}">Send</button></div>` : ''}</div>` : ''}</div>`;
}
function groups(d) {
  const vs = d.visits;
  if (W.group === 'area') { const g = new Map(); for (const v of vs) { const k = v.zone || v.city || 'No area'; if (!g.has(k)) g.set(k, []); g.get(k).push(v); } return [...g.entries()].sort((a, b) => b[1].length - a[1].length).map(([k, l]) => [k, l]); }
  if (W.group === 'cust') { const g = new Map(); for (const v of vs) { const k = v.partner; if (!g.has(k)) g.set(k, []); g.get(k).push(v); } return [...g.entries()].sort((a, b) => sum(b[1], (x) => x.expOrder) - sum(a[1], (x) => x.expOrder)); }
  return days(W.week).map((dd) => [dd, vs.filter((v) => v.day === dd)]);
}
function dayReport(day, d) {
  const today = d.today || W.me.today || cairoToday(); if (day > today) return '';
  const cm0 = d.comments.filter((c) => c.day === day); if (!cm0.length && !d.visits.some((v) => v.day === day)) return ''; // only days with visits or a report
  const cm = cm0, res = d.visits.filter((v) => v.day === day && v.result);
  const vs = d.visits.filter((v) => v.day === day), done = res.filter((v) => v.result.status === 'done').length;
  const sumLine = vs.length ? `<span class="muted kp-s">${done} / ${vs.length} ${bi('visited', 'تمت')} · ${bi('order', 'طلبيات')} ${M(sum(res, (v) => v.result.order))} · ${bi('cash', 'تحصيل')} ${M(sum(res, (v) => v.result.cash))}</span>` : '';
  return `<div class="wp-day"><div class="wp-dayh"><b>${bi('Day report', 'تقرير اليوم')}</b>${sumLine}</div>${cm.map((c) => `<div class="wp-c"><b>${e(nameOf(c.user))}</b> <span class="muted kp-s">${e(when(c.at))}</span><div dir="auto">${e(c.body)}</div></div>`).join('')}
    ${d.can.comment ? `<div class="wp-cadd"><textarea class="input" rows="2" data-wpi="d${day}" placeholder="How did the day go? · كيف كان اليوم؟" dir="auto"></textarea><button class="btn sm" data-wp="dsay" data-v="${day}">${bi('Send', 'إرسال')}</button></div>` : ''}</div>`;
}
/* ---------- board: the week as day columns; drag a card to another day ---------- */
function boardView(d) {
  const today = d.today || W.me.today || cairoToday();
  return `<div class="wp-board">${days(W.week).map((day) => {
    const list = d.visits.filter((v) => v.day === day), jt = d.joint.filter((j) => j.day === day);
    return `<div class="wp-col ${day === today ? 'today' : ''}" data-wpdrop="${day}"><div class="wp-colh"><b>${e(fD(day, { weekday: 'short', day: 'numeric', month: 'short' }))}</b><span class="muted kp-s">${list.length} · ${M(sum(list, (v) => v.expOrder))}</span></div>
      ${list.map((v) => { const r = v.result, rc = r ? (RES[r.status] || RES.done) : null; return `<div class="wp-bc ${r ? 'res-' + rc[2] : ''}" ${d.can.edit ? `draggable="true" data-wpdrag="${v.id}"` : ''}>
        <b>${e(v.partner)}</b><div class="muted kp-s">${e(v.zone || v.city || '')}${v.cls ? ' · ' + e(v.cls) : ''}</div><div>${goalTags(v.objective)}</div>
        <div class="kp-s">${v.expOrder ? 'Order ' + M(v.expOrder) : ''}${v.expOrder && v.expCollect ? ' · ' : ''}${v.expCollect ? 'Cash ' + M(v.expCollect) : ''}</div>
        ${r ? `<div class="kp-s"><b>${e(rc[0])}</b>${r.order ? ' · ' + M(r.order) : ''}</div>` : ''}${v.joint ? `<div class="kp-s">${e(v.joint === W.me.me.id ? 'You will join' : 'With ' + nameOf(v.joint))}</div>` : ''}
        <div class="wp-bca">${d.can.edit ? `<select class="input sm" data-wpc="move" data-v="${v.id}" aria-label="Move to another day">${days(W.week).map((x) => `<option value="${x}" ${x === v.day ? 'selected' : ''}>${e(fD(x, { weekday: 'short' }))}</option>`).join('')}</select>` : ''}<button class="btn sm ghost" data-wp="open" data-v="${v.id}">Open</button></div></div>`; }).join('')}
      ${jt.map((j) => `<div class="wp-bc wp-joint"><b>Joining ${e(nameOf(j.owner))}</b><div class="kp-s">${e(j.partner)}</div></div>`).join('')}
      ${d.can.edit ? `<button class="btn sm ghost wp-cadd2" data-wp="add" data-v="${day}">+ Add</button>` : ''}</div>`;
  }).join('')}</div>${d.can.edit ? `<p class="muted kp-s">${bi('Drag a card to another day to move the visit', 'اسحب الزيارة ليوم تاني لنقلها')}</p>` : ''}`;
}

/* ---------- share: WhatsApp message and a printable page (PDF) ---------- */
const GOAL_TXT = (o) => goalsOf(o).map((k) => OBJM[k].l).join('، ');
function shareText(d) {
  const today = d.today || W.me.today || cairoToday(), st = STATUS[d.week.status] || STATUS.draft, vs = d.visits;
  const L = [`*الخطة الأسبوعية · Weekly plan*`, `${(d.names && d.names[d.week.user]) || ''} — ${fD(W.week)} – ${fD(addD(W.week, 5))}`, `${st[0]}`, ''];
  for (const day of days(W.week)) {
    const list = vs.filter((v) => v.day === day); if (!list.length) continue;
    L.push(`📅 *${fD(day, { weekday: 'long', day: 'numeric', month: 'short' })}*`);
    for (const v of list) {
      L.push(`• ${v.partner}${v.zone ? ' (' + v.zone + ')' : ''} — ${GOAL_TXT(v.objective)}`);
      const exp = [v.expOrder ? 'طلبية ' + M(v.expOrder) : '', v.expCollect ? 'تحصيل ' + M(v.expCollect) : ''].filter(Boolean).join(' · ');
      if (exp) L.push(`   ${exp}`);
      if (v.products) L.push(`   منتجات: ${v.products}`);
      if (v.result && day <= today) { const rc = RES[v.result.status] || RES.done; L.push(`   ${v.result.status === 'done' ? '✅' : v.result.status === 'missed' ? '❌' : '⏸️'} ${rc[1]}${v.result.order ? ' · طلبية ' + M(v.result.order) : ''}${v.result.cash ? ' · تحصيل ' + M(v.result.cash) : ''}${v.result.note ? ' — ' + v.result.note : ''}`); }
    }
    L.push('');
  }
  L.push(`الإجمالي: ${vs.length} زيارة · طلبيات متوقعة ${M(sum(vs, (v) => v.expOrder))} · تحصيل متوقع ${M(sum(vs, (v) => v.expCollect))}`);
  const res = vs.filter((v) => v.result); if (res.length) L.push(`النتائج: ${res.filter((v) => v.result.status === 'done').length}/${res.length} تمت · طلبيات ${M(sum(res, (v) => v.result.order))} · تحصيل ${M(sum(res, (v) => v.result.cash))}`);
  return L.join('\n');
}
function printPlan(d) {
  const today = d.today || W.me.today || cairoToday(), st = STATUS[d.week.status] || STATUS.draft, vs = d.visits;
  const who = (d.names && d.names[d.week.user]) || '';
  const rows = days(W.week).map((day) => { const list = vs.filter((v) => v.day === day); if (!list.length) return ''; return `<tr class="dh"><td colspan="6">${e(fD(day, { weekday: 'long', day: 'numeric', month: 'long' }))} · ${list.length} visit${list.length === 1 ? '' : 's'}</td></tr>${list.map((v) => { const r = v.result && day <= today ? v.result : null, rc = r ? (RES[r.status] || RES.done) : null; return `<tr><td><b>${e(v.partner)}</b><br><small>${e([v.cls ? 'Class ' + v.cls : '', v.zone || v.city].filter(Boolean).join(' · '))}</small></td><td dir="rtl">${e(GOAL_TXT(v.objective))}</td><td class="n">${v.expOrder ? M(v.expOrder) : '–'}</td><td class="n">${v.expCollect ? M(v.expCollect) : '–'}</td><td>${e(v.products || '')}${v.note ? `<br><small>${e(v.note)}</small>` : ''}</td><td>${r ? `<b>${e(rc[0])} · <span dir="rtl">${e(rc[1])}</span></b>${r.order ? '<br>Order ' + M(r.order) : ''}${r.cash ? '<br>Cash ' + M(r.cash) : ''}${r.note ? `<br><small dir="auto">${e(r.note)}</small>` : ''}` : '<span class="blank"></span>'}</td></tr>`; }).join('')}`; }).join('');
  const html = `<!doctype html><html><head><meta charset="utf-8"><title>Weekly plan · ${e(who)} · ${e(fD(W.week))}</title><style>
    body{font-family:system-ui,-apple-system,"Segoe UI",Tahoma,sans-serif;color:#2a1b28;margin:24px}h1{margin:0;font-size:22px}p{margin:4px 0 14px;color:#6b5566}
    table{width:100%;border-collapse:collapse;font-size:12px}th,td{border:1px solid #e3d3dc;padding:6px 8px;vertical-align:top;text-align:left}th{background:#f6eef2}
    .dh td{background:#7a2f64;color:#fff;font-weight:700}.n{text-align:right;white-space:nowrap}small{color:#6b5566}.blank{display:inline-block;width:100%;height:28px}
    .tot{margin-top:10px;font-weight:600}@media print{body{margin:10mm}button{display:none}}</style></head><body>
    <h1>Weekly plan · <span dir="rtl">الخطة الأسبوعية</span></h1><p><b>${e(who)}</b> · ${e(fD(W.week))} – ${e(fD(addD(W.week, 5)))} · ${e(st[0])}</p>
    <table><thead><tr><th>Customer · العميل</th><th>Goals · الأهداف</th><th>Order · الطلبية</th><th>Cash · التحصيل</th><th>Push / note · منتجات / ملاحظات</th><th>What happened · ماذا حدث</th></tr></thead><tbody>${rows || '<tr><td colspan="6">No visits.</td></tr>'}</tbody></table>
    <p class="tot">${vs.length} visits · orders expected ${M(sum(vs, (v) => v.expOrder))} · cash expected ${M(sum(vs, (v) => v.expCollect))}</p>
    <button onclick="print()">Print / Save as PDF</button><script>setTimeout(()=>print(),300)<\/script></body></html>`;
  const w = window.open('', '_blank'); if (!w) { H.toast('Allow pop-ups to print'); return; }
  w.document.open(); w.document.write(html); w.document.close();
}

function personView() {
  const d = W.data; if (!d) return '<div class="empty"><b>Loading…</b></div>'; if (d.err) return `<p class="rv-warn">${e(d.err)}</p>`;
  const vs = d.visits, a = W.actual, today = W.me.today || cairoToday();
  const done = a && a.linked ? vs.filter((v) => a.visits.some((x) => x.partner === v.partnerId)).length : null, due = vs.filter((v) => v.day < today).length;
  const tiles = `<div class="rv-tiles sm">${tile('Visits · الزيارات', vs.length, new Set(vs.map((v) => v.partner)).size + ' customers')}${tile('Areas · المناطق', new Set(vs.map((v) => v.zone || v.city).filter(Boolean)).size, 'zones or cities')}${tile('Orders expected · الطلبيات المتوقعة', M(sum(vs, (v) => v.expOrder)), 'EGP before VAT')}${tile('Cash expected · التحصيل المتوقع', M(sum(vs, (v) => v.expCollect)), 'EGP')}${vs.some((v) => v.result) ? tile('Results · النتائج', `${vs.filter((v) => v.result && v.result.status === 'done').length} / ${vs.filter((v) => v.day <= today).length}`, `order ${M(sum(vs, (v) => v.result ? v.result.order : 0))} · cash ${M(sum(vs, (v) => v.result ? v.result.cash : 0))}`) : ''}${done !== null && due ? tile('Done as planned · تم حسب الخطة', `${done} / ${vs.length}`, a.unplanned ? a.unplanned + ' visits not in the plan' : 'from Odoo visits') : ''}</div>`;
  const add = d.can.edit ? `<button class="btn" data-wp="add">+ ${bi('Add a visit', 'إضافة زيارة')}</button>` : '';
  const grp = W.group === 'board' ? boardView(d) : groups(d).map(([k, list]) => {
    const head = W.group === 'day' ? fD(k, { weekday: 'long', day: 'numeric', month: 'short' }) : k;
    const jt = W.group === 'day' ? d.joint.filter((j) => j.day === k) : [];
    if (!list.length && !jt.length && W.group !== 'day') return '';
    return `<div class="wp-g"><div class="wp-gh"><h3>${e(head)}</h3><span class="muted">${list.length} visit${list.length === 1 ? '' : 's'}${list.length ? ' · order ' + M(sum(list, (v) => v.expOrder)) + ' · cash ' + M(sum(list, (v) => v.expCollect)) : ''}</span>${W.group === 'day' && d.can.edit ? `<button class="btn sm ghost" data-wp="add" data-v="${k}">+ Add</button>` : ''}</div>
      ${list.map((v) => visitCard(v, d)).join('')}${jt.map((j) => `<div class="wp-v wp-joint"><b>Joining ${e(nameOf(j.owner))}</b> at ${e(j.partner)} <span class="muted kp-s">${[j.zone, j.city].filter(Boolean).map(e).join(' · ')}</span></div>`).join('')}${!list.length && !jt.length ? '<p class="muted kp-s">No visits.</p>' : ''}${W.group === 'day' ? dayReport(k, d) : ''}</div>`;
  }).join('');
  const wc = d.comments.filter((c) => !c.visit && !c.day);
  const share = vs.length ? `<button class="btn sm ghost" data-wp="wa">${bi('Send on WhatsApp', 'إرسال واتساب')}</button><button class="btn sm ghost" data-wp="print">${bi('Print / PDF', 'طباعة')}</button>` : '';
  return `${statusBar(d)}${tiles}${W.form ? formHTML() : ''}<div class="kp-bar">${add}<span class="muted">${bi('Show by', 'عرض حسب')}:</span>${seg('group', W.group, [['day', 'Day · اليوم'], ['board', 'Board · لوحة'], ['area', 'Area · المنطقة'], ['cust', 'Customer · العميل']])}<span class="wp-share">${share}</span></div>${grp}
  <section class="panel rv-card"><div class="rv-ch"><h2>${bi('Comments on the week', 'تعليقات على الأسبوع')}</h2></div>${wc.map((c) => `<div class="wp-c"><b>${e(nameOf(c.user))}</b> <span class="muted kp-s">${e(when(c.at))}</span><div>${e(c.body)}</div></div>`).join('') || '<p class="muted">No comments yet.</p>'}
  ${d.can.comment ? `<div class="wp-cadd"><input class="input" data-wpi="cw" placeholder="Comment on the whole week"><button class="btn sm" data-wp="say" data-v="0">Send</button></div>` : ''}
  ${d.log.length ? `<details class="kp-howbox"><summary>Changes after submitting (${d.log.length})</summary>${d.log.map((l) => `<div class="wp-c"><span class="muted kp-s">${e(when(l.at))}</span> ${e(l.text)}</div>`).join('')}</details>` : ''}</section>`;
}

/* ---------- the add / edit form ---------- */
function custList() {
  const c = W.cust || {}, q = W.cq.trim().toLowerCase();
  const pick = (x) => `<button type="button" class="wp-pick" data-wp="pick" data-v="${x.id}"><b>${e(x.name)}</b><span class="muted kp-s">${[x.cls ? 'Class ' + x.cls : '', x.zone, x.city].filter(Boolean).map(e).join(' · ')}</span>${(() => { const bits = [x.avgOrder ? 'usual order ' + M(x.avgOrder) : '', x.overdue ? `<b class="kp-bad">owes ${M(x.overdue)}</b>` : '', x.last ? 'last order ' + e(fD(x.last)) : ''].filter(Boolean); return bits.length ? `<span class="kp-s">${bits.join(' · ')}</span>` : ''; })()}</button>`;
  let out = '';
  if (c.loading) out += '<p class="muted">Reading customers from Odoo…</p>';
  else if (c.err) out += `<p class="rv-warn">${e(c.err)}</p>`;
  const own = (c.list || []).filter((x) => (!W.carea || x.zone === W.carea || (!x.zone && x.city === W.carea)) && (!q || (x.name + ' ' + x.city + ' ' + x.zone).toLowerCase().includes(q)));
  if (own.length) out += `<p class="wp-sub">${c.linked ? 'Their customers' : 'Customers'}</p>${own.slice(0, 12).map(pick).join('')}${own.length > 12 ? `<p class="muted kp-s">${own.length - 12} more: type to narrow down.</p>` : ''}`;
  if (!c.loading && !c.linked && !q) out += '<p class="muted kp-s">Type a customer name, reference or city to search all customers in Odoo. (Link this person to their Odoo name in Settings and their own customers show here first.)</p>';
  const f = W.found, ownIds = new Set(own.map((x) => x.id));
  if (q.length >= 2) {
    if (!f || f.loading) out += '<p class="muted">Searching all customers in Odoo…</p>';
    else if (f.err) out += `<p class="rv-warn">${e(f.err)}</p>`;
    else { const more = f.list.filter((x) => !ownIds.has(x.id)); out += more.length ? `<p class="wp-sub">All customers in Odoo</p>${more.map(pick).join('')}` : own.length ? '' : `<p class="muted">No customer in Odoo matches “${e(W.cq)}”.</p>`; }
  }
  return out;
}
function formHTML() {
  const f = W.form, c = W.cust, areas = c && c.list ? [...new Map(c.list.map((x) => [x.zone || x.city, 1])).keys()].filter(Boolean).slice(0, 14) : [];
  const chosen = f.customer ? `<div class="wp-chosen"><b>${e(f.customer.name)}</b><span class="muted kp-s">${[f.customer.cls ? 'Class ' + f.customer.cls : '', f.customer.zone, f.customer.city].filter(Boolean).map(e).join(' · ')}</span>${f.id ? '' : '<button type="button" class="btn sm ghost" data-wp="unpick">Change</button>'}</div>` : `<input class="input" data-wpi="cq" placeholder="Search a customer, area or city" value="${e(W.cq)}">${areas.length ? `<div class="wp-areas">${seg('carea', W.carea, [['', 'All areas'], ...areas.map((a) => [a, a])])}</div>` : ''}<div id="wp-clist" class="wp-clist">${custList()}</div>`;
  return `<section class="panel rv-card wp-form"><div class="rv-ch"><h2>${f.id ? bi('Edit the visit', 'تعديل الزيارة') : bi('Add a visit', 'إضافة زيارة')}</h2></div>
    <label class="wp-l">${bi('Day', 'اليوم')}</label>${seg('fday', f.day, days(W.week).map((dd) => [dd, fD(dd)]))}
    <label class="wp-l">${bi('Customer', 'العميل')}</label>${chosen}
    <label class="wp-l">${bi('Area', 'المنطقة')} <span class="muted kp-s">(${bi('filled from Odoo', 'من أودو')})</span></label><input class="input" data-wpi="area" value="${e(f.area || '')}" placeholder="${f.customer ? 'No area in Odoo: type it' : 'Fills in when you pick a customer'}">
    <label class="wp-l">${bi('Goals of the visit', 'أهداف الزيارة')} <span class="muted kp-s">(${bi('pick one or more', 'اختر هدف أو أكثر')})</span></label><div class="seg wp-goals" role="group">${OBJ.map(([k, l]) => `<button type="button" class="${f.objective.includes(k) ? 'on' : ''}" data-wp="fobj" data-v="${k}" aria-pressed="${f.objective.includes(k)}" lang="ar" dir="rtl">${f.objective.includes(k) ? '✓ ' : ''}${e(l)}</button>`).join('')}</div>
    <div class="wp-two"><div><label class="wp-l">${bi('Order you expect (EGP, before VAT)', 'الطلبية المتوقعة (جنيه قبل الضريبة)')}</label><input class="input" type="number" min="0" step="100" data-wpi="expOrder" value="${f.expOrder || ''}" placeholder="0"></div><div><label class="wp-l">${bi('Cash you expect to collect (EGP)', 'التحصيل المتوقع (جنيه)')}</label><input class="input" type="number" min="0" step="100" data-wpi="expCollect" value="${f.expCollect || ''}" placeholder="0"></div></div>
    <label class="wp-l">${bi('Products to push', 'منتجات للتركيز عليها')}</label><input class="input" data-wpi="products" value="${e(f.products || '')}" placeholder="e.g. Argan leave-in 450, Shea 300 offer">
    <label class="wp-l">${bi('Note', 'ملاحظات')}</label><textarea class="input" rows="2" data-wpi="note" placeholder="Anything the manager should know">${e(f.note || '')}</textarea>
    <p class="wp-btns"><button class="btn" data-wp="save" ${f.customer && f.objective.length ? '' : 'disabled'}>${f.id ? bi('Save changes', 'حفظ التعديل') : bi('Add to the plan', 'إضافة للخطة')}</button> <button class="btn ghost" data-wp="cancel">${bi('Cancel', 'إلغاء')}</button></p></section>`;
}
function drawForm() { const el = document.getElementById('wp-clist'); if (el) el.innerHTML = custList(); else draw(); }

/* ---------- analysis: the plan against what happened ---------- */
const pc = (a, b) => (b ? Math.round((a / b) * 100) + '%' : '–');
const tone = (a, b, good, ok) => { if (!b) return ''; const r = a / b; return r >= good ? 'kp-ok' : r >= ok ? 'kp-warn' : 'kp-bad'; };
const bar = (a, b, cls = '') => `<span class="wp-bar ${cls}"><i style="width:${b ? Math.min(100, Math.round((a / b) * 100)) : 0}%"></i></span>`;
async function loadAnalysis() {
  W.an.busy = true; draw();
  W.an.data = await H.api('GET', '/api/data?wp=analysis&weeks=' + W.an.weeks).catch((err) => ({ err: err.message }));
  W.an.busy = false; draw();
}
function analysisView() {
  const A = W.an, D = A.data;
  const ctl = `<div class="kp-bar">${seg('anw', A.weeks, [[4, 'Last 4 weeks · آخر ٤ أسابيع'], [8, 'Last 8 weeks · آخر ٨ أسابيع'], [12, 'Last 12 weeks · آخر ١٢ أسبوع']])}${D && D.people ? seg('anp', A.who, [['', 'Everyone · الكل'], ...D.people.map((p) => [p.id, p.name])]) : ''}<label class="wp-chk"><input type="checkbox" data-wpc="anex" ${A.ex ? 'checked' : ''}> ${bi('Include examples', 'إظهار الأمثلة')}</label></div>`;
  if (!D || A.busy) return ctl + '<div class="empty"><b>Reading the plans…</b></div>';
  if (D.err) return ctl + `<p class="rv-warn">${e(D.err)}</p>`;
  const T = D.today, name = (id) => (D.names && D.names[id]) || 'someone';
  const WK = new Map(D.weeks.filter((w) => A.ex || !w.ex).map((w) => [w.id, w]));
  const mine = (w) => w && (!A.who || w.user === A.who);
  const weeks = [...WK.values()].filter(mine);
  const V = D.visits.map(([wid, day, partner, area, obj, eo, ec, rs, ro, rc, note, joint]) => ({ w: WK.get(wid), day, partner, area, goals: String(obj || 'other').split(',').filter(Boolean), eo, ec, rs, ro, rc, note, joint })).filter((v) => mine(v.w));
  const due = V.filter((v) => v.day <= T), withRes = due.filter((v) => v.rs), done = due.filter((v) => v.rs === 'done');
  const backs = D.backs.filter(([wid]) => WK.has(wid) && mine(WK.get(wid)));
  const sent = weeks.filter((w) => w.sub), onTime = sent.filter((w) => w.sub <= w.due), approved = weeks.filter((w) => w.status === 'approved');
  const backWeeks = new Set(backs.map((b) => b[0])), firstTime = approved.filter((w) => !backWeeks.has(w.id));
  const sum2 = (a, f) => a.reduce((x, v) => x + (f(v) || 0), 0);
  const eo = sum2(due, (v) => v.eo), ao = sum2(withRes, (v) => v.ro), ec = sum2(due, (v) => v.ec), ac = sum2(withRes, (v) => v.rc);
  const tiles = `<div class="rv-tiles sm">${tile('Plans on time · الخطط في الميعاد', pc(onTime.length, sent.length), `${onTime.length} of ${sent.length} sent`, tone(onTime.length, sent.length, 0.9, 0.7))}${tile('Approved first time · اعتماد من أول مرة', pc(firstTime.length, approved.length), `${backs.length} sent back`)}${tile('Results written · النتائج المكتوبة', pc(withRes.length, due.length), `${withRes.length} of ${due.length} visits due`, tone(withRes.length, due.length, 0.9, 0.6))}${tile('Visits done · الزيارات المنفذة', pc(done.length, withRes.length), `${withRes.length - done.length} not done or postponed`, tone(done.length, withRes.length, 0.85, 0.7))}${tile('Orders vs expected · الطلبيات مقابل المتوقع', pc(ao, eo), `${M(ao)} of ${M(eo)}`, tone(ao, eo, 0.9, 0.7))}${tile('Cash vs expected · التحصيل مقابل المتوقع', pc(ac, ec), `${M(ac)} of ${M(ec)}`, tone(ac, ec, 0.9, 0.7))}</div>`;
  const ppl = D.people.filter((p) => !A.who || p.id === A.who);
  const perRows = ppl.map((p) => {
    const ws = weeks.filter((w) => w.user === p.id), vs = due.filter((v) => v.w.user === p.id), rs = vs.filter((v) => v.rs), dn = rs.filter((v) => v.rs === 'done');
    const s1 = ws.filter((w) => w.sub), ot = s1.filter((w) => w.sub <= w.due).length, bk = backs.filter((b) => WK.get(b[0]).user === p.id).length;
    const e1 = sum2(vs, (v) => v.eo), a1 = sum2(rs, (v) => v.ro), e2 = sum2(vs, (v) => v.ec), a2 = sum2(rs, (v) => v.rc);
    return `<tr class="kp-row" data-wp="anp" data-v="${e(p.id)}"><td><b>${e(p.name)}</b><div class="muted kp-s">${p.role === 'district_manager' ? 'District manager' : 'Salesperson'}</div></td><td class="num ${tone(ot, s1.length, 0.9, 0.7)}">${ot} / ${s1.length}</td><td class="num">${bk || '–'}</td><td class="num">${V.filter((v) => v.w.user === p.id).length}</td><td class="num ${tone(rs.length, vs.length, 0.9, 0.6)}">${pc(rs.length, vs.length)}</td><td class="num ${tone(dn.length, rs.length, 0.85, 0.7)}">${pc(dn.length, rs.length)}</td><td class="num">${M(a1)} <span class="muted">/ ${M(e1)}</span><br>${bar(a1, e1)}</td><td class="num ${tone(a1, e1, 0.9, 0.7)}">${pc(a1, e1)}</td><td class="num">${M(a2)} <span class="muted">/ ${M(e2)}</span><br>${bar(a2, e2)}</td><td class="num ${tone(a2, e2, 0.9, 0.7)}">${pc(a2, e2)}</td></tr>`;
  }).join('');
  const per = `<section class="panel rv-card"><div class="rv-ch"><h2>${bi('Each person', 'كل شخص')}</h2></div><p class="kp-intro">Only visits whose day has come count for results and money. Click a person to see only them.</p><div class="tablewrap"><table class="dt kp-t"><thead><tr><th>Person</th><th class="num">Plans on time</th><th class="num">Sent back</th><th class="num">Visits planned</th><th class="num">Results written</th><th class="num">Visits done</th><th class="num">Orders: actual / expected</th><th class="num">%</th><th class="num">Cash: actual / expected</th><th class="num">%</th></tr></thead><tbody>${perRows || '<tr><td colspan="10" class="muted">No plans in this period.</td></tr>'}</tbody></table></div></section>`;
  // by week (trend)
  const wkList = [...new Set(weeks.map((w) => w.week))].sort();
  const maxO = Math.max(1, ...wkList.map((k) => Math.max(sum2(due.filter((v) => v.w.week === k), (v) => v.eo), sum2(withRes.filter((v) => v.w.week === k), (v) => v.ro))));
  const trend = `<section class="panel rv-card"><div class="rv-ch"><h2>${bi('Week by week', 'أسبوع بأسبوع')}</h2></div><div class="tablewrap"><table class="dt kp-t"><thead><tr><th>Week</th><th class="num">Plans</th><th class="num">Visits</th><th class="num">Done</th><th>Orders: expected ░ / actual █</th><th class="num">Cash: actual / expected</th></tr></thead><tbody>${wkList.map((k) => {
    const ws = weeks.filter((w) => w.week === k), vs = V.filter((v) => v.w.week === k), du = due.filter((v) => v.w.week === k), rs = du.filter((v) => v.rs), dn = rs.filter((v) => v.rs === 'done');
    const e1 = sum2(du, (v) => v.eo), a1 = sum2(rs, (v) => v.ro);
    return `<tr><td><b>${e(fD(k))}</b>${k > T ? ' ' + tag('Planned', 'info') : k === weekOf(T) ? ' ' + tag('This week', 'info') : ''}</td><td class="num">${ws.length}</td><td class="num">${vs.length}</td><td class="num">${rs.length ? pc(dn.length, rs.length) : '–'}</td><td><div class="wp-tr"><span class="wp-tre" style="width:${Math.round((e1 / maxO) * 100)}%"></span><span class="wp-tra" style="width:${Math.round((a1 / maxO) * 100)}%"></span></div><span class="muted kp-s">${M(a1)} / ${M(e1)}</span></td><td class="num">${M(sum2(rs, (v) => v.rc))} <span class="muted">/ ${M(sum2(du, (v) => v.ec))}</span></td></tr>`;
  }).join('')}</tbody></table></div></section>`;
  // by goal
  const goalRows = OBJ.map(([k, l]) => { const vs = due.filter((v) => v.goals.includes(k)); if (!vs.length) return ''; const rs = vs.filter((v) => v.rs), dn = rs.filter((v) => v.rs === 'done'), e1 = sum2(vs, (v) => v.eo), a1 = sum2(rs, (v) => v.ro), e2 = sum2(vs, (v) => v.ec), a2 = sum2(rs, (v) => v.rc);
    return `<tr><td lang="ar" dir="rtl" style="text-align:right">${e(l)}</td><td class="num">${vs.length}</td><td class="num ${tone(dn.length, rs.length, 0.85, 0.7)}">${pc(dn.length, rs.length)}</td><td class="num">${M(a1)} <span class="muted">/ ${M(e1)}</span></td><td class="num ${tone(a1, e1, 0.9, 0.7)}">${pc(a1, e1)}</td><td class="num">${M(a2)} <span class="muted">/ ${M(e2)}</span></td><td class="num ${tone(a2, e2, 0.9, 0.7)}">${pc(a2, e2)}</td></tr>`; }).join('');
  const goals = `<section class="panel rv-card"><div class="rv-ch"><h2>${bi('By goal', 'حسب الهدف')}</h2></div><p class="kp-intro">A visit with several goals counts under each of them.</p><div class="tablewrap"><table class="dt kp-t"><thead><tr><th>Goal · الهدف</th><th class="num">Visits</th><th class="num">Done</th><th class="num">Orders</th><th class="num">%</th><th class="num">Cash</th><th class="num">%</th></tr></thead><tbody>${goalRows || '<tr><td colspan="7" class="muted">No visits yet.</td></tr>'}</tbody></table></div></section>`;
  // by area
  const areas = new Map(); for (const v of due) { const k = v.area || 'No area'; if (!areas.has(k)) areas.set(k, []); areas.get(k).push(v); }
  const areaRows = [...areas.entries()].sort((a, b) => b[1].length - a[1].length).slice(0, 20).map(([k, vs]) => { const rs = vs.filter((v) => v.rs), dn = rs.filter((v) => v.rs === 'done'), e1 = sum2(vs, (v) => v.eo), a1 = sum2(rs, (v) => v.ro); return `<tr><td><b>${e(k)}</b></td><td class="num">${vs.length}</td><td class="num">${new Set(vs.map((v) => v.partner)).size}</td><td class="num ${tone(dn.length, rs.length, 0.85, 0.7)}">${pc(dn.length, rs.length)}</td><td class="num">${M(a1)} <span class="muted">/ ${M(e1)}</span></td><td class="num ${tone(a1, e1, 0.9, 0.7)}">${pc(a1, e1)}</td></tr>`; }).join('');
  const area = `<section class="panel rv-card"><div class="rv-ch"><h2>${bi('By area', 'حسب المنطقة')}</h2></div><div class="tablewrap"><table class="dt kp-t"><thead><tr><th>Area · المنطقة</th><th class="num">Visits</th><th class="num">Customers</th><th class="num">Done</th><th class="num">Orders</th><th class="num">%</th></tr></thead><tbody>${areaRows || '<tr><td colspan="6" class="muted">No visits yet.</td></tr>'}</tbody></table></div></section>`;
  // why visits did not happen
  const fails = due.filter((v) => v.rs === 'missed' || v.rs === 'moved').sort((a, b) => (a.day < b.day ? 1 : -1));
  const why = `<section class="panel rv-card"><div class="rv-ch"><h2>${bi('Why visits did not happen', 'أسباب عدم تنفيذ الزيارات')}</h2></div><p class="kp-intro">${fails.filter((v) => v.rs === 'missed').length} not visited · ${fails.filter((v) => v.rs === 'moved').length} postponed. Latest first.</p>${fails.slice(0, 12).map((v) => `<div class="wp-c">${tag(RES[v.rs][0] + ' · ' + RES[v.rs][1], RES[v.rs][2])} <b>${e(v.partner)}</b> <span class="muted kp-s">${e(name(v.w.user))} · ${e(fD(v.day))}${v.area ? ' · ' + e(v.area) : ''}</span>${v.note ? `<div dir="auto">${e(v.note)}</div>` : ''}</div>`).join('') || '<p class="muted">Every visit with a result happened. 👍</p>'}</section>`;
  // managers
  const mgrIds = [...new Set(weeks.filter((w) => w.by).map((w) => w.by))];
  const mgrRows = mgrIds.map((m) => { const dec = weeks.filter((w) => w.by === m && w.at > w.sub && w.sub), hrs = dec.length ? sum2(dec, (w) => (w.at - w.sub) / 3600000) / dec.length : null; const cm = D.comments.filter(([wid, , uid]) => uid === m && WK.has(wid) && mine(WK.get(wid)) && WK.get(wid).user !== m); const bk = backs.filter((b) => b[1] === m).length;
    return `<tr><td><b>${e(name(m))}</b></td><td class="num">${weeks.filter((w) => w.by === m && w.status === 'approved').length}</td><td class="num">${bk || '–'}</td><td class="num">${hrs === null ? '–' : hrs < 1 ? 'under 1 h' : Math.round(hrs) + ' h'}</td><td class="num">${cm.filter((c) => c[1]).length}</td><td class="num">${cm.filter((c) => c[4]).length}</td><td class="num">${cm.filter((c) => !c[1] && !c[4]).length}</td></tr>`; }).join('');
  const waiting = weeks.filter((w) => w.status === 'submitted').length;
  const mgr = `<section class="panel rv-card"><div class="rv-ch"><h2>${bi('Managers', 'المديرين')}</h2></div><p class="kp-intro">How fast plans are approved and how much feedback each manager gives. ${waiting ? `<b>${waiting} plan${waiting === 1 ? '' : 's'} waiting for approval now.</b>` : ''}</p><div class="tablewrap"><table class="dt kp-t"><thead><tr><th>Manager</th><th class="num">Approved</th><th class="num">Sent back</th><th class="num">Time to decide</th><th class="num">Comments on visits</th><th class="num">On day reports</th><th class="num">On weeks</th></tr></thead><tbody>${mgrRows || '<tr><td colspan="7" class="muted">No decisions yet.</td></tr>'}</tbody></table></div></section>`;
  const exNote = A.ex && D.weeks.some((w) => w.ex) ? `<p class="rv-warn">${bi('Sample plans are included', 'الأمثلة محسوبة')}: untick “Include examples” to see only real plans.</p>` : '';
  return `${ctl}${exNote}${tiles}${per}${trend}${goals}${area}${why}${mgr}`;
}

/* ---------- the Google Form: a script the Super Admin pastes once into script.google.com ---------- */
function formScript(key) {
  const hub = location.origin + '/api/data';
  return `// BLESS · Weekly plan Google Form. Paste into script.google.com, then Run "setup" once.
const HUB = '${hub}';
const KEY = '${key}';
const T = { name: 'Your name · الاسم', day: 'Visit day · يوم الزيارة', customer: 'Customer · العميل', area: 'Area · المنطقة', goals: 'Goals of the visit · أهداف الزيارة', order: 'Order you expect (EGP, before VAT) · الطلبية المتوقعة', cash: 'Cash you expect to collect (EGP) · التحصيل المتوقع', products: 'Products to push · منتجات للتركيز عليها', note: 'Note · ملاحظات', send: 'Send my week for approval now? · إرسال الخطة للاعتماد الآن؟' };

function lists_() { return JSON.parse(UrlFetchApp.fetch(HUB + '?wp=form&key=' + KEY).getContentText()); }

function setup() {
  const L = lists_();
  const form = FormApp.create('BLESS · الخطة الأسبوعية · Weekly plan');
  form.setDescription('One visit per answer · زيارة واحدة في كل إجابة. Your plans show in the BLESS Hub for your manager.');
  form.setConfirmationMessage('Saved in your weekly plan · تم الحفظ في خطتك الأسبوعية');
  const num = FormApp.createTextValidation().requireNumber().setHelpText('Numbers only · أرقام فقط').build();
  form.addListItem().setTitle(T.name).setChoiceValues(L.names).setRequired(true);
  form.addDateItem().setTitle(T.day).setRequired(true);
  form.addTextItem().setTitle(T.customer).setHelpText('The name as in Odoo · الاسم كما في أودو').setRequired(true);
  if (L.zones.length) form.addListItem().setTitle(T.area).setChoiceValues(L.zones.concat(['Other · أخرى']));
  else form.addTextItem().setTitle(T.area);
  form.addCheckboxItem().setTitle(T.goals).setChoiceValues(L.goals).setRequired(true);
  form.addTextItem().setTitle(T.order).setValidation(num);
  form.addTextItem().setTitle(T.cash).setValidation(num);
  form.addParagraphTextItem().setTitle(T.products);
  form.addParagraphTextItem().setTitle(T.note);
  form.addMultipleChoiceItem().setTitle(T.send).setChoiceValues(['No · لا', 'Yes · نعم']).setHelpText('Choose Yes with the last visit of the week · اختار نعم مع آخر زيارة في الأسبوع');
  const sheet = SpreadsheetApp.create('BLESS weekly plan answers');
  form.setDestination(FormApp.DestinationType.SPREADSHEET, sheet.getId());
  ScriptApp.newTrigger('onSubmit').forForm(form).onFormSubmit().create();
  PropertiesService.getScriptProperties().setProperty('FORM_ID', form.getId());
  Logger.log('Send this link to the salespeople: ' + form.getPublishedUrl());
  Logger.log('Edit the form: ' + form.getEditUrl());
}

function onSubmit(e) {
  const a = {};
  e.response.getItemResponses().forEach(function (r) { a[r.getItem().getTitle()] = r.getResponse(); });
  const area = String(a[T.area] || '');
  const body = { key: KEY, name: a[T.name], day: a[T.day], customer: a[T.customer], area: area.indexOf('Other') === 0 ? '' : area, goals: a[T.goals] || [],
    expOrder: Number(a[T.order] || 0), expCollect: Number(a[T.cash] || 0), products: a[T.products] || '', note: a[T.note] || '', send: String(a[T.send] || '').indexOf('Yes') === 0 ? 'yes' : '' };
  const res = UrlFetchApp.fetch(HUB + '?wp=form', { method: 'post', contentType: 'application/json', payload: JSON.stringify(body), muteHttpExceptions: true });
  if (res.getResponseCode() !== 200) {
    const msg = (JSON.parse(res.getContentText() || '{}').error) || res.getContentText();
    MailApp.sendEmail(Session.getEffectiveUser().getEmail(), 'BLESS weekly plan: an answer was not saved', (a[T.name] || '') + ' · ' + (a[T.customer] || '') + ' · ' + (a[T.day] || '') + '\\n\\n' + msg);
  }
}

// Run this after adding salespeople in the Hub, to update the names and areas in the form.
function refreshLists() {
  const L = lists_(), form = FormApp.openById(PropertiesService.getScriptProperties().getProperty('FORM_ID'));
  form.getItems().forEach(function (it) {
    if (it.getTitle() === T.name) it.asListItem().setChoiceValues(L.names);
    if (it.getTitle() === T.area && it.getType() === FormApp.ItemType.LIST && L.zones.length) it.asListItem().setChoiceValues(L.zones.concat(['Other · أخرى']));
  });
}
`;
}
function formSection() {
  const f = W.formSetup;
  if (!f) return `<section class="panel rv-card"><div class="rv-ch"><h2>${bi('Google Form for salespeople', 'نموذج جوجل للمناديب')}</h2></div><p class="kp-intro">Let salespeople plan from a Google Form instead of the dashboard. Answers go straight into their weekly plan here.</p><p><button class="btn" data-wp="formopen">${bi('Set up the Google Form', 'إعداد النموذج')}</button></p></section>`;
  if (f.err) return `<p class="rv-warn">${e(f.err)}</p>`;
  return `<section class="panel rv-card"><div class="rv-ch"><h2>${bi('Google Form for salespeople', 'نموذج جوجل للمناديب')}</h2></div>
    <ol class="kp-how"><li>Open <a href="https://script.google.com/home/projects/create" target="_blank" rel="noopener"><b>script.google.com</b> › New project</a> with the Google account that should own the form.</li>
    <li>Delete what is there, then <b>Copy the script</b> below and paste it.</li>
    <li>Choose <b>setup</b> at the top and press <b>Run</b>. Allow access when Google asks (the form, its answer sheet, sending answers to the Hub, and an email to you if an answer cannot be saved).</li>
    <li>Open <b>Execution log</b>: it shows the <b>form link</b>. Send it to the salespeople, or pin it on their phones.</li>
    <li>Each answer is one visit and lands in that person's week. They choose <b>Yes</b> on the last question with their last visit to send the week for approval. Managers comment, approve and analyse here as usual.</li>
    <li>After adding salespeople in the Hub, run <b>refreshLists</b> in the script to update the names in the form.</li></ol>
    <p class="wp-btns"><button class="btn" data-wp="formcopy">${bi('Copy the script', 'نسخ الكود')}</button><button class="btn ghost" data-wp="formnew">${bi('New key', 'مفتاح جديد')}</button></p>
    <p class="muted kp-s">The key in the script lets the form add visits without a Hub login. <b>New key</b> stops old copies of the script from working (copy and paste the script again after).</p>
    <details class="kp-howbox"><summary>See the script</summary><pre class="wp-code">${e(formScript(f.key))}</pre></details>
    <h3 class="rv-h3">${bi('Latest answers from the form', 'آخر الإجابات من النموذج')}</h3>
    ${f.log.length ? f.log.map((l) => `<div class="wp-c">${tag(l.ok ? 'Saved' : 'Not saved', l.ok ? 'ok' : 'bad')} <b>${e(l.name || '?')}</b> · ${e(l.customer || '')} · ${e(l.day || '')} <span class="muted kp-s">${e(when(l.at))} · ${e(l.message || '')}</span></div>`).join('') : '<p class="muted">Nothing yet.</p>'}</section>`;
}

/* ---------- settings (Super Admin) ---------- */
function settingsView() {
  const m = W.me; if (!m.admin) return '';
  const names = m.odooNames || [];
  return `${formSection()}<section class="panel rv-card"><div class="rv-ch"><h2>${bi('Sample plans', 'خطط تجريبية')}</h2></div><p class="kp-intro">Fill last week, this week and next week with sample plans for your salespeople and district managers, using real customers from Odoo: last week complete with every result (What happened · ماذا حدث) and day report, this week with results so far, next week in every approval state. Plans people already started are never touched. ${m.examples ? `<b>${m.examples} sample weeks now.</b>` : ''}</p><p class="wp-btns"><button class="btn" data-wp="examples">${m.examples ? bi('Make them again', 'إعادة الإنشاء') : bi('Add examples', 'إضافة أمثلة')}</button>${m.examples ? ` <button class="btn ghost" data-wp="exclear">${bi('Remove examples', 'حذف الأمثلة')}</button>` : ''}</p></section>
  <section class="panel rv-card"><div class="rv-ch"><h2>${bi('Who manages whom', 'مين بيتابع مين')}</h2></div><p class="kp-intro">Tick the salespeople each district manager looks after. A district manager sees, comments on, edits and approves only their own salespeople. Make someone a district manager on the Users page (role "District Manager").</p>
    ${m.managers.length ? m.managers.map((g) => `<div class="wp-mgr"><b>${e(g.name)}</b><div class="wp-ticks">${m.reps.map((r) => `<label><input type="checkbox" data-wpm="${e(g.id)}" value="${e(r.id)}" ${g.reps.includes(r.id) ? 'checked' : ''}> ${e(r.name)}</label>`).join('') || '<span class="muted">No salespeople yet.</span>'}</div><button class="btn sm" data-wp="assign" data-v="${e(g.id)}">Save</button></div>`).join('') : '<p class="muted">No district managers yet.</p>'}</section>
  <section class="panel rv-card"><div class="rv-ch"><h2>${bi('Their name in Odoo', 'الاسم على أودو')}</h2></div><p class="kp-intro">Link each person to their salesperson name in Odoo, so their customer list fills itself and the plan is compared with what really happened. (The same link as on the Live map.)</p>
    <datalist id="wp-odoo">${names.map((n) => `<option value="${e(n)}">`).join('')}</datalist>
    <div class="tablewrap"><table class="dt kp-t"><tbody>${m.people.map((p) => `<tr><td><b>${e(p.name)}</b><div class="muted kp-s">${p.role === 'district_manager' ? 'District manager' : 'Salesperson'}</div></td><td><input class="input" list="wp-odoo" data-wpl="${e(p.id)}" value="${e(p.odoo)}" placeholder="Odoo name"></td><td><button class="btn sm" data-wp="link" data-v="${e(p.id)}">Save</button></td></tr>`).join('')}</tbody></table></div></section>`;
}

/* ---------- the page ---------- */
function page() {
  const m = W.me; if (!m) return '';
  const wkLabel = `${fD(W.week)} – ${fD(addD(W.week, 5))}`, cur = weekOf(m.today || cairoToday());
  const people = m.people.filter((p) => p.id !== m.me.id), self = m.people.find((p) => p.id === m.me.id);
  const tabs = m.canManage || m.me.role === 'ceo' ? seg('who', W.settings ? 'settings' : W.view === 'team' || W.view === 'analysis' ? W.view : W.who, [['team', 'Team'], ['analysis', 'Analysis · التحليل'], ...(self ? [[self.id, 'My plan']] : []), ...people.map((p) => [p.id, p.name]), ...(m.admin ? [['settings', 'Settings']] : [])]) : '';
  const body = W.settings ? settingsView() : W.view === 'analysis' ? analysisView() : W.view === 'team' ? teamView() : personView();
  const title = W.settings ? 'Settings' : W.view === 'analysis' ? 'Analysis' : W.view === 'team' ? 'Team' : W.who === m.me.id ? 'My plan' : nameOf(W.who) + '’s plan';
  return `<div class="rvw wpw"><div class="head"><div><h1>${bi('Weekly plan', 'الخطة الأسبوعية')}</h1><p>${m.canManage ? 'Plan your own visits, then check and approve your salespeople\'s weeks.' : 'Plan next week\'s visits by Thursday night: who you will visit, the order and the cash you expect.'}</p></div></div>
    ${tabs ? `<div class="kp-bar wp-who">${tabs}</div>` : ''}
    ${W.settings || W.view === 'analysis' ? '' : `<div class="kp-bar wp-wk"><button class="btn sm ghost" data-wp="wk" data-v="${addD(W.week, -7)}">←</button><b>${e(wkLabel)}</b><button class="btn sm ghost" data-wp="wk" data-v="${addD(W.week, 7)}">→</button>${W.week === cur ? tag('This week', 'info') : W.week === addD(cur, 7) ? tag('Next week', 'info') : ''}<span class="muted kp-s">${e(title)}</span></div>`}
    ${body}</div>`;
}

/* ---------- actions ---------- */
const val = (sel) => { const el = document.querySelector(sel); return el ? el.value : ''; };
const post = (body) => H.api('POST', '/api/data?wp=1', body);
document.addEventListener('click', (ev) => {
  const b = ev.target.closest && ev.target.closest('[data-wp]'); if (!b || H.route() !== 'wplan' || !document.querySelector('.wpw')) return;
  const a = b.dataset.wp, v = b.dataset.v, d = W.data;
  if (a === 'who' && v === 'analysis') { W.settings = false; W.view = 'analysis'; W.form = null; if (!W.an.data) run(loadAnalysis); else draw(); return; }
  if (a === 'who') { W.settings = v === 'settings'; if (!W.settings) { W.view = v === 'team' ? 'team' : 'person'; if (v !== 'team') W.who = v; } W.form = null; W.cust = null; W.back = false; if (W.settings) draw(); else run(reload); return; }
  if (a === 'person') { W.view = 'person'; W.who = v; W.form = null; W.cust = null; run(reload); return; }
  if (a === 'wk') { W.week = v; W.form = null; W.res = null; run(reload); return; }
  if (a === 'anw') { W.an.weeks = +v; run(loadAnalysis); return; }
  if (a === 'anp') { W.an.who = W.an.who === v ? '' : v; draw(); window.scrollTo(0, 0); return; }
  if (a === 'group') { W.group = v; draw(); return; }
  if (a === 'add') { W.form = { day: v || days(W.week).find((x) => x >= (W.me.today || '')) || days(W.week)[0], objective: ['reorder'], customer: null }; W.cq = ''; W.carea = ''; W.found = null; draw(); loadCust(); document.querySelector('.wp-form')?.scrollIntoView({ behavior: 'smooth', block: 'start' }); return; }
  if (a === 'edit') { const x = d.visits.find((y) => y.id === +v); if (!x) return; W.form = { id: x.id, day: x.day, objective: goalsOf(x.objective), customer: { id: x.partnerId, name: x.partner, city: x.city, zone: x.zone, cls: x.cls }, area: x.zone || x.city || '', expOrder: x.expOrder, expCollect: x.expCollect, products: x.products, note: x.note }; draw(); document.querySelector('.wp-form')?.scrollIntoView({ behavior: 'smooth', block: 'start' }); return; }
  if (a === 'fday') { W.form.day = v; draw(); return; }
  if (a === 'fobj') { const g = W.form.objective; W.form.objective = g.includes(v) ? g.filter((k) => k !== v) : [...g, v]; draw(); return; }
  if (a === 'carea') { W.carea = v; draw(); return; }
  if (a === 'pick') { const x = [...((W.cust && W.cust.list) || []), ...((W.found && W.found.list) || [])].find((y) => String(y.id) === v); if (!x) return; W.form.customer = x; W.form.area = x.zone || x.city || ''; if (!W.form.expOrder && x.avgOrder) W.form.expOrder = x.avgOrder; if (!W.form.expCollect && x.overdue) { W.form.expCollect = x.overdue; if (!W.form.objective.includes('collect')) W.form.objective = [...W.form.objective, 'collect']; } draw(); return; }
  if (a === 'unpick') { W.form.customer = null; W.form.area = ''; draw(); return; }
  if (a === 'cancel') { W.form = null; draw(); return; }
  if (a === 'save') { const f = W.form; run(async () => { if (f.id) await post({ action: 'update', id: f.id, area: f.area, day: f.day, objective: f.objective, expOrder: f.expOrder, expCollect: f.expCollect, products: f.products, note: f.note }); else await post({ action: 'add', user: W.who, week: W.week, day: f.day, customer: f.customer, area: f.area, objective: f.objective, expOrder: f.expOrder, expCollect: f.expCollect, products: f.products, note: f.note }); W.form = null; H.toast(f.id ? 'Visit saved' : 'Visit added'); await reload(); }); return; }
  if (a === 'del') { if (!confirm('Delete this visit from the plan?')) return; run(async () => { await post({ action: 'delete', id: +v }); await reload(); }); return; }
  if (a === 'join') { const x = d.visits.find((y) => y.id === +v); run(async () => { await post({ action: 'join', id: +v, on: !(x && x.joint === W.me.me.id) }); await reload(); }); return; }
  if (a === 'ropen') { const x = d.visits.find((y) => y.id === +v); if (!x) return; const r = x.result || {}; W.res = { id: x.id, status: r.status || 'done', order: r.order || 0, cash: r.cash || 0, note: r.note || '' }; draw(); return; }
  if (a === 'rst') { W.res.status = v; draw(); return; }
  if (a === 'rcancel') { W.res = null; draw(); return; }
  if (a === 'rsave') { const f = W.res; run(async () => { await post({ action: 'result', id: f.id, status: f.status, order: f.order, cash: f.cash, note: f.note }); W.res = null; H.toast('Saved · تم الحفظ'); await reload(); }); return; }
  if (a === 'dsay') { const body = val(`[data-wpi="d${v}"]`).trim(); if (!body) return; run(async () => { await post({ action: 'comment', weekId: d.week.id, day: v, body }); await reload(); }); return; }
  if (a === 'wa') { window.open('https://wa.me/?text=' + encodeURIComponent(shareText(d)), '_blank', 'noopener'); return; }
  if (a === 'print') { printPlan(d); return; }
  if (a === 'open') { W.group = 'day'; draw(); setTimeout(() => { const el = document.getElementById('wpv-' + v); if (el) { el.scrollIntoView({ behavior: 'smooth', block: 'center' }); el.classList.add('wp-flash'); } }, 50); return; }
  if (a === 'cm') { if (W.open.has(+v)) W.open.delete(+v); else W.open.add(+v); draw(); return; }
  if (a === 'say') { const body = val(+v ? `[data-wpi="c${v}"]` : '[data-wpi="cw"]').trim(); if (!body) return; run(async () => { await post({ action: 'comment', visitId: +v || 0, weekId: d.week.id, body }); if (+v) W.open.add(+v); await reload(); }); return; }
  if (a === 'submit') { run(async () => { await post({ action: 'submit', user: W.who, week: W.week }); H.toast('Plan sent for approval'); await reload(); }); return; }
  if (a === 'approve') { run(async () => { await post({ action: 'approve', user: W.who, week: W.week }); H.toast('Plan approved'); await reload(); }); return; }
  if (a === 'backopen') { W.back = true; draw(); return; }
  if (a === 'backclose') { W.back = false; draw(); return; }
  if (a === 'sendback') { const body = val('[data-wpi="back"]').trim(); if (!body) { H.toast('Say what should change', 'err'); return; } run(async () => { await post({ action: 'sendback', user: W.who, week: W.week, body }); W.back = false; H.toast('Sent back'); await reload(); }); return; }
  if (a === 'reopen') { run(async () => { await post({ action: 'reopen', user: W.who, week: W.week }); await reload(); }); return; }
  if (a === 'formopen') { run(async () => { W.formSetup = await H.api('GET', '/api/data?wp=formsetup').catch((err) => ({ err: err.message })); draw(); }); return; }
  if (a === 'formcopy') { const t = formScript(W.formSetup.key); (navigator.clipboard ? navigator.clipboard.writeText(t) : Promise.reject()).then(() => H.toast('Script copied · تم النسخ')).catch(() => { W.showCode = true; H.toast('Select the script below and copy it'); }); return; }
  if (a === 'formnew') { if (!confirm('Make a new key? Old copies of the script stop working until you paste the new script.')) return; run(async () => { await post({ action: 'formkey' }); W.formSetup = await H.api('GET', '/api/data?wp=formsetup'); H.toast('New key made: copy the script again'); draw(); }); return; }
  if (a === 'examples' || a === 'exclear') { if (a === 'exclear' && !confirm('Remove all sample plans?')) return; run(async () => { const r = await post({ action: a === 'examples' ? 'examples' : 'examples-clear' }); W.me = await H.api('GET', '/api/data?wp=me'); H.toast(a === 'examples' ? `Added ${r.weeks} sample weeks, ${r.visits} visits` : 'Sample plans removed'); W.settings = a !== 'examples'; if (a === 'examples') { W.view = 'team'; await reload(); } else draw(); }); return; }
  if (a === 'assign') { const reps = [...document.querySelectorAll(`[data-wpm="${CSS.escape(v)}"]:checked`)].map((x) => x.value); run(async () => { await post({ action: 'assign', manager: v, reps }); W.me = await H.api('GET', '/api/data?wp=me'); H.toast('Saved'); draw(); }); return; }
  if (a === 'link') { const name = val(`[data-wpl="${CSS.escape(v)}"]`); run(async () => { await post({ action: 'link', user: v, odooName: name }); W.me = await H.api('GET', '/api/data?wp=me'); H.toast('Saved'); draw(); }); return; }
});
let ct = null;
document.addEventListener('input', (ev) => {
  const t = ev.target; if (!t || !t.dataset || !t.dataset.wpi || H.route() !== 'wplan') return;
  const k = t.dataset.wpi;
  if (k === 'cq') { W.cq = t.value; clearTimeout(ct); ct = setTimeout(() => { drawForm(); findCust(W.cq); }, 350); return; }
  if (W.form && ['expOrder', 'expCollect'].includes(k)) W.form[k] = Math.max(0, Math.round(Number(t.value) || 0));
  if (W.form && ['products', 'note', 'area'].includes(k)) W.form[k] = t.value;
  if (W.res && k === 'rnote') W.res.note = t.value;
  if (W.res && (k === 'rorder' || k === 'rcash')) W.res[k === 'rorder' ? 'order' : 'cash'] = Math.max(0, Math.round(Number(t.value) || 0));
});
document.addEventListener('change', (ev) => {
  const t0 = ev.target; if (t0 && t0.dataset && t0.dataset.wpc === 'anex') { W.an.ex = t0.checked; draw(); return; }
  const t = ev.target; if (!t || !t.dataset || t.dataset.wpc !== 'move' || H.route() !== 'wplan') return;
  run(async () => { await post({ action: 'update', id: +t.dataset.v, day: t.value }); H.toast('Moved to ' + fD(t.value)); await reload(); });
});
document.addEventListener('keydown', (ev) => {
  const t = ev.target; if (ev.key !== 'Enter' || !t || !t.dataset || !t.dataset.wpi || H.route() !== 'wplan') return;
  if (/^c(\d+|w)$/.test(t.dataset.wpi)) { ev.preventDefault(); const id = t.dataset.wpi === 'cw' ? '0' : t.dataset.wpi.slice(1); document.querySelector(`[data-wp="say"][data-v="${id}"]`)?.click(); }
});

/* drag a visit card to another day on the board */
document.addEventListener('dragstart', (ev) => { const c = ev.target.closest && ev.target.closest('[data-wpdrag]'); if (!c || H.route() !== 'wplan') return; ev.dataTransfer.setData('text/plain', c.dataset.wpdrag); ev.dataTransfer.effectAllowed = 'move'; c.classList.add('dragging'); });
document.addEventListener('dragend', (ev) => { const c = ev.target.closest && ev.target.closest('[data-wpdrag]'); if (c) c.classList.remove('dragging'); document.querySelectorAll('.wp-col.over').forEach((x) => x.classList.remove('over')); });
document.addEventListener('dragover', (ev) => { const col = ev.target.closest && ev.target.closest('[data-wpdrop]'); if (!col || H.route() !== 'wplan') return; ev.preventDefault(); document.querySelectorAll('.wp-col.over').forEach((x) => x !== col && x.classList.remove('over')); col.classList.add('over'); });
document.addEventListener('drop', (ev) => {
  const col = ev.target.closest && ev.target.closest('[data-wpdrop]'); if (!col || H.route() !== 'wplan') return; ev.preventDefault(); col.classList.remove('over');
  const id = +ev.dataTransfer.getData('text/plain'), day = col.dataset.wpdrop, v = W.data && W.data.visits.find((x) => x.id === id); if (!v || v.day === day) return;
  v.day = day; draw(); // show it moved at once
  run(async () => { await post({ action: 'update', id, day }); H.toast('Moved to ' + fD(day)); await reload(); });
});
