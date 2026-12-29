/* Weekly meeting (route "meet"): action points of each company meeting, per team, with a timeline and due dates.
 * Super Admin adds a meeting by pasting the follow-up email (src/meetingParse.js) or by hand; teams report progress.
 * Server: api/_meetings.js through /api/data?mt=... Styles are prefixed .me2-. */
import { parseMail, addDays, weekday } from './meetingParse.js';
let H = { upload: async () => ({}), api: async () => ({}), esc: (s) => String(s ?? ''), users: () => [], route: () => '', toast: () => {} };
export function initMeeting(h) { H = { ...H, ...h }; }

const ST = { todo: 'To do', progress: 'In progress', blocked: 'Blocked', done: 'Done' };
const TC = ['#B9577D', '#8B5CF6', '#C77B1B', '#0E8F9C', '#3B78E0', '#1F9D74', '#7A2F64', '#64748B'];
const M = { data: null, err: '', sel: '', team: '', draft: null, mail: '', busy: false, note: null, noteText: '', pick: [], up: [], rm: [], prog: '' };
const OX = 'application/vnd.openxmlformats-officedocument.';
/* Files an update can carry (the same types are allowed in api/upload.js) */
const FT = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', svg: 'image/svg+xml', heic: 'image/heic', mp4: 'video/mp4', webm: 'video/webm', mov: 'video/quicktime', pdf: 'application/pdf', txt: 'text/plain', csv: 'text/csv', doc: 'application/msword', docx: OX + 'wordprocessingml.document', xls: 'application/vnd.ms-excel', xlsx: OX + 'spreadsheetml.sheet', ppt: 'application/vnd.ms-powerpoint', pptx: OX + 'presentationml.presentation', psd: 'image/vnd.adobe.photoshop', ai: 'application/postscript', zip: 'application/zip' };
const ext = (n) => (String(n).split('.').pop() || '').toLowerCase();
const MB = (b) => (b < 1048576 ? Math.max(1, Math.round(b / 1024)) + ' KB' : (b / 1048576).toFixed(1) + ' MB');
const openNote = (id, text) => { M.note = id; M.noteText = text || ''; M.pick = []; M.up = []; M.rm = []; };
function addPick(files) {
  const bad = [];
  for (const f of files) { if (!FT[ext(f.name)]) bad.push(`${f.name} (type not supported)`); else if (f.size > 20 * 1048576) bad.push(`${f.name} (over 20 MB)`); else if (M.pick.length + M.up.length >= 20) bad.push(`${f.name} (20 at a time)`); else M.pick.push(f); }
  if (bad.length) H.toast('Not added: ' + bad.join(', '));
  draw();
}
function filesHTML(files) {
  return files.length ? `<div class="me2-fs">${files.map((f) => { const pic = /^image\/(png|jpeg|gif|webp|svg)/.test(f.type), tip = `${f.name} · ${MB(f.size)}${f.by ? ' · ' + f.by : ''}`; return `<a href="${e(f.url)}" target="_blank" rel="noopener" title="${e(tip)}"${pic ? ` data-act="zoom" data-src="${e(f.url)}" data-cap="${e(f.name)}"` : ''}>${pic ? `<img loading="lazy" src="${e(f.url)}" alt="">` : `<i>${e(ext(f.name).slice(0, 4).toUpperCase())}</i>`}<span>${e(f.name)}</span></a>`; }).join('')}</div>` : '';
}
function noteForm(t) {
  const row = (name, size, act, i) => `<li><span>${e(name)} <small>${MB(size)}</small></span><button type="button" class="btn sm ghost" data-mt="${act}" data-i="${i}" aria-label="Remove ${e(name)}"${M.busy ? ' disabled' : ''}>Remove</button></li>`;
  const keep = t.files.filter((f) => !M.rm.includes(f.url));
  return `<form class="me2-nf" data-mtf="${e(t.id)}"><textarea class="textarea" data-mtn="1" maxlength="1000" aria-label="Update on ${e(t.title)}" placeholder="What is done, or what is blocking you?">${e(M.noteText)}</textarea>
    ${keep.length + M.up.length + M.pick.length ? `<ul class="me2-pk">${keep.map((f) => row(f.name, f.size, 'f-rm', t.files.indexOf(f))).join('')}${M.up.map((f, i) => row(f.name, f.size, 'f-up', i)).join('')}${M.pick.map((f, i) => row(f.name, f.size, 'f-pick', i)).join('')}</ul>` : ''}
    <label class="me2-at"><input type="file" multiple data-mtp="1"${M.busy ? ' disabled' : ''}><b>+ Add files or pictures</b><small>Choose, drop or paste. Pictures, video, PDF, Word, Excel, PowerPoint, PSD, AI or ZIP, up to 20 MB each.</small></label>
    <span><button class="btn sm primary"${M.busy ? ' disabled' : ''}>${M.busy ? M.prog || 'Saving…' : 'Save update'}</button><button type="button" class="btn sm ghost" data-mt="note-x"${M.busy ? ' disabled' : ''}>Cancel</button></span></form>`;
}
const e = (s) => H.esc(s);
const today = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Africa/Cairo' });
const fD = (d, o = { weekday: 'short', day: 'numeric', month: 'short' }) => new Date(d + 'T12:00:00Z').toLocaleDateString('en-GB', { ...o, timeZone: 'UTC' });
const long = (d) => fD(d, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
const gap = (a, b) => Math.round((new Date(b) - new Date(a)) / 864e5);
const late = (t) => t.status !== 'done' && t.due < today();
const pl = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
const teams = () => [...new Set([...M.data.teams, ...M.data.tasks.map((t) => t.team), ...(M.draft ? M.draft.tasks.map((t) => t.team).filter(Boolean) : [])])];
const color = (t) => TC[Math.max(0, teams().indexOf(t)) % TC.length];
const userName = (id) => (H.users().find((u) => u.id === id) || {}).username || '';
function dueText(t) {
  if (t.status === 'done') return 'Done';
  const n = gap(today(), t.due);
  return n < 0 ? `${pl(-n, 'day')} late` : n === 0 ? 'Due today' : n === 1 ? 'Due tomorrow' : `${n} days left`;
}

export async function meetEnter() { draw(); if (!M.draft) await load(); }
async function load() {
  try { M.data = await H.api('GET', '/api/data?mt=list'); M.err = ''; } catch (err) { M.err = err.message; }
  draw();
}
async function post(body, msg) {
  if (M.busy) return false;
  M.busy = true; draw();
  let ok = false;
  try { const r = await H.api('POST', '/api/data?mt=1', body); M.data = r; if (r.id) M.sel = r.id; ok = true; } catch (err) { H.toast(err.message); }
  M.busy = false; if (ok && msg) H.toast(msg);
  return ok;
}

/* ---------- page ---------- */
function draw() {
  const root = document.getElementById('live'); if (!root || H.route() !== 'meet') return;
  if (!M.data) { root.innerHTML = M.err ? `<div class="empty"><b>Could not open the weekly meeting</b><span>${e(M.err)}</span><button class="btn" data-mt="reload">Try again</button></div>` : '<div class="empty"><b>Loading…</b></div>'; return; }
  const y = window.scrollY;
  root.innerHTML = `<div class="rvw me2">${M.draft ? editor() : page()}</div>`;
  window.scrollTo(0, y);
}
function page() {
  const D = M.data, ms = D.meetings, edit = D.canEdit;
  if (M.sel !== 'open' && !ms.some((m) => m.id === M.sel)) M.sel = ms.length ? ms[0].id : '';
  const head = `<div class="head"><div><h1>Weekly meeting</h1><p>${D.seesAll ? 'What each team agreed to do, and by when.' : 'What your team agreed to do, and by when. Keep the status up to date.'}</p></div>${edit ? '<button class="btn primary" data-mt="new">+ New meeting</button>' : ''}</div>`;
  if (!ms.length) return head + `<div class="empty"><b>${edit ? 'No meetings yet' : 'No tasks for your team yet'}</b><span>${edit ? 'Press "New meeting" and paste the email you send after the meeting. Its tasks and deadlines are read for you.' : 'Tasks from the weekly meeting will show here.'}</span></div>`;
  const m = ms.find((x) => x.id === M.sel);
  const base = m ? D.tasks.filter((t) => t.meeting === m.id) : D.tasks.filter((t) => t.status !== 'done');
  const names = teams().filter((n) => base.some((t) => t.team === n));
  if (M.team && !names.includes(M.team)) M.team = '';
  const list = base.filter((t) => !M.team || t.team === M.team);
  const n = (f) => list.filter(f).length, done = n((t) => t.status === 'done'), lt = n(late);
  const soon = n((t) => t.status !== 'done' && !late(t) && gap(today(), t.due) <= 7), bl = n((t) => t.status === 'blocked');
  const older = m ? D.tasks.filter((t) => t.status !== 'done' && (ms.find((x) => x.id === t.meeting) || {}).date < m.date).length : 0;
  const tile = (l, v, s, c = '') => `<div class="rv-tile ${c}"><span class="rv-tl">${l}</span><b class="rv-tv">${v}</b><span class="rv-ts">${s}</span></div>`;
  return head + `<div class="me2-bar"><label class="me2-pick"><span>Meeting</span><select class="select" data-mts="sel">${ms.map((x) => `<option value="${e(x.id)}"${x.id === M.sel ? ' selected' : ''}>${e(long(x.date))}${x.title ? ' · ' + e(x.title) : ''}</option>`).join('')}<option value="open"${M.sel === 'open' ? ' selected' : ''}>All open tasks, every meeting</option></select></label>${m && edit ? '<span class="me2-acts"><button class="btn sm" data-mt="edit">Edit meeting</button><button class="btn sm ghost danger" data-mt="del">Delete</button></span>' : ''}</div>
    ${older ? `<button class="me2-older" data-mt="older"><b>${pl(older, 'task')} from earlier meetings ${older === 1 ? 'is' : 'are'} still open.</b> Show all open tasks</button>` : ''}
    ${m && m.notes ? `<p class="me2-notes">${e(m.notes)}</p>` : ''}
    <div class="me2-tiles">${m ? tile('Done', `${done} of ${list.length}`, list.length ? Math.round((done / list.length) * 100) + '% finished' : '') : tile('Open', list.length, 'not finished yet')}${tile('Due in 7 days', soon, 'still to finish')}${tile('Late', lt, 'past the due date', lt ? 'kp-tb' : '')}${tile('Blocked', bl, 'need help', bl ? 'kp-tw' : '')}</div>
    ${names.length > 1 ? `<div class="me2-chips" role="group" aria-label="Team">${['', ...names].map((x) => `<button type="button" aria-pressed="${M.team === x}" data-mt="team" data-v="${e(x)}">${x ? `<i style="background:${color(x)}"></i>${e(x)}` : 'All teams'}</button>`).join('')}</div>` : ''}
    ${list.length ? timeline(list, m) + names.filter((x) => !M.team || x === M.team).map((x) => teamCard(x, list.filter((t) => t.team === x), !m)).join('') : '<div class="empty"><b>Nothing open</b><span>Every task is finished.</span></div>'}`;
}

function timeline(list, m) {
  const starts = list.map((t) => t.start).sort(), dues = list.map((t) => t.due).sort(), now = today();
  let a = m && m.date < starts[0] ? m.date : starts[0]; if (now < a && gap(now, a) < 14) a = now;
  let b = dues[dues.length - 1]; if (now > b && gap(b, now) < 14) b = now;
  const span = gap(a, b) + 1, at = (d) => (gap(a, d) / span) * 100, step = Math.max(1, Math.ceil(span / 7 / 6)) * 7;
  const ticks = []; for (let d = a; d <= b; d = addDays(d, span <= 10 ? 2 : step)) ticks.push(d);
  const line = now >= a && now <= b ? `<i class="me2-now" style="left:${at(now) + 50 / span}%"></i>` : '';
  const grid = ticks.map((d) => `<i class="me2-g" style="left:${at(d)}%"></i>`).join('');
  return `<section class="panel rv-card"><div class="rv-ch"><h2>Timeline</h2><span class="me2-lg"><span><i class="s-todo"></i>To do</span><span><i class="s-progress"></i>In progress</span><span><i class="s-blocked"></i>Blocked</span><span><i class="s-late"></i>Late</span><span><i class="s-done"></i>Done</span></span></div>
    <div class="me2-tl"><div class="me2-r me2-ax"><span></span><div>${ticks.map((d, i) => (at(d) > 92 && i ? '' : `<span style="left:${at(d)}%">${fD(d, { day: 'numeric', month: 'short' })}</span>`)).join('')}</div></div>
    ${teams().filter((n) => list.some((t) => t.team === n)).map((n) => `<div class="me2-tn"><i style="background:${color(n)}"></i>${e(n)}</div>${list.filter((t) => t.team === n).map((t) => {
    const l = at(t.start), w = ((gap(t.start, t.due) + 1) / span) * 100, end = l + w, lab = fD(t.due, { day: 'numeric', month: 'short' });
    const side = end <= 84 ? 'after' : w >= 22 ? 'in' : 'before'; // where the due date is written: after the bar, or inside or before it near the right edge
    return `<div class="me2-r"><span class="me2-rl" title="${e(t.title)}">${e(t.title)}</span><div class="me2-tr" title="${e(`${t.title}: ${fD(t.start)} to ${fD(t.due)}, ${late(t) ? 'late' : ST[t.status].toLowerCase()}`)}">${grid}${line}<b class="s-${late(t) ? 'late' : t.status}" style="left:${l}%;width:${w}%"></b><em class="${side}" style="${side === 'in' ? `right:${100 - end}%;padding-right:9px` : side === 'before' ? `right:${100 - l}%;padding-right:7px` : `left:${end}%;padding-left:7px`}">${lab}</em></div></div>`;
  }).join('')}`).join('')}</div>${line ? '<p class="rv-note">The dashed line is today. Each bar runs from the start date to the due date.</p>' : ''}</section>`;
}

function teamCard(name, list, showMeeting) {
  const can = M.data.canEdit || !M.data.seesAll, dn = list.filter((t) => t.status === 'done').length;
  return `<section class="panel rv-card me2-team" style="--tc:${color(name)}"><div class="rv-ch"><h2>${e(name)}</h2><span class="muted">${dn} of ${list.length} done</span></div><ul class="me2-list">${list.map((t) => {
    const who = userName(t.owner), mt = M.data.meetings.find((x) => x.id === t.meeting);
    return `<li class="${t.status === 'done' ? 'is-done' : ''}"><div class="me2-tx"><b>${e(t.title)}</b>${t.details ? `<p>${e(t.details)}</p>` : ''}<span class="me2-meta">${[who && 'With ' + e(who), showMeeting && mt && 'Meeting of ' + fD(mt.date, { day: 'numeric', month: 'short' })].filter(Boolean).join(' · ')}</span>
      ${M.note === t.id ? noteForm(t)
      : `${t.note ? `<p class="me2-up"><b>${e(t.noteBy)}:</b> ${e(t.note)}</p>` : ''}${filesHTML(t.files)}${can ? `<button class="me2-add" data-mt="note" data-id="${e(t.id)}">${t.note || t.files.length ? 'Edit update or files' : '+ Add an update or files'}</button>` : ''}`}</div>
      <div class="me2-due${late(t) ? ' late' : t.status !== 'done' && gap(today(), t.due) <= 2 ? ' soon' : ''}"><b>${fD(t.due)}</b><span>${dueText(t)}</span></div>
      ${can ? `<select class="select me2-st s-${t.status}" data-mts="status" data-id="${e(t.id)}" aria-label="Status of ${e(t.title)}"${M.busy ? ' disabled' : ''}>${Object.entries(ST).map(([k, l]) => `<option value="${k}"${k === t.status ? ' selected' : ''}>${l}</option>`).join('')}</select>` : `<span class="me2-st ro s-${t.status}">${ST[t.status]}</span>`}</li>`;
  }).join('')}</ul></section>`;
}

/* ---------- editor (Super Admin) ---------- */
const blank = (team = '') => ({ team, title: '', details: '', start: M.draft ? M.draft.date : today(), due: '', owner: '' });
function editor() {
  const d = M.draft, us = H.users().filter((u) => u.role !== 'super_admin').sort((a, b) => a.username.localeCompare(b.username));
  const warn = d.tasks.filter((t) => t.warn).length;
  return `<div class="head"><div><h1>${d.id ? 'Edit meeting' : 'New meeting'}</h1><p>${d.id ? 'Progress reported by the teams is kept.' : 'Paste the email you send after the meeting, or add tasks one by one.'}</p></div></div>
    ${d.id ? '' : `<section class="panel rv-card"><div class="rv-ch"><h2>Paste the email</h2></div><textarea class="textarea me2-mail" data-mtm="1" aria-label="The meeting email" placeholder="Marketing&#10;1. Task name: what to do&#10;Deadline: Monday, 5 January">${e(M.mail)}</textarea><div class="row"><button class="btn${d.tasks.length ? '' : ' primary'}" data-mt="read">Read the tasks</button><span class="muted">Nothing is saved until you press Save.</span></div></section>`}
    <section class="panel rv-card"><div class="grid2"><div class="field"><label for="me2-date">Meeting date</label><input class="input" id="me2-date" type="date" data-mtd="date" value="${e(d.date)}"></div><div class="field"><label for="me2-title">Title (optional)</label><input class="input" id="me2-title" data-mtd="title" maxlength="120" value="${e(d.title)}"></div></div>
      <div class="field"><label for="me2-notes">Notes (optional, seen by you and the CEO)</label><textarea class="textarea me2-short" id="me2-notes" data-mtd="notes" maxlength="4000">${e(d.notes)}</textarea></div></section>
    <section class="panel rv-card"><div class="rv-ch"><h2>Tasks <span class="muted">${d.tasks.length}</span></h2>${warn ? `<span class="me2-w">${pl(warn, 'date')} to check</span>` : ''}</div>
      ${d.tasks.map((t, i) => `<div class="me2-e"><div class="field"><label for="me2-n${i}">Task</label><input class="input" id="me2-n${i}" data-mtt="${i}.title" maxlength="200" value="${e(t.title)}"></div>
        <div class="field"><label for="me2-t${i}">Team</label><select class="select" id="me2-t${i}" data-mtt="${i}.team"><option value="">Choose</option>${teams().map((n) => `<option${n === t.team ? ' selected' : ''}>${e(n)}</option>`).join('')}</select></div>
        <div class="field"><label for="me2-s${i}">Start</label><input class="input" id="me2-s${i}" type="date" data-mtt="${i}.start" value="${e(t.start)}"></div>
        <div class="field"><label for="me2-d${i}">Due</label><input class="input" id="me2-d${i}" type="date" data-mtt="${i}.due" value="${e(t.due)}"></div>
        <div class="field"><label for="me2-o${i}">Person (optional)</label><select class="select" id="me2-o${i}" data-mtt="${i}.owner"><option value="">Whole team</option>${us.map((u) => `<option value="${e(u.id)}"${u.id === t.owner ? ' selected' : ''}>${e(u.username)}</option>`).join('')}</select></div>
        <div class="field me2-wd"><label for="me2-x${i}">Details</label><textarea class="textarea me2-short" id="me2-x${i}" data-mtt="${i}.details" maxlength="2000">${e(t.details)}</textarea></div>
        ${t.warn ? `<p class="me2-w">${e(t.warn)}</p>` : ''}<button class="btn sm ghost danger me2-rm" data-mt="rm" data-i="${i}">Remove task</button></div>`).join('') || '<p class="muted">No tasks yet.</p>'}
      <div class="row"><button class="btn sm" data-mt="add">+ Add a task</button></div></section>
    <div class="me2-save"><button class="btn ghost" data-mt="cancel">Cancel</button><button class="btn primary" data-mt="save"${M.busy || !d.tasks.length ? ' disabled' : ''}>${M.busy ? 'Saving…' : d.id ? 'Save changes' : `Save ${pl(d.tasks.length, 'task')}`}</button></div>`;
}

/* ---------- events ---------- */
const on = () => H.route() === 'meet';
document.addEventListener('click', async (ev) => {
  const b = ev.target.closest && ev.target.closest('[data-mt]'); if (!b || !on()) return;
  const a = b.dataset.mt, d = M.draft;
  if (a === 'reload') load();
  else if (a === 'team') { M.team = b.dataset.v; draw(); }
  else if (a === 'older') { M.sel = 'open'; M.team = ''; draw(); }
  else if (a === 'new') { M.mail = ''; const t = today(); M.draft = { id: '', date: addDays(t, -((weekday(t) + 6) % 7)), title: '', notes: '', tasks: [], removed: [] }; draw(); window.scrollTo(0, 0); }
  else if (a === 'edit') { const m = M.data.meetings.find((x) => x.id === M.sel); M.draft = { ...m, removed: [], tasks: M.data.teams.concat('*').flatMap((n) => M.data.tasks.filter((t) => t.meeting === m.id && (n === '*' ? !M.data.teams.includes(t.team) : t.team === n))).map((t) => ({ ...t })) }; draw(); window.scrollTo(0, 0); }
  else if (a === 'del') { const m = M.data.meetings.find((x) => x.id === M.sel), n = M.data.tasks.filter((t) => t.meeting === m.id).length; if (confirm(`Delete the meeting of ${long(m.date)} and its ${pl(n, 'task')}? This cannot be undone.`)) { await post({ action: 'delete', id: m.id }, 'Meeting deleted.'); draw(); } }
  else if (a === 'read') {
    const r = parseMail(M.mail, M.data.teams, today());
    if (!r.tasks.length) return H.toast('No tasks found. Each task needs a line like "1. Name: what to do" under its team name.');
    if (d.tasks.some((t) => t.title) && !confirm('Replace the tasks below with the ones in the email?')) return;
    d.date = r.date; d.tasks = r.tasks.map((t) => ({ owner: '', ...t })); draw();
  }
  else if (a === 'add') { d.tasks.push(blank((d.tasks[d.tasks.length - 1] || {}).team)); draw(); const n = document.getElementById('me2-n' + (d.tasks.length - 1)); if (n) n.focus(); }
  else if (a === 'rm') { const t = d.tasks[+b.dataset.i]; if (t.title && !confirm(`Remove "${t.title}"?`)) return; if (t.id) d.removed.push(t.id); d.tasks.splice(+b.dataset.i, 1); draw(); }
  else if (a === 'cancel') { if (meetLeaveOk()) { M.draft = null; draw(); window.scrollTo(0, 0); } }
  else if (a === 'save') { const ok = await post({ action: 'save', id: d.id, date: d.date, title: d.title, notes: d.notes, removed: d.removed, tasks: d.tasks }, 'Meeting saved.'); if (ok) { M.draft = null; M.team = ''; } draw(); if (ok) window.scrollTo(0, 0); }
  else if (a === 'note') { const t = M.data.tasks.find((x) => x.id === b.dataset.id); if ((M.pick.length || M.up.length) && !confirm('Leave the other update without saving its files?')) return; openNote(t.id, t.note); draw(); const n = document.querySelector('[data-mtn]'); if (n) n.focus(); }
  else if (a === 'note-x') { openNote(null); draw(); }
  else if (a === 'f-pick' || a === 'f-up') { M[a === 'f-up' ? 'up' : 'pick'].splice(+b.dataset.i, 1); draw(); }
  else if (a === 'f-rm') { const t = M.data.tasks.find((x) => x.id === M.note); M.rm.push(t.files[+b.dataset.i].url); draw(); }
});
document.addEventListener('submit', async (ev) => {
  const id = ev.target.dataset && ev.target.dataset.mtf; if (!id || !on()) return;
  ev.preventDefault();
  if (M.busy) return;
  // Files go up first. One that fails stays in the list, so pressing Save again sends only what is missing.
  const all = M.pick.slice(), failed = [];
  M.busy = true;
  for (let i = 0; i < all.length; i++) {
    M.prog = `Uploading ${i + 1} of ${all.length}…`; draw();
    const f = all[i], type = FT[ext(f.name)];
    try { const r = await H.upload(f, type); M.up.push({ url: r.url, name: f.name, type, size: f.size }); M.pick.splice(M.pick.indexOf(f), 1); } catch (err) { failed.push(f.name); }
  }
  M.busy = false; M.prog = '';
  if (failed.length) { H.toast('Could not upload ' + failed.join(', ') + '. Press Save update to try again.'); return draw(); }
  const t = M.data.tasks.find((x) => x.id === id);
  if (t && await post({ action: 'status', id, status: t.status, note: M.noteText, addFiles: M.up, removeFiles: M.rm }, 'Update saved.')) openNote(null);
  draw();
});
document.addEventListener('paste', (ev) => { const f = on() && M.note && !M.busy && ev.clipboardData ? [...ev.clipboardData.files] : []; if (f.length) { ev.preventDefault(); addPick(f); } });
for (const k of ['dragover', 'drop']) document.addEventListener(k, (ev) => { const z = on() && !M.busy && ev.target.closest && ev.target.closest('.me2-nf'); if (!z || !ev.dataTransfer || ![...ev.dataTransfer.types].includes('Files')) return; ev.preventDefault(); if (k === 'drop') addPick([...ev.dataTransfer.files]); });
document.addEventListener('input', (ev) => {
  const t = ev.target, s = t && t.dataset; if (!s || !on()) return;
  if (s.mtm) M.mail = t.value; else if (s.mtn) M.noteText = t.value;
  else if (s.mtd && M.draft) { if (s.mtd === 'date') { const old = M.draft.date; for (const x of M.draft.tasks) if (x.start === old) x.start = t.value; } M.draft[s.mtd] = t.value; }
  else if (s.mtt && M.draft) { const [i, k] = s.mtt.split('.'), x = M.draft.tasks[+i]; x[k] = t.value; if (k === 'due') x.warn = ''; }
});
document.addEventListener('change', async (ev) => {
  const t = ev.target, s = t && t.dataset; if (!s || !on()) return;
  if (s.mtp) return addPick([...t.files]);
  if (s.mtd === 'date' || /\.due$/.test(s.mtt || '')) return setTimeout(draw, 0);
  if (s.mts === 'sel') { if (!meetLeaveOk()) return draw(); M.sel = t.value; openNote(null); draw(); }
  else if (s.mts === 'status') { await post({ action: 'status', id: s.id, status: t.value }, t.value === 'blocked' ? 'Saved. Add an update to say what is blocking it.' : 'Status saved.'); draw(); }
});
export function meetLeaveOk() { return !on() || !(M.draft || M.pick.length || M.up.length) || confirm(M.draft ? 'Leave without saving this meeting?' : 'Leave without saving your files?'); }
export function meetClean() { M.draft = null; openNote(null); }
window.addEventListener('beforeunload', (ev) => { if (on() && (M.draft || M.pick.length || M.up.length)) { ev.preventDefault(); ev.returnValue = ''; } });
