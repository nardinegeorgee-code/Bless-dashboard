/**
 * Team Monitor: shift status, app and website use, activity intensity, screenshots, remote controls and policies.
 * Routed through /api/data?tm=... (the Hobby plan has no free function slots).
 *
 *  People with the hub open (web / phone):   POST ?tm=1  action shift-start | break | resume | shift-end | beat | ack
 *  Desktop and mobile agents (device token):  POST ?tm=agent  action pair | beat | shot     (Authorization: Bearer <token>)
 *  Managers (grant 'monitor', screenshots also 'monitor_screens'; the Super Admin always):
 *    GET  ?tm=board | day&user=&date= | rules | img&id=      POST ?tm=1 action nudge | clockout | end-idle | snapshot |
 *         policy-save | rule-save | rule-delete | pair-code | device-revoke | alerts-seen | demo | demo-clear
 *
 * Privacy: devices are company devices and the tray icon is always visible; no keystroke content is ever sent,
 * only counts; URLs are kept without their query string; screenshots are deleted after the retention period
 * and are only served through this endpoint to people allowed to see them.
 */
import crypto from 'node:crypto';
import { put, del } from '@vercel/blob';
import { db, rid, getUser, HttpError } from './_lib.js';

const DAY = 86400000, MIN = 60000;
const TZ = process.env.DASHBOARD_TZ || 'Africa/Cairo';
const OFFLINE_AFTER = 3 * MIN; // no heartbeat for 3 minutes = offline
const KEEP_ACTIVITY_DAYS = 180;

export const DEFAULT_POLICY = {
  days: [0, 1, 2, 3, 4, 6], // Sunday to Thursday and Saturday (Friday off)
  from: '09:00', to: '17:00',
  idleMin: 5, // no input for 5 minutes = idle
  autoEndIdleMin: 60, // an idle session is ended after 60 minutes
  shotEvery: 10, // minutes between automatic screenshots (0 = off)
  blur: true, // blur automatic screenshots
  retentionDays: 14, // screenshots are deleted after this many days
  alertBlocked: true, // alert managers when a blocked app or site is opened
  outsideShift: false, // keep tracking outside shift hours
};
const POLICY_KEYS = Object.keys(DEFAULT_POLICY);

export const DEFAULT_RULES = [
  ...['figma', 'photoshop', 'illustrator', 'premiere', 'after effects', 'capcut', 'canva', 'lightroom', 'excel', 'word', 'powerpoint', 'outlook', 'odoo', 'slack', 'teams', 'zoom', 'notion'].map((p) => ['app', p, 'productive']),
  ...['business.facebook.com', 'adsmanager.facebook.com', 'admin.shopify.com', 'docs.google.com', 'sheets.google.com', 'drive.google.com', 'mail.google.com', 'canva.com', 'figma.com', 'odoo.com', 'bless-dashboard'].map((p) => ['domain', p, 'productive']),
  ...['youtube.com', 'netflix.com', 'tiktok.com', 'shahid.mbc.net', 'twitch.tv', 'steam'].map((p) => ['domain', p, 'unproductive']),
  ...['steam', 'spotify', 'netflix'].map((p) => ['app', p, 'unproductive']),
];

/* ---------- schema ---------- */
let ready;
export function ensureMonitor() {
  if (!ready) {
    const q = db();
    ready = (async () => {
      await q`CREATE TABLE IF NOT EXISTS tm_devices (id TEXT PRIMARY KEY, user_id TEXT NOT NULL, kind TEXT NOT NULL, name TEXT NOT NULL DEFAULT '', os TEXT NOT NULL DEFAULT '',
        token_hash TEXT, pair_code TEXT, pair_expires BIGINT, created_at BIGINT NOT NULL, last_seen BIGINT, last_ip TEXT, agent_version TEXT, revoked BOOLEAN NOT NULL DEFAULT FALSE, demo BOOLEAN NOT NULL DEFAULT FALSE)`;
      await q`CREATE INDEX IF NOT EXISTS tm_devices_user ON tm_devices (user_id)`;
      await q`CREATE TABLE IF NOT EXISTS tm_sessions (id TEXT PRIMARY KEY, user_id TEXT NOT NULL, device_id TEXT NOT NULL, started_at BIGINT NOT NULL, ended_at BIGINT, ended_by TEXT,
        state TEXT NOT NULL DEFAULT 'active', state_since BIGINT NOT NULL, last_beat BIGINT NOT NULL, demo BOOLEAN NOT NULL DEFAULT FALSE)`;
      await q`CREATE INDEX IF NOT EXISTS tm_sessions_user ON tm_sessions (user_id, started_at)`;
      await q`CREATE TABLE IF NOT EXISTS tm_activity (id BIGSERIAL PRIMARY KEY, user_id TEXT NOT NULL, device_id TEXT NOT NULL, session_id TEXT, at BIGINT NOT NULL, secs INT NOT NULL,
        state TEXT NOT NULL, app TEXT NOT NULL DEFAULT '', title TEXT NOT NULL DEFAULT '', url TEXT NOT NULL DEFAULT '', domain TEXT NOT NULL DEFAULT '', category TEXT NOT NULL DEFAULT 'neutral',
        blocked BOOLEAN NOT NULL DEFAULT FALSE, keys INT NOT NULL DEFAULT 0, clicks INT NOT NULL DEFAULT 0, moves INT NOT NULL DEFAULT 0, touches INT NOT NULL DEFAULT 0, idle_secs INT NOT NULL DEFAULT 0, demo BOOLEAN NOT NULL DEFAULT FALSE)`;
      await q`CREATE INDEX IF NOT EXISTS tm_activity_user_at ON tm_activity (user_id, at)`;
      await q`CREATE TABLE IF NOT EXISTS tm_screens (id TEXT PRIMARY KEY, user_id TEXT NOT NULL, device_id TEXT NOT NULL, at BIGINT NOT NULL, url TEXT NOT NULL, blurred BOOLEAN NOT NULL DEFAULT TRUE,
        reason TEXT NOT NULL DEFAULT 'auto', app TEXT NOT NULL DEFAULT '', title TEXT NOT NULL DEFAULT '', expires_at BIGINT NOT NULL, demo BOOLEAN NOT NULL DEFAULT FALSE)`;
      await q`CREATE INDEX IF NOT EXISTS tm_screens_user_at ON tm_screens (user_id, at)`;
      await q`CREATE TABLE IF NOT EXISTS tm_policies (scope TEXT NOT NULL, scope_id TEXT NOT NULL DEFAULT '', policy JSONB NOT NULL, updated_at BIGINT NOT NULL, updated_by TEXT, PRIMARY KEY (scope, scope_id))`;
      await q`CREATE TABLE IF NOT EXISTS tm_rules (id TEXT PRIMARY KEY, match_type TEXT NOT NULL, pattern TEXT NOT NULL, category TEXT NOT NULL, blocked BOOLEAN NOT NULL DEFAULT FALSE,
        scope TEXT NOT NULL DEFAULT 'all', scope_id TEXT NOT NULL DEFAULT '', created_at BIGINT NOT NULL)`;
      await q`CREATE TABLE IF NOT EXISTS tm_alerts (id BIGSERIAL PRIMARY KEY, user_id TEXT NOT NULL, at BIGINT NOT NULL, kind TEXT NOT NULL, detail JSONB NOT NULL DEFAULT '{}', seen_at BIGINT, demo BOOLEAN NOT NULL DEFAULT FALSE)`;
      await q`CREATE INDEX IF NOT EXISTS tm_alerts_at ON tm_alerts (at)`;
      await q`CREATE TABLE IF NOT EXISTS tm_commands (id TEXT PRIMARY KEY, user_id TEXT NOT NULL, device_id TEXT, kind TEXT NOT NULL, payload JSONB NOT NULL DEFAULT '{}', created_at BIGINT NOT NULL,
        created_by TEXT, delivered_at BIGINT, done_at BIGINT, result JSONB)`;
      await q`CREATE INDEX IF NOT EXISTS tm_commands_user ON tm_commands (user_id, created_at)`;
      const [{ n }] = await q`SELECT COUNT(*)::int AS n FROM tm_rules`;
      if (!n) for (const [t, p, c] of DEFAULT_RULES) await q`INSERT INTO tm_rules (id, match_type, pattern, category, created_at) VALUES (${rid('r')}, ${t}, ${p}, ${c}, ${Date.now()})`;
      await cleanup(q);
    })();
    ready.catch(() => { ready = null; });
  }
  return ready;
}

/** Delete expired screenshots (and their files) and old activity. */
async function cleanup(q) {
  const now = Date.now(), old = await q`SELECT id, url, demo FROM tm_screens WHERE expires_at < ${now} LIMIT 500`;
  const files = old.filter((s) => !s.demo && /^https?:/.test(s.url)).map((s) => s.url);
  if (files.length) { try { await del(files); } catch (e) { /* removed next time */ } }
  if (old.length) await q`DELETE FROM tm_screens WHERE id = ANY(${old.map((s) => s.id)})`;
  await q`DELETE FROM tm_activity WHERE at < ${now - KEEP_ACTIVITY_DAYS * DAY}`;
  await q`DELETE FROM tm_alerts WHERE at < ${now - KEEP_ACTIVITY_DAYS * DAY}`;
  await q`DELETE FROM tm_commands WHERE created_at < ${now - 30 * DAY}`;
}

/* ---------- pure helpers (tested without a database) ---------- */
export const hashToken = (t) => crypto.createHash('sha256').update(String(t)).digest('hex');
export function cleanUrl(u) {
  try { const x = new URL(String(u)); return { url: (x.origin + x.pathname).slice(0, 200), domain: x.hostname.replace(/^www\./, '').toLowerCase() }; } catch (e) { return { url: '', domain: '' }; }
}
/** The policy for a person: everyone, then their role, then them. */
export function policyFor(rows, user) {
  const pick = (scope, id) => (rows.find((r) => r.scope === scope && r.scope_id === id) || {}).policy || {};
  return { ...DEFAULT_POLICY, ...pick('all', ''), ...pick('role', user.role), ...pick('user', user.id) };
}
export function cleanPolicy(p) {
  const out = {};
  for (const k of POLICY_KEYS) if (p && p[k] !== undefined && p[k] !== null && p[k] !== '') {
    const d = DEFAULT_POLICY[k], v = p[k];
    if (typeof d === 'boolean') out[k] = !!v;
    else if (typeof d === 'number') { const n = Math.round(Number(v)); if (Number.isFinite(n)) out[k] = Math.max(0, Math.min(k === 'retentionDays' ? 365 : 1440, n)); }
    else if (Array.isArray(d)) out[k] = [...new Set((Array.isArray(v) ? v : []).map(Number).filter((n) => n >= 0 && n <= 6))];
    else if (/^\d{2}:\d{2}$/.test(String(v))) out[k] = String(v);
  }
  return out;
}
/** Productive / neutral / unproductive and blocked, from the most specific matching rule (person > role > everyone). */
export function categorize(rules, user, { app, domain, title }) {
  const a = String(app || '').toLowerCase(), d = String(domain || '').toLowerCase(), t = String(title || '').toLowerCase();
  const rank = (r) => (r.scope === 'user' ? 3 : r.scope === 'role' ? 2 : 1) * 10 + (r.match_type === 'domain' ? 3 : r.match_type === 'app' ? 2 : 1);
  let best = null;
  for (const r of rules) {
    if (r.scope === 'user' && r.scope_id !== user.id) continue;
    if (r.scope === 'role' && r.scope_id !== user.role) continue;
    const p = String(r.pattern || '').toLowerCase(); if (!p) continue;
    const hit = r.match_type === 'domain' ? d && (d === p || d.endsWith('.' + p) || d.includes(p)) : r.match_type === 'app' ? a.includes(p) : t.includes(p);
    if (hit && (!best || rank(r) > rank(best) || (rank(r) === rank(best) && p.length > String(best.pattern).length))) best = r; // the more specific address wins a tie
  }
  return { category: best ? best.category : 'neutral', blocked: !!(best && best.blocked) };
}
/** Input intensity 0-100 for a stretch of time: about one input a second is full. */
export const intensity = (s) => { const ev = (s.keys || 0) + 2 * (s.clicks || 0) + (s.moves || 0) / 10 + 2 * (s.touches || 0); return s.secs ? Math.min(100, Math.round((ev / s.secs) * 100)) : 0; };
const fmtDay = new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' });
export const dayOf = (ms) => fmtDay.format(new Date(ms));
/** Start of a local day in ms (the timezone offset is found from the clock at noon that day). */
export function dayStart(day) {
  const noon = Date.parse(day + 'T12:00:00Z'), parts = new Intl.DateTimeFormat('en-GB', { timeZone: TZ, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(noon)).split(':').map(Number);
  const offset = (parts[0] * 60 + parts[1] - 12 * 60) * MIN;
  return Date.parse(day + 'T00:00:00Z') - offset;
}
/** Summarise a day of activity rows into totals, 10-minute blocks and app / site lists. */
export function summarise(rows, start) {
  const blocks = Array.from({ length: 144 }, () => ({ act: 0, idle: 0, brk: 0, p: 0, n: 0, u: 0, ev: { keys: 0, clicks: 0, moves: 0, touches: 0, secs: 0 } }));
  const apps = new Map(), sites = new Map(), tot = { active: 0, idle: 0, brk: 0, productive: 0, neutral: 0, unproductive: 0 }, ev = { keys: 0, clicks: 0, moves: 0, touches: 0, secs: 0 };
  for (const r of rows) {
    const i = Math.floor((Number(r.at) - start) / (10 * MIN)); if (i < 0 || i > 143) continue;
    const b = blocks[i], secs = Number(r.secs), idle = Math.min(secs, Number(r.idle_secs) || 0), act = r.state === 'break' ? 0 : secs - idle;
    if (r.state === 'break') { b.brk += secs; tot.brk += secs; continue; }
    b.act += act; b.idle += idle; tot.active += act; tot.idle += idle;
    const c = r.category === 'productive' ? 'p' : r.category === 'unproductive' ? 'u' : 'n'; b[c] += act; tot[r.category === 'productive' ? 'productive' : r.category === 'unproductive' ? 'unproductive' : 'neutral'] += act;
    for (const k of ['keys', 'clicks', 'moves', 'touches']) { b.ev[k] += Number(r[k]) || 0; ev[k] += Number(r[k]) || 0; }
    b.ev.secs += act; ev.secs += act;
    if (act > 0) {
      const a = apps.get(r.app || 'Unknown') || { name: r.app || 'Unknown', secs: 0, cs: {}, titles: new Map() }; a.secs += act; a.cs[r.category] = (a.cs[r.category] || 0) + act; if (r.title) a.titles.set(r.title, (a.titles.get(r.title) || 0) + act); apps.set(a.name, a);
      if (r.domain) { const s = sites.get(r.domain) || { name: r.domain, secs: 0, cs: {}, blocked: false }; s.secs += act; s.cs[r.category] = (s.cs[r.category] || 0) + act; s.blocked = s.blocked || r.blocked; sites.set(r.domain, s); }
    }
  }
  // An app or site is labelled by where its time went: one category if it has at least 75% of the time,
  // otherwise "mixed" (a browser used for both Ads Manager and YouTube), with the split.
  const labelOf = (cs, secs) => {
    const parts = Object.entries(cs).filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]);
    if (!parts.length) return { category: 'neutral', split: null };
    if (parts[0][1] >= 0.75 * secs) return { category: parts[0][0], split: null };
    return { category: 'mixed', split: Object.fromEntries(parts.map(([k, v]) => [k, Math.round((v / secs) * 100)])) };
  };
  const list = (m) => [...m.values()].sort((a, b) => b.secs - a.secs).slice(0, 25).map((x) => ({ name: x.name, secs: x.secs, ...labelOf(x.cs, x.secs), blocked: !!x.blocked, top: x.titles ? [...x.titles.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3).map((t) => t[0]) : undefined }));
  return {
    tot, intensity: intensity(ev), productivity: tot.active ? Math.round((tot.productive / tot.active) * 100) : null,
    blocks: blocks.map((b) => (b.act + b.idle + b.brk === 0 ? null : { s: b.brk >= b.act + b.idle ? 'break' : b.idle > b.act ? 'idle' : 'active', c: b.p >= b.n && b.p >= b.u ? 'productive' : b.u > b.n ? 'unproductive' : 'neutral', i: intensity(b.ev) })),
    apps: list(apps), sites: list(sites),
  };
}

/* ---------- access ---------- */
const isSA = (u) => u && u.role === 'super_admin';
const canMonitor = (u) => isSA(u) || (u && Array.isArray(u.reports) && u.reports.includes('monitor'));
const canScreens = (u) => isSA(u) || (u && Array.isArray(u.reports) && u.reports.includes('monitor_screens'));
async function deviceFromToken(req, q) {
  const h = String(req.headers.authorization || ''), tok = h.startsWith('Bearer ') ? h.slice(7).trim() : '';
  if (!tok) throw new HttpError(401, 'Missing device token.');
  const [d] = await q`SELECT * FROM tm_devices WHERE token_hash = ${hashToken(tok)} AND NOT revoked`;
  if (!d) throw new HttpError(401, 'This device is not paired or was removed.');
  const [u] = await q`SELECT id, username, role, reports FROM users WHERE id = ${d.user_id}`;
  if (!u) throw new HttpError(403, 'This person no longer exists.');
  return { d, u };
}
const ipOf = (req) => String(req.headers['x-forwarded-for'] || '').split(',')[0].trim() || String(req.headers['x-real-ip'] || '');

/* ---------- writes shared by agents and the hub ---------- */
async function loadRules(q) { return q`SELECT * FROM tm_rules ORDER BY created_at`; }
async function loadPolicies(q) { return q`SELECT * FROM tm_policies`; }

async function openSession(q, u, d, state = 'active') {
  const now = Date.now(), [s] = await q`SELECT * FROM tm_sessions WHERE user_id = ${u.id} AND device_id = ${d.id} AND ended_at IS NULL ORDER BY started_at DESC LIMIT 1`;
  if (s && now - Number(s.last_beat) < 30 * MIN) return s;
  if (s) await q`UPDATE tm_sessions SET ended_at = ${Number(s.last_beat)}, ended_by = 'offline' WHERE id = ${s.id}`;
  const id = rid('s');
  const [n] = await q`INSERT INTO tm_sessions (id, user_id, device_id, started_at, state, state_since, last_beat) VALUES (${id}, ${u.id}, ${d.id}, ${now}, ${state}, ${now}, ${now}) RETURNING *`;
  return n;
}

/** A heartbeat: store samples, update the state, raise alerts, hand back the policy and any waiting commands. */
async function beat(q, u, d, body, req) {
  const now = Date.now(), [rules, pols] = await Promise.all([loadRules(q), loadPolicies(q)]), pol = policyFor(pols, u);
  let s = await openSession(q, u, d, body.state === 'break' ? 'break' : 'active');
  const samples = (Array.isArray(body.samples) ? body.samples : []).slice(0, 120);
  let last = null;
  for (const x of samples) {
    const at = Math.min(now, Math.max(now - 2 * DAY, Number(x.at) || now)), secs = Math.max(1, Math.min(600, Math.round(Number(x.secs) || 60)));
    const { url, domain } = cleanUrl(x.url || ''), app = String(x.app || '').slice(0, 80), title = String(x.title || '').slice(0, 200);
    const state = x.state === 'break' ? 'break' : 'active', cat = categorize(rules, u, { app, domain, title });
    await q`INSERT INTO tm_activity (user_id, device_id, session_id, at, secs, state, app, title, url, domain, category, blocked, keys, clicks, moves, touches, idle_secs)
      VALUES (${u.id}, ${d.id}, ${s.id}, ${at}, ${secs}, ${state}, ${app}, ${title}, ${url}, ${domain}, ${cat.category}, ${cat.blocked}, ${Math.max(0, Number(x.keys) | 0)}, ${Math.max(0, Number(x.clicks) | 0)}, ${Math.max(0, Number(x.moves) | 0)}, ${Math.max(0, Number(x.touches) | 0)}, ${Math.max(0, Math.min(secs, Number(x.idle) | 0))})`;
    if (cat.blocked && pol.alertBlocked) {
      const [recent] = await q`SELECT id FROM tm_alerts WHERE user_id = ${u.id} AND kind = 'blocked' AND at > ${now - 15 * MIN} AND detail->>'what' = ${domain || app}`;
      if (!recent) await q`INSERT INTO tm_alerts (user_id, at, kind, detail) VALUES (${u.id}, ${now}, 'blocked', ${JSON.stringify({ what: domain || app, title, device: d.name || d.kind })})`;
    }
    last = { app, title, domain, idle: Number(x.idle) || 0, secs };
  }
  // state: break if asked, idle if the last stretch had no input for the idle threshold
  let state = body.state === 'break' ? 'break' : 'active';
  if (state !== 'break' && (Number(body.idleSecs) || (last && last.idle >= last.secs ? last.idle : 0)) >= pol.idleMin * 60) state = 'idle';
  const since = state === s.state ? Number(s.state_since) : now;
  if (state === 'idle' && s.state !== 'idle') await q`INSERT INTO tm_alerts (user_id, at, kind, detail) VALUES (${u.id}, ${now}, 'idle', ${JSON.stringify({ device: d.name || d.kind })})`;
  if (state === 'idle' && pol.autoEndIdleMin && now - since >= pol.autoEndIdleMin * MIN) {
    await q`UPDATE tm_sessions SET ended_at = ${now}, ended_by = 'idle', state = 'ended', last_beat = ${now} WHERE id = ${s.id}`;
    await q`INSERT INTO tm_alerts (user_id, at, kind, detail) VALUES (${u.id}, ${now}, 'auto-ended', ${JSON.stringify({ minutes: pol.autoEndIdleMin })})`;
  } else {
    await q`UPDATE tm_sessions SET state = ${state}, state_since = ${since}, last_beat = ${now} WHERE id = ${s.id}`;
  }
  await q`UPDATE tm_devices SET last_seen = ${now}, last_ip = ${ipOf(req)}, agent_version = ${String(body.version || '').slice(0, 20) || null} WHERE id = ${d.id}`;
  for (const a of (Array.isArray(body.acks) ? body.acks : []).slice(0, 20)) await q`UPDATE tm_commands SET done_at = ${now}, result = ${JSON.stringify({ ok: !!a.ok, note: String(a.note || '').slice(0, 200) })} WHERE id = ${String(a.id)} AND user_id = ${u.id}`;
  const cmds = await q`UPDATE tm_commands SET delivered_at = ${now} WHERE user_id = ${u.id} AND (device_id IS NULL OR device_id = ${d.id}) AND delivered_at IS NULL AND created_at > ${now - DAY} RETURNING id, kind, payload`;
  if (cmds.some((c) => c.kind === 'clockout')) await q`UPDATE tm_sessions SET ended_at = ${now}, ended_by = 'admin', state = 'ended' WHERE user_id = ${u.id} AND ended_at IS NULL`;
  return { policy: pol, commands: cmds.map((c) => ({ id: c.id, kind: c.kind, payload: c.payload })), serverTime: now, state };
}

/* ---------- the board and a person's day ---------- */
async function board(q) {
  const now = Date.now(), today = dayOf(now), start = dayStart(today);
  const [users, devices, sessions, act, alerts, pings] = await Promise.all([
    q`SELECT id, username, role, avatar FROM users WHERE role <> 'super_admin' ORDER BY username`,
    q`SELECT id, user_id, kind, name, os, last_seen, last_ip, revoked, demo FROM tm_devices WHERE NOT revoked`,
    q`SELECT * FROM tm_sessions WHERE ended_at IS NULL OR started_at >= ${start}`,
    q`SELECT user_id, at, secs, state, app, title, domain, category, blocked, keys, clicks, moves, touches, idle_secs FROM tm_activity WHERE at >= ${start}`,
    q`SELECT id, user_id, at, kind, detail, seen_at FROM tm_alerts WHERE at >= ${now - 2 * DAY} ORDER BY at DESC LIMIT 60`,
    q`SELECT DISTINCT ON (user_id) user_id, at, lat, lng FROM loc_pings WHERE at >= ${start} ORDER BY user_id, at DESC`.catch(() => []),
  ]);
  if (devices.some((d) => d.demo && isDemoId(d.user_id))) { users.push(...DEMO_PEOPLE.map((p) => ({ ...p, sample: true }))); users.sort((a, b) => a.username.localeCompare(b.username)); }
  const byUser = (arr) => { const m = new Map(); for (const x of arr) { const a = m.get(x.user_id) || []; a.push(x); m.set(x.user_id, a); } return m; };
  const dU = byUser(devices), sU = byUser(sessions), aU = byUser(act), pU = new Map(pings.map((p) => [p.user_id, p]));
  const people = users.map((u) => {
    const ss = (sU.get(u.id) || []).sort((a, b) => Number(b.last_beat) - Number(a.last_beat)), open = ss.find((s) => !s.ended_at);
    const live = open && (open.demo || now - Number(open.last_beat) < OFFLINE_AFTER) ? open : null, dev = live ? (dU.get(u.id) || []).find((d) => d.id === live.device_id) : null;
    const rows = (aU.get(u.id) || []).sort((a, b) => Number(a.at) - Number(b.at)), sum = summarise(rows, start), lastRow = rows[rows.length - 1];
    const recent = rows.filter((r) => Number(r.at) >= now - 30 * MIN);
    return { id: u.id, name: u.username, role: u.role, avatar: u.avatar || null, sample: !!u.sample,
      state: live ? live.state : 'offline', since: live ? Number(live.state_since) : open ? Number(open.last_beat) : ss[0] ? Number(ss[0].ended_at || ss[0].last_beat) : null,
      device: dev ? { kind: dev.kind, name: dev.name, os: dev.os, ip: dev.last_ip } : null, devices: (dU.get(u.id) || []).length,
      now: live && lastRow ? { app: lastRow.app, title: lastRow.title, domain: lastRow.domain, category: lastRow.category, blocked: lastRow.blocked } : null,
      firstAt: ss.length ? Math.min(...ss.map((s) => Number(s.started_at)).filter((x) => x >= start)) || null : null,
      tot: sum.tot, productivity: sum.productivity, intensity: sum.intensity, recentIntensity: intensity({ secs: recent.reduce((a, r) => a + Number(r.secs) - Number(r.idle_secs), 0), keys: recent.reduce((a, r) => a + Number(r.keys), 0), clicks: recent.reduce((a, r) => a + Number(r.clicks), 0), moves: recent.reduce((a, r) => a + Number(r.moves), 0), touches: recent.reduce((a, r) => a + Number(r.touches), 0) }),
      spark: sum.blocks.slice(Math.max(0, Math.floor((now - start) / (10 * MIN)) - 17), Math.floor((now - start) / (10 * MIN)) + 1),
      loc: pU.get(u.id) ? { at: Number(pU.get(u.id).at), lat: pU.get(u.id).lat, lng: pU.get(u.id).lng } : null };
  });
  return { now, today, people, alerts: alerts.map((a) => ({ id: Number(a.id), user: a.user_id, at: Number(a.at), kind: a.kind, detail: a.detail, seen: !!a.seen_at })) };
}

async function dayDetail(q, me, userId, day) {
  const d = /^\d{4}-\d{2}-\d{2}$/.test(String(day)) ? String(day) : dayOf(Date.now()), start = dayStart(d), end = start + DAY;
  const [u] = isDemoId(userId) ? [demoPerson(userId)] : await q`SELECT id, username, role, avatar FROM users WHERE id = ${userId}`;
  if (!u) throw new HttpError(404, 'Person not found.');
  const [rows, sessions, shots, alerts, cmds, devices, pols] = await Promise.all([
    q`SELECT * FROM tm_activity WHERE user_id = ${u.id} AND at >= ${start} AND at < ${end} ORDER BY at`,
    q`SELECT * FROM tm_sessions WHERE user_id = ${u.id} AND started_at < ${end} AND COALESCE(ended_at, last_beat) >= ${start} ORDER BY started_at`,
    canScreens(me) ? q`SELECT id, at, blurred, reason, app, title FROM tm_screens WHERE user_id = ${u.id} AND at >= ${start} AND at < ${end} ORDER BY at` : Promise.resolve(null),
    q`SELECT id, at, kind, detail FROM tm_alerts WHERE user_id = ${u.id} AND at >= ${start} AND at < ${end} ORDER BY at DESC`,
    q`SELECT id, kind, created_at, delivered_at, done_at, result FROM tm_commands WHERE user_id = ${u.id} AND created_at >= ${start} ORDER BY created_at DESC LIMIT 20`,
    q`SELECT id, kind, name, os, last_seen, last_ip, created_at, agent_version FROM tm_devices WHERE user_id = ${u.id} AND NOT revoked ORDER BY created_at`,
    loadPolicies(q),
  ]);
  const sum = summarise(rows, start);
  return { user: { id: u.id, name: u.username, role: u.role, avatar: u.avatar || null, sample: isDemoId(u.id) }, day: d, start, ...sum, policy: policyFor(pols, u),
    sessions: sessions.map((s) => ({ id: s.id, start: Number(s.started_at), end: s.ended_at ? Number(s.ended_at) : null, by: s.ended_by, state: s.state, last: Number(s.last_beat) })),
    screens: shots === null ? null : shots.map((s) => ({ id: s.id, at: Number(s.at), blurred: s.blurred, reason: s.reason, app: s.app, title: s.title })),
    alerts: alerts.map((a) => ({ id: Number(a.id), at: Number(a.at), kind: a.kind, detail: a.detail })),
    commands: cmds.map((c) => ({ id: c.id, kind: c.kind, at: Number(c.created_at), delivered: c.delivered_at ? Number(c.delivered_at) : null, done: c.done_at ? Number(c.done_at) : null, result: c.result })),
    devices: devices.map((x) => ({ id: x.id, kind: x.kind, name: x.name, os: x.os, lastSeen: x.last_seen ? Number(x.last_seen) : null, ip: x.last_ip, version: x.agent_version })) };
}

/* ---------- sample data so the Command Center can be tried before any agent is installed ---------- */
// Made-up people (not hub accounts): they only exist in the Team Monitor while sample data is on.
const av = (g, skin, hair, hairC, outfit, outC, bg, head = 'none', beard = 'none') => ({ g, skin, hair, hairC, outfit, outC, bg, head, headC: outC, beard, mouth: 'smile', cheeks: g === 'f' ? 'blush' : 'none' });
export const DEMO_PEOPLE = [
  { id: 'tmdemo-1', username: 'Sara Adel', role: 'graphic_designer', avatar: av('f', '#E0A982', 'long', '#2C211C', 'vneck', '#D98A96', 'rose') },
  { id: 'tmdemo-2', username: 'Youssef Hany', role: 'media_buyer', avatar: av('m', '#C68C64', 'side', '#1F1A1C', 'shirt', '#2E3B63', 'sky', 'none', 'stubble') },
  { id: 'tmdemo-3', username: 'Nour Khaled', role: 'content_creator', avatar: av('f', '#EBB893', 'wavy', '#5A3A2A', 'hoodie', '#B79AD8', 'lilac') },
  { id: 'tmdemo-4', username: 'Mina Samir', role: 'moderator', avatar: av('m', '#D69C72', 'short', '#2C211C', 'tee', '#2F7F7A', 'mint', 'none', 'short') },
  { id: 'tmdemo-5', username: 'Habiba Tarek', role: 'salesperson', avatar: av('f', '#B97C53', 'long', '#1F1A1C', 'blazer', '#6E3F7E', 'peach', 'hijab') },
  { id: 'tmdemo-6', username: 'Karim Fawzy', role: 'ecommerce', avatar: av('m', '#E0A982', 'quiff', '#3B2620', 'vneck', '#C2413B', 'gold') },
  { id: 'tmdemo-7', username: 'Laila Mostafa', role: 'pr', avatar: av('f', '#F7CFAF', 'bob', '#8E4A2A', 'turtle', '#F2B8B0', 'rose') },
  { id: 'tmdemo-8', username: 'Omar Nabil', role: 'warehouse', avatar: av('m', '#A06A45', 'buzz', '#1F1A1C', 'tee', '#6E7A4A', 'mint', 'none', 'full') },
  { id: 'tmdemo-9', username: 'Mariam Fathy', role: 'finance', avatar: av('f', '#EBB893', 'bun', '#2C211C', 'shirt', '#F3E6D8', 'lilac', 'hijab') },
  { id: 'tmdemo-10', username: 'Ahmed Sherif', role: 'salesperson', avatar: av('m', '#C68C64', 'curly', '#1F1A1C', 'shirt', '#D9A441', 'peach') },
];
const isDemoId = (id) => /^tmdemo-\d+$/.test(String(id || ''));
const demoPerson = (id) => DEMO_PEOPLE.find((p) => p.id === id) || null;
async function makeDemo(q) {
  await clearDemo(q);
  const now = Date.now(), today = dayOf(now), start = dayStart(today), rules = await loadRules(q);
  const users = DEMO_PEOPLE;
  const plans = {
    graphic_designer: [['Figma', 'Bless – Ramadan stories', 'https://www.figma.com/file/x'], ['Adobe Photoshop', 'shea-450-banner.psd', ''], ['Google Chrome', 'Pinterest – satin bonnet ideas', 'https://www.pinterest.com/search']],
    media_buyer: [['Google Chrome', 'Ads Manager – Bless December', 'https://adsmanager.facebook.com/adsmanager'], ['Microsoft Excel', 'ROAS tracker.xlsx', ''], ['Google Chrome', 'YouTube', 'https://www.youtube.com/watch']],
    content_creator: [['CapCut', 'Leave-in cream reel v3', ''], ['Google Chrome', 'TikTok – trending sounds', 'https://www.tiktok.com/foryou'], ['Canva', 'Story template', 'https://www.canva.com/design']],
    moderator: [['Google Chrome', 'Meta Business Suite – Inbox', 'https://business.facebook.com/latest/inbox'], ['WhatsApp', 'WhatsApp Business', ''], ['Google Chrome', 'Netflix', 'https://www.netflix.com/browse']],
    salesperson: [['Bless Hub', 'Live tracker', 'https://bless-dashboard-ochre.vercel.app/'], ['Odoo', 'Sales orders', 'https://bless.odoo.com/odoo/sales'], ['WhatsApp', 'WhatsApp', '']],
  };
  plans.ecommerce = [['Google Chrome', 'Shopify – Orders', 'https://admin.shopify.com/store/bless/orders'], ['Microsoft Excel', 'Stock sync.xlsx', ''], ['Google Chrome', 'Facebook', 'https://www.facebook.com/']];
  plans.pr = [['Google Chrome', 'Gmail – Influencer replies', 'https://mail.google.com/mail'], ['Canva', 'PR kit', 'https://www.canva.com/design'], ['Google Chrome', 'Instagram', 'https://www.instagram.com/']];
  plans.finance = [['Odoo', 'Accounting – Journal entries', 'https://bless.odoo.com/odoo/accounting'], ['Microsoft Excel', 'Cash flow December.xlsx', ''], ['Google Chrome', 'Bank portal', 'https://www.cibeg.com/']];
  plans.warehouse = [['Odoo', 'Inventory – Transfers', 'https://bless.odoo.com/odoo/inventory'], ['Bless Hub', 'Stock', 'https://bless-dashboard-ochre.vercel.app/'], ['Google Chrome', 'YouTube', 'https://www.youtube.com/watch']];
  const fallback = [['Google Chrome', 'Odoo – Inventory', 'https://bless.odoo.com/odoo/inventory'], ['Microsoft Excel', 'Report.xlsx', ''], ['Google Chrome', 'YouTube', 'https://www.youtube.com/watch']];
  let seed = 7; const rnd = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
  const nowMin = Math.floor((now - start) / MIN), startMin = 9 * 60;
  for (const [ui, u] of users.entries()) {
    const kind = u.role === 'salesperson' || u.role === 'moderator' ? 'mobile' : 'desktop', did = rid('d'), plan = plans[u.role] || fallback;
    await q`INSERT INTO tm_devices (id, user_id, kind, name, os, created_at, last_seen, last_ip, demo) VALUES (${did}, ${u.id}, ${kind}, ${kind === 'mobile' ? 'Work phone' : 'Work laptop'}, ${kind === 'mobile' ? 'Android 14' : ui % 2 ? 'macOS 15' : 'Windows 11'}, ${now}, ${now}, ${'41.233.' + (10 + ui) + '.' + (20 + ui)}, TRUE)`;
    const late = Math.floor(rnd() * 25), from = nowMin < startMin + 60 ? Math.max(0, nowMin - 120 + late) : startMin + late, offlineNow = ui % 6 === 5, breakNow = ui % 6 === 3, idleNow = ui % 6 === 4;
    const sid = rid('s'), begin = start + from * MIN;
    let state = offlineNow ? 'ended' : breakNow ? 'break' : idleNow ? 'idle' : 'active';
    await q`INSERT INTO tm_sessions (id, user_id, device_id, started_at, ended_at, ended_by, state, state_since, last_beat, demo) VALUES (${sid}, ${u.id}, ${did}, ${begin}, ${offlineNow ? now - 40 * MIN : null}, ${offlineNow ? 'self' : null}, ${state}, ${now - (idleNow ? 9 : 4) * MIN}, ${offlineNow ? now - 40 * MIN : now - 20000}, TRUE)`;
    const stop = offlineNow ? nowMin - 40 : nowMin;
    for (let m = from; m < stop; m += 5) {
      const lunch = m >= 13 * 60 && m < 13 * 60 + 30, idle = (idleNow && m > stop - 10) || rnd() < 0.08, brk = lunch || (breakNow && m > stop - 15);
      const w = rnd(), it = w < 0.62 ? plan[0] : w < 0.88 ? plan[1] : plan[2], { url, domain } = cleanUrl(it[2]), cat = categorize(rules, u, { app: it[0], domain, title: it[1] });
      const secs = 300, idleS = idle ? 240 + Math.floor(rnd() * 60) : Math.floor(rnd() * 40), lvl = idle ? 0.05 : 0.4 + rnd() * 0.6;
      await q`INSERT INTO tm_activity (user_id, device_id, session_id, at, secs, state, app, title, url, domain, category, blocked, keys, clicks, moves, touches, idle_secs, demo)
        VALUES (${u.id}, ${did}, ${sid}, ${start + m * MIN}, ${secs}, ${brk ? 'break' : 'active'}, ${it[0]}, ${it[1]}, ${url}, ${domain}, ${cat.category}, ${cat.blocked}, ${kind === 'desktop' ? Math.round(lvl * 80) : 0}, ${Math.round(lvl * 20)}, ${kind === 'desktop' ? Math.round(lvl * 1000) : 0}, ${kind === 'mobile' ? Math.round(lvl * 70) : 0}, ${idleS}, TRUE)`;
      if (kind === 'desktop' && m % 10 === 0 && !brk) await q`INSERT INTO tm_screens (id, user_id, device_id, at, url, blurred, reason, app, title, expires_at, demo) VALUES (${rid('p')}, ${u.id}, ${did}, ${start + m * MIN}, 'demo', TRUE, 'auto', ${it[0]}, ${it[1]}, ${now + 14 * DAY}, TRUE)`;
    }
    if (ui % 4 === 2) await q`INSERT INTO tm_alerts (user_id, at, kind, detail, demo) VALUES (${u.id}, ${now - 25 * MIN}, 'blocked', ${JSON.stringify({ what: 'youtube.com', title: 'YouTube', device: 'Work laptop' })}, TRUE)`;
    if (idleNow) await q`INSERT INTO tm_alerts (user_id, at, kind, detail, demo) VALUES (${u.id}, ${now - 9 * MIN}, 'idle', ${JSON.stringify({ device: 'Work laptop' })}, TRUE)`;
  }
  return users.length;
}
async function clearDemo(q) {
  const devs = await q`SELECT id FROM tm_devices WHERE demo`; const ids = devs.map((d) => d.id);
  await q`DELETE FROM tm_activity WHERE demo`; await q`DELETE FROM tm_screens WHERE demo`; await q`DELETE FROM tm_sessions WHERE demo`; await q`DELETE FROM tm_alerts WHERE demo`;
  if (ids.length) await q`DELETE FROM tm_commands WHERE device_id = ANY(${ids})`;
  await q`DELETE FROM tm_commands WHERE user_id LIKE 'tmdemo-%'`;
  await q`DELETE FROM tm_devices WHERE demo`;
}
/** Each time the board loads: add the minutes since the last sample and let the made-up people answer commands. */
async function tickDemo(q) {
  const open = await q`SELECT * FROM tm_sessions WHERE demo AND ended_at IS NULL AND user_id LIKE 'tmdemo-%'`;
  const now = Date.now();
  // commands: answered about 5 seconds after they are sent
  const cmds = await q`SELECT * FROM tm_commands WHERE user_id LIKE 'tmdemo-%' AND done_at IS NULL AND created_at < ${now - 5000}`;
  for (const c of cmds) {
    const s = open.find((x) => x.user_id === c.user_id);
    let result = { ok: true, note: 'Done' };
    if (c.kind === 'nudge') {
      result = { ok: true, note: "I'm here" };
      if (s && s.state === 'idle') { await q`UPDATE tm_sessions SET state = 'active', state_since = ${now} WHERE id = ${s.id}`; s.state = 'active'; s.state_since = String(now); }
    } else if (c.kind === 'snapshot') {
      const [last] = await q`SELECT app, title, device_id FROM tm_activity WHERE user_id = ${c.user_id} ORDER BY at DESC LIMIT 1`;
      if (last) { const id = rid('p'); await q`INSERT INTO tm_screens (id, user_id, device_id, at, url, blurred, reason, app, title, expires_at, demo) VALUES (${id}, ${c.user_id}, ${last.device_id}, ${now}, 'demo', FALSE, 'instant', ${last.app}, ${last.title}, ${now + 14 * DAY}, TRUE)`; result = { ok: true, screen: id }; }
      else result = { ok: false, note: 'No screen to capture' };
    }
    await q`UPDATE tm_commands SET delivered_at = COALESCE(delivered_at, ${now}), done_at = ${now}, result = ${JSON.stringify(result)} WHERE id = ${c.id}`;
  }
  // new minutes: one sample every 5 minutes since the last one (at most the last 30 minutes)
  for (const s of open) {
    const [{ m }] = await q`SELECT MAX(at) AS m FROM tm_activity WHERE user_id = ${s.user_id}`;
    let t = Math.max(Number(m || 0) + 5 * MIN, now - 30 * MIN);
    if (t > now) { await q`UPDATE tm_sessions SET last_beat = ${now} WHERE id = ${s.id}`; continue; }
    const tpl = await q`SELECT app, title, url, domain, category, blocked, device_id FROM tm_activity WHERE user_id = ${s.user_id} AND state = 'active' ORDER BY at DESC LIMIT 40`;
    if (!tpl.length) continue;
    const [dv] = await q`SELECT kind FROM tm_devices WHERE id = ${s.device_id}`, mobile = dv && dv.kind === 'mobile' ? 1 : 0;
    for (; t <= now; t += 5 * MIN) {
      const it = tpl[Math.floor(Math.random() * tpl.length)], idle = s.state === 'idle', brk = s.state === 'break', lvl = idle ? 0.04 : 0.35 + Math.random() * 0.6;
      await q`INSERT INTO tm_activity (user_id, device_id, session_id, at, secs, state, app, title, url, domain, category, blocked, keys, clicks, moves, touches, idle_secs, demo)
        VALUES (${s.user_id}, ${it.device_id}, ${s.id}, ${t}, 300, ${brk ? 'break' : 'active'}, ${it.app}, ${it.title}, ${it.url}, ${it.domain}, ${it.category}, ${it.blocked}, ${(1 - mobile) * Math.round(lvl * 80)}, ${Math.round(lvl * 20)}, ${(1 - mobile) * Math.round(lvl * 1000)}, ${mobile * Math.round(lvl * 70)}, ${idle ? 280 : Math.floor(Math.random() * 40)}, TRUE)`;
      if (!mobile && !idle && !brk && Math.floor(t / (10 * MIN)) !== Math.floor((t - 5 * MIN) / (10 * MIN))) await q`INSERT INTO tm_screens (id, user_id, device_id, at, url, blurred, reason, app, title, expires_at, demo) VALUES (${rid('p')}, ${s.user_id}, ${it.device_id}, ${t}, 'demo', TRUE, 'auto', ${it.app}, ${it.title}, ${now + 14 * DAY}, TRUE)`;
    }
    await q`UPDATE tm_sessions SET last_beat = ${now} WHERE id = ${s.id}`;
  }
}
function demoShot(s) {
  const t = (x) => String(x || '').replace(/[<>&"]/g, '');
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1280" height="800" viewBox="0 0 1280 800"><defs><filter id="b"><feGaussianBlur stdDeviation="${s.blurred ? 6 : 0}"/></filter></defs><rect width="1280" height="800" fill="#f3eef0"/><g filter="url(#b)"><rect width="1280" height="44" fill="#2b2230"/><circle cx="24" cy="22" r="7" fill="#ff5f57"/><circle cx="46" cy="22" r="7" fill="#febc2e"/><circle cx="68" cy="22" r="7" fill="#28c840"/><text x="100" y="28" fill="#fff" font-family="Arial" font-size="16">${t(s.app)} – ${t(s.title)}</text><rect x="40" y="80" width="260" height="680" rx="10" fill="#fff"/><rect x="330" y="80" width="910" height="420" rx="10" fill="#fff"/><rect x="330" y="530" width="440" height="230" rx="10" fill="#fff"/><rect x="800" y="530" width="440" height="230" rx="10" fill="#fff"/>${[0, 1, 2, 3, 4, 5, 6, 7].map((i) => `<rect x="64" y="${110 + i * 60}" width="${120 + ((i * 37) % 90)}" height="14" rx="7" fill="#d9c7cf"/>`).join('')}<rect x="360" y="120" width="${380 + (s.at % 300)}" height="26" rx="8" fill="#b9577d"/></g><text x="640" y="790" text-anchor="middle" font-family="Arial" font-size="14" fill="#7a2f64">Sample screenshot (no real screen)</text></svg>`;
}

/* ---------- router ---------- */
export async function monitorApi(req, res) {
  await ensureMonitor();
  const q = db(), tm = String(req.query.tm || '');

  // ----- desktop and mobile agents (device token) -----
  if (tm === 'agent') {
    if (req.method !== 'POST') throw new HttpError(405, 'Use POST.');
    const b = req.body || {}, a = String(b.action || '');
    if (a === 'pair') {
      const code = String(b.code || '').replace(/\D/g, ''), now = Date.now();
      const [d] = await q`SELECT * FROM tm_devices WHERE pair_code = ${code} AND pair_expires > ${now} AND NOT revoked`;
      if (!code || !d) throw new HttpError(400, 'That pairing code is wrong or has expired. Ask your manager for a new one.');
      const token = crypto.randomBytes(32).toString('base64url');
      await q`UPDATE tm_devices SET token_hash = ${hashToken(token)}, pair_code = NULL, pair_expires = NULL, name = ${String(b.name || d.name || '').slice(0, 60)}, os = ${String(b.os || '').slice(0, 60)}, last_seen = ${now}, last_ip = ${ipOf(req)} WHERE id = ${d.id}`;
      const [u] = await q`SELECT id, username, role FROM users WHERE id = ${d.user_id}`;
      return res.json({ token, user: { name: u.username }, policy: policyFor(await loadPolicies(q), u) });
    }
    const { d, u } = await deviceFromToken(req, q);
    if (a === 'beat') return res.json(await beat(q, u, d, b, req));
    if (a === 'shot') {
      const img = String(b.image || ''), m = img.match(/^data:image\/(jpeg|png|webp);base64,(.+)$/);
      if (!m) throw new HttpError(400, 'Send the screenshot as a data URL.');
      const buf = Buffer.from(m[2], 'base64'); if (buf.length > 3 * 1024 * 1024) throw new HttpError(413, 'Screenshot is larger than 3 MB.');
      const pol = policyFor(await loadPolicies(q), u), now = Date.now(), id = rid('p');
      const blob = await put(`monitor/${u.id}/${dayOf(now)}/${id}.${m[1] === 'jpeg' ? 'jpg' : m[1]}`, buf, { access: 'public', contentType: 'image/' + m[1], addRandomSuffix: true });
      await q`INSERT INTO tm_screens (id, user_id, device_id, at, url, blurred, reason, app, title, expires_at) VALUES (${id}, ${u.id}, ${d.id}, ${Math.min(now, Number(b.at) || now)}, ${blob.url}, ${!!b.blurred}, ${b.reason === 'instant' ? 'instant' : 'auto'}, ${String(b.app || '').slice(0, 80)}, ${String(b.title || '').slice(0, 200)}, ${now + pol.retentionDays * DAY})`;
      if (b.command) await q`UPDATE tm_commands SET done_at = ${now}, result = ${JSON.stringify({ ok: true, screen: id })} WHERE id = ${String(b.command)} AND user_id = ${u.id}`;
      return res.json({ ok: true, id });
    }
    throw new HttpError(400, 'Unknown agent action.');
  }

  const me = await getUser(req);
  if (!me) throw new HttpError(401, 'Please sign in.');

  // ----- screenshots, served only to people allowed to see them -----
  if (tm === 'img') {
    if (!canScreens(me)) throw new HttpError(403, 'You are not allowed to see screenshots.');
    const [s] = await q`SELECT * FROM tm_screens WHERE id = ${String(req.query.id || '')}`;
    if (!s) throw new HttpError(404, 'Screenshot not found or already deleted.');
    res.setHeader('Cache-Control', 'private, max-age=600');
    if (s.demo) { res.setHeader('Content-Type', 'image/svg+xml'); return res.end(demoShot({ app: s.app, title: s.title, blurred: s.blurred, at: Number(s.at) })); }
    const r = await fetch(s.url); if (!r.ok) throw new HttpError(404, 'The screenshot file is gone.');
    res.setHeader('Content-Type', r.headers.get('content-type') || 'image/jpeg');
    return res.end(Buffer.from(await r.arrayBuffer()));
  }

  // ----- managers: reads -----
  if (req.method === 'GET') {
    if (tm === 'me') { const pols = await loadPolicies(q), [s] = await q`SELECT s.* FROM tm_sessions s JOIN tm_devices d ON d.id = s.device_id WHERE s.user_id = ${me.id} AND d.kind = 'web' AND s.ended_at IS NULL ORDER BY s.started_at DESC LIMIT 1`; return res.json({ policy: policyFor(pols, me), session: s ? { state: s.state, since: Number(s.state_since), start: Number(s.started_at) } : null }); }
    if (!canMonitor(me)) throw new HttpError(403, 'Only managers with Team Monitor access can open this.');
    if (tm === 'board' || tm === 'day') { try { await tickDemo(q); } catch (e) { /* sample data only */ } }
    if (tm === 'board') return res.json({ ...(await board(q)), canScreens: canScreens(me), isSA: isSA(me) });
    if (tm === 'day') return res.json(await dayDetail(q, me, String(req.query.user || ''), req.query.date));
    if (tm === 'rules') {
      const [pols, rules, devices] = await Promise.all([loadPolicies(q), loadRules(q), q`SELECT d.id, d.user_id, d.kind, d.name, d.os, d.last_seen, d.created_at, d.pair_code, d.pair_expires, u.username FROM tm_devices d JOIN users u ON u.id = d.user_id WHERE NOT d.revoked AND NOT d.demo ORDER BY u.username`]);
      return res.json({ defaults: DEFAULT_POLICY, policies: pols.map((p) => ({ scope: p.scope, id: p.scope_id, policy: p.policy })), rules: rules.map((r) => ({ id: r.id, type: r.match_type, pattern: r.pattern, category: r.category, blocked: r.blocked, scope: r.scope, scopeId: r.scope_id })),
        devices: devices.map((d) => ({ id: d.id, user: d.user_id, name: d.username, kind: d.kind, device: d.name, os: d.os, lastSeen: d.last_seen ? Number(d.last_seen) : null, code: d.pair_code && Number(d.pair_expires) > Date.now() ? d.pair_code : null, codeExpires: d.pair_expires ? Number(d.pair_expires) : null })) });
    }
    throw new HttpError(400, 'Unknown request.');
  }

  // ----- POST -----
  const b = req.body || {}, a = String(b.action || ''), now = Date.now();

  // the person themselves, from the hub on a laptop or phone
  if (['shift-start', 'break', 'resume', 'shift-end', 'beat', 'ack'].includes(a)) {
    const kind = b.mobile ? 'mobile' : 'web';
    let [d] = await q`SELECT * FROM tm_devices WHERE user_id = ${me.id} AND kind = ${'web'} AND NOT revoked AND NOT demo LIMIT 1`;
    if (!d) [d] = await q`INSERT INTO tm_devices (id, user_id, kind, name, os, created_at, last_seen) VALUES (${rid('d')}, ${me.id}, 'web', ${kind === 'mobile' ? 'Hub on phone' : 'Hub in browser'}, ${String(b.os || '').slice(0, 60)}, ${now}, ${now}) RETURNING *`;
    if (a === 'shift-start') { await openSession(q, me, d); return res.json(await beat(q, me, d, { state: 'active' }, req)); }
    const [s] = await q`SELECT * FROM tm_sessions WHERE user_id = ${me.id} AND device_id = ${d.id} AND ended_at IS NULL ORDER BY started_at DESC LIMIT 1`;
    if (a === 'shift-end') { if (s) await q`UPDATE tm_sessions SET ended_at = ${now}, ended_by = 'self', state = 'ended' WHERE id = ${s.id}`; return res.json({ ok: true }); }
    if (a === 'ack') { await q`UPDATE tm_commands SET done_at = ${now}, result = ${JSON.stringify({ ok: true, note: String(b.note || 'Seen').slice(0, 200) })} WHERE id = ${String(b.id)} AND user_id = ${me.id}`; return res.json({ ok: true }); }
    if (!s) return res.json({ off: true, commands: [] }); // no shift running: nothing is recorded
    const st = a === 'break' ? 'break' : a === 'resume' ? 'active' : s.state === 'break' ? 'break' : 'active';
    return res.json(await beat(q, me, d, { state: st, idleSecs: Number(b.idleSecs) || 0, samples: a === 'beat' && b.sample ? [{ ...b.sample, state: st }] : [] }, req));
  }

  if (!canMonitor(me)) throw new HttpError(403, 'Only managers with Team Monitor access can do that.');
  const target = String(b.user || '');
  if (['nudge', 'clockout', 'end-idle', 'snapshot'].includes(a)) {
    const [u] = isDemoId(target) ? [demoPerson(target)] : await q`SELECT id FROM users WHERE id = ${target}`; if (!u) throw new HttpError(404, 'Person not found.');
    if (a === 'snapshot' && !canScreens(me)) throw new HttpError(403, 'You are not allowed to take screenshots.');
    const id = rid('c'), kind = a === 'end-idle' ? 'clockout' : a;
    await q`INSERT INTO tm_commands (id, user_id, kind, payload, created_at, created_by) VALUES (${id}, ${u.id}, ${kind}, ${JSON.stringify({ message: String(b.message || (a === 'nudge' ? 'Are you still there?' : '')).slice(0, 200), reason: a })}, ${now}, ${me.id})`;
    if (a === 'clockout') await q`UPDATE tm_sessions SET ended_at = ${now}, ended_by = 'admin', state = 'ended' WHERE user_id = ${u.id} AND ended_at IS NULL`;
    if (a === 'end-idle') await q`UPDATE tm_sessions SET ended_at = ${now}, ended_by = 'admin', state = 'ended' WHERE user_id = ${u.id} AND ended_at IS NULL AND state = 'idle'`;
    return res.json({ ok: true, id });
  }
  if (!isSA(me) && !['alerts-seen'].includes(a)) throw new HttpError(403, 'Only the Super Admin can change monitoring rules and devices.');
  if (a === 'policy-save') {
    const scope = ['all', 'role', 'user'].includes(b.scope) ? b.scope : 'all', sid = scope === 'all' ? '' : String(b.id || ''), pol = cleanPolicy(b.policy);
    if (!Object.keys(pol).length) await q`DELETE FROM tm_policies WHERE scope = ${scope} AND scope_id = ${sid}`;
    else await q`INSERT INTO tm_policies (scope, scope_id, policy, updated_at, updated_by) VALUES (${scope}, ${sid}, ${JSON.stringify(pol)}, ${now}, ${me.id}) ON CONFLICT (scope, scope_id) DO UPDATE SET policy = EXCLUDED.policy, updated_at = EXCLUDED.updated_at, updated_by = EXCLUDED.updated_by`;
    return res.json({ ok: true, policy: pol });
  }
  if (a === 'rule-save') {
    const type = ['app', 'domain', 'title'].includes(b.type) ? b.type : 'domain', cat = ['productive', 'neutral', 'unproductive'].includes(b.category) ? b.category : 'neutral';
    const pattern = String(b.pattern || '').trim().toLowerCase().replace(/^https?:\/\//, '').replace(/^www\./, '').slice(0, 80); if (!pattern) throw new HttpError(400, 'Write the app or site.');
    const scope = ['all', 'role', 'user'].includes(b.scope) ? b.scope : 'all', sid = scope === 'all' ? '' : String(b.scopeId || '');
    // the same app or site for the same people is one rule: saving it again changes it
    const [same] = b.id ? [] : await q`SELECT id FROM tm_rules WHERE match_type = ${type} AND pattern = ${pattern} AND scope = ${scope} AND scope_id = ${sid} LIMIT 1`;
    const keep = b.id ? String(b.id) : same ? same.id : '';
    if (keep) await q`UPDATE tm_rules SET match_type = ${type}, pattern = ${pattern}, category = ${cat}, blocked = ${!!b.blocked}, scope = ${scope}, scope_id = ${sid} WHERE id = ${keep}`;
    else await q`INSERT INTO tm_rules (id, match_type, pattern, category, blocked, scope, scope_id, created_at) VALUES (${rid('r')}, ${type}, ${pattern}, ${cat}, ${!!b.blocked}, ${scope}, ${sid}, ${now})`;
    return res.json({ ok: true });
  }
  if (a === 'rule-delete') { await q`DELETE FROM tm_rules WHERE id = ${String(b.id || '')}`; return res.json({ ok: true }); }
  if (a === 'pair-code') {
    const [u] = await q`SELECT id FROM users WHERE id = ${target}`; if (!u) throw new HttpError(404, 'Person not found.');
    const code = String(crypto.randomInt(100000, 999999)), id = rid('d'), kind = b.kind === 'mobile' ? 'mobile' : 'desktop';
    await q`INSERT INTO tm_devices (id, user_id, kind, name, pair_code, pair_expires, created_at) VALUES (${id}, ${u.id}, ${kind}, ${kind === 'mobile' ? 'Phone' : 'Laptop'}, ${code}, ${now + 30 * MIN}, ${now})`;
    return res.json({ code, expires: now + 30 * MIN, id });
  }
  if (a === 'device-revoke') { await q`UPDATE tm_devices SET revoked = TRUE, token_hash = NULL WHERE id = ${String(b.id || '')}`; return res.json({ ok: true }); }
  if (a === 'alerts-seen') { await q`UPDATE tm_alerts SET seen_at = ${now} WHERE seen_at IS NULL`; return res.json({ ok: true }); }
  if (a === 'demo') return res.json({ ok: true, people: await makeDemo(q) });
  if (a === 'demo-clear') { await clearDemo(q); return res.json({ ok: true }); }
  throw new HttpError(400, 'Unknown action.');
}
