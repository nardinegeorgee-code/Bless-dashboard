import { db, requireUser, HttpError } from './_lib.js';
import { odooConfig, call, sr, nm } from './_odoo.js';

/* Live map: salespeople share their position from the Hub app while it is open (working hours only).
   Only the Super Admin and the CEO see the map. Positions older than 90 days are deleted. */

const TZ = process.env.DASHBOARD_TZ || 'Africa/Cairo';
const DAY = 86400000;
const KEEP_DAYS = 90;
export const TRACK_HOURS = { from: 8, to: 20, off: [5] }; // 08:00 to 20:00 Cairo, not on Friday

let ready;
export function ensureTrack() {
  if (!ready) {
    const q = db();
    ready = (async () => {
      await q`CREATE TABLE IF NOT EXISTS loc_pings (id BIGSERIAL PRIMARY KEY, user_id TEXT NOT NULL, at BIGINT NOT NULL, lat DOUBLE PRECISION NOT NULL, lng DOUBLE PRECISION NOT NULL, acc REAL, speed REAL)`;
      await q`CREATE INDEX IF NOT EXISTS loc_pings_user_at ON loc_pings (user_id, at)`;
      await q`CREATE TABLE IF NOT EXISTS track_links (user_id TEXT PRIMARY KEY, odoo_name TEXT NOT NULL DEFAULT '', consent_at BIGINT)`;
      await q`DELETE FROM loc_pings WHERE at < ${Date.now() - KEEP_DAYS * DAY}`;
    })();
    ready.catch(() => { ready = null; });
  }
  return ready;
}

export const tracked = (u) => u && (u.role === 'salesperson' || (Array.isArray(u.reports) && u.reports.includes('track')));
const canSee = (u) => u && (u.role === 'super_admin' || u.role === 'ceo');

/** Metres between two points. */
export function dist(a, b) {
  const R = 6371000, r = Math.PI / 180, dLat = (b.lat - a.lat) * r, dLng = (b.lng - a.lng) * r;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}
export function cairoDay(ms) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(ms));
}
/** Start and end (ms) of a Cairo calendar day. */
function dayRange(day) {
  const guess = Date.parse(day + 'T00:00:00Z'), off = guess - Date.parse(new Date(guess).toLocaleString('en-US', { timeZone: TZ }) + ' UTC');
  return [guess + off, guess + off + DAY];
}

/** Pure: clean a day of points, measure the distance and find the stops (stayed within 120 m for 5 minutes or more). */
export function analyseDay(pts, { stopM = 120, stopMin = 5 } = {}) {
  const P = pts.filter((p) => !(p.acc > 300)).sort((a, b) => a.at - b.at);
  const clean = [];
  for (const p of P) {
    const prev = clean[clean.length - 1];
    if (prev) { const d = dist(prev, p), s = (p.at - prev.at) / 1000; if (s > 0 && d / s > 55) continue; } // a jump faster than 200 km/h is a bad fix
    clean.push(p);
  }
  let km = 0;
  for (let i = 1; i < clean.length; i++) { const d = dist(clean[i - 1], clean[i]); if (d > 25) km += d / 1000; } // ignore jitter
  const stops = [];
  let i = 0;
  while (i < clean.length) {
    let j = i + 1, cLat = clean[i].lat, cLng = clean[i].lng, n = 1;
    while (j < clean.length && dist({ lat: cLat, lng: cLng }, clean[j]) <= stopM) { cLat = (cLat * n + clean[j].lat) / (n + 1); cLng = (cLng * n + clean[j].lng) / (n + 1); n++; j++; }
    const mins = (clean[j - 1].at - clean[i].at) / 60000;
    if (mins >= stopMin) { stops.push({ lat: cLat, lng: cLng, from: clean[i].at, to: clean[j - 1].at, mins: Math.round(mins) }); i = j; } else i++;
  }
  return { points: clean, km: Math.round(km * 10) / 10, stops, first: clean[0] ? clean[0].at : null, last: clean.length ? clean[clean.length - 1] : null };
}

/** Odoo customers that have a map position (Odoo fills it from the address with "Geolocate", or by hand). Kept 30 minutes. */
let custCache = { at: 0, rows: [] };
async function customers() {
  if (Date.now() - custCache.at < 30 * 60000) return custCache.rows;
  const cfg = odooConfig(); if (cfg.missing.length) return [];
  try {
    const rows = await sr(cfg, 'res.partner', [['partner_latitude', '!=', 0], ['partner_longitude', '!=', 0]], ['display_name', 'partner_latitude', 'partner_longitude', 'city'], { limit: 8000 });
    custCache = { at: Date.now(), rows: rows.map((r) => ({ id: r.id, name: r.display_name, city: r.city || '', lat: r.partner_latitude, lng: r.partner_longitude })) };
  } catch (e) { custCache = { at: Date.now(), rows: [] }; }
  return custCache.rows;
}
function nearest(list, p, max = 250) {
  let best = null;
  for (const c of list) { const d = dist(c, p); if (d <= max && (!best || d < best.m)) best = { ...c, m: Math.round(d) }; }
  return best;
}

/** Salesperson names on Odoo orders of the last 90 days, for linking a Hub account to its Odoo name. Kept 30 minutes. */
let nameCache = { at: 0, names: [] };
async function odooNames() {
  if (Date.now() - nameCache.at < 30 * 60000) return nameCache.names;
  const cfg = odooConfig(); if (cfg.missing.length) return [];
  try {
    let meta = {}; try { meta = await call(cfg, 'sale.order', 'fields_get', [], { attributes: ['string', 'type'] }); } catch (e) { /* user_id */ }
    const f = ['user_id', ...Object.entries(meta).filter(([k, x]) => k !== 'user_id' && ['many2one', 'char'].includes(x.type) && /sales\s*-?\s*(person|rep|man|agent)/i.test(String(x.string)) && !/approv|status|state|stage|confirm|check|manag|leader|customer|partner|current/i.test(String(x.string))).map(([k]) => k)];
    const since = new Date(Date.now() - 90 * DAY).toISOString().slice(0, 10) + ' 00:00:00';
    const rows = await sr(cfg, 'sale.order', [['date_order', '>=', since]], f, { app: 'Sales', limit: 20000 });
    const set = new Set(); for (const r of rows) for (const k of f) { const v = Array.isArray(r[k]) ? nm(r[k]) : typeof r[k] === 'string' ? r[k].trim() : ''; if (v) set.add(v); }
    nameCache = { at: Date.now(), names: [...set].filter((n) => !/^(odoobot|__system__|public user)$/i.test(n)).sort() };
  } catch (e) { nameCache = { at: Date.now(), names: [] }; }
  return nameCache.names;
}

/** Confirmed orders of one Odoo salesperson on one day, to show which stops ended in an order. */
async function ordersOf(odooName, day) {
  const cfg = odooConfig(); if (cfg.missing.length || !odooName) return [];
  const [a, b] = dayRange(day), f = (ms) => new Date(ms).toISOString().slice(0, 19).replace('T', ' ');
  try {
    const rows = await sr(cfg, 'sale.order', [['state', 'in', ['sale', 'done']], ['date_order', '>=', f(a)], ['date_order', '<', f(b)]], ['name', 'partner_id', 'amount_untaxed', 'date_order', 'user_id'], { app: 'Sales', limit: 2000 });
    let meta = {}; try { meta = await call(cfg, 'sale.order', 'fields_get', [], { attributes: ['string', 'type'] }); } catch (e) { /* user_id */ }
    const extra = Object.entries(meta).filter(([k, x]) => k !== 'user_id' && ['many2one', 'char'].includes(x.type) && /sales\s*-?\s*(person|rep|man|agent)/i.test(String(x.string)) && !/approv|status|state|stage|confirm|check|manag|leader|customer|partner|current/i.test(String(x.string))).map(([k]) => k);
    const more = extra.length ? await sr(cfg, 'sale.order', [['id', 'in', rows.map((r) => r.id)]], ['id', ...extra], { limit: 2000 }) : [];
    const M = new Map(more.map((r) => [r.id, r]));
    const v = (x) => (Array.isArray(x) ? nm(x) : typeof x === 'string' ? x.trim() : '');
    return rows.filter((o) => { const e = M.get(o.id) || {}; const names = [...extra.map((k) => v(e[k])), nm(o.user_id)].filter(Boolean); return names[0] === odooName; })
      .map((o) => ({ name: o.name, customer: nm(o.partner_id), amount: o.amount_untaxed, at: Date.parse(String(o.date_order).replace(' ', 'T') + 'Z') }));
  } catch (e) { return []; }
}

export async function trackApi(req, res) {
  await ensureTrack();
  const u = await requireUser(req), q = db(), what = String(req.query.lt);

  if (req.method === 'POST' && what === 'ping') {
    if (!tracked(u)) return res.json({ ok: true, tracked: false });
    const pts = (Array.isArray(req.body?.pts) ? req.body.pts : []).slice(-60).map((p) => ({ at: Math.round(Number(p.at)), lat: Number(p.lat), lng: Number(p.lng), acc: Number(p.acc) || null, speed: Number.isFinite(Number(p.speed)) ? Number(p.speed) : null }))
      .filter((p) => p.at > Date.now() - 2 * DAY && p.at < Date.now() + 120000 && Math.abs(p.lat) <= 90 && Math.abs(p.lng) <= 180 && (p.lat || p.lng));
    for (const p of pts) await q`INSERT INTO loc_pings (user_id, at, lat, lng, acc, speed) VALUES (${u.id}, ${p.at}, ${p.lat}, ${p.lng}, ${p.acc}, ${p.speed})`;
    if (req.body?.consent) await q`INSERT INTO track_links (user_id, consent_at) VALUES (${u.id}, ${Date.now()}) ON CONFLICT (user_id) DO UPDATE SET consent_at = COALESCE(track_links.consent_at, EXCLUDED.consent_at)`;
    return res.json({ ok: true, tracked: true, saved: pts.length, hours: TRACK_HOURS });
  }
  if (req.method === 'POST' && what === 'link') {
    if (u.role !== 'super_admin') throw new HttpError(403, 'Only the Super Admin can do that.');
    const id = String(req.body?.userId || ''), name = String(req.body?.odooName || '').trim().slice(0, 120);
    if (!id) throw new HttpError(400, 'Pick a person.');
    await q`INSERT INTO track_links (user_id, odoo_name) VALUES (${id}, ${name}) ON CONFLICT (user_id) DO UPDATE SET odoo_name = EXCLUDED.odoo_name`;
    return res.json({ ok: true });
  }
  if (req.method === 'POST' && what === 'track-user') {
    if (u.role !== 'super_admin') throw new HttpError(403, 'Only the Super Admin can do that.');
    const id = String(req.body?.userId || ''), x = (await q`SELECT id, reports FROM users WHERE id = ${id}`)[0];
    if (!x) throw new HttpError(404, 'No such user.');
    const r = new Set(Array.isArray(x.reports) ? x.reports : []); if (req.body?.on) r.add('track'); else r.delete('track');
    await q`UPDATE users SET reports = ${JSON.stringify([...r])}::jsonb WHERE id = ${id}`;
    return res.json({ ok: true });
  }
  if (what === 'me') return res.json({ tracked: tracked(u), hours: TRACK_HOURS });
  if (!canSee(u)) throw new HttpError(403, 'The live map is for the Super Admin and the CEO.');

  const users = (await q`SELECT id, username, role, reports, avatar FROM users`).filter(tracked);
  const links = new Map((await q`SELECT user_id, odoo_name, consent_at FROM track_links`).map((r) => [r.user_id, r]));
  const now = Date.now(), today = cairoDay(now);

  if (what === 'live') {
    const [a] = dayRange(today);
    const rows = await q`SELECT user_id, at, lat, lng, acc, speed FROM loc_pings WHERE at >= ${a} ORDER BY at`;
    const by = new Map(); for (const r of rows) { if (!by.has(r.user_id)) by.set(r.user_id, []); by.get(r.user_id).push({ at: Number(r.at), lat: r.lat, lng: r.lng, acc: r.acc, speed: r.speed }); }
    const lastEver = new Map((await q`SELECT DISTINCT ON (user_id) user_id, at, lat, lng FROM loc_pings ORDER BY user_id, at DESC`).map((r) => [r.user_id, { at: Number(r.at), lat: r.lat, lng: r.lng }]));
    const people = users.map((x) => {
      const d = analyseDay(by.get(x.id) || []), last = d.last || lastEver.get(x.id) || null, L = links.get(x.id) || {};
      const recent = d.points.filter((p) => p.at > now - 5 * 60000), moved = recent.length > 1 ? dist(recent[0], recent[recent.length - 1]) : 0;
      const ago = last ? now - last.at : null;
      const status = ago === null ? 'never' : ago > 10 * 60000 ? (cairoDay(last.at) === today ? 'seen' : 'away') : moved > 150 || (last.speed || 0) > 2 ? 'moving' : 'still';
      const open = d.stops.length && d.last && d.stops[d.stops.length - 1].to === d.last.at ? d.stops[d.stops.length - 1] : null;
      return { id: x.id, name: x.username, avatar: x.avatar, odooName: L.odoo_name || '', consent: !!L.consent_at, status, last, km: d.km, stops: d.stops.length, startedAt: d.first, here: open ? open.mins : null };
    });
    const names = await odooNames(), linked = new Set(people.map((p) => p.odooName).filter(Boolean)), hubNames = new Set(people.map((p) => p.name.toLowerCase()));
    const missing = names.filter((n) => !linked.has(n) && !hubNames.has(n.toLowerCase()) && !/shared login|desk|no salesperson/i.test(n));
    const others = (await q`SELECT id, username, role FROM users`).filter((x) => !tracked(x) && !['super_admin', 'ceo'].includes(x.role)).map((x) => ({ id: x.id, name: x.username, role: x.role }));
    return res.json({ people, today, hours: TRACK_HOURS, asOf: now, odooNames: u.role === 'super_admin' ? names : [], missing, others: u.role === 'super_admin' ? others : [] });
  }

  if (what === 'day') {
    const id = String(req.query.user || ''), day = /^\d{4}-\d{2}-\d{2}$/.test(String(req.query.date)) ? String(req.query.date) : today;
    const x = users.find((y) => y.id === id); if (!x) throw new HttpError(404, 'That person is not tracked.');
    const [a, b] = dayRange(day);
    const rows = await q`SELECT at, lat, lng, acc, speed FROM loc_pings WHERE user_id = ${id} AND at >= ${a} AND at < ${b} ORDER BY at`;
    const d = analyseDay(rows.map((r) => ({ at: Number(r.at), lat: r.lat, lng: r.lng, acc: r.acc, speed: r.speed })));
    const L = links.get(id) || {}, [cs, orders] = await Promise.all([customers(), ordersOf(L.odoo_name, day)]);
    const stops = d.stops.map((s) => {
      const c = nearest(cs, s), o = orders.filter((o) => c && o.customer === c.name);
      return { ...s, customer: c ? { name: c.name, city: c.city, m: c.m } : null, orders: o };
    });
    const step = Math.max(1, Math.ceil(d.points.length / 1500));
    return res.json({ id, name: x.username, odooName: L.odoo_name || '', day, km: d.km, first: d.first, last: d.last, path: d.points.filter((p, i) => i % step === 0 || i === d.points.length - 1).map((p) => [Math.round(p.lat * 1e5) / 1e5, Math.round(p.lng * 1e5) / 1e5, p.at]), stops, orders, customersWithPlace: cs.length });
  }
  throw new HttpError(400, 'Unknown request.');
}
