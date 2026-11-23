/* Lark — core: helpers, saved state, the document store, router, sheets, toasts, screen wake lock */
'use strict';

const APP_VERSION = '1.1.0';
const STORE_KEY = 'lark:v1';

/* ---------- small helpers ---------- */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n));
const sum = a => a.reduce((t, n) => t + n, 0);
const avg = a => (a.length ? sum(a) / a.length : null);
const own = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
const dict = () => Object.create(null);
const fmtInt = n => Math.round(n).toLocaleString('en-AU');
const plural = (n, one, many) => `${fmtInt(n)} ${Math.round(n) === 1 ? one : many || one + 's'}`;
// 719,400 -> "719k", 1,234 -> "1.2k"
const fmtK = n => (n >= 1e6 ? `${(n / 1e6).toFixed(n >= 1e7 ? 0 : 1)}m` : n >= 1e4 ? `${Math.round(n / 1e3)}k` : n >= 1e3 ? `${(n / 1e3).toFixed(1)}k` : String(Math.round(n)));
const icon = (id, cls) => `<svg class="ico${cls ? ' ' + cls : ''}" viewBox="0 0 24 24" aria-hidden="true"><use href="#i-${id}"/></svg>`;
const sleep = ms => new Promise(r => setTimeout(r, ms));
const reduceMotion = () => !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);
const IOS = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const STANDALONE = () => !!((window.matchMedia && matchMedia('(display-mode: standalone)').matches) || navigator.standalone);
const hashStr = s => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; };

/* ---------- dates: a reading day starts at 4 am (changeable) ---------- */
const pad = n => String(n).padStart(2, '0');
const dkey = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const fromKey = k => { const [y, m, d] = k.split('-').map(Number); return new Date(y, m - 1, d); };
const addDays = (k, n) => { const d = fromKey(k); d.setDate(d.getDate() + n); return dkey(d); };
const isKey = k => typeof k === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(k);
const dayKey = ts => dkey(new Date(ts - (S.prefs.dayStart || 0) * 3600e3));
const todayKey = () => dayKey(Date.now());
const WD = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const MON_LONG = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const fmtDay = k => { const d = fromKey(k); return `${WD[d.getDay()]} ${d.getDate()} ${MON[d.getMonth()]}${d.getFullYear() !== new Date().getFullYear() ? ' ' + d.getFullYear() : ''}`; };
const fmtDate = ts => { const d = new Date(ts); return `${d.getDate()} ${MON[d.getMonth()]}${d.getFullYear() !== new Date().getFullYear() ? ' ' + d.getFullYear() : ''}`; };
function relDay(k) {
  const t = todayKey();
  return k === t ? 'Today' : k === addDays(t, -1) ? 'Yesterday' : fmtDay(k);
}
// Minutes as "under a minute", "12 min" or "2 h 5 min".
function fmtDur(ms) {
  const m = Math.round(ms / 60000);
  if (ms < 45000) return 'under a minute';
  if (m < 60) return `${Math.max(1, m)} min`;
  const h = Math.floor(m / 60), r = m % 60;
  return r ? `${h} h ${r} min` : `${h} h`;
}
const fmtHours = ms => (ms < 3600e3 ? `${Math.max(0, Math.round(ms / 60000))}m` : `${Math.floor(ms / 3600e3)}h`);
function ago(ts) {
  const m = Math.round((Date.now() - ts) / 60000);
  if (m < 1) return 'just now';
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} h ago`;
  const d = Math.round(h / 24);
  return d < 7 ? `${d} day${d === 1 ? '' : 's'} ago` : fmtDate(ts);
}

/* ---------- saved state (settings, library list, progress, highlights). Book text lives in IndexedDB. ---------- */
const THEMES = ['auto', 'night', 'paper', 'sepia'];
const FONTS = ['serif', 'sans', 'rounded', 'mono'];
const FOCUS = ['red', 'coral', 'gold', 'blue', 'none'];
const PAUSES = ['off', 'short', 'normal', 'long'];
const SOURCES = ['paste', 'scan', 'article', 'pdf', 'epub', 'txt', 'html', 'wiki', 'classic', 'highlights'];
const ID_RE = /^[a-z0-9_-]{1,40}$/i;
function freshState() {
  return {
    v: 1, created: Date.now(), onboarded: false,
    prefs: {
      theme: 'auto', font: 'serif', size: 1, weight: 'regular', focus: 'red', guides: true, context: true,
      wpm: 300, pauses: 'normal', slowStart: true, voiceOn: true, voiceURI: '', allLangs: false, novelty: false,
      goal: 1000, dayStart: 4, remind: '20:00',
    },
    lib: [], days: dict(), hl: [], cal: dict(), recent: [], hide: {}, savedAt: 0,
  };
}
const obj = x => (x && typeof x === 'object' && !Array.isArray(x) ? x : {});
const arr = x => (Array.isArray(x) ? x : []);
const str = (x, n) => String(x == null ? '' : x).slice(0, n);
const num = (x, lo, hi, d) => (isFinite(+x) && x !== null && x !== '' ? clamp(+x, lo, hi) : d);
const pick = (x, list, d) => (list.includes(x) ? x : d);
const safeUrl = u => (/^https:\/\/[^\s"'<>]+$/i.test(String(u || '')) ? String(u).slice(0, 500) : '');
function cleanItem(x) {
  x = obj(x);
  if (!ID_RE.test(String(x.id || ''))) return null;
  return {
    id: String(x.id), title: str(x.title, 200).trim() || 'Untitled', author: str(x.author, 120).trim(),
    src: pick(x.src, SOURCES, 'paste'), words: Math.round(num(x.words, 0, 5e6, 0)), created: num(x.created, 0, 9e15, Date.now()),
    opened: num(x.opened, 0, 9e15, 0), pos: Math.round(num(x.pos, 0, 5e6, 0)), finished: num(x.finished, 0, 9e15, 0),
    color: Math.round(num(x.color, 0, 359, hashStr(String(x.title || x.id)) % 360)), cover: !!x.cover, url: safeUrl(x.url),
    lic: str(x.lic, 40), coll: str(x.coll, 40), wiki: str(x.wiki, 200), heads: Math.round(num(x.heads, 0, 1e5, 0)),
    short: !!x.short, ms: num(x.ms, 0, 9e12, 0), read: Math.round(num(x.read, 0, 1e8, 0)),
    cut: Math.round(num(x.cut, 0, 1e6, 0)), full: Math.round(num(x.full, 0, 5e6, 0)),
  };
}
function cleanHl(h) {
  h = obj(h);
  if (!ID_RE.test(String(h.id || '')) || !String(h.text || '').trim()) return null;
  return {
    id: String(h.id), doc: ID_RE.test(String(h.doc || '')) ? String(h.doc) : '', title: str(h.title, 200), text: str(h.text, 4000).trim(),
    a: Math.round(num(h.a, 0, 5e6, 0)), b: Math.round(num(h.b, 0, 5e6, 0)), at: num(h.at, 0, 9e15, Date.now()), seen: num(h.seen, 0, 9e15, 0),
    note: str(h.note, 2000),
  };
}
function migrate(d) {
  const s = freshState();
  if (!d || typeof d !== 'object') return s;
  s.created = num(d.created, 0, 9e15, s.created);
  s.onboarded = !!d.onboarded;
  const p = obj(d.prefs), q = s.prefs;
  q.theme = pick(p.theme, THEMES, q.theme);
  q.font = pick(p.font, FONTS, q.font);
  q.size = num(p.size, 0.7, 1.8, q.size);
  q.weight = pick(p.weight, ['regular', 'bold'], q.weight);
  q.focus = pick(p.focus, FOCUS, q.focus);
  q.guides = p.guides !== false;
  q.context = p.context !== false;
  q.wpm = Math.round(num(p.wpm, 100, 1000, q.wpm) / 10) * 10;
  q.pauses = pick(p.pauses, PAUSES, q.pauses);
  q.slowStart = p.slowStart !== false;
  q.voiceOn = p.voiceOn !== false;
  q.voiceURI = str(p.voiceURI, 200);
  q.allLangs = !!p.allLangs;
  q.novelty = !!p.novelty;
  q.goal = Math.round(num(p.goal, 100, 50000, q.goal));
  q.dayStart = Math.round(num(p.dayStart, 0, 6, q.dayStart));
  q.remind = /^\d\d:\d\d$/.test(p.remind) ? p.remind : p.remind === '' ? '' : q.remind;
  const seen = new Set();
  s.lib = arr(d.lib).map(cleanItem).filter(x => x && !seen.has(x.id) && seen.add(x.id));
  for (const [k, v] of Object.entries(obj(d.days))) if (isKey(k)) { s.days[k] = { w: Math.round(num(obj(v).w, 0, 1e7, 0)), ms: num(obj(v).ms, 0, 864e5, 0) }; const g = Math.round(num(obj(v).g, 0, 50000, 0)); if (g) s.days[k].g = g; }
  s.hl = arr(d.hl).map(cleanHl).filter(Boolean);
  for (const [k, v] of Object.entries(obj(d.cal))) if (k.length < 200) s.cal[k] = { k1: num(obj(v).k1, 60, 600, 180), km: num(obj(v).km, 100, 1500, 480), n: num(obj(v).n, 0, 1e6, 0) };
  s.recent = arr(d.recent).map(x => str(x, 200)).filter(Boolean).slice(0, 12);
  const h = obj(d.hide);
  s.hide = { install: !!h.install, lastBackup: num(h.lastBackup, 0, 9e15, 0), backupSnooze: num(h.backupSnooze, 0, 9e15, 0), voiceTip: !!h.voiceTip, safari: !!h.safari, celebrated: isKey(h.celebrated) ? h.celebrated : '' };
  s.savedAt = num(d.savedAt, 0, 9e15, 0);
  return s;
}
let S = freshState();
let SAVE_OK = true;
function load() {
  let raw = null;
  try { raw = localStorage.getItem(STORE_KEY); } catch (e) { SAVE_OK = false; }
  if (!raw) return freshState();
  try { return migrate(JSON.parse(raw)); } catch (e) {
    try { localStorage.setItem(`${STORE_KEY}:unreadable-${Date.now()}`, raw); } catch (_) { /* full */ }
    return freshState();
  }
}
function save() {
  S.savedAt = Date.now();
  try { localStorage.setItem(STORE_KEY, JSON.stringify(S)); SAVE_OK = true; return true; } catch (e) {
    SAVE_OK = false;
    toast('Couldn’t save on this phone. Storage may be full: back up and remove some texts in Settings.', { ms: 8000, cls: 'bad' });
    return false;
  }
}
const itemById = id => S.lib.find(x => x.id === id) || null;
const dayRec = k => S.days[k] || (S.days[k] = { w: 0, ms: 0 });
const wordsOn = k => (S.days[k] ? S.days[k].w : 0);
// A past day stays met if it reached the goal you had then, even if you've raised it since.
const goalMet = k => { const d = S.days[k]; return !!d && (d.w >= S.prefs.goal || (d.g > 0 && d.w >= d.g && k !== todayKey())); };
// The streak counts days in a row you reached your goal. Today still counts if you haven't finished it yet.
function streak() {
  let k = todayKey(), n = 0;
  if (!goalMet(k)) k = addDays(k, -1);
  while (goalMet(k)) { n++; k = addDays(k, -1); }
  return n;
}
function bestStreak() {
  const keys = Object.keys(S.days).filter(goalMet).sort();
  let best = 0, run = 0, prev = '';
  for (const k of keys) { run = prev && addDays(prev, 1) === k ? run + 1 : 1; best = Math.max(best, run); prev = k; }
  return best;
}

/* ---------- the document store: book text and covers live in IndexedDB ---------- */
const DB = { p: null };
function dbOpen() {
  if (DB.p) return DB.p;
  DB.p = new Promise((resolve, reject) => {
    let r;
    try { r = indexedDB.open('lark', 1); } catch (e) { reject(e); return; }
    r.onupgradeneeded = () => {
      const db = r.result;
      if (!db.objectStoreNames.contains('docs')) db.createObjectStore('docs', { keyPath: 'id' });
      if (!db.objectStoreNames.contains('covers')) db.createObjectStore('covers');
    };
    r.onsuccess = () => { const db = r.result; db.onversionchange = () => { db.close(); DB.p = null; }; resolve(db); };
    r.onerror = () => { DB.p = null; reject(r.error); };
    r.onblocked = () => { DB.p = null; reject(new Error('blocked')); };
  });
  return DB.p;
}
async function dbDo(store, mode, fn) {
  const db = await dbOpen();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(store, mode);
    let out;
    const req = fn(tx.objectStore(store));
    if (req) req.onsuccess = () => { out = req.result; };
    tx.oncomplete = () => resolve(out);
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error || new Error('aborted'));
  });
}
const dbGet = (store, key) => dbDo(store, 'readonly', s => s.get(key));
const dbPut = (store, val, key) => dbDo(store, 'readwrite', s => (key === undefined ? s.put(val) : s.put(val, key)));
const dbDel = (store, key) => dbDo(store, 'readwrite', s => s.delete(key));
const dbClear = store => dbDo(store, 'readwrite', s => s.clear());
const dbAll = store => dbDo(store, 'readonly', s => s.getAll());
const dbKeys = store => dbDo(store, 'readonly', s => s.getAllKeys());
// A cleaned document: paragraphs, and chapter starts (paragraph index + title, with an optional level 1-3, the page
// number the guide's contents page gives it, and a character offset when it starts part-way into a paragraph).
// cv: how its chapters were last worked out; toc: where they came from; pages: where each PDF page starts.
function cleanDoc(d) {
  d = obj(d);
  if (!ID_RE.test(String(d.id || ''))) return null;
  const paras = arr(d.paras).map(p => String(p == null ? '' : p).slice(0, 200000)).filter(p => p.trim());
  if (!paras.length) return null;
  const cleanHeads = list => arr(list).map(obj).filter(h => isFinite(+h.p) && +h.p >= 0 && +h.p < paras.length).map(h => {
    const o = { p: Math.round(+h.p), t: str(h.t, 200).trim() || 'Untitled', h: !!h.h };
    const lv = Math.round(num(h.lv, 1, 3, 1));
    if (lv > 1) o.lv = lv;
    const pg = str(h.pg, 12).trim();
    if (pg) o.pg = pg;
    const off = Math.round(num(h.o, 0, 200000, 0));
    if (off > 0 && off < paras[o.p].length) o.o = off;
    return o;
  });
  const heads = cleanHeads(d.heads);
  const hp = arr(d.hp).map(Number).filter(p => Number.isInteger(p) && p >= 0 && p < paras.length).slice(0, 50000);
  const out = { id: String(d.id), paras, heads, hp };
  if (Array.isArray(d.h0)) out.h0 = cleanHeads(d.h0); // the chapters the import found, before Lark worked out better ones
  const cv = Math.round(num(d.cv, 0, 999, 0));
  if (cv) out.cv = cv;
  const src = pick(obj(d.toc).src, ['contents', 'bookmarks', 'book', 'headings'], '');
  if (src) out.toc = { src };
  if (Array.isArray(d.pages) && d.pages.length && d.pages.length <= 20000) out.pages = d.pages.map(x => (Array.isArray(x) ? [Math.round(num(x[0], -1, paras.length - 1, -1)), Math.round(num(x[1], 0, 200000, 0)), str(x[2], 12).trim()] : [-1, 0, '']));
  if (Array.isArray(d.ti) && d.ti.length) out.ti = d.ti.filter(x => Array.isArray(x) && Number.isInteger(+x[0]) && +x[0] >= 0 && +x[0] < paras.length).slice(0, 5000).map(x => [+x[0], Math.round(num(x[1], -1e4, 1e4, 0))]);
  return out;
}

/* ---------- toasts ---------- */
let toastTimer = null;
function toast(msg, opts = {}) {
  const root = $('#toast-root');
  if (!root) return () => {};
  clearTimeout(toastTimer);
  root.innerHTML = '';
  const action = opts.action || (opts.undo ? { label: 'Undo', fn: opts.undo } : null);
  const el = document.createElement('div');
  el.className = 'toast' + (opts.cls ? ' ' + opts.cls : '');
  el.innerHTML = `<span>${msg}</span>${action ? `<button type="button">${esc(action.label)}</button>` : ''}`;
  root.append(el);
  const hide = () => { clearTimeout(toastTimer); el.classList.add('out'); setTimeout(() => el.remove(), 250); };
  toastTimer = setTimeout(hide, opts.ms || (action ? 6500 : 3000));
  if (action) el.querySelector('button').addEventListener('click', () => { hide(); action.fn(); });
  return hide;
}

/* ---------- bottom sheets ---------- */
let SHEET = null;
function openSheet(html, opts = {}) {
  closeSheet(true);
  const root = $('#sheet-root');
  const back = document.createElement('div');
  back.className = 'backdrop';
  const el = document.createElement('div');
  el.className = 'sheet' + (opts.cls ? ' ' + opts.cls : '');
  el.setAttribute('role', 'dialog');
  el.setAttribute('aria-modal', 'true');
  if (opts.label) el.setAttribute('aria-label', opts.label);
  el.tabIndex = -1;
  root.append(back, el);
  document.body.classList.add('locked');
  const opener = document.activeElement;
  const sh = {
    el, back, opts, closed: false,
    close: () => { if (SHEET === sh) closeSheet(); },
    set(content) { const top = el.scrollTop; el.innerHTML = `<div class="grab" aria-hidden="true"></div>${content}`; el.scrollTop = top; if (opts.onSet) opts.onSet(sh); },
  };
  sh.set(html);
  SHEET = sh;
  sh.opener = opener;
  back.addEventListener('click', () => { if (SHEET === sh) closeSheet(); });
  el.addEventListener('click', e => {
    if (e.target.closest('[data-close]')) { e.preventDefault(); if (SHEET === sh) closeSheet(); return; }
    const a = e.target.closest('[data-act]');
    if (a && opts.act && own(opts.act, a.dataset.act) && !a.disabled) { e.preventDefault(); opts.act[a.dataset.act](a, e, sh); }
  });
  if (opts.input) el.addEventListener('input', e => opts.input(e, sh));
  if (opts.change) el.addEventListener('change', e => opts.change(e, sh));
  el.addEventListener('submit', e => { e.preventDefault(); if (opts.submit) opts.submit(e, sh); });
  el.focus({ preventScroll: true });
  if (opts.onOpen) opts.onOpen(sh);
  return sh;
}
function closeSheet(instant) {
  const sh = SHEET;
  if (!sh) return;
  SHEET = null;
  sh.closed = true;
  document.body.classList.remove('locked');
  if (sh.opts.onClose) sh.opts.onClose(sh);
  const done = () => { sh.el.remove(); sh.back.remove(); };
  if (instant) done(); else { sh.el.classList.add('closing'); sh.back.classList.add('closing'); setTimeout(done, 200); }
  try { if (!instant && sh.opener && document.contains(sh.opener)) sh.opener.focus({ preventScroll: true }); } catch (e) { /* gone */ }
}
const sheetHead = (title, sub) => `<div class="sheet-head"><div><h2>${title}</h2>${sub ? `<p class="sub">${sub}</p>` : ''}</div><button type="button" class="icon-btn" data-close aria-label="Close">${icon('close')}</button></div>`;
function confirmSheet({ title, body, yes = 'Yes', no = 'Cancel', danger = false, onYes }) {
  openSheet(`${sheetHead(title)}<p class="lead">${body}</p>
    <div class="btn-row"><button type="button" class="btn ghost" data-close>${no}</button><button type="button" class="btn ${danger ? 'danger' : 'primary'}" data-act="yes">${yes}</button></div>`,
  { label: title.replace(/<[^>]+>/g, ''), act: { yes: (a, e, sh) => { sh.close(); onYes(); } } });
}
const switchRow = (name, title, sub, on) => `<label class="switch-row"><span><b>${title}</b>${sub ? `<small>${sub}</small>` : ''}</span><span class="switch"><input type="checkbox" name="${name}" ${on ? 'checked' : ''}><span aria-hidden="true"></span></span></label>`;
const seg = (act, cur, opts, label) => `<div class="seg" role="radiogroup" aria-label="${esc(label)}">${opts.map(([id, name]) => `<button type="button" role="radio" aria-checked="${cur === id}" class="${cur === id ? 'on' : ''}" data-act="${act}" data-id="${esc(id)}">${name}</button>`).join('')}</div>`;

/* ---------- keep the screen on while reading ---------- */
let WL = null, WL_ASKING = false, WL_WANT = false;
async function wakeOn() {
  WL_WANT = true;
  if (WL || WL_ASKING || !('wakeLock' in navigator)) return;
  WL_ASKING = true;
  try {
    const w = await navigator.wakeLock.request('screen');
    if (!WL_WANT) { w.release().catch(() => {}); return; }
    WL = w;
    w.addEventListener('release', () => { if (WL === w) WL = null; });
  } catch (e) { WL = null; } finally { WL_ASKING = false; }
}
function wakeOff() { WL_WANT = false; const w = WL; WL = null; try { if (w) w.release().catch(() => {}); } catch (e) { /* released */ } }
const buzz = (p = 10) => { try { if (navigator.vibrate) navigator.vibrate(p); } catch (e) { /* not supported */ } };

/* ---------- theme ---------- */
function applyTheme() {
  const t = S.prefs.theme === 'auto' ? (window.matchMedia && matchMedia('(prefers-color-scheme: dark)').matches ? 'night' : 'paper') : S.prefs.theme;
  document.documentElement.dataset.theme = t;
  document.documentElement.dataset.focus = S.prefs.focus;
  const m = $('meta[name="theme-color"]');
  if (m) m.content = { night: '#0E1016', paper: '#F7F3EB', sepia: '#F1E6CE' }[t];
}

/* ---------- router ---------- */
const VIEWS = {};
const UI = { cleanup: null, cur: null, param: '', prev: '' };
function route() {
  const parts = (location.hash || '').replace(/^#\/?/, '').split('/');
  const name = own(VIEWS, parts[0]) ? parts[0] : 'library';
  let param = '';
  try { param = decodeURIComponent(parts.slice(1).join('/')); } catch (e) { param = ''; }
  return { name, param };
}
function go(hash) { if (location.hash === hash) render(true); else location.hash = hash; }
function render(fresh) {
  const { name, param } = route();
  if (name !== UI.cur || param !== UI.param) fresh = true;
  if (UI.cleanup) { const c = UI.cleanup; UI.cleanup = null; try { c(!!fresh); } catch (e) { console.error(e); } }
  if (fresh && UI.cur && UI.cur !== name) UI.prev = UI.cur;
  UI.cur = name;
  UI.param = param;
  const v = VIEWS[name];
  const view = $('#view');
  document.body.classList.toggle('stage', !!v.stage);
  document.body.dataset.view = name;
  const keep = !fresh ? window.scrollY : 0;
  let html = '';
  try { html = v.render(param); } catch (e) { console.error(e); html = `<div class="empty"><h3>Something went wrong</h3><p>${esc(e.message)}</p><a class="btn primary" href="#/library">Go to Library</a></div>`; }
  view.innerHTML = html;
  if (fresh) { view.classList.remove('view-in'); void view.offsetWidth; view.classList.add('view-in'); window.scrollTo(0, 0); } else window.scrollTo(0, keep);
  if (v.after) { try { UI.cleanup = v.after(view, param) || null; } catch (e) { console.error(e); } }
  for (const t of $$('.tab')) {
    const on = t.dataset.tab === (v.tab || name);
    t.classList.toggle('active', on);
    if (on) t.setAttribute('aria-current', 'page'); else t.removeAttribute('aria-current');
  }
  document.title = name === 'library' ? 'Lark' : `${v.title} · Lark`;
  if (fresh) { const h = $('#view h1'); if (h) { h.tabIndex = -1; h.focus({ preventScroll: true }); } }
}
function onViewClick(e) {
  const a = e.target.closest('[data-act]');
  if (!a || a.disabled || !$('#view').contains(a)) return;
  const v = VIEWS[UI.cur];
  const fn = v && v.act && own(v.act, a.dataset.act) ? v.act[a.dataset.act] : null;
  if (fn) { e.preventDefault(); fn(a, e); }
}
const backBtn = (hash, label = 'Back') => `<a class="back" href="${hash}">${icon('chev-l')}<span>${label}</span></a>`;
const pageHead = (title, sub, extra = '') => `<header class="page-head"><div><h1>${title}</h1>${sub ? `<p class="sub">${sub}</p>` : ''}</div>${extra}</header>`;
const empty = (art, title, body, action) => `<div class="empty">${typeof ART !== 'undefined' ? ART.empty(art) : ''}<h3>${title}</h3><p>${body}</p>${action || ''}</div>`;
