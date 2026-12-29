/* Reads the email sent after the weekly meeting and turns it into tasks (pure, no page code).
 * Expected shape: a team name on its own line, then "1. Task: what to do", then "Deadline: Monday, 5 January 2026". */
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const DAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const MRE = '(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*';
export const addDays = (d, n) => { const x = new Date(d + 'T00:00:00Z'); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
export const weekday = (d) => new Date(d + 'T00:00:00Z').getUTCDay();
const iso = (y, m, d) => { const x = new Date(Date.UTC(y, m, d)); return x.getUTCMonth() === m && x.getUTCDate() === d ? x.toISOString().slice(0, 10) : ''; };

/** The day written in a text, or ''. A missing year takes the first such day on or after `from`. */
export function findDate(s, from) {
  let m, y, mo, d;
  if ((m = s.match(/(\d{4})-(\d{2})-(\d{2})/))) return iso(+m[1], +m[2] - 1, +m[3]);
  if ((m = s.match(/\b(\d{1,2})[/.](\d{1,2})[/.](\d{4})\b/))) return iso(+m[3], +m[2] - 1, +m[1]); // day first
  if ((m = s.match(new RegExp('\\b(\\d{1,2})(?:st|nd|rd|th)?(?:\\s+of)?\\s+' + MRE + '\\.?,?(?:\\s+(\\d{4}))?', 'i')))) [d, mo, y] = [m[1], m[2], m[3]];
  else if ((m = s.match(new RegExp('\\b' + MRE + '\\.?\\s+(\\d{1,2})(?:st|nd|rd|th)?\\b,?(?:\\s+(\\d{4}))?', 'i')))) [mo, d, y] = [m[1], m[2], m[3]];
  else return '';
  mo = MONTHS.indexOf(mo.toLowerCase());
  if (y) return iso(+y, mo, +d);
  const a = iso(+from.slice(0, 4), mo, +d);
  return a && a < from ? iso(+from.slice(0, 4) + 1, mo, +d) : a;
}

const key = (s) => s.toLowerCase().replace(/&/g, 'and').replace(/\bteam\b/g, '').replace(/[^a-z\u0600-\u06ff]/g, '');
const ALIAS = { rd: 'R&D', randd: 'R&D', researchanddevelopment: 'R&D', supplychain: 'Supply Chain and Purchasing', purchasing: 'Supply Chain and Purchasing', purchasingandsupplychain: 'Supply Chain and Purchasing' };

/** -> { date, tasks: [{ team, title, details, start, due, warn }] }. `today` is only used when the email does not say when the next meeting is. */
export function parseMail(text, teams, today) {
  const L = String(text || '').replace(/\u00a0/g, ' ').replace(/[\u200b-\u200f\ufeff]/g, '').split(/\r?\n/).map((s) => s.replace(/^[\s*_•·-]+|[\s*_]+$/g, '')).filter(Boolean);
  const isDl = (s) => /^(deadline|due(\s+date)?)\s*[:\-–]/i.test(s || ''), num = /^\d{1,2}\s*[.)]\s*(.*)$/;
  // The meeting was a week before "our next weekly meeting on ..."; otherwise the latest Monday.
  const nx = L.find((s) => /next (weekly )?meeting/i.test(s) && findDate(s, today));
  const date = nx ? addDays(findDate(nx, today), -7) : addDays(today, -((weekday(today) + 6) % 7));
  const teamOf = (s, next) => {
    const k = key(s), known = teams.find((t) => key(t) === k) || ALIAS[k];
    if (known) return known;
    return s.length <= 40 && !/[.,:;!?]$/.test(s) && num.test(next || '') && !num.test(s) ? s : '';
  };
  const tasks = []; let team = '', cur = null;
  const fill = (s) => { const i = s.search(/[:：]/); if (i > 0 && i <= 80) { cur.title = s.slice(0, i).trim(); cur.details = s.slice(i + 1).trim().replace(/^[a-z]/, (c) => c.toUpperCase()); } else cur.title = s; };
  L.forEach((s, i) => {
    let m;
    if (isDl(s)) {
      if (!cur) return;
      const v = s.replace(/^[^:\-–]*[:\-–]\s*/, ''); let d = findDate(v, date);
      if (!d && /next (weekly )?meeting/i.test(v)) d = addDays(date, 7);
      const wd = (v.match(/\b(sun|mon|tues?|wed(?:nes)?|thu(?:rs)?|fri|sat(?:ur)?)(?:day)?\b/i) || [])[1];
      if (d && wd && weekday(d) !== DAYS.indexOf(wd.slice(0, 3).toLowerCase())) cur.warn = `The email says ${DAY_NAMES[DAYS.indexOf(wd.slice(0, 3).toLowerCase())]}, but this date is a ${DAY_NAMES[weekday(d)]}.`;
      if (d && /^before\b/i.test(v)) d = addDays(d, -1); // "before Sunday" = by the end of Saturday
      cur.due = d; cur.closed = true; if (!d) cur.warn = 'No date found in the email.';
    } else if ((m = s.match(num))) { cur = { team, title: '', details: '', start: date, due: '', warn: '' }; tasks.push(cur); if (m[1]) fill(m[1]); }
    else if ((!cur || cur.closed) && teamOf(s, L[i + 1])) { team = teamOf(s, L[i + 1]); cur = null; }
    else if (team && (!cur || cur.closed) && isDl(L[i + 1])) { cur = { team, title: '', details: '', start: date, due: '', warn: '' }; tasks.push(cur); fill(s); } // numbers lost when copying
    else if (cur && !cur.closed) { if (!cur.title) fill(s); else cur.details += (cur.details ? '\n' : '') + s; }
  });
  return { date, tasks: tasks.map(({ closed, ...t }) => ({ ...t, start: t.due && t.due < t.start ? t.due : t.start, warn: t.warn || (t.due ? '' : 'No deadline found in the email.') })) };
}
