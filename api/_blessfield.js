import { call, sr, nm, nid } from './_odoo.js';

/* BLESS field: the sales organisation, visits, customers, delivery, discounts, quality, online and the sales app,
   read from BLESS's Odoo 20 (bless_* modules). Figures follow BLESS's own definitions (BLESS-DATA-MODEL.md § 8):
   Sales = confirmed orders by order month, before VAT, by the order's Salesperson; visits = done, each customer capped
   at what its class asks a month; months and days in Cairo time. Read only. */

const TZ = process.env.DASHBOARD_TZ || 'Africa/Cairo';
const n0 = (v) => (typeof v === 'number' && isFinite(v) ? v : 0);
const pc = (a, b) => (b ? (a / b) * 100 : null);
const DAY = 86400000;
const cairo = (utc) => {
  if (!utc) return '';
  const ms = Date.parse(String(utc).replace(' ', 'T') + (String(utc).length > 10 ? 'Z' : 'T00:00:00Z'));
  return isFinite(ms) ? new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(ms)) : '';
};
const addD = (d, k) => new Date(Date.parse(d + 'T00:00:00Z') + k * DAY).toISOString().slice(0, 10);
const todayC = () => new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
const months = (a, b) => { const out = []; let y = +a.slice(0, 4), m = +a.slice(5, 7); while (`${y}-${String(m).padStart(2, '0')}` <= b.slice(0, 7)) { out.push(`${y}-${String(m).padStart(2, '0')}-01`); m++; if (m > 12) { m = 1; y++; } } return out; };
const ONLINE = /^(SHOP|ECOM)$/i;
const CLS_NEED = { A: 4, B: 2, C: 1 };
const LABEL = {
  outlet: { pharmacy: 'Pharmacy', chain: 'Pharmacy chain', distributor: 'Distributor', beauty: 'Beauty store' },
  cat: { trader: 'Trader', pharmacy: 'Pharmacy', key_account: 'Key account', hyper: 'Hyper market', none: 'No band discount' },
  fail: { closed: 'Shop closed', refused: 'Refused delivery', no_cash: 'No cash', address: 'Wrong address / not found', no_stock: 'Item not in the car', other: 'Other' },
  pay: { cash: 'Cash', visa: 'Visa / card', bank: 'InstaPay', vodafone: 'Vodafone Cash 1', vodafone2: 'Vodafone Cash 2', fawry: 'Fawry', credit: 'Credit (cheque / transfer)', mixed: 'Several methods' },
  run: { draft: 'Scheduled', loaded: 'On the road', done: 'Finished, to settle', settled: 'Settled', cancel: 'Cancelled' },
  role: { rep: 'Sales rep', leader: 'Team leader', manager: 'Sales manager', ceo: 'CEO', driver: 'Driver', driver_manager: 'Drivers manager' },
  shelf: { ARG: 'Argan oil', SHE: 'Shea butter', COC: 'Coconut', VTE: 'Vitamin E', ACT: 'Activator', SG: 'Shower gels', SAT: 'Satin' },
  kind: { visit_in: 'Visit check-in', visit_out: 'Visit check-out', order: 'Order', pin: 'Pin', new_customer: 'New customer', claim: 'Customer taken in', return: 'Return' },
  bonus: { none: 'No bonus', open: 'Not taken yet', products: 'Free products', waiting: 'Credit note waiting for payment', draft: 'Credit note to post', credited: 'Credit note issued' },
  level: { approved: 'In force', pending: 'Waiting for the leader', refused: 'Refused' },
};
const group = (list, key, init, add) => { const m = new Map(); for (const x of list) { const k = key(x); if (k === null || k === undefined) continue; if (!m.has(k)) m.set(k, { name: k, ...init() }); add(m.get(k), x); } return [...m.values()]; };
const money = (k, l, extra = {}) => ({ key: k, label: l, fmt: 'money', ...extra });
const int = (k, l, extra = {}) => ({ key: k, label: l, fmt: 'int', ...extra });
const pct = (k, l) => ({ key: k, label: l, fmt: 'pct' });
const str = (k, l) => ({ key: k, label: l, fmt: 'str' });

/** Is this BLESS's Odoo 20? (the field-sales module is installed) */
export async function isBless(cfg) {
  try { return !!(await call(cfg, 'ir.model', 'search_count', [[['model', '=', 'bless.visit']]])); } catch (e) { return false; }
}

export function blessSections(tab, cfg, ctx, { section, tile }) {
  const { s, e } = ctx, from = addD(s, -1) + ' 00:00:00', to = addD(e, 1) + ' 23:59:59', inP = (d) => d >= s && d <= e;
  const memo = {}, once = (k, fn) => (memo[k] = memo[k] || fn());
  const safe = (p) => p.catch(() => []);
  const channels = () => once('ch', () => safe(sr(cfg, 'bless.sales.channel', [['active', 'in', [true, false]]], ['name', 'code', 'manager_id'], { limit: 50 })));
  const orders = () => once('so', async () => (await sr(cfg, 'sale.order', [['state', 'in', ['sale', 'cancel', 'draft', 'sent']], ['date_order', '>=', from], ['date_order', '<=', to]],
    ['name', 'state', 'date_order', 'partner_id', 'user_id', 'team_id', 'amount_untaxed', 'bless_channel_id', 'bless_sales_manager_id', 'bless_zone_id', 'bless_source', 'bless_state', 'bless_reject_reason', 'bless_cancel_reason', 'bless_cancelled_by', 'bless_order_no_gps', 'bless_offline_at', 'bless_band_id', 'bless_discount_label', 'bless_discount_over', 'bless_discount_manual', 'bless_bonus_earned', 'bless_bonus_used', 'bless_bonus_left', 'bless_bonus_products', 'bless_bonus_credit', 'bless_bonus_status', 'bless_level_reached', 'shopify_gateway_names', 'shopify_order_name', 'commitment_date', 'bless_channel', 'bless_rebate_used'],
    { app: 'Sales', limit: 60000 })).map((o) => ({ ...o, day: cairo(o.date_order) })).filter((o) => inP(o.day)));
  const sold = async () => (await orders()).filter((o) => o.state === 'sale');
  const chCode = async () => { const m = new Map(); for (const c of await channels()) m.set(c.id, c.code || ''); return m; };
  const targets = () => once('tg', () => safe(sr(cfg, 'bless.field.target', [['month', '>=', s.slice(0, 8) + '01'], ['month', '<=', e]], ['user_id', 'month', 'amount', 'visit_target', 'achieved_sales', 'achieved_actual', 'visits_done'], { limit: 2000 })));
  const visits = () => once('vi', async () => (await safe(sr(cfg, 'bless.visit', [['date', '>=', from], ['date', '<=', to]], ['user_id', 'manager_id', 'kind', 'state', 'partner_id', 'zone_id', 'partner_class', 'date', 'outcome', 'reason_id', 'order_id', 'order_amount', 'duration_min', 'flagged', 'gps_suspicious', 'visit_length', 'plan_source', 'by_order', 'met_role', 'collection_amount', 'distance_m'], { limit: 20000 }))).map((v) => ({ ...v, day: cairo(v.date) })).filter((v) => inP(v.day)));
  /** First confirmed order ever per customer (for «new clients»). */
  const firsts = () => once('first', async () => {
    const m = new Map();
    for (const o of await safe(sr(cfg, 'sale.order', [['state', '=', 'sale']], ['partner_id', 'date_order'], { app: 'Sales', limit: 80000, order: 'date_order asc' }))) { const k = nid(o.partner_id); if (k && !m.has(k)) m.set(k, cairo(o.date_order)); }
    return m;
  });
  const rules = () => once('rules', async () => { try { const c = (await call(cfg, 'res.company', 'search_read', [[]], { fields: ['bless_visits_a', 'bless_visits_b', 'bless_visits_c', 'bless_visit_gate_pct'], limit: 1 }))[0] || {}; return { A: c.bless_visits_a || 4, B: c.bless_visits_b || 2, C: c.bless_visits_c || 1, gate: c.bless_visit_gate_pct || 100 }; } catch (e) { return { ...CLS_NEED, gate: 100 }; } });
  const capVisits = (list, R = CLS_NEED) => { // BLESS: each customer counts up to what its class asks a month
    const c = new Map(); let n = 0;
    for (const v of list) { const k = v.day.slice(0, 7) + '|' + nid(v.partner_id), need = R[v.partner_class] || 1, had = c.get(k) || 0; if (had < need) { n++; c.set(k, had + 1); } }
    return n;
  };
  const done = (v) => v.state === 'done';

  /* ---------------- Channels & teams ---------------- */
  if (tab === 'org') return [
    section('org-kpi', `Sales organisation (${ctx.monthLabel})`, 'kpi', async () => {
      const o = await sold(), all = await orders(), code = await chCode(), tg = await targets();
      const total = o.reduce((a, x) => a + n0(x.amount_untaxed), 0), field = o.filter((x) => !ONLINE.test(code.get(nid(x.bless_channel_id)) || '')), app = o.filter((x) => x.bless_source === 'field');
      const tsum = tg.reduce((a, t) => a + n0(t.amount), 0), asum = tg.reduce((a, t) => a + n0(t.achieved_actual), 0), ssum = tg.reduce((a, t) => a + n0(t.achieved_sales), 0);
      const cancelled = all.filter((x) => x.state === 'cancel').reduce((a, x) => a + n0(x.amount_untaxed), 0);
      return { tiles: [
        tile('Sales (all channels)', total, 'money', { sub: o.length + ' confirmed orders, before VAT' }),
        tile('Field & office channels', field.reduce((a, x) => a + n0(x.amount_untaxed), 0), 'money', { sub: Math.round(pc(field.reduce((a, x) => a + n0(x.amount_untaxed), 0), total) || 0) + '% of sales · online left out' }),
        tile('Reps\' targets', tsum, 'money', { sub: tsum ? `sales ${Math.round(pc(ssum, tsum))}% · delivered & invoiced ${Math.round(pc(asum, tsum))}%` : 'no targets for these months' }),
        tile('Orders from the sales app', app.length, 'int', { sub: Math.round(pc(app.length, field.length) || 0) + '% of field & office orders' }),
        tile('Cancelled', cancelled, 'money', { goodDown: true, sub: Math.round(pc(cancelled, total + cancelled) || 0) + '% of sales + cancelled' }),
      ] };
    }),
    section('org-ch', 'By channel', 'table', async () => {
      const o = await sold(), total = o.reduce((a, x) => a + n0(x.amount_untaxed), 0);
      const rows = group(o, (x) => nm(x.bless_channel_id) || 'No channel', () => ({ orders: 0, sales: 0, buyers: new Set(), manager: '' }), (g, x) => { g.orders++; g.sales += n0(x.amount_untaxed); g.buyers.add(nid(x.partner_id)); g.manager = g.manager || nm(x.bless_sales_manager_id); })
        .map((g) => ({ name: g.name, manager: g.manager, orders: g.orders, buyers: g.buyers.size, sales: g.sales, share: pc(g.sales, total), avg: g.orders ? g.sales / g.orders : 0 })).sort((a, b) => b.sales - a.sales);
      return { columns: [str('name', 'Channel'), str('manager', 'Sales manager'), money('sales', 'Sales', { bar: true }), pct('share', 'Share'), int('orders', 'Orders'), int('buyers', 'Customers'), money('avg', 'Average order')], rows, empty: 'No confirmed orders in these dates.' };
    }, 'Count is not value: Shopify brings many small orders, telesales and key accounts few large ones.'),
    section('org-team', 'By sales team', 'table', async () => {
      const o = (await sold()).filter((x) => x.team_id);
      const rows = group(o, (x) => nm(x.team_id), () => ({ orders: 0, sales: 0, reps: new Set(), buyers: new Set(), channel: '' }), (g, x) => { g.orders++; g.sales += n0(x.amount_untaxed); if (x.user_id) g.reps.add(nm(x.user_id)); g.buyers.add(nid(x.partner_id)); g.channel = g.channel || nm(x.bless_channel_id); })
        .map((g) => ({ name: g.name, channel: g.channel, sales: g.sales, orders: g.orders, buyers: g.buyers.size, reps: g.reps.size, avg: g.orders ? g.sales / g.orders : 0 })).sort((a, b) => b.sales - a.sales);
      return { columns: [str('name', 'Team'), str('channel', 'Channel'), money('sales', 'Sales', { bar: true }), int('orders', 'Orders'), int('buyers', 'Customers'), int('reps', 'Reps selling'), money('avg', 'Average order')], rows, initial: 15, empty: 'No orders with a sales team.' };
    }),
    section('org-rep', 'By rep: sales, target and new clients', 'table', async () => {
      const o = (await sold()).filter((x) => x.user_id), tg = await targets(), first = await firsts(), code = await chCode();
      const T = group(tg, (t) => nm(t.user_id), () => ({ target: 0, sales: 0, actual: 0, vt: 0, vd: 0 }), (g, t) => { g.target += n0(t.amount); g.sales += n0(t.achieved_sales); g.actual += n0(t.achieved_actual); g.vt += n0(t.visit_target); g.vd += n0(t.visits_done); });
      const TM = new Map(T.map((t) => [t.name, t]));
      const rows = group(o, (x) => nm(x.user_id), () => ({ orders: 0, sales: 0, buyers: new Set(), news: new Set(), team: '' }), (g, x) => {
        g.orders++; g.sales += n0(x.amount_untaxed); g.buyers.add(nid(x.partner_id)); g.team = g.team || nm(x.team_id);
        if (first.get(nid(x.partner_id)) === x.day && !ONLINE.test(code.get(nid(x.bless_channel_id)) || '')) g.news.add(nid(x.partner_id));
      }).map((g) => { const t = TM.get(g.name); return { name: g.name, team: g.team, sales: g.sales, orders: g.orders, buyers: g.buyers.size, news: g.news.size, target: t ? t.target : null, salesPct: t && t.target ? pc(t.sales, t.target) : null, actualPct: t && t.target ? pc(t.actual, t.target) : null, visits: t && t.vt ? `${t.vd} / ${t.vt}` : '' }; });
      for (const t of T) if (!rows.some((r) => r.name === t.name)) rows.push({ name: t.name, team: '', sales: 0, orders: 0, buyers: 0, news: 0, target: t.target, salesPct: 0, actualPct: 0, visits: t.vt ? `${t.vd} / ${t.vt}` : '' });
      rows.sort((a, b) => b.sales - a.sales);
      return { columns: [str('name', 'Rep'), str('team', 'Team'), money('sales', 'Sales', { bar: true }), money('target', 'Target'), pct('salesPct', 'Sales %'), pct('actualPct', 'Delivered & invoiced %'), int('orders', 'Orders'), int('buyers', 'Customers'), int('news', 'New clients'), str('visits', 'Visits / target')], rows, initial: 20, empty: 'No orders with a salesperson.' };
    }, 'Sales % and Delivered & invoiced % come from BLESS\'s targets in Odoo for the months these dates touch. A new client is a customer whose first confirmed order ever falls in these dates (online channels left out).'),
  ];

  /* ---------------- Visits ---------------- */
  if (tab === 'visits') return [
    section('vi-kpi', `Visits (${ctx.monthLabel})`, 'kpi', async () => {
      const v = await visits(), d = v.filter(done), tg = await targets(), vt = tg.reduce((a, t) => a + n0(t.visit_target), 0), cap = capVisits(d, await rules());
      const timed = d.filter((x) => x.duration_min > 0), ordered = d.filter((x) => x.outcome === 'order');
      return { tiles: [
        tile('Visits made', d.length, 'int', { sub: `${cap} as BLESS counts them${vt ? ` · target ${vt} (${Math.round(pc(cap, vt))}%)` : ''}` }),
        tile('Ended in an order', pc(ordered.length, d.length), 'pct', { sub: `${ordered.length} of ${d.length} visits · ${ordered.reduce((a, x) => a + n0(x.order_amount), 0).toLocaleString('en-US', { maximumFractionDigits: 0 })} EGP` }),
        tile('Average time on site', timed.length ? timed.reduce((a, x) => a + x.duration_min, 0) / timed.length : null, 'num1', { sub: 'minutes · ' + d.filter((x) => x.visit_length === 'quick').length + ' one-point visits' }),
        tile('Still planned', v.filter((x) => x.state === 'planned').length, 'int', { sub: v.filter((x) => x.state === 'in_progress').length + ' in progress now' }),
        tile('Location flagged', d.filter((x) => x.flagged).length, 'int', { goodDown: true, sub: `${Math.round(pc(d.filter((x) => x.flagged).length, d.length) || 0)}% of visits · ${d.filter((x) => x.gps_suspicious).length} suspicious GPS` }),
      ] };
    }),
    section('vi-rep', 'Visits by rep', 'table', async () => {
      const v = await visits(), tg = await targets(), TM = new Map(), R0 = await rules();
      for (const t of tg) { const k = nm(t.user_id); TM.set(k, (TM.get(k) || 0) + n0(t.visit_target)); }
      const rows = group(v, (x) => nm(x.user_id), () => ({ list: [] }), (g, x) => g.list.push(x)).map((g) => {
        const d = g.list.filter(done), timed = d.filter((x) => x.duration_min > 0), cap = capVisits(d, R0), t = TM.get(g.name) || 0;
        return { name: g.name, made: d.length, counted: cap, target: t || null, pctT: t ? pc(cap, t) : null, strike: pc(d.filter((x) => x.outcome === 'order').length, d.length), mins: timed.length ? Math.round(timed.reduce((a, x) => a + x.duration_min, 0) / timed.length) : null, joint: d.filter((x) => x.kind === 'joint').length, flagged: d.filter((x) => x.flagged).length, planned: g.list.filter((x) => x.state === 'planned').length };
      }).sort((a, b) => b.counted - a.counted);
      return { columns: [str('name', 'Rep'), int('counted', 'Counted', { bar: true }), int('target', 'Visit target'), pct('pctT', 'Of target'), int('made', 'Made'), pct('strike', 'Ended in order'), int('mins', 'Avg minutes'), int('joint', 'Joint visits'), int('flagged', 'Flagged'), int('planned', 'Still planned')], rows, empty: 'No visits in these dates.' };
    }, 'Counted = visits as BLESS counts them for targets: each pharmacy up to what its class asks a month (A 4, B 2, C 1). The incentive needs visits at 100% of the visit target.'),
    section('vi-why', 'Why no order', 'table', async () => {
      const d = (await visits()).filter((x) => done(x) && x.outcome === 'no_order');
      const rows = group(d, (x) => nm(x.reason_id) || 'No reason given', () => ({ visits: 0 }), (g) => g.visits++).sort((a, b) => b.visits - a.visits).map((g) => ({ ...g, share: pc(g.visits, d.length) }));
      return { columns: [str('name', 'Reason'), int('visits', 'Visits', { bar: true }), pct('share', 'Share')], rows, empty: 'Every visit ended in an order.' };
    }),
    section('vi-cls', 'Visits by pharmacy class', 'table', async () => {
      const d = (await visits()).filter(done);
      const rows = ['A', 'B', 'C', ''].map((c) => { const l = d.filter((x) => (x.partner_class || '') === c); return { name: c ? `Class ${c} (${CLS_NEED[c]} a month)` : 'No class', visits: l.length, customers: new Set(l.map((x) => nid(x.partner_id))).size, strike: pc(l.filter((x) => x.outcome === 'order').length, l.length) }; }).filter((r) => r.visits);
      return { columns: [str('name', 'Class'), int('visits', 'Visits', { bar: true }), int('customers', 'Pharmacies'), pct('strike', 'Ended in order')], rows, empty: 'No visits.' };
    }),
    section('vi-shelf', 'On the shelf: what reps saw', 'table', async () => {
      const ids = (await visits()).filter(done).map((v) => v.id);
      if (!ids.length) return { columns: [], rows: [], empty: 'No shelf checks.' };
      const sh = await safe(sr(cfg, 'bless.visit.shelf', [['visit_id', 'in', ids]], ['line', 'on_shelf', 'facings', 'stock_qty', 'price'], { limit: 20000 }));
      const rows = group(sh, (x) => LABEL.shelf[x.line] || x.line, () => ({ checks: 0, on: 0, facings: 0, priced: 0, price: 0 }), (g, x) => { g.checks++; if (x.on_shelf) { g.on++; g.facings += n0(x.facings); } if (x.price > 0) { g.priced++; g.price += x.price; } })
        .map((g) => ({ name: g.name, checks: g.checks, onPct: pc(g.on, g.checks), facings: g.on ? Math.round((g.facings / g.on) * 10) / 10 : null, price: g.priced ? g.price / g.priced : null })).sort((a, b) => (b.onPct || 0) - (a.onPct || 0));
      return { columns: [str('name', 'Product line'), pct('onPct', 'On the shelf'), int('checks', 'Checks'), { key: 'facings', label: 'Avg facings', fmt: 'num1' }, money('price', 'Avg shelf price')], rows, empty: 'No shelf checks in these dates.' };
    }),
    section('vi-oos', 'Out of stock at the pharmacies', 'table', async () => {
      const ids = (await visits()).filter(done).map((v) => v.id);
      if (!ids.length) return { columns: [], rows: [], empty: 'Nothing reported.' };
      const rs = await safe(sr(cfg, 'bless.visit', [['id', 'in', ids], ['oos_product_ids', '!=', false]], ['oos_product_ids', 'partner_id'], { limit: 5000 }));
      const cnt = new Map(); for (const r of rs) for (const p of r.oos_product_ids || []) cnt.set(p, (cnt.get(p) || 0) + 1);
      if (!cnt.size) return { columns: [], rows: [], empty: 'No item reported out of stock.' };
      const names = new Map((await safe(call(cfg, 'product.product', 'read', [[...cnt.keys()], ['display_name']], { context: { active_test: false } }))).map((p) => [p.id, p.display_name]));
      const rows = [...cnt].map(([id, n]) => ({ name: names.get(id) || 'Product ' + id, times: n })).sort((a, b) => b.times - a.times);
      return { columns: [str('name', 'Product'), int('times', 'Pharmacies without it', { bar: true })], rows, initial: 15 };
    }, 'Items reps found missing on the shelf: a lost sale at each pharmacy until it is restocked.'),
    section('vi-coach', 'Coaching marks on joint visits', 'table', async () => {
      const ev = await safe(sr(cfg, 'bless.visit.evaluation', [['date', '>=', from], ['date', '<=', to]], ['agent_id', 'manager_id', 'preparation', 'knowledge', 'relationship', 'objections', 'closing', 'score'], { limit: 2000 }));
      const avg = (l, k) => (l.length ? Math.round((l.reduce((a, x) => a + n0(x[k]), 0) / l.length) * 10) / 10 : null);
      const rows = group(ev, (x) => nm(x.agent_id), () => ({ l: [] }), (g, x) => g.l.push(x)).map((g) => ({ name: g.name, n: g.l.length, score: avg(g.l, 'score'), preparation: avg(g.l, 'preparation'), knowledge: avg(g.l, 'knowledge'), relationship: avg(g.l, 'relationship'), objections: avg(g.l, 'objections'), closing: avg(g.l, 'closing') })).sort((a, b) => (b.score || 0) - (a.score || 0));
      const n1 = (k, l) => ({ key: k, label: l, fmt: 'num1' });
      return { columns: [str('name', 'Rep'), n1('score', 'Average (1–5)'), int('n', 'Evaluations'), n1('preparation', 'Preparation'), n1('knowledge', 'Knowledge'), n1('relationship', 'Relationship'), n1('objections', 'Objections'), n1('closing', 'Closing')], rows, empty: 'No joint-visit evaluations in these dates.' };
    }),
  ];

  /* ---------------- Customers & zones ---------------- */
  if (tab === 'customers') return [
    section('cu-kpi', 'Field customers today', 'kpi', async () => {
      const c = await customers(), t = todayC();
      const pinned = c.filter((x) => x.bless_pinned), conf = c.filter((x) => x.bless_pin_confirmed), due = c.filter((x) => x.bless_class && x.bless_next_visit && x.bless_next_visit < t), never = c.filter((x) => x.bless_class && !x.bless_last_visit);
      const first = await firsts(), code = await chCode(), news = new Set((await sold()).filter((o) => first.get(nid(o.partner_id)) === o.day && !ONLINE.test(code.get(nid(o.bless_channel_id)) || '')).map((o) => nid(o.partner_id)));
      return { tiles: [
        tile('Customers in a zone', c.length, 'int', { sub: ['A', 'B', 'C'].map((k) => `${c.filter((x) => x.bless_class === k).length} class ${k}`).join(' · ') }),
        tile('On the map', pc(pinned.length, c.length), 'pct', { sub: `${pinned.length} pinned · ${conf.length} confirmed by a leader` }),
        tile('Visits overdue', due.length, 'int', { goodDown: true, sub: `${never.length} with a class never visited` }),
        tile('New clients', news.size, 'int', { sub: 'first order ever in these dates (online left out)' }),
        tile('May pay later', c.filter((x) => x.bless_credit_ok).length, 'int', { sub: 'credit allowed at delivery' }),
      ] };
    }),
    section('cu-zone', 'By zone', 'table', async () => {
      const c = await customers(), zs = await safe(sr(cfg, 'bless.zone', [], ['name', 'user_id', 'team_id', 'warehouse_id'], { limit: 200 })), o = await sold(), t = todayC();
      const sales = group(o.filter((x) => x.bless_zone_id), (x) => nid(x.bless_zone_id), () => ({ sales: 0, buyers: new Set() }), (g, x) => { g.sales += n0(x.amount_untaxed); g.buyers.add(nid(x.partner_id)); });
      const SM = new Map(sales.map((g) => [g.name, g]));
      const rows = zs.map((z) => { const l = c.filter((x) => nid(x.bless_zone_id) === z.id), g = SM.get(z.id); return { name: z.name, rep: nm(z.user_id), team: nm(z.team_id), car: nm(z.warehouse_id), customers: l.length, pinned: pc(l.filter((x) => x.bless_pinned).length, l.length), due: l.filter((x) => x.bless_class && x.bless_next_visit && x.bless_next_visit < t).length, buyers: g ? g.buyers.size : 0, sales: g ? g.sales : 0 }; }).sort((a, b) => b.sales - a.sales);
      return { columns: [str('name', 'Zone'), str('rep', 'Rep'), str('team', 'Team'), money('sales', 'Sales', { bar: true }), int('customers', 'Customers'), int('buyers', 'Ordered'), pct('pinned', 'Pinned'), int('due', 'Visits overdue'), str('car', 'Usual car')], rows, initial: 30 };
    }),
    section('cu-due', 'Pharmacies waiting longest for a visit', 'table', async () => {
      const c = await customers(), t = todayC();
      const rows = c.filter((x) => x.bless_class && x.bless_next_visit && x.bless_next_visit < t).map((x) => ({ name: x.display_name, zone: nm(x.bless_zone_id), cls: x.bless_class, due: x.bless_next_visit, late: Math.round((Date.parse(t) - Date.parse(x.bless_next_visit)) / DAY), last: x.bless_last_visit ? cairo(x.bless_last_visit) : 'never' })).sort((a, b) => b.late - a.late);
      return { columns: [str('name', 'Customer'), str('zone', 'Zone'), str('cls', 'Class'), int('late', 'Days overdue', { bar: true }), str('last', 'Last visit')], rows, initial: 15, empty: 'No visit is overdue.' };
    }),
    section('cu-type', 'Customers by type and discount category', 'table', async () => {
      const c = await customers(), o = await sold(), S = new Map();
      for (const x of o) S.set(nid(x.partner_id), (S.get(nid(x.partner_id)) || 0) + n0(x.amount_untaxed));
      const rows = group(c, (x) => `${LABEL.outlet[x.bless_outlet_type] || 'Type not set'} · ${LABEL.cat[x.bless_discount_category] || 'no category'}`, () => ({ customers: 0, sales: 0, buyers: 0 }), (g, x) => { g.customers++; const v = S.get(x.id) || 0; g.sales += v; if (v) g.buyers++; }).sort((a, b) => b.sales - a.sales);
      return { columns: [str('name', 'Type · discount category'), money('sales', 'Sales', { bar: true }), int('customers', 'Customers'), int('buyers', 'Ordered')], rows };
    }),
  ];

  /* ---------------- Delivery & cars ---------------- */
  if (tab === 'delivery') return [
    section('dl-kpi', `Delivery (${ctx.monthLabel})`, 'kpi', async () => {
      const r = await runs(), p = await stops();
      const full = p.filter((x) => x.bless_stop_state === 'done').length, failed = p.filter((x) => x.bless_stop_state === 'failed').length, part = p.filter((x) => x.bless_stop_state === 'partial').length;
      const diff = r.filter((x) => x.state === 'settled').reduce((a, x) => a + n0(x.settle_diff), 0);
      return { tiles: [
        tile('Car runs', r.length, 'int', { sub: Object.entries(LABEL.run).map(([k, l]) => [l, r.filter((x) => x.state === k).length]).filter((x) => x[1]).map((x) => `${x[1]} ${x[0].toLowerCase()}`).join(' · ') }),
        tile('Delivered in full', pc(full, p.length), 'pct', { sub: `${full} of ${p.length} deliveries · ${part} partly` }),
        tile('Failed deliveries', failed, 'int', { goodDown: true, sub: Math.round(pc(failed, p.length) || 0) + '% of deliveries' }),
        tile('Collected at the door', p.reduce((a, x) => a + n0(x.bless_collected), 0), 'money', { sub: r.reduce((a, x) => a + n0(x.cash_expected), 0).toLocaleString('en-US', { maximumFractionDigits: 0 }) + ' EGP cash with drivers' }),
        tile('Settlement differences', diff, 'money', { goodDown: true, sub: 'cash received less cash expected, settled runs' }),
      ] };
    }),
    section('dl-runs', 'Runs', 'table', async () => {
      const rows = (await runs()).map((x) => ({ name: x.name, date: x.date, car: nm(x.car_id), driver: x.driver_name || nm(x.driver_id), state: LABEL.run[x.state] || x.state, stops: x.stop_count, done: x.delivered_count, failed: x.failed_count, invoiced: x.amount_invoiced, cash: x.cash_expected, received: x.cash_received, diff: x.state === 'settled' ? x.settle_diff : null })).sort((a, b) => (a.date < b.date ? 1 : -1));
      return { columns: [str('name', 'Run'), str('date', 'Date'), str('car', 'Car'), str('driver', 'Driver'), str('state', 'Status'), int('stops', 'Deliveries'), int('done', 'Made'), int('failed', 'Failed'), money('invoiced', 'Invoiced', { bar: true }), money('cash', 'Cash expected'), money('received', 'Cash received'), money('diff', 'Difference')], rows, initial: 15, empty: 'No runs in these dates.' };
    }),
    section('dl-fail', 'Why deliveries failed', 'table', async () => {
      const f = (await stops()).filter((x) => x.bless_stop_state === 'failed');
      const rows = group(f, (x) => LABEL.fail[x.bless_fail_reason] || 'No reason given', () => ({ n: 0 }), (g) => g.n++).sort((a, b) => b.n - a.n).map((g) => ({ ...g, share: pc(g.n, f.length) }));
      return { columns: [str('name', 'Reason'), int('n', 'Deliveries', { bar: true }), pct('share', 'Share')], rows, empty: 'No failed delivery.' };
    }),
    section('dl-pay', 'How customers paid at the door', 'table', async () => {
      const p = (await stops()).filter((x) => x.bless_collected > 0 || x.bless_pay_method === 'credit'), tot = p.reduce((a, x) => a + n0(x.bless_collected), 0);
      const rows = group(p, (x) => LABEL.pay[x.bless_pay_method] || 'Not recorded', () => ({ n: 0, amount: 0 }), (g, x) => { g.n++; g.amount += n0(x.bless_collected); }).sort((a, b) => b.amount - a.amount).map((g) => ({ ...g, share: pc(g.amount, tot) }));
      return { columns: [str('name', 'Method'), money('amount', 'Collected', { bar: true }), pct('share', 'Share'), int('n', 'Deliveries')], rows, empty: 'Nothing collected in these dates.' };
    }),
    section('dl-pack', 'Waiting at the warehouse now', 'table', async () => {
      const q = await safe(sr(cfg, 'stock.picking', [['bless_pack_state', 'in', ['todo', 'packing', 'packed']], ['state', 'not in', ['done', 'cancel']]], ['name', 'partner_id', 'bless_pack_state', 'scheduled_date', 'bless_packages', 'origin'], { limit: 500, order: 'scheduled_date asc' }));
      const L = { todo: 'Waiting for packing', packing: 'Being packed', packed: 'Ready to dispatch' };
      return { columns: [str('name', 'Delivery'), str('customer', 'Customer'), str('state', 'Packing'), str('when', 'Planned for'), int('cartons', 'Cartons')], rows: q.map((x) => ({ name: x.name + (x.origin ? ' · ' + x.origin : ''), customer: nm(x.partner_id), state: L[x.bless_pack_state] || x.bless_pack_state, when: cairo(x.scheduled_date), cartons: x.bless_packages || null })), initial: 15, empty: 'Nothing waiting: every order is packed and out.' };
    }),
    section('dl-cars', 'Cars and GPS trackers', 'table', async () => {
      const t = await safe(sr(cfg, 'bless.tracker', [['active', '=', true]], ['name', 'plate', 'driver_name', 'spare', 'status', 'speed', 'today_km', 'odometer_km', 'gps_at', 'platform_due', 'battery'], { limit: 100 }));
      const L = { moving: 'Moving', idle: 'Engine on, not moving', parked: 'Parked', offline: 'No signal', no_data: 'No position yet' };
      return { columns: [str('name', 'Car'), str('driver', 'Driver'), str('status', 'Now'), { key: 'km', label: 'Km today', fmt: 'num1', bar: true }, int('odo', 'Odometer (km)'), str('gps', 'Last GPS'), str('due', 'iTrack paid until')], rows: t.map((x) => ({ name: x.name + (x.plate ? ' · ' + x.plate : ''), driver: x.driver_name || (x.spare ? 'Spare car' : ''), status: L[x.status] || x.status || '', km: n0(x.today_km), odo: n0(x.odometer_km), gps: x.gps_at ? String(x.gps_at).slice(0, 16) + ' UTC' : '', due: x.platform_due || '' })), empty: 'No GPS trackers.' };
    }, 'Live positions are on the Live map.'),
  ];

  /* ---------------- Discounts & bonus ---------------- */
  if (tab === 'deals') return [
    section('dd-kpi', `Discounts and bonus (${ctx.monthLabel})`, 'kpi', async () => {
      const o = (await sold()).filter((x) => x.bless_band_id || x.bless_bonus_earned);
      const lv = await levels();
      return { tiles: [
        tile('Orders on a discount band', o.filter((x) => x.bless_band_id).length, 'int', { sub: o.filter((x) => x.bless_discount_over).length + ' above the band (approved by a leader)' }),
        tile('Bonus earned', o.reduce((a, x) => a + n0(x.bless_bonus_earned), 0), 'money', { sub: 'customers\' bonus, before VAT' }),
        tile('Bonus taken', o.reduce((a, x) => a + n0(x.bless_bonus_used), 0), 'money', { sub: `free products ${o.reduce((a, x) => a + n0(x.bless_bonus_products), 0).toLocaleString('en-US', { maximumFractionDigits: 0 })} · credit notes ${o.reduce((a, x) => a + n0(x.bless_bonus_credit), 0).toLocaleString('en-US', { maximumFractionDigits: 0 })}` }),
        tile('Monthly levels this month', lv.length, 'int', { sub: `${lv.filter((x) => x.reached).length} reached · ${lv.filter((x) => x.state === 'pending').length} waiting for approval` }),
      ] };
    }),
    section('dd-band', 'Orders by discount band', 'table', async () => {
      const o = (await sold()).filter((x) => x.bless_band_id), bands = new Map((await safe(sr(cfg, 'bless.discount.band', [['active', 'in', [true, false]]], ['category', 'min_total', 'label', 'bonus_pct'], { limit: 200 }))).map((b) => [b.id, b]));
      const rows = group(o, (x) => nid(x.bless_band_id), () => ({ n: 0, sales: 0, buyers: new Set() }), (g, x) => { g.n++; g.sales += n0(x.amount_untaxed); g.buyers.add(nid(x.partner_id)); }).map((g) => { const b = bands.get(g.name) || {}; return { name: `${LABEL.cat[b.category] || ''} from ${n0(b.min_total).toLocaleString('en-US')} EGP`, label: b.label || '', bonus: b.bonus_pct || null, n: g.n, buyers: g.buyers.size, sales: g.sales }; }).sort((a, b) => b.sales - a.sales);
      return { columns: [str('name', 'Band (order value with VAT)'), str('label', 'Discount'), pct('bonus', 'Bonus'), money('sales', 'Sales after discount', { bar: true }), int('n', 'Orders'), int('buyers', 'Customers')], rows, empty: 'No orders on a band.' };
    }),
    section('dd-level', 'Customers\' monthly levels (this month)', 'table', async () => {
      const lv = await levels();
      return { columns: [str('name', 'Customer'), str('band', 'Level chosen'), str('state', 'Approval'), money('total', 'Month so far (with VAT)', { bar: true }), money('toGo', 'Left to reach'), str('reached', 'Reached')], rows: lv.map((x) => ({ name: nm(x.partner_id), band: nm(x.band_id), state: LABEL.level[x.state] || x.state, total: x.month_total, toGo: x.reached ? 0 : x.to_go, reached: x.reached ? 'Yes: bonus earned' : 'Not yet' })).sort((a, b) => (b.total || 0) - (a.total || 0)), empty: 'No customer chose a level this month.' };
    }, 'A level gives its discount to every order of the month from the day it is chosen; reaching its value earns the bonus.'),
    section('dd-bonus', 'Bonus status of orders', 'table', async () => {
      const o = (await sold()).filter((x) => x.bless_bonus_earned > 0);
      const rows = group(o, (x) => LABEL.bonus[x.bless_bonus_status] || 'Not set', () => ({ n: 0, earned: 0, left: 0 }), (g, x) => { g.n++; g.earned += n0(x.bless_bonus_earned); g.left += n0(x.bless_bonus_left); }).sort((a, b) => b.earned - a.earned);
      return { columns: [str('name', 'Status'), money('earned', 'Bonus earned', { bar: true }), money('left', 'Left for the month'), int('n', 'Orders')], rows, empty: 'No bonus in these dates.' };
    }),
  ];

  /* ---------------- Cancellations, returns and checks ---------------- */
  if (tab === 'quality') return [
    section('qa-kpi', `Cancellations, returns and checks (${ctx.monthLabel})`, 'kpi', async () => {
      const all = await orders(), sale = all.filter((x) => x.state === 'sale'), canc = all.filter((x) => x.state === 'cancel'), rf = await refunds(), sales = sale.reduce((a, x) => a + n0(x.amount_untaxed), 0);
      const app = all.filter((x) => x.bless_source === 'field'), pts = await gps();
      const cv = canc.reduce((a, x) => a + n0(x.amount_untaxed), 0), rv = rf.reduce((a, x) => a + Math.abs(n0(x.amount_untaxed_signed)), 0);
      return { tiles: [
        tile('Cancelled', cv, 'money', { goodDown: true, sub: `${canc.length} orders · ${Math.round(pc(cv, sales + cv) || 0)}% of sales + cancelled` }),
        tile('Returns (credit notes)', rv, 'money', { goodDown: true, sub: `${rf.length} credit notes · ${Math.round(pc(rv, sales) || 0)}% of sales` }),
        tile('App orders rejected', app.filter((x) => x.bless_state === 'rejected').length, 'int', { goodDown: true, sub: `of ${app.length} sent from the app · ${app.filter((x) => x.bless_state === 'submitted').length} waiting for approval` }),
        tile('Orders sent without GPS', app.filter((x) => x.bless_order_no_gps).length, 'int', { goodDown: true, sub: app.filter((x) => x.bless_offline_at).length + ' taken without network' }),
        tile('Suspicious GPS', pts.filter((x) => x.suspicious && x.review !== 'ok').length, 'int', { goodDown: true, sub: `${pts.filter((x) => x.review === 'fake').length} confirmed fake · ${pts.length} points checked` }),
      ] };
    }),
    section('qa-rep', 'By rep', 'table', async () => {
      const all = (await orders()).filter((x) => x.user_id), rf = await refunds(), byOrder = new Map(all.map((o) => [o.name, nm(o.user_id)])), pts = await gps();
      const R = new Map(), g = (n) => { if (!R.has(n)) R.set(n, { name: n, sales: 0, cancelled: 0, cancels: 0, returns: 0, rejected: 0, nogps: 0, susp: 0 }); return R.get(n); };
      for (const o of all) { const r = g(nm(o.user_id)); if (o.state === 'sale') r.sales += n0(o.amount_untaxed); if (o.state === 'cancel') { r.cancelled += n0(o.amount_untaxed); r.cancels++; } if (o.bless_source === 'field' && o.bless_state === 'rejected') r.rejected++; if (o.bless_source === 'field' && o.bless_order_no_gps) r.nogps++; }
      for (const x of rf) { let n = ''; for (const ref of String(x.invoice_origin || '').split(/[,\s]+/)) if (byOrder.has(ref)) { n = byOrder.get(ref); break; } n = n || nm(x.invoice_user_id); if (n) g(n).returns += Math.abs(n0(x.amount_untaxed_signed)); }
      for (const p of pts) if (p.suspicious && p.review !== 'ok') g(nm(p.user_id)).susp++;
      const rows = [...R.values()].map((r) => ({ ...r, cancelPct: pc(r.cancelled, r.sales + r.cancelled), returnPct: pc(r.returns, r.sales) })).filter((r) => r.sales || r.cancelled || r.returns || r.susp).sort((a, b) => b.cancelled + b.returns - a.cancelled - a.returns);
      return { columns: [str('name', 'Rep'), money('cancelled', 'Cancelled', { bar: true }), pct('cancelPct', 'Cancel %'), money('returns', 'Returns'), pct('returnPct', 'Return %'), int('rejected', 'App orders rejected'), int('nogps', 'Sent without GPS'), int('susp', 'Suspicious GPS')], rows, initial: 20 };
    }, 'Returns are posted credit notes, credited to the rep of the order they reverse, as BLESS\'s «الحوافز» counts them.'),
    section('qa-why', 'Cancellation and rejection reasons', 'table', async () => {
      const all = await orders(), l = all.filter((x) => (x.state === 'cancel' && x.bless_cancel_reason) || (x.bless_state === 'rejected' && x.bless_reject_reason));
      const rows = group(l, (x) => (x.bless_state === 'rejected' ? 'Rejected: ' + x.bless_reject_reason : 'Cancelled: ' + x.bless_cancel_reason), () => ({ n: 0, value: 0 }), (g, x) => { g.n++; g.value += n0(x.amount_untaxed); }).sort((a, b) => b.value - a.value);
      return { columns: [str('name', 'Reason'), money('value', 'Value', { bar: true }), int('n', 'Orders')], rows, initial: 15, empty: 'No reasons recorded.' };
    }),
    section('qa-ret', 'Customer returns in progress', 'table', async () => {
      const r = await safe(sr(cfg, 'bless.return', [['submitted_at', '>=', from]], ['name', 'partner_id', 'user_id', 'source', 'resolution', 'state', 'amount_total', 'submitted_at', 'reject_reason'], { limit: 2000 }));
      const S = { submitted: 'Waiting for team leader', approved: 'Approved: driver takes it', custody: 'With the sales rep', in_car: 'In the car', received: 'Received at the warehouse', exchange: 'Replacement on its way', done: 'Completed', rejected: 'Rejected', cancel: 'Cancelled' };
      const R = { same: 'Same item again', other: 'Other items', credit: 'Credit on account', deduct: 'Taken off the delivery invoice' };
      return { columns: [str('name', 'Return'), str('when', 'Sent'), str('customer', 'Customer'), str('rep', 'Rep'), str('state', 'Where it is'), str('res', 'Customer wants'), money('amount', 'Value (before VAT)', { bar: true })], rows: r.map((x) => ({ name: x.name, when: cairo(x.submitted_at), customer: nm(x.partner_id), rep: nm(x.user_id), state: S[x.state] || x.state, res: R[x.resolution] || x.resolution, amount: x.amount_total })), empty: 'No customer return in these dates.' };
    }),
    section('qa-gps', 'Location checks: suspicious GPS', 'table', async () => {
      const p = (await gps()).filter((x) => x.suspicious && x.review !== 'ok');
      return { columns: [str('when', 'When'), str('who', 'Person'), str('kind', 'For'), str('customer', 'Customer'), int('far', 'From the pin (m)'), str('signs', 'Signs'), str('review', 'Checked')], rows: p.map((x) => ({ when: cairo(x.done_at), who: nm(x.user_id), kind: LABEL.kind[x.kind] || x.kind, customer: nm(x.partner_id), far: x.distance || null, signs: String(x.flags || '').replace(/[,_]/g, ' '), review: x.review === 'fake' ? 'Not real' : 'Not checked yet' })), initial: 15, empty: 'No suspicious position. The phones\' GPS looks genuine.' };
    }, 'Positions with signs of a fake GPS app that nobody has checked as real. Check them on the Team Desk in Odoo.'),
  ];

  /* ---------------- Online ---------------- */
  if (tab === 'online') return [
    section('on-kpi', `Online channels (${ctx.monthLabel})`, 'kpi', async () => {
      const o = await sold(), code = await chCode(), isOn = (x) => !!x.bless_channel || ONLINE.test(code.get(nid(x.bless_channel_id)) || ''), on = o.filter(isOn), shop = on.filter((x) => x.bless_channel === 'shopify' || (!x.bless_channel && /SHOP/i.test(code.get(nid(x.bless_channel_id)) || ''))), ecom = on.filter((x) => !shop.includes(x));
      const v = (l) => l.reduce((a, x) => a + n0(x.amount_untaxed), 0), all = v(o);
      return { tiles: [
        tile('Online sales', v(on), 'money', { sub: `${on.length} orders · ${Math.round(pc(v(on), all) || 0)}% of all sales` }),
        tile('Shopify', v(shop), 'money', { sub: `${shop.length} orders · average ${shop.length ? Math.round(v(shop) / shop.length) : 0} EGP` }),
        tile('noon & Amazon', v(ecom), 'money', { sub: `${ecom.length} orders (${ecom.filter((x) => x.bless_channel === 'noon').length} from noon) · average ${ecom.length ? Math.round(v(ecom) / ecom.length) : 0} EGP` }),
        tile('Online customers', new Set(on.map((x) => nid(x.partner_id))).size, 'int', { sub: 'different buyers in these dates' }),
      ] };
    }),
    section('on-day', 'Online orders by day', 'table', async () => {
      const o = await sold(), code = await chCode(), on = o.filter((x) => ONLINE.test(code.get(nid(x.bless_channel_id)) || ''));
      const rows = group(on, (x) => x.day, () => ({ shop: 0, ecom: 0, orders: 0 }), (g, x) => { g.orders++; if (/SHOP/i.test(code.get(nid(x.bless_channel_id)) || '')) g.shop += n0(x.amount_untaxed); else g.ecom += n0(x.amount_untaxed); }).map((g) => ({ ...g, total: g.shop + g.ecom })).sort((a, b) => (a.name < b.name ? 1 : -1));
      return { columns: [str('name', 'Day'), money('total', 'Online sales', { bar: true }), money('shop', 'Shopify'), money('ecom', 'noon & Amazon'), int('orders', 'Orders')], rows, initial: 14, empty: 'No online orders.' };
    }),
    section('on-noon', 'noon: orders, fees and payouts', 'kpi', async () => {
      const o = (await safe(sr(cfg, 'bless.noon.order', [['placed_at', '>=', from], ['placed_at', '<=', to]], ['name', 'placed_at', 'item_count', 'amount', 'fees', 'payout', 'state', 'returned_count', 'noon_status'], { limit: 5000 }))).filter((x) => inP(cairo(x.placed_at)));
      const sum = (k) => o.reduce((a, x) => a + n0(x[k]), 0);
      return { tiles: [
        tile('Sold on noon (with VAT)', sum('amount'), 'money', { sub: `${o.length} orders · ${sum('item_count')} items` }),
        tile('noon fees', sum('fees'), 'money', { goodDown: true, sub: Math.round(pc(Math.abs(sum('fees')), sum('amount')) || 0) + '% of what sold' }),
        tile('Paid out by noon', sum('payout'), 'money', { sub: `${o.filter((x) => x.state === 'booked').length} booked in Odoo · ${o.filter((x) => ['to_book', 'review'].includes(x.state)).length} to book or review` }),
        tile('Returned items', sum('returned_count'), 'int', { goodDown: true, sub: o.filter((x) => x.state === 'dropped').length + ' orders not delivered' }),
      ] };
    }),
    section('on-noonstock', 'noon stock against Odoo\'s Noon warehouse', 'table', async () => {
      const p = await safe(sr(cfg, 'bless.noon.product', [], ['partner_sku', 'title', 'product_id', 'noon_qty', 'odoo_qty', 'difference', 'noon_price', 'live', 'state', 'issues'], { limit: 500 }));
      const L = { new: 'Not checked', same: 'Same', differs: 'Differs', missing: 'Not on noon', error: 'Error' };
      const rows = p.map((x) => ({ name: x.title || nm(x.product_id) || x.partner_sku, sku: x.partner_sku, noon: n0(x.noon_qty), odoo: n0(x.odoo_qty), diff: n0(x.difference), price: x.noon_price || null, live: x.live ? 'Live' : 'Not live' + (x.issues ? ': ' + String(x.issues).slice(0, 60) : ''), state: L[x.state] || x.state })).sort((a, b) => Math.abs(b.diff) - Math.abs(a.diff));
      return { columns: [str('name', 'Product on noon'), str('sku', 'SKU'), int('noon', 'Stock at noon', { bar: true }), int('odoo', 'Noon warehouse in Odoo'), int('diff', 'Difference'), money('price', 'Price on noon'), str('live', 'On the site'), str('state', 'Check')], rows, initial: 15, empty: 'No noon products listed.' };
    }, 'Difference = Odoo\'s Noon warehouse less what noon holds. Anything not zero is worth checking with noon.'),
    section('on-abc', 'Delivery company (ABC Cargo) statements', 'table', async () => {
      const st = await safe(sr(cfg, 'bless.courier.statement', [['date', '>=', s], ['date', '<=', e]], ['name', 'date', 'state', 'line_count', 'delivered_count', 'returned_count', 'todo_count', 'manual_count', 'error_count', 'credit_note_count', 'cod_total', 'fee_total', 'net_total'], { limit: 200 }));
      return { columns: [str('name', 'Statement'), str('date', 'Date'), int('pk', 'Packages'), int('del', 'Delivered'), int('ret', 'Returned'), money('cod', 'Cash collected', { bar: true }), money('fee', 'Shipping fees'), money('net', 'To be transferred'), str('todo', 'Still to do')], rows: st.map((x) => ({ name: x.name, date: x.date, pk: x.line_count, del: x.delivered_count, ret: x.returned_count, cod: x.cod_total, fee: x.fee_total, net: x.net_total, todo: [x.todo_count ? x.todo_count + ' to apply' : '', x.manual_count ? x.manual_count + ' to check by hand' : '', x.error_count ? x.error_count + ' failed' : '', x.credit_note_count ? x.credit_note_count + ' credit notes needed' : ''].filter(Boolean).join(' · ') || (x.state === 'done' ? 'Applied' : '') })).sort((a, b) => (a.date < b.date ? 1 : -1)), empty: 'No ABC Cargo statement in these dates.' };
    }, 'ABC Cargo delivers the web-shop orders and collects cash on delivery.'),
    section('on-abcwhy', 'Why web-shop packages came back', 'table', async () => {
      const ids = (await safe(sr(cfg, 'bless.courier.statement', [['date', '>=', s], ['date', '<=', e]], ['name'], { limit: 200 }))).map((x) => x.id);
      const l = ids.length ? await safe(sr(cfg, 'bless.courier.statement.line', [['statement_id', 'in', ids], ['kind', '=', 'returned'], ['superseded', '=', false]], ['reason', 'courier_status', 'condition', 'fee'], { limit: 5000 })) : [];
      const rows = group(l, (x) => String(x.reason || x.courier_status || 'No reason given').trim().slice(0, 80), () => ({ n: 0, damaged: 0, fee: 0 }), (g, x) => { g.n++; if (x.condition === 'damaged') g.damaged++; g.fee += n0(x.fee); }).sort((a, b) => b.n - a.n);
      return { columns: [str('name', 'Reason'), int('n', 'Packages', { bar: true }), int('damaged', 'Came back damaged'), money('fee', 'Fees paid on them')], rows, initial: 12, empty: 'No package came back.' };
    }),
    section('on-health', 'Shopify connection', 'kpi', async () => {
      const a = (await safe(sr(cfg, 'shopify.account', [], ['name', 'state', 'last_sync', 'dashboard_orders_today', 'dashboard_orders_30d', 'dashboard_sales_30d', 'dashboard_sync_pending', 'dashboard_picking_errors', 'dashboard_products_to_push', 'dashboard_payout_errors', 'job_failed_count', 'webhook_state'], { limit: 5 })))[0];
      if (!a) return { tiles: [] };
      const L = { draft: 'Disconnected', connected: 'Connected', error: 'Connection error' };
      return { tiles: [
        tile('Shopify store', L[a.state] || a.state, 'str', { sub: `${a.name} · last sync ${a.last_sync ? String(a.last_sync).slice(0, 16) + ' UTC' : 'never'}${a.webhook_state === 'registered' ? ' · real-time on' : ''}` }),
        tile('Orders today', n0(a.dashboard_orders_today), 'int', { sub: `${n0(a.dashboard_orders_30d)} in the last 30 days · ${Math.round(n0(a.dashboard_sales_30d)).toLocaleString('en-US')} EGP` }),
        tile('Waiting to sync', n0(a.dashboard_sync_pending), 'int', { goodDown: true, sub: `${n0(a.dashboard_picking_errors)} delivery errors · ${n0(a.job_failed_count)} failed jobs` }),
        tile('Products to push', n0(a.dashboard_products_to_push), 'int', { goodDown: true, sub: n0(a.dashboard_payout_errors) + ' payout errors' }),
      ] };
    }),
    section('on-pay', 'How Shopify customers pay', 'table', async () => {
      const o = (await sold()).filter((x) => x.shopify_gateway_names || x.shopify_order_name);
      const rows = group(o, (x) => String(x.shopify_gateway_names || 'Not known').split(',')[0].trim() || 'Not known', () => ({ n: 0, sales: 0 }), (g, x) => { g.n++; g.sales += n0(x.amount_untaxed); }).sort((a, b) => b.sales - a.sales);
      return { columns: [str('name', 'Payment method'), money('sales', 'Sales', { bar: true }), int('n', 'Orders')], rows, empty: 'No Shopify orders.' };
    }),
  ];

  /* ---------------- Sales app ---------------- */
  if (tab === 'app') return [
    section('ap-kpi', 'The sales and driver apps', 'kpi', async () => {
      const a = await accounts(), wk = Date.now() - 7 * DAY;
      const seen = a.filter((x) => x.last_login && Date.parse(String(x.last_login).replace(' ', 'T') + 'Z') > wk);
      return { tiles: [
        tile('App accounts switched on', a.length, 'int', { sub: Object.entries(LABEL.role).map(([k, l]) => [l, a.filter((x) => x.role === k).length]).filter((x) => x[1]).map((x) => `${x[1]} ${x[0].toLowerCase()}${x[1] > 1 ? 's' : ''}`).join(' · ') }),
        tile('Signed in this week', seen.length, 'int', { sub: `${a.filter((x) => !x.last_login).length} never signed in` }),
        tile('Locked out', a.filter((x) => x.locked_until && Date.parse(String(x.locked_until).replace(' ', 'T') + 'Z') > Date.now()).length, 'int', { goodDown: true, sub: 'too many wrong passwords' }),
      ] };
    }),
    section('ap-who', 'Who uses the app', 'table', async () => {
      const a = await accounts(), o = (await orders()).filter((x) => x.bless_source === 'field'), v = (await visits()).filter(done);
      const O = new Map(), V = new Map(); for (const x of o) O.set(nm(x.user_id), (O.get(nm(x.user_id)) || 0) + 1); for (const x of v) V.set(nm(x.user_id), (V.get(nm(x.user_id)) || 0) + 1);
      const rows = a.map((x) => ({ name: x.name || nm(x.user_id), role: LABEL.role[x.role] || '', last: x.last_login ? cairo(x.last_login) : 'never', phones: x.session_count || 0, orders: O.get(x.name || nm(x.user_id)) || 0, visits: V.get(x.name || nm(x.user_id)) || 0, wrong: x.failed_count || 0 })).sort((a2, b) => (a2.last < b.last ? 1 : -1));
      return { columns: [str('name', 'Person'), str('role', 'In the app'), str('last', 'Last sign-in'), int('orders', 'App orders', { bar: true }), int('visits', 'Visits made'), int('phones', 'Phones signed in'), int('wrong', 'Wrong passwords')], rows, initial: 40, empty: 'No app accounts.' };
    }, 'Orders and visits follow the dates you picked; sign-ins are as of now.'),
    section('ap-ops', 'Work the phones sent', 'table', async () => {
      const ops = (await safe(sr(cfg, 'bless.app.op', [['at', '>=', from], ['at', '<=', to]], ['user_id', 'method', 'state', 'offline', 'error', 'gps_suspicious', 'at'], { limit: 20000 }))).filter((x) => inP(cairo(x.at)));
      const rows = group(ops, (x) => nm(x.user_id) || 'Unknown', () => ({ n: 0, offline: 0, failed: 0, susp: 0, why: new Map() }), (g, x) => { g.n++; if (x.offline) g.offline++; if (x.state === 'failed') { g.failed++; const w = String(x.error || '').split('\n')[0].slice(0, 70); if (w) g.why.set(w, (g.why.get(w) || 0) + 1); } if (x.gps_suspicious) g.susp++; })
        .map((g) => ({ name: g.name, n: g.n, offline: g.offline, failed: g.failed, susp: g.susp, why: [...g.why].sort((a, b) => b[1] - a[1]).slice(0, 2).map(([w, k]) => `${w} (${k})`).join(' · ') })).sort((a, b) => b.n - a.n);
      return { columns: [str('name', 'Person'), int('n', 'Pieces of work', { bar: true }), int('offline', 'Done without network'), int('failed', 'Refused'), int('susp', 'Suspicious location'), str('why', 'Why refused')], rows, empty: 'No work sent from the phones in these dates.' };
    }, 'Orders, visits, pins and returns the apps sent. «Refused» means the server did not accept it: worth a look.'),
    section('ap-phones', 'Phones signed in now', 'table', async () => {
      const ss = await safe(sr(cfg, 'bless.app.session', [], ['user_id', 'app', 'device', 'last_seen', 'has_push'], { limit: 500, order: 'last_seen desc' }));
      const A = { sales: 'Sales app', ceo: 'CEO dashboard', driver: 'Driver app' };
      return { columns: [str('name', 'Person'), str('app', 'App'), str('device', 'Phone / browser'), str('last', 'Last used'), str('push', 'Notifications')], rows: ss.map((x) => ({ name: nm(x.user_id), app: A[x.app] || x.app, device: String(x.device || '').slice(0, 60), last: x.last_seen ? String(x.last_seen).slice(0, 16) + ' UTC' : '', push: x.has_push ? 'On' : 'Off' })), initial: 25, empty: 'No phone signed in.' };
    }),
  ];
  /* ---------------- Gifts & samples ---------------- */
  if (tab === 'gifts') return [
    section('gf-kpi', 'Gift and sample budgets this month', 'kpi', async () => {
      const d = await safe(sr(cfg, 'bless.gift.department', [['active', '=', true]], ['name', 'is_reserve', 'month_budget', 'month_spent', 'month_committed', 'month_remaining', 'month_pct', 'request_count'], { limit: 50 }));
      const b = d.filter((x) => !x.is_reserve), r = d.find((x) => x.is_reserve), sum = (k) => b.reduce((a, x) => a + n0(x[k]), 0);
      return { tiles: [
        tile('Monthly budgets', sum('month_budget'), 'money', { sub: b.length + ' budget holders' }),
        tile('Spent', sum('month_spent'), 'money', { sub: Math.round(pc(sum('month_spent'), sum('month_budget')) || 0) + '% of the budgets' }),
        tile('Committed', sum('month_committed'), 'money', { sub: 'approved, not issued yet, and samples in reps\' bags' }),
        tile('Remaining', sum('month_remaining'), 'money', { sub: r ? `reserve ${Math.round(n0(r.month_remaining)).toLocaleString('en-US')} EGP left` : '' }),
        tile('Requests to approve', d.reduce((a, x) => a + n0(x.request_count), 0), 'int', { goodDown: true }),
      ] };
    }),
    section('gf-dep', 'By budget holder', 'table', async () => {
      const d = await safe(sr(cfg, 'bless.gift.department', [['active', '=', true]], ['name', 'is_reserve', 'month_budget', 'month_spent', 'month_committed', 'month_remaining', 'month_pct', 'request_count'], { limit: 50 }));
      return { columns: [str('name', 'Budget holder'), money('spent', 'Spent', { bar: true }), money('budget', 'Budget'), pct('pct', 'Used'), money('committed', 'Committed'), money('left', 'Remaining'), int('req', 'To approve')], rows: d.map((x) => ({ name: x.name + (x.is_reserve ? ' (reserve)' : ''), spent: x.month_spent, budget: x.month_budget, pct: x.month_pct, committed: x.month_committed, left: x.month_remaining, req: x.request_count })).sort((a, b) => b.spent - a.spent) };
    }, 'A request beyond its budget waits for the reserve, which tops the department up for that month.'),
    section('gf-why', 'What the goods were given for', 'table', async () => {
      const rq = await gifts();
      const rows = group(rq.filter((x) => !['refused', 'cancelled', 'draft'].includes(x.state)), (x) => nm(x.purpose_id) || 'No purpose', () => ({ n: 0, cost: 0, dep: new Set() }), (g, x) => { g.n++; g.cost += n0(x.amount_issued) || n0(x.amount_estimated); g.dep.add(nm(x.department_id)); }).map((g) => ({ name: g.name, n: g.n, cost: g.cost, dep: [...g.dep].join(', ') })).sort((a, b) => b.cost - a.cost);
      return { columns: [str('name', 'Purpose'), money('cost', 'Cost', { bar: true }), int('n', 'Requests'), str('dep', 'Budgets')], rows, empty: 'No gift requests in these dates.' };
    }),
    section('gf-list', 'Gift and sample requests', 'table', async () => {
      const rq = await gifts(), S = { draft: 'Draft', submitted: 'Waiting for the department', reserve: 'Waiting for the reserve', approved: 'Approved, to issue', done: 'Issued', refused: 'Refused', cancelled: 'Cancelled' };
      return { columns: [str('name', 'Request'), str('date', 'Date'), str('who', 'Requested by'), str('dep', 'Budget'), str('purpose', 'Purpose'), str('to', 'For'), str('state', 'Status'), money('cost', 'Cost', { bar: true })], rows: rq.map((x) => ({ name: x.name + (x.source === 'shopify' ? ' · Shopify ' + (x.shopify_order_name || '') : ''), date: x.date, who: nm(x.user_id), dep: nm(x.department_id), purpose: nm(x.purpose_id), to: nm(x.partner_id) || x.recipient || nm(x.bag_user_id), state: S[x.state] || x.state, cost: n0(x.amount_issued) || n0(x.amount_estimated) })).sort((a, b) => (a.date < b.date ? 1 : -1)), initial: 15, empty: 'No gift requests in these dates.' };
    }),
    section('gf-mm', 'Marketing material requests on the budgets', 'table', async () => {
      const po = await safe(sr(cfg, 'purchase.order', [['bless_budget_department_id', '!=', false], ['date_order', '>=', from], ['date_order', '<=', to]], ['name', 'partner_id', 'bless_budget_department_id', 'bless_request_state', 'state', 'amount_untaxed', 'bless_topup_amount', 'date_order'], { app: 'Purchase', limit: 1000 }));
      const RS = { draft: 'Being prepared', reserve: 'Waiting for the reserve', purchasing: 'With purchasing' };
      return { columns: [str('name', 'Request'), str('date', 'Date'), str('dep', 'Budget'), str('vendor', 'Supplier'), str('state', 'Status'), money('amount', 'Amount (before VAT)', { bar: true }), money('topup', 'From the reserve')], rows: po.map((x) => ({ name: x.name, date: cairo(x.date_order), dep: nm(x.bless_budget_department_id), vendor: nm(x.partner_id), state: x.state === 'purchase' || x.state === 'done' ? 'Confirmed' : RS[x.bless_request_state] || x.state, amount: x.amount_untaxed, topup: x.bless_topup_amount || null })), empty: 'No marketing material requests in these dates.' };
    }),
  ];

  /* ---------------- Production plan & stock count ---------------- */
  if (tab === 'make') return [
    section('mk-kpi', 'Production plan', 'kpi', async () => {
      const l = await planLines(), live = l.filter((x) => !x.cancelled);
      const rec = live.filter((x) => x.state === 'received' && x.yield_pct);
      return { tiles: [
        tile('Units planned', live.reduce((a, x) => a + n0(x.qty), 0), 'int', { sub: `${live.length} batches · ${new Set(live.map((x) => nid(x.product_id))).size} products` }),
        tile('Received', live.reduce((a, x) => a + n0(x.qty_received), 0), 'int', { sub: `${live.filter((x) => x.state === 'received').length} batches received in full` }),
        tile('Average yield', rec.length ? rec.reduce((a, x) => a + x.yield_pct, 0) / rec.length : null, 'pct', { sub: 'units received ÷ units ordered' }),
        tile('Manufacturing fees', live.reduce((a, x) => a + n0(x.amount), 0), 'money', { sub: 'at the manufacturers\' fee per unit' }),
        tile('Late to order', live.filter((x) => x.state === 'planned' && x.date_due && x.date_due < todayC()).length, 'int', { goodDown: true, sub: 'planned batches past their order date' }),
      ] };
    }),
    section('mk-plan', 'Batches', 'table', async () => {
      const l = await planLines(), S = { planned: 'Planned', ordered: 'Ordered', receiving: 'Receiving', received: 'Received', cancel: 'Cancelled' };
      return { columns: [str('name', 'Product'), str('maker', 'Manufacturer'), str('month', 'Plan month'), int('qty', 'Units', { bar: true }), int('got', 'Received'), pct('yield', 'Yield'), str('due', 'Order date'), str('exp', 'Expected'), str('state', 'Status'), money('cost', 'Est. cost per unit')], rows: l.map((x) => ({ name: nm(x.product_id), maker: nm(x.partner_id), month: String(x.month || '').slice(0, 7), qty: x.qty, got: x.qty_received, yield: x.yield_pct || null, due: x.date_due, exp: x.date_expected || '', state: x.cancelled ? 'Cancelled' : S[x.state] || x.state, cost: x.unit_cost || null })).sort((a, b) => (a.due < b.due ? -1 : 1)), empty: 'No production batches planned.' };
    }),
    section('mk-count', 'Last full stocktake: biggest differences', 'table', async () => {
      const st = (await safe(sr(cfg, 'bless.stocktake', [], ['name', 'title', 'state', 'warehouse_id', 'start_at', 'done_at', 'line_count', 'counted_count'], { limit: 1, order: 'id desc' })))[0];
      if (!st) return { columns: [], rows: [], empty: 'No stocktake yet.' };
      const l = await safe(sr(cfg, 'bless.stocktake.line', [['stocktake_id', '=', st.id], ['diff_qty', '!=', 0]], ['product_id', 'location_id', 'lot_id', 'system_qty', 'counted_qty', 'diff_qty', 'applied_cost', 'damaged_qty', 'result'], { limit: 3000 }));
      const S = { draft: 'Draft', counting: 'Counting', review: 'Counting ended', done: 'Applied', cancel: 'Cancelled' };
      const rows = l.map((x) => ({ name: nm(x.product_id) + (x.lot_id ? ' · lot ' + nm(x.lot_id) : ''), place: nm(x.location_id), sys: x.system_qty, counted: x.counted_qty, diff: x.diff_qty, value: x.applied_cost ? x.diff_qty * x.applied_cost : null, damaged: x.damaged_qty || null })).sort((a, b) => Math.abs(b.value || b.diff) - Math.abs(a.value || a.diff));
      return { columns: [str('name', 'Item'), str('place', 'Place'), int('sys', 'System'), int('counted', 'Counted'), int('diff', 'Difference', { bar: true }), money('value', 'Value of the difference'), int('damaged', 'Of which damaged')], rows, initial: 20, empty: 'The count matched the system everywhere.', summary: [{ l: 'Stocktake', v: `${st.title || st.name} · ${S[st.state] || st.state}` }, { l: 'Items counted', v: `${st.counted_count} of ${st.line_count}` }] };
    }, 'Value = difference × the item\'s cost when the count was applied.'),
    section('mk-diff', 'Warehouse differences under review', 'table', async () => {
      const p = await safe(sr(cfg, 'stock.picking', [['bless_diff_kind', '!=', false], ['date', '>=', from]], ['name', 'bless_diff_kind', 'bless_count_note', 'state', 'date', 'origin'], { limit: 1000 }));
      const K = { pack: 'Short at packing', car: 'Short in a car return', factory_short: 'Short in a factory shipment', factory_over: 'Extra in a factory shipment', found: 'Found after review', return: 'Short in a customer return' };
      return { columns: [str('name', 'Transfer'), str('date', 'Date'), str('kind', 'Difference'), str('note', 'What was found'), str('state', 'Status')], rows: p.map((x) => ({ name: x.name + (x.origin ? ' · ' + x.origin : ''), date: cairo(x.date), kind: K[x.bless_diff_kind] || x.bless_diff_kind, note: String(x.bless_count_note || '').slice(0, 120), state: x.state === 'done' ? 'Booked' : 'Open' })), initial: 15, empty: 'No differences in these dates.' };
    }),
  ];

  /* ---------------- E-invoicing (ETA) ---------------- */
  if (tab === 'eta') return [
    section('et-kpi', 'E-invoicing with the tax authority (ETA)', 'kpi', async () => {
      const m = await etaMonth(), docs = await safe(sr(cfg, 'bless.eta.document', [['state', 'in', ['blocked', 'to_sign', 'signing', 'to_send', 'sent', 'invalid', 'refused']]], ['state'], { limit: 5000 }));
      const bad = docs.filter((x) => ['blocked', 'invalid', 'refused'].includes(x.state)).length;
      return { tiles: [
        tile('Sales at ETA', m ? m.eta_sales_untaxed : null, 'money', { sub: m ? `${m.name} · Odoo ${Math.round(n0(m.odoo_sales_untaxed)).toLocaleString('en-US')} EGP` : 'no monthly statement' }),
        tile('Sales: Odoo − ETA', m ? m.diff_sales_untaxed : null, 'money', { goodDown: true, sub: m ? `${Math.round(n0(m.odoo_sales_unreported)).toLocaleString('en-US')} EGP of invoices not reported` : '' }),
        tile('VAT due at ETA', m ? m.eta_vat_payable : null, 'money', { sub: m ? `credit carried forward ${Math.round(n0(m.eta_credit_carried)).toLocaleString('en-US')} EGP` : '' }),
        tile('Documents on their way', docs.length - bad, 'int', { sub: 'being built, signed, sent or checked by ETA' }),
        tile('Documents needing attention', bad, 'int', { goodDown: true, sub: 'missing data, invalid or refused' }),
      ] };
    }),
    section('et-months', 'Month by month: Odoo against ETA', 'table', async () => {
      const ms = await safe(sr(cfg, 'bless.eta.month', [], ['name', 'date_from', 'odoo_sales_untaxed', 'eta_sales_untaxed', 'diff_sales_untaxed', 'odoo_vat_due', 'eta_vat_due', 'eta_vat_payable', 'eta_credit_carried', 'eta_purchase_untaxed', 'diff_purchase_untaxed'], { limit: 24, order: 'date_from desc' }));
      return { columns: [str('name', 'Month'), money('odoo', 'Sales in Odoo'), money('eta', 'Sales at ETA', { bar: true }), money('diff', 'Odoo − ETA'), money('purch', 'Purchases at ETA'), money('vat', 'VAT due at ETA'), money('credit', 'Credit carried')], rows: ms.map((x) => ({ name: x.name || String(x.date_from).slice(0, 7), odoo: x.odoo_sales_untaxed, eta: x.eta_sales_untaxed, diff: x.diff_sales_untaxed, purch: x.eta_purchase_untaxed, vat: x.eta_vat_payable, credit: x.eta_credit_carried })), initial: 12, empty: 'No monthly ETA statements.' };
    }, 'Before VAT. VAT due = output VAT less input VAT less credits, less the credit brought forward.'),
    section('et-diff', 'Invoices that differ from ETA', 'table', async () => {
      const c = await safe(sr(cfg, 'bless.eta.check', [['diff', '!=', 'ok'], ['invoice_date', '>=', s], ['invoice_date', '<=', e]], ['move_id', 'partner_id', 'invoice_date', 'diff', 'odoo_total', 'diff_total'], { limit: 3000 }));
      const D = { odoo_cancelled: 'Cancelled in Odoo, valid at ETA', eta_cancelled: 'Not valid at ETA', not_found: 'Not found at ETA', refused: 'Never accepted by ETA', not_sent: 'Not at ETA', duplicate: 'Twice at ETA', amount: 'Amounts differ', receiver: 'Customer differs', type: 'Invoice / credit note differs', period: 'Another month at ETA', withholding: 'Only withholding tax differs', unlinked: 'At ETA, not linked' };
      const rows = group(c, (x) => D[x.diff] || x.diff, () => ({ n: 0, value: 0 }), (g, x) => { g.n++; g.value += Math.abs(n0(x.odoo_total)); }).sort((a, b) => b.value - a.value);
      return { columns: [str('name', 'Difference'), int('n', 'Invoices', { bar: true }), money('value', 'Their total in Odoo')], rows, empty: 'Every invoice in these dates matches ETA.' };
    }, 'Compared every night by BLESS\'s Odoo. Fix them on the ETA desk in Odoo.'),
    section('et-stuck', 'Documents needing attention', 'table', async () => {
      const d = await safe(sr(cfg, 'bless.eta.document', [['state', 'in', ['blocked', 'invalid', 'refused']]], ['name', 'move_id', 'channel', 'state', 'problems', 'last_error', 'amount_total', 'date_issued'], { limit: 500, order: 'date_issued desc' }));
      const S = { blocked: 'Needs data', invalid: 'Invalid at ETA', refused: 'Refused at submission' };
      return { columns: [str('name', 'Document'), str('date', 'Issued'), str('kind', 'Type'), str('state', 'State'), str('why', 'What is wrong'), money('amount', 'Total')], rows: d.map((x) => ({ name: x.name, date: cairo(x.date_issued), kind: x.channel === 'receipt' ? 'E-receipt' : 'E-invoice', state: S[x.state] || x.state, why: String(x.problems || x.last_error || '').split('\n')[0].slice(0, 120), amount: x.amount_total })), initial: 15, empty: 'No document is stuck.' };
    }),
  ];
  return [];

  async function gifts() { return once('gift', () => safe(sr(cfg, 'bless.gift.request', [['date', '>=', s], ['date', '<=', e]], ['name', 'date', 'state', 'user_id', 'department_id', 'purpose_id', 'partner_id', 'recipient', 'bag_user_id', 'amount_estimated', 'amount_issued', 'source', 'shopify_order_name'], { limit: 3000 }))); }
  async function planLines() { return once('plan', () => safe(sr(cfg, 'bless.production.plan.line', [], ['product_id', 'partner_id', 'month', 'batches', 'batch_qty', 'qty', 'date_due', 'date_expected', 'price_unit', 'amount', 'state', 'qty_received', 'yield_pct', 'cancelled', 'unit_cost'], { limit: 2000 }))); }
  async function etaMonth() { return once('etam', async () => (await safe(sr(cfg, 'bless.eta.month', [['date_from', '<=', e]], ['name', 'date_from', 'eta_sales_untaxed', 'odoo_sales_untaxed', 'diff_sales_untaxed', 'odoo_sales_unreported', 'eta_vat_payable', 'eta_credit_carried'], { limit: 1, order: 'date_from desc' })))[0] || null); }

  async function customers() { return once('cu', () => safe(sr(cfg, 'res.partner', [['bless_zone_id', '!=', false]], ['display_name', 'bless_zone_id', 'bless_class', 'bless_outlet_type', 'bless_discount_category', 'bless_pinned', 'bless_pin_confirmed', 'bless_last_visit', 'bless_next_visit', 'bless_credit_ok', 'bless_channel_id'], { limit: 10000 }))); }
  async function runs() { return once('run', () => safe(sr(cfg, 'bless.run', [['date', '>=', s], ['date', '<=', e]], ['name', 'date', 'car_id', 'driver_id', 'driver_name', 'state', 'stop_count', 'delivered_count', 'failed_count', 'amount_invoiced', 'cash_expected', 'other_collected', 'credit_amount', 'cash_received', 'settle_diff'], { limit: 2000 }))); }
  async function stops() { return once('stop', async () => { const ids = (await runs()).map((r) => r.id); return ids.length ? safe(sr(cfg, 'stock.picking', [['bless_run_id', 'in', ids]], ['bless_stop_state', 'bless_fail_reason', 'bless_pay_method', 'bless_collected', 'partner_id', 'bless_run_id'], { limit: 20000 })) : []; }); }
  async function levels() { return once('lv', () => safe(sr(cfg, 'bless.discount.level', [['month', '=', todayC().slice(0, 8) + '01']], ['partner_id', 'band_id', 'state', 'month_total', 'reached', 'to_go'], { limit: 2000 }))); }
  async function refunds() { return once('rf', () => safe(sr(cfg, 'account.move', [['move_type', '=', 'out_refund'], ['state', '=', 'posted'], ['invoice_date', '>=', s], ['invoice_date', '<=', e]], ['name', 'invoice_origin', 'invoice_user_id', 'amount_untaxed_signed', 'partner_id', 'bless_bonus_order_id'], { app: 'Accounting', limit: 10000 }))); }
  async function gps() { return once('gps', async () => (await safe(sr(cfg, 'bless.gps.point', [['done_at', '>=', from], ['done_at', '<=', to]], ['user_id', 'kind', 'partner_id', 'done_at', 'distance', 'place', 'suspicious', 'review', 'flags'], { limit: 20000 }))).filter((p) => inP(cairo(p.done_at)))); }
  async function accounts() { return once('acc', () => safe(call(cfg, 'bless.app.account', 'search_read', [[['active', '=', true]]], { fields: ['user_id', 'name', 'role', 'last_login', 'failed_count', 'locked_until', 'session_count'], limit: 500, context: { active_test: false } }))); }
}

export const BLESS_TABS = ['org', 'visits', 'customers', 'delivery', 'deals', 'quality', 'online', 'app', 'gifts', 'make', 'eta'];
