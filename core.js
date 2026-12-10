/* Paracord core: storage on this device, the class key, and the transfer format.
   Everything lives in this browser (IndexedDB). Nothing is sent to a server. */

const DB_NAME = 'paracord';
const DB_VER = 1;
let dbp = null;

function db() {
  if (!dbp) {
    dbp = new Promise((resolve, reject) => {
      const r = indexedDB.open(DB_NAME, DB_VER);
      r.onupgradeneeded = () => {
        const d = r.result;
        if (!d.objectStoreNames.contains('kv')) d.createObjectStore('kv');
        if (!d.objectStoreNames.contains('entries')) d.createObjectStore('entries', { keyPath: 'id' });
      };
      r.onsuccess = () => resolve(r.result);
      r.onerror = () => reject(r.error);
    });
  }
  return dbp;
}

function tx(store, mode, fn) {
  return db().then((d) => new Promise((resolve, reject) => {
    const t = d.transaction(store, mode);
    const s = t.objectStore(store);
    const done = new Promise((ok, bad) => { t.oncomplete = ok; t.onerror = () => bad(t.error); t.onabort = () => bad(t.error); });
    Promise.all([fn(s), done]).then(([v]) => resolve(v), reject);
  }));
}
const req = (r) => new Promise((resolve, reject) => { r.onsuccess = () => resolve(r.result); r.onerror = () => reject(r.error); });

export const kv = {
  get: (k) => tx('kv', 'readonly', (s) => req(s.get(k))),
  set: (k, v) => tx('kv', 'readwrite', (s) => { s.put(v, k); }),
  del: (k) => tx('kv', 'readwrite', (s) => { s.delete(k); }),
};

export const entries = {
  all: () => tx('entries', 'readonly', (s) => req(s.getAll())),
  put: (e) => tx('entries', 'readwrite', (s) => { s.put(e); }),
  putMany: (list) => tx('entries', 'readwrite', (s) => { list.forEach((e) => s.put(e)); }),
  delMany: (ids) => tx('entries', 'readwrite', (s) => { ids.forEach((id) => s.delete(id)); }),
  clear: () => tx('entries', 'readwrite', (s) => { s.clear(); }),
};

// Merge incoming entries: newest edit wins, so sending twice never doubles anything.
export async function mergeEntries(incoming) {
  const mine = new Map((await entries.all()).map((e) => [e.id, e]));
  const changed = [];
  let added = 0, updated = 0;
  for (const e of incoming || []) {
    if (!e || !e.id) continue;
    const have = mine.get(e.id);
    if (!have) { changed.push(e); if (!e.del) added++; }
    else if ((e.up || 0) > (have.up || 0)) { changed.push(e); updated++; }
  }
  if (changed.length) await entries.putMany(changed);
  return { added, updated };
}

export async function askToKeepData() {
  try { if (navigator.storage && navigator.storage.persist) return await navigator.storage.persist(); } catch {}
  return false;
}

/* ---------- small helpers ---------- */
export const uid = (n = 12) => {
  const a = new Uint8Array(n); crypto.getRandomValues(a);
  return Array.from(a, (b) => 'abcdefghijkmnpqrstuvwxyz23456789'[b % 32]).join('');
};
const pad = (n) => String(n).padStart(2, '0');
export const today = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const nowTime = (d = new Date()) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;
export const addDays = (iso, n) => { const d = new Date(iso + 'T12:00:00'); d.setDate(d.getDate() + n); return today(d); };
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/* ---------- bytes, compression, base64url ---------- */
const enc = new TextEncoder(), dec = new TextDecoder();
export function b64u(bytes) {
  let s = ''; const b = new Uint8Array(bytes);
  for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode.apply(null, b.subarray(i, i + 0x8000));
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
export function unb64u(str) {
  const s = atob(String(str).replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((str.length + 3) % 4));
  const out = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}
async function pipe(bytes, stream) {
  const s = new Blob([bytes]).stream().pipeThrough(stream);
  return new Uint8Array(await new Response(s).arrayBuffer());
}
const canZip = typeof CompressionStream === 'function';
// first byte: 1 = deflated, 0 = plain (older browsers)
export async function pack(obj) {
  const raw = enc.encode(JSON.stringify(obj));
  if (canZip) { try { const z = await pipe(raw, new CompressionStream('deflate-raw')); return concat([1], z); } catch {} }
  return concat([0], raw);
}
export async function unpack(bytes) {
  const b = new Uint8Array(bytes);
  const body = b.subarray(1);
  const raw = b[0] === 1 ? await pipe(body, new DecompressionStream('deflate-raw')) : body;
  return JSON.parse(dec.decode(raw));
}
function concat(a, b) { const o = new Uint8Array(a.length + b.length); o.set(a); o.set(b, a.length); return o; }

/* ---------- the class key: everything passed between phones is locked with it ---------- */
export function newClassKey() { const k = new Uint8Array(32); crypto.getRandomValues(k); return b64u(k); }
const keyCache = new Map();
async function cryptoKey(k64) {
  if (!keyCache.has(k64)) keyCache.set(k64, await crypto.subtle.importKey('raw', unb64u(k64), 'AES-GCM', false, ['encrypt', 'decrypt']));
  return keyCache.get(k64);
}
export async function lock(obj, k64) {
  const iv = new Uint8Array(12); crypto.getRandomValues(iv);
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await cryptoKey(k64), await pack(obj)));
  return b64u(concat(iv, ct));
}
export async function unlock(str, k64) {
  const b = unb64u(str);
  const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b.subarray(0, 12) }, await cryptoKey(k64), b.subarray(12));
  return unpack(new Uint8Array(pt));
}

export async function sha(text) {
  const h = await crypto.subtle.digest('SHA-256', enc.encode(text));
  return b64u(new Uint8Array(h));
}

/* ---------- QR transfer: one message split into numbered pieces ----------
   Piece text: LP1~<msg id>~<piece #>~<count>~<data> */
export const PIECE = 400;
export function toPieces(text) {
  const id = uid(4), n = Math.max(1, Math.ceil(text.length / PIECE));
  return Array.from({ length: n }, (_, i) => `LP1~${id}~${i + 1}~${n}~${text.slice(i * PIECE, (i + 1) * PIECE)}`);
}
export function pieceCollector() {
  let id = null, n = 0; const got = new Map();
  return {
    add(text) {
      const m = /^LP1~(\w+)~(\d+)~(\d+)~(.*)$/s.exec(String(text || '').trim());
      if (!m) return { bad: true };
      if (m[1] !== id) { id = m[1]; n = +m[3]; got.clear(); }
      got.set(+m[2], m[4]);
      return { have: got.size, need: n, done: got.size === n };
    },
    text() { return Array.from({ length: n }, (_, i) => got.get(i + 1)).join(''); },
  };
}
