// Saves Take Data and Group Data sessions into Paracord on this phone.
// Paracord's Send button moves them to the teacher, and Paracord's Data page charts them.
// Same functions as Cardmaker's Parachute link, so Take Data and Group Data work unchanged.

const lsGet = (k) => { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch { return null; } };
const me = () => lsGet('paracord:me') || {};
const cls = () => lsGet('paracord:class') || {};
const roster = () => lsGet('paracord:roster') || [];
const norm = (s) => String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '');

let listeners = [];
let lastError = '';

function db() {
  return new Promise((ok, bad) => {
    const r = indexedDB.open('paracord', 1);
    r.onupgradeneeded = () => { const d = r.result; if (!d.objectStoreNames.contains('kv')) d.createObjectStore('kv'); if (!d.objectStoreNames.contains('entries')) d.createObjectStore('entries', { keyPath: 'id' }); };
    r.onsuccess = () => ok(r.result); r.onerror = () => bad(r.error);
  });
}
async function put(entry) {
  const d = await db();
  await new Promise((ok, bad) => { const t = d.transaction('entries', 'readwrite'); t.objectStore('entries').put(entry); t.oncomplete = ok; t.onerror = () => bad(t.error); });
}

function tell() {
  const set = !!me().dev;
  const text = !set ? 'Paracord isn’t set up on this device, so sessions stay in Cardmaker only'
    : lastError ? '⚠ Couldn’t save to Paracord: ' + lastError
    : '✓ Saved in Paracord' + (me().role === 'aide' ? ' · send it with Paracord → Send' : '');
  listeners.forEach((fn) => fn(text, !!lastError || !set, false));
}
export function onLinkStatus(fn) { listeners = [fn]; tell(); }

// Paracord has no link to set up; these keep Take Data's code happy
export const getLink = () => ({ url: '', key: '' });
export const isLinked = () => true;
export const validLinkUrl = () => false;
export function setLink() {}

const BY_KEY = 'paracord:cardmaker-by';
export function getBy() { try { return localStorage.getItem(BY_KEY) || me().me || ''; } catch { return me().me || ''; } }
export function setBy(name) { try { localStorage.setItem(BY_KEY, name); } catch {} }

export async function loadParachuteNames() { return { students: parachuteStudents(), staff: parachuteStaff() }; }
export const parachuteStudents = () => roster().map((r) => r.init);
export const parachuteStaff = () => [...new Set([cls().teacher, ...(cls().staff || [])].filter(Boolean))];

// session: a Take Data session from live-data.js
export function queueSession(session, arraySize) {
  if (!session || !session.id || !session.student) return;
  const m = me(); if (!m.dev) { tell(); return; }
  const st = roster().find((r) => norm(r.init) === norm(session.student));
  const at = session.createdAt || session.updatedAt || Date.now();
  const d = new Date(session.updatedAt || at), pad = (n) => String(n).padStart(2, '0');
  const rows = (session.rows || []).map((r) => ({ target: r.target, trials: r.trials || [], picked: r.picked || [] }));
  const any = rows.some((r) => r.trials.some(Boolean));
  const entry = {
    id: 'cards-' + session.id, kind: 'cards', s: st ? st.id : '', sn: st ? st.init : String(session.student).trim(),
    d: session.date || `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`, t: `${pad(d.getHours())}:${pad(d.getMinutes())}`,
    items: [], cards: { program: session.relationshipLabel || 'Cards', arraySize: Number(session.arraySize || arraySize) || '', rows },
    by: getBy(), dev: m.dev, at, up: Date.now(),
  };
  if (!any) entry.del = true; // cleared in Cardmaker = removed in Paracord too
  put(entry).then(() => { lastError = ''; tell(); }, (e) => { lastError = (e && e.message) || 'error'; tell(); });
}
