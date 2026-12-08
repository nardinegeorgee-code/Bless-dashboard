/**
 * Cash flow (Odoo tab "cash"): money in and out by month, what is owed and when it falls due, and for every
 * distributor what was invoiced, what they paid and when, and what is left.
 * The server reads Odoo and sends compact lists; the page (src/cashflow.js) works out the time frame,
 * filters, statements and running balances in the browser.
 * Amounts are what customers actually owe and pay, so invoices are counted WITH VAT.
 */
import { call, sr, nm, nid, fieldsOf } from './_odoo.js';

const n0 = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : 0);
const r2 = (v) => Math.round(v * 100) / 100;
const addM = (k, n) => { const [y, m] = k.split('-').map(Number), t = new Date(Date.UTC(y, m - 1 + n, 1)); return t.toISOString().slice(0, 7); };
export const CASH_MONTHS = 12; // full months before the current one

/** Compact the Odoo rows (pure, so it can be tested without Odoo). */
export function compactCash({ moves, pays, outs, today }) {
  const T = String(today).slice(0, 10), cur = T.slice(0, 7), months = [];
  for (let i = CASH_MONTHS; i >= 0; i--) months.push(addM(cur, -i));
  const P = [], pIdx = new Map(), at = (name) => { if (!pIdx.has(name)) { pIdx.set(name, P.length); P.push(name); } return pIdx.get(name); };
  const R = [], rIdx = new Map(), rep = (name) => { const k = name || ''; if (!rIdx.has(k)) { rIdx.set(k, R.length); R.push(k); } return rIdx.get(k); };
  const TM = [], tIdx = new Map(), team = (name) => { const k = name || ''; if (!tIdx.has(k)) { tIdx.set(k, TM.length); TM.push(k); } return tIdx.get(k); };
  // invoices and credit notes: [partner, 'YYYY-MM-DD' date, due, total (credit notes negative), left (negative for an open credit), name, rep, team]
  const inv = moves.filter((m) => m.date).map((m) => [at(m.cust), m.date, m.due || '', r2(m.total), r2(m.left), m.name, rep(m.rep), team(m.team)]);
  // customer payments in: [partner, date, amount (refunds paid back are negative), name, journal]
  const pay = pays.filter((p) => p.date).map((p) => [at(p.cust), p.date, r2(p.amount), p.name || '', p.journal || '']);
  // money out: [date, amount, kind ('supplier' | 'customer refund' | 'other')]
  const out = outs.filter((p) => p.date).map((p) => [p.date, r2(p.amount), p.kind]);
  return { today: T, months, partners: P, reps: R, teams: TM, inv, pay, out };
}

export async function buildCash(cfg, today) {
  const T = String(today).slice(0, 10), start = addM(T.slice(0, 7), -CASH_MONTHS) + '-01', notes = [];
  const mf = await fieldsOf(cfg, 'account.move').catch(() => null), has = (f) => !mf || mf.has(f);
  const pf = await fieldsOf(cfg, 'account.payment').catch(() => null), hasP = (f) => !pf || pf.has(f);
  const moveF = ['name', 'partner_id', 'move_type', 'invoice_date', 'invoice_date_due', 'amount_total_signed', 'amount_residual_signed', 'payment_state', 'invoice_user_id', ...(has('team_id') ? ['team_id'] : [])];
  // Every invoice in the period, plus older ones that are still not fully paid (they make up what is owed today).
  const moveDom = [['move_type', 'in', ['out_invoice', 'out_refund']], ['state', '=', 'posted'], '|', ['invoice_date', '>=', start], ['payment_state', 'in', ['not_paid', 'partial']]];
  const payF = ['name', 'partner_id', 'date', 'amount', 'payment_type', 'partner_type', ...(hasP('journal_id') ? ['journal_id'] : [])];
  const payDom = [['state', 'in', ['posted', 'paid']], ['date', '>=', start], ['date', '<=', T]];
  const [rm, rp] = await Promise.all([
    sr(cfg, 'account.move', moveDom, moveF, { app: 'Accounting', limit: 60000 }),
    sr(cfg, 'account.payment', payDom, payF, { app: 'Accounting', limit: 60000 }),
  ]);
  if (rm.length >= 60000) notes.push('More than 60,000 invoices: only the first 60,000 were read.');
  if (rp.length >= 60000) notes.push('More than 60,000 payments: only the first 60,000 were read.');
  // Count a company's branches and contacts under the company.
  const pids = [...new Set([...rm.map((m) => nid(m.partner_id)), ...rp.map((p) => nid(p.partner_id))].filter(Boolean))], part = new Map();
  for (let i = 0; i < pids.length; i += 500) {
    try { for (const g of await call(cfg, 'res.partner', 'read', [pids.slice(i, i + 500), ['commercial_partner_id']])) part.set(g.id, nm(g.commercial_partner_id)); } catch (err) { break; }
  }
  const who = (v) => part.get(nid(v)) || nm(v) || 'Unknown';
  const moves = rm.map((m) => ({ cust: who(m.partner_id), date: m.invoice_date || '', due: m.invoice_date_due || '', total: n0(m.amount_total_signed), left: n0(m.amount_residual_signed), name: m.name, rep: nm(m.invoice_user_id), team: nm(m.team_id) }));
  const pays = [], outs = [];
  for (const p of rp) {
    if (p.partner_type === 'customer') pays.push({ cust: who(p.partner_id), date: p.date, amount: p.payment_type === 'inbound' ? n0(p.amount) : -n0(p.amount), name: p.name, journal: nm(p.journal_id) });
    if (p.payment_type === 'outbound') outs.push({ date: p.date, amount: n0(p.amount), kind: p.partner_type === 'supplier' ? 'supplier' : p.partner_type === 'customer' ? 'customer refund' : 'other' });
  }
  return { raw: compactCash({ moves, pays, outs, today: T }), notes };
}

export function cashSections(cfg, ctx, { section }) {
  return [section('cash', 'Cash flow', 'cash', () => buildCash(cfg, ctx.today))];
}
