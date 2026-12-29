/**
 * Weekly meeting (route "meet" in the Hub): the action points of each company meeting, per team, with start and due dates.
 * Routed through /api/data?mt=... (the Hobby plan has no free function slots).
 *
 *   GET  ?mt=list                                   -> { meetings, tasks, teams, canEdit, seesAll }
 *   POST ?mt=1 { action: 'save', id?, date, title, notes, tasks: [{ id?, team, title, details, start, due, owner }], removed: [ids] }
 *              { action: 'status', id, status, note?, addFiles?: [{ url, name, type, size }], removeFiles?: [urls] }   progress of one task
 *              { action: 'delete', id }                 a meeting and its tasks
 *
 * Super Admin writes. The CEO reads everything. Everyone else sees only the tasks of their own team (by role, TEAMS)
 * or given to them by name, and can move those tasks forward and leave an update. Dates are 'YYYY-MM-DD' text (Cairo days).
 */
import { del } from '@vercel/blob';
import { db, getUser, HttpError, rid } from './_lib.js';

export const TEAMS = [
  { name: 'Marketing', roles: ['marketing_specialist', 'graphic_designer', 'media_buyer', 'content_creator', 'moderator', 'pr'] },
  { name: 'R&D', roles: [] },
  { name: 'Supply Chain and Purchasing', roles: ['warehouse'] },
  { name: 'E-commerce', roles: ['ecommerce'] },
  { name: 'Sales', roles: ['salesperson', 'district_manager', 'telesales'] },
  { name: 'Finance', roles: ['finance'] },
];
export const STATUSES = ['todo', 'progress', 'blocked', 'done'];

let ready;
function ensure() {
  if (!ready) {
    ready = (async () => {
      const q = db();
      await q`CREATE TABLE IF NOT EXISTS meetings (id TEXT PRIMARY KEY, day TEXT NOT NULL UNIQUE, title TEXT NOT NULL DEFAULT '', notes TEXT NOT NULL DEFAULT '', created_by TEXT, created_at BIGINT, updated_at BIGINT)`;
      await q`CREATE TABLE IF NOT EXISTS meeting_tasks (id TEXT PRIMARY KEY, meeting_id TEXT NOT NULL, team TEXT NOT NULL, title TEXT NOT NULL, details TEXT NOT NULL DEFAULT '', start_on TEXT NOT NULL DEFAULT '', due_on TEXT NOT NULL DEFAULT '', owner TEXT NOT NULL DEFAULT '', status TEXT NOT NULL DEFAULT 'todo', note TEXT NOT NULL DEFAULT '', note_by TEXT, pos INT NOT NULL DEFAULT 0, done_at BIGINT, status_at BIGINT, status_by TEXT)`;
      await q`ALTER TABLE meeting_tasks ADD COLUMN IF NOT EXISTS files JSONB NOT NULL DEFAULT '[]'`;
      await q`CREATE INDEX IF NOT EXISTS meeting_tasks_m ON meeting_tasks (meeting_id)`;
    })();
    ready.catch(() => { ready = null; });
  }
  return ready;
}

const txt = (v, max) => String(v ?? '').replace(/\r/g, '').trim().slice(0, max);
/** A real calendar day or ''. */
export function day(v) {
  const s = String(v || '');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return '';
  const d = new Date(s + 'T00:00:00Z');
  return !Number.isNaN(+d) && d.toISOString().slice(0, 10) === s ? s : '';
}
export function cleanTask(x, meetingDay) {
  x = x && typeof x === 'object' ? x : {};
  const t = { id: txt(x.id, 40), team: txt(x.team, 60), title: txt(x.title, 200), details: txt(x.details, 2000), start: day(x.start) || meetingDay, due: day(x.due), owner: txt(x.owner, 60) };
  if (!t.title) throw new HttpError(400, 'Every task needs a name.');
  if (!t.team) throw new HttpError(400, `Choose a team for "${t.title}".`);
  if (!t.due) throw new HttpError(400, `Add a due date for "${t.title}".`);
  if (t.due < t.start) throw new HttpError(400, `"${t.title}" is due before it starts. Check its dates.`);
  return t;
}
// Only files uploaded from this page (folder meeting/) can be attached, so removing one here can never delete another page's file.
const FILE_URL = /^https:\/\/[a-z0-9-]+\.public\.blob\.vercel-storage\.com\/meeting\/[^?#]+$/i;
export function cleanFiles(a, by, at) {
  const out = (Array.isArray(a) ? a : []).slice(0, 20).map((f) => ({ url: String((f && f.url) || ''), name: txt(f && f.name, 200) || 'file', type: txt(f && f.type, 100), size: Number(f && f.size) || 0, by, at }));
  if (out.some((f) => !FILE_URL.test(f.url) || f.url.includes('/../'))) throw new HttpError(400, 'Unexpected file location.');
  return out;
}
const dropBlobs = async (files) => { const u = files.map((f) => f.url).filter((x) => FILE_URL.test(x)); if (u.length) { try { await del(u); } catch (e) { console.error('blob delete failed', e); } } };
const mapTask = (r) => ({ id: r.id, meeting: r.meeting_id, team: r.team, title: r.title, details: r.details, start: r.start_on, due: r.due_on, owner: r.owner, status: r.status, note: r.note, noteBy: r.note_by || '', files: r.files || [], doneAt: r.done_at ? Number(r.done_at) : null, at: r.status_at ? Number(r.status_at) : null, by: r.status_by || '' });
export const isMine = (me, t) => t.owner === me.id || (TEAMS.find((x) => x.name === t.team) || { roles: [] }).roles.includes(me.role);

async function list(me) {
  const q = db(), all = me.role === 'super_admin' || me.role === 'ceo';
  let meetings = (await q`SELECT * FROM meetings ORDER BY day DESC`).map((r) => ({ id: r.id, date: r.day, title: r.title, notes: r.notes }));
  let tasks = (await q`SELECT * FROM meeting_tasks ORDER BY due_on, pos`).map(mapTask);
  if (!all) {
    tasks = tasks.filter((t) => isMine(me, t));
    const has = new Set(tasks.map((t) => t.meeting));
    meetings = meetings.filter((m) => has.has(m.id)).map((m) => ({ ...m, notes: '' })); // notes are for the Super Admin and CEO
  }
  return { meetings, tasks, teams: TEAMS.map((t) => t.name), canEdit: me.role === 'super_admin', seesAll: all };
}

export async function meetingsApi(req, res) {
  await ensure();
  const me = await getUser(req);
  if (!me) throw new HttpError(401, 'Please sign in again.');
  if (req.method === 'GET') return res.json(await list(me));

  const q = db(), b = req.body || {}, now = Date.now();
  if (b.action === 'status') {
    const [r] = await q`SELECT * FROM meeting_tasks WHERE id = ${txt(b.id, 40)}`;
    if (!r || (me.role !== 'super_admin' && !isMine(me, mapTask(r)))) throw new HttpError(404, 'That task is not on your list any more. Reload the page.');
    if (!STATUSES.includes(b.status)) throw new HttpError(400, 'Unknown status.');
    const doneAt = b.status === 'done' ? r.done_at || now : null;
    const note = b.note === undefined ? r.note : txt(b.note, 1000), add = cleanFiles(b.addFiles, me.username, now), rm = (Array.isArray(b.removeFiles) ? b.removeFiles : []).map(String).slice(0, 100);
    if ((r.files || []).length + add.length - rm.length > 50) throw new HttpError(400, 'A task can hold up to 50 files. Remove some first.');
    // Files are merged inside the database, so two people adding files at the same time both keep theirs.
    await q`UPDATE meeting_tasks SET status = ${b.status}, note = ${note}, note_by = ${note === r.note ? r.note_by : me.username},
      files = (SELECT COALESCE(jsonb_agg(f), '[]'::jsonb) FROM jsonb_array_elements(files || ${JSON.stringify(add)}::jsonb) f WHERE NOT (f->>'url' = ANY(${rm}::text[]))), done_at = ${doneAt}, status_at = ${now}, status_by = ${me.username} WHERE id = ${r.id}`;
    await dropBlobs((r.files || []).filter((f) => rm.includes(f.url)));
    return res.json(await list(me));
  }

  if (me.role !== 'super_admin') throw new HttpError(403, 'Only the Super Admin can change meetings.');
  if (b.action === 'delete') {
    const id = txt(b.id, 40);
    const old = await q`SELECT files FROM meeting_tasks WHERE meeting_id = ${id}`;
    await q.transaction([q`DELETE FROM meeting_tasks WHERE meeting_id = ${id}`, q`DELETE FROM meetings WHERE id = ${id}`]);
    await dropBlobs(old.flatMap((r) => r.files || []));
    return res.json(await list(me));
  }
  if (b.action === 'save') {
    const date = day(b.date);
    if (!date) throw new HttpError(400, 'Choose the date of the meeting.');
    const tasks = (Array.isArray(b.tasks) ? b.tasks : []).slice(0, 200).map((t) => cleanTask(t, date));
    if (!tasks.length) throw new HttpError(400, 'Add at least one task.');
    let id = txt(b.id, 40);
    const [same] = await q`SELECT id FROM meetings WHERE day = ${date}`;
    if (same && same.id !== id) throw new HttpError(409, 'There is already a meeting on that date. Open it and press Edit to add tasks to it.');
    if (id && !(await q`SELECT id FROM meetings WHERE id = ${id}`).length) throw new HttpError(404, 'That meeting was deleted. Reload the page.');
    const ops = [], title = txt(b.title, 120), notes = txt(b.notes, 4000);
    if (id) ops.push(q`UPDATE meetings SET day = ${date}, title = ${title}, notes = ${notes}, updated_at = ${now} WHERE id = ${id}`);
    else { id = rid('mt'); ops.push(q`INSERT INTO meetings (id, day, title, notes, created_by, created_at, updated_at) VALUES (${id}, ${date}, ${title}, ${notes}, ${me.username}, ${now}, ${now})`); }
    const gone = (Array.isArray(b.removed) ? b.removed : []).slice(0, 200).map((x) => txt(x, 40));
    const old = gone.length ? await q`SELECT files FROM meeting_tasks WHERE meeting_id = ${id} AND id = ANY(${gone}::text[])` : [];
    for (const x of gone) ops.push(q`DELETE FROM meeting_tasks WHERE id = ${x} AND meeting_id = ${id}`);
    // Progress (status, update) is never touched here, so editing a meeting cannot undo what a team reported meanwhile.
    tasks.forEach((t, i) => ops.push(t.id
      ? q`UPDATE meeting_tasks SET team = ${t.team}, title = ${t.title}, details = ${t.details}, start_on = ${t.start}, due_on = ${t.due}, owner = ${t.owner}, pos = ${i} WHERE id = ${t.id} AND meeting_id = ${id}`
      : q`INSERT INTO meeting_tasks (id, meeting_id, team, title, details, start_on, due_on, owner, pos) VALUES (${rid('tk') + i}, ${id}, ${t.team}, ${t.title}, ${t.details}, ${t.start}, ${t.due}, ${t.owner}, ${i})`));
    await q.transaction(ops);
    await dropBlobs(old.flatMap((r) => r.files || []));
    return res.json({ ...(await list(me)), id });
  }
  throw new HttpError(400, 'Unknown action.');
}
