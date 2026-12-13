/* Lark — narration with the voices built into the iPhone. Safari gives web apps only the built-in iOS voices
   (voices downloaded in Settings and Siri's never reach a web page). No AI or online voices. The word on screen follows the voice. */
'use strict';

const SYN = typeof window !== 'undefined' && window.speechSynthesis && window.SpeechSynthesisUtterance ? window.speechSynthesis : null;
// Apple's novelty voices (Bells, Boing…) and old Mac voices are hidden unless you ask for them.
const NOVELTY = new Set(['Albert', 'Bad News', 'Bahh', 'Bells', 'Boing', 'Bubbles', 'Cellos', 'Good News', 'Jester', 'Organ', 'Superstar', 'Trinoids', 'Whisper', 'Wobble', 'Zarvox', 'Junior', 'Ralph', 'Fred', 'Kathy', 'Deranged', 'Hysterical', 'Pipe Organ']);
const ELOQUENCE = new Set(['Eddy', 'Flo', 'Grandma', 'Grandpa', 'Reed', 'Rocko', 'Sandy', 'Shelley']);
const QUALITY = {
  premium: { label: 'Premium', rank: 5, note: 'The most natural voices' },
  enhanced: { label: 'Enhanced', rank: 4, note: 'Natural, smaller download' },
  siri: { label: 'Siri', rank: 4, note: '' },
  standard: { label: 'Standard', rank: 2, note: 'Built into iOS' },
  classic: { label: 'VoiceOver classic', rank: 1, note: 'The original VoiceOver voices' },
  novelty: { label: 'Fun', rank: 0, note: '' },
};
let REGION_NAMES = null;
try { REGION_NAMES = new Intl.DisplayNames(['en'], { type: 'region' }); } catch (e) { REGION_NAMES = null; }
let LANG_NAMES = null;
try { LANG_NAMES = new Intl.DisplayNames(['en'], { type: 'language' }); } catch (e) { LANG_NAMES = null; }
function langLabel(lang) {
  const [l, r] = String(lang || '').replace('_', '-').split('-');
  let ln = l;
  try { ln = LANG_NAMES ? LANG_NAMES.of(l) : l; } catch (e) { /* unknown */ }
  if (!r) return ln;
  let rn = r;
  try { rn = /^[A-Z]{2}$/i.test(r) && REGION_NAMES ? REGION_NAMES.of(r.toUpperCase()) : r.replace(/^./, c => c.toUpperCase()); } catch (e) { /* unknown */ }
  return `${ln} (${rn})`;
}
function voiceInfo(v) {
  const uri = v.voiceURI || v.name || '';
  const name = String(v.name || '').replace(/\s*\((Enhanced|Premium|Compact|Default)\)\s*$/i, '').trim() || 'Voice';
  let q = 'standard';
  if (/premium/i.test(uri) || /\(Premium\)/i.test(v.name)) q = 'premium';
  else if (/enhanced/i.test(uri) || /\(Enhanced\)/i.test(v.name)) q = 'enhanced';
  else if (/siri/i.test(uri)) q = 'siri';
  else if (/eloquence/i.test(uri) || ELOQUENCE.has(name)) q = 'classic';
  else if (/speech\.synthesis\.voice\.|novelty/i.test(uri) || NOVELTY.has(name)) q = 'novelty';
  return { v, uri, name, lang: String(v.lang || '').replace('_', '-'), q, rank: QUALITY[q].rank };
}
const HOME_LANG = (navigator.language || 'en-AU').replace('_', '-');
// Voices on this phone, best first: your own accent, then other English, then (if you choose) other languages.
function voicesList(opts = {}) {
  if (!SYN) return [];
  let all = [];
  try { all = SYN.getVoices() || []; } catch (e) { all = []; }
  const seen = new Set();
  const out = [];
  for (const v of all) {
    // Only voices that run on the phone. (Some computers also offer online voices: those are left out.)
    if (v.localService === false) continue;
    const info = voiceInfo(v);
    if (seen.has(info.uri)) continue;
    seen.add(info.uri);
    if (info.q === 'novelty' && !(opts.novelty ?? S.prefs.novelty)) continue;
    if (!/^en\b/i.test(info.lang) && !(opts.all ?? S.prefs.allLangs)) continue;
    out.push(info);
  }
  const home = HOME_LANG.toLowerCase(), homeL = home.split('-')[0];
  const score = i => (i.lang.toLowerCase() === home ? 3 : i.lang.toLowerCase().startsWith(homeL) ? 2 : 0);
  return out.sort((a, b) => score(b) - score(a) || a.lang.localeCompare(b.lang) || b.rank - a.rank || a.name.localeCompare(b.name));
}
function bestVoice() {
  const list = voicesList({ novelty: false, all: true });
  if (!list.length) return null;
  const home = HOME_LANG.toLowerCase();
  // Quality first, but a good voice with your own accent wins over a slightly better one from elsewhere.
  const sc = i => i.rank * 10 + (i.lang.toLowerCase() === home && i.rank >= 4 ? 15 : i.lang.toLowerCase() === home ? 5 : /^en-(au|gb|nz|ie)/i.test(i.lang) ? 3 : /^en/i.test(i.lang) ? 2 : 0) - (i.q === 'classic' || i.q === 'novelty' ? 30 : 0);
  return list.slice().sort((a, b) => sc(b) - sc(a))[0];
}
function currentVoice() {
  if (!SYN) return null;
  const list = voicesList({ novelty: true, all: true });
  return list.find(i => i.uri === S.prefs.voiceURI) || bestVoice();
}
// The list can arrive a moment after the app opens.
const VOICES_WAIT = [];
if (SYN) {
  try { SYN.addEventListener('voiceschanged', () => { VOICES_WAIT.splice(0).forEach(f => f()); if (typeof onVoicesChanged === 'function') onVoicesChanged(); }); } catch (e) { /* old */ }
}
function voicesReady(ms = 2500) {
  return new Promise(resolve => {
    if (!SYN) { resolve([]); return; }
    let done = false;
    const finish = () => { if (done) return; done = true; resolve(voicesList()); };
    if ((SYN.getVoices() || []).length) { finish(); return; }
    VOICES_WAIT.push(finish);
    const t0 = Date.now();
    const poll = setInterval(() => { if ((SYN.getVoices() || []).length || Date.now() - t0 > ms) { clearInterval(poll); finish(); } }, 150);
  });
}

/* ---------- speed: Safari passes rate 1 as the voice's normal speed and 2 as its fastest ---------- */
// Each voice is measured as it reads: words a minute at normal speed (k1) and at its fastest (km).
const calOf = uri => S.cal[uri] || { k1: 180, km: 480, n: 0 };
const voiceWpm = (c, r) => (r <= 1 ? c.k1 * r : c.k1 + (r - 1) * (c.km - c.k1));
function rateFor(uri, wpm) {
  const c = calOf(uri);
  if (wpm <= c.k1) return clamp(wpm / c.k1, 0.3, 1);
  return clamp(1 + (wpm - c.k1) / Math.max(1, c.km - c.k1), 1, 2);
}
const voiceMax = uri => Math.round(calOf(uri).km / 10) * 10;
function learnRate(uri, r, measured) {
  const c = Object.assign({}, calOf(uri));
  const ratio = clamp(measured / Math.max(1, voiceWpm(c, r)), 0.5, 2);
  const lr = c.n < 4 ? 0.6 : 0.3;
  if (r <= 1) c.k1 *= Math.pow(ratio, lr);
  else {
    const w = r - 1;
    c.k1 *= Math.pow(ratio, lr * (1 - w));
    c.km *= Math.pow(ratio, lr * w);
  }
  c.k1 = clamp(c.k1, 80, 400);
  c.km = clamp(Math.max(c.km, c.k1 * 1.3), 120, 1500);
  c.n = Math.min(1e6, c.n + 1);
  S.cal[uri] = c;
}

/* ---------- the narrator ---------- */
// Speaks a sentence at a time (very long ones in parts), queues the next one early so there's no gap, and moves the
// word on screen at each word the voice says. If a voice gives no word timings, the words are paced by estimate.
const NAR = { gen: 0, on: false, M: null, voice: null, wpm: 300, utts: [], shown: -1, cb: null, timers: new Set(), est: '', end: 0, fails: 0 };
function chunkEnd(M, a) {
  const [, sEnd] = sentenceRange(M, sentenceOf(M, a));
  if (sEnd - a <= 45) return sEnd;
  for (let i = a + 20; i < Math.min(sEnd, a + 60); i++) if (M.fl[i] & F_CLAUSE) return i + 1;
  return Math.min(sEnd, a + 60);
}
// Timers that belong to this reading; each one forgets itself once it has run.
function narrLater(fn, ms) { const id = setTimeout(() => { NAR.timers.delete(id); fn(); }, Math.max(0, ms)); NAR.timers.add(id); }
function narrClearTimers() { NAR.timers.forEach(clearTimeout); NAR.timers.clear(); }
function narrStop() {
  NAR.gen++;
  NAR.on = false;
  narrClearTimers();
  if (SYN) { try { if (SYN.speaking || SYN.pending) SYN.cancel(); } catch (e) { /* ignore */ } }
  NAR.utts = [];
}
const narrActive = () => NAR.on;
// Start reading aloud from word `from` up to (not including) word `end`. cb: { onWord(i), onEnd(), onFail(msg) }.
function narrStart(M, from, wpm, cb, end) {
  narrStop();
  const info = currentVoice();
  if (!SYN || !info) { cb.onFail(SYN ? 'No voices found on this phone yet.' : 'This browser can’t read aloud.'); return false; }
  NAR.on = true;
  NAR.M = M;
  NAR.voice = info;
  NAR.wpm = wpm;
  NAR.cb = cb;
  NAR.end = Math.min(M.n, end || M.n);
  NAR.shown = from - 1;
  NAR.fails = 0;
  const g = NAR.gen;
  narrQueue(g, from);
  return true;
}
function narrSetWpm(wpm) { NAR.wpm = wpm; }
function narrQueue(g, a) {
  const M = NAR.M;
  if (g !== NAR.gen || a >= NAR.end) return null;
  const b = Math.min(chunkEnd(M, a), NAR.end);
  const p = M.tp[a], base = M.ts[a];
  const text = M.doc.paras[p].slice(base, M.te[b - 1]);
  const info = NAR.voice;
  const u = new SpeechSynthesisUtterance(text);
  const rate = rateFor(info.uri, NAR.wpm);
  u.voice = info.v;
  u.lang = info.lang;
  u.rate = rate;
  u.pitch = 1;
  u.volume = 1;
  const job = { u, a, b, base, rate, started: 0, words: 0, last: a - 1, next: null, gotBoundary: false };
  const showUpTo = i => {
    if (g !== NAR.gen || i <= NAR.shown) return;
    NAR.shown = i;
    NAR.cb.onWord(i);
  };
  // Find the word the voice is on from its character position (binary search within this part).
  const tokenAt = ci => {
    const off = base + ci;
    let lo = a, hi = b - 1;
    while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (M.ts[mid] <= off) lo = mid; else hi = mid - 1; }
    return lo;
  };
  const estimate = () => {
    // No word timings from this voice: pace the words across the expected length of this part, counted from when it
    // started, so the words keep up with the voice. Longer words get a little longer, but the part as a whole takes
    // as long as the voice is known to take.
    NAR.est = info.uri;
    const per = 60000 / Math.max(60, voiceWpm(calOf(info.uri), rate));
    const f = [];
    let sumF = 0;
    for (let i = a; i < b; i++) { const x = Math.min(2.2, 0.55 + (M.te[i] - M.ts[i]) * 0.09); f.push(x); sumF += x; }
    const k = (b - a) / Math.max(0.001, sumF);
    const elapsed = performance.now() - job.started;
    let t = 0, due = -1;
    for (let i = a; i < b; i++) {
      if (t <= elapsed) due = i;
      else if (i > NAR.shown) { const at = t - elapsed; narrLater(() => { if (!job.gotBoundary && !job.ended) showUpTo(i); }, at); }
      t += per * f[i - a] * k;
    }
    if (due > NAR.shown) showUpTo(due);
  };
  u.onstart = () => {
    if (g !== NAR.gen) return;
    job.started = performance.now();
    showUpTo(job.a);
    // Queue the next part now, so the voice runs straight on.
    if (!job.next && b < NAR.end) job.next = narrQueue(g, b);
    // A voice already known to give no word timings is paced straight away.
    if (NAR.est === info.uri) { estimate(); return; }
    const wait = Math.max(900, 2 * 60000 / Math.max(60, voiceWpm(calOf(info.uri), rate)));
    narrLater(() => { if (g === NAR.gen && !job.gotBoundary && !job.ended) estimate(); }, wait);
  };
  u.onboundary = e => {
    if (g !== NAR.gen || (e.name && e.name !== 'word')) return;
    job.gotBoundary = true;
    if (NAR.est === info.uri) NAR.est = '';
    showUpTo(tokenAt(e.charIndex || 0));
  };
  u.onend = () => {
    if (g !== NAR.gen) return;
    job.ended = true;
    showUpTo(b - 1);
    const dur = performance.now() - job.started;
    // Learn how fast this voice really goes, from parts of a decent length.
    if (job.started && b - a >= 6 && dur > 400) { learnRate(info.uri, rate, (b - a) / (dur / 60000)); }
    if (b >= NAR.end) { NAR.on = false; NAR.gen++; NAR.cb.onEnd(); return; }
    if (!job.next) job.next = narrQueue(g, b);
  };
  u.onerror = e => {
    if (g !== NAR.gen) return;
    const err = e && e.error;
    if (err === 'interrupted' || err === 'canceled') return;
    NAR.fails++;
    narrStop();
    NAR.cb.onFail(err === 'not-allowed' ? 'Tap play to start the voice.' : 'The voice stopped unexpectedly.');
  };
  NAR.utts.push(u);
  if (NAR.utts.length > 6) NAR.utts.splice(0, NAR.utts.length - 6);
  try { SYN.speak(u); } catch (e) { narrStop(); NAR.cb.onFail('The voice couldn’t start.'); return null; }
  // If the voice never starts (it can happen after the phone wakes), say so rather than sit silent.
  narrLater(() => {
    if (g === NAR.gen && !job.started && NAR.utts[0] === u) { narrStop(); NAR.cb.onFail('The voice didn’t start. Tap play to try again.'); }
  }, 4000);
  return job;
}

/* ---------- preview a voice ---------- */
function previewVoice(info, text) {
  if (!SYN || !info) return;
  narrStop();
  const u = new SpeechSynthesisUtterance(text || `Hi, I’m ${info.name}. This is how I’ll sound reading to you, one word at a time.`);
  u.voice = info.v;
  u.lang = info.lang;
  u.rate = rateFor(info.uri, S.prefs.wpm);
  NAR.utts = [u];
  try { SYN.speak(u); } catch (e) { /* ignore */ }
}
