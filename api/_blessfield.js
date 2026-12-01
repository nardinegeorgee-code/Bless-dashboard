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
    ['name', 'state', 'date_order', 'partner_id', 'user_id', 'team_id', 'amount_untaxed', 'bless_channel_id', 'bless_sales_manager_id', 'bless_zone_id', 'bless_source', 'bless_state', 'bless_reject_reason', 'bless_cancel_reason', 'bless_cancelled_by', 'bless_order_no_gps', 'bless_offline_at', 'bless_band_id', 'bless_discount_label', 'bless_discount_over', 'bless_discount_manual', 'bless_bonus_earned', 'bless_bonus_used', 'bless_bonus_left', 'bless_bonus_products', 'bless_bonus_credit', 'bless_bonus_status', 'bless_level_reached', 'shopify_gateway_names', 'shopify_order_name', 'commitment_date'],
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
  const capVisits = (list) => { // BLESS: each customer counts up to what its class asks a month
    const c = new Map(); let n = 0;
    for (const v of list) { const k = v.day.slice(0, 7) + '|' + nid(v.partner_id), need = CLS_NEED[v.partner_class] || 1, had = c.get(k) || 0; if (had < need) { n++; c.set(k, had + 1); } }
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
      const v = await visits(), d = v.filter(done), tg = await targets(), vt = tg.reduce((a, t) => a + n0(t.visit_target), 0), cap = capVisits(d);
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
      const v = await visits(), tg = await targets(), TM = new Map();
      for (const t of tg) { const k = nm(t.user_id); TM.set(k, (TM.get(k) || 0) + n0(t.visit_target)); }
      const rows = group(v, (x) => nm(x.user_id), () => ({ list: [] }), (g, x) => g.list.push(x)).map((g) => {
        const d = g.list.filter(done), timed = d.filter((x) => x.duration_min > 0), cap = capVisits(d), t = TM.get(g.name) || 0;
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
    section('qa-gps', 'Location checks: suspicious GPS', 'table', async () => {
      const p = (await gps()).filter((x) => x.suspicious && x.review !== 'ok');
      return { columns: [str('when', 'When'), str('who', 'Person'), str('kind', 'For'), str('customer', 'Customer'), int('far', 'From the pin (m)'), str('signs', 'Signs'), str('review', 'Checked')], rows: p.map((x) => ({ when: cairo(x.done_at), who: nm(x.user_id), kind: LABEL.kind[x.kind] || x.kind, customer: nm(x.partner_id), far: x.distance || null, signs: String(x.flags || '').replace(/[,_]/g, ' '), review: x.review === 'fake' ? 'Not real' : 'Not checked yet' })), initial: 15, empty: 'No suspicious position. The phones\' GPS looks genuine.' };
    }, 'Positions with signs of a fake GPS app that nobody has checked as real. Check them on the Team Desk in Odoo.'),
  ];

  /* ---------------- Online ---------------- */
  if (tab === 'online') return [
    section('on-kpi', `Online channels (${ctx.monthLabel})`, 'kpi', async () => {
      const o = await sold(), code = await chCode(), on = o.filter((x) => ONLINE.test(code.get(nid(x.bless_channel_id)) || '')), shop = on.filter((x) => /SHOP/i.test(code.get(nid(x.bless_channel_id)) || '')), ecom = on.filter((x) => /ECOM/i.test(code.get(nid(x.bless_channel_id)) || ''));
      const v = (l) => l.reduce((a, x) => a + n0(x.amount_untaxed), 0), all = v(o);
      return { tiles: [
        tile('Online sales', v(on), 'money', { sub: `${on.length} orders · ${Math.round(pc(v(on), all) || 0)}% of all sales` }),
        tile('Shopify', v(shop), 'money', { sub: `${shop.length} orders · average ${shop.length ? Math.round(v(shop) / shop.length) : 0} EGP` }),
        tile('noon & Amazon', v(ecom), 'money', { sub: `${ecom.length} orders · average ${ecom.length ? Math.round(v(ecom) / ecom.length) : 0} EGP` }),
        tile('Online customers', new Set(on.map((x) => nid(x.partner_id))).size, 'int', { sub: 'different buyers in these dates' }),
      ] };
    }),
    section('on-day', 'Online orders by day', 'table', async () => {
      const o = await sold(), code = await chCode(), on = o.filter((x) => ONLINE.test(code.get(nid(x.bless_channel_id)) || ''));
      const rows = group(on, (x) => x.day, () => ({ shop: 0, ecom: 0, orders: 0 }), (g, x) => { g.orders++; if (/SHOP/i.test(code.get(nid(x.bless_channel_id)) || '')) g.shop += n0(x.amount_untaxed); else g.ecom += n0(x.amount_untaxed); }).map((g) => ({ ...g, total: g.shop + g.ecom })).sort((a, b) => (a.name < b.name ? 1 : -1));
      return { columns: [str('name', 'Day'), money('total', 'Online sales', { bar: true }), money('shop', 'Shopify'), money('ecom', 'noon & Amazon'), int('orders', 'Orders')], rows, initial: 14, empty: 'No online orders.' };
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
  ];
  return [];

  async function customers() { return once('cu', () => safe(sr(cfg, 'res.partner', [['bless_zone_id', '!=', false]], ['display_name', 'bless_zone_id', 'bless_class', 'bless_outlet_type', 'bless_discount_category', 'bless_pinned', 'bless_pin_confirmed', 'bless_last_visit', 'bless_next_visit', 'bless_credit_ok', 'bless_channel_id'], { limit: 10000 }))); }
  async function runs() { return once('run', () => safe(sr(cfg, 'bless.run', [['date', '>=', s], ['date', '<=', e]], ['name', 'date', 'car_id', 'driver_id', 'driver_name', 'state', 'stop_count', 'delivered_count', 'failed_count', 'amount_invoiced', 'cash_expected', 'other_collected', 'credit_amount', 'cash_received', 'settle_diff'], { limit: 2000 }))); }
  async function stops() { return once('stop', async () => { const ids = (await runs()).map((r) => r.id); return ids.length ? safe(sr(cfg, 'stock.picking', [['bless_run_id', 'in', ids]], ['bless_stop_state', 'bless_fail_reason', 'bless_pay_method', 'bless_collected', 'partner_id', 'bless_run_id'], { limit: 20000 })) : []; }); }
  async function levels() { return once('lv', () => safe(sr(cfg, 'bless.discount.level', [['month', '=', todayC().slice(0, 8) + '01']], ['partner_id', 'band_id', 'state', 'month_total', 'reached', 'to_go'], { limit: 2000 }))); }
  async function refunds() { return once('rf', () => safe(sr(cfg, 'account.move', [['move_type', '=', 'out_refund'], ['state', '=', 'posted'], ['invoice_date', '>=', s], ['invoice_date', '<=', e]], ['name', 'invoice_origin', 'invoice_user_id', 'amount_untaxed_signed', 'partner_id', 'bless_bonus_order_id'], { app: 'Accounting', limit: 10000 }))); }
  async function gps() { return once('gps', async () => (await safe(sr(cfg, 'bless.gps.point', [['done_at', '>=', from], ['done_at', '<=', to]], ['user_id', 'kind', 'partner_id', 'done_at', 'distance', 'place', 'suspicious', 'review', 'flags'], { limit: 20000 }))).filter((p) => inP(cairo(p.done_at)))); }
  async function accounts() { return once('acc', () => safe(call(cfg, 'bless.app.account', 'search_read', [[['active', '=', true]]], { fields: ['user_id', 'name', 'role', 'last_login', 'failed_count', 'locked_until', 'session_count'], limit: 500, context: { active_test: false } }))); }
}

export const BLESS_TABS = ['org', 'visits', 'customers', 'delivery', 'deals', 'quality', 'online', 'app'];
