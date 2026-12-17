/**
 * Weekly visit plans (route "wplan" in the Hub), through /api/data?wp=... (the Hobby plan has no free function slots).
 *
 * Salespeople plan next week's visits (Saturday to Thursday) by day, area and customer, with the order and the cash
 * they expect, and submit by Thursday night. District managers plan their own visits, join salespeople's visits,
 * comment, edit, and approve each salesperson's week or send it back. The Super Admin sees everyone, decides which
 * salespeople each district manager looks after, and links Hub people to their Odoo salesperson name; the CEO reads.
 * Customers and what really happened (visits done, orders) are read from Odoo, read only.
 *
 *   GET  ?wp=me                                  -> who I am here, the people I can see, assignments (Super Admin)
 *   GET  ?wp=week&user=ID&week=YYYY-MM-DD        -> one person's week: visits, comments, changes, joint visits
 *   GET  ?wp=team&week=YYYY-MM-DD                -> managers: every visible person's week at a glance
 *   GET  ?wp=cust&user=ID[&cq=text]              -> customers for the picker (their zones and buyers, or any Odoo customer by name)
 *   GET  ?wp=actual&user=ID&week=YYYY-MM-DD      -> what really happened in Odoo that week
 *   POST ?wp=1 { action: add | update | delete | join | comment (visit, day or week) | result | submit | approve | sendback | reopen | assign | link }
 */
import { db, requireUser, HttpError } from './_lib.js';
import { odooConfig, call, sr, nm, nid } from './_odoo.js';

const TZ = process.env.DASHBOARD_TZ || 'Africa/Cairo';
const DAY = 86400000;
const OBJECTIVES = ['reorder', 'collect', 'slab', 'products', 'first', 'winback', 'relation', 'other'];
const fmtDay = new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' });
const today = () => fmtDay.format(new Date());
const addD = (d, k) => new Date(Date.parse(d + 'T00:00:00Z') + k * DAY).toISOString().slice(0, 10);
/** The Saturday that starts the week of d. */
export const weekOf = (d) => addD(d, -((new Date(d + 'T00:00:00Z').getUTCDay() + 1) % 7));
/** Plans are due on the Thursday before the week, at the end of the day (Cairo). */
export const dueOf = (week) => { const t = Date.parse(addD(week, -1) + 'T00:00:00Z'); const off = new Date(t).toLocaleString('en-US', { timeZone: TZ, timeZoneName: 'shortOffset' }).match(/GMT([+-]\d+)/); return t - (off ? Number(off[1]) : 2) * 3600000; };
const txt = (v, n) => String(v ?? '').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '').trim().slice(0, n);
const money = (v) => { const x = Math.round(Number(v)); return Number.isFinite(x) && x > 0 ? Math.min(x, 1e9) : 0; };
const isDay = (d) => /^\d{4}-\d{2}-\d{2}$/.test(String(d || '')) && !Number.isNaN(Date.parse(d + 'T00:00:00Z'));
const isSat = (d) => isDay(d) && new Date(d + 'T00:00:00Z').getUTCDay() === 6;

let ready;
function ensure() {
  if (!ready) {
    const q = db();
    ready = (async () => {
      await q`CREATE TABLE IF NOT EXISTS wp_weeks (id BIGSERIAL PRIMARY KEY, user_id TEXT NOT NULL, week DATE NOT NULL, status TEXT NOT NULL DEFAULT 'draft', submitted_at BIGINT, decided_by TEXT, decided_at BIGINT, updated_at BIGINT, UNIQUE (user_id, week))`;
      await q`CREATE TABLE IF NOT EXISTS wp_visits (id BIGSERIAL PRIMARY KEY, week_id BIGINT NOT NULL, user_id TEXT NOT NULL, day DATE NOT NULL, partner_id INTEGER, partner TEXT NOT NULL DEFAULT '', city TEXT NOT NULL DEFAULT '', zone TEXT NOT NULL DEFAULT '', cls TEXT NOT NULL DEFAULT '', objective TEXT NOT NULL DEFAULT '', exp_order NUMERIC NOT NULL DEFAULT 0, exp_collect NUMERIC NOT NULL DEFAULT 0, products TEXT NOT NULL DEFAULT '', note TEXT NOT NULL DEFAULT '', joint_id TEXT, created_by TEXT, updated_by TEXT, created_at BIGINT, updated_at BIGINT)`;
      await q`CREATE INDEX IF NOT EXISTS wp_visits_week ON wp_visits (week_id)`;
      await q`CREATE INDEX IF NOT EXISTS wp_visits_joint ON wp_visits (joint_id, day)`;
      await q`CREATE TABLE IF NOT EXISTS wp_comments (id BIGSERIAL PRIMARY KEY, week_id BIGINT NOT NULL, visit_id BIGINT, user_id TEXT NOT NULL, body TEXT NOT NULL, at BIGINT NOT NULL)`;
      await q`CREATE INDEX IF NOT EXISTS wp_comments_week ON wp_comments (week_id)`;
      await q`CREATE TABLE IF NOT EXISTS wp_log (id BIGSERIAL PRIMARY KEY, week_id BIGINT NOT NULL, user_id TEXT NOT NULL, text TEXT NOT NULL, at BIGINT NOT NULL)`;
      // what happened, written on or after the day of the visit
      await q`ALTER TABLE wp_visits ADD COLUMN IF NOT EXISTS res_status TEXT`;
      await q`ALTER TABLE wp_visits ADD COLUMN IF NOT EXISTS res_order NUMERIC`;
      await q`ALTER TABLE wp_visits ADD COLUMN IF NOT EXISTS res_cash NUMERIC`;
      await q`ALTER TABLE wp_visits ADD COLUMN IF NOT EXISTS res_note TEXT`;
      await q`ALTER TABLE wp_visits ADD COLUMN IF NOT EXISTS res_by TEXT`;
      await q`ALTER TABLE wp_visits ADD COLUMN IF NOT EXISTS res_at BIGINT`;
      await q`ALTER TABLE wp_comments ADD COLUMN IF NOT EXISTS day DATE`;
      await q`ALTER TABLE wp_weeks ADD COLUMN IF NOT EXISTS example BOOLEAN NOT NULL DEFAULT false`;
      // the Google Form: a secret key the form's script sends, and a log of what came in
      await q`CREATE TABLE IF NOT EXISTS wp_settings (key TEXT PRIMARY KEY, value TEXT NOT NULL)`;
      await q`CREATE TABLE IF NOT EXISTS wp_form_log (id BIGSERIAL PRIMARY KEY, at BIGINT NOT NULL, name TEXT, customer TEXT, day TEXT, ok BOOLEAN NOT NULL, message TEXT)`;
      await q`CREATE TABLE IF NOT EXISTS wp_managers (manager_id TEXT NOT NULL, rep_id TEXT NOT NULL, PRIMARY KEY (manager_id, rep_id))`;
      await q`CREATE TABLE IF NOT EXISTS track_links (user_id TEXT PRIMARY KEY, odoo_name TEXT NOT NULL DEFAULT '', consent_at BIGINT)`;
    })();
    ready.catch(() => { ready = null; });
  }
  return ready;
}

/* ---------- who may see and change what ---------- */
export const PLANNERS = ['salesperson', 'district_manager'];
const isSA = (u) => u.role === 'super_admin';
async function people(q) { return q`SELECT id, username, role FROM users`; }
async function managed(q, u) { return new Set((await q`SELECT rep_id FROM wp_managers WHERE manager_id = ${u.id}`).map((r) => r.rep_id)); }
/** Everyone whose plan this person may open. */
async function visible(q, u) {
  const all = await people(q), planners = all.filter((x) => PLANNERS.includes(x.role));
  if (isSA(u) || u.role === 'ceo') return planners;
  if (u.role === 'district_manager') { const m = await managed(q, u); return planners.filter((x) => x.id === u.id || m.has(x.id)); }
  if (u.role === 'salesperson') return planners.filter((x) => x.id === u.id);
  return [];
}
/** owner: the person who plans. me: the reader. */
async function rights(q, me, ownerId) {
  const own = me.id === ownerId;
  const manager = isSA(me) || (me.role === 'district_manager' && !own && (await managed(q, me)).has(ownerId));
  const see = own || manager || me.role === 'ceo';
  return { own, manager, see };
}
async function weekRow(q, ownerId, week, make) {
  let w = (await q`SELECT * FROM wp_weeks WHERE user_id = ${ownerId} AND week = ${week}`)[0];
  if (!w && make) w = (await q`INSERT INTO wp_weeks (user_id, week, updated_at) VALUES (${ownerId}, ${week}, ${Date.now()}) ON CONFLICT (user_id, week) DO UPDATE SET updated_at = wp_weeks.updated_at RETURNING *`)[0];
  return w || null;
}
/** The owner edits a draft, a week sent back, or a submitted week (logged); a manager edits any time (logged). */
const canEdit = (r, w) => r.manager || (r.own && (!w || w.status !== 'approved'));
const logIt = (q, weekId, u, text) => q`INSERT INTO wp_log (week_id, user_id, text, at) VALUES (${weekId}, ${u.id}, ${txt(text, 400)}, ${Date.now()})`;
const wDay = (d) => new Date(d + 'T12:00:00Z').toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });
/** A DATE column as YYYY-MM-DD, whether the driver gives text or a Date made at local midnight. */
const ymd = (d) => (d instanceof Date ? `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` : String(d || '').slice(0, 10));
const mapVisit = (v) => ({ id: Number(v.id), weekId: Number(v.week_id), user: v.user_id, day: ymd(v.day), partnerId: v.partner_id, partner: v.partner, city: v.city, zone: v.zone, cls: v.cls, objective: v.objective, expOrder: Number(v.exp_order) || 0, expCollect: Number(v.exp_collect) || 0, products: v.products, note: v.note, joint: v.joint_id || '', result: v.res_status ? { status: v.res_status, order: Number(v.res_order) || 0, cash: Number(v.res_cash) || 0, note: v.res_note || '', by: v.res_by || '', at: Number(v.res_at) || 0 } : null, createdBy: v.created_by, updatedBy: v.updated_by, updatedAt: Number(v.updated_at) || 0 });
const mapWeek = (w, ownerId, week) => (w ? { id: Number(w.id), user: w.user_id, week, example: !!w.example, status: w.status, submittedAt: Number(w.submitted_at) || 0, decidedBy: w.decided_by || '', decidedAt: Number(w.decided_at) || 0, due: dueOf(week) } : { id: 0, user: ownerId, week, status: 'draft', submittedAt: 0, due: dueOf(week) });

/* ---------- Odoo: customers and what really happened ---------- */
const custCache = new Map();
async function odooUid(cfg, name) {
  if (!name) return 0;
  const r = await call(cfg, 'res.users', 'search_read', [[['name', '=', name]]], { fields: ['id'], limit: 1, context: { active_test: false } }).catch(() => []);
  return r[0] ? r[0].id : 0;
}
async function customersOf(cfg, odooName) {
  const key = odooName, hit = custCache.get(key); if (hit && Date.now() - hit.at < 10 * 60000) return hit.list;
  const uid = await odooUid(cfg, odooName); if (!uid) return [];
  const from = addD(today(), -365);
  const [zones, orders] = await Promise.all([
    sr(cfg, 'bless.zone', [['user_id', '=', uid]], ['name'], { limit: 200 }).catch(() => []),
    sr(cfg, 'sale.order', [['user_id', '=', uid], ['state', 'in', ['sale', 'done']], ['date_order', '>=', from + ' 00:00:00']], ['partner_id', 'amount_untaxed', 'date_order'], { limit: 20000 }).catch(() => []),
  ]);
  const by = new Map(); for (const o of orders) { const id = nid(o.partner_id); if (!id) continue; const x = by.get(id) || { n: 0, amt: 0, last: '' }; x.n++; x.amt += Number(o.amount_untaxed) || 0; const d = String(o.date_order || '').slice(0, 10); if (d > x.last) x.last = d; by.set(id, x); }
  const pf = ['display_name', 'city', 'bless_zone_id', 'bless_class'];
  const zoneParts = zones.length ? await sr(cfg, 'res.partner', [['bless_zone_id', 'in', zones.map((z) => z.id)]], pf, { limit: 6000 }).catch(() => []) : [];
  const have = new Set(zoneParts.map((p) => p.id)), extra = [...by.keys()].filter((id) => !have.has(id));
  const more = []; for (let i = 0; i < extra.length; i += 1000) more.push(...(await sr(cfg, 'res.partner', [['id', 'in', extra.slice(i, i + 1000)]], pf, { limit: 1000 }).catch(() => [])));
  const parts = [...zoneParts, ...more], ids = parts.map((p) => p.id);
  const owe = new Map();
  for (let i = 0; i < ids.length; i += 2000) for (const m of await sr(cfg, 'account.move', [['partner_id', 'in', ids.slice(i, i + 2000)], ['move_type', '=', 'out_invoice'], ['state', '=', 'posted'], ['payment_state', 'in', ['not_paid', 'partial']]], ['partner_id', 'amount_residual', 'invoice_date_due'], { limit: 20000 }).catch(() => [])) {
    const id = nid(m.partner_id), a = owe.get(id) || { open: 0, overdue: 0 }, left = Math.abs(Number(m.amount_residual) || 0); a.open += left; if (m.invoice_date_due && m.invoice_date_due < today()) a.overdue += left; owe.set(id, a);
  }
  const list = parts.map((p) => { const o = by.get(p.id) || { n: 0, amt: 0, last: '' }, w = owe.get(p.id) || { open: 0, overdue: 0 }; return { id: p.id, name: p.display_name || '', city: p.city || '', zone: nm(p.bless_zone_id), cls: p.bless_class ? String(p.bless_class).toUpperCase() : '', last: o.last, orders: o.n, month: Math.round(o.amt / 12), avgOrder: o.n ? Math.round(o.amt / o.n) : 0, open: Math.round(w.open), overdue: Math.round(w.overdue) }; })
    .sort((a, b) => b.month - a.month || a.name.localeCompare(b.name));
  custCache.set(key, { at: Date.now(), list });
  return list;
}

async function actualOf(cfg, odooName, week, visits) {
  const uid = await odooUid(cfg, odooName), end = addD(week, 6), ids = [...new Set(visits.map((v) => v.partnerId).filter(Boolean))];
  const [vs, os] = await Promise.all([
    uid ? sr(cfg, 'bless.visit', [['user_id', '=', uid], ['date', '>=', addD(week, -1) + ' 22:00:00'], ['date', '<=', end + ' 22:00:00'], ['state', '!=', 'cancelled']], ['partner_id', 'date', 'state', 'outcome', 'order_amount', 'collection_amount'], { limit: 2000 }).catch(() => []) : [],
    ids.length ? sr(cfg, 'sale.order', [['partner_id', 'in', ids], ['state', 'in', ['sale', 'done']], ['date_order', '>=', addD(week, -1) + ' 22:00:00'], ['date_order', '<=', end + ' 22:00:00']], ['partner_id', 'amount_untaxed', 'user_id'], { limit: 2000 }).catch(() => []) : [],
  ]);
  const day = (s) => { const t = Date.parse(String(s).replace(' ', 'T') + 'Z'); return Number.isFinite(t) ? fmtDay.format(new Date(t)) : ''; };
  const visitsDone = vs.filter((v) => v.state === 'done').map((v) => ({ partner: nid(v.partner_id), name: nm(v.partner_id), day: day(v.date), outcome: v.outcome || '', amount: Math.round(Number(v.order_amount) || 0), collected: Math.round(Number(v.collection_amount) || 0) }));
  const ordered = {}; for (const o of os) { const id = nid(o.partner_id); ordered[id] = (ordered[id] || 0) + Math.round(Number(o.amount_untaxed) || 0); }
  const planned = new Set(ids);
  return { linked: !!uid, visits: visitsDone, ordered, unplanned: visitsDone.filter((v) => !planned.has(v.partner)).length };
}

/* ---------- sample plans (Super Admin: Add examples / Remove examples) ---------- */
/* A full 360° story per person: plan → submitted → manager feedback → sent back → changed → approved → results →
   manager feedback on the results, with replies both ways, day reports and the change log. Next week shows the
   different states side by side (sent back, approved after changes, waiting, approved). */
const EX = {
  res: { done: ['قابلت صاحب المحل، طلب جل وشامبو وهيدفع الباقي الأسبوع الجاي', 'طلب عرض الشيا ٣٠٠ مل ووصل للشريحة التالية', 'دفع جزء من المديونية والباقي بشيك آخر الشهر', 'أضاف ٣ منتجات جديدة من خط الأرجان'], missed: ['المحل كان مقفول، هرجع له الثلاثاء', 'صاحب المحل مش موجود، اتصلت بيه وحددنا ميعاد'], moved: ['المسؤول عن المشتريات مسافر، اتأجلت للأسبوع الجاي'] },
  mgrOnResult: { done: ['برافو، شغل ممتاز 👏', 'كويس، بس كان ممكن نطلب أكتر من الجل', 'ممتاز، تابع الشيك آخر الشهر'], missed: ['ليه مكلمتش العميل قبل ما تروح؟ رتب الميعاد الأول المرة الجاية', 'حطه أول زيارة الأسبوع الجاي'], moved: ['تمام، متنساش تحطه في خطة الأسبوع الجاي'] },
  repReply: ['حاضر، هتابع', 'تمام، اتفقت معاه على يوم الأحد', 'حاضر يا فندم'],
  day: ['يوم كويس: أغلب الزيارات تمت والتحصيل ماشي', 'الزحمة أخرتني، زيارة اتأجلت', 'تحصيل أقل من المتوقع، هتابع مع العملاء الأسبوع الجاي'],
  mgrDay: ['شغل كويس النهارده', 'حاول تبدأ بدري عشان الزحمة', 'محتاجين نركز على التحصيل بكرة'],
  products: ['Argan leave-in 450, Shea 300 offer', 'Curly hold gel, Vitamin E cream', 'Coconut shampoo, Satins', 'Sulfate free shampoo, Shower gels', 'Activator line, Gels'],
  onPlan: 'ركز على عرض الشيا هنا وحاول توصله للشريحة التالية',
  sendBack: 'الخطة محتاجة تعديل: ضيف زيارتين في المنطقة التانية، والطلبية المتوقعة يوم الأحد قليلة، ارفعها',
  repAfterBack: 'عدلت الخطة: زودت الزيارات ورفعت الطلبية المتوقعة',
  approveNote: 'تمام كده، معتمدة. ركز على التحصيل يوم الاثنين',
  weekSummary: 'أسبوع كويس: نسبة الزيارات عالية، بس التحصيل أقل من المتوقع. الأسبوع الجاي نبدأ بالعملاء اللي عليهم مديونية',
  repWeek: 'تمام، هبدأ بيهم أول الأسبوع',
};
async function makeExamples(q, admin) {
  const all = await people(q), planners = all.filter((x) => PLANNERS.includes(x.role)).sort((x, y) => (x.role === y.role ? 0 : x.role === 'salesperson' ? -1 : 1));
  if (!planners.length) throw new HttpError(400, 'Make at least one person a Salesperson or District Manager on the Users page first.');
  const mgr = new Map((await q`SELECT manager_id, rep_id FROM wp_managers`).map((r) => [r.rep_id, r.manager_id]));
  const L = new Map((await q`SELECT user_id, odoo_name FROM track_links`).map((r) => [r.user_id, r.odoo_name]));
  const name = new Map(all.map((x) => [x.id, x.username]));
  const c = odooConfig(); let pool = [];
  if (!c.missing.length) {
    const os = await sr(c, 'sale.order', [['state', 'in', ['sale', 'done']], ['date_order', '>=', addD(today(), -60) + ' 00:00:00']], ['partner_id'], { limit: 400, order: 'date_order desc' }).catch(() => []);
    const ids = [...new Set(os.map((o) => nid(o.partner_id)).filter(Boolean))].slice(0, 80);
    if (ids.length) pool = (await sr(c, 'res.partner', [['id', 'in', ids]], ['display_name', 'city', 'bless_zone_id', 'bless_class'], { limit: 80 }).catch(() => [])).map((p) => ({ id: p.id, name: p.display_name, city: p.city || '', zone: nm(p.bless_zone_id) || p.city || '', cls: p.bless_class ? String(p.bless_class).toUpperCase() : '', avgOrder: 0, overdue: 0 }));
  }
  if (!pool.length) pool = ['Nasr City', 'Heliopolis', 'Maadi', 'Alexandria', 'Tanta'].flatMap((z, i) => [1, 2, 3].map((k) => ({ id: null, name: `Example pharmacy ${i * 3 + k}`, city: z, zone: z, cls: 'ABC'[k - 1], avgOrder: 0, overdue: 0 })));
  const now = Date.now(), T = today(), thisW = weekOf(T), nextW = addD(thisW, 7), made = { weeks: 0, visits: 0 }, H = 3600000; // weeks: last, this, next
  const round = (x) => Math.round(x / 500) * 500, pick = (a, i) => a[i % a.length];
  const say = (wid, uid, body, at, extra = {}) => q`INSERT INTO wp_comments (week_id, visit_id, user_id, body, at, day) VALUES (${wid}, ${extra.visit || null}, ${uid}, ${body}, ${Math.min(at, now)}, ${extra.day || null})`;
  const log = (wid, uid, text, at) => q`INSERT INTO wp_log (week_id, user_id, text, at) VALUES (${wid}, ${uid}, ${text}, ${Math.min(at, now)})`;
  for (const [pi, p] of planners.entries()) {
    let list = pool;
    if (L.get(p.id) && !c.missing.length) { const own = await customersOf(c, L.get(p.id)).catch(() => []); if (own.length >= 6) list = own; }
    const areas = [...new Set(list.map((x) => x.zone || x.city).filter(Boolean))].slice(0, 3), byArea = (a) => list.filter((x) => (x.zone || x.city) === a);
    const manager = p.role === 'district_manager' ? admin.id : mgr.get(p.id) || admin.id, M = name.get(manager) || 'Manager', P = name.get(p.id) || 'Salesperson';
    for (const week of [addD(thisW, -7), thisW, nextW]) { // last week complete, this week so far, next week planned
      const past = week <= thisW, due = dueOf(week);
      // next week: each person shows another state, so the whole cycle is visible side by side
      const story = week < thisW ? (pi % 2 ? 'approved' : 'reapproved') : past ? 'approved' : ['changes', 'reapproved', 'submitted', 'approved'][pi % 4]; // last week: half were sent back once
      const status = story === 'reapproved' ? 'approved' : story;
      const had = (await q`SELECT w.id, w.status, (SELECT COUNT(*) FROM wp_visits v WHERE v.week_id = w.id)::int AS n, (SELECT COUNT(*) FROM wp_comments c WHERE c.week_id = w.id)::int AS c FROM wp_weeks w WHERE w.user_id = ${p.id} AND w.week = ${week}`)[0];
      if (had && (had.n || had.c || had.status !== 'draft')) continue; // never touch a real plan; an empty draft counts as unused
      const tSub = Math.min(due - 4 * H, now - 26 * H), tBack = tSub + 5 * H, tRe = tSub + 9 * H, tOk = story === 'reapproved' ? tSub + 12 * H : tSub + 6 * H; // all before now
      const decided = status === 'approved' || status === 'changes' ? manager : null, dAt = status === 'approved' ? tOk : status === 'changes' ? tBack : null;
      const w = had
        ? (await q`UPDATE wp_weeks SET status = ${status}, submitted_at = ${story === 'reapproved' ? tRe : tSub}, decided_by = ${decided}, decided_at = ${dAt}, updated_at = ${now}, example = true WHERE id = ${had.id} RETURNING id`)[0]
        : (await q`INSERT INTO wp_weeks (user_id, week, status, submitted_at, decided_by, decided_at, updated_at, example) VALUES (${p.id}, ${week}, ${status}, ${story === 'reapproved' ? tRe : tSub}, ${decided}, ${dAt}, ${now}, true) RETURNING id`)[0];
      made.weeks++;
      await log(w.id, p.id, `${P} submitted the plan`, tSub);
      const ds = [0, 1, 2, 3, 4, 6].map((k) => addD(week, k)), visits = [];
      for (const [di, day] of ds.entries()) {
        const area = areas.length ? areas[di % areas.length] : '', choices = (area ? byArea(area) : list).length ? (area ? byArea(area) : list) : list;
        for (let k = 0; k < 2 + ((di + pi) % 2); k++) {
          const cu = choices[(di * 3 + k + pi) % choices.length], goals = pick([['reorder'], ['collect'], ['reorder', 'slab'], ['products'], ['reorder', 'collect'], ['winback'], ['first']], di + k + pi);
          const expOrder = goals.length === 1 && goals[0] === 'collect' ? 0 : round(cu.avgOrder || 3000 + ((di * 7 + k * 5 + pi * 3) % 12) * 1500), expCollect = goals.includes('collect') ? round(cu.overdue || 2000 + ((di + k) % 5) * 1000) : 0;
          let res = null;
          if (past && day <= T) { const r = (di * 2 + k * 3 + pi + 1) % 7, st = r === 1 ? 'missed' : r === 4 ? 'moved' : 'done'; res = st === 'done' ? [st, round(expOrder * (0.6 + ((di + k) % 5) * 0.15)), expCollect ? round(expCollect * (0.5 + ((di + k) % 3) * 0.25)) : 0, pick(EX.res.done, di + k)] : [st, 0, 0, pick(EX.res[st], di + k)]; }
          const joint = !past && di === 2 && k === 0 && p.role === 'salesperson' && mgr.get(p.id) ? mgr.get(p.id) : null;
          const changedByMgr = (story === 'reapproved' || past) && di === 1 && k === 1;
          const v = (await q`INSERT INTO wp_visits (week_id, user_id, day, partner_id, partner, city, zone, cls, objective, exp_order, exp_collect, products, note, joint_id, created_by, updated_by, created_at, updated_at, res_status, res_order, res_cash, res_note, res_by, res_at)
            VALUES (${w.id}, ${p.id}, ${day}, ${cu.id || null}, ${cu.name}, ${cu.city || ''}, ${cu.zone || cu.city || ''}, ${cu.cls || ''}, ${goals.join(',')}, ${changedByMgr ? expOrder + 3000 : expOrder}, ${expCollect}, ${pick(EX.products, di + k + pi)}, ${k === 0 && di === 0 ? 'صاحب المحل طلب عرض خاص' : ''}, ${joint}, ${p.id}, ${changedByMgr ? manager : p.id}, ${tSub}, ${changedByMgr ? tOk - H : tSub}, ${res ? res[0] : null}, ${res ? res[1] : null}, ${res ? res[2] : null}, ${res ? res[3] : null}, ${res ? p.id : null}, ${res ? Date.parse(day + 'T17:00:00Z') : null}) RETURNING id`)[0];
          visits.push({ id: v.id, day, di, k, cu, res, expOrder });
          if (changedByMgr) await log(w.id, manager, `${M} edited the visit to ${cu.name}: expected order ${expOrder} → ${expOrder + 3000}`, tOk - H);
          if (joint) await log(w.id, joint, `${name.get(joint)} will join the visit to ${cu.name} on ${wDay(day)}`, tSub + 2 * H);
        }
      }
      made.visits += visits.length;
      // feedback on the plan before the week: a visit comment and the salesperson's reply
      const v1 = visits.find((x) => x.di === 1 && x.k === 0) || visits[0];
      await say(w.id, manager, EX.onPlan, tSub + 3 * H, { visit: v1.id });
      await say(w.id, p.id, pick(EX.repReply, pi), tSub + 4 * H, { visit: v1.id });
      if (story === 'changes' || story === 'reapproved') { await say(w.id, manager, EX.sendBack, tBack); await log(w.id, manager, `${M} sent the plan back for changes`, tBack); }
      if (story === 'reapproved') { await say(w.id, p.id, EX.repAfterBack, tRe); await log(w.id, p.id, `${P} submitted the plan`, tRe); }
      if (status === 'approved') { await say(w.id, manager, EX.approveNote, tOk); await log(w.id, manager, `${M} approved the plan`, tOk); }
      if (past) {
        // during the week: results, the manager's feedback on them, day reports with a reply
        for (const x of visits.filter((y) => y.res)) {
          await log(w.id, p.id, `${P} wrote what happened at ${x.cu.name} on ${wDay(x.day)}`, Date.parse(x.day + 'T17:00:00Z'));
          if (x.k === 0) { await say(w.id, manager, pick(EX.mgrOnResult[x.res[0]], x.di), Date.parse(x.day + 'T19:00:00Z'), { visit: x.id }); if (x.res[0] !== 'done') await say(w.id, p.id, pick(EX.repReply, x.di + 1), Date.parse(x.day + 'T19:30:00Z'), { visit: x.id }); }
        }
        for (const [di, day] of ds.entries()) {
          if (day > T || !visits.some((x) => x.day === day)) continue;
          await say(w.id, p.id, pick(EX.day, di + pi), Date.parse(day + 'T18:00:00Z'), { day });
          await say(w.id, manager, pick(EX.mgrDay, di + pi), Date.parse(day + 'T20:00:00Z'), { day });
        }
        const endAt = Math.min(Date.parse(addD(week, 6) + 'T19:00:00Z'), now - 2 * H);
        await say(w.id, manager, EX.weekSummary, endAt); await say(w.id, p.id, EX.repWeek, endAt + H / 2);
      }
    }
  }
  return made;
}

/* ---------- the Google Form (salespeople plan outside the Hub) ---------- */
const GOAL_AR = { 'إعادة الطلب': 'reorder', 'تحصيل المستحقات': 'collect', 'الوصول للشريحة التالية': 'slab', 'إضافة منتجات جديدة': 'products', 'أول طلبية': 'first', 'استرجاع العميل': 'winback', 'متابعة وتواصل': 'relation', 'أخرى': 'other' };
async function formKey(q, renew) {
  let k = (await q`SELECT value FROM wp_settings WHERE key = 'form_key'`)[0];
  if (!k || renew) {
    const { randomBytes } = await import('node:crypto'); const v = randomBytes(24).toString('hex');
    await q`INSERT INTO wp_settings (key, value) VALUES ('form_key', ${v}) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value`; return v;
  }
  return k.value;
}
async function formLists(q) {
  const names = (await people(q)).filter((x) => PLANNERS.includes(x.role)).map((x) => x.username).sort((a, b) => a.localeCompare(b));
  const c = odooConfig(); let zones = [];
  if (!c.missing.length) zones = (await sr(c, 'bless.zone', [], ['name'], { limit: 400 }).catch(() => [])).map((z) => z.name).filter(Boolean).sort((a, b) => a.localeCompare(b));
  return { names, zones, goals: Object.keys(GOAL_AR) };
}
/** One answer of the Google Form = one visit in that person's week. No Hub login: the script sends the secret key. */
async function formAnswer(q, req, res) {
  const { timingSafeEqual } = await import('node:crypto');
  const b = req.method === 'POST' ? req.body || {} : {}, given = String((req.method === 'POST' ? b.key : req.query.key) || ''), key = await formKey(q, false);
  const same = given.length === key.length && timingSafeEqual(Buffer.from(given), Buffer.from(key));
  if (!same) throw new HttpError(403, 'Wrong form key. Make a new copy of the script from Weekly plans › Settings.');
  if (req.method === 'GET') return res.json(await formLists(q));
  const now = Date.now(), name = txt(b.name, 60), day = String(b.day || '').slice(0, 10), customer = txt(b.customer, 160);
  const fail = async (msg, st = 400) => { await q`INSERT INTO wp_form_log (at, name, customer, day, ok, message) VALUES (${now}, ${name}, ${customer}, ${day}, false, ${msg})`; throw new HttpError(st, msg); };
  const who = (await people(q)).find((x) => PLANNERS.includes(x.role) && x.username.trim().toLowerCase() === name.toLowerCase());
  if (!who) await fail(`“${name}” is not a salesperson or district manager in the Hub.`);
  if (!isDay(day) || new Date(day + 'T00:00:00Z').getUTCDay() === 5) await fail('Pick a working day (not a Friday).');
  if (!customer) await fail('Write the customer.');
  const week = weekOf(day), w = await weekRow(q, who.id, week, true);
  if (w.status === 'approved') await fail(`The plan for the week of ${wDay(week)} is already approved: ask the district manager to add this visit.`);
  // find the customer in Odoo: the exact name first, then the only close one
  let p = { id: null, name: customer, city: '', zone: '', cls: '' };
  const c = odooConfig();
  if (!c.missing.length) {
    const got = await sr(c, 'res.partner', [['name', 'ilike', customer]], ['display_name', 'city', 'bless_zone_id', 'bless_class'], { limit: 6 }).catch(() => []);
    const hit = got.find((x) => String(x.display_name).trim().toLowerCase() === customer.toLowerCase()) || (got.length === 1 ? got[0] : null);
    if (hit) p = { id: hit.id, name: hit.display_name, city: hit.city || '', zone: nm(hit.bless_zone_id), cls: hit.bless_class ? String(hit.bless_class).toUpperCase() : '' };
  }
  const goals = (Array.isArray(b.goals) ? b.goals : String(b.goals || '').split(',')).map((g) => GOAL_AR[String(g).trim()] || String(g).trim()).filter((g) => OBJECTIVES.includes(g));
  const area = txt(b.area, 80) || p.zone || p.city;
  const row = (await q`INSERT INTO wp_visits (week_id, user_id, day, partner_id, partner, city, zone, cls, objective, exp_order, exp_collect, products, note, created_by, updated_by, created_at, updated_at)
    VALUES (${w.id}, ${who.id}, ${day}, ${p.id}, ${p.name}, ${p.city}, ${area}, ${p.cls}, ${[...new Set(goals)].join(',') || 'other'}, ${money(b.expOrder)}, ${money(b.expCollect)}, ${txt(b.products, 400)}, ${txt(b.note, 1000)}, ${who.id}, ${who.id}, ${now}, ${now}) RETURNING id`)[0];
  if (w.status !== 'draft') await logIt(q, w.id, who, `${who.username} added a visit to ${p.name} on ${wDay(day)} (Google Form)`);
  let submitted = false;
  if (/^(yes|نعم|y|true)/i.test(String(b.send || '').trim()) && w.status !== 'submitted') {
    await q`UPDATE wp_weeks SET status = 'submitted', submitted_at = ${now}, updated_at = ${now} WHERE id = ${w.id}`;
    await logIt(q, w.id, who, `${who.username} submitted the plan (Google Form)${now > dueOf(week) ? ' (after the Thursday deadline)' : ''}`); submitted = true;
  } else await q`UPDATE wp_weeks SET updated_at = ${now} WHERE id = ${w.id}`;
  await q`INSERT INTO wp_form_log (at, name, customer, day, ok, message) VALUES (${now}, ${who.username}, ${p.name}, ${day}, true, ${(p.id ? 'Found in Odoo' : 'Not found in Odoo: saved as written') + (submitted ? ' · week sent for approval' : '')})`;
  return res.json({ ok: true, visit: Number(row.id), matched: !!p.id, submitted });
}

/* ---------- the API ---------- */
export async function weekplanApi(req, res) {
  await ensure();
  if (req.query.wp === 'form') return formAnswer(db(), req, res); // the Google Form's script: key, no Hub login
  const u = await requireUser(req), q = db(), what = String(req.query.wp);
  const links = async () => new Map((await q`SELECT user_id, odoo_name FROM track_links`).map((r) => [r.user_id, r.odoo_name]));

  if (req.method === 'GET') {
    if (what === 'me') {
      const vis = await visible(q, u), L = await links();
      const out = { me: { id: u.id, role: u.role }, today: today(), people: vis.map((x) => ({ id: x.id, name: x.username, role: x.role, odoo: L.get(x.id) || '' })), canManage: isSA(u) || u.role === 'district_manager', admin: isSA(u) };
      if (isSA(u)) {
        const all = await people(q), rows = await q`SELECT manager_id, rep_id FROM wp_managers`;
        out.managers = all.filter((x) => x.role === 'district_manager').map((m) => ({ id: m.id, name: m.username, reps: rows.filter((r) => r.manager_id === m.id).map((r) => r.rep_id) }));
        out.reps = all.filter((x) => x.role === 'salesperson').map((x) => ({ id: x.id, name: x.username }));
        out.examples = (await q`SELECT COUNT(*)::int AS n FROM wp_weeks WHERE example`)[0].n;
        const c = odooConfig();
        if (!c.missing.length) out.odooNames = (await call(c, 'res.users', 'search_read', [[['share', '=', false]]], { fields: ['name'], limit: 400, context: { active_test: false } }).catch(() => [])).map((x) => x.name).filter(Boolean).sort();
      }
      return res.json(out);
    }
    if (what === 'week' || what === 'actual') {
      const owner = String(req.query.user || u.id), week = String(req.query.week || ''); if (!isSat(week)) throw new HttpError(400, 'Pick a week (it starts on a Saturday).');
      const r = await rights(q, u, owner); if (!r.see) throw new HttpError(403, 'You cannot see this plan.');
      const w = await weekRow(q, owner, week, false);
      const vrows = w ? await q`SELECT * FROM wp_visits WHERE week_id = ${w.id} ORDER BY day, id` : [];
      const visits = vrows.map(mapVisit);
      if (what === 'actual') {
        const c = odooConfig(); if (c.missing.length) return res.json({ linked: false, visits: [], ordered: {} });
        const L = await links(); return res.json(await actualOf(c, L.get(owner) || '', week, visits));
      }
      const joint = (await q`SELECT v.*, w.user_id AS owner FROM wp_visits v JOIN wp_weeks w ON w.id = v.week_id WHERE v.joint_id = ${owner} AND v.day >= ${week} AND v.day <= ${addD(week, 6)} ORDER BY v.day`).map((v) => ({ ...mapVisit(v), owner: v.owner }));
      const comments = w ? (await q`SELECT * FROM wp_comments WHERE week_id = ${w.id} ORDER BY at`).map((c) => ({ id: Number(c.id), visit: c.visit_id ? Number(c.visit_id) : 0, day: c.day ? ymd(c.day) : '', user: c.user_id, body: c.body, at: Number(c.at) })) : [];
      const log = w ? (await q`SELECT * FROM wp_log WHERE week_id = ${w.id} ORDER BY at DESC LIMIT 60`).map((l) => ({ user: l.user_id, text: l.text, at: Number(l.at) })) : [];
      const names = Object.fromEntries((await people(q)).map((x) => [x.id, x.username]));
      return res.json({ week: mapWeek(w, owner, week), names, visits, joint, comments, log, can: { edit: canEdit(r, w), manage: r.manager, own: r.own, comment: r.own || r.manager, result: r.own || (r.manager && u.role !== 'ceo') }, today: today() });
    }
    if (what === 'team') {
      const week = String(req.query.week || ''); if (!isSat(week)) throw new HttpError(400, 'Pick a week.');
      const vis = (await visible(q, u)).filter((x) => x.id !== u.id || isSA(u));
      const ids = vis.map((x) => x.id); if (!ids.length) return res.json({ rows: [] });
      const ws = await q`SELECT * FROM wp_weeks WHERE week = ${week} AND user_id = ANY(${ids})`;
      const agg = ws.length ? await q`SELECT week_id, COUNT(*)::int AS n, COUNT(DISTINCT partner)::int AS custs, COUNT(DISTINCT NULLIF(zone, ''))::int AS zones, COALESCE(SUM(exp_order), 0)::float AS ord, COALESCE(SUM(exp_collect), 0)::float AS cash, COUNT(joint_id)::int AS joint FROM wp_visits WHERE week_id = ANY(${ws.map((w) => w.id)}) GROUP BY week_id` : [];
      const cm = ws.length ? await q`SELECT week_id, COUNT(*)::int AS n FROM wp_comments WHERE week_id = ANY(${ws.map((w) => w.id)}) GROUP BY week_id` : [];
      const A = new Map(agg.map((a) => [String(a.week_id), a])), C = new Map(cm.map((c) => [String(c.week_id), c.n]));
      return res.json({ due: dueOf(week), rows: vis.map((p) => { const w = ws.find((x) => x.user_id === p.id), a = (w && A.get(String(w.id))) || {}; return { user: p.id, name: p.username, role: p.role, example: !!(w && w.example), status: w ? w.status : 'none', submittedAt: w ? Number(w.submitted_at) || 0 : 0, visits: a.n || 0, customers: a.custs || 0, zones: a.zones || 0, expOrder: Math.round(a.ord || 0), expCollect: Math.round(a.cash || 0), joint: a.joint || 0, comments: (w && C.get(String(w.id))) || 0 }; }) });
    }
    if (what === 'analysis') { // plan against what happened, over several weeks, for everyone this person may see
      const n = Math.min(26, Math.max(1, Number(req.query.weeks) || 8)), to = addD(weekOf(today()), 7), from = addD(weekOf(today()), -7 * (n - 1)); // plus next week, for plans sent and approvals
      const vis = await visible(q, u), ids = vis.map((x) => x.id);
      if (!ids.length) return res.json({ from, to, people: [], weeks: [], visits: [], comments: [], backs: [] });
      const ws = await q`SELECT id, user_id, week, status, submitted_at, decided_by, decided_at, example FROM wp_weeks WHERE user_id = ANY(${ids}) AND week >= ${from} AND week <= ${to}`;
      const wid = ws.map((w) => w.id);
      const vs = wid.length ? await q`SELECT id, week_id, user_id, day, partner, zone, city, objective, exp_order, exp_collect, res_status, res_order, res_cash, res_note, joint_id FROM wp_visits WHERE week_id = ANY(${wid})` : [];
      const cs = wid.length ? await q`SELECT week_id, visit_id, user_id, at, day FROM wp_comments WHERE week_id = ANY(${wid})` : [];
      const bs = wid.length ? await q`SELECT week_id, user_id, at FROM wp_log WHERE week_id = ANY(${wid}) AND text LIKE ${'%sent the plan back%'}` : [];
      const names = Object.fromEntries((await people(q)).map((x) => [x.id, x.username]));
      return res.json({
        from, to, today: today(), names,
        people: vis.map((x) => ({ id: x.id, name: x.username, role: x.role })),
        weeks: ws.map((w) => ({ id: Number(w.id), user: w.user_id, week: ymd(w.week), status: w.status, sub: Number(w.submitted_at) || 0, due: dueOf(ymd(w.week)), by: w.decided_by || '', at: Number(w.decided_at) || 0, ex: !!w.example })),
        visits: vs.map((v) => [Number(v.week_id), ymd(v.day), v.partner, v.zone || v.city || '', v.objective, Number(v.exp_order) || 0, Number(v.exp_collect) || 0, v.res_status || '', Number(v.res_order) || 0, Number(v.res_cash) || 0, v.res_note || '', v.joint_id || '']),
        comments: cs.map((c) => [Number(c.week_id), c.visit_id ? 1 : 0, c.user_id, Number(c.at), c.day ? 1 : 0]),
        backs: bs.map((b) => [Number(b.week_id), b.user_id, Number(b.at)]),
      });
    }
    if (what === 'formsetup') {
      if (!isSA(u)) throw new HttpError(403, 'Only the Super Admin can do that.');
      const log = (await q`SELECT * FROM wp_form_log ORDER BY at DESC LIMIT 25`).map((l) => ({ at: Number(l.at), name: l.name, customer: l.customer, day: l.day, ok: l.ok, message: l.message }));
      return res.json({ key: await formKey(q, false), ...(await formLists(q)), log });
    }
    if (what === 'cust') {
      const owner = String(req.query.user || u.id), r = await rights(q, u, owner); if (!r.see) throw new HttpError(403, 'You cannot see this plan.');
      const c = odooConfig(); if (c.missing.length) return res.json({ linked: false, list: [] });
      const L = await links(), name = L.get(owner) || '', qs = txt(req.query.cq, 60); // not "q": /api/data?q= is Quotations
      if (qs) { // any customer in Odoo by name, reference or city, for visits outside the person's own list
        const got = await sr(c, 'res.partner', ['&', '|', ['customer_rank', '>', 0], ['bless_zone_id', '!=', false], '|', '|', ['name', 'ilike', qs], ['ref', 'ilike', qs], ['city', 'ilike', qs]], ['display_name', 'city', 'bless_zone_id', 'bless_class'], { limit: 40 })
          .catch(() => sr(c, 'res.partner', [['customer_rank', '>', 0], '|', ['name', 'ilike', qs], ['city', 'ilike', qs]], ['display_name', 'city', 'bless_zone_id', 'bless_class'], { limit: 40 }).catch(() => []));
        return res.json({ linked: !!name, list: got.map((p) => ({ id: p.id, name: p.display_name, city: p.city || '', zone: nm(p.bless_zone_id), cls: p.bless_class ? String(p.bless_class).toUpperCase() : '', month: 0, avgOrder: 0, overdue: 0 })) });
      }
      return res.json({ linked: !!name, odoo: name, list: name ? await customersOf(c, name) : [] });
    }
    throw new HttpError(400, 'Unknown request.');
  }

  /* ---------- changes ---------- */
  const b = req.body || {}, act = String(b.action || ''), now = Date.now();
  const names = new Map((await people(q)).map((x) => [x.id, x.username])), who = (id) => names.get(id) || 'someone';
  const loadVisit = async (id) => { const v = (await q`SELECT v.*, w.status, w.user_id AS owner, w.week FROM wp_visits v JOIN wp_weeks w ON w.id = v.week_id WHERE v.id = ${Number(id) || 0}`)[0]; if (!v) throw new HttpError(404, 'That visit is gone. Refresh the page.'); return v; };
  // goals: one or several (stored comma-separated in the objective column)
  const goals = (o) => { const a = (Array.isArray(o) ? o : String(o || '').split(',')).map((k) => String(k).trim()).filter((k) => OBJECTIVES.includes(k)); return [...new Set(a)].join(',') || 'other'; };
  const fields = (x) => ({ objective: goals(x.objective), expOrder: money(x.expOrder), expCollect: money(x.expCollect), products: txt(x.products, 400), note: txt(x.note, 1000) });
  const touchWeek = (id) => q`UPDATE wp_weeks SET updated_at = ${now} WHERE id = ${id}`;

  if (act === 'examples' || act === 'examples-clear') {
    if (!isSA(u)) throw new HttpError(403, 'Only the Super Admin can do that.');
    const ex = (await q`SELECT id FROM wp_weeks WHERE example`).map((r) => r.id);
    if (ex.length) { await q`DELETE FROM wp_comments WHERE week_id = ANY(${ex})`; await q`DELETE FROM wp_log WHERE week_id = ANY(${ex})`; await q`DELETE FROM wp_visits WHERE week_id = ANY(${ex})`; await q`DELETE FROM wp_weeks WHERE id = ANY(${ex})`; }
    if (act === 'examples-clear') return res.json({ ok: true, removed: ex.length });
    return res.json({ ok: true, ...(await makeExamples(q, u)) });
  }
  if (act === 'formkey') { if (!isSA(u)) throw new HttpError(403, 'Only the Super Admin can do that.'); return res.json({ ok: true, key: await formKey(q, true) }); }
  if (act === 'assign') {
    if (!isSA(u)) throw new HttpError(403, 'Only the Super Admin can do that.');
    const m = String(b.manager || ''), reps = (Array.isArray(b.reps) ? b.reps : []).map(String).slice(0, 200);
    const mu = (await q`SELECT role FROM users WHERE id = ${m}`)[0]; if (!mu || mu.role !== 'district_manager') throw new HttpError(400, 'Pick a district manager.');
    await q`DELETE FROM wp_managers WHERE manager_id = ${m}`;
    for (const r of reps) await q`INSERT INTO wp_managers (manager_id, rep_id) VALUES (${m}, ${r}) ON CONFLICT DO NOTHING`;
    return res.json({ ok: true });
  }
  if (act === 'link') {
    if (!isSA(u)) throw new HttpError(403, 'Only the Super Admin can do that.');
    const id = String(b.user || ''), name = txt(b.odooName, 120); if (!id) throw new HttpError(400, 'Pick a person.');
    await q`INSERT INTO track_links (user_id, odoo_name) VALUES (${id}, ${name}) ON CONFLICT (user_id) DO UPDATE SET odoo_name = EXCLUDED.odoo_name`;
    custCache.clear(); return res.json({ ok: true });
  }
  if (act === 'add') {
    const owner = String(b.user || u.id), week = String(b.week || ''), day = String(b.day || '');
    if (!isSat(week) || !isDay(day) || day < week || day > addD(week, 6) || new Date(day + 'T00:00:00Z').getUTCDay() === 5) throw new HttpError(400, 'Pick a working day of that week.');
    const r = await rights(q, u, owner); if (!r.own && !r.manager) throw new HttpError(403, 'You cannot change this plan.');
    const w = await weekRow(q, owner, week, true); if (!canEdit(r, w)) throw new HttpError(403, w.status === 'approved' ? 'This week is approved. Ask your district manager to change it.' : 'You cannot change this plan.');
    const p = b.customer || {}, partner = txt(p.name, 160); if (!partner) throw new HttpError(400, 'Pick a customer.');
    const f = fields(b);
    const row = (await q`INSERT INTO wp_visits (week_id, user_id, day, partner_id, partner, city, zone, cls, objective, exp_order, exp_collect, products, note, created_by, updated_by, created_at, updated_at) VALUES (${w.id}, ${owner}, ${day}, ${Number(p.id) || null}, ${partner}, ${txt(p.city, 80)}, ${txt(b.area, 80) || txt(p.zone, 80) || txt(p.city, 80)}, ${txt(p.cls, 4)}, ${f.objective}, ${f.expOrder}, ${f.expCollect}, ${f.products}, ${f.note}, ${u.id}, ${u.id}, ${now}, ${now}) RETURNING *`)[0];
    if (w.status !== 'draft' || !r.own) await logIt(q, w.id, u, `${who(u.id)} added a visit to ${partner} on ${wDay(day)}`);
    await touchWeek(w.id); return res.json({ ok: true, visit: mapVisit(row) });
  }
  if (act === 'update' || act === 'delete' || act === 'join') {
    const v = await loadVisit(b.id), r = await rights(q, u, v.owner);
    if (act === 'join') {
      if (!r.manager || u.role === 'ceo') throw new HttpError(403, 'Only their district manager can join a visit.');
      const on = !!b.on; await q`UPDATE wp_visits SET joint_id = ${on ? u.id : null}, updated_at = ${now} WHERE id = ${v.id}`;
      await logIt(q, v.week_id, u, `${who(u.id)} ${on ? 'will join' : 'will no longer join'} the visit to ${v.partner} on ${wDay(ymd(v.day))}`);
      return res.json({ ok: true });
    }
    if (!canEdit(r, v)) throw new HttpError(403, v.status === 'approved' ? 'This week is approved. Ask your district manager to change it.' : 'You cannot change this plan.');
    const was = mapVisit(v);
    if (act === 'delete') {
      await q`DELETE FROM wp_comments WHERE visit_id = ${v.id}`; await q`DELETE FROM wp_visits WHERE id = ${v.id}`;
      if (v.status !== 'draft' || !r.own) await logIt(q, v.week_id, u, `${who(u.id)} removed the visit to ${v.partner} on ${wDay(was.day)}`);
      await touchWeek(v.week_id); return res.json({ ok: true });
    }
    const day = b.day !== undefined ? String(b.day) : was.day, wk = ymd(v.week);
    if (!isDay(day) || day < wk || day > addD(wk, 6) || new Date(day + 'T00:00:00Z').getUTCDay() === 5) throw new HttpError(400, 'Pick a working day of that week.');
    const f = fields({ ...was, ...b });
    const zone = b.area !== undefined ? txt(b.area, 80) : was.zone;
    await q`UPDATE wp_visits SET day = ${day}, zone = ${zone}, objective = ${f.objective}, exp_order = ${f.expOrder}, exp_collect = ${f.expCollect}, products = ${f.products}, note = ${f.note}, updated_by = ${u.id}, updated_at = ${now} WHERE id = ${v.id}`;
    if (v.status !== 'draft' || !r.own) {
      const ch = []; if (day !== was.day) ch.push(`moved it from ${wDay(was.day)} to ${wDay(day)}`); if (f.expOrder !== was.expOrder) ch.push(`expected order ${was.expOrder} → ${f.expOrder}`); if (f.expCollect !== was.expCollect) ch.push(`expected cash ${was.expCollect} → ${f.expCollect}`); if (f.objective !== was.objective) ch.push('changed the goal'); if (zone !== was.zone) ch.push(`area ${was.zone || '–'} → ${zone || '–'}`); if (f.products !== was.products) ch.push('changed the products'); if (f.note !== was.note) ch.push('changed the note');
      if (ch.length) await logIt(q, v.week_id, u, `${who(u.id)} edited the visit to ${v.partner}: ${ch.join(', ')}`);
    }
    await touchWeek(v.week_id); return res.json({ ok: true });
  }
  if (act === 'result') { // what happened on the visit: open from the day of the visit, also after approval
    const v = await loadVisit(b.id), r = await rights(q, u, v.owner);
    if (!r.own && !(r.manager && u.role !== 'ceo')) throw new HttpError(403, 'You cannot write the result of this visit.');
    if (ymd(v.day) > today()) throw new HttpError(400, 'You can write what happened from the day of the visit.');
    const st = ['done', 'missed', 'moved'].includes(b.status) ? b.status : 'done';
    await q`UPDATE wp_visits SET res_status = ${st}, res_order = ${money(b.order)}, res_cash = ${money(b.cash)}, res_note = ${txt(b.note, 2000)}, res_by = ${u.id}, res_at = ${now} WHERE id = ${v.id}`;
    await logIt(q, v.week_id, u, `${who(u.id)} wrote what happened at ${v.partner} on ${wDay(ymd(v.day))}`);
    return res.json({ ok: true });
  }
  if (act === 'comment') {
    const body = txt(b.body, 1500); if (!body) throw new HttpError(400, 'Write something first.');
    let weekId = Number(b.weekId) || 0, visitId = Number(b.visitId) || 0, owner;
    if (visitId) { const v = await loadVisit(visitId); weekId = Number(v.week_id); owner = v.owner; }
    else { const w = (await q`SELECT * FROM wp_weeks WHERE id = ${weekId}`)[0]; if (!w) throw new HttpError(404, 'That plan is gone.'); owner = w.user_id; }
    const r = await rights(q, u, owner); if (!r.own && !r.manager) throw new HttpError(403, 'You cannot comment on this plan.');
    let day = null;
    if (b.day && !visitId) { const w = (await q`SELECT week FROM wp_weeks WHERE id = ${weekId}`)[0], wk = ymd(w.week), d = String(b.day); if (!isDay(d) || d < wk || d > addD(wk, 6)) throw new HttpError(400, 'Pick a day of that week.'); if (d > today()) throw new HttpError(400, 'You can write the day report from that day.'); day = d; }
    const c = (await q`INSERT INTO wp_comments (week_id, visit_id, user_id, body, at, day) VALUES (${weekId}, ${visitId || null}, ${u.id}, ${body}, ${now}, ${day}) RETURNING id`)[0];
    return res.json({ ok: true, id: Number(c.id) });
  }
  if (['submit', 'approve', 'sendback', 'reopen'].includes(act)) {
    const owner = String(b.user || u.id), week = String(b.week || ''); if (!isSat(week)) throw new HttpError(400, 'Pick a week.');
    const r = await rights(q, u, owner); if (!r.own && !r.manager) throw new HttpError(403, 'You cannot change this plan.');
    const w = await weekRow(q, owner, week, act === 'submit');
    if (!w) throw new HttpError(404, 'There is no plan for that week yet.');
    if (act === 'submit') {
      if (!r.own) throw new HttpError(403, 'Only the person who plans can submit.');
      const [{ n }] = await q`SELECT COUNT(*)::int AS n FROM wp_visits WHERE week_id = ${w.id}`; if (!n) throw new HttpError(400, 'Add at least one visit first.');
      if (w.status === 'approved') throw new HttpError(400, 'This week is already approved.');
      await q`UPDATE wp_weeks SET status = 'submitted', submitted_at = ${now}, updated_at = ${now} WHERE id = ${w.id}`;
      await logIt(q, w.id, u, `${who(u.id)} submitted the plan${now > dueOf(week) ? ' (after the Thursday deadline)' : ''}`);
      return res.json({ ok: true });
    }
    if (!r.manager || u.role === 'ceo') throw new HttpError(403, "Only their district manager or the Super Admin can do that.");
    if (act === 'approve') { await q`UPDATE wp_weeks SET status = 'approved', decided_by = ${u.id}, decided_at = ${now}, updated_at = ${now} WHERE id = ${w.id}`; await logIt(q, w.id, u, `${who(u.id)} approved the plan`); }
    if (act === 'sendback') {
      const body = txt(b.body, 1500); if (!body) throw new HttpError(400, 'Say what should change.');
      await q`UPDATE wp_weeks SET status = 'changes', decided_by = ${u.id}, decided_at = ${now}, updated_at = ${now} WHERE id = ${w.id}`;
      await q`INSERT INTO wp_comments (week_id, user_id, body, at) VALUES (${w.id}, ${u.id}, ${body}, ${now})`;
      await logIt(q, w.id, u, `${who(u.id)} sent the plan back for changes`);
    }
    if (act === 'reopen') { await q`UPDATE wp_weeks SET status = 'submitted', updated_at = ${now} WHERE id = ${w.id}`; await logIt(q, w.id, u, `${who(u.id)} unlocked the plan`); }
    return res.json({ ok: true });
  }
  throw new HttpError(400, 'Unknown action.');
}
