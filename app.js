import { kv, entries, mergeEntries, askToKeepData, uid, today, nowTime, addDays, esc, pack, unpack, b64u, unb64u,
  newClassKey, lock, unlock, sha, toPieces, pieceCollector } from './core.js';
import { renderData, csvFor, abcCsvFor, cmCsvFor, workCsvFor } from './data.js';
import { practiceList, runLesson } from './tutorial.js';

/* ============================================================
   Paracord — classroom data that stays on your phones.
   Teacher phone = the full record. Aide phones log and send to the teacher.
   ============================================================ */

const $ = (id) => document.getElementById(id);
const view = $('view'), footer = $('footer');
const AIDE_KEEP_DAYS = 14;   // how long an aide phone keeps data
const COLORS = ['#1565C0', '#D93025', '#6A1B9A', '#00796B', '#EF6C00', '#AD1457', '#2E7D32', '#4E342E', '#283593', '#00838F', '#C62828', '#5D4037'];

const ABC_DEFAULTS = {
  before: ['Demand or instruction given', 'Told no or denied access', 'Attention was on someone else', 'Transition or activity change', 'Task too hard or too long', 'Waiting or unstructured time', 'Preferred item removed', 'Noisy or crowded setting', 'Peer conflict', 'Nothing observed'],
  after: ['Verbal redirect or reminder', 'Demand removed or delayed', 'Break given', 'Given the item or activity', 'Adult attention', 'Planned ignoring', 'Moved to another area', 'Peer reaction', 'Physical guidance or blocking', 'Nothing or no response'],
  where: ['Classroom', 'Hallway', 'Cafeteria', 'Playground', 'Specials', 'Bathroom', 'Bus'],
  toward: ['Staff', 'Peer', 'Self', 'Property', 'No one'],
};
const SIZE = ['Disruptive', 'Dangerous', 'Very dangerous'];
const LEN = ['Under 1 min', '1–5 min', '5–15 min', 'Over 15 min'];
const STARTER_BEHAVIORS = [
  { name: 'Aggression', def: 'Hitting, kicking, biting, scratching or pushing another person' },
  { name: 'Elopement', def: 'Leaving the assigned area without permission' },
  { name: 'Property destruction', def: 'Throwing, ripping or breaking materials' },
  { name: 'Task refusal', def: 'Saying no or not starting a task within 30 seconds of the direction' },
];

let C = null;   // classroom setup (shared with aides)
let D = null;   // this device only
let E = [];     // entries on this device
const hist = [];
let current = '', currentOpts = {};
let hasMarks = null;   // set by the behaviors screen: true when there are marks not submitted yet
const okToLeave = () => !hasMarks || !hasMarks() || confirm('Throw away these marks?');

/* ---------- start ---------- */
async function boot() {
  try {
    C = (await kv.get('config')) || null;
    D = (await kv.get('device')) || { dev: uid(8) };
    if (!D.dev) D.dev = uid(8);
    E = await entries.all();
  } catch (e) {
    view.innerHTML = `<div class="msg warn"><p>This browser won't let Paracord save anything.</p><p class="small">If this is a private window, open Paracord in a normal one.</p></div>`;
    return;
  }
  if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
  await prune();
  shareLocal();
  go(C && D.role ? 'home' : 'start', {}, true);
}

const isTeacher = () => D && D.role === 'teacher';
const saveC = () => { shareLocal(); return kv.set('config', C); };
const saveD = () => { shareLocal(); return kv.set('device', D); };

/* ---------- Card Match lives on its own page; it reads these from this phone ---------- */
const CM_KEY = 'paracord:cardmatch.v1';
const CARDS_KEY = 'paracord:cardmaker-live-data-v1';
function lsGet(k) { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch { return null; } }
function lsSet(k, v) { try { if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, JSON.stringify(v)); } catch {} }
function shareLocal() {
  if (!C || !D) { lsSet('paracord:roster', null); lsSet('paracord:me', null); return; }
  lsSet('paracord:roster', (C.students || []).map((s) => ({ id: s.id, init: s.init })));
  lsSet('paracord:me', { dev: D.dev, me: D.me || '', role: D.role || '', classId: C.classId });
  lsSet('paracord:class', { teacher: C.teacher || '', staff: (C.staff || []).map((p) => p.name), name: C.className || '' });
}
// Cardmaker, Folder Jobs and Pocket Kit keep their own settings under "paracord:" on this phone
const DERIVED = ['paracord:roster', 'paracord:me', 'paracord:class', CM_KEY];
function localKeys() { const out = []; try { for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (k && k.startsWith('paracord:')) out.push(k); } } catch {} return out; }
function localBackup() { const o = {}; localKeys().filter((k) => !DERIVED.includes(k)).forEach((k) => { try { o[k] = localStorage.getItem(k); } catch {} }); return o; }
function localRestore(o) { if (!o) return; Object.entries(o).forEach(([k, v]) => { if (k.startsWith('paracord:') && !DERIVED.includes(k) && typeof v === 'string') { try { localStorage.setItem(k, v); } catch {} } }); }

// folder labels printed from Paracord's Folder Jobs: a link to this site's cardmaker/folder.html#d=…
function folderLink(text) {
  try { const u = new URL(String(text).trim()); if (u.origin === location.origin && /\/cardmaker\/folder\.html$/.test(u.pathname) && /[#&]d=/.test(u.hash)) return u.href; } catch {}
  return '';
}
// what the teacher's Card Match setup sends to aides: card sets, reinforcement, groups (no session history)
function cmSetup() {
  const db = lsGet(CM_KEY); if (!db || !db.students) return null;
  const students = {};
  for (const [id, st] of Object.entries(db.students)) { const { history, ...rest } = st; students[id] = rest; }
  return { students, groups: db.groups || {} };
}
function cmApply(setup) {
  if (!setup || !setup.students) return;
  const db = lsGet(CM_KEY) || { students: {}, settings: { source: 'arasaac', gsKey: '', sound: true, read: true } };
  db.students = db.students || {};
  for (const [id, st] of Object.entries(setup.students)) db.students[id] = Object.assign({}, st, { history: (db.students[id] && db.students[id].history) || [] });
  db.groups = setup.groups || {};
  lsSet(CM_KEY, db);
}
const student = (id) => (C.students || []).find((s) => s.id === id);
const behavior = (id) => (C.behaviors || []).find((b) => b.id === id);
const live = () => E.filter((e) => !e.del);
const isInstalled = () => window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;

function toast(text, low) {
  const t = $('toast'); t.textContent = text; t.classList.toggle('low', !!low); t.classList.add('show');
  clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove('show'), 2400);
}

/* ---------- navigation ---------- */
const SCREENS = {};
function go(name, opts = {}, reset = false) {
  if (reset) hist.length = 0;
  else if (current && current !== name) hist.push({ name: current, opts: currentOpts });
  current = name; currentOpts = opts; hasMarks = null;
  footer.hidden = true; footer.innerHTML = '';
  view.onclick = null; view.oninput = null; view.onchange = null;
  window.scrollTo(0, 0);
  $('btnBack').hidden = !hist.length || name === 'home';
  SCREENS[name](opts);
  paintChips();
}
$('btnBack').onclick = () => { if (!okToLeave()) return; const prev = hist.pop(); if (prev) { current = ''; go(prev.name, prev.opts); } };
// redraw the current screen without touching the back history
function refresh(opts = {}) { const name = current; footer.hidden = true; footer.innerHTML = ''; view.onclick = null; SCREENS[name](opts); paintChips(); $('btnBack').hidden = !hist.length || name === 'home'; }
function setTitle(t) { $('title').textContent = t; document.title = t === 'Paracord' ? 'Paracord' : `${t} · Paracord`; }

// Changes that came from the teacher's file carry fromT, so an aide isn't asked to send them back.
// If the aide changes that entry later, its "up" moves past fromT and it counts again.
const fromTeacher = (e) => !!e.fromT && e.fromT === e.up;
const isUnsent = (e) => e.dev === D.dev && (e.up || 0) > (D.sentUp || 0) && !fromTeacher(e);
function unsentCount() {
  if (isTeacher()) return 0;
  return E.filter(isUnsent).length;
}
function paintChips() {
  const n = unsentCount();
  const chip = $('pendingChip');
  chip.hidden = !C || isTeacher() || !n;
  chip.textContent = `${n} not sent`;
  chip.classList.toggle('warn', n > 0 && E.some((e) => isUnsent(e) && e.d < today()));
  chip.onclick = () => { if (current !== 'send' && okToLeave()) go('send'); };
  const who = $('whoChip');
  who.hidden = !C || !D.me;
  who.textContent = D.me || '';
  who.onclick = () => { if (!isTeacher() && current !== 'pickName' && okToLeave()) go('pickName'); };
}

/* ============================================================
   FIRST RUN
   ============================================================ */
SCREENS.start = () => {
  setTitle('Paracord');
  const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  view.innerHTML = `
    ${isInstalled() ? '' : `<div class="msg warn">
      <p>📌 Add Paracord to your Home Screen <u>first</u>, then open it from there.</p>
      <p class="small">${ios ? 'In Safari: tap Share <b>⬆︎</b> → <b>Add to Home Screen</b>.' : 'In your browser menu, choose <b>Install app</b> or <b>Add to Home screen</b>.'}
      Your data lives inside the app on this phone. On iPhones and iPads, the Home Screen app and Safari keep separate data, so set up from the Home Screen icon.</p>
    </div>`}
    <div class="msg">
      <p>Paracord keeps classroom data on <b>your</b> phones. Nothing goes to a website or a spreadsheet.</p>
      <p class="small">The teacher's phone holds the full record. Aides log on their own phones and send it to the teacher.</p>
    </div>
    <div class="launch">
      <button class="tile t-blue" data-go="setup"><span class="ico">🏫</span><span><span class="t-name">I'm the teacher</span><span class="t-sub">Set up my classroom</span></span></button>
      <button class="tile t-purple" data-go="join"><span class="ico">📷</span><span><span class="t-name">I'm an aide</span><span class="t-sub">Scan the teacher's classroom code</span></span></button>
      <button class="tile t-white" data-go="restore"><span class="ico">♻️</span><span><span class="t-name">Restore a backup</span><span class="t-sub">Moving to a new phone</span></span></button>
    </div>`;
  view.onclick = (e) => {
    const b = e.target.closest('[data-go]'); if (!b) return;
    if (b.dataset.go === 'join') return startJoin();
    if (b.dataset.go === 'restore') return pickFile(restoreFile);
    go(b.dataset.go, { first: true });
  };
};

/* ============================================================
   SETUP (teacher) — also the Settings screen later
   ============================================================ */
SCREENS.setup = async ({ first } = {}) => {
  if (!first && !(await pinOk())) { hist.pop(); go('home', {}, true); return; }
  setTitle(first ? 'Set up your classroom' : 'Classroom settings');
  const draft = JSON.parse(JSON.stringify(C || {
    className: '', students: [], staff: [], behaviors: STARTER_BEHAVIORS.map((b) => ({ id: uid(6), ...b })),
    abc: JSON.parse(JSON.stringify(ABC_DEFAULTS)), abcOn: true, aidesSeeData: true,
  }));
  if (!draft.abc) draft.abc = JSON.parse(JSON.stringify(ABC_DEFAULTS));
  let me = D.me || '';

  const paint = () => {
    view.innerHTML = `
      ${first ? `<p class="hint">Use initials only for students. You can change all of this later.</p>` : ''}
      <div class="card">
        <h3>Classroom</h3>
        <label class="f" for="fClass">Classroom name</label>
        <input class="t" id="fClass" maxlength="40" value="${esc(draft.className)}" placeholder="e.g. Room 12">
        <label class="f" for="fMe">Your name (as aides know you)</label>
        <input class="t" id="fMe" maxlength="30" value="${esc(me)}" placeholder="e.g. Mr. T">
      </div>
      <div class="card">
        <h3>Students</h3>
        <p class="sub">Initials only (like J.M.). Each gets a color.</p>
        ${draft.students.map((s, i) => `<div class="line"><span class="swatch" style="background:${s.color}" data-color="${i}" role="button" aria-label="Change color"></span>
          <input class="t" data-stu="${i}" maxlength="6" value="${esc(s.init)}" aria-label="Student initials" autocapitalize="characters">
          <button class="x" data-delstu="${i}" aria-label="Remove ${esc(s.init)}">✕</button></div>`).join('')}
        <button class="add" data-act="addstu">+ Add a student</button>
      </div>
      <div class="card">
        <h3>Aides and other staff</h3>
        <p class="sub">The names aides pick when they join. You're added automatically.</p>
        ${draft.staff.map((p, i) => `<div class="line"><input class="t" data-staff="${i}" maxlength="30" value="${esc(p.name)}" aria-label="Staff name">
          <button class="x" data-delstaff="${i}" aria-label="Remove">✕</button></div>`).join('')}
        <button class="add" data-act="addstaff">+ Add a person</button>
      </div>
      <div class="card">
        <h3>Behaviors</h3>
        <p class="sub">Name it the way staff say it, and add a short definition so everyone counts the same thing.</p>
        ${draft.behaviors.map((b, i) => `<div class="beh"><div class="line"><input class="t" data-bname="${i}" maxlength="30" value="${esc(b.name)}" aria-label="Behavior name">
          <button class="x" data-delbeh="${i}" aria-label="Remove ${esc(b.name)}">✕</button></div>
          <input class="t def" data-bdef="${i}" maxlength="140" value="${esc(b.def || '')}" placeholder="Definition (what it looks like)" aria-label="Definition"></div>`).join('')}
        <button class="add" data-act="addbeh">+ Add a behavior</button>
      </div>
      <div class="card">
        <h3>ABC</h3>
        <label class="check-line"><input type="checkbox" id="fAbc" ${draft.abcOn ? 'checked' : ''}> Ask “what happened before and after?” after each behavior (staff can skip)</label>
        <details><summary style="font-weight:900;min-height:44px;display:flex;align-items:center">Edit the ABC choices</summary>
          <label class="f" for="abcBefore">Right before (one per line)</label><textarea class="t" id="abcBefore">${esc(draft.abc.before.join('\n'))}</textarea>
          <label class="f" for="abcAfter">Right after (one per line)</label><textarea class="t" id="abcAfter">${esc(draft.abc.after.join('\n'))}</textarea>
          <label class="f" for="abcWhere">Where (one per line)</label><textarea class="t" id="abcWhere">${esc(draft.abc.where.join('\n'))}</textarea>
          <label class="f" for="abcToward">Directed toward (one per line)</label><textarea class="t" id="abcToward">${esc(draft.abc.toward.join('\n'))}</textarea>
        </details>
      </div>
      <div class="card">
        <h3>What aides can see</h3>
        <label class="check-line"><input type="checkbox" id="fSee" ${draft.aidesSeeData ? 'checked' : ''}> Aides can see charts for the class after you share data with them</label>
      </div>
      ${first ? '' : `<div class="card"><h3>Teacher PIN</h3><p class="sub">${D.pin ? 'A PIN is set. It keeps aides who borrow this phone out of data and settings.' : 'Optional. Keeps anyone who borrows this phone out of data and settings.'}</p>
        <button class="d-btn" data-act="pin">${D.pin ? 'Change or remove PIN' : 'Set a PIN'}</button></div>`}
      <div class="msg warn" id="setupMsg" hidden></div>`;
    footer.hidden = false;
    footer.innerHTML = `<button class="big go full" id="btnSaveSetup">${first ? 'Save and finish' : 'Save'}</button>`;
    $('btnSaveSetup').onclick = save;
  };
  const read = () => {
    draft.className = $('fClass').value.trim();
    me = $('fMe').value.trim();
    view.querySelectorAll('[data-stu]').forEach((i) => { draft.students[+i.dataset.stu].init = i.value.trim().toUpperCase(); });
    view.querySelectorAll('[data-staff]').forEach((i) => { draft.staff[+i.dataset.staff].name = i.value.trim(); });
    view.querySelectorAll('[data-bname]').forEach((i) => { draft.behaviors[+i.dataset.bname].name = i.value.trim(); });
    view.querySelectorAll('[data-bdef]').forEach((i) => { draft.behaviors[+i.dataset.bdef].def = i.value.trim(); });
    draft.abcOn = $('fAbc').checked; draft.aidesSeeData = $('fSee').checked;
    const lines = (id) => $(id).value.split('\n').map((x) => x.trim()).filter(Boolean);
    draft.abc = { before: lines('abcBefore'), after: lines('abcAfter'), where: lines('abcWhere'), toward: lines('abcToward') };
  };
  view.onclick = async (e) => {
    const b = e.target.closest('button,[data-color]'); if (!b) return;
    read();
    const d = b.dataset;
    if (d.act === 'addstu') draft.students.push({ id: uid(6), init: '', color: COLORS[draft.students.length % COLORS.length] });
    else if (d.act === 'addstaff') draft.staff.push({ id: uid(6), name: '' });
    else if (d.act === 'addbeh') draft.behaviors.push({ id: uid(6), name: '', def: '' });
    else if (d.delstu) { if (!draft.students[+d.delstu].init || confirm(`Remove ${draft.students[+d.delstu].init}? Their past data stays.`)) draft.students.splice(+d.delstu, 1); }
    else if (d.delstaff) draft.staff.splice(+d.delstaff, 1);
    else if (d.delbeh) { if (!draft.behaviors[+d.delbeh].name || confirm(`Remove “${draft.behaviors[+d.delbeh].name}”? Past data stays.`)) draft.behaviors.splice(+d.delbeh, 1); }
    else if (d.color) { const s = draft.students[+d.color]; s.color = COLORS[(COLORS.indexOf(s.color) + 1) % COLORS.length]; }
    else if (d.act === 'pin') { await setPin(); paint(); return; }
    else return;
    const y = window.scrollY; paint(); window.scrollTo(0, y);
    if (d.act === 'addstu') view.querySelector(`[data-stu="${draft.students.length - 1}"]`)?.focus();
    if (d.act === 'addstaff') view.querySelector(`[data-staff="${draft.staff.length - 1}"]`)?.focus();
    if (d.act === 'addbeh') view.querySelector(`[data-bname="${draft.behaviors.length - 1}"]`)?.focus();
  };
  const save = async () => {
    read();
    draft.students = draft.students.filter((s) => s.init);
    draft.staff = draft.staff.filter((p) => p.name);
    draft.behaviors = draft.behaviors.filter((b) => b.name);
    const problems = [];
    if (!draft.className) problems.push('Give the classroom a name.');
    if (!me) problems.push('Add your name.');
    if (!draft.students.length) problems.push('Add at least one student.');
    if (!draft.behaviors.length) problems.push('Add at least one behavior.');
    const inits = draft.students.map((s) => s.init);
    if (new Set(inits).size !== inits.length) problems.push('Two students have the same initials. Add a letter so they’re different (like J.M. and J.M.2).');
    if (draft.students.some((s) => s.init.replace(/[^A-Z]/g, '').length > 4)) problems.push('Use initials only for students, not names.');
    const m = $('setupMsg');
    if (problems.length) { m.hidden = false; m.innerHTML = problems.map((p) => `<p>${esc(p)}</p>`).join(''); m.scrollIntoView({ behavior: 'smooth', block: 'center' }); return; }
    if (!draft.classId) { draft.classId = uid(10); draft.key = newClassKey(); }
    draft.teacher = me;
    draft.v = Date.now();
    C = draft; D.role = 'teacher'; D.me = me;
    await saveC(); await saveD();
    if (first) { const kept = await askToKeepData(); D.persist = kept; await saveD(); }
    toast(first ? '✓ Classroom ready' : '✓ Saved', true);
    if (first) go('shareClass', { after: true }, true); else { hist.pop(); go('home', {}, true); }
  };
  paint();
};

/* ---------- teacher PIN (keeps borrowers out; not real security) ---------- */
async function setPin() {
  const p = prompt(D.pin ? 'New PIN (leave blank to remove the PIN):' : 'Choose a PIN (numbers):', '');
  if (p === null) return;
  if (!p.trim()) { delete D.pin; await saveD(); toast('PIN removed'); return; }
  const again = prompt('Type the PIN again:', '');
  if (again !== p) { alert('Those didn’t match. Nothing changed.'); return; }
  D.pin = await sha(D.dev + ':' + p.trim()); await saveD(); toast('✓ PIN set');
}
let pinUntil = 0;
async function pinOk() {
  if (!isTeacher() || !D.pin || Date.now() < pinUntil) return true;
  const p = prompt('Teacher PIN:', '');
  if (p === null) return false;
  if ((await sha(D.dev + ':' + p.trim())) === D.pin) { pinUntil = Date.now() + 10 * 60000; return true; }
  alert('That PIN isn’t right.'); return false;
}

/* ============================================================
   HOME (paracord)
   ============================================================ */
SCREENS.home = () => {
  setTitle(C.className || 'Paracord');
  const t = isTeacher(), n = unsentCount();
  const todays = live().filter((e) => e.d === today() && !e.kind);
  const backupDays = D.lastBackup ? Math.floor((Date.now() - D.lastBackup) / 86400000) : null;
  const needBackup = t && E.length && (backupDays === null || backupDays >= 7);
  const canSee = t || (C.aidesSeeData && D.gotClassData);
  view.innerHTML = `
    ${!D.practiceAsked ? `<div class="msg info"><p>🎓 New to Paracord?</p><p class="small" style="color:inherit">Practice with a pretend student first. Nothing you do there is saved.</p>
      <div class="d-actions" style="margin-bottom:0"><button class="d-btn" data-go="practice">Practice</button><button class="d-btn" data-act="nopractice">No thanks</button></div></div>` : ''}
    ${!isInstalled() ? `<div class="msg warn"><p class="small">📌 Tip: use Paracord from its Home Screen icon. Browsers can clear data for websites you don’t open often.</p></div>` : ''}
    ${needBackup ? `<div class="msg warn"><p>💾 ${backupDays === null ? 'You haven’t made a backup yet.' : `Last backup was ${backupDays} days ago.`}</p>
      <p class="small">Everything is only on this phone. A backup file keeps it safe if the phone is lost or reset.</p>
      <button class="d-btn" data-go="backup">Back up now</button></div>` : ''}
    ${!t && n ? `<div class="msg warn"><p>📤 ${n} ${n === 1 ? 'entry hasn’t' : 'entries haven’t'} been sent to ${esc(C.teacher || 'the teacher')} yet.</p><button class="d-btn" data-go="send">Send now</button></div>` : ''}
    <div class="launch">
      <button class="tile t-red" data-go="students"><span class="ico">➕</span><span><span class="t-name">Log a behavior</span><span class="t-sub">Count it with + and −</span></span>${todays.length ? `<span class="badge" title="Today">${todays.length}</span>` : ''}</button>
      <a class="tile t-orange" href="card-match.html"><span class="ico">🎴</span><span><span class="t-name">Card Match</span><span class="t-sub">${t ? 'Card sets, group turns, progress' : 'Run card sets from ' + esc(C.teacher || 'the teacher')}</span></span></a>
      <button class="tile t-teal" data-act="folder"><span class="ico">📁</span><span><span class="t-name">Scan a folder</span><span class="t-sub">Folder job or task box QR label</span></span></button>
      <a class="tile t-blue" href="cardmaker/"><span class="ico">🖨️</span><span><span class="t-name">Cardmaker</span><span class="t-sub">${t ? 'Print cards and folder jobs · Take Data' : 'Take Data with printed cards'}</span></span></a>
      <a class="tile t-purple" href="pocket-kit.html"><span class="ico">🃏</span><span><span class="t-name">Show a student</span><span class="t-sub">Pocket Kit: timer, first/then, choices, cards</span></span></a>
      ${t ? `
      <button class="tile t-blue" data-go="receive"><span class="ico">📥</span><span><span class="t-name">Get aides’ data</span><span class="t-sub">Open a file or scan an aide’s phone</span></span></button>
      <button class="tile t-black" data-go="data"><span class="ico">📈</span><span><span class="t-name">Data</span><span class="t-sub">Charts, ABC, export</span></span></button>
      <button class="tile t-teal" data-go="shareClass"><span class="ico">🔗</span><span><span class="t-name">Aides’ phones</span><span class="t-sub">Add an aide · send them updates</span></span></button>
      ` : `
      <button class="tile t-blue" data-go="send"><span class="ico">📤</span><span><span class="t-name">Send to ${esc(C.teacher || 'teacher')}</span><span class="t-sub">AirDrop a file or show a code</span></span>${n ? `<span class="badge">${n}</span>` : ''}</button>
      ${canSee ? `<button class="tile t-black" data-go="data"><span class="ico">📈</span><span><span class="t-name">Class data</span><span class="t-sub">As of ${esc(D.gotClassData ? new Date(D.gotClassData).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) : '')}</span></span></button>` : ''}
      <button class="tile t-teal" data-go="aideUpdate"><span class="ico">🔄</span><span><span class="t-name">Get updates</span><span class="t-sub">New students or behaviors from ${esc(C.teacher || 'the teacher')}</span></span></button>
      `}
      <button class="tile t-white" data-go="more"><span class="ico">⚙️</span><span><span class="t-name">More</span><span class="t-sub">${t ? 'Settings, backup, practice, help' : 'Practice, help, leave classroom'}</span></span></button>
    </div>`;
  view.onclick = (e) => {
    if (e.target.closest('[data-act="nopractice"]')) { D.practiceAsked = true; saveD(); refresh(); toast('You can find Practice under More'); return; }
    const f = e.target.closest('[data-act="folder"]'); if (f) return openScanner('Scan the folder label', receive);
    const b = e.target.closest('[data-go]'); if (b) go(b.dataset.go);
  };
};

/* ---------- practice lessons (tutorial.js): only "which ones are done" is remembered ---------- */
SCREENS.practice = () => {
  setTitle('Practice');
  view.innerHTML = practiceList(D.role, D.practiced || {});
  view.onclick = (e) => { const b = e.target.closest('[data-lesson]'); if (b) go('lesson', { id: b.dataset.lesson }); };
};
SCREENS.lesson = ({ id }) => {
  runLesson(id, { role: D.role, teacher: C.teacher, abcOn: C.abcOn }, { view, footer, setTitle }, {
    finished: (x) => { D.practiced = Object.assign({}, D.practiced, { [x]: true }); D.practiceAsked = true; saveD(); },
    next: (x) => go('lesson', { id: x }),
    exit: () => go('home', {}, true),
  });
};

SCREENS.more = () => {
  setTitle('More');
  const t = isTeacher();
  view.innerHTML = `<div class="launch">
    ${t ? `<button class="tile t-white" data-go="setup"><span class="ico">🛠️</span><span><span class="t-name">Classroom settings</span><span class="t-sub">Students, staff, behaviors, ABC, PIN</span></span></button>
    <button class="tile t-white" data-go="backup"><span class="ico">💾</span><span><span class="t-name">Backup</span><span class="t-sub">${D.lastBackup ? 'Last: ' + new Date(D.lastBackup).toLocaleDateString() : 'Not backed up yet'}</span></span></button>` : ''}
    <button class="tile t-white" data-go="practice"><span class="ico">🎓</span><span><span class="t-name">Practice</span><span class="t-sub">Learn with a pretend student</span></span></button>
    <button class="tile t-white" data-go="help"><span class="ico">❓</span><span><span class="t-name">How Paracord works</span><span class="t-sub">Where data lives, sending, privacy</span></span></button>
    <button class="tile t-white" data-act="leave"><span class="ico">🚪</span><span><span class="t-name">${t ? 'Erase this classroom' : 'Leave this classroom'}</span><span class="t-sub">${t ? 'Deletes everything on this phone' : 'Deletes the classroom from this phone'}</span></span></button>
  </div>
  <p class="small" style="margin-top:16px">Paracord stores data on this device only. ${D.persist ? 'This phone agreed to keep it.' : ''}</p>`;
  view.onclick = async (e) => {
    const b = e.target.closest('[data-go],[data-act]'); if (!b) return;
    if (b.dataset.go) return go(b.dataset.go);
    if (b.dataset.act === 'leave') {
      if (t && !(await pinOk())) return;
      const unsent = unsentCount();
      const warn = t ? 'This deletes the classroom and ALL its data from this phone. Make a backup first if you want to keep it. Erase?'
        : unsent ? `${unsent} entries haven't been sent to the teacher and will be lost. Leave anyway?` : 'Remove this classroom and its data from this phone?';
      if (!confirm(warn)) return;
      await entries.clear(); await kv.del('config'); C = null; D = { dev: uid(8) }; await saveD(); E = []; localKeys().forEach((k) => lsSet(k, null));
      toast('Done'); go('start', {}, true);
    }
  };
};

SCREENS.help = () => {
  setTitle('How it works');
  view.innerHTML = `<div class="msg"><p><b>Where is the data?</b> Only on the phones. Paracord is a web page that saves to the phone it's on. There’s no account, server or spreadsheet, and the person who made Paracord can’t see anything.</p>
    <p><b>Teacher phone</b> = the full record, charts and backups.</p>
    <p><b>Aide phones</b> log behaviors and send them to the teacher with a file (AirDrop) or a code on the screen. Sending the same thing twice never doubles it.</p>
    <p><b>Locked files.</b> Everything passed between phones is locked with your classroom’s key, which only phones that scanned your classroom code have. A file AirDropped to the wrong person can’t be opened.</p>
    <p><b>Aide phones hold about two weeks</b> of data, including Card Match and Cardmaker sessions, then clear what’s already been sent. Progress graphs on an aide’s phone only cover that time. The teacher’s phone keeps everything.</p>
    <p><b>Back up the teacher phone.</b> If it’s lost or reset, the backup file is the only copy. Save backups somewhere your district approves for student records.</p>
    <p><b>Students are initials only.</b> Check your district’s rules about student data on personal phones.</p></div>`;
};

/* ============================================================
   LOG A BEHAVIOR (Parachute style)
   ============================================================ */
SCREENS.students = () => {
  setTitle('Log a behavior');
  if (!C.students.length) { view.innerHTML = '<div class="msg">No students yet.</div>'; return; }
  view.innerHTML = `<p class="hint">Tap a student</p><div class="grid">${C.students.map((s) =>
    `<button class="student" style="background:${s.color}" data-s="${s.id}">${esc(s.init)}</button>`).join('')}</div>`;
  view.onclick = (e) => { const b = e.target.closest('[data-s]'); if (b) go('behaviors', { s: b.dataset.s }); };
};

SCREENS.behaviors = ({ s: sid }) => {
  const s = student(sid);
  setTitle(s.init);
  $('title').innerHTML = `<span style="background:${s.color};color:#fff;border:3px solid #000;border-radius:999px;padding:0 14px">${esc(s.init)}</span>`;
  let mode = 'count';
  const tally = {};
  let whenEdited = false;
  const marked = () => Object.values(tally).some((t) => t.n || t.m);
  hasMarks = marked;
  const rows = () => C.behaviors.map((b) => {
    const t = tally[b.id] || { n: 0, m: 0 };
    const has = t.n || t.m;
    const val = [t.n ? `${t.n}` : '', t.m ? `${t.m} min` : ''].filter(Boolean).join(' + ') || '0';
    return `<div class="row ${has ? 'has' : ''}"><button class="pm minus" data-minus="${b.id}" aria-label="Minus ${esc(b.name)}" ${has ? '' : 'disabled'}>−</button>
      <div class="mid"><span class="name">${esc(b.name)}</span><span class="val">${val}</span></div>
      <button class="pm plus" data-plus="${b.id}" aria-label="Add ${mode === 'count' ? 'one' : 'a minute'}: ${esc(b.name)}">+</button></div>`;
  }).join('');
  const paint = () => {
    view.innerHTML = `<div class="rows">${rows()}</div>
      <details style="margin-top:14px"><summary class="small" style="font-weight:900;min-height:44px">What counts? (definitions)</summary>
      <div class="msg" style="margin-top:6px">${C.behaviors.map((b) => `<p><b>${esc(b.name)}:</b> ${esc(b.def || '—')}</p>`).join('')}</div></details>`;
    $('btnSubmit').disabled = !marked();
  };
  footer.hidden = false;
  footer.innerHTML = `
    <label class="when" for="whenIn"><span>When:</span><input type="time" id="whenIn" value="${nowTime()}"><span class="when-hint">✎ tap to change</span></label>
    <div class="toggle" role="group" aria-label="Measure"><button id="mCount" aria-pressed="true">Count</button><button id="mTime" aria-pressed="false">Time (minutes)</button></div>
    <div class="actions"><button class="big" id="btnCancel">Cancel</button><button class="big go" id="btnSubmit" disabled>Submit</button></div>`;
  const whenIn = $('whenIn');
  const tick = setInterval(() => { if (!whenEdited && whenIn.isConnected) whenIn.value = nowTime(); else clearInterval(tick); }, 15000);
  $('whenIn').oninput = () => { whenEdited = true; $('whenIn').closest('.when').classList.add('edited'); };
  const setMode = (m) => { mode = m; $('mCount').setAttribute('aria-pressed', m === 'count'); $('mTime').setAttribute('aria-pressed', m === 'min'); paint(); };
  $('mCount').onclick = () => setMode('count');
  $('mTime').onclick = () => setMode('min');
  $('btnCancel').onclick = () => { if (!okToLeave()) return; clearInterval(tick); hist.pop(); go('students'); hist.pop(); };
  view.onclick = (e) => {
    const p = e.target.closest('[data-plus]'), m = e.target.closest('[data-minus]');
    if (!p && !m) return;
    const id = (p || m).dataset.plus || (p || m).dataset.minus;
    const t = tally[id] || (tally[id] = { n: 0, m: 0 });
    const k = mode === 'count' ? 'n' : 'm';
    if (p) t[k]++;
    else if (t[k] > 0) t[k]--;
    else { const other = k === 'n' ? 'm' : 'n'; if (t[other] > 0) t[other]--; }
    paint();
  };
  $('btnSubmit').onclick = async () => {
    clearInterval(tick);
    const items = C.behaviors.filter((b) => tally[b.id] && (tally[b.id].n || tally[b.id].m))
      .map((b) => ({ b: b.id, bn: b.name, n: tally[b.id].n, m: tally[b.id].m }));
    const now = Date.now();
    const entry = { id: uid(14), s: s.id, sn: s.init, d: today(), t: $('whenIn').value || nowTime(), items, by: D.me || '', dev: D.dev, at: now, up: now };
    E.push(entry); await entries.put(entry);
    if (C.abcOn) { abcStart(entry); hist.pop(); go('students'); hist.pop(); }
    else { toast(`✓ Saved for ${s.init}`, true); hist.pop(); go('students'); hist.pop(); }
  };
  paint();
};

/* ---------- ABC sheet after a behavior ---------- */
let A = null;
function abcStart(entry) {
  A = { entry, step: 1, before: [], after: [], where: (C.abc.where || [])[0] || '', toward: '', size: '', len: '', typing: '' };
  abcRender(); $('sheetWrap').hidden = false;
}
function abcClose(saved) {
  $('sheetWrap').hidden = true; $('sheet').innerHTML = '';
  toast(saved ? `✓ Saved with ABC for ${A.entry.sn}` : `✓ Saved for ${A.entry.sn}`, true);
  A = null; paintChips();
}
function abcRender() {
  const box = $('sheet');
  const beh = A.entry.items.map((i) => i.bn + (i.n > 1 ? ` (${i.n})` : '') + (i.m ? ` (${i.m} min)` : '')).join(', ');
  const optBtns = (k) => {
    const list = (C.abc[k] || []).concat(A[k].filter((x) => !(C.abc[k] || []).includes(x)));
    return list.map((o) => `<button class="opt" data-k="${k}" data-v="${esc(o)}" aria-pressed="${A[k].includes(o)}">${esc(o)}</button>`).join('');
  };
  const pills = (key, list) => list.map((o) => `<button class="pill" data-one="${key}" data-v="${esc(o)}" aria-pressed="${A[key] === o}">${esc(o)}</button>`).join('');
  if (A.typing) {
    box.innerHTML = `<div class="step">ABC · ${A.typing === 'before' ? 1 : 2} of 2</div><div class="q">What happened right ${A.typing}?</div>
      <p class="small" style="margin:0">🎙 Tip: tap the microphone on the keyboard and just say it.</p>
      <input class="t" id="abcText" maxlength="140" autocomplete="off" placeholder="A few words">
      <div class="row2"><button class="big" data-act="untype">‹ Back</button><button class="big go" data-act="addtyped">Add</button></div>`;
    setTimeout(() => $('abcText')?.focus(), 60);
    return;
  }
  if (A.step === 1) {
    box.innerHTML = `<div class="saved">✓ ${esc(beh)} saved for ${esc(A.entry.sn)}</div>
      <div class="step">ABC · 1 of 2 · pick one or more</div><div class="q">What happened right before?</div>
      <div class="opts">${optBtns('before')}<button class="opt" style="grid-column:1/-1" data-type="before">Something else…</button></div>
      <div class="lab">Where</div><div class="pills">${pills('where', C.abc.where || [])}</div>
      <button class="big go" data-act="next">Next</button><button class="skip" data-act="skip">Skip ABC</button>`;
  } else {
    box.innerHTML = `<div class="step">ABC · 2 of 2${A.before.length ? ' · before: ' + esc(A.before.join(', ')) : ''}</div>
      <div class="q">What happened right after?</div>
      <div class="opts">${optBtns('after')}<button class="opt" style="grid-column:1/-1" data-type="after">Something else…</button></div>
      <div class="lab">Directed toward</div><div class="pills">${pills('toward', C.abc.toward || [])}</div>
      <div class="lab">How serious? <span class="small">(optional)</span></div><div class="pills">${pills('size', SIZE)}</div>
      <div class="lab">How long? <span class="small">(optional)</span></div><div class="pills">${pills('len', LEN)}</div>
      <div class="row2"><button class="big" data-act="back">‹ Back</button><button class="big go" data-act="done">Done</button></div>`;
  }
}
$('sheet').addEventListener('click', async (e) => {
  if (!A) return;
  const b = e.target.closest('button'); if (!b) return;
  const d = b.dataset;
  if (d.k) { const l = A[d.k]; A[d.k] = l.includes(d.v) ? l.filter((x) => x !== d.v) : l.concat(d.v); }
  else if (d.one) { A[d.one] = A[d.one] === d.v ? '' : d.v; }
  else if (d.type) A.typing = d.type;
  else if (d.act === 'untype') A.typing = '';
  else if (d.act === 'addtyped') { const v = ($('abcText').value || '').trim(); if (v && !A[A.typing].includes(v)) A[A.typing].push(v); A.typing = ''; }
  else if (d.act === 'next') A.step = 2;
  else if (d.act === 'back') A.step = 1;
  else if (d.act === 'skip') return abcClose(false);
  else if (d.act === 'done') {
    const en = A.entry;
    en.abc = { before: A.before, after: A.after, where: A.where, toward: A.toward, size: A.size, len: A.len };
    en.up = Date.now();
    await entries.put(en);
    return abcClose(true);
  } else return;
  abcRender();
});
$('sheet').addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.id === 'abcText') { e.preventDefault(); $('sheet').querySelector('[data-act="addtyped"]')?.click(); } });


/* ============================================================
   MOVING DATA BETWEEN PHONES
   Every message: {"lp":1,"k":kind,"cid":classId,...}
   join  = classroom setup (includes the class key) — the classroom QR code
   aide  = an aide's entries, locked with the class key
   class = setup + recent class data for aides, locked
   backup= everything, for the teacher's own safekeeping
   ============================================================ */
const isMsg = (o) => o && o.lp === 1 && typeof o.k === 'string';
function parseMsg(text) { try { const o = JSON.parse(String(text).trim()); return isMsg(o) ? o : null; } catch { return null; } }

async function joinMsg() { return JSON.stringify({ lp: 1, k: 'join', c: b64u(await pack(C)) }); }
async function aideMsg() {
  const mine = E.filter((e) => e.dev === D.dev);
  return { text: JSON.stringify({ lp: 1, k: 'aide', cid: C.classId, x: await lock({ from: D.me, dev: D.dev, entries: mine }, C.key) }), count: mine.length, maxUp: Math.max(0, ...mine.filter((e) => !fromTeacher(e)).map((e) => e.up || 0)) };
}
async function classMsg() {
  const cut = addDays(today(), -AIDE_KEEP_DAYS);
  const recent = E.filter((e) => e.d >= cut);
  return JSON.stringify({ lp: 1, k: 'class', cid: C.classId, x: await lock({ config: C, entries: recent, cm: cmSetup(), at: Date.now() }, C.key) });
}

const fileStamp = () => today();
const safeName = (s) => String(s || '').replace(/[^A-Za-z0-9 _-]+/g, '').trim().replace(/\s+/g, '-') || 'phone';

async function shareFile(name, text) {
  const file = new File([text], name, { type: 'application/json' });
  if (navigator.canShare && navigator.canShare({ files: [file] })) {
    try { await navigator.share({ files: [file], title: name }); return 'shared'; }
    catch (e) { if (e && e.name === 'AbortError') return 'cancelled'; }
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(file); a.download = name; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  return 'downloaded';
}

let fileCb = null;
function pickFile(cb) { fileCb = cb; $('filePick').value = ''; $('filePick').click(); }
$('filePick').onchange = async () => {
  const f = $('filePick').files[0]; if (!f || !fileCb) return;
  const cb = fileCb; fileCb = null;
  try { await cb(await f.text()); } catch (e) { console.error(e); alert('That file couldn’t be opened.'); }
};

/* ---------- showing a message as QR codes (cycles if it needs several) ---------- */
let qrTimer = null;
function showCodes(holder, text, label) {
  clearInterval(qrTimer);
  const pieces = toPieces(text);
  let i = 0;
  const draw = () => {
    if (!document.body.contains(holder)) { clearInterval(qrTimer); return; }
    const q = qrcode(0, 'L'); q.addData(pieces[i], 'Byte'); q.make();
    holder.querySelector('.qr').innerHTML = q.createSvgTag({ cellSize: 4, margin: 4, scalable: true });
    holder.querySelector('.count').textContent = pieces.length > 1 ? `${label} · code ${i + 1} of ${pieces.length} (keeps changing)` : label;
    i = (i + 1) % pieces.length;
  };
  draw();
  if (pieces.length > 1) qrTimer = setInterval(draw, 700);
  return pieces.length;
}
const codeBox = () => `<div class="qr-box"><div class="qr" role="img" aria-label="QR code"></div><div class="count"></div></div>`;

/* ---------- camera scanner ---------- */
let scan = null;
async function openScanner(title, onText) {
  const wrap = $('scanWrap'), video = $('scanVideo');
  $('scanTitle').textContent = title;
  $('scanStatus').textContent = 'Point the camera at the code';
  $('scanBar').hidden = true;
  wrap.hidden = false;
  const col = pieceCollector();
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  scan = { stream: null, raf: 0, done: false };
  const finish = (text) => { if (scan.done) return; scan.done = true; closeScanner(); onText(text); };
  const feed = (data) => {
    if (!data) return;
    const r = col.add(data);
    if (r.bad) {
      if (parseMsg(data) || folderLink(data)) { finish(data); return; }
      $('scanStatus').textContent = /folder-data\.html/.test(data) ? 'That label was printed for a Google Sheet. Print a new label from Paracord’s Folder Jobs.' : 'That isn’t a Paracord code';
      return;
    }
    $('scanBar').hidden = r.need < 2;
    $('scanBar').firstElementChild.style.width = Math.round(r.have / r.need * 100) + '%';
    $('scanStatus').textContent = r.need > 1 ? `Got ${r.have} of ${r.need} codes. Keep holding steady…` : 'Got it';
    if (r.done) { if (navigator.vibrate) navigator.vibrate(60); finish(col.text()); }
  };
  scan.feed = feed;
  try {
    scan.stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment', width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false });
    video.srcObject = scan.stream; await video.play();
    let last = 0;
    const loop = (t) => {
      if (!scan || scan.done) return;
      scan.raf = requestAnimationFrame(loop);
      if (t - last < 110 || video.readyState < 2) return;
      last = t;
      const w = Math.min(720, video.videoWidth), h = Math.round(video.videoHeight * (w / video.videoWidth));
      if (!w || !h) return;
      canvas.width = w; canvas.height = h; ctx.drawImage(video, 0, 0, w, h);
      const img = ctx.getImageData(0, 0, w, h);
      const code = jsQR(img.data, w, h, { inversionAttempts: 'dontInvert' });
      if (code && code.data) feed(code.data);
    };
    scan.raf = requestAnimationFrame(loop);
  } catch (e) {
    $('scanStatus').textContent = 'The camera didn’t open. Allow camera access, or use a photo or paste the code.';
  }
}
function closeScanner() {
  if (scan) { cancelAnimationFrame(scan.raf); if (scan.stream) scan.stream.getTracks().forEach((t) => t.stop()); }
  $('scanVideo').srcObject = null; $('scanWrap').hidden = true;
}
$('scanClose').onclick = () => { if (scan) scan.done = true; closeScanner(); };
$('scanPhoto').onchange = async () => {
  const f = $('scanPhoto').files[0]; $('scanPhoto').value = ''; if (!f || !scan) return;
  try {
    const bmp = await createImageBitmap(f);
    const w = Math.min(1600, bmp.width), h = Math.round(bmp.height * (w / bmp.width));
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const x = c.getContext('2d'); x.drawImage(bmp, 0, 0, w, h);
    const code = jsQR(x.getImageData(0, 0, w, h).data, w, h);
    if (code && code.data) scan.feed(code.data); else $('scanStatus').textContent = 'No code found in that photo. Try a closer, sharper photo.';
  } catch { $('scanStatus').textContent = 'That photo couldn’t be read.'; }
};
$('scanPaste').onclick = () => {
  const t = prompt('Paste the code text (the teacher can copy it from their phone):', '');
  if (t && scan) t.trim().split(/\s+(?=LP1~)/).forEach((p) => scan.feed(p.trim()));
};

/* ---------- whatever arrives: file, scan or paste ---------- */
async function receive(text) {
  const fl = folderLink(text);
  if (fl) { if (!C) { alert('Set up or join a classroom first.'); return; } location.href = fl; return; }
  const m = parseMsg(text);
  if (!m) { alert('That isn’t a Paracord file or code.'); return; }
  if (m.k === 'join') return handleJoin(m);
  if (m.k === 'backup') return restoreFromMsg(m);
  if (!C) { alert('Join a classroom first.'); return; }
  if (m.cid !== C.classId) { alert('That came from a different classroom, so it can’t be opened here.'); return; }
  let body;
  try { body = await unlock(m.x, C.key); } catch { alert('That file couldn’t be unlocked. It may be from an older classroom setup.'); return; }
  if (m.k === 'aide') {
    if (!isTeacher()) { alert('That’s an aide’s data. Open it on the teacher’s phone.'); return; }
    const r = await mergeEntries(body.entries);
    E = await entries.all();
    D.receipts = [{ from: body.from || 'Aide', at: Date.now(), added: r.added, updated: r.updated }].concat(D.receipts || []).slice(0, 15);
    await saveD();
    toast(r.added || r.updated ? `✓ ${body.from || 'Aide'}: ${r.added} new${r.updated ? `, ${r.updated} updated` : ''}` : `${body.from || 'Aide'}: nothing new (already have it)`);
    refresh();
    return;
  }
  if (m.k === 'class') {
    if (isTeacher()) { alert('That’s the file you send to aides. Open it on an aide’s phone.'); return; }
    if (!C.v || (body.config.v || 0) >= C.v) C = body.config;
    if (body.cm) cmApply(body.cm);
    await saveC();
    await mergeEntries((body.entries || []).map((e) => ({ ...e, fromT: e.up })));
    E = await entries.all();
    D.gotClassData = body.at || Date.now(); await saveD();
    await prune();
    toast('✓ Updated from ' + (C.teacher || 'the teacher'));
    go('home', {}, true);
    return;
  }
  alert('Paracord doesn’t know what to do with that.');
}

/* ---------- joining as an aide ---------- */
function startJoin() { openScanner('Scan the classroom code', receive); }
async function handleJoin(m) {
  let cfg;
  try { cfg = await unpack(unb64u(m.c)); } catch { alert('That classroom code couldn’t be read. Try again.'); return; }
  if (C && isTeacher()) {
    if (cfg.classId === C.classId) { toast('That’s your own classroom code'); return; }
    alert('This phone is set up as a teacher phone. To join another classroom, erase this one first (More → Erase).'); return;
  }
  if (C && C.classId !== cfg.classId) {
    if (unsentCount() && !confirm(`This phone belongs to ${C.className}, and ${unsentCount()} entries haven’t been sent. Switch to ${cfg.className} anyway? Unsent entries will be lost.`)) return;
    if (!unsentCount() && !confirm(`Switch this phone from ${C.className} to ${cfg.className}?`)) return;
    await entries.clear(); E = []; delete D.me; delete D.sentUp; delete D.gotClassData;
  }
  const isNew = !C || C.classId !== cfg.classId;
  if (!isNew && (cfg.v || 0) < (C.v || 0)) { toast('You already have a newer setup'); return; }
  C = cfg; D.role = 'aide';
  await saveC(); await saveD();
  if (isNew) { D.persist = await askToKeepData(); await saveD(); go('pickName', { first: true }, true); }
  else { toast('✓ Classroom updated'); go('home', {}, true); }
}

SCREENS.pickName = ({ first } = {}) => {
  setTitle(first ? `Joined ${C.className}` : 'Who’s using this phone?');
  const names = (C.staff || []).map((p) => p.name);
  view.innerHTML = `<p class="hint">Who’s using this phone? Entries are marked with this name.</p>
    <div class="pick">${names.map((n) => `<button class="big" data-n="${esc(n)}">${esc(n)}</button>`).join('')}
    <button class="big" data-other="1" style="font-size:1.05rem">My name isn’t here</button></div>`;
  view.onclick = async (e) => {
    const b = e.target.closest('button'); if (!b) return;
    let n = b.dataset.n;
    if (b.dataset.other) { n = (prompt('Your name:', '') || '').trim(); if (!n) return; }
    D.me = n; await saveD();
    toast(`✓ Hi, ${n}`, true);
    go('home', {}, true);
  };
};

/* ---------- teacher: add aides / send them updates ---------- */
SCREENS.shareClass = async ({ after } = {}) => {
  setTitle(after ? 'Add your aides' : 'Aides’ phones');
  view.innerHTML = `
    ${after ? `<div class="msg info"><p>✓ ${esc(C.className)} is set up on this phone.</p><p class="small">Now have each aide open Paracord on their phone, tap <b>I'm an aide</b>, and scan this code.</p></div>` : ''}
    <p class="hint">Aides scan this to join. Scan it again after you change students or behaviors.</p>
    <div id="joinBox">${codeBox()}</div>
    <div class="msg warn"><p class="small">🔒 This code is the key to your classroom. Only show it to your own staff, and don't post or email it.</p></div>
    <div class="h2">Send class data to aides</div>
    <p class="small" style="margin:0 2px 10px">${C.aidesSeeData ? 'A locked file with your setup and the last two weeks of everyone’s entries, so aides can see the class charts.' : 'A locked file with your setup. (Aides can’t see charts. Change that in Settings.)'} AirDrop it, then the aide opens it in Paracord → <b>Get updates</b>.</p>
    <button class="big blue full" id="btnClassFile">Make the file for aides</button>
    ${after ? '<button class="big go full" style="margin-top:12px" id="btnDone">Done</button>' : ''}`;
  showCodes($('joinBox'), await joinMsg(), `Join ${C.className}`);
  $('btnClassFile').onclick = async () => {
    const payload = C.aidesSeeData ? await classMsg()
      : JSON.stringify({ lp: 1, k: 'class', cid: C.classId, x: await lock({ config: C, entries: [], cm: cmSetup(), at: Date.now() }, C.key) });
    const r = await shareFile(`Paracord-${safeName(C.className)}-for-aides-${fileStamp()}.json`, payload);
    if (r === 'downloaded') toast('File saved. Send it to your aides.');
  };
  if (after) $('btnDone').onclick = () => go('home', {}, true);
};

/* ---------- aide: get updates ---------- */
SCREENS.aideUpdate = () => {
  setTitle('Get updates');
  view.innerHTML = `<div class="launch">
    <button class="tile t-teal" data-a="scan"><span class="ico">📷</span><span><span class="t-name">Scan the classroom code</span><span class="t-sub">New students, behaviors or ABC choices</span></span></button>
    <button class="tile t-blue" data-a="file"><span class="ico">📂</span><span><span class="t-name">Open a file from ${esc(C.teacher || 'the teacher')}</span><span class="t-sub">Setup${C.aidesSeeData ? ' plus class data for charts' : ''}</span></span></button>
  </div>
  <p class="small" style="margin-top:14px">Got an AirDropped file? It’s in the Files app (usually Downloads). Tap “Open a file” and pick it.</p>`;
  view.onclick = (e) => { const b = e.target.closest('[data-a]'); if (!b) return; if (b.dataset.a === 'scan') openScanner('Scan the classroom code', receive); else pickFile(receive); };
};

/* ---------- aide: send to teacher ---------- */
SCREENS.send = () => {
  setTitle(`Send to ${C.teacher || 'teacher'}`);
  const mine = E.filter((e) => e.dev === D.dev);
  const unsent = unsentCount();
  view.innerHTML = `
    <div class="msg"><p>${unsent ? `<b>${unsent}</b> new or changed ${unsent === 1 ? 'entry' : 'entries'} to send.` : 'Everything has been sent. ✓'}</p>
      <p class="small">Each send includes everything you logged in the last two weeks, so nothing gets missed. ${esc(C.teacher || 'The teacher')}’s phone skips anything it already has.</p></div>
    <div class="launch">
      <button class="tile t-blue" data-a="file" ${mine.length ? '' : 'disabled'}><span class="ico">📤</span><span><span class="t-name">Send a file</span><span class="t-sub">AirDrop it to ${esc(C.teacher || 'the teacher')} (works without internet)</span></span></button>
      <button class="tile t-teal" data-a="codes" ${mine.length ? '' : 'disabled'}><span class="ico">🔳</span><span><span class="t-name">Show codes</span><span class="t-sub">${esc(C.teacher || 'The teacher')} scans your screen</span></span></button>
    </div>
    <div id="codeArea"></div>`;
  view.onclick = async (e) => {
    const b = e.target.closest('[data-a]'); if (!b || b.disabled) return;
    const msg = await aideMsg();
    if (b.dataset.a === 'file') {
      const r = await shareFile(`Paracord-from-${safeName(D.me)}-${fileStamp()}.json`, msg.text);
      if (r !== 'cancelled') { D.sentUp = Math.max(D.sentUp || 0, msg.maxUp); D.lastSent = Date.now(); await saveD(); paintChips(); toast(r === 'shared' ? '✓ Sent' : 'File saved. Send it to the teacher.'); refresh(); }
    } else {
      const area = $('codeArea');
      area.innerHTML = `<div class="h2">${esc(C.teacher || 'Teacher')}: tap “Get aides’ data” → “Scan an aide’s phone”</div><div id="sendBox">${codeBox()}</div>
        <button class="big go full" id="btnGotIt">${esc(C.teacher || 'Teacher')} got it</button>`;
      const n = showCodes($('sendBox'), msg.text, `From ${D.me}`);
      if (n > 10) area.insertAdjacentHTML('afterbegin', '<div class="msg warn"><p class="small">That’s a lot of codes. Sending a file is faster.</p></div>');
      $('btnGotIt').onclick = async () => { D.sentUp = Math.max(D.sentUp || 0, msg.maxUp); D.lastSent = Date.now(); await saveD(); await prune(); paintChips(); toast('✓ Sent'); go('home', {}, true); };
      area.scrollIntoView({ behavior: 'smooth' });
    }
  };
};

/* ---------- teacher: receive from aides ---------- */
SCREENS.receive = () => {
  setTitle('Get aides’ data');
  const rec = D.receipts || [];
  view.innerHTML = `<div class="launch">
    <button class="tile t-blue" data-a="file"><span class="ico">📂</span><span><span class="t-name">Open a file</span><span class="t-sub">An aide AirDropped it (it’s in Files → Downloads)</span></span></button>
    <button class="tile t-teal" data-a="scan"><span class="ico">📷</span><span><span class="t-name">Scan an aide’s phone</span><span class="t-sub">They tap Send → Show codes</span></span></button>
  </div>
  <div class="h2">Recently received</div>
  ${rec.length ? `<div class="d-card">${rec.map((r) => `<div class="ent"><span class="tw">${new Date(r.at).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}<br>${new Date(r.at).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}</span>
    <span class="what">${esc(r.from)}<small>${r.added} new${r.updated ? `, ${r.updated} updated` : ''}</small></span></div>`).join('')}</div>` : '<p class="small">Nothing yet.</p>'}`;
  view.onclick = (e) => { const b = e.target.closest('[data-a]'); if (!b) return; if (b.dataset.a === 'scan') openScanner('Scan the aide’s phone', receive); else pickFile(receive); };
};

/* ---------- backup ---------- */
SCREENS.backup = async () => {
  if (!(await pinOk())) { hist.pop(); go('home', {}, true); return; }
  setTitle('Backup');
  view.innerHTML = `<div class="msg"><p>${D.lastBackup ? `Last backup: <b>${new Date(D.lastBackup).toLocaleString()}</b>` : 'No backup yet.'}</p>
    <p class="small">The backup is one file with your setup and all ${live().length} entries. Save it somewhere your district approves for student records (like your district Google Drive or OneDrive). It isn’t locked, so it opens even if this phone is lost.</p></div>
    <div class="stack"><button class="big go" id="btnBackup">Make a backup file</button>
    <button class="big" id="btnRestore">Restore from a backup</button></div>`;
  $('btnBackup').onclick = async () => {
    const cmdb = lsGet(CM_KEY); if (cmdb && cmdb.settings) cmdb.settings = Object.assign({}, cmdb.settings, { gsKey: '' });
    const text = JSON.stringify({ lp: 1, k: 'backup', at: Date.now(), config: C, entries: E, cm: cmdb, ls: localBackup() });
    const r = await shareFile(`Paracord-${safeName(C.className)}-backup-${fileStamp()}.json`, text);
    if (r !== 'cancelled') { D.lastBackup = Date.now(); await saveD(); toast('✓ Backup made'); refresh(); }
  };
  $('btnRestore').onclick = () => pickFile(restoreFile);
};
async function restoreFile(text) { const m = parseMsg(text); if (!m || m.k !== 'backup') { alert('That isn’t a Paracord backup file.'); return; } return restoreFromMsg(m); }
async function restoreFromMsg(m) {
  if (C && !isTeacher()) { alert('Backups go on the teacher’s phone.'); return; }
  if (C && C.classId !== m.config.classId && !confirm(`This replaces ${C.className} on this phone with ${m.config.className}. Continue?`)) return;
  if (C && C.classId !== m.config.classId) { await entries.clear(); }
  if (!C || C.classId !== m.config.classId || (m.config.v || 0) >= (C.v || 0)) C = m.config;
  if (m.cm && m.cm.students) { const have = lsGet(CM_KEY); const keepKey = have && have.settings && have.settings.gsKey; if (keepKey) m.cm.settings.gsKey = keepKey; lsSet(CM_KEY, m.cm); }
  localRestore(m.ls);
  const r = await mergeEntries(m.entries);
  E = await entries.all();
  D.role = 'teacher'; D.me = D.me || C.teacher; D.lastBackup = m.at || Date.now();
  await saveC(); await saveD();
  D.persist = await askToKeepData(); await saveD();
  toast(`✓ Restored ${C.className} (${r.added + r.updated} entries)`);
  go('home', {}, true);
}

/* ---------- aide phones only keep about two weeks ---------- */
async function prune() {
  if (!C || isTeacher()) return;
  const cut = addDays(today(), -AIDE_KEEP_DAYS);
  const old = E.filter((e) => e.d < cut && !isUnsent(e));
  clearOldSessions(cut, old);
  if (old.length) { await entries.delMany(old.map((e) => e.id)); E = await entries.all(); }
}
// Card Match and Cardmaker keep their own copy of each session. Clear those with the entries.
// Anything not sent yet stays. Card sets, groups and mastered targets stay too.
function clearOldSessions(cut, old) {
  const going = new Set(old.map((e) => e.id));
  const staying = new Set(E.filter((e) => !going.has(e.id)).map((e) => e.id));
  const cm = lsGet(CM_KEY);
  if (cm && cm.students) {
    let changed = false;
    for (const st of Object.values(cm.students)) {
      const keep = (st.history || []).filter((h) => !h.px || staying.has(h.px) || today(new Date(h.at)) >= cut);
      if (keep.length !== (st.history || []).length) { st.history = keep; changed = true; }
    }
    if (changed) lsSet(CM_KEY, cm);
  }
  const cards = lsGet(CARDS_KEY);
  if (cards && Array.isArray(cards.sessions)) {
    const keep = cards.sessions.filter((s) => !going.has('cards-' + s.id));
    if (keep.length !== cards.sessions.length) lsSet(CARDS_KEY, Object.assign({}, cards, { sessions: keep }));
  }
}

/* ============================================================
   DATA
   ============================================================ */
let dataSel = { s: null, range: 20 };
SCREENS.data = async () => {
  if (isTeacher() && !(await pinOk())) { hist.pop(); go('home', {}, true); return; }
  setTitle(isTeacher() ? 'Data' : 'Class data');
  if (!dataSel.s || !student(dataSel.s)) dataSel.s = C.students[0] && C.students[0].id;
  const paint = () => {
    view.innerHTML = renderData(C, live(), { sid: dataSel.s, range: dataSel.range, teacher: isTeacher(), asOf: isTeacher() ? null : D.gotClassData });
  };
  view.onclick = async (e) => {
    const b = e.target.closest('button'); if (!b) return;
    const d = b.dataset;
    if (d.s) { dataSel.s = d.s; paint(); }
    else if (d.range) { dataSel.range = +d.range; paint(); }
    else if (d.del) {
      const en = E.find((x) => x.id === d.del); if (!en) return;
      if (!confirm(`Delete this entry for ${en.sn} (${en.d} ${en.t})?`)) return;
      en.del = true; en.up = Date.now(); await entries.put(en); toast('Deleted'); const y = scrollY; paint(); scrollTo(0, y);
    } else if (d.csv) {
      const text = d.csv === 'abc' ? abcCsvFor(C, live()) : d.csv === 'cm' ? cmCsvFor(C, live()) : d.csv === 'work' ? workCsvFor(C, live()) : csvFor(C, live());
      const name = `Paracord-${safeName(C.className)}-${d.csv === 'abc' ? 'ABC' : d.csv === 'cm' ? 'Card-Match' : d.csv === 'work' ? 'Cardmaker-folders' : 'behavior'}-${fileStamp()}.csv`;
      const file = new File([text], name, { type: 'text/csv' });
      if (navigator.canShare && navigator.canShare({ files: [file] })) { try { await navigator.share({ files: [file] }); return; } catch (err) { if (err.name === 'AbortError') return; } }
      const a = document.createElement('a'); a.href = URL.createObjectURL(file); a.download = name; document.body.appendChild(a); a.click(); a.remove();
    } else if (d.print) window.print();
  };
  paint();
};

boot();
