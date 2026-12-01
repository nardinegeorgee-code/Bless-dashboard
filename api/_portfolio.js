import { call, sr, nm, nid } from './_odoo.js';

/* Distributors of each salesperson (Odoo › Sales › Salespeople).
   On BLESS's Odoo a rep's distributors are the customers in the zones the rep owns (bless.zone.user_id), plus anyone the rep
   sold to in the last 12 months. On another Odoo, only the second. Each distributor: zone, class, type, status from the last
   order (active ≤ 45 days, quiet ≤ 90, lost after, never ordered), sales in the chosen dates, average month, this month's
   discount level and the next visit. Read only. */

const TZ = process.env.DASHBOARD_TZ || 'Africa/Cairo';
const DAY = 86400000;
const n0 = (v) => (typeof v === 'number' && isFinite(v) ? v : 0);
const SYSTEM = /^(odoobot|__system__|public user|administrator|no salesperson)$/i;
const cairo = (utc) => { if (!utc) return ''; const ms = Date.parse(String(utc).replace(' ', 'T') + (String(utc).length > 10 ? 'Z' : 'T00:00:00Z')); return isFinite(ms) ? new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(ms)) : ''; };
const todayC = () => new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
const OUTLET = { pharmacy: 'Pharmacy', chain: 'Pharmacy chain', distributor: 'Distributor', beauty: 'Beauty store' };
const STATUS = { active: 'Active', quiet: 'Gone quiet', lost: 'Lost', never: 'Never ordered' };

/** Pure: rows for the table from plain data. */
export function portfolio({ today, s, e, orders, partners, zones, levels, bless }) {
  const P = new Map(partners.map((p) => [p.id, p])), zoneRep = new Map(zones.map((z) => [z.id, nm(z.user_id)])), zoneName = new Map(zones.map((z) => [z.id, z.name]));
  const LV = new Map(levels.map((l) => [nid(l.partner_id), l]));
  const R = new Map(), get = (rep) => { if (!R.has(rep)) R.set(rep, new Map()); return R.get(rep); };
  const row = (rep, cid) => { const m = get(rep); if (!m.has(cid)) m.set(cid, { cid, sales: 0, orders: 0, y: 0, months: new Set(), last: '', zoned: false }); return m.get(cid); };
  for (const p of partners) { const z = nid(p.bless_zone_id), rep = z && zoneRep.get(z); if (rep && !SYSTEM.test(rep)) row(rep, p.id).zoned = true; }
  for (const o of orders) {
    const rep = o.rep; if (!rep || SYSTEM.test(rep)) continue;
    const c = row(rep, o.partner), v = n0(o.amount_untaxed);
    c.y += v; c.months.add(o.day.slice(0, 7)); if (o.day > c.last) c.last = o.day;
    if (o.day >= s && o.day <= e) { c.sales += v; c.orders++; }
  }
  const people = [...R.entries()].map(([rep, m]) => {
    const rows = [...m.values()].map((c) => {
      const p = P.get(c.cid) || {}, since = c.last ? Math.round((Date.parse(today) - Date.parse(c.last)) / DAY) : null;
      const st = since === null ? 'never' : since <= 45 ? 'active' : since <= 90 ? 'quiet' : 'lost';
      const L = LV.get(c.cid), overdue = p.bless_next_visit && p.bless_next_visit < today;
      return {
        name: p.display_name || nm(p) || 'Customer ' + c.cid, zone: zoneName.get(nid(p.bless_zone_id)) || (c.zoned ? '' : 'Outside their zones'), cls: p.bless_class || '', type: OUTLET[p.bless_outlet_type] || '', city: p.city || '',
        status: STATUS[st], st, last: c.last || 'never', since, sales: c.sales, orders: c.orders, avg: c.months.size ? Math.round(c.y / c.months.size) : 0, y: c.y,
        level: L ? `${nm(L.band_id)}${L.reached ? ' · reached' : L.to_go ? ' · ' + Math.round(L.to_go).toLocaleString('en-US') + ' to go' : ''}` : '',
        visit: p.bless_next_visit ? (overdue ? 'Overdue since ' + p.bless_next_visit : p.bless_next_visit) : '', overdue: !!overdue,
      };
    }).sort((a, b) => b.sales - a.sales || b.y - a.y || (a.st === 'never') - (b.st === 'never'));
    const cnt = (k) => rows.filter((r) => r.st === k).length;
    return { name: rep, total: rows.length, zoned: [...m.values()].filter((c) => c.zoned).length, active: cnt('active'), quiet: cnt('quiet'), lost: cnt('lost'), never: cnt('never'), overdue: rows.filter((r) => r.overdue).length, sales: rows.reduce((a, r) => a + r.sales, 0), buyers: rows.filter((r) => r.orders).length, rows };
  }).filter((p) => p.total).sort((a, b) => b.sales - a.sales || b.total - a.total);
  return { people, bless };
}

export async function portfolioSection(cfg, ctx) {
  const { s, e } = ctx, today = todayC(), from = new Date(Date.parse(today) - 365 * DAY).toISOString().slice(0, 10);
  const safe = (p) => p.catch(() => []);
  let bless = false; try { bless = !!(await call(cfg, 'ir.model', 'search_count', [[['model', '=', 'bless.zone']]])); } catch (err) { bless = false; }
  const start = [s, from].sort()[0];
  const [orders, zones, levels] = await Promise.all([
    sr(cfg, 'sale.order', [['state', 'in', ['sale', 'done']], ['user_id', '!=', false], ['date_order', '>=', start + ' 00:00:00']], ['user_id', 'partner_id', 'date_order', 'amount_untaxed', ...(bless ? ['bless_channel'] : [])], { app: 'Sales', limit: 60000 }),
    bless ? safe(sr(cfg, 'bless.zone', [], ['name', 'user_id', 'team_id'], { limit: 300 })) : [],
    bless ? safe(sr(cfg, 'bless.discount.level', [['month', '=', today.slice(0, 8) + '01']], ['partner_id', 'band_id', 'reached', 'to_go'], { limit: 3000 })) : [],
  ]);
  const field = orders.filter((o) => !o.bless_channel); // Shopify and noon orders are not a rep's distributors
  const ids = [...new Set(field.map((o) => nid(o.partner_id)).filter(Boolean))];
  const pf = ['display_name', 'city', ...(bless ? ['bless_zone_id', 'bless_class', 'bless_outlet_type', 'bless_next_visit'] : [])];
  let partners = [];
  if (bless) partners = await safe(sr(cfg, 'res.partner', ['|', ['id', 'in', ids], ['bless_zone_id', '!=', false]], pf, { limit: 20000 }));
  else for (let i = 0; i < ids.length; i += 1000) partners.push(...(await safe(call(cfg, 'res.partner', 'read', [ids.slice(i, i + 1000), pf]))));
  const out = portfolio({ today, s, e, bless, zones, levels, partners, orders: field.map((o) => ({ rep: nm(o.user_id), partner: nid(o.partner_id), day: cairo(o.date_order), amount_untaxed: o.amount_untaxed })).filter((o) => o.day) });
  const COLS = [{ key: 'name', label: 'Distributor', fmt: 'str' }, ...(bless ? [{ key: 'zone', label: 'Zone', fmt: 'str' }, { key: 'cls', label: 'Class', fmt: 'str' }, { key: 'type', label: 'Type', fmt: 'str' }] : []), { key: 'city', label: 'City', fmt: 'str' }, { key: 'status', label: 'Status', fmt: 'str' }, { key: 'last', label: 'Last order', fmt: 'str' }, { key: 'sales', label: 'Sales in these dates', fmt: 'money' }, { key: 'orders', label: 'Orders', fmt: 'int' }, { key: 'avg', label: 'Average month', fmt: 'money' }, ...(bless ? [{ key: 'level', label: 'Level this month', fmt: 'str' }, { key: 'visit', label: 'Next visit', fmt: 'str' }] : [])];
  const rows = out.people.map((p) => ({
    name: p.name, total: p.total, active: p.active, quiet: p.quiet, lost: p.lost, never: p.never, overdue: bless ? p.overdue : null, buyers: p.buyers, sales: p.sales,
    breakdown: { plain: true, summary: [{ l: 'Distributors', v: p.total, f: 'int' }, ...(bless ? [{ l: 'In their zones', v: p.zoned, f: 'int' }] : []), { l: 'Ordered in these dates', v: p.buyers, f: 'int' }, { l: 'Active', v: p.active, f: 'int' }, { l: 'Gone quiet', v: p.quiet, f: 'int' }, { l: 'Lost', v: p.lost, f: 'int' }, { l: 'Never ordered', v: p.never, f: 'int' }],
      columns: COLS, rows: p.rows.slice(0, 400), more: Math.max(0, p.rows.length - 400) },
  }));
  return {
    columns: [{ key: 'name', label: 'Salesperson', fmt: 'str' }, { key: 'sales', label: 'Sales in these dates', fmt: 'money', bar: true }, { key: 'total', label: 'Distributors', fmt: 'int' }, { key: 'buyers', label: 'Ordered', fmt: 'int' }, { key: 'active', label: 'Active', fmt: 'int' }, { key: 'quiet', label: 'Gone quiet', fmt: 'int' }, { key: 'lost', label: 'Lost', fmt: 'int' }, { key: 'never', label: 'Never ordered', fmt: 'int' }, ...(bless ? [{ key: 'overdue', label: 'Visits overdue', fmt: 'int' }] : [])],
    rows, empty: 'No salesperson with distributors yet.',
  };
}
