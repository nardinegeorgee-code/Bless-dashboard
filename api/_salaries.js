/**
 * Employees' salaries (Odoo tab "salaries", Super Admin only; api/odoo.js refuses everyone else).
 * For every employee: the salary on their contract (hr.contract) or payslips (hr.payslip) when this Odoo has
 * them, and what was actually paid to them from bank and cash, month by month (the staff payments of the
 * Cash flow tab, matched to the employee by contact or by name in the description).
 * Each source is optional: what is missing is listed in notes.
 */
import { sr, nm, nid, fieldsOf } from './_odoo.js';
import { buildCash } from './_cashflow.js';

const n0 = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : 0);
const r2 = (v) => Math.round(v * 100) / 100;
const norm = (s) => String(s || '').toLowerCase().replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي').replace(/[^\p{L}\p{N} ]/gu, ' ').replace(/\s+/g, ' ').trim();

/** Match staff payments to employees (pure). */
export function matchPay(emps, pays) {
  const byContact = new Map(), byName = [];
  for (const e of emps) { if (e.contact) byContact.set(norm(e.contact), e.id); const n = norm(e.name); if (n.split(' ').length >= 2) byName.push([n, e.id]); }
  byName.sort((a, b) => b[0].length - a[0].length); // longest names first, so "Mohamed Ahmed Ali" wins over "Mohamed Ahmed"
  return pays.map((p) => {
    const w = norm(p.who), l = norm(p.label);
    let id = (w && byContact.get(w)) || null;
    if (!id && w) { const hit = byName.find(([n]) => n === w); if (hit) id = hit[1]; }
    if (!id) { const hit = byName.find(([n]) => (` ${l} `).includes(` ${n} `) || (w && (` ${w} `).includes(` ${n} `))); if (hit) id = hit[1]; }
    return { ...p, emp: id };
  });
}

export async function buildSalaries(cfg, today) {
  const notes = [];
  const ef = await fieldsOf(cfg, 'hr.employee').catch(() => null), has = (f) => !ef || ef.has(f);
  const custom = ef ? [...ef].filter((f) => /^x_/.test(f) && /salar|wage|pay|راتب|مرتب/i.test(f)) : [];
  const empF = ['name', 'department_id', 'job_id', 'active', ...['work_contact_id', 'first_contract_date'].filter(has), ...custom];
  const [emps, contracts, slips, cash] = await Promise.all([
    (async () => {
      // Newer Odoo keeps contract details (wage, contract dates) on hr.version, which the dashboard's login may not
      // be allowed to read; then fall back to the basic employee fields.
      const dom = ['|', ['active', '=', true], ['active', '=', false]];
      for (const f of [empF, ['name', 'department_id', 'job_id', 'active', ...(has('work_contact_id') ? ['work_contact_id'] : [])], ['name', 'department_id', 'job_id', 'active'], ['name', 'active']]) {
        try { return await sr(cfg, 'hr.employee', dom, f, { app: 'Employees', limit: 5000 }); } catch (err) { if (!/access|not allowed|permission/i.test(String(err.message || err))) throw err; notes.push('Some employee details (such as the contract salary) are not open to the dashboard\'s Odoo login, so only the basic details are shown.'); }
      }
      return [];
    })(),
    (async () => {
      const cf = await fieldsOf(cfg, 'hr.contract').catch(() => null); if (!cf || !cf.size) return null;
      return sr(cfg, 'hr.contract', [['state', 'in', ['open', 'close', 'draft']]], ['employee_id', 'wage', 'state', 'date_start', 'date_end', 'name'].filter((f) => cf.has(f)), { app: 'Employees', limit: 10000 });
    })().catch(() => null),
    (async () => {
      const pf = await fieldsOf(cfg, 'hr.payslip').catch(() => null); if (!pf || !pf.size) return null;
      const T = String(today).slice(0, 10), y = Number(T.slice(0, 4)), start = `${y - 1}-${T.slice(5, 7)}-01`;
      return { f: pf, rows: await sr(cfg, 'hr.payslip', [['state', 'in', ['done', 'paid', 'verify']], ['date_from', '>=', start]], ['employee_id', 'date_from', 'date_to', 'state', ...['net_wage', 'gross_wage', 'basic_wage'].filter((f) => pf.has(f))], { app: 'Payroll', limit: 20000 }) };
    })().catch(() => null),
    buildCash(cfg, today),
  ]);
  if (!contracts) notes.push('No contracts in this Odoo (or no access to them), so there is no contract salary.');
  if (!slips) notes.push('No payslips in this Odoo (Payroll is not installed or not used), so salaries come from what was paid.');
  const raw = cash.raw, Lb = raw.labels || [];
  const staffPay = raw.out.filter((r) => r[2] === 'Salaries and staff').map((r) => ({ d: r[0], v: r[1], acc: Lb[r[3]] || '', who: Lb[r[4]] || '', doc: r[5] || '', from: Lb[r[6]] || '', label: r[7] || '' }));
  const E = emps.map((e) => {
    const extra = custom.map((f) => n0(e[f])).find((v) => v > 0) || 0;
    return { id: e.id, name: e.name, dept: nm(e.department_id) || 'No department', job: nm(e.job_id) || '', active: e.active !== false, contact: nm(e.work_contact_id) || nm(e.address_home_id) || '', since: e.first_contract_date || '', custom: extra };
  });
  const cur = new Map();
  for (const c of contracts || []) {
    const id = nid(c.employee_id), prev = cur.get(id), rank = (x) => (x.state === 'open' ? 2 : x.state === 'close' ? 1 : 0);
    if (!prev || rank(c) > rank(prev) || (rank(c) === rank(prev) && (c.date_start || '') > (prev.date_start || ''))) cur.set(id, c);
  }
  const matched = matchPay(E, staffPay);
  const payslips = (slips ? slips.rows : []).map((s) => ({ emp: nid(s.employee_id), m: String(s.date_from || '').slice(0, 7), net: r2(n0(s.net_wage)), gross: r2(n0(s.gross_wage || s.basic_wage)) }));
  const employees = E.map((e) => {
    const c = cur.get(e.id);
    return { ...e, wage: c ? r2(n0(c.wage)) : e.custom ? r2(e.custom) : 0, wageFrom: c ? (c.state === 'open' ? 'Contract' : 'Last contract') : e.custom ? 'Employee record' : '', contractStart: c ? c.date_start || '' : '' };
  });
  return { months: raw.months, today: raw.today, employees, pays: matched.map((p) => [p.emp, p.d, r2(p.v), p.acc, p.who, p.label, p.from, p.doc]), payslips, hasContracts: !!contracts, hasSlips: !!slips, notes: [...new Set([...notes, ...(cash.notes || [])])] };
}

export function salarySections(cfg, ctx, { section }) {
  return [section('salaries', "Employees' salaries", 'salaries', () => buildSalaries(cfg, ctx.today))];
}
