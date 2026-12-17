/**
 * Marketing plan (route "mkt" in the Hub): one plan per year, written by the Super Admin, read by the CEO.
 * Routed through /api/data?mk=... (the Hobby plan has no free function slots).
 *
 *   GET  ?mk=get&year=2027                         -> { year, plan, years, at, by }
 *   POST ?mk=1  { action: 'year',    year, data, at }        year theme, goals, budget
 *               { action: 'quarter', year, q: 1..4, data, at }
 *               { action: 'month',   year, m: 1..12, data, at }
 *               { action: 'settings', year, data, at }       sections (rows), budget categories, extra month fields
 *               { action: 'import', year, data, sample } fill an empty year with a whole plan (e.g. a sample; sample=true shows the sample banner)
 *               { action: 'keep', year }                 the sample becomes your plan (flag removed)
 *               { action: 'clear', year }                remove a sample plan (only while it is still a sample)
 *               { action: 'copy',    year, from }            start a year from another year's plan (structure only)
 *
 * `at` is the updated time of that part when the editor opened it; a newer save in between is refused so one
 * tab never overwrites another. Every text is trimmed and capped; lists are capped; statuses are whitelisted.
 */
import { db, getUser, HttpError } from './_lib.js';

export const SECTIONS = ['activations', 'branding', 'facelift', 'content', 'offers'];
const SEC_KEY = /^c_[a-z0-9]{1,12}$/, CAT_KEY = /^[a-z][a-z0-9_]{0,15}$/, FIELD_KEY = /^f_[a-z0-9]{1,12}$/;

/** What the plan is made of: its sections (rows of items), budget categories and extra month fields. Editable by the Super Admin. */
export const DEFAULT_SETTINGS = {
  sections: [
    { k: 'activations', label: 'Activations', hint: 'Events, in-store days, sampling, pop-ups, influencer meetups, collaborations' },
    { k: 'branding', label: 'Branding', hint: 'Brand look, campaigns, identity, partnerships, PR' },
    { k: 'facelift', label: 'Facelift', hint: 'Packaging, shelf and POSM refresh, store and website facelifts' },
    { k: 'content', label: 'Content', hint: 'Shoots, reels, posts, UGC, blogs, the content calendar' },
    { k: 'offers', label: 'Offers & promotions', hint: 'Bundles, discounts, gifts with purchase, trade deals' },
  ],
  cats: [
    { k: 'media', label: 'Paid media & ads' }, { k: 'production', label: 'Production & shoots' }, { k: 'events', label: 'Events & activations' },
    { k: 'influencers', label: 'Influencers & PR' }, { k: 'posm', label: 'POSM, print & facelift' }, { k: 'samples', label: 'Samples & gifts' },
    { k: 'trade', label: 'Trade deals & discounts' }, { k: 'agency', label: 'Agency & freelancers' }, { k: 'other', label: 'Other' },
  ],
  fields: [],
};

export function cleanSettings(d) {
  d = d && typeof d === 'object' ? d : {};
  const seen = new Set(), uniq = (k) => (seen.has(k) ? false : (seen.add(k), true));
  const sections = (Array.isArray(d.sections) ? d.sections : []).map((x) => ({ k: String(x && x.k || ''), label: txt(x && x.label, 60), hint: txt(x && x.hint, 200), hidden: !!(x && x.hidden) }))
    .filter((x) => (SECTIONS.includes(x.k) || SEC_KEY.test(x.k)) && uniq(x.k)).slice(0, 30);
  for (const k of SECTIONS) if (!sections.some((x) => x.k === k)) { const dft = DEFAULT_SETTINGS.sections.find((x) => x.k === k); sections.push({ ...dft, hidden: true }); } // built-in rows can be hidden, never lost
  for (const x of sections) if (!x.label) x.label = (DEFAULT_SETTINGS.sections.find((y) => y.k === x.k) || {}).label || 'Section';
  seen.clear();
  const cats = (Array.isArray(d.cats) ? d.cats : []).map((x) => ({ k: String(x && x.k || ''), label: txt(x && x.label, 60) })).filter((x) => CAT_KEY.test(x.k) && x.label && uniq(x.k)).slice(0, 30);
  seen.clear();
  const fields = (Array.isArray(d.fields) ? d.fields : []).map((x) => ({ k: String(x && x.k || ''), label: txt(x && x.label, 60), long: !!(x && x.long) })).filter((x) => FIELD_KEY.test(x.k) && x.label && uniq(x.k)).slice(0, 20);
  return { sections, cats, fields };
}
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
/** Hero products: a list (several allowed). Older plans have one `hero` text; both are kept in step (hero = the list joined). */
export function cleanHeroes(d) {
  const raw = Array.isArray(d.heroes) && d.heroes.length ? d.heroes : d.hero ? [d.hero] : [];
  const seen = new Set();
  return raw.map((x) => txt(x, 160)).filter((x) => x && !seen.has(x.toLowerCase()) && seen.add(x.toLowerCase())).slice(0, 12);
}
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
    cat: CAT_KEY.test(String(x.cat || '')) ? String(x.cat) : '', // budget category
    where: txt(x.where, 120), // channel, place or platform
    link: /^https?:\/\/\S+$/i.test(String(x.link || '').trim()) ? String(x.link).trim().slice(0, 500) : '', // brief, design or post
  };
}
const list = (a, f, keep, max = 40) => (Array.isArray(a) ? a : []).map(f).filter(keep).slice(0, max);
const hasText = (x) => !!(x.t || x.d), hasName = (x) => !!x.name;
const kpi = (x) => { x = x && typeof x === 'object' ? x : {}; return { name: txt(x.name, 120), target: txt(x.target, 40), actual: txt(x.actual, 40) }; };

export function cleanMonth(d) {
  d = d && typeof d === 'object' ? d : {};
  const heroes = cleanHeroes(d);
  const out = { idea: txt(d.idea, 200), why: txt(d.why, 1500), heroes, hero: heroes.join(', ').slice(0, 600), heroWhy: txt(d.heroWhy, 600), occasion: txt(d.occasion, 160) };
  for (const s of SECTIONS) out[s] = list(d[s], cleanItem, hasText);
  for (const s of Object.keys(d).filter((k) => SEC_KEY.test(k)).slice(0, 25)) { const l = list(d[s], cleanItem, hasText); if (l.length) out[s] = l; } // sections the Super Admin added
  out.alloc = {}; // budget per category: { plan, actual } typed by hand (else the items add up)
  for (const [k, v] of Object.entries(d.alloc && typeof d.alloc === 'object' ? d.alloc : {}).slice(0, 30)) { if (!CAT_KEY.test(k) && k !== '_none') continue; const a = { plan: money(v && v.plan), actual: money(v && v.actual) }; if (a.plan || a.actual) out.alloc[k] = a; }
  out.fields = {};
  for (const [k, v] of Object.entries(d.fields && typeof d.fields === 'object' ? d.fields : {}).slice(0, 25)) { if (FIELD_KEY.test(k) && txt(v, 2000)) out.fields[k] = txt(v, 2000); }
  out.budget = money(d.budget); // planned budget for the month (items add up separately)
  out.actual = money(d.actual); // actual spend when it is known as one number
  out.kpis = list(d.kpis, kpi, hasName, 15);
  out.results = txt(d.results, 2000); // what happened / lessons
  out.notes = txt(d.notes, 2000);
  return out;
}
export function cleanQuarter(d) {
  d = d && typeof d === 'object' ? d : {};
  const heroes = cleanHeroes(d);
  return { theme: txt(d.theme, 200), objective: txt(d.objective, 1500), heroes, hero: heroes.join(', ').slice(0, 600), budget: money(d.budget), kpis: list(d.kpis, kpi, hasName, 15), notes: txt(d.notes, 2000) };
}
export function cleanYear(d) {
  d = d && typeof d === 'object' ? d : {};
  return { theme: txt(d.theme, 200), goals: txt(d.goals, 2000), budget: money(d.budget) };
}
export const emptyPlan = () => ({ year: {}, quarters: {}, months: {} });

/** Apply one part to a plan (pure). Returns the new plan; throws when the part changed since `at`. */
export function applyPart(plan, part, key, data, at, now, by) {
  const p = plan && typeof plan === 'object' ? { year: plan.year || {}, quarters: { ...(plan.quarters || {}) }, months: { ...(plan.months || {}) } } : emptyPlan();
  if (plan && plan.settings) p.settings = plan.settings;
  if (plan && plan.sample) p.sample = true;
  const cur = part === 'settings' ? p.settings : part === 'year' ? p.year : part === 'quarter' ? p.quarters[key] : p.months[key];
  if (cur && cur.at && at !== undefined && at !== null && Number(at) < Number(cur.at)) throw new HttpError(409, `This was changed by ${cur.by || 'someone'} after you opened it. Reload the page to see their version, then make your change again.`);
  const clean = part === 'settings' ? cleanSettings(data) : part === 'year' ? cleanYear(data) : part === 'quarter' ? cleanQuarter(data) : cleanMonth(data);
  const stamped = { ...clean, at: now, by: by || '' };
  if (part === 'settings') p.settings = stamped; else if (part === 'year') p.year = stamped; else if (part === 'quarter') p.quarters[key] = stamped; else p.months[key] = stamped;
  return p;
}

/** A new year from another year's plan: keeps themes, the hero products and the list of items, not dates, status or money. */
export function copyPlan(src, now, by) {
  const p = emptyPlan(), s = src || emptyPlan();
  if (s.settings) p.settings = { ...cleanSettings(s.settings), at: now, by };
  if (s.year) p.year = { ...cleanYear({ theme: s.year.theme, goals: s.year.goals }), at: now, by };
  for (const [k, q] of Object.entries(s.quarters || {})) p.quarters[k] = { ...cleanQuarter({ theme: q.theme, objective: q.objective, hero: q.hero, heroes: q.heroes, kpis: (q.kpis || []).map((x) => ({ name: x.name, target: x.target })) }), at: now, by };
  for (const [k, m] of Object.entries(s.months || {})) {
    const d = { idea: m.idea, why: m.why, hero: m.hero, heroes: m.heroes, heroWhy: m.heroWhy, occasion: m.occasion, fields: m.fields, kpis: (m.kpis || []).map((x) => ({ name: x.name, target: x.target })) };
    d.alloc = Object.fromEntries(Object.entries(m.alloc || {}).map(([k, v]) => [k, { plan: v.plan }]));
    for (const sec of Object.keys(m).filter((k) => SECTIONS.includes(k) || SEC_KEY.test(k))) d[sec] = (m[sec] || []).map((x) => ({ t: x.t, d: x.d, owner: x.owner, status: 'planned', cost: x.cost, cat: x.cat, where: x.where }));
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
  const admin = me.role === 'super_admin', grants = Array.isArray(me.reports) ? me.reports : [];
  // Super Admin and anyone given "Edit the marketing plan" can change it; the CEO and "See the marketing plan" can read it.
  const editor = admin || grants.includes('mkt_edit');
  if (!editor && me.role !== 'ceo' && !grants.includes('mkt')) throw new HttpError(403, 'You do not have access to the marketing plan.');
  await ensure();
  const q = db();

  if (req.method === 'GET') {
    const year = yearOf(req.query.year || new Date().getFullYear());
    const row = await load(year);
    const years = (await q`SELECT year FROM marketing_plan ORDER BY year`).map((r) => r.year);
    // A year without its own setup uses the nearest year that has one (earlier first), else the defaults.
    let settings = row && row.data.settings;
    if (!settings) for (const y of [...years.filter((y) => y < year).reverse(), ...years.filter((y) => y > year)]) { const r2 = await load(y); if (r2 && r2.data.settings) { settings = { ...r2.data.settings, at: 0 }; break; } }
    return res.json({ year, settings: settings || { ...DEFAULT_SETTINGS, at: 0 }, plan: row ? row.data : emptyPlan(), at: row ? Number(row.updated_at) : 0, by: row ? row.updated_by : '', years, canEdit: editor, canCustomize: admin });
  }

  if (!editor) throw new HttpError(403, 'You can read the marketing plan but not change it.');
  if (!admin && (req.body || {}).action === 'settings') throw new HttpError(403, 'Only the Super Admin can customize sections, fields and budget categories.');
  const b = req.body || {}, year = yearOf(b.year), now = Date.now(), by = me.username || '';
  let plan;
  if (b.action === 'import') {
    const have = await load(year);
    if (have && (Object.keys(have.data.months || {}).length || (have.data.year && have.data.year.theme))) throw new HttpError(409, `${year} already has a plan. A plan can only be imported into an empty year.`);
    const s = b.data && typeof b.data === 'object' ? b.data : {};
    plan = { settings: { ...cleanSettings(s.settings || DEFAULT_SETTINGS), at: now, by }, year: { ...cleanYear(s.year), at: now, by }, quarters: {}, months: {} };
    if (b.sample) plan.sample = true;
    for (const [k, q] of Object.entries(s.quarters || {})) if (/^Q[1-4]$/.test(k)) plan.quarters[k] = { ...cleanQuarter(q), at: now, by };
    for (const [k, m] of Object.entries(s.months || {})) if (/^(0[1-9]|1[0-2])$/.test(k)) plan.months[k] = { ...cleanMonth(m), at: now, by };
  } else if (b.action === 'keep' || b.action === 'clear') {
    const have = await load(year);
    if (!have || !have.data.sample) throw new HttpError(409, `${year} is not a sample plan.`);
    if (b.action === 'clear') { await q`DELETE FROM marketing_plan WHERE year = ${year}`; return res.json({ ok: true, year, cleared: true }); }
    plan = { ...have.data }; delete plan.sample;
  } else if (b.action === 'copy') {
    const from = yearOf(b.from), src = await load(from);
    if (!src) throw new HttpError(404, `There is no plan for ${from} to copy.`);
    const have = await load(year);
    if (have && Object.keys(have.data.months || {}).length) throw new HttpError(409, `${year} already has months filled in. Copying would overwrite them.`);
    plan = copyPlan(src.data, now, by);
  } else if (['year', 'quarter', 'month', 'settings'].includes(b.action)) {
    let key = null;
    if (b.action === 'quarter') { const n = Number(b.q); if (![1, 2, 3, 4].includes(n)) throw new HttpError(400, 'Pick a quarter.'); key = 'Q' + n; }
    if (b.action === 'month') { const n = Number(b.m); if (!(n >= 1 && n <= 12 && Number.isInteger(n))) throw new HttpError(400, 'Pick a month.'); key = String(n).padStart(2, '0'); }
    const row = await load(year);
    plan = applyPart(row ? row.data : null, b.action, key, b.data, b.at, now, by);
  } else throw new HttpError(400, 'Unknown action.');
  await q`INSERT INTO marketing_plan (year, data, updated_at, updated_by) VALUES (${year}, ${JSON.stringify(plan)}::jsonb, ${now}, ${by}) ON CONFLICT (year) DO UPDATE SET data = EXCLUDED.data, updated_at = EXCLUDED.updated_at, updated_by = EXCLUDED.updated_by`;
  return res.json({ ok: true, year, plan, at: now, by });
}
