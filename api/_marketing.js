/**
 * Marketing plan (route "mkt" in the Hub): one plan per year, written by the Super Admin, read by the CEO.
 * Routed through /api/data?mk=... (the Hobby plan has no free function slots).
 *
 *   GET  ?mk=get&year=2027                         -> { year, plan, years, at, by }
 *   POST ?mk=1  { action: 'year',    year, data, at }        year theme, goals, budget
 *               { action: 'quarter', year, q: 1..4, data, at }
 *               { action: 'month',   year, m: 1..12, data, at }
 *               { action: 'copy',    year, from }            start a year from another year's plan (structure only)
 *
 * `at` is the updated time of that part when the editor opened it; a newer save in between is refused so one
 * tab never overwrites another. Every text is trimmed and capped; lists are capped; statuses are whitelisted.
 */
import { db, getUser, HttpError } from './_lib.js';

export const SECTIONS = ['activations', 'branding', 'facelift', 'content', 'offers'];
export const STATUSES = ['idea', 'planned', 'progress', 'done', 'cancelled'];

let ready;
function ensure() {
  if (!ready) {
    ready = db()`CREATE TABLE IF NOT EXISTS marketing_plan (year INT PRIMARY KEY, data JSONB NOT NULL, updated_at BIGINT, updated_by TEXT)`;
    ready.catch(() => { ready = null; });
  }
  return ready;
}

/* ---------- cleaning (pure) ---------- */
const txt = (v, max = 300) => String(v ?? '').replace(/\r/g, '').trim().slice(0, max);
const money = (v) => { const n = Number(String(v ?? '').replace(/[, ]/g, '')); return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) / 100 : 0; };
const date = (v) => (/^\d{4}-\d{2}-\d{2}$/.test(String(v || '')) ? String(v) : '');

export function cleanItem(x) {
  x = x && typeof x === 'object' ? x : {};
  return {
    t: txt(x.t, 300),
    d: txt(x.d, 1000), // details
    owner: txt(x.owner, 60), // a Hub user id, or a name typed by hand
    status: STATUSES.includes(x.status) ? x.status : 'planned',
    due: date(x.due),
    cost: money(x.cost), // planned cost
    spent: money(x.spent), // actual cost
  };
}
const list = (a, f, keep, max = 40) => (Array.isArray(a) ? a : []).map(f).filter(keep).slice(0, max);
const hasText = (x) => !!(x.t || x.d), hasName = (x) => !!x.name;
const kpi = (x) => { x = x && typeof x === 'object' ? x : {}; return { name: txt(x.name, 120), target: txt(x.target, 40), actual: txt(x.actual, 40) }; };

export function cleanMonth(d) {
  d = d && typeof d === 'object' ? d : {};
  const out = { idea: txt(d.idea, 200), why: txt(d.why, 1500), hero: txt(d.hero, 160), heroWhy: txt(d.heroWhy, 600), occasion: txt(d.occasion, 160) };
  for (const s of SECTIONS) out[s] = list(d[s], cleanItem, hasText);
  out.budget = money(d.budget); // planned budget for the month (items add up separately)
  out.actual = money(d.actual); // actual spend when it is known as one number
  out.kpis = list(d.kpis, kpi, hasName, 15);
  out.results = txt(d.results, 2000); // what happened / lessons
  out.notes = txt(d.notes, 2000);
  return out;
}
export function cleanQuarter(d) {
  d = d && typeof d === 'object' ? d : {};
  return { theme: txt(d.theme, 200), objective: txt(d.objective, 1500), hero: txt(d.hero, 160), budget: money(d.budget), kpis: list(d.kpis, kpi, hasName, 15), notes: txt(d.notes, 2000) };
}
export function cleanYear(d) {
  d = d && typeof d === 'object' ? d : {};
  return { theme: txt(d.theme, 200), goals: txt(d.goals, 2000), budget: money(d.budget) };
}
export const emptyPlan = () => ({ year: {}, quarters: {}, months: {} });

/** Apply one part to a plan (pure). Returns the new plan; throws when the part changed since `at`. */
export function applyPart(plan, part, key, data, at, now, by) {
  const p = plan && typeof plan === 'object' ? { year: plan.year || {}, quarters: { ...(plan.quarters || {}) }, months: { ...(plan.months || {}) } } : emptyPlan();
  const cur = part === 'year' ? p.year : part === 'quarter' ? p.quarters[key] : p.months[key];
  if (cur && cur.at && at !== undefined && at !== null && Number(at) < Number(cur.at)) throw new HttpError(409, `This was changed by ${cur.by || 'someone'} after you opened it. Reload the page to see their version, then make your change again.`);
  const clean = part === 'year' ? cleanYear(data) : part === 'quarter' ? cleanQuarter(data) : cleanMonth(data);
  const stamped = { ...clean, at: now, by: by || '' };
  if (part === 'year') p.year = stamped; else if (part === 'quarter') p.quarters[key] = stamped; else p.months[key] = stamped;
  return p;
}

/** A new year from another year's plan: keeps themes, the hero products and the list of items, not dates, status or money. */
export function copyPlan(src, now, by) {
  const p = emptyPlan(), s = src || emptyPlan();
  if (s.year) p.year = { ...cleanYear({ theme: s.year.theme, goals: s.year.goals }), at: now, by };
  for (const [k, q] of Object.entries(s.quarters || {})) p.quarters[k] = { ...cleanQuarter({ theme: q.theme, objective: q.objective, hero: q.hero, kpis: (q.kpis || []).map((x) => ({ name: x.name, target: x.target })) }), at: now, by };
  for (const [k, m] of Object.entries(s.months || {})) {
    const d = { idea: m.idea, why: m.why, hero: m.hero, heroWhy: m.heroWhy, occasion: m.occasion, kpis: (m.kpis || []).map((x) => ({ name: x.name, target: x.target })) };
    for (const sec of SECTIONS) d[sec] = (m[sec] || []).map((x) => ({ t: x.t, d: x.d, owner: x.owner, status: 'planned', cost: x.cost }));
    p.months[k] = { ...cleanMonth(d), at: now, by };
  }
  return p;
}

const yearOf = (v) => { const y = Number(v); if (!Number.isInteger(y) || y < 2020 || y > 2100) throw new HttpError(400, 'Pick a year.'); return y; };

async function load(year) {
  const r = await db()`SELECT data, updated_at, updated_by FROM marketing_plan WHERE year = ${year}`;
  return r[0] || null;
}

export async function marketingApi(req, res) {
  const me = await getUser(req);
  if (!me) throw new HttpError(401, 'Please sign in again.');
  const admin = me.role === 'super_admin';
  if (!admin && me.role !== 'ceo') throw new HttpError(403, 'The marketing plan is for the Super Admin and the CEO.');
  await ensure();
  const q = db();

  if (req.method === 'GET') {
    const year = yearOf(req.query.year || new Date().getFullYear());
    const row = await load(year);
    const years = (await q`SELECT year FROM marketing_plan ORDER BY year`).map((r) => r.year);
    return res.json({ year, plan: row ? row.data : emptyPlan(), at: row ? Number(row.updated_at) : 0, by: row ? row.updated_by : '', years, canEdit: admin });
  }

  if (!admin) throw new HttpError(403, 'Only the Super Admin can change the marketing plan.');
  const b = req.body || {}, year = yearOf(b.year), now = Date.now(), by = me.username || '';
  let plan;
  if (b.action === 'copy') {
    const from = yearOf(b.from), src = await load(from);
    if (!src) throw new HttpError(404, `There is no plan for ${from} to copy.`);
    const have = await load(year);
    if (have && Object.keys(have.data.months || {}).length) throw new HttpError(409, `${year} already has months filled in. Copying would overwrite them.`);
    plan = copyPlan(src.data, now, by);
  } else if (['year', 'quarter', 'month'].includes(b.action)) {
    let key = null;
    if (b.action === 'quarter') { const n = Number(b.q); if (![1, 2, 3, 4].includes(n)) throw new HttpError(400, 'Pick a quarter.'); key = 'Q' + n; }
    if (b.action === 'month') { const n = Number(b.m); if (!(n >= 1 && n <= 12 && Number.isInteger(n))) throw new HttpError(400, 'Pick a month.'); key = String(n).padStart(2, '0'); }
    const row = await load(year);
    plan = applyPart(row ? row.data : null, b.action, key, b.data, b.at, now, by);
  } else throw new HttpError(400, 'Unknown action.');
  await q`INSERT INTO marketing_plan (year, data, updated_at, updated_by) VALUES (${year}, ${JSON.stringify(plan)}::jsonb, ${now}, ${by}) ON CONFLICT (year) DO UPDATE SET data = EXCLUDED.data, updated_at = EXCLUDED.updated_at, updated_by = EXCLUDED.updated_by`;
  return res.json({ ok: true, year, plan, at: now, by });
}
