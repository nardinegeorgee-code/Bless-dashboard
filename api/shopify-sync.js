import { route, allow, HttpError, requireAdmin, dropCopies } from './_lib.js';
import { ensureShopSchema, syncChunk } from './_shopify.js';
import { syncAll, cairoSixPm } from './_sync.js';

// POST: the Super Admin pressing "Sync now" (the page calls it until `done` is true).
// GET: Vercel's daily scheduled run, which must carry the CRON_SECRET.
export default route(async (req, res) => {
  allow(req, ['GET', 'POST']);
  if (req.method === 'GET') {
    const secret = process.env.CRON_SECRET;
    if (!secret || req.headers.authorization !== `Bearer ${secret}`) throw new HttpError(401, 'Not allowed.');
    // The daily sync at 18:00 Cairo: two cron times (15:00 and 16:00 UTC) cover summer and winter time; only the one that lands at 18:xx in Cairo works.
    if (!cairoSixPm() && req.query.force !== '1') return res.json({ ok: true, skipped: 'not 18:00 in Cairo' });
    return res.json(await syncAll({ kind: 'daily' }));
  } else {
    await requireAdmin(req);
    if (req.body && req.body.all) return res.json(await syncAll({ kind: 'manual' }));
  }
  await ensureShopSchema();
  const out = await syncChunk();
  if (out.done) await dropCopies('shop'); // the Shopify page's saved copy is old now: the next view reads the new data
  res.json(out);
});
