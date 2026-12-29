import { gameApi } from './_game.js';
import { quotesApi, quoteCounts } from './_quotes.js';
import { stockApi, stockLive } from './_stock.js';
import { trackApi } from './_track.js';
import { monitorApi } from './_monitor.js';
import { lastSync } from './_sync.js';
import { marketingApi } from './_marketing.js';
import { weekplanApi } from './_weekplan.js';
import { meetingsApi } from './_meetings.js';
import { route, allow, db, getUser, mapUser, mapInstruction, mapSubmission, mapComment, mapRevision } from './_lib.js';

// One read endpoint. The server decides what each person may see:
// the Super Admin gets everything; everyone else gets the team list,
// the instructions addressed to them and their own uploads.
export default route(async (req, res) => {
  allow(req, req.query.game || req.query.q || req.query.st || req.query.lt || req.query.tm || req.query.mk || req.query.wp || req.query.mt ? ['GET', 'POST'] : ['GET']);
  res.setHeader('Cache-Control', 'no-store');
  if (req.query.game) return gameApi(req, res);
  if (req.query.q) return quotesApi(req, res); // quotations, approvals, invoices and the warehouse queue
  if (req.query.tm) return monitorApi(req, res); // Team Monitor: shifts, activity, screenshots, remote controls
  if (req.query.mk) return marketingApi(req, res); // marketing plan: year, quarters, months (Super Admin edits, CEO reads)
  if (req.query.wp) return weekplanApi(req, res); // weekly visit plans: salespeople, district managers, Super Admin
  if (req.query.mt) return meetingsApi(req, res); // weekly meeting: tasks per team with due dates (everyone sees their own team's)
  if (req.query.lt) return trackApi(req, res); // live map: positions from the salespeople's Hub app
  if (req.query.st) return stockApi(req, res); // inventory (preview until the Super Admin makes it live)
  const q = db();

  const [{ n }] = await q`SELECT COUNT(*)::int AS n FROM users`;
  if (n === 0) return res.json({ setup: true });

  const me = await getUser(req);
  if (!me) return res.json({ me: null });

  const users = (await q`SELECT * FROM users ORDER BY username_lower`).map(mapUser);
  let instructions = (await q`SELECT * FROM instructions ORDER BY created_at DESC`).map(mapInstruction);
  let submissions;

  if (me.role === 'super_admin') {
    submissions = (await q`SELECT * FROM submissions ORDER BY created_at DESC`).map(mapSubmission);
  } else {
    instructions = instructions.filter((i) => i.roles.includes(me.role) || i.userIds.includes(me.id));
    submissions = (await q`SELECT * FROM submissions WHERE user_id = ${me.id} ORDER BY created_at DESC`).map(mapSubmission);
  }

  // Ratings are an internal evaluation: only the Super Admin sees them.
  if (me.role !== 'super_admin') submissions = submissions.map((x) => ({ ...x, rating: null }));
  let speeds = [];
  if (me.role === 'super_admin') {
    speeds = (await q`SELECT instruction_id, user_id, score FROM eval_speed`).map((r) => ({ instructionId: r.instruction_id, userId: r.user_id, score: r.score === null ? null : Number(r.score) }));
  }
  // Conversation and edit history travel with the tasks this person is allowed to see.
  const ids = submissions.map((x) => x.id);
  let comments = [], revisions = [];
  const reads = (await q`SELECT comment_id FROM notif_reads WHERE user_id = ${me.id}`).map((r) => r.comment_id);
  if (ids.length) {
    comments = (await q`SELECT * FROM sub_comments WHERE submission_id = ANY(${ids}) ORDER BY created_at`).map(mapComment);
    revisions = (await q`SELECT * FROM sub_revisions WHERE submission_id = ANY(${ids}) ORDER BY saved_at`).map(mapRevision);
  }
  const qtc = await quoteCounts(me);
  qtc.stockLive = await stockLive();
  const sync = await lastSync();
  res.json({ me: mapUser(me), users, instructions, submissions, speeds, comments, revisions, reads, qtc, sync });
});
