/* Team Monitor: the Live Team Command Center (route "monitor") and "My shift" for each person (route "shift").
 * Server: api/_monitor.js through /api/data?tm=... Styles are prefixed .tm- (plus the shared .rv- ones). */
let H = { api: async () => ({}), esc: (s) => String(s ?? ''), avatar: () => '', me: () => null, roles: [], users: () => [], route: () => '', toast: () => {} };
export function initMonitor(h) { H = { ...H, ...h }; }

const T = { data: null, err: '', busy: false, q: '', role: '', state: '', sel: null, day: null, dayBusy: false, date: null, shot: null, drawer: null, rules: null, scope: 'all', scopeId: '', pairing: null, timer: null };
const e = (s) => H.esc(s);
const STATE = { active: ['Active', 'tm-on'], idle: ['Idle', 'tm-idle'], break: ['On break', 'tm-brk'], offline: ['Offline', 'tm-off'], ended: ['Offline', 'tm-off'] };
const CAT = { productive: 'Productive', neutral: 'Neutral', unproductive: 'Unproductive', mixed: 'Mixed' };
const hm = (secs) => { const m = Math.round((secs || 0) / 60); return m >= 60 ? `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, '0')}m` : `${m}m`; };
const clock = (ms) => (ms ? new Date(ms).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'Africa/Cairo' }) : '–');
const ago = (ms) => { if (!ms) return ''; const m = Math.round((Date.now() - ms) / 60000); return m < 1 ? 'just now' : m < 60 ? m + ' min' : Math.floor(m / 60) + 'h ' + (m % 60) + 'm'; };
const roleLabel = (k) => ((H.roles.find((r) => r.key === k) || {}).label || k);
const devIco = (k) => (k === 'mobile' ? '📱' : k === 'web' ? '🌐' : '💻');
const card = (title, body, extra = '', note = '') => `<section class="panel rv-card"><div class="rv-ch"><h2>${e(title)}</h2>${extra}</div>${body}${note ? `<p class="rv-note">${note}</p>` : ''}</section>`;
const tile = (l, v, sub, cls = '') => `<div class="rv-tile ${cls}"><span class="rv-tl">${e(l)}</span><b class="rv-tv">${v}</b>${sub ? `<span class="rv-ts">${sub}</span>` : ''}</div>`;
const seg = (act, cur, opts) => `<div class="seg" role="group">${opts.map(([v, l]) => `<button type="button" class="${String(cur) === String(v) ? 'on' : ''}" data-tm="${act}" data-v="${e(v)}">${l}</button>`).join('')}</div>`;

/* ---------- loading ---------- */
async function load(silent) {
  if (T.busy) return; T.busy = true; if (!silent) { T.err = ''; draw(); }
  try { T.data = await H.api('GET', '/api/data?tm=board'); T.err = ''; } catch (err) { T.err = err.message; }
  T.busy = false;
  if (T.sel && T.drawer === 'person' && (!T.date || T.date === (T.data && T.data.today))) await loadDay(true); else draw();
}
async function loadDay(silent) {
  if (!T.sel) return; T.dayBusy = !silent; if (!silent) draw();
  try { T.day = await H.api('GET', `/api/data?tm=day&user=${encodeURIComponent(T.sel)}${T.date ? '&date=' + T.date : ''}`); } catch (err) { T.day = { error: err.message }; }
  // instant snapshots first, then the newest automatic ones
  if (T.day && Array.isArray(T.day.screens)) T.day.screens.sort((a, b) => (b.reason === 'instant') - (a.reason === 'instant') || b.at - a.at);
  // a snapshot we asked for has arrived: open it
  if (T.waitShot && T.waitShot.user === T.sel && T.day && Array.isArray(T.day.screens)) {
    const i = T.day.screens.findIndex((x) => x.reason === 'instant' && x.at >= T.waitShot.since - 60000);
    if (i >= 0) { T.waitShot = null; T.shot = { i }; H.toast('Instant snapshot ready.'); }
  }
  T.dayBusy = false; draw();
}
async function loadRules() { try { T.rules = await H.api('GET', '/api/data?tm=rules'); } catch (err) { T.rules = { error: err.message }; } draw(); }
async function act(body, okMsg) {
  try { const r = await H.api('POST', '/api/data?tm=1', body); if (okMsg) H.toast(okMsg); return r; } catch (err) { H.toast(err.message); return null; }
}

export function tmEnter() {
  const v = document.getElementById('view'); if (!v) return;
  v.innerHTML = '<div id="tm-root"></div>';
  if (!T.data) load(); else draw();
  clearInterval(T.timer);
  T.timer = setInterval(() => { if (H.route() !== 'monitor') { clearInterval(T.timer); return; } if (!document.hidden && !T.shot) load(true); }, 15000);
}

/* ---------- the board ---------- */
function draw() {
  const root = document.getElementById('tm-root'); if (!root) return;
  const y0 = window.scrollY;
  if (T.err && !T.data) { root.innerHTML = `<div class="empty"><b>Could not load the Team Monitor</b><span>${e(T.err)}</span><button class="btn" data-tm="reload">Try again</button></div>`; return; }
  if (!T.data) { root.innerHTML = '<div class="empty"><b>Loading…</b><span>Reading who is working right now.</span></div>'; return; }
  const D = T.data, P = D.people, count = (s) => P.filter((p) => (s === 'offline' ? p.state === 'offline' || p.state === 'ended' : p.state === s)).length;
  const q = T.q.trim().toLowerCase(), list = P.filter((p) => (!T.role || p.role === T.role) && (!T.state || (T.state === 'offline' ? p.state === 'offline' || p.state === 'ended' : p.state === T.state)) && (!q || p.name.toLowerCase().includes(q)))
    .sort((a, b) => ['active', 'idle', 'break', 'offline', 'ended'].indexOf(a.state) - ['active', 'idle', 'break', 'offline', 'ended'].indexOf(b.state) || a.name.localeCompare(b.name));
  const roles = [...new Set(P.map((p) => p.role))];
  const unseen = D.alerts.filter((a) => !a.seen).length;
  const totals = P.reduce((t, p) => { t.a += p.tot.active; t.p += p.tot.productive; return t; }, { a: 0, p: 0 });
  root.innerHTML = `<div class="tm">
    <header class="rv-hero"><div><p class="eyebrow">Team Monitor · live, refreshes every 15 seconds</p><h1>Live Team Command Center</h1>
      <p class="muted">${e(new Date(D.now).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'Africa/Cairo' }))} · updated ${e(clock(D.now))}. Company laptops and phones with the Bless tracker, plus anyone who started a shift in the hub.</p></div>
      <div class="tm-hacts">${D.isSA ? `<button class="btn sm" data-tm="drawer" data-v="rules">Policies, rules and devices</button>` : ''}<button class="btn sm" data-tm="reload" ${T.busy ? 'disabled' : ''}>${T.busy ? 'Refreshing…' : 'Refresh'}</button></div></header>
    <div class="tm-counts">${[['active', count('active')], ['idle', count('idle')], ['break', count('break')], ['offline', count('offline')]].map(([s, n]) => `<button class="tm-count ${STATE[s][1]}${T.state === s ? ' on' : ''}" data-tm="state" data-v="${s}"><i></i><b>${n}</b><span>${STATE[s][0]}</span></button>`).join('')}
      <div class="tm-count tm-sum"><b>${hm(totals.a)}</b><span>active time today, ${totals.a ? Math.round((totals.p / totals.a) * 100) : 0}% productive</span></div></div>
    <div class="rv-tools"><input class="input rv-search" type="search" placeholder="Search a name" value="${e(T.q)}" data-tmi="q"><select class="input rv-pick" data-tmi="role"><option value="">All roles</option>${roles.map((r) => `<option value="${e(r)}" ${T.role === r ? 'selected' : ''}>${e(roleLabel(r))}</option>`).join('')}</select>${T.state ? `<button class="btn sm" data-tm="state" data-v="">Show everyone</button>` : ''}
      ${D.isSA ? `<span class="tm-demo"><button class="btn sm ghost" data-tm="demo">Add sample data</button><button class="btn sm ghost" data-tm="demo-clear">Remove sample data</button></span>` : ''}</div>
    <div class="tm-main"><div class="tm-grid">${list.length ? list.map(personCard).join('') : '<div class="empty"><b>Nobody here</b><span>No one matches these filters.</span></div>'}</div>
      <aside class="tm-alerts panel"><div class="rv-ch"><h2>Alerts</h2>${unseen ? `<button class="btn sm" data-tm="alerts-seen">Mark ${unseen} seen</button>` : ''}</div>${D.alerts.length ? D.alerts.slice(0, 25).map(alertRow).join('') : '<p class="muted">No alerts in the last two days.</p>'}</aside></div>
    ${T.drawer ? drawer() : ''}${T.shot ? shotModal() : ''}</div>`;
  window.scrollTo(0, y0);
}
function personCard(p) {
  const [lab, cls] = STATE[p.state] || STATE.offline, spark = (p.spark || []).map((b) => `<i class="${b ? 'tm-b-' + (b.s === 'active' ? b.c : b.s) : ''}" style="height:${b ? Math.max(12, b.i) : 6}%"></i>`).join('');
  const now = p.now && p.state !== 'offline' ? `<div class="tm-now ${p.now.blocked ? 'blocked' : 'tm-c-' + p.now.category}"><b>${e(p.now.app || '–')}</b><span>${e(p.now.domain || p.now.title || '')}</span></div>` : `<div class="tm-now muted"><span>${p.state === 'offline' ? (p.since ? 'Last seen ' + e(ago(p.since)) + ' ago' : 'Not seen today') : 'No activity yet'}</span></div>`;
  return `<button type="button" class="tm-card ${cls}${T.sel === p.id ? ' sel' : ''}" data-tm="person" data-v="${e(p.id)}">
    <div class="tm-ch"><span class="tm-av">${H.avatar(p.avatar)}<i class="tm-dot"></i></span><span class="tm-who"><b>${e(p.name)}${p.sample ? ' <em class="tm-sample">Sample</em>' : ''}</b><span>${e(roleLabel(p.role))}</span></span><span class="tm-st"><b>${lab}</b><span>${p.since && p.state !== 'offline' ? e(ago(p.since)) : ''}</span></span></div>
    ${now}
    <div class="tm-spark" title="Last 3 hours in 10-minute blocks">${spark || '<span class="muted">No activity in the last 3 hours</span>'}</div>
    <div class="tm-meta"><span>${p.device ? devIco(p.device.kind) + ' ' + e(p.device.name || p.device.kind) : p.devices ? '💻 ' + p.devices + ' device' + (p.devices > 1 ? 's' : '') : 'No device paired'}</span><span>${hm(p.tot.active)} active</span><span>${p.productivity === null ? '–' : p.productivity + '% productive'}</span><span>${p.intensity}% intensity</span></div></button>`;
}
function alertRow(a) {
  const p = (T.data.people.find((x) => x.id === a.user) || {}), d = a.detail || {};
  const what = a.kind === 'blocked' ? `opened <b>${e(d.what)}</b> (blocked)` : a.kind === 'idle' ? 'went idle' : a.kind === 'auto-ended' ? `was clocked out after ${e(d.minutes)} idle minutes` : e(a.kind);
  return `<button class="tm-alert${a.seen ? '' : ' new'}${a.kind === 'blocked' ? ' bad' : ''}" data-tm="person" data-v="${e(a.user)}"><b>${e(p.name || 'Someone')}</b> ${what}<span>${e(clock(a.at))} · ${e(ago(a.at))} ago</span></button>`;
}

/* ---------- person drawer ---------- */
function drawer() {
  if (T.drawer === 'rules') return rulesDrawer();
  const p = T.data.people.find((x) => x.id === T.sel) || {}, d = T.day;
  const [lab, cls] = STATE[p.state] || STATE.offline, canShot = T.data.canScreens;
  let body = '';
  if (T.dayBusy || !d) body = '<p class="muted">Loading the day…</p>';
  else if (d.error) body = `<p class="rv-down">${e(d.error)}</p>`;
  else {
    const t = d.tot, from = 42, to = 132, blocks = d.blocks.slice(from, to); // 07:00 to 22:00
    const bar = `<div class="tm-tl">${blocks.map((b, i) => `<i class="${b ? 'tm-b-' + (b.s === 'active' ? b.c : b.s) : ''}" title="${String(Math.floor((from + i) / 6)).padStart(2, '0')}:${String(((from + i) % 6) * 10).padStart(2, '0')}${b ? ' · ' + (b.s === 'active' ? CAT[b.c] : b.s) + ' · ' + b.i + '% intensity' : ' · no data'}" style="--h:${b ? Math.max(18, b.i) : 100}%"></i>`).join('')}</div>
      <div class="tm-tlx">${[7, 9, 11, 13, 15, 17, 19, 21].map((h) => `<span style="left:${((h * 6 - from) / (to - from)) * 100}%">${String(h).padStart(2, '0')}:00</span>`).join('')}</div>
      <div class="rv-legend"><span><i class="rv-sw tm-b-productive"></i>Productive</span><span><i class="rv-sw tm-b-neutral"></i>Neutral</span><span><i class="rv-sw tm-b-unproductive"></i>Unproductive</span><span><i class="rv-sw tm-b-idle"></i>Idle</span><span><i class="rv-sw tm-b-break"></i>Break</span><span>Bar height = activity intensity</span></div>`;
    const list = (arr, kind) => arr.length ? `<div class="tm-list">${arr.map((x) => `<div class="tm-li"><span class="tm-cat tm-c-${x.blocked ? 'blocked' : x.category}">${x.blocked ? 'Blocked' : CAT[x.category]}</span><b>${e(x.name)}</b><span class="tm-li-t">${hm(x.secs)}</span>${x.split ? `<small class="tm-split">${['productive', 'neutral', 'unproductive'].filter((k) => x.split[k]).map((k) => `<i class="tm-c-${k}">${x.split[k]}% ${CAT[k].toLowerCase()}</i>`).join(' ')}</small>` : ''}${x.top && x.top.length ? `<small>${x.top.map(e).join(' · ')}</small>` : ''}</div>`).join('')}</div>` : `<p class="muted">No ${kind} recorded.</p>`;
    const shots = d.screens === null ? '<p class="muted">You are not allowed to see screenshots.</p>' : d.screens.length ? `<div class="tm-shots">${d.screens.map((s, i) => `<button class="tm-shot${s.reason === 'instant' ? ' inst' : ''}" data-tm="shot" data-v="${i}"><img loading="lazy" alt="Screenshot at ${e(clock(s.at))}" src="/api/data?tm=img&id=${e(s.id)}"><span>${s.reason === 'instant' ? '<b>Instant</b> · ' : ''}${e(clock(s.at))}${s.blurred ? ' · blurred' : ''}</span></button>`).join('')}</div>` : '<p class="muted">No screenshots this day.</p>';
    body = `<div class="rv-tiles sm">${tile('Active', hm(t.active), `${d.productivity === null ? '–' : d.productivity + '% productive'}`)}${tile('Idle', hm(t.idle), 'no input for the idle threshold')}${tile('Break', hm(t.brk))}${tile('Intensity', d.intensity + '%', 'keyboard, mouse and touch, counts only')}</div>
      ${card('Day timeline', bar)}
      <div class="rv-two">${card('Apps', list(d.apps, 'apps'))}${card('Websites', list(d.sites, 'websites'))}</div>
      ${card('Screenshots', shots, '', `Every ${d.policy.shotEvery || '–'} minutes${d.policy.blur ? ', blurred' : ''}. Deleted after ${d.policy.retentionDays} days.`)}
      <div class="rv-two">${card('Shifts', d.sessions.length ? `<table class="dt"><tbody>${d.sessions.map((s) => `<tr><td>${e(clock(s.start))} – ${s.end ? e(clock(s.end)) : 'now'}</td><td class="muted">${s.end ? (s.by === 'admin' ? 'clocked out by a manager' : s.by === 'idle' ? 'ended after idle' : s.by === 'offline' ? 'device went offline' : 'ended by them') : e(s.state)}</td></tr>`).join('')}</tbody></table>` : '<p class="muted">No shift this day.</p>')}
        ${card('Devices and actions', `${d.devices.length ? d.devices.map((x) => `<div class="tm-li"><b>${devIco(x.kind)} ${e(x.name || x.kind)}</b><span class="muted">${e(x.os || '')}${x.ip ? ' · IP ' + e(x.ip) : ''}</span><span class="tm-li-t">${x.lastSeen ? e(ago(x.lastSeen)) + ' ago' : 'never'}</span></div>`).join('') : '<p class="muted">No device paired.</p>'}
          ${d.commands.length ? `<h3 class="rv-h3">Recent actions</h3>${d.commands.map((c) => `<div class="tm-li"><b>${e({ nudge: 'Nudge', clockout: 'Clock out', snapshot: 'Instant snapshot' }[c.kind] || c.kind)}</b><span class="muted">${e(clock(c.at))}</span><span class="tm-li-t">${c.done ? 'done' : c.delivered ? 'delivered' : 'waiting for the device'}</span></div>`).join('')}` : ''}`)}</div>`;
  }
  const isToday = !T.date || T.date === T.data.today;
  return `<div class="tm-scrim" data-tm="close"></div><aside class="tm-drawer" role="dialog" aria-label="${e(p.name)}">
    <div class="tm-dh"><span class="tm-av">${H.avatar(p.avatar)}</span><div><h2>${e(p.name)}${p.sample ? ' <em class="tm-sample">Sample person</em>' : ''}</h2><span class="tm-pill ${cls}">${lab}</span> <span class="muted">${e(roleLabel(p.role))}${p.device ? ' · ' + devIco(p.device.kind) + ' ' + e(p.device.name) + (p.device.ip ? ' · IP ' + e(p.device.ip) : '') : ''}${p.loc ? ' · location ' + e(ago(p.loc.at)) + ' ago' : ''}</span></div><button class="btn sm" data-tm="close">Close</button></div>
    <div class="tm-actions"><button class="btn sm" data-tm="cmd" data-v="nudge">Send “Are you still there?”</button>${canShot ? `<button class="btn sm" data-tm="cmd" data-v="snapshot">Instant snapshot</button>` : ''}<button class="btn sm" data-tm="cmd" data-v="end-idle" ${p.state === 'idle' ? '' : 'disabled'}>End idle session</button><button class="btn sm tm-danger" data-tm="cmd" data-v="clockout" ${p.state === 'offline' ? 'disabled' : ''}>Clock out</button>
      <span class="tm-date"><button class="btn sm ghost" data-tm="date" data-v="-1">‹</button><input class="input" type="date" value="${e(T.date || T.data.today)}" max="${e(T.data.today)}" data-tmi="date"><button class="btn sm ghost" data-tm="date" data-v="1" ${isToday ? 'disabled' : ''}>›</button></span></div>
    ${body}</aside>`;
}
function shotModal() {
  const list = (T.day && T.day.screens) || [], i = T.shot.i, s = list[i]; if (!s) return '';
  return `<div class="tm-modal" role="dialog" aria-label="Screenshot"><div class="tm-mh"><b>${s.reason === 'instant' ? 'Instant snapshot · ' : ''}${e(clock(s.at))}</b><span class="muted">${e(s.app)} – ${e(s.title)}${s.blurred ? ' · blurred' : ''}</span><span class="tm-mn">${i + 1} of ${list.length}</span><button class="btn sm" data-tm="shot-nav" data-v="-1" ${i ? '' : 'disabled'}>‹ Newer</button><button class="btn sm" data-tm="shot-nav" data-v="1" ${i + 1 < list.length ? '' : 'disabled'}>Older ›</button><button class="btn sm" data-tm="shot-close">Close</button></div><img alt="Screenshot" src="/api/data?tm=img&id=${e(s.id)}"></div>`;
}

/* ---------- policies, rules and devices (Super Admin) ---------- */
function rulesDrawer() {
  const R = T.rules;
  let body = '<p class="muted">Loading…</p>';
  if (R && R.error) body = `<p class="rv-down">${e(R.error)}</p>`;
  else if (R) {
    const cur = (R.policies.find((p) => p.scope === T.scope && p.id === (T.scope === 'all' ? '' : T.scopeId)) || {}).policy || {};
    const eff = { ...R.defaults, ...((R.policies.find((p) => p.scope === 'all') || {}).policy || {}), ...(T.scope !== 'all' ? cur : {}) };
    const val = (k) => (cur[k] !== undefined ? cur[k] : T.scope === 'all' ? eff[k] : '');
    const ph = (k) => (T.scope === 'all' ? '' : `placeholder="${e(String(eff[k]))} (inherited)"`);
    const users = H.users().filter((u) => u.role !== 'super_admin');
    const scopeSel = `<div class="rv-tools">${seg('scope', T.scope, [['all', 'Everyone'], ['role', 'A role'], ['user', 'One person']])}${T.scope === 'role' ? `<select class="input rv-pick" data-tmi="scopeId"><option value="">Choose a role</option>${H.roles.filter((r) => r.key !== 'super_admin').map((r) => `<option value="${r.key}" ${T.scopeId === r.key ? 'selected' : ''}>${e(r.label)}</option>`).join('')}</select>` : T.scope === 'user' ? `<select class="input rv-pick" data-tmi="scopeId"><option value="">Choose a person</option>${users.map((u) => `<option value="${e(u.id)}" ${T.scopeId === u.id ? 'selected' : ''}>${e(u.username)}</option>`).join('')}</select>` : ''}</div>`;
    const ready = T.scope === 'all' || T.scopeId;
    const days = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'], dv = Array.isArray(val('days')) ? val('days') : eff.days;
    const form = ready ? `<form class="tm-form" data-tmf="policy">
      <div class="tm-f"><label>Shift days</label><div class="checks">${days.map((d, i) => `<label class="check"><input type="checkbox" name="day" value="${i}" ${dv.includes(i) ? 'checked' : ''}> ${d}</label>`).join('')}</div></div>
      <div class="tm-f2"><div class="tm-f"><label>Shift starts</label><input class="input" type="time" name="from" value="${e(val('from'))}" ${ph('from')}></div><div class="tm-f"><label>Shift ends</label><input class="input" type="time" name="to" value="${e(val('to'))}" ${ph('to')}></div></div>
      <div class="tm-f2"><div class="tm-f"><label>Idle after (minutes without input)</label><input class="input" type="number" min="1" name="idleMin" value="${e(val('idleMin'))}" ${ph('idleMin')}></div><div class="tm-f"><label>End an idle session after (minutes, 0 = never)</label><input class="input" type="number" min="0" name="autoEndIdleMin" value="${e(val('autoEndIdleMin'))}" ${ph('autoEndIdleMin')}></div></div>
      <div class="tm-f2"><div class="tm-f"><label>Screenshot every</label><select class="input" name="shotEvery">${T.scope !== 'all' ? `<option value="">Inherited (${eff.shotEvery ? eff.shotEvery + ' min' : 'off'})</option>` : ''}${[0, 5, 10, 15, 30].map((n) => `<option value="${n}" ${String(val('shotEvery')) === String(n) ? 'selected' : ''}>${n ? n + ' minutes' : 'Off'}</option>`).join('')}</select></div><div class="tm-f"><label>Delete screenshots after (days)</label><input class="input" type="number" min="1" max="365" name="retentionDays" value="${e(val('retentionDays'))}" ${ph('retentionDays')}></div></div>
      <div class="tm-f"><label class="check"><input type="checkbox" name="blur" ${(cur.blur !== undefined ? cur.blur : eff.blur) ? 'checked' : ''}> Blur automatic screenshots (instant snapshots are sharp)</label><label class="check"><input type="checkbox" name="alertBlocked" ${(cur.alertBlocked !== undefined ? cur.alertBlocked : eff.alertBlocked) ? 'checked' : ''}> Alert me when a blocked app or site is opened</label><label class="check"><input type="checkbox" name="outsideShift" ${(cur.outsideShift !== undefined ? cur.outsideShift : eff.outsideShift) ? 'checked' : ''}> Keep tracking outside shift hours</label></div>
      <div class="row"><button class="btn primary" type="submit">Save ${T.scope === 'all' ? 'for everyone' : T.scope === 'role' ? 'for this role' : 'for this person'}</button>${T.scope !== 'all' && Object.keys(cur).length ? '<button class="btn" type="button" data-tm="policy-reset">Use the inherited settings</button>' : ''}</div>
      <p class="rv-note">The tracker icon is always visible in the tray or notification bar: these are company devices and staff know they are tracked. Keystroke contents and passwords are never recorded, only counts.</p></form>` : '<p class="muted">Choose who these settings are for.</p>';
    const rules = [...R.rules].sort((a, b) => a.category.localeCompare(b.category) || a.pattern.localeCompare(b.pattern));
    const scopeName = (r) => (r.scope === 'all' ? 'Everyone' : r.scope === 'role' ? roleLabel(r.scopeId) : ((H.users().find((u) => u.id === r.scopeId) || {}).username || 'Person'));
    const rulesHtml = `<form class="tm-rform" data-tmf="rule"><select class="input" name="type"><option value="domain">Website</option><option value="app">App</option><option value="title">Window title has</option></select><input class="input" name="pattern" placeholder="youtube.com or CapCut" required><select class="input" name="category"><option value="productive">Productive</option><option value="neutral">Neutral</option><option value="unproductive" selected>Unproductive</option></select><label class="check"><input type="checkbox" name="blocked"> Blocked (alert)</label><select class="input" name="scope"><option value="all">Everyone</option>${H.roles.filter((r) => r.key !== 'super_admin').map((r) => `<option value="role:${r.key}">${e(r.label)}</option>`).join('')}${users.map((u) => `<option value="user:${e(u.id)}">${e(u.username)}</option>`).join('')}</select><button class="btn primary sm" type="submit">Add rule</button></form>
      <div class="tablewrap"><table class="dt"><thead><tr><th>App or site</th><th>Counts as</th><th>For</th><th></th></tr></thead><tbody>${rules.map((r) => `<tr><td><span class="muted">${e({ domain: 'Site', app: 'App', title: 'Title' }[r.type])}</span> <b>${e(r.pattern)}</b></td><td><span class="tm-cat tm-c-${r.blocked ? 'blocked' : r.category}">${r.blocked ? 'Blocked · ' : ''}${CAT[r.category]}</span></td><td class="muted">${e(scopeName(r))}</td><td><button class="btn sm ghost" data-tm="rule-del" data-v="${e(r.id)}" aria-label="Delete rule">×</button></td></tr>`).join('')}</tbody></table></div>`;
    const devHtml = `<form class="tm-rform" data-tmf="pair"><select class="input" name="user" required><option value="">Choose a person</option>${users.map((u) => `<option value="${e(u.id)}">${e(u.username)}</option>`).join('')}</select><select class="input" name="kind"><option value="desktop">Laptop (Windows or Mac)</option><option value="mobile">Phone</option></select><button class="btn primary sm" type="submit">Make a pairing code</button></form>
      ${T.pairing ? `<div class="tm-code"><span>Type this code into the Bless tracker on ${e(T.pairing.name)}'s ${T.pairing.kind === 'mobile' ? 'phone' : 'laptop'}:</span><b>${e(T.pairing.code)}</b><span class="muted">Valid for 30 minutes, once.</span></div>` : ''}
      <div class="tablewrap"><table class="dt"><thead><tr><th>Person</th><th>Device</th><th>Last seen</th><th></th></tr></thead><tbody>${R.devices.map((d) => `<tr><td>${e(d.name)}</td><td>${devIco(d.kind)} ${e(d.device || d.kind)} <span class="muted">${e(d.os || '')}</span>${d.code ? ` <span class="tm-cat tm-c-neutral">waiting for code ${e(d.code)}</span>` : ''}</td><td class="muted">${d.lastSeen ? e(ago(d.lastSeen)) + ' ago' : 'never'}</td><td><button class="btn sm ghost" data-tm="dev-del" data-v="${e(d.id)}">Remove</button></td></tr>`).join('') || '<tr><td colspan="4" class="muted">No devices paired yet.</td></tr>'}</tbody></table></div>`;
    body = `${card('Shift and tracking policy', scopeSel + form, '', 'Settings for a role override Everyone; settings for one person override their role. Leave a field empty to inherit it.')}
      ${card('App and website rules', rulesHtml, '', 'The most specific rule wins: one person, then a role, then everyone; a website rule before an app rule. For example: Facebook is unproductive for everyone but productive for moderators.')}
      ${card('Devices', devHtml, '', 'Each laptop or phone is paired once with a 6-digit code. Removing a device stops it from sending anything.')}`;
  }
  return `<div class="tm-scrim" data-tm="close"></div><aside class="tm-drawer wide" role="dialog" aria-label="Policies, rules and devices"><div class="tm-dh"><div><h2>Policies, rules and devices</h2><span class="muted">Only the Super Admin can change these.</span></div><button class="btn sm" data-tm="close">Close</button></div>${body}</aside>`;
}

/* ---------- events ---------- */
document.addEventListener('click', async (ev) => {
  const b = ev.target.closest && ev.target.closest('[data-tm]'); if (!b || !document.getElementById('tm-root')) return;
  const a = b.dataset.tm, v = b.dataset.v;
  if (a === 'reload') return load();
  if (a === 'state') { T.state = T.state === v ? '' : v; return draw(); }
  if (a === 'person') { T.sel = v; T.drawer = 'person'; T.date = null; T.day = null; return loadDay(); }
  if (a === 'close') { T.drawer = null; T.sel = null; T.shot = null; return draw(); }
  if (a === 'drawer') { T.drawer = v; T.pairing = null; draw(); return loadRules(); }
  if (a === 'date') { const d = new Date((T.date || T.data.today) + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + Number(v)); const n = d.toISOString().slice(0, 10); if (n > T.data.today) return; T.date = n === T.data.today ? null : n; return loadDay(); }
  if (a === 'shot') { T.shot = { i: Number(v) }; return draw(); }
  if (a === 'shot-nav') { T.shot.i += Number(v); return draw(); }
  if (a === 'shot-close') { T.shot = null; return draw(); }
  if (a === 'cmd') {
    const p = T.data.people.find((x) => x.id === T.sel) || {}, ask = { clockout: `Clock ${p.name} out now? Their shift ends immediately.`, 'end-idle': `End ${p.name}'s idle session?` }[v];
    if (ask && !window.confirm(ask)) return;
    const msg = { nudge: 'Sent. They will see “Are you still there?” on their device.', snapshot: 'Asked for a screenshot. It opens here by itself when it arrives (within a minute).', clockout: 'Clocked out.', 'end-idle': 'Idle session ended.' }[v];
    if (v === 'snapshot') T.waitShot = { user: T.sel, since: Date.now() };
    if (await act({ action: v, user: T.sel }, p.sample ? msg.replace(/ (They|It) .*$/, '') + ' This sample person answers in about 5 seconds.' : msg)) {
      await load(true);
      if (p.sample) setTimeout(() => load(true), 6500);
    }
    return;
  }
  if (a === 'alerts-seen') { await act({ action: 'alerts-seen' }); return load(true); }
  if (a === 'demo') { if (await act({ action: 'demo' }, 'Sample data added for today. Remove it before real use.')) load(); return; }
  if (a === 'demo-clear') { if (await act({ action: 'demo-clear' }, 'Sample data removed.')) load(); return; }
  if (a === 'scope') { T.scope = v; T.scopeId = ''; return draw(); }
  if (a === 'policy-reset') { await act({ action: 'policy-save', scope: T.scope, id: T.scopeId, policy: {} }, 'Now using the inherited settings.'); return loadRules(); }
  if (a === 'rule-del') { await act({ action: 'rule-delete', id: v }); return loadRules(); }
  if (a === 'dev-del') { if (!window.confirm('Remove this device? It stops sending anything until it is paired again.')) return; await act({ action: 'device-revoke', id: v }, 'Device removed.'); return loadRules(); }
});
document.addEventListener('input', (ev) => {
  const t = ev.target, k = t && t.dataset && t.dataset.tmi; if (!k || !document.getElementById('tm-root')) return;
  if (k === 'q') { T.q = t.value; const pos = t.selectionStart; draw(); const n = document.querySelector('[data-tmi="q"]'); if (n) { n.focus(); n.setSelectionRange(pos, pos); } return; }
  if (k === 'role') { T.role = t.value; return draw(); }
  if (k === 'scopeId') { T.scopeId = t.value; return draw(); }
  if (k === 'date' && t.value) { T.date = t.value === T.data.today ? null : t.value; loadDay(); }
});
document.addEventListener('submit', async (ev) => {
  const f = ev.target, k = f && f.dataset && f.dataset.tmf; if (!k) return; ev.preventDefault();
  const fd = new FormData(f);
  if (k === 'policy') {
    const pol = { days: fd.getAll('day').map(Number), blur: fd.get('blur') === 'on', alertBlocked: fd.get('alertBlocked') === 'on', outsideShift: fd.get('outsideShift') === 'on' };
    for (const n of ['from', 'to', 'idleMin', 'autoEndIdleMin', 'shotEvery', 'retentionDays']) { const v = fd.get(n); if (v !== null && v !== '') pol[n] = v; }
    await act({ action: 'policy-save', scope: T.scope, id: T.scopeId, policy: pol }, 'Saved. Devices pick it up at their next heartbeat (within a minute).'); return loadRules();
  }
  if (k === 'rule') {
    const sc = String(fd.get('scope') || 'all'), [scope, scopeId] = sc.includes(':') ? sc.split(':') : ['all', ''];
    await act({ action: 'rule-save', type: fd.get('type'), pattern: fd.get('pattern'), category: fd.get('category'), blocked: fd.get('blocked') === 'on', scope, scopeId }, 'Rule added. It applies to new activity.'); return loadRules();
  }
  if (k === 'pair') {
    const user = fd.get('user'), r = await act({ action: 'pair-code', user, kind: fd.get('kind') });
    if (r) T.pairing = { code: r.code, kind: fd.get('kind'), name: (H.users().find((u) => u.id === user) || {}).username || '' };
    return loadRules();
  }
});

/* ---------- "My shift": the hub as the check-in app on laptops and phones ---------- */
const MY = { s: null, beat: null, counts: { keys: 0, clicks: 0, moves: 0, touches: 0 }, lastInput: Date.now(), nudge: null, since: Date.now() };
['keydown', 'click', 'mousemove', 'touchstart', 'scroll'].forEach((t) => document.addEventListener(t, () => { MY.lastInput = Date.now(); if (t === 'keydown') MY.counts.keys++; else if (t === 'click') MY.counts.clicks++; else if (t === 'mousemove') MY.counts.moves++; else if (t === 'touchstart') MY.counts.touches++; }, { passive: true }));
const mobile = () => /Android|iPhone|iPad/i.test(navigator.userAgent);
async function myCall(action, extra = {}) {
  try {
    const r = await H.api('POST', '/api/data?tm=1', { action, mobile: mobile(), os: navigator.platform || '', ...extra });
    if (r && r.commands) for (const c of r.commands) handleCmd(c);
    return r;
  } catch (err) { return null; }
}
function handleCmd(c) {
  if (c.kind === 'nudge') { MY.nudge = c; showNudge(); }
  if (c.kind === 'clockout') { MY.s = null; stopBeat(); H.toast('Your manager ended your shift.'); drawShift(); }
}
function showNudge() {
  if (!MY.nudge || document.getElementById('tm-nudge')) return;
  const d = document.createElement('div'); d.id = 'tm-nudge'; d.className = 'tm-nudge';
  d.innerHTML = `<div class="panel"><h2>${e((MY.nudge.payload && MY.nudge.payload.message) || 'Are you still there?')}</h2><p class="muted">Your manager is checking in.</p><button class="btn primary" data-tmy="here">I'm here</button></div>`;
  document.body.appendChild(d);
  try { if ('vibrate' in navigator) navigator.vibrate(200); } catch (err) { /* not all phones */ }
}
function startBeat() {
  stopBeat();
  MY.beat = setInterval(async () => {
    if (!MY.s) return stopBeat();
    const secs = Math.round((Date.now() - MY.since) / 1000); MY.since = Date.now();
    const idle = Math.min(secs, Math.round((Date.now() - MY.lastInput) / 1000)), c = MY.counts; MY.counts = { keys: 0, clicks: 0, moves: 0, touches: 0 };
    const r = await myCall('beat', { idleSecs: Math.round((Date.now() - MY.lastInput) / 1000), sample: { at: Date.now() - secs * 1000, secs, app: 'Bless Hub', title: document.title, url: location.origin + '/' + (location.hash || ''), idle, ...c } });
    if (r && r.off) { MY.s = null; stopBeat(); drawShift(); }
  }, 60000);
}
function stopBeat() { clearInterval(MY.beat); MY.beat = null; }
export async function shiftBoot() {
  try { const r = await H.api('GET', '/api/data?tm=me'); MY.s = r.session; if (MY.s) { MY.since = Date.now(); startBeat(); } } catch (err) { /* monitoring not set up yet */ }
}
export function shiftEnter() {
  const v = document.getElementById('view'); if (!v) return;
  v.innerHTML = `<div class="head"><div><h1>My shift</h1><p>Start your shift when you begin work and end it when you finish. While it runs, the hub shares your status and how active you are (counts only, never what you type).</p></div></div><div id="tm-shift"></div>`;
  shiftBoot().then(drawShift);
}
function drawShift() {
  const box = document.getElementById('tm-shift'); if (!box) return;
  const s = MY.s, st = s ? (s.state === 'break' ? 'break' : s.state === 'idle' ? 'idle' : 'active') : 'offline', [lab, cls] = STATE[st];
  box.innerHTML = `<div class="panel tm-my ${cls}"><div class="tm-myh"><i class="tm-dot"></i><div><b>${s ? lab : 'Not on shift'}</b><span class="muted">${s ? 'Since ' + e(clock(s.start)) : 'Press Start when you begin work.'}</span></div></div>
    <div class="row">${s ? `${st === 'break' ? '<button class="btn primary" data-tmy="resume">Back from break</button>' : '<button class="btn" data-tmy="break">Take a break</button>'}<button class="btn tm-danger" data-tmy="shift-end">End shift</button>` : '<button class="btn primary" data-tmy="shift-start">Start shift</button>'}</div>
    <p class="rv-note">Keep the hub open on your laptop or phone during your shift. On company laptops the Bless tracker app does this for you.</p></div>`;
}
document.addEventListener('click', async (ev) => {
  const b = ev.target.closest && ev.target.closest('[data-tmy]'); if (!b) return;
  const a = b.dataset.tmy;
  if (a === 'here') { const n = MY.nudge; MY.nudge = null; document.getElementById('tm-nudge')?.remove(); if (n) await myCall('ack', { id: n.id, note: "I'm here" }); MY.lastInput = Date.now(); return; }
  b.disabled = true;
  const r = await myCall(a);
  if (a === 'shift-start' && r) { MY.s = { state: 'active', start: Date.now(), since: Date.now() }; MY.since = Date.now(); startBeat(); H.toast('Shift started.'); }
  else if (a === 'shift-end') { MY.s = null; stopBeat(); H.toast('Shift ended.'); }
  else if (a === 'break' && MY.s) { MY.s.state = 'break'; H.toast('Enjoy your break.'); }
  else if (a === 'resume' && MY.s) { MY.s.state = 'active'; H.toast('Welcome back.'); }
  drawShift();
});
