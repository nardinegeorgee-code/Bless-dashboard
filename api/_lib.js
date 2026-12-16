import { neon } from '@neondatabase/serverless';
import { SignJWT, jwtVerify } from 'jose';
import bcrypt from 'bcryptjs';

/** Reports the Super Admin can switch on for any individual user (User privileges). */
// Odoo tabs that can be granted one by one ('odoo:<tab>'); 'odoo' alone means every tab. Growth radar stays Super Admin only; Order forecast is Super Admin and CEO only.
export const ODOO_GRANT_TABS = ['policy', 'prices', 'live', 'plan', 'org', 'visits', 'customers', 'delivery', 'deals', 'quality', 'online', 'app', 'gifts', 'make', 'eta', 'brief', 'suppliers', 'raw', 'packaging', 'finished', 'inventory', 'sales', 'distributors', 'people', 'profit', 'cash', 'in', 'out', 'trial', 'pnl', 'balance', 'hr'];
export const GRANTABLE = ['dash', 'shop', 'odoo', 'meta', 'act', 'sheet', 'quote', 'monitor', 'monitor_screens', 'mkt', 'mkt_edit', ...ODOO_GRANT_TABS.map((t) => 'odoo:' + t)];
/** Can this user open this Odoo tab? */
export function odooTabAllowed(u, tab) {
  if (u.role === 'super_admin' || u.role === 'ceo') return true;
  const have = Array.isArray(u.reports) ? u.reports : [];
  return have.includes('dash') || have.includes('odoo') || have.includes('odoo:' + tab);
}
export const ROLES = ['super_admin', 'graphic_designer', 'media_buyer', 'content_creator', 'moderator', 'pr', 'ecommerce', 'salesperson', 'ceo', 'finance', 'warehouse', 'marketing_specialist', 'district_manager', 'telesales'];
export const COOKIE = 'hub_session';
const MAX_AGE = 60 * 60 * 24 * 30; // 30 days

export class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

/* ---------- database ---------- */
let sql;
let ready;

export function db() {
  if (!sql) {
    const url = process.env.DATABASE_URL || process.env.POSTGRES_URL;
    if (!url) throw new HttpError(500, 'No database connected. In Vercel, open Storage and connect a Postgres (Neon) database to this project, then redeploy.');
    sql = neon(url);
  }
  return sql;
}

export function ensureSchema() {
  if (!ready) {
    const q = db();
    ready = (async () => {
      await q`CREATE TABLE IF NOT EXISTS users (
        id TEXT PRIMARY KEY,
        username TEXT NOT NULL,
        username_lower TEXT NOT NULL UNIQUE,
        role TEXT NOT NULL,
        password_hash TEXT NOT NULL,
        sv INTEGER NOT NULL DEFAULT 0,
        created_at BIGINT NOT NULL
      )`;
      await q`CREATE TABLE IF NOT EXISTS instructions (
        id TEXT PRIMARY KEY,
        title TEXT NOT NULL,
        body TEXT NOT NULL,
        roles JSONB NOT NULL DEFAULT '[]',
        user_ids JSONB NOT NULL DEFAULT '[]',
        created_by TEXT NOT NULL,
        created_at BIGINT NOT NULL
      )`;
      await q`CREATE TABLE IF NOT EXISTS submissions (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        username TEXT NOT NULL,
        role TEXT NOT NULL,
        instruction_id TEXT NOT NULL DEFAULT '',
        note TEXT NOT NULL DEFAULT '',
        files JSONB NOT NULL DEFAULT '[]',
        created_at BIGINT NOT NULL
      )`;
      await q`ALTER TABLE users ADD COLUMN IF NOT EXISTS reports JSONB NOT NULL DEFAULT '[]'`;
      await q`ALTER TABLE users ADD COLUMN IF NOT EXISTS avatar JSONB`;
      await q`ALTER TABLE instructions ADD COLUMN IF NOT EXISTS due_at BIGINT`;
      await q`CREATE TABLE IF NOT EXISTS catalog_items (key TEXT PRIMARY KEY, line TEXT NOT NULL DEFAULT '', usage TEXT NOT NULL DEFAULT '', description TEXT NOT NULL DEFAULT '', files JSONB NOT NULL DEFAULT '[]', photo JSONB, hidden BOOLEAN NOT NULL DEFAULT false, name TEXT NOT NULL DEFAULT '', code TEXT NOT NULL DEFAULT '', barcode TEXT NOT NULL DEFAULT '', updated_at BIGINT, updated_by TEXT)`;
      await q`ALTER TABLE instructions ADD COLUMN IF NOT EXISTS priority TEXT NOT NULL DEFAULT 'normal'`;
      await q`ALTER TABLE submissions ADD COLUMN IF NOT EXISTS rating INTEGER`;
      await q`ALTER TABLE submissions ADD COLUMN IF NOT EXISTS rated_at BIGINT`;
      await q`ALTER TABLE submissions ADD COLUMN IF NOT EXISTS edited_at BIGINT`;
      await q`CREATE TABLE IF NOT EXISTS eval_behaviour (
        month TEXT NOT NULL, user_id TEXT NOT NULL, score INTEGER, note TEXT NOT NULL DEFAULT '', updated_at BIGINT NOT NULL,
        PRIMARY KEY (month, user_id)
      )`;
      await q`CREATE TABLE IF NOT EXISTS eval_speed (
        instruction_id TEXT NOT NULL, user_id TEXT NOT NULL, score INTEGER, updated_at BIGINT NOT NULL,
        PRIMARY KEY (instruction_id, user_id)
      )`;
      await q`CREATE TABLE IF NOT EXISTS sub_comments (
        id TEXT PRIMARY KEY, submission_id TEXT NOT NULL, user_id TEXT NOT NULL, username TEXT NOT NULL,
        role TEXT NOT NULL, body TEXT NOT NULL, created_at BIGINT NOT NULL
      )`;
      await q`CREATE INDEX IF NOT EXISTS sub_comments_sub ON sub_comments (submission_id)`;
      await q`CREATE TABLE IF NOT EXISTS sub_revisions (
        id TEXT PRIMARY KEY, submission_id TEXT NOT NULL, note TEXT NOT NULL DEFAULT '',
        files JSONB NOT NULL DEFAULT '[]', saved_at BIGINT NOT NULL
      )`;
      await q`CREATE INDEX IF NOT EXISTS sub_revisions_sub ON sub_revisions (submission_id)`;
      await q`CREATE TABLE IF NOT EXISTS notif_reads (user_id TEXT NOT NULL, comment_id TEXT NOT NULL, PRIMARY KEY (user_id, comment_id))`;
      await q`CREATE TABLE IF NOT EXISTS activity (
        id TEXT PRIMARY KEY, user_id TEXT NOT NULL, username TEXT NOT NULL, role TEXT NOT NULL,
        kind TEXT NOT NULL DEFAULT 'view', page TEXT NOT NULL DEFAULT '', device TEXT NOT NULL DEFAULT '',
        started_at BIGINT NOT NULL, last_at BIGINT NOT NULL, secs INTEGER NOT NULL DEFAULT 0
      )`;
      await q`CREATE INDEX IF NOT EXISTS activity_t ON activity (started_at)`;
      await q`CREATE INDEX IF NOT EXISTS activity_u ON activity (user_id, started_at)`;
      await q`CREATE TABLE IF NOT EXISTS api_cache (key TEXT PRIMARY KEY, fetched_at BIGINT NOT NULL, payload JSONB NOT NULL)`;
      await q`ALTER TABLE api_cache ADD COLUMN IF NOT EXISTS path TEXT`;
      await q`ALTER TABLE api_cache ADD COLUMN IF NOT EXISTS viewed_at BIGINT`;
      await q`CREATE TABLE IF NOT EXISTS sync_log (id BIGSERIAL PRIMARY KEY, at BIGINT NOT NULL, kind TEXT, pages INTEGER, failed INTEGER, secs INTEGER, note TEXT)`;
      await q`CREATE TABLE IF NOT EXISTS eval_settings (key TEXT PRIMARY KEY, value JSONB NOT NULL)`;
    })();
    ready.catch(() => { ready = null; });
  }
  return ready;
}

export const rid = (p) => p + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

/* ---------- row mappers ---------- */
export const mapUser = (r) => ({
  id: r.id,
  username: r.username,
  usernameLower: r.username_lower,
  role: r.role,
  reports: Array.isArray(r.reports) ? r.reports : [],
  avatar: r.avatar && typeof r.avatar === 'object' ? r.avatar : null,
  createdAt: Number(r.created_at),
});
export const mapInstruction = (r) => ({
  id: r.id,
  title: r.title,
  body: r.body,
  roles: r.roles || [],
  userIds: r.user_ids || [],
  createdBy: r.created_by,
  createdAt: Number(r.created_at),
  dueAt: r.due_at ? Number(r.due_at) : null,
  priority: r.priority || 'normal',
});
export const mapSubmission = (r) => ({
  id: r.id,
  userId: r.user_id,
  username: r.username,
  role: r.role,
  instructionId: r.instruction_id,
  note: r.note,
  files: r.files || [],
  createdAt: Number(r.created_at),
  editedAt: r.edited_at === null || r.edited_at === undefined ? null : Number(r.edited_at),
  rating: r.rating === null || r.rating === undefined ? null : Number(r.rating),
});

export const mapComment = (r) => ({
  id: r.id, submissionId: r.submission_id, userId: r.user_id, username: r.username, role: r.role,
  body: r.body, createdAt: Number(r.created_at),
});
export const mapRevision = (r) => ({
  id: r.id, submissionId: r.submission_id, note: r.note, files: r.files || [], savedAt: Number(r.saved_at),
});

/* ---------- auth ---------- */
function secret() {
  const s = process.env.JWT_SECRET;
  if (!s || s.length < 16) throw new HttpError(500, 'JWT_SECRET is missing. Add an environment variable named JWT_SECRET (a long random string) in Vercel, then redeploy.');
  return new TextEncoder().encode(s);
}

export const hashPassword = (pw) => bcrypt.hash(pw, 10);
export const checkPassword = (pw, hash) => bcrypt.compare(pw, hash);

export async function setSession(res, user) {
  const token = await new SignJWT({ sv: user.sv })
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(user.id)
    .setIssuedAt()
    .setExpirationTime(`${MAX_AGE}s`)
    .sign(secret());
  const secure = process.env.VERCEL ? '; Secure' : '';
  res.setHeader('Set-Cookie', `${COOKIE}=${token}; HttpOnly; Path=/; SameSite=Lax; Max-Age=${MAX_AGE}${secure}`);
}

export function clearSession(res) {
  const secure = process.env.VERCEL ? '; Secure' : '';
  res.setHeader('Set-Cookie', `${COOKIE}=; HttpOnly; Path=/; SameSite=Lax; Max-Age=0${secure}`);
}

function readCookie(req, name) {
  const raw = req.headers.cookie || '';
  for (const part of raw.split(';')) {
    const i = part.indexOf('=');
    if (i > -1 && part.slice(0, i).trim() === name) return part.slice(i + 1).trim();
  }
  return '';
}

/** Returns the signed-in user row, or null. Re-checks the database on every request so
 *  role changes, removals and password changes take effect immediately. */
export async function getUser(req) {
  // The daily sync asks the Hub's own pages for fresh numbers; it carries the CRON_SECRET instead of a sign-in.
  if (process.env.CRON_SECRET && req.headers && req.headers['x-hub-sync'] === process.env.CRON_SECRET) return { id: 'sync', username: 'Daily sync', role: 'super_admin', reports: [], active: true };
  const token = readCookie(req, COOKIE);
  if (!token) return null;
  let payload;
  try { ({ payload } = await jwtVerify(token, secret())); } catch (e) {
    if (e instanceof HttpError) throw e;
    return null;
  }
  const q = db();
  const rows = await q`SELECT * FROM users WHERE id = ${payload.sub}`;
  const u = rows[0];
  if (!u || u.sv !== payload.sv) return null;
  return u;
}

export async function requireUser(req) {
  const u = await getUser(req);
  if (!u) throw new HttpError(401, 'Please sign in again.');
  return u;
}

export async function requireAdmin(req) {
  const u = await requireUser(req);
  if (u.role !== 'super_admin') throw new HttpError(403, 'Only the Super Admin can do that.');
  return u;
}

/** Read-only access to an analysis page. Super Admin and CEO always; anyone else only when the
 *  Super Admin ticked that report for them (or Dashboards, which includes Shopify, Odoo and Meta). */
export async function requireViewer(req, key) {
  const u = await requireUser(req);
  if (u.role === 'super_admin' || u.role === 'ceo') return u;
  const have = Array.isArray(u.reports) ? u.reports : [];
  const odooAny = have.some((k) => k === 'odoo' || k.startsWith('odoo:'));
  const ok = key ? have.includes(key) || have.includes('dash') || (key === 'odoo' && odooAny) : odooAny || have.some((k) => ['dash', 'shop', 'meta'].includes(k));
  if (!ok) throw new HttpError(403, 'You do not have access to that page.');
  return u;
}
/** A report only the Super Admin has by default (Activity): allowed for users it was granted to. */
export async function requireReport(req, key) {
  const u = await requireUser(req);
  if (u.role === 'super_admin') return u;
  if (!(Array.isArray(u.reports) ? u.reports : []).includes(key)) throw new HttpError(403, 'You do not have access to that page.');
  return u;
}

/* ---------- validation ---------- */
export function cleanName(v) {
  const u = String(v ?? '').trim().replace(/\s+/g, ' ');
  if (u.length < 2 || u.length > 40) throw new HttpError(400, 'Use 2 to 40 characters for the username.');
  return u;
}
export function cleanPassword(v) {
  const p = String(v ?? '');
  if (p.length < 4) throw new HttpError(400, 'Use at least 4 characters for the password.');
  if (p.length > 200) throw new HttpError(400, 'That password is too long.');
  return p;
}
export function cleanRole(v) {
  if (!ROLES.includes(v)) throw new HttpError(400, 'Unknown role.');
  return v;
}

/* ---------- handler wrapper ---------- */
export function route(handler) {
  return async (req, res) => {
    try {
      await ensureSchema();
      await handler(req, res);
    } catch (e) {
      const status = e.status || 500;
      if (status === 500) console.error(e);
      res.status(status).json({ error: e.status ? e.message : 'Server error: ' + (e.message || 'unknown') });
    }
  };
}

export function allow(req, methods) {
  if (!methods.includes(req.method)) throw new HttpError(405, 'Method not allowed.');
}

/* ---------- short-lived response cache for the Overview's headline requests (?only=...) ---------- */
// Saved copies belong to one deploy: a new version of the Hub (new sections, new figures) never shows an old copy.
const BUILD = String(process.env.VERCEL_GIT_COMMIT_SHA || process.env.VERCEL_DEPLOYMENT_ID || 'dev').slice(0, 12);
const cacheKey = (ns, req) => ns + '@' + BUILD + ':' + Object.entries(req.query || {}).filter(([k]) => !['refresh', 'stale', '_', 't'].includes(k)).sort(([a], [b]) => a.localeCompare(b)).map(([k, v]) => k + '=' + v).join('&');
/* Synced copies (2026-12-01, the user: "keep that data synced from Odoo, Meta Ads and Shopify, not live").
   Every Odoo, Meta and Shopify answer is saved; a page always gets the saved copy, however old, until the daily sync
   (18:00 Cairo) or someone's "Sync now" makes a new one (?refresh=1). A view nobody opened before is read once and saved. */
const SKIP = new Set(['refresh', 'stale', '_', 't']);
const pathOf = (req) => Object.entries(req.query || {}).filter(([k]) => !SKIP.has(k)).sort(([a], [b]) => a.localeCompare(b)).map(([k, v]) => encodeURIComponent(k) + '=' + encodeURIComponent(v)).join('&');
export async function serveCached(req, res, ns) {
  if (req.method !== 'GET' || req.query.refresh === '1') return false;
  await ensureSchema();
  const key = cacheKey(ns, req), rows = await db()`SELECT fetched_at, payload FROM api_cache WHERE key = ${key}`;
  if (!rows[0]) return false;
  db()`UPDATE api_cache SET viewed_at = ${Date.now()} WHERE key = ${key}`.catch(() => {});
  res.setHeader('X-Cache', 'synced');
  res.json({ ...rows[0].payload, _cachedAt: Number(rows[0].fetched_at), _syncedAt: Number(rows[0].fetched_at) });
  return true;
}
/** Sends the answer and saves it as the synced copy of this view. */
export async function sendCached(req, res, ns, body) {
  const now = Date.now();
  if (req.method === 'GET' && body && !body.error && body.configured !== false) {
    try {
      await ensureSchema();
      const viewed = req.headers && req.headers['x-hub-sync'] ? null : now;
      await db()`INSERT INTO api_cache (key, fetched_at, payload, path, viewed_at) VALUES (${cacheKey(ns, req)}, ${now}, ${JSON.stringify(body)}::jsonb, ${ns + '|' + pathOf(req)}, ${viewed})
        ON CONFLICT (key) DO UPDATE SET fetched_at = EXCLUDED.fetched_at, payload = EXCLUDED.payload, path = EXCLUDED.path, viewed_at = COALESCE(EXCLUDED.viewed_at, api_cache.viewed_at)`;
    } catch (e) { /* the copy is a bonus; never fail the request over it */ }
  }
  res.json({ ...body, _syncedAt: now });
}
export const SYNC_BUILD = () => BUILD;
/** After a change made in the Hub (targets, names, Meta budgets), drop the copies it affects so the next visit reads fresh. */
export async function dropCopies(ns, like = '%') { try { await db()`DELETE FROM api_cache WHERE path LIKE ${ns + '|' + like}`; } catch (e) { /* nothing saved yet */ } }
