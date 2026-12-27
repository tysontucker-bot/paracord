/* Paracord data view: charts, ABC summary, entry list and spreadsheet exports.
   Pure functions: they take the setup and entries and return HTML or CSV text. */
import { esc, today, addDays } from './core.js';

const TREND_MIN_DAYS = 10;   // school days of data needed before a chart says up, down or the same

// school days (Mon–Fri) ending today, oldest first
function schoolDays(n) {
  const out = []; let d = today();
  while (out.length < n) { const w = new Date(d + 'T12:00:00').getDay(); if (w !== 0 && w !== 6) out.unshift(d); d = addDays(d, -1); }
  return out;
}
const md = (iso) => { const [, m, d] = iso.split('-'); return `${+m}/${+d}`; };
const behName = (C, it) => ((C.behaviors || []).find((b) => b.id === it.b) || {}).name || it.bn || 'Behavior';

function barChart(days, values, color, unit) {
  const W = 320, H = 120, padL = 26, padB = 18, padT = 8;
  const max = Math.max(1, ...values);
  const step = (W - padL - 4) / days.length;
  const bw = Math.max(2, step * 0.7);
  const y = (v) => padT + (H - padT - padB) * (1 - v / max);
  const every = Math.ceil(days.length / 5);
  let s = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(unit)} per school day, last ${days.length} school days">`;
  [0, max].forEach((v) => { s += `<line x1="${padL}" x2="${W}" y1="${y(v)}" y2="${y(v)}" stroke="#ddd"/><text x="${padL - 4}" y="${y(v) + 4}" font-size="10" text-anchor="end" font-weight="800" fill="#444">${v}</text>`; });
  days.forEach((d, i) => {
    const v = values[i], x = padL + i * step + (step - bw) / 2;
    if (v) s += `<rect x="${x.toFixed(1)}" y="${y(v).toFixed(1)}" width="${bw.toFixed(1)}" height="${(H - padB - y(v)).toFixed(1)}" rx="2" fill="${color}"><title>${md(d)}: ${v} ${unit}</title></rect>`;
    if (i % every === 0 || i === days.length - 1) s += `<text x="${(x + bw / 2).toFixed(1)}" y="${H - 4}" font-size="9.5" text-anchor="middle" font-weight="800" fill="#444">${md(d)}</text>`;
  });
  return s + '</svg>';
}

function lineChart(points, color) {
  // points: [{ v: 0-100, at, pr }]
  const W = 320, H = 120, padL = 30, padB = 18, padT = 8, padR = 16;
  const n = points.length;
  const x = (i) => padL + (n === 1 ? (W - padL - padR) / 2 : i * (W - padL - padR) / (n - 1));
  const y = (v) => padT + (H - padT - padB) * (1 - v / 100);
  let s = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Percent correct per session">`;
  [0, 50, 100].forEach((v) => { s += `<line x1="${padL}" x2="${W - padR}" y1="${y(v)}" y2="${y(v)}" stroke="#ddd"/><text x="${padL - 4}" y="${y(v) + 4}" font-size="10" text-anchor="end" font-weight="800" fill="#444">${v}%</text>`; });
  if (n > 1) s += `<polyline fill="none" stroke="${color}" stroke-width="3" stroke-linejoin="round" points="${points.map((p, i) => `${x(i).toFixed(1)},${y(p.v).toFixed(1)}`).join(' ')}"/>`;
  const every = Math.ceil(n / 5);
  points.forEach((p, i) => {
    const d = new Date(p.at), lab = `${d.getMonth() + 1}/${d.getDate()}`;
    s += `<circle cx="${x(i).toFixed(1)}" cy="${y(p.v).toFixed(1)}" r="5" fill="${p.pr ? '#fff' : color}" stroke="${color}" stroke-width="2.5"><title>${lab}: ${p.v}%${p.pr ? ' (prompted)' : ''}</title></circle>`;
    if (i % every === 0 || i === n - 1) s += `<text x="${x(i).toFixed(1)}" y="${H - 4}" font-size="9.5" text-anchor="middle" font-weight="800" fill="#444">${lab}</text>`;
  });
  return s + '</svg>';
}

const cmPct = (c) => (c.total ? Math.round(100 * c.first / c.total) : null);
const cmLine = (c) => `${c.name || 'Card set'}: ${c.total ? `${c.first}/${c.total} (${cmPct(c)}%)` : 'errorless only'}${c.prompted ? ' · prompted' : ''}`;

// Cardmaker Take Data sessions and folder/task box scans: + correct on their own, − incorrect, P prompted
const SUBJ = { ENG: 'English', MATH: 'Math', SS: 'Social Studies', SCI: 'Science' };
function marksOf(e) {
  if (e.kind === 'cards' && e.cards) return e.cards.rows.flatMap((r) => r.trials || []).filter(Boolean);
  if (e.kind === 'folder' && e.folder) return e.folder.rows.map((r) => r[1]).filter(Boolean);
  return [];
}
function scoreOf(e) { const m = marksOf(e); const c = m.filter((x) => x === '+').length, p = m.filter((x) => x === 'P').length; return { c, p, n: m.length, pct: m.length ? Math.round(100 * c / m.length) : null }; }
function workKey(e) { return e.kind === 'cards' ? 'cards:' + e.cards.program : 'folder:' + e.folder.task + '|' + e.folder.name; }
function workName(e) {
  if (e.kind === 'cards') return e.cards.program || 'Cards';
  const f = e.folder; return `${f.task || 'Folder'}${f.name ? ' · ' + f.name : ''}`;
}
function workLine(e) {
  const sc = scoreOf(e);
  const what = e.kind === 'cards' ? `🃏 ${e.cards.program || 'Cards'}` : `📁 ${workName(e)}${e.folder.subj && SUBJ[e.folder.subj] ? ' (' + SUBJ[e.folder.subj] + ')' : ''}`;
  return `${what}: ${sc.n ? `${sc.c}/${sc.n} on their own (${sc.pct}%)` : 'nothing scored'}${sc.p ? ` · ${sc.p} prompted` : ''}`;
}

function topBars(list, color, n = 5) {
  const c = {}; list.forEach((x) => { if (x) c[x] = (c[x] || 0) + 1; });
  const top = Object.entries(c).sort((a, b) => b[1] - a[1]).slice(0, n);
  if (!top.length) return '<p class="small">None recorded.</p>';
  const max = top[0][1];
  return top.map(([k, v]) => `<div class="bar"><span class="l">${esc(k)}</span><span class="tr"><i style="width:${Math.round(v / max * 100)}%;background:${color}"></i></span><span class="n">${v}</span></div>`).join('');
}

export function renderData(C, all, { sid, range, teacher, asOf }) {
  const s = (C.students || []).find((x) => x.id === sid);
  if (!s) return '<div class="msg">Add students in Settings first.</div>';
  const days = schoolDays(range);
  const from = days[0];
  const mine = all.filter((e) => e.s === sid && e.d >= from).sort((a, b) => (b.d + b.t).localeCompare(a.d + a.t));
  const cms = mine.filter((e) => e.kind === 'cm' && e.cm);
  const works = mine.filter((e) => (e.kind === 'cards' && e.cards) || (e.kind === 'folder' && e.folder));

  // behaviors: setup order, then any old ones still in the data
  const ids = (C.behaviors || []).map((b) => b.id);
  mine.forEach((e) => e.items.forEach((it) => { if (!ids.includes(it.b)) ids.push(it.b); }));

  let html = `<div class="chips no-print">${C.students.map((x) => `<button style="background:${x.color}" data-s="${x.id}" aria-pressed="${x.id === sid}">${esc(x.init)}</button>`).join('')}</div>
    <div class="d-actions no-print"><span class="seg" role="group" aria-label="How many school days">${[10, 20, 40].map((n) => `<button data-range="${n}" aria-pressed="${n === range}">${n === 10 ? '2 wks' : n === 20 ? '4 wks' : '8 wks'}</button>`).join('')}</span></div>
    ${asOf ? `<p class="small">Class data as of ${new Date(asOf).toLocaleString()}. Ask ${esc(C.teacher || 'the teacher')} for a new file to update it.</p>` : ''}
    <h2 style="margin:4px 2px 10px;font-size:1.4rem;font-weight:900"><span style="background:${s.color};color:#fff;border:3px solid #000;border-radius:999px;padding:0 14px">${esc(s.init)}</span>
      <span style="font-size:1rem;font-weight:800;color:#173404">${md(from)} – ${md(days[days.length - 1])} · ${range} school days</span></h2>`;

  // Averages and trends skip days that are "no data", not zero: days before the class logged its first behavior,
  // and weekdays when nobody logged anything for any student (breaks, holidays, snow days).
  // Card Match, Cardmaker and folder sessions count as proof that school was open.
  const firstLogged = all.filter((e) => !e.kind).reduce((a, e) => (!a || e.d < a ? e.d : a), '');
  const openDays = new Set(all.map((e) => e.d));
  const tracked = days.map((d) => !!firstLogged && d >= firstLogged && openDays.has(d));
  const nTracked = tracked.filter(Boolean).length;
  const nSkipped = firstLogged ? days.filter((d) => d >= firstLogged && d < today() && !openDays.has(d)).length : 0;
  if (nSkipped) html += `<p class="small">Averages skip ${nSkipped} weekday${nSkipped === 1 ? '' : 's'} when nobody logged anything (like breaks and holidays).</p>`;

  let anyData = false;
  for (const id of ids) {
    const items = mine.flatMap((e) => e.items.filter((it) => it.b === id).map((it) => ({ ...it, d: e.d, t: e.t })));
    if (!items.length && !(C.behaviors || []).some((b) => b.id === id)) continue;
    const name = items.length ? behName(C, items[0]) : behName(C, { b: id });
    const perDay = days.map((d) => items.filter((it) => it.d === d).reduce((a, it) => a + (it.n || 0), 0));
    const minDay = days.map((d) => items.filter((it) => it.d === d).reduce((a, it) => a + (it.m || 0), 0));
    const total = perDay.reduce((a, b) => a + b, 0), mins = minDay.reduce((a, b) => a + b, 0);
    if (total || mins) anyData = true;
    const counted = perDay.filter((v, i) => tracked[i]);
    const half = Math.floor(nTracked / 2);
    const avg = (arr) => arr.reduce((a, b) => a + b, 0) / Math.max(1, arr.length);
    const early = avg(counted.slice(0, half)), late = avg(counted.slice(half));
    const daysWith = perDay.filter((v) => v > 0).length;
    const trend = nTracked < TREND_MIN_DAYS ? 'too early for a trend' : total < 6 || daysWith < 3 ? '' : late > early * 1.25 ? '↑ going up' : late < early * 0.75 ? '↓ going down' : '→ about the same';
    html += `<div class="d-card"><div class="d-title">${esc(name)}<span class="d-big">${total || !mins ? total : ''}${mins ? ` <small style="font-size:.9rem">${total ? '+ ' : ''}${mins} min</small>` : ''}</span></div>
      <div class="d-sub">${total ? `${(total / Math.max(1, nTracked)).toFixed(1)} per school day${firstLogged > from ? ` since ${md(firstLogged)}` : ''}${trend ? ' · ' + trend : ''}` : mins ? '' : 'None recorded'}</div>
      ${total ? barChart(days, perDay, '#D93025', 'times') : ''}
      ${mins ? `<div class="s-sub">Minutes</div>${barChart(days, minDay, '#1565C0', 'minutes')}` : ''}</div>`;
  }

  if (anyData) {
    // when it happens: by hour
    const hours = {}; mine.forEach((e) => { const h = +String(e.t).slice(0, 2); const n = e.items.reduce((a, it) => a + (it.n || 0) + (it.m ? 1 : 0), 0); hours[h] = (hours[h] || 0) + n; });
    const hs = Object.keys(hours).map(Number).sort((a, b) => a - b);
    if (hs.length) {
      const lo = Math.min(7, hs[0]), hi = Math.max(15, hs[hs.length - 1]);
      const list = []; for (let h = lo; h <= hi; h++) list.push(h);
      const max = Math.max(1, ...list.map((h) => hours[h] || 0));
      const lab = (h) => `${((h + 11) % 12) + 1}${h < 12 ? 'a' : 'p'}`;
      html += `<div class="d-card"><div class="d-title">When it happens</div><div class="d-sub">All behaviors, by hour</div><div class="bars">${list.map((h) =>
        `<div class="bar"><span class="l" style="width:52px">${lab(h)}</span><span class="tr"><i style="width:${Math.round((hours[h] || 0) / max * 100)}%;background:#6A1B9A"></i></span><span class="n">${hours[h] || 0}</span></div>`).join('')}</div></div>`;
    }
    const abc = mine.filter((e) => e.abc);
    if (abc.length) {
      html += `<div class="d-card"><div class="d-title">ABC<span class="d-big">${abc.length}</span></div><div class="d-sub">incidents with ABC in this range</div><div class="bars">
        <div class="s-sub">Right before</div>${topBars(abc.flatMap((e) => e.abc.before), '#1565C0')}
        <div class="s-sub">Right after</div>${topBars(abc.flatMap((e) => e.abc.after), '#BF360C')}
        <div class="s-sub">Where</div>${topBars(abc.map((e) => e.abc.where), '#00838F')}
        <div class="s-sub">Directed toward</div>${topBars(abc.map((e) => e.abc.toward), '#4E342E')}</div></div>`;
    }
  }

  if (cms.length) {
    const byProg = {};
    cms.slice().reverse().forEach((e) => { (byProg[e.cm.prog] = byProg[e.cm.prog] || []).push(e); });
    html += `<div class="h2" style="margin-top:6px">🎴 Card Match</div>`;
    for (const list of Object.values(byProg)) {
      const pts = list.filter((e) => e.cm.total).map((e) => ({ v: cmPct(e.cm), at: e.at, pr: e.cm.prompted }));
      const last = list[list.length - 1].cm;
      const unprompted = pts.filter((p) => !p.pr);
      const avg = unprompted.length ? Math.round(unprompted.reduce((a, p) => a + p.v, 0) / unprompted.length) : null;
      html += `<div class="d-card"><div class="d-title">${esc(last.name || 'Card set')}<span class="d-big">${last.total ? cmPct(last) + '%' : '—'}</span></div>
        <div class="d-sub">${list.length} session${list.length === 1 ? '' : 's'}${avg !== null ? ` · ${avg}% average (unprompted)` : ''} · last: ${last.total ? `${last.first} of ${last.total} first try` : 'errorless only'}</div>
        ${pts.length ? lineChart(pts, '#BF360C') : ''}
        ${pts.some((p) => p.pr) ? '<div class="d-sub">Open circles = prompted sessions</div>' : ''}</div>`;
    }
  }

  if (works.length) {
    const byKey = {};
    works.slice().reverse().forEach((e) => { (byKey[workKey(e)] = byKey[workKey(e)] || []).push(e); });
    html += `<div class="h2" style="margin-top:6px">🗂 Cardmaker and folders</div>`;
    for (const list of Object.values(byKey)) {
      const pts = list.map((e) => ({ e, sc: scoreOf(e) })).filter((x) => x.sc.n).map((x) => ({ v: x.sc.pct, at: x.e.at, pr: false }));
      const last = list[list.length - 1], ls = scoreOf(last);
      const avg = pts.length ? Math.round(pts.reduce((a, p) => a + p.v, 0) / pts.length) : null;
      const subj = last.kind === 'folder' && SUBJ[last.folder.subj] ? SUBJ[last.folder.subj] + ' · ' : '';
      html += `<div class="d-card"><div class="d-title">${esc(workName(last))}<span class="d-big">${ls.n ? ls.pct + '%' : '—'}</span></div>
        <div class="d-sub">${subj}${last.kind === 'cards' ? 'Printed cards' : last.folder.box ? 'Task box' : 'Folder job'} · ${list.length} session${list.length === 1 ? '' : 's'}${avg !== null ? ` · ${avg}% average` : ''} · last: ${ls.c} of ${ls.n} on their own${ls.p ? `, ${ls.p} prompted` : ''}</div>
        ${pts.length ? lineChart(pts, '#00796B') : ''}</div>`;
    }
  }

  html += `<div class="d-card"><div class="d-title">Entries</div><div class="d-sub">${mine.length ? `Newest first${mine.length > 40 ? ' · showing 40' : ''}` : 'Nothing logged in this range'}</div>
    ${mine.slice(0, 40).map((e) => `<div class="ent"><span class="tw">${md(e.d)}<br>${fmtTime(e.t)}</span><span class="what">${(e.kind === 'cards' && e.cards) || (e.kind === 'folder' && e.folder) ? esc(workLine(e)) : e.kind === 'cm' && e.cm ? '🎴 ' + esc(cmLine(e.cm)) : esc(e.items.map((it) => behName(C, it) + (it.n > 1 ? ` ×${it.n}` : '') + (it.m ? ` (${it.m} min)` : '')).join(', '))}
      <small>${esc(e.by || '')}${e.folder && e.folder.notes ? ' · ' + esc(e.folder.notes) : ''}${e.abc ? ' · ABC: ' + esc([e.abc.before.join('/'), e.abc.after.join('/')].filter(Boolean).join(' → ')) : ''}</small></span>
      ${teacher ? `<button class="no-print" data-del="${esc(e.id)}" aria-label="Delete entry">Delete</button>` : ''}</div>`).join('')}</div>`;

  if (teacher) html += `<div class="d-actions no-print"><button class="d-btn" data-csv="beh">Spreadsheet: behaviors (all)</button><button class="d-btn" data-csv="abc">Spreadsheet: ABC (all)</button><button class="d-btn" data-csv="cm">Spreadsheet: Card Match (all)</button><button class="d-btn" data-csv="work">Spreadsheet: Cardmaker and folders (all)</button><button class="d-btn" data-print="1">Print this page</button></div>`;
  return html;
}

function fmtTime(t) { const [h, m] = String(t || '').split(':').map(Number); if (isNaN(h)) return ''; return `${((h + 11) % 12) + 1}:${String(m).padStart(2, '0')}${h < 12 ? 'a' : 'p'}`; }

const cell = (v) => { let s = String(v ?? ''); if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
const sorted = (list) => list.slice().sort((a, b) => (a.d + a.t).localeCompare(b.d + b.t) || (a.at || 0) - (b.at || 0));

export function csvFor(C, list) {
  const rows = [['Date', 'Time', 'Student', 'Behavior', 'Count', 'Minutes', 'Logged by']];
  sorted(list).forEach((e) => e.items.forEach((it) => rows.push([e.d, e.t, e.sn, behName(C, it), it.n || 0, it.m || 0, e.by || ''])));
  return rows.map((r) => r.map(cell).join(',')).join('\r\n');
}
export function abcCsvFor(C, list) {
  const rows = [['Date', 'Time', 'Student', 'Behavior', 'Right before', 'Right after', 'Where', 'Directed toward', 'How serious', 'How long', 'Logged by']];
  sorted(list).filter((e) => e.abc).forEach((e) => rows.push([e.d, e.t, e.sn,
    e.items.map((it) => behName(C, it) + (it.n > 1 ? ` (${it.n})` : '') + (it.m ? ` (${it.m} min)` : '')).join('; '),
    e.abc.before.join('; '), e.abc.after.join('; '), e.abc.where, e.abc.toward, e.abc.size, e.abc.len, e.by || '']));
  return rows.map((r) => r.map(cell).join(',')).join('\r\n');
}

export function cmCsvFor(C, list) {
  const rows = [['Date', 'Time', 'Student', 'Card set', 'Type', 'Correct first try', 'Scored trials', 'Percent', 'Errorless trials', 'Prompted', 'Group', 'Logged by']];
  sorted(list).filter((e) => e.kind === 'cm' && e.cm).forEach((e) => { const c = e.cm; rows.push([e.d, e.t, e.sn, c.name || '', c.type || '', c.first || 0, c.total || 0, c.total ? cmPct(c) : '', c.errorless || 0, c.prompted ? 'Yes' : 'No', c.group || '', e.by || '']); });
  return rows.map((r) => r.map(cell).join(',')).join('\r\n');
}

export function workCsvFor(C, list) {
  const rows = [['Date', 'Time', 'Student', 'Type', 'Program or task', 'Folder', 'Subject', 'Correct on their own', 'Prompted', 'Scored', 'Percent', 'Items', 'Logged by', 'Notes']];
  sorted(list).filter((e) => (e.kind === 'cards' && e.cards) || (e.kind === 'folder' && e.folder)).forEach((e) => {
    const sc = scoreOf(e);
    const items = e.kind === 'cards' ? e.cards.rows.map((r) => `${r.target} ${(r.trials || []).filter(Boolean).join('')}`).join('; ') : e.folder.rows.map((r) => `${r[0]} ${r[1]}`).join('; ');
    rows.push([e.d, e.t, e.sn, e.kind === 'cards' ? 'Printed cards' : e.folder.box ? 'Task box' : 'Folder job', e.kind === 'cards' ? e.cards.program : e.folder.task,
      e.kind === 'folder' ? e.folder.name : '', e.kind === 'folder' ? (SUBJ[e.folder.subj] || '') : '', sc.c, sc.p, sc.n, sc.pct ?? '', items, e.by || '', e.kind === 'folder' ? e.folder.notes || '' : '']);
  });
  return rows.map((r) => r.map(cell).join(',')).join('\r\n');
}
