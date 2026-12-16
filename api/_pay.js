/**
 * Pay & KPIs (Odoo tab "pay", Commercial › Pay, Super Admin only): what each salesperson earns this month and this
 * quarter under the Sales plan's pay ladder, in EGP.
 *
 * The rules (the user's, Dec 2026), all editable on the Sales plan page except the salary itself:
 *   achievement = invoiced before VAT (posted invoices minus credit notes) ÷ the person's monthly target
 *   below 60% → 75% of salary · 60% → full salary · 70% → + KPI1 3,000 · 80% → + 1% of the month's invoiced sales
 *   KPI2 3,000 when at least 26 different customers ordered that month, only from 60%
 *   quarter: all three months at 80% or more → 1% of the quarter's invoiced sales
 * Salary: the wage on the person's Odoo contract (hr.contract), unless the Super Admin typed one (table pay_salary).
 * Online orders (Shopify, Noon, Amazon) are left out. Read only on Odoo.
 */
import { db } from './_lib.js';
import { call, sr, nm, nid, fieldsOf } from './_odoo.js';
import { loadPolicy, matchPeople, payAt } from './_policy.js';

const TZ = process.env.DASHBOARD_TZ || 'Africa/Cairo';
const DAY = 86400000;
const n0 = (v) => (typeof v === 'number' && isFinite(v) ? v : Number(v) || 0);
const fmtDay = new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' });
const cairoDay = (utc) => { if (!utc) return ''; const t = Date.parse(String(utc).replace(' ', 'T') + (String(utc).length > 10 ? 'Z' : 'T00:00:00Z')); return isFinite(t) ? fmtDay.format(new Date(t)) : ''; };
const addD = (d, k) => new Date(Date.parse(d + 'T00:00:00Z') + k * DAY).toISOString().slice(0, 10);
const mEnd = (m) => new Date(Date.UTC(+m.slice(0, 4), +m.slice(5, 7), 0)).toISOString().slice(0, 10);
const isFri = (d) => new Date(d + 'T00:00:00Z').getUTCDay() === 5;
const workDays = (a, b) => { let n = 0; for (let d = a; d <= b; d = addD(d, 1)) if (!isFri(d)) n++; return n; };
const norm = (s) => String(s || '').toLowerCase().replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي').replace(/[^\p{L}\p{N} ]/gu, ' ').replace(/\s+/g, ' ').trim();
const SYSTEM = /^(odoobot|__system__|public user|administrator|no salesperson)$/i;

let ready;
function ensure() { if (!ready) { ready = db()`CREATE TABLE IF NOT EXISTS pay_salary (person TEXT PRIMARY KEY, amount NUMERIC NOT NULL, updated_at BIGINT, updated_by TEXT)`; ready.catch(() => { ready = null; }); } return ready; }
export async function savePaySalary(person, amount, by) {
  await ensure(); const p = String(person || '').trim().slice(0, 60); if (!p) throw new Error('Pick a person.');
  const a = Number(amount);
  if (amount === null || amount === '' || !isFinite(a) || a <= 0) await db()`DELETE FROM pay_salary WHERE person = ${p}`;
  else await db()`INSERT INTO pay_salary (person, amount, updated_at, updated_by) VALUES (${p}, ${Math.round(a)}, ${Date.now()}, ${by || ''}) ON CONFLICT (person) DO UPDATE SET amount = EXCLUDED.amount, updated_at = EXCLUDED.updated_at, updated_by = EXCLUDED.updated_by`;
}

/** What one person earns in one month under that month's policy (pure). */
export function earnMonth(pol, { target, invoiced, customers, base }) {
  const K = pol.kpi, pct = target ? (invoiced / target) * 100 : 0, l = payAt(pol, pct);
  const salary = base ? Math.round((base * l.salary) / 100) : 0;
  const kpi1 = l.kpi1 ? K.kpi1 : 0, commission = l.commission ? Math.round((invoiced * K.commission) / 100) : 0;
  const kpi2ok = customers >= K.kpi2Count && pct >= K.kpi2From, kpi2 = kpi2ok ? K.kpi2 : 0;
  return { pct, level: l.from, salaryPct: l.salary, salary, kpi1, commission, kpi2, kpi2ok, total: salary + kpi1 + commission + kpi2, bonus: kpi1 + commission + kpi2 };
}

async function salaries(cfg) {
  const emps = await sr(cfg, 'hr.employee', ['|', ['active', '=', true], ['active', '=', false]], ['name', 'active'], { app: 'Employees', limit: 5000 }).catch(() => []);
  const cf = await fieldsOf(cfg, 'hr.contract').catch(() => null);
  const cons = cf && cf.size ? await sr(cfg, 'hr.contract', [['state', 'in', ['open', 'close', 'draft']]], ['employee_id', 'wage', 'state', 'date_start'].filter((f) => cf.has(f)), { app: 'Employees', limit: 10000 }).catch(() => []) : [];
  const best = new Map(), rank = (x) => (x.state === 'open' ? 2 : x.state === 'close' ? 1 : 0);
  for (const c of cons) { const id = nid(c.employee_id), p = best.get(id); if (!p || rank(c) > rank(p) || (rank(c) === rank(p) && (c.date_start || '') > (p.date_start || ''))) best.set(id, c); }
  return emps.map((e) => ({ id: e.id, name: e.name, wage: Math.round(n0(best.get(e.id) && best.get(e.id).wage)), from: best.get(e.id) ? (best.get(e.id).state === 'open' ? 'Odoo contract' : 'Last Odoo contract') : '' })).filter((e) => e.wage > 0);
}
/** Find a person's employee: the Odoo salesperson name first, then the plan name, whole words. */
function findEmployee(emps, odoo, name) {
  for (const key of [norm(odoo), norm(name)].filter(Boolean)) {
    const exact = emps.filter((e) => norm(e.name) === key); if (exact.length === 1) return exact[0];
    const starts = emps.filter((e) => (` ${norm(e.name)} `).includes(` ${key} `)); if (starts.length === 1) return starts[0];
  }
  return null;
}

export async function buildPay(cfg, pm) {
  await ensure();
  const T = fmtDay.format(new Date()), cur = T.slice(0, 7), m = /^\d{4}-(0[1-9]|1[0-2])$/.test(pm || '') && pm <= cur ? pm : cur;
  const y = +m.slice(0, 4), q = Math.floor((+m.slice(5, 7) - 1) / 3), qMonths = [1, 2, 3].map((k) => `${y}-${String(q * 3 + k).padStart(2, '0')}`);
  const months = qMonths.filter((x) => x <= cur), from = qMonths[0] + '-01', to = [mEnd(months[months.length - 1]), T].sort()[0];
  const notes = [];
  const sof = await fieldsOf(cfg, 'sale.order').catch(() => new Set()), online = sof && sof.has('bless_channel');
  const [orders, invs, emps, typed] = await Promise.all([
    sr(cfg, 'sale.order', [['state', 'in', ['sale', 'done']], ['date_order', '>=', addD(from, -1) + ' 22:00:00'], ['date_order', '<=', to + ' 22:00:00']], ['name', 'user_id', 'partner_id', 'date_order', ...(online ? ['bless_channel'] : [])], { app: 'Sales', limit: 60000 }),
    sr(cfg, 'account.move', [['move_type', 'in', ['out_invoice', 'out_refund']], ['state', '=', 'posted'], ['invoice_date', '>=', from], ['invoice_date', '<=', to]], ['partner_id', 'invoice_date', 'amount_untaxed_signed', 'invoice_origin', 'invoice_user_id'], { app: 'Invoicing', limit: 60000 }),
    salaries(cfg).catch(() => { notes.push('The salaries in Odoo could not be read (Employees app or access), so type them here.'); return []; }),
    db()`SELECT person, amount FROM pay_salary`.catch(() => []),
  ]);
  if (orders.length >= 60000 || invs.length >= 60000) notes.push('Very many orders or invoices: only the first 60,000 were read.');
  // orders before the quarter too, so an invoice for an older order still finds its salesperson
  const byName = new Map(orders.map((o) => [o.name, o]));
  const missing = [...new Set(invs.flatMap((i) => String(i.invoice_origin || '').split(/[,\s]+/)).filter((k) => k && !byName.has(k)))];
  for (let i = 0; i < missing.length; i += 1000) for (const o of await sr(cfg, 'sale.order', [['name', 'in', missing.slice(i, i + 1000)]], ['name', 'user_id', ...(online ? ['bless_channel'] : [])], { limit: 1000 }).catch(() => [])) byName.set(o.name, o);
  const inv = new Map(), cust = new Map(), names = new Set(), add = (map, k, v) => map.set(k, (map.get(k) || 0) + v);
  for (const i of invs) {
    const o = String(i.invoice_origin || '').split(/[,\s]+/).map((k) => byName.get(k)).find(Boolean);
    if (o && o.bless_channel) continue; // online
    const rep = (o && nm(o.user_id)) || nm(i.invoice_user_id); if (!rep || SYSTEM.test(rep)) continue;
    names.add(rep); add(inv, rep + '|' + String(i.invoice_date).slice(0, 7), n0(i.amount_untaxed_signed));
  }
  for (const o of orders) {
    if (o.bless_channel) continue; const rep = nm(o.user_id), d = cairoDay(o.date_order); if (!rep || SYSTEM.test(rep) || !d) continue;
    names.add(rep); const k = rep + '|' + d.slice(0, 7); if (!cust.has(k)) cust.set(k, new Set()); cust.get(k).add(nid(o.partner_id));
  }
  const typedBy = new Map(typed.map((t) => [t.person, Math.round(n0(t.amount))]));
  const pols = {}; for (const mm of qMonths) pols[mm] = (await loadPolicy(mm)).policy;
  const pol = pols[m], salesBy = new Map(); for (const [k, v] of inv) if (k.endsWith('|' + m)) salesBy.set(k.split('|')[0], v);
  const match = matchPeople(pol.people, names, salesBy);
  const wdAll = workDays(cur + '-01', mEnd(cur)), wdDone = workDays(cur + '-01', T), share = wdAll ? wdDone / wdAll : 1;
  const people = pol.people.map((p) => {
    const odoo = match.get(p.name) || p.odoo || '', emp = findEmployee(emps, odoo, p.name), base = typedBy.get(p.name) || (emp ? emp.wage : 0);
    const mrows = qMonths.map((mm) => {
      const pp = (pols[mm].people.find((x) => x.name === p.name)) || { target: 0 };
      const invoiced = Math.round(inv.get(odoo + '|' + mm) || 0), customers = (cust.get(odoo + '|' + mm) || new Set()).size;
      if (mm > cur) return { month: mm, future: true, target: pp.target };
      const now = earnMonth(pols[mm], { target: pp.target, invoiced, customers, base });
      const live = mm === cur;
      const pace = live ? earnMonth(pols[mm], { target: pp.target, invoiced: share ? invoiced / share : invoiced, customers: share ? Math.round(customers / share) : customers, base }) : null;
      return { month: mm, target: pp.target, invoiced, customers, live, now, pace, paceInvoiced: live && share ? Math.round(invoiced / share) : invoiced };
    });
    const qK = pols[qMonths[2]].kpi, done = mrows.filter((r) => !r.future), complete = done.length === 3 && !done.some((r) => r.live && T < mEnd(r.month));
    const all80 = done.length > 0 && done.every((r) => (r.live ? r.pace.pct : r.now.pct) >= qK.quarterAt);
    const qInv = done.reduce((a, r) => a + r.invoiced, 0), qPace = done.reduce((a, r) => a + (r.live ? r.paceInvoiced : r.invoiced), 0) + mrows.filter((r) => r.future).reduce((a, r) => a + r.target * (qK.quarterAt / 100), 0);
    return {
      name: p.name, odoo, channel: p.channel, base, baseFrom: typedBy.get(p.name) ? 'Typed in the Hub' : emp ? `${emp.from}: ${emp.name}` : '', employee: emp ? emp.name : '',
      months: mrows,
      quarter: { complete, all80, invoiced: qInv, bonus: complete && all80 ? Math.round((qInv * qK.quarter) / 100) : 0, possible: !complete && all80 ? Math.round((qPace * qK.quarter) / 100) : 0, at: qK.quarterAt, rate: qK.quarter },
    };
  });
  return {
    month: m, current: cur, quarter: `Q${q + 1} ${y}`, qMonths, today: T, wdAll, wdDone,
    rules: { pay: pol.pay, kpi1: pol.kpi.kpi1, kpi2: pol.kpi.kpi2, kpi2Count: pol.kpi.kpi2Count, kpi2From: pol.kpi.kpi2From, commission: pol.kpi.commission, quarter: pol.kpi.quarter, quarterAt: pol.kpi.quarterAt },
    people, employees: emps.map((e) => ({ name: e.name, wage: e.wage })).sort((a, b) => a.name.localeCompare(b.name)), notes,
  };
}

export function paySections(cfg, ctx, { section }) {
  return [section('pay', 'Pay & KPIs', 'pay', () => buildPay(cfg, ctx.pm))];
}
