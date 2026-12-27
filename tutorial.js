/* Paracord practice: short hands-on lessons with a pretend student (Z.Z.).
   This file never opens the phone's storage, so nothing done here can become real data. */
import { esc, today, addDays } from './core.js';
import { renderData } from './data.js';

const LESSONS = {
  log: { icon: '➕', name: 'Log a behavior', sub: 'Tap a student, count it, submit', color: 't-red' },
  send: { icon: '📤', name: 'Send your data', sub: 'Get it to the teacher’s phone', color: 't-blue' },
  receive: { icon: '📥', name: 'Get aides’ data', sub: 'Bring it onto your phone', color: 't-blue' },
  charts: { icon: '📈', name: 'Read a chart', sub: 'Is it going up or down?', color: 't-black' },
  backup: { icon: '💾', name: 'Make a backup', sub: 'Keep your data safe', color: 't-teal' },
};
export const lessonsFor = (role) => (role === 'teacher' ? ['log', 'receive', 'charts', 'backup'] : ['log', 'send']);

export function practiceList(role, done) {
  const ids = lessonsFor(role);
  return `<div class="msg info"><p>Practice with a pretend student named Z.Z.</p><p class="small">Nothing here is saved or sent. Each one takes about a minute.</p></div>
    <div class="launch">${ids.map((id) => { const l = LESSONS[id]; return `<button class="tile ${l.color}" data-lesson="${id}"><span class="ico">${l.icon}</span><span><span class="t-name">${l.name}</span><span class="t-sub">${l.sub}</span></span>${done[id] ? '<span class="badge">✓ Done</span>' : ''}</button>`; }).join('')}</div>`;
}

const tile = (color, icon, name, sub, key, badge) => `<button class="tile ${color}" data-a="${key}"><span class="ico">${icon}</span><span><span class="t-name">${name}</span><span class="t-sub">${sub}</span></span>${badge ? `<span class="badge">${badge}</span>` : ''}</button>`;
const opts = (list) => `<div class="opts">${list.map((o) => `<button class="opt" data-a="${esc(o)}">${esc(o)}</button>`).join('')}</div>`;
const sheet = (q, list) => `<div class="sheet practice-sheet"><div class="q">${q}</div>${opts(list)}</div>`;

// the real Data page's chart card, drawn from made-up numbers that go down over four weeks
function pretendChart() {
  const C = { students: [{ id: 'z', init: 'Z.Z.', color: '#6A1B9A' }], behaviors: [{ id: 'b', name: 'Aggression' }] };
  const days = []; let d = today();
  while (days.length < 20) { if (![0, 6].includes(new Date(d + 'T12:00:00').getDay())) days.unshift(d); d = addDays(d, -1); }
  const counts = [6, 5, 7, 5, 6, 5, 6, 4, 5, 5, 4, 3, 4, 3, 2, 3, 2, 1, 2, 1];
  const list = days.map((day, i) => ({ id: 'p' + i, s: 'z', sn: 'Z.Z.', d: day, t: '10:00', items: [{ b: 'b', bn: 'Aggression', n: counts[i] }] }));
  const box = document.createElement('div');
  box.innerHTML = renderData(C, list, { sid: 'z', range: 20, teacher: false, asOf: null });
  const card = box.querySelector('.d-card');
  const sub = card.querySelector('.d-sub'); sub.textContent = sub.textContent.split(' · ')[0]; // they work out the trend themselves
  return card.outerHTML;
}

/* A step: say = what to do, html = the pretend screen, tap(key) = '' when right, or a hint. */
function stepsFor(id, { teacher, abcOn }) {
  const T = esc(teacher || 'the teacher');
  if (id === 'log') {
    const steps = [
      { say: 'Z.Z. just hit someone <b>two times</b>. First, tap the student.', html: () => '<div class="grid"><button class="student" style="background:#6A1B9A" data-a="z">Z.Z.</button><button class="student" style="background:#00796B" data-a="y">Y.Y.</button></div>',
        tap: (k) => (k === 'z' ? '' : 'That’s Y.Y. Tap <b>Z.Z.</b>') },
      { count: true, say: 'Tap <b>+</b> next to Aggression once for each hit. Then tap <b>Submit</b>.' },
    ];
    if (abcOn) steps.push(
      { say: 'You had just told Z.Z. to <b>clean up</b>. What happened right before?', html: () => sheet('What happened right before?', ['Demand or instruction given', 'Told no or denied access', 'Waiting or unstructured time', 'Nothing observed']),
        tap: (k) => (k === 'Demand or instruction given' ? '' : 'Look again. You told Z.Z. to clean up, so that’s a <b>demand or instruction</b>.') },
      { say: 'Afterward, you gave Z.Z. a <b>break</b>. What happened right after?', html: () => sheet('What happened right after?', ['Verbal redirect or reminder', 'Break given', 'Planned ignoring', 'Nothing or no response']),
        tap: (k) => (k === 'Break given' ? '' : 'Look again. Z.Z. got a <b>break</b>.') });
    return { steps, end: ['You logged your first behavior.', `<li>Tapped + too many times? Tap <b>−</b>.</li><li>Logging it late? Change the time next to <b>When</b>.</li>${abcOn ? '<li>In a hurry? You can tap <b>Skip ABC</b>.</li>' : ''}`] };
  }
  if (id === 'send') return {
    steps: [
      { say: 'It’s the end of the day, and you have <b>3</b> entries to send. Tap <b>Send</b>.', html: () => `<div class="launch">${tile('t-red', '➕', 'Log a behavior', 'Count it with + and −', 'log')}${tile('t-blue', '📤', `Send to ${T}`, 'AirDrop a file or show a code', 'send', '3')}</div>`,
        tap: (k) => (k === 'send' ? '' : 'That one is for logging. Tap the blue <b>Send</b> button.') },
      { say: 'There are two ways to send. Pick either one.', html: () => `<div class="launch">${tile('t-blue', '📤', 'Send a file', `AirDrop it to ${T}`, 'file')}${tile('t-teal', '🔳', 'Show codes', `${T} scans your screen`, 'codes')}</div>`, tap: () => '' },
    ],
    end: ['That’s how you send it.', `<li><b>Send a file</b> opens AirDrop. Pick ${T}’s phone.</li><li><b>Show codes</b> puts codes on your screen for ${T} to scan. Tap <b>got it</b> only after ${T}’s phone says it worked.</li><li>Sending twice is fine. It never counts twice.</li>`] };
  if (id === 'receive') return {
    steps: [
      { say: 'An aide just AirDropped you a file. Tap <b>Get aides’ data</b>.', html: () => `<div class="launch">${tile('t-blue', '📥', 'Get aides’ data', 'Open a file or scan an aide’s phone', 'get')}${tile('t-black', '📈', 'Data', 'Charts, ABC, export', 'data')}</div>`,
        tap: (k) => (k === 'get' ? '' : 'Data shows what you already have. Tap <b>Get aides’ data</b> to bring in more.') },
      { say: 'It came as a <b>file</b>. Which one do you tap?', html: () => `<div class="launch">${tile('t-blue', '📂', 'Open a file', 'An aide AirDropped it', 'file')}${tile('t-teal', '📷', 'Scan an aide’s phone', 'They tap Send → Show codes', 'scan')}</div>`,
        tap: (k) => (k === 'file' ? '' : 'Scanning is for when the aide shows codes on their screen. This time, tap <b>Open a file</b>.') },
    ],
    end: ['Their entries would now be on your phone.', '<li>AirDropped files are in the <b>Files</b> app, usually in <b>Downloads</b>.</li><li>Open aides’ files at least every two weeks. Their phones clear old data after that.</li><li>Opening the same file twice never counts it twice.</li>'] };
  if (id === 'charts') return {
    steps: [{ say: 'Each bar is one school day. What is Z.Z.’s aggression doing?', html: () => `${pretendChart()}<div class="pick">${['Going up', 'About the same', 'Going down'].map((o) => `<button class="big" style="min-height:58px;font-size:1.15rem" data-a="${o}">${o}</button>`).join('')}</div>`,
      tap: (k) => (k === 'Going down' ? '' : 'Compare the bars on the left with the bars on the right. Which side is <b>shorter</b>?') }],
    end: ['Right, it’s going down.', '<li>Paracord labels it for you: ↑ going up, ↓ going down, or → about the same.</li><li>“Too early for a trend” means there are fewer than 10 school days of data.</li><li>Weekends and days when nobody logged anything are skipped.</li>'] };
  return {
    steps: [
      { say: 'Your data is <b>only on this phone</b>, so back it up every week. Backup is under <b>More</b>.', html: () => `<div class="launch">${tile('t-black', '📈', 'Data', 'Charts, ABC, export', 'data')}${tile('t-white', '⚙️', 'More', 'Settings, backup, help', 'more')}</div>`, tap: (k) => (k === 'more' ? '' : 'Not that one. Tap <b>More</b>.') },
      { say: 'Now tap <b>Backup</b>.', html: () => `<div class="launch">${tile('t-white', '🛠️', 'Classroom settings', 'Students, staff, behaviors, ABC, PIN', 'set')}${tile('t-white', '💾', 'Backup', 'Not backed up yet', 'backup')}</div>`, tap: (k) => (k === 'backup' ? '' : 'That’s for changing students and behaviors. Tap <b>Backup</b>.') },
      { say: 'Tap the green button to make the file.', html: () => '<div class="stack"><button class="big go" data-a="make">Make a backup file</button><button class="big" data-a="restore">Restore from a backup</button></div>', tap: (k) => (k === 'make' ? '' : 'Restore is for moving to a new phone. Tap <b>Make a backup file</b>.') },
    ],
    end: ['That’s a backup.', '<li>This was practice, so <b>no file was made</b>. Make a real one from More → Backup.</li><li>Save it where your district allows student records.</li><li>The backup file isn’t locked, so don’t email or post it.</li>'] };
}

/* ui: { view, footer, setTitle }  on: { finished(id), next(id), exit() } */
export function runLesson(id, info, ui, on) {
  const { view, footer } = ui;
  const { steps, end } = stepsFor(id, info);
  const ids = lessonsFor(info.role), nextId = ids[ids.indexOf(id) + 1];
  let at = 0, n = { a: 0, r: 0 };
  ui.setTitle(LESSONS[id].name);
  const coach = (html, warn) => `<div class="msg ${warn ? 'warn' : 'info'}" role="status" aria-live="polite"><p class="small" style="color:inherit">🎓 Practice · Step ${at + 1} of ${steps.length}</p><p>${html}</p></div>`;

  const paintCount = () => {
    const hint = n.r ? 'Z.Z. didn’t refuse a task. Tap <b>−</b> to take that off.' : n.a > 2 ? 'That’s too many. Tap <b>−</b> until it says 2.' : n.a === 2 ? 'That’s 2. Now tap <b>Submit</b>.' : n.a === 1 ? 'That’s 1. Tap <b>+</b> again for the second hit.' : steps[at].say;
    const row = (k, name) => `<div class="row ${n[k] ? 'has' : ''}"><button class="pm minus" data-m="${k}" aria-label="Minus ${name}" ${n[k] ? '' : 'disabled'}>−</button><div class="mid"><span class="name">${name}</span><span class="val">${n[k]}</span></div><button class="pm plus" data-p="${k}" aria-label="Add one: ${name}">+</button></div>`;
    view.innerHTML = `${coach(hint, n.r || n.a > 2)}<div class="rows">${row('a', 'Aggression')}${row('r', 'Task refusal')}</div>`;
    footer.hidden = false;
    footer.innerHTML = `<button class="big go full" id="btnPractice" ${n.a === 2 && !n.r ? '' : 'disabled'}>Submit</button>`;
    footer.querySelector('button').onclick = advance;
  };
  const paint = (hint) => {
    footer.hidden = true; footer.innerHTML = '';
    if (at >= steps.length) return paintEnd();
    if (steps[at].count) return paintCount();
    view.innerHTML = coach(hint || steps[at].say, !!hint) + steps[at].html();
  };
  const advance = () => { at++; window.scrollTo(0, 0); paint(); };
  const paintEnd = () => {
    on.finished(id);
    view.innerHTML = `<div class="msg"><p style="font-size:1.4rem;font-weight:900">✓ ${end[0]}</p><ul class="tips">${end[1]}</ul></div><p class="hint">This was practice. Nothing was saved or sent.</p>`;
    footer.hidden = false;
    footer.innerHTML = nextId ? `<div class="actions"><button class="big" data-x="exit">Stop here</button><button class="big go" data-x="next">Next: ${LESSONS[nextId].name}</button></div>` : '<button class="big go full" data-x="exit">Start using Paracord</button>';
    footer.querySelectorAll('[data-x]').forEach((b) => { b.onclick = () => (b.dataset.x === 'next' ? on.next(nextId) : on.exit()); });
  };
  view.onclick = (e) => {
    const b = e.target.closest('button'); if (!b || at >= steps.length) return;
    const d = b.dataset;
    if (steps[at].count) { if (d.p) n[d.p]++; else if (d.m) n[d.m]--; else return; return paintCount(); }
    if (!d.a) return;
    const hint = steps[at].tap(d.a);
    if (hint) paint(hint); else advance();
  };
  paint();
}
