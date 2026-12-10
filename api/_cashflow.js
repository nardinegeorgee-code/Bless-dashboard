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

/** Bank, cash and the "outstanding" / in-transit accounts that money passes through. */
export const isMoneySide = (a) => {
  const t = a.account_type || '', n = a.name || '';
  if (t === 'asset_cash') return true;
  if (!t.startsWith('asset')) return false;
  // Cash boxes and banks kept as current assets (codes 1010..., e.g. "Cash box- EGP", "NBE-EGP-..."), suspense,
  // outstanding and in-transit accounts, and cheques received waiting to be cashed.
  return /^1010/.test(String(a.code || '')) || /cash box|cash\b|bank|nbe|aaib|qnb|suspense|outstanding|transit|liquidity transfer|collectors|notes receivable|cheques? received|خزينة|خزنة|بنك|معلق|تحت التحصيل|عهد|عهدة|اوراق قبض|أوراق قبض/i.test(n);
};
/** What a payment was for, from the account on the other side. Order matters: salaries before other costs. */
export function purposeOf(a, dir = 'out') {
  const t = a.account_type || '', n = (a.name || '').toLowerCase();
  if (dir === 'in') return t === 'asset_receivable' ? 'Customers' : /loan|قرض/.test(n) ? 'Loans received' : t === 'equity' || t === 'equity_unaffected' ? 'Owners' : 'Other money in';
  if (t === 'liability_payable' || /notes payable|cheques? (issued|payable)|اوراق دفع|أوراق دفع|شيكات/.test(n)) return 'Suppliers';
  if (t === 'asset_receivable') return 'Refunds to customers';
  if (/salar|wage|payroll|s&w|social insurance|bonus|incentive|commission|kpi|staff|employee|exit dues|end of service|اجور|أجور|مرتب|رواتب|تأمينات|حوافز|مكافآت|نهاية الخدمة/.test(n)) return 'Salaries and staff';
  if (/rent|ايجار|إيجار/.test(n)) return 'Rent';
  if (/loan|interest|قرض|فوائد|فائدة/.test(n)) return 'Loans and interest';
  if (/\btax|vat|ضريب|zakat|زكاة/.test(n)) return 'Taxes';
  if (t === 'asset_fixed' || t === 'asset_non_current') return 'Equipment and assets';
  if (t === 'equity' || t === 'equity_unaffected') return 'Owners';
  if (t.startsWith('expense')) return 'Other costs';
  return 'Other';
}

/** Which group a bank or cash account belongs to on the page. */
export function balType(n) {
  if (/suspense|outstanding|transit|collector|reconcile|معلق|تحت التحصيل/i.test(n)) return 'transit';
  if (/o\/d|overdraft|principal|\bloan|قرض|مكشوف/i.test(n)) return 'od';
  if (/cheque|check|notes receivable|اوراق قبض|أوراق قبض|شيك/i.test(n)) return 'cheques';
  if (/cash|car \d|shop|خزين|خزن|عهد|نقدي/i.test(n)) return 'cash';
  return 'bank';
}
/** Compact the Odoo rows (pure, so it can be tested without Odoo). */
export function compactCash({ moves, pays, outs, ins = [], balances = [], today }) {
  const T = String(today).slice(0, 10), cur = T.slice(0, 7), months = [];
  for (let i = CASH_MONTHS; i >= 0; i--) months.push(addM(cur, -i));
  const P = [], pIdx = new Map(), at = (name) => { if (!pIdx.has(name)) { pIdx.set(name, P.length); P.push(name); } return pIdx.get(name); };
  const R = [], rIdx = new Map(), rep = (name) => { const k = name || ''; if (!rIdx.has(k)) { rIdx.set(k, R.length); R.push(k); } return rIdx.get(k); };
  const TM = [], tIdx = new Map(), team = (name) => { const k = name || ''; if (!tIdx.has(k)) { tIdx.set(k, TM.length); TM.push(k); } return tIdx.get(k); };
  const CR = [], cIdx = new Map(), cre = (name) => { const k = name || ''; if (!cIdx.has(k)) { cIdx.set(k, CR.length); CR.push(k); } return cIdx.get(k); };
  // invoices and credit notes: [partner, 'YYYY-MM-DD' date, due, total (credit notes negative), left (negative for an open credit), name, rep, team, created by, bot (1 = made automatically, e.g. Shopify orders by OdooBot)]
  const inv = moves.filter((m) => m.date).map((m) => [at(m.cust), m.date, m.due || '', r2(m.total), r2(m.left), m.name, rep(m.rep), team(m.team), cre(m.by), m.bot ? 1 : 0]);
  // settlements on customer accounts: [partner, date, amount (money paid back is negative), document, journal, kind (0 bank or cash, 1 other: write-off, netting...)]
  const pay = pays.filter((p) => p.date).map((p) => [at(p.cust), p.date, r2(p.amount), p.name || '', p.journal || '', p.kind ? 1 : 0]);
  // money out and money in through bank and cash, by purpose: [date, amount, purpose, account, paid to, document, paid from, label]
  const L = [], lIdx = new Map(), li = (v) => { const k = v || ''; if (!lIdx.has(k)) { lIdx.set(k, L.length); L.push(k); } return lIdx.get(k); };
  const out = outs.filter((p) => p.date).map((p) => [p.date, r2(p.amount), p.kind, li(p.acc), li(p.who), p.doc || '', li(p.journal), (p.label || '').slice(0, 80)]);
  // money in through bank and cash, same shape as money out: [date, amount, kind, account, from who, document, paid into, label]
  const cin = ins.filter((p) => p.date).map((p) => [p.date, r2(p.amount), p.kind, li(p.acc), li(p.who), p.doc || '', li(p.journal), (p.label || '').slice(0, 80)]);
  return { today: T, months, partners: P, reps: R, teams: TM, creators: CR, inv, pay, out, cin, labels: L, balances: (balances || []).map((b) => [b.name, r2(b.v), b.type]) };
}

export async function buildCash(cfg, today) {
  const T = String(today).slice(0, 10), start = addM(T.slice(0, 7), -CASH_MONTHS) + '-01', notes = [];
  const mf = await fieldsOf(cfg, 'account.move').catch(() => null), has = (f) => !mf || mf.has(f);
  // Salesperson: a field that names the real person wins over the Odoo login that typed the invoice (same rule as the Salespeople tab).
  let meta = {}; try { meta = await call(cfg, 'account.move', 'fields_get', [], { attributes: ['string', 'type', 'relation'] }); } catch (err) { /* invoice_user_id only */ }
  const repFields = Object.entries(meta).filter(([k, f]) => ['many2one', 'char', 'selection'].includes(f.type) && f.relation !== 'crm.team' && k !== 'invoice_user_id' && k !== 'user_id' && /sales\s*-?\s*(person|rep|man|agent)/i.test(String(f.string)) && !/approv|status|state|stage|confirm|check|manag|leader|customer|partner|current/i.test(String(f.string))).map(([k]) => k);
  const moveF = ['name', 'partner_id', 'move_type', 'invoice_date', 'invoice_date_due', 'amount_total_signed', 'amount_residual_signed', 'payment_state', 'invoice_user_id', 'create_uid', ...repFields, ...(has('team_id') ? ['team_id'] : [])];
  // Every invoice in the period, plus older ones that are still not fully paid (they make up what is owed today).
  const moveDom = [['move_type', 'in', ['out_invoice', 'out_refund']], ['state', '=', 'posted'], '|', ['invoice_date', '>=', start], ['payment_state', 'in', ['not_paid', 'partial']]];
  // Money received and paid is read from the customer and supplier account lines, not only from Odoo
  // "payments": most money here is matched straight from bank and cash statements.
  const lineF = ['date', 'partner_id', 'debit', 'credit', 'move_id', 'journal_id'];
  const lineDom = (type, notMoves) => [['account_id.account_type', '=', type], ['parent_state', '=', 'posted'], ['date', '>=', start], ['date', '<=', T], ['move_id.move_type', 'not in', notMoves]];
  const [rm, rr, rpay, journals] = await Promise.all([
    sr(cfg, 'account.move', moveDom, moveF, { app: 'Accounting', limit: 60000 }),
    sr(cfg, 'account.move.line', lineDom('asset_receivable', ['out_invoice', 'out_refund']), lineF, { app: 'Accounting', limit: 100000 }),
    sr(cfg, 'account.move.line', [['journal_id.type', 'in', ['bank', 'cash']], ['parent_state', '=', 'posted'], ['date', '>=', start], ['date', '<=', T]], ['date', 'move_id', 'account_id', 'debit', 'credit', 'partner_id', 'journal_id', 'name'], { app: 'Accounting', limit: 150000 }),
    sr(cfg, 'account.journal', [], ['name', 'type'], { app: 'Accounting', limit: 500 }).catch(() => []),
  ]);
  if (rm.length >= 60000) notes.push('More than 60,000 invoices: only the first 60,000 were read.');
  if (rr.length >= 100000 || rpay.length >= 150000) notes.push('More than 100,000 account lines: only the first 100,000 were read.');
  // Bank and cash journals, plus cheques received (notes receivable), count as money paid.
  const jType = new Map(journals.map((j) => [j.id, j.type])), isCash = (l) => ['bank', 'cash'].includes(jType.get(nid(l.journal_id))) || /notes? receivable|cheque|check|شيك|اوراق قبض|أوراق قبض/i.test(nm(l.journal_id));
  // Count a company's branches and contacts under the company.
  const pids = [...new Set([...rm.map((m) => nid(m.partner_id)), ...rr.map((p) => nid(p.partner_id))].filter(Boolean))], part = new Map();
  for (let i = 0; i < pids.length; i += 500) {
    try { for (const g of await call(cfg, 'res.partner', 'read', [pids.slice(i, i + 500), ['commercial_partner_id']])) part.set(g.id, nm(g.commercial_partner_id)); } catch (err) { break; }
  }
  const who = (v) => part.get(nid(v)) || nm(v) || 'Unknown';
  const val = (m, f) => { const v = m[f]; return Array.isArray(v) ? nm(v) : typeof v === 'string' ? v.trim() : ''; };
  const filled = Object.fromEntries(repFields.map((f) => [f, rm.filter((m) => val(m, f)).length])), order = [...repFields].sort((a2, b2) => filled[b2] - filled[a2]);
  const repOf = (m) => { for (const f of order) if (val(m, f)) return val(m, f); const u = nm(m.invoice_user_id); return /shared|desk|admin|odoobot/i.test(u) ? '' : u; };
  // Shopify orders: the Shopify connector puts them in the Shopify sales team (created under Administrator).
  // Anything else made by OdooBot / the system user that is not a Noon or Amazon order counts too.
  const BOT = /odoo\s*bot|__system__|^system$|public user|shopify/i;
  const moves = rm.map((m) => { const by = nm(m.create_uid) || nm(m.invoice_user_id) || ''; return { cust: who(m.partner_id), date: m.invoice_date || '', due: m.invoice_date_due || '', total: n0(m.amount_total_signed), left: n0(m.amount_residual_signed), name: m.name, rep: repOf(m), team: nm(m.team_id), by, bot: /shopify/i.test(nm(m.team_id)) || ((BOT.test(by) || BOT.test(nm(m.invoice_user_id))) && !/noon|amazon|jumia|نون|امازون|أمازون/i.test(who(m.partner_id) + ' ' + nm(m.team_id))) }; });
  const pays = [], outs = [], ins = [], otherAcc = new Map();
  for (const l of rr) {
    const v = n0(l.credit) - n0(l.debit); if (!v) continue;
    const cash = isCash(l);
    pays.push({ cust: who(l.partner_id), date: l.date, amount: v, name: nm(l.move_id), journal: nm(l.journal_id), kind: cash ? 0 : 1 });
  }
  // Every move in a bank or cash journal: the money side is the bank / cash / outstanding accounts, and what the
  // other lines are booked against says what the money was for. Moves with only money-side lines are transfers
  // between our own accounts (or a statement line matched to an earlier payment) and are skipped.
  const accIds = [...new Set(rpay.map((l) => nid(l.account_id)).filter(Boolean))], acc = new Map();
  for (let i = 0; i < accIds.length; i += 500) {
    try { for (const a of await call(cfg, 'account.account', 'read', [accIds.slice(i, i + 500), ['code', 'name', 'account_type']])) acc.set(a.id, a); } catch (err) { notes.push('Account types could not be read, so cash out is not split by purpose.'); break; }
  }
  const byMove = new Map(); for (const l of rpay) { const k = nid(l.move_id), a = byMove.get(k) || []; a.push(l); byMove.set(k, a); }
  for (const lines of byMove.values()) {
    const sides = lines.map((l) => { const a = acc.get(nid(l.account_id)) || { name: nm(l.account_id), account_type: '' }; return { l, a, money: isMoneySide(a) }; });
    const net = sides.filter((x) => x.money).reduce((t, x) => t + n0(x.l.debit) - n0(x.l.credit), 0), other = sides.filter((x) => !x.money);
    if (Math.abs(net) < 0.005 || !other.length) continue;
    const date = lines[0].date, dir = net < 0 ? 'out' : 'in', moneyLine = sides.find((x) => x.money), jName = nm((moneyLine || sides[0]).l.journal_id), doc = nm(lines[0].move_id);
    // share the money by the counterpart lines on the matching side (debits for money out, credits for money in)
    const parts = other.map((x) => ({ acc: x.a, who: x.l.partner_id ? who(x.l.partner_id) : '', label: x.l.name || '', kind: purposeOf(x.a, dir), v: dir === 'out' ? n0(x.l.debit) - n0(x.l.credit) : n0(x.l.credit) - n0(x.l.debit) })).filter((x) => x.v > 0);
    const tot = parts.reduce((t, x) => t + x.v, 0); if (!tot) continue;
    for (const x of parts) {
      const amount = (Math.abs(net) * x.v) / tot;
      (dir === 'out' ? outs : ins).push({ date, amount, kind: x.kind, acc: ((x.acc.code ? x.acc.code + ' ' : '') + (x.acc.name || '')).trim(), who: x.who, label: x.label, doc, journal: jName });
      if (x.kind === 'Other' || x.kind === 'Other money in') { const k = dir + '|' + (x.acc.code || '') + ' ' + (x.acc.name || '') + ' [' + (x.acc.account_type || '?') + ']'; otherAcc.set(k, (otherAcc.get(k) || 0) + amount); }
    }
  }
  // what is in each bank, cash box and in-transit account today
  let balances = [];
  try {
    const accs = (await sr(cfg, 'account.account', [], ['code', 'name', 'account_type'], { app: 'Accounting', limit: 5000 })).filter(isMoneySide);
    if (accs.length) {
      const dom = [['account_id', 'in', accs.map((a) => a.id)], ['parent_state', '=', 'posted'], ['date', '<=', T]];
      // Odoo 19 has formatted_read_group; older versions read_group
      let g;
      try { g = (await call(cfg, 'account.move.line', 'formatted_read_group', [dom], { groupby: ['account_id'], aggregates: ['balance:sum'] })).map((x) => ({ account_id: x.account_id, balance: x['balance:sum'] ?? x.balance })); }
      catch (err) { g = await call(cfg, 'account.move.line', 'read_group', [dom, ['balance:sum'], ['account_id']]); }
      const byId = new Map(accs.map((a) => [a.id, a]));
      balances = g.map((x) => { const a = byId.get(nid(x.account_id)) || {}, n = String(a.name || nm(x.account_id)); return { name: ((a.code ? a.code + ' ' : '') + n).trim(), v: n0(x.balance), type: balType(n) }; }).filter((b) => Math.abs(b.v) >= 0.5).sort((a, b) => b.v - a.v);
    }
  } catch (err) { notes.push('Bank and cash balances could not be read: ' + String(err.message || err).slice(0, 120)); }
  // the accounts behind 'Other', biggest first, so they can be checked and named
  const others = [...otherAcc.entries()].sort((a, b) => b[1] - a[1]).slice(0, 25).map(([k, v]) => { const [dir, acc] = k.split('|'); return { dir, acc, v: r2(v) }; });
  return { raw: compactCash({ moves, pays, outs, ins, balances, today: T }), others, notes };
}

export function cashSections(cfg, ctx, { section }) {
  return [section('cash', 'Cash flow', 'cash', () => buildCash(cfg, ctx.today))];
}
