import { db, ensureSchema, SYNC_BUILD } from './_lib.js';
import { ensureShopSchema, syncChunk } from './_shopify.js';

/* The daily sync (18:00 Cairo, Vercel cron) and "Sync now": brings Shopify's orders in, then asks the Hub's own Odoo,
   Meta and Shopify pages for fresh numbers for every view someone opened in the last 14 days, so the next visit gets a
   copy made today. Each page is its own request (and its own function run), a few at a time. */

const PATH = { odoo: '/api/odoo', meta: '/api/meta', shop: '/api/shopify' };
const origin = () => { const h = process.env.VERCEL_PROJECT_PRODUCTION_URL || process.env.VERCEL_URL; return h ? 'https://' + h.replace(/^https?:\/\//, '') : ''; };

export async function syncAll({ budgetMs = 52000, kind = 'daily' } = {}) {
  const t0 = Date.now(), left = () => budgetMs - (Date.now() - t0);
  await ensureSchema();
  let shop = null;
  try { await ensureShopSchema(); for (let i = 0; i < 8 && left() > 30000; i++) { shop = await syncChunk(); if (!shop || shop.done) break; } } catch (e) { shop = { error: String(e.message || e).slice(0, 200) }; }
  const since = Date.now() - 14 * 86400000, build = SYNC_BUILD();
  const views = await db()`SELECT path FROM api_cache WHERE key LIKE ${'%@' + build + ':%'} AND path IS NOT NULL AND (viewed_at IS NULL OR viewed_at > ${since}) ORDER BY viewed_at DESC NULLS LAST LIMIT 120`;
  const base = origin(), secret = process.env.CRON_SECRET;
  let ok = 0, failed = 0, skipped = 0;
  if (base && secret) {
    const queue = views.map((v) => { const [ns, q] = String(v.path).split('|'); return PATH[ns] ? `${base}${PATH[ns]}?${q ? q + '&' : ''}refresh=1` : null; }).filter(Boolean);
    const work = async () => {
      while (queue.length) {
        if (left() < 6000) { skipped += queue.length; queue.length = 0; return; }
        const url = queue.shift(), ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), Math.max(4000, left() - 2000));
        try { const r = await fetch(url, { headers: { 'x-hub-sync': secret }, signal: ctl.signal }); if (r.ok) ok++; else failed++; } catch (e) { failed++; } finally { clearTimeout(timer); }
      }
    };
    await Promise.all(Array.from({ length: 6 }, work));
  }
  const secs = Math.round((Date.now() - t0) / 1000), note = [shop && shop.error ? 'Shopify: ' + shop.error : '', !secret ? 'CRON_SECRET is not set' : '', skipped ? skipped + ' pages left for the next run' : ''].filter(Boolean).join(' · ');
  await db()`INSERT INTO sync_log (at, kind, pages, failed, secs, note) VALUES (${Date.now()}, ${kind}, ${ok}, ${failed}, ${secs}, ${note})`;
  return { ok: true, pages: ok, failed, skipped, secs, shopify: shop && !shop.error ? (shop.done ? 'up to date' : 'part done') : shop && shop.error ? 'failed' : '', note };
}

export async function lastSync() {
  try { await ensureSchema(); const r = (await db()`SELECT at, kind, pages, failed, secs, note FROM sync_log ORDER BY at DESC LIMIT 1`)[0]; return r ? { at: Number(r.at), kind: r.kind, pages: r.pages, failed: r.failed, note: r.note } : null; } catch (e) { return null; }
}

/** Is it 18:00–18:59 in Cairo now? (two cron times cover summer and winter time; only one of them runs the sync) */
export function cairoSixPm(now = new Date()) {
  return +new Intl.DateTimeFormat('en-GB', { timeZone: process.env.DASHBOARD_TZ || 'Africa/Cairo', hour: '2-digit', hourCycle: 'h23' }).format(now) === 18;
}
