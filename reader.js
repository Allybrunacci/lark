/* Lark — the reader: one word at a time in the same spot, with the iPhone's own voice reading along */
'use strict';

const FONT_STACK = {
  serif: 'ui-serif, "New York", "Iowan Old Style", Georgia, "Times New Roman", serif',
  sans: '-apple-system, BlinkMacSystemFont, system-ui, "Segoe UI", Roboto, Helvetica, Arial, sans-serif',
  rounded: 'ui-rounded, "SF Pro Rounded", -apple-system, system-ui, "Segoe UI", sans-serif',
  mono: 'ui-monospace, "SF Mono", Menlo, Consolas, "Courier New", monospace',
};
const RD = { id: '', item: null, M: null, i: 0, end: 0, playing: false, voice: false, t: 0, next: 0, ramp: 0, playAt: 0, pendW: 0, pendMs: 0, saveAt: 0, speedT: 0, els: null, gen: 0 };
const MODELS = new Map(); // the last few opened texts, ready to read
let TEMP_DOC = null; // something read on the spot (like your highlights) that isn't kept in the library
const MEASURE = (() => { try { return document.createElement('canvas').getContext('2d'); } catch (e) { return null; } })();
// Welcome texts saved before Lark 1.1.1 told you to download Premium voices, which web apps can't use. That sentence
// is swapped for a true one with the same number of words, so your place and highlights don't move.
const WELCOME_FIX = ['The best voices are free downloads: open Settings, then Accessibility, then Spoken Content, then Voices, and download a Premium or Enhanced voice.',
  'Lark can use the voices built into iOS. Apple doesn’t let web apps use the voices you download in Settings, or Siri’s.'];
function fixWelcome(doc, M) {
  const k = doc.paras.findIndex(p => p.includes(WELCOME_FIX[0]));
  if (k < 0) return M;
  const fixed = Object.assign({}, doc, { paras: doc.paras.slice() });
  fixed.paras[k] = fixed.paras[k].replace(WELCOME_FIX[0], WELCOME_FIX[1]);
  const M2 = buildModel(fixed);
  if (M2.n !== M.n) return M;
  dbPut('docs', fixed).catch(() => { /* storage full: it's tried again next time */ });
  return M2;
}

async function loadModel(id) {
  if (MODELS.has(id)) return MODELS.get(id);
  let doc = null;
  if (id === '_temp') doc = TEMP_DOC;
  else doc = cleanDoc(await dbGet('docs', id));
  if (!doc) return null;
  const it = id === '_temp' ? null : itemById(id);
  // Texts saved by an earlier version get their chapters worked out again (from the guide's own contents page,
  // say), once, and saved. The words don't change, so your place and highlights stay where they are.
  if (it && !(doc.cv >= CHAP_V)) {
    chapterDoc(doc, it.src);
    dbPut('docs', doc).catch(() => { /* storage full: it's worked out again next time */ });
  }
  let M = buildModel(doc);
  if (it && it.title === 'Welcome to Lark') M = fixWelcome(doc, M);
  MODELS.set(id, M);
  if (MODELS.size > 3) MODELS.delete(MODELS.keys().next().value);
  if (it && it.heads !== M.chapters.length) { it.heads = M.chapters.length; save(); }
  return M;
}
function readTemp(doc, title) {
  TEMP_DOC = Object.assign({ id: '_temp', heads: [] }, doc);
  MODELS.delete('_temp');
  RD_TEMP_TITLE = title;
  go('#/read/_temp');
}
let RD_TEMP_TITLE = '';
// Where reading stops: the end of the text, or the end of a short read.
const endOf = (item, M) => (item && item.cut && item.cut < M.doc.paras.length ? M.pStart[item.cut] : M.n);

/* ---------- the word on screen ---------- */
const baseSize = () => clamp(Math.min(window.innerWidth, 640) * 0.118, 30, 66) * S.prefs.size;
function fitSize(L, F, R) {
  const stage = RD.els && RD.els.rsvp;
  const base = baseSize();
  if (!MEASURE || !stage) return base;
  const W = stage.clientWidth - 28;
  MEASURE.font = `${S.prefs.weight === 'bold' ? 700 : 500} ${base}px ${FONT_STACK[S.prefs.font]}`;
  const wl = MEASURE.measureText(L).width, wf = MEASURE.measureText(F).width, wr = MEASURE.measureText(R).width;
  const free = Math.max(40, W - wf);
  const k = Math.min(1, (0.38 * free) / Math.max(1, wl), (0.62 * free) / Math.max(1, wr));
  return Math.max(base * 0.42, base * (k < 1 ? k * 0.96 : 1));
}
function splitFocus(w) {
  const f = focusIndex(w);
  const cp = w.codePointAt(f) > 0xffff ? 2 : 1;
  return [w.slice(0, f), w.slice(f, f + cp), w.slice(f + cp)];
}
function showWord(i) {
  const E = RD.els;
  if (!E || !RD.M) return;
  const [L, F, R] = splitFocus(wordAt(RD.M, i));
  E.wl.textContent = L;
  E.wf.textContent = F;
  E.wr.textContent = R;
  E.word.style.fontSize = `${fitSize(L, F, R).toFixed(1)}px`;
  updateProgress();
}
function updateProgress(force) {
  const E = RD.els;
  if (!E || !RD.M) return;
  const now = performance.now();
  if (!force && RD.playing && now - (RD.progAt || 0) < 250) return;
  RD.progAt = now;
  const frac = RD.end > 1 ? RD.i / (RD.end - 1) : 0;
  E.bar.style.transform = `scaleX(${clamp(frac, 0, 1).toFixed(4)})`;
  if (document.activeElement !== E.scrub) E.scrub.value = RD.i;
  const pg = chPages(RD.M);
  const lab = pg && pg.exact ? pg.label(RD.i) : '';
  E.pct.textContent = `${Math.floor(frac * 100)}%${lab ? ` · p. ${lab}` : ''}`;
  E.left.textContent = timeLeftText();
  const c = chapterOf(RD.M, RD.i);
  const sub = c >= 0 ? chName(RD.M, c) : '';
  if (E.chap.textContent !== sub) E.chap.textContent = sub;
}
// Time left at your speed (or the voice's real speed when it's reading).
function effWpm() {
  if (!RD.voice || !S.prefs.voiceOn) return S.prefs.wpm;
  const v = currentVoice();
  return v ? Math.min(S.prefs.wpm, voiceMax(v.uri)) : S.prefs.wpm;
}
function timeLeftText() {
  const left = Math.max(0, RD.end - 1 - RD.i);
  return left ? `${fmtDur(left / effWpm() * 60000)} left` : 'The end';
}

/* ---------- counting what you read ---------- */
function countRead(n) {
  if (!(n > 0 && n < 60)) return;
  RD.pendW += n;
  // Count straight away when this word reaches the daily goal, so the celebration comes as it happens.
  const w = wordsOn(todayKey());
  if (w < S.prefs.goal && w + RD.pendW >= S.prefs.goal) flushStats();
}
function flushStats() {
  const now = performance.now();
  if (RD.playing && RD.playAt) { RD.pendMs += Math.min(now - RD.playAt, 6e5); RD.playAt = now; }
  if (!RD.pendW && !RD.pendMs) return;
  const k = todayKey();
  const before = wordsOn(k);
  const d = dayRec(k);
  d.w += RD.pendW;
  d.ms = Math.min(864e5, d.ms + RD.pendMs);
  if (RD.item) { RD.item.read += RD.pendW; RD.item.ms += RD.pendMs; }
  RD.pendW = 0;
  RD.pendMs = 0;
  if (d.w >= S.prefs.goal) d.g = Math.min(d.g || Infinity, S.prefs.goal);
  if (before < S.prefs.goal && d.w >= S.prefs.goal && S.hide.celebrated !== k) {
    S.hide.celebrated = k;
    const n = streak();
    toast(`${icon('flame', 'sm')}Daily goal reached! ${n > 1 ? `${n}-day streak` : 'Your streak has started'}`, { ms: 4500, cls: 'good' });
    buzz([20, 60, 20]);
  }
  updateGoalPill();
}
function savePos(force) {
  if (!RD.item || RD.id === '_temp') return;
  RD.item.pos = RD.i;
  const now = Date.now();
  if (!force && now - RD.saveAt < 8000) return;
  RD.saveAt = now;
  flushStats();
  save();
}

/* ---------- playing ---------- */
function wordDur(i) {
  let ms = wordMs(RD.M, i, S.prefs.wpm);
  if (RD.ramp > 0) { ms *= 1 + 0.8 * (RD.ramp / 8); RD.ramp--; }
  return ms;
}
function stepVisual(gen) {
  if (!RD.playing || RD.voice || gen !== RD.gen) return;
  if (RD.i >= RD.end - 1) { reachEnd(); return; }
  RD.i++;
  countRead(1);
  showWord(RD.i);
  const now = performance.now();
  RD.next += wordDur(RD.i);
  if (RD.next < now - 400) RD.next = now + wordDur(RD.i);
  RD.t = setTimeout(() => stepVisual(gen), Math.max(0, RD.next - now));
  savePos();
}
function play() {
  if (RD.playing || !RD.M || !RD.els) return;
  if (RD.i >= RD.end - 1) RD.i = 0;
  RD.playing = true;
  RD.gen++;
  RD.voice = !!(S.prefs.voiceOn && SYN && currentVoice());
  RD.playAt = performance.now();
  setReaderState('playing');
  showWord(RD.i);
  wakeOn();
  if (RD.voice) {
    const gen = RD.gen;
    const ok = narrStart(RD.M, RD.i, S.prefs.wpm, {
      onWord: i => {
        if (!RD.playing || gen !== RD.gen) return;
        if (i >= RD.end) { narrStop(); reachEnd(); return; }
        countRead(i - RD.i);
        RD.i = i;
        showWord(i);
        savePos();
      },
      onEnd: () => { if (RD.playing && gen === RD.gen) reachEnd(); },
      onFail: msg => {
        if (gen !== RD.gen) return;
        pause();
        const tok = RD.loadGen;
        // Turns the voice off; carries on reading only if you're still in this text.
        toast(esc(msg), { ms: 7000, action: { label: 'Read without voice', fn: () => { S.prefs.voiceOn = false; save(); if (RD.els && RD.loadGen === tok) { updateVoiceBtn(); pause(); play(); } } } });
      },
    }, RD.end);
    if (!ok) return;
  } else {
    RD.ramp = S.prefs.slowStart ? 8 : 0;
    RD.next = performance.now() + wordDur(RD.i);
    const gen = RD.gen;
    RD.t = setTimeout(() => stepVisual(gen), wordDur(RD.i));
  }
}
function pause() {
  if (!RD.playing) return;
  flushStats();
  RD.playing = false;
  RD.gen++;
  clearTimeout(RD.t);
  clearTimeout(RD.speedT);
  narrStop();
  wakeOff();
  savePos(true);
  setReaderState('paused');
}
const togglePlay = () => (RD.playing ? pause() : play());
// Move to a word. If it was playing, it carries on from there.
function jump(j) {
  if (!RD.M) return;
  const was = RD.playing;
  if (was) pause();
  RD.i = clamp(j, 0, RD.end - 1);
  showWord(RD.i);
  updateProgress(true);
  savePos(true);
  if (was) play(); else renderContext();
}
function backSentence() {
  const M = RD.M;
  const s = sentenceOf(M, RD.i);
  let to = M.sent[s];
  if (RD.i - to <= 1 && s > 0) to = M.sent[s - 1];
  jump(to);
}
function fwdSentence() {
  const M = RD.M;
  const s = sentenceOf(M, RD.i);
  if (s + 1 < M.sent.length && M.sent[s + 1] < RD.end) jump(M.sent[s + 1]);
}
function setSpeed(w) {
  const v = clamp(Math.round(w / 10) * 10, 100, 1000);
  if (v === S.prefs.wpm) return;
  S.prefs.wpm = v;
  updateSpeedUi();
  if (RD.playing && RD.voice) {
    narrSetWpm(v);
    clearTimeout(RD.speedT);
    // Restart the voice from this word at the new speed once you stop sliding.
    RD.speedT = setTimeout(() => { if (RD.playing && RD.voice) { pause(); play(); } }, 450);
  }
  clearTimeout(RD.saveSpeedT);
  RD.saveSpeedT = setTimeout(save, 800);
}
function reachEnd() {
  if (!RD.els || !RD.M) return;
  const M = RD.M, item = RD.item;
  RD.i = RD.end - 1;
  pause();
  showWord(RD.i);
  if (item && RD.id !== '_temp' && item.cut && RD.end < M.n) {
    openSheet(`${sheetHead('That’s the short read')}<p class="lead">You’ve read the main part of <b>${esc(item.title)}</b>. There’s about ${fmtDur((M.n - RD.end) / S.prefs.wpm * 60000)} more in the full article.</p>
      <div class="stack"><button type="button" class="btn primary wide" data-act="more">${icon('play')}Keep reading the full article</button><button type="button" class="btn outline wide" data-act="done">${icon('check')}I’m done</button></div>`, {
      label: 'That’s the short read',
      act: {
        more: (b, e, sh) => { sh.close(); if (!RD.els || RD.M !== M) return; item.cut = 0; item.words = M.n; RD.end = M.n; RD.els.scrub.max = M.n - 1; save(); RD.i = Math.min(RD.i + 1, M.n - 1); showWord(RD.i); play(); },
        done: (b, e, sh) => { sh.close(); if (RD.M === M) finishText(); },
      },
    });
    return;
  }
  finishText();
}
function finishText() {
  if (!RD.els || !RD.M) return;
  const item = RD.item;
  if (item && RD.id !== '_temp') {
    const first = !item.finished;
    if (first) item.finished = Date.now();
    item.pos = 0;
    if (item.wiki) S.recent = [item.wiki].concat(S.recent.filter(t => t !== item.wiki)).slice(0, 12);
    save();
  }
  setReaderState('done');
  const E = RD.els;
  const mins = item && item.ms ? item.ms / 60000 : 0;
  E.done.innerHTML = `${ART.done()}<h2>${RD.id === '_temp' ? 'That’s all of them' : 'Finished'}</h2><p class="lead">${esc(item ? item.title : '')}</p>
    ${item && RD.id !== '_temp' ? `<ul class="done-stats"><li><b class="num">${fmtK(item.read || RD.M.n)}</b><span>words read</span></li><li><b class="num">${mins ? fmtDur(item.ms) : '–'}</b><span>time</span></li><li><b class="num">${mins >= 0.5 ? Math.round((item.read || 0) / mins) : '–'}</b><span>words a minute</span></li></ul>` : ''}
    ${item && item.lic ? `<p class="attrib">${attribution(item)}</p>` : ''}
    <div class="stack"><a class="btn primary wide" href="#/library">${icon('check')}Back to your library</a>
    ${RD.id !== '_temp' ? `<a class="btn outline wide" href="#/shelf">${icon('shelf')}See your shelf</a>` : ''}
    <button type="button" class="btn ghost wide" data-act="again">${icon('redo')}Read it again</button></div>`;
}
function attribution(item) {
  if (item.src === 'wiki') return `From the Wikipedia article <a href="${esc(item.url)}" target="_blank" rel="noopener">${esc(item.wiki || item.title)}</a>, by its contributors. Text available under <a href="https://creativecommons.org/licenses/by-sa/4.0/" target="_blank" rel="noopener">CC BY-SA 4.0</a>. Shortened and reformatted for reading.`;
  if (item.lic === 'pd') return `A public domain text${item.url ? `, from <a href="${esc(item.url)}" target="_blank" rel="noopener">Project Gutenberg</a>` : ''}.`;
  return '';
}

/* ---------- the paused view: the text around where you are ---------- */
function renderContext() {
  const E = RD.els;
  if (!E || !RD.M || RD.playing) return;
  const M = RD.M, p = M.tp[RD.i];
  const last = M.tp[Math.max(0, RD.end - 1)];
  const from = Math.max(0, p - 2), to = Math.min(last, p + 3);
  let h = '';
  for (let q = from; q <= to; q++) {
    const a = M.pStart[q], b = Math.min(M.pStart[q + 1], RD.end);
    let row = '';
    for (let k = a; k < b; k++) {
      const w = wordAt(M, k);
      if (k === RD.i) { const [L, F, R] = splitFocus(w); row += `<span class="cw cur" data-i="${k}">${esc(L)}<b>${esc(F)}</b>${esc(R)}</span> `; } else row += `<span class="cw" data-i="${k}">${esc(w)}</span> `;
    }
    h += `<p class="${M.fl[a] & F_HEAD ? 'ch' : ''}">${row}</p>`;
  }
  E.ctx.innerHTML = h;
  const cur = $('.cur', E.ctx);
  if (cur) E.ctx.scrollTop = Math.max(0, cur.offsetTop - E.ctx.clientHeight * 0.35);
  const w = wordAt(M, RD.i).replace(/^[^\p{L}]+|[^\p{L}'’-]+$/gu, '');
  E.define.hidden = !/\p{L}{2,}/u.test(w);
  E.define.dataset.word = w;
  E.defineTxt.textContent = `Define ${w.length > 18 ? w.slice(0, 17) + '…' : w}`;
}
function setReaderState(st) {
  const E = RD.els;
  if (!E) return;
  E.root.dataset.state = st;
  E.play.innerHTML = st === 'playing' ? icon('pause') : icon('play');
  E.play.setAttribute('aria-label', st === 'playing' ? 'Pause' : 'Read');
  const ctx = st === 'paused' && S.prefs.context;
  E.ctx.hidden = !ctx;
  E.rsvp.hidden = ctx || st === 'done';
  E.tools.hidden = st !== 'paused';
  E.done.hidden = st !== 'done';
  if (ctx) renderContext();
  updateProgress(true);
}
function updateSpeedUi() {
  const E = RD.els;
  if (!E) return;
  E.speed.value = S.prefs.wpm;
  E.wpm.textContent = S.prefs.wpm;
  const v = S.prefs.voiceOn ? currentVoice() : null;
  const max = v ? voiceMax(v.uri) : 0;
  E.note.textContent = v && S.prefs.wpm > max ? `${v.name} reads up to about ${max} wpm` : '';
  E.speed.style.setProperty('--p', `${((S.prefs.wpm - 100) / 900 * 100).toFixed(1)}%`);
  updateProgress(true);
}
function updateVoiceBtn() {
  const E = RD.els;
  if (!E) return;
  const on = S.prefs.voiceOn && !!SYN;
  E.voice.innerHTML = icon(on ? 'volume' : 'mute');
  E.voice.setAttribute('aria-pressed', on);
  E.voice.setAttribute('aria-label', on ? 'Voice on' : 'Voice off');
  E.voice.classList.toggle('on', on);
  updateSpeedUi();
}
function goalRing(size = 26, words = null) {
  const k = todayKey(), w = words === null ? wordsOn(k) : words, g = S.prefs.goal, f = clamp(w / g, 0, 1);
  const r = size / 2 - 3, c = 2 * Math.PI * r;
  return `<svg class="ring" viewBox="0 0 ${size} ${size}" width="${size}" height="${size}" aria-hidden="true"><circle cx="${size / 2}" cy="${size / 2}" r="${r}" class="ring-bg"/>${f > 0 ? `<circle cx="${size / 2}" cy="${size / 2}" r="${r}" class="ring-fg" stroke-dasharray="${(c * f).toFixed(2)} ${c.toFixed(2)}" transform="rotate(-90 ${size / 2} ${size / 2})"/>` : ''}${f >= 1 ? `<path d="M${size * 0.32} ${size * 0.52}l${size * 0.12} ${size * 0.12} ${size * 0.24}-${size * 0.26}" class="ring-tick"/>` : ''}</svg>`;
}
function updateGoalPill() {
  const E = RD.els;
  if (!E) return;
  const k = todayKey(), w = wordsOn(k) + RD.pendW, g = S.prefs.goal;
  E.goal.innerHTML = `${goalRing(26, w)}<span>${w >= g ? `${icon('flame', 'sm')}${streak()}` : fmtInt(g - w)}</span>`;
  E.goal.setAttribute('aria-label', w >= g ? `Daily goal reached. ${streak()} day streak` : `${fmtInt(g - w)} words to go today`);
}

/* ---------- the screen ---------- */
VIEWS.read = {
  title: 'Reading', stage: true, tab: 'library',
  render(id) {
    return `<div class="reader" data-state="loading">
      <header class="rd-top"><button type="button" class="icon-btn" data-act="close" aria-label="Close">${icon('close')}</button>
        <button type="button" class="icon-btn" data-act="contents" aria-label="Contents">${icon('list')}</button>
        <div class="rd-title"><b id="rd-title"></b><small id="rd-chap"></small></div>
        <button type="button" class="goal-pill" id="rd-goal" data-act="goal"></button>
        <button type="button" class="icon-btn" data-act="menu" aria-label="Reading options">${icon('more')}</button></header>
      <div class="rd-bar" aria-hidden="true"><i id="rd-bar"></i></div>
      <div class="rd-stage" id="rd-stage">
        <div class="rsvp" id="rd-rsvp" data-act="toggle">
          <div class="guide top" aria-hidden="true"></div>
          <div class="word" id="rd-word" aria-hidden="true"><span class="wl" id="rd-wl"></span><span class="wf" id="rd-wf"></span><span class="wr" id="rd-wr"></span></div>
          <div class="guide bottom" aria-hidden="true"></div>
          <p class="rd-hint" id="rd-hint">Tap to start</p>
        </div>
        <div class="rd-ctx" id="rd-ctx" hidden></div>
        <div class="rd-done" id="rd-done" hidden></div>
        <p class="rd-loading" id="rd-loading">${icon('book')}Opening…</p>
      </div>
      <div class="rd-tools" id="rd-tools" hidden>
        <button type="button" class="pill" id="rd-define" data-act="define">${icon('book', 'sm')}<span id="rd-define-txt">Define</span></button>
        <button type="button" class="pill" data-act="hl">${icon('mark', 'sm')}Highlight</button>
      </div>
      <footer class="rd-controls">
        <div class="rd-scrub"><input type="range" id="rd-scrub" min="0" max="1" value="0" step="1" aria-label="Position in the text"><span class="rd-pos"><b id="rd-pct">0%</b><span id="rd-left"></span></span></div>
        <div class="rd-speed"><button type="button" class="icon-btn small" data-act="slower" aria-label="Slower">${icon('turtle')}</button>
          <input type="range" id="rd-speed" min="100" max="1000" step="10" value="${S.prefs.wpm}" aria-label="Speed in words a minute">
          <button type="button" class="icon-btn small" data-act="faster" aria-label="Faster">${icon('hare')}</button>
          <output class="wpm" id="rd-wpm-out"><b id="rd-wpm">${S.prefs.wpm}</b> wpm</output></div>
        <p class="rd-note" id="rd-note" aria-live="polite"></p>
        <div class="rd-buttons">
          <button type="button" class="icon-btn" id="rd-voice" data-act="voice" aria-pressed="false">${icon('volume')}</button>
          <button type="button" class="icon-btn" data-act="back" aria-label="Back a sentence">${icon('back')}</button>
          <button type="button" class="play-btn" id="rd-play" data-act="toggle" aria-label="Read">${icon('play')}</button>
          <button type="button" class="icon-btn" data-act="fwd" aria-label="Forward a sentence">${icon('fwd')}</button>
          <button type="button" class="icon-btn" data-act="hlnow" aria-label="Highlight this sentence">${icon('mark')}</button>
        </div>
      </footer>
    </div>`;
  },
  after(view, id) {
    const g = $('.reader', view);
    RD.els = {
      root: g, title: $('#rd-title'), chap: $('#rd-chap'), goal: $('#rd-goal'), bar: $('#rd-bar'), rsvp: $('#rd-rsvp'), word: $('#rd-word'), wl: $('#rd-wl'), wf: $('#rd-wf'), wr: $('#rd-wr'),
      ctx: $('#rd-ctx'), done: $('#rd-done'), tools: $('#rd-tools'), define: $('#rd-define'), defineTxt: $('#rd-define-txt'), scrub: $('#rd-scrub'), pct: $('#rd-pct'), left: $('#rd-left'),
      speed: $('#rd-speed'), wpm: $('#rd-wpm'), note: $('#rd-note'), play: $('#rd-play'), voice: $('#rd-voice'), hint: $('#rd-hint'), loading: $('#rd-loading'),
    };
    const E = RD.els;
    const token = ++RD.loadGen;
    RD.M = null;
    RD.playing = false;
    RD.id = id;
    RD.item = id === '_temp' ? { id: '_temp', title: RD_TEMP_TITLE || 'Reading', read: 0, ms: 0 } : itemById(id);
    updateGoalPill();
    updateVoiceBtn();
    if (!RD.item) { E.loading.innerHTML = `${icon('alert')}This text isn’t in your library any more. <a href="#/library">Go to your library</a>`; return null; }
    E.title.textContent = RD.item.title;
    loadModel(id).then(M => {
      if (token !== RD.loadGen) return;
      if (!M) { E.loading.innerHTML = `${icon('alert')}Couldn’t open this text. <a href="#/library">Go to your library</a>`; return; }
      RD.M = M;
      RD.end = endOf(RD.item, M);
      RD.i = clamp(RD.item.pos || 0, 0, RD.end - 1);
      E.scrub.max = Math.max(1, RD.end - 1);
      E.loading.hidden = true;
      if (RD.item.id !== '_temp') { RD.item.opened = Date.now(); save(); }
      showWord(RD.i);
      E.hint.textContent = RD.i > 0 ? 'Tap to carry on' : 'Tap to start';
      setReaderState('paused');
      if (S.prefs.context && RD.i === 0) { E.ctx.hidden = true; E.rsvp.hidden = false; }
    }).catch(err => { if (token === RD.loadGen) E.loading.innerHTML = `${icon('alert')}Couldn’t open this text (${esc(err.message)}).`; });
    const onScrub = () => {
      if (!RD.M) return;
      const j = +E.scrub.value;
      const c = chapterOf(RD.M, j);
      const pg = chPages(RD.M);
      E.pct.textContent = `${Math.floor(j / Math.max(1, RD.end - 1) * 100)}%`;
      E.left.textContent = [pg && pg.exact && pg.label(j) ? `p. ${pg.label(j)}` : '', c >= 0 ? chName(RD.M, c) : ''].filter(Boolean).join(' · ');
    };
    const onScrubDone = () => { if (!RD.M) return; const j = +E.scrub.value; jump(RD.M.sent[sentenceOf(RD.M, j)]); };
    const onSpeed = () => setSpeed(+E.speed.value);
    E.scrub.addEventListener('input', onScrub);
    E.scrub.addEventListener('change', onScrubDone);
    E.speed.addEventListener('input', onSpeed);
    E.ctx.addEventListener('click', e => { const w = e.target.closest('[data-i]'); if (w) { RD.i = +w.dataset.i; showWord(RD.i); savePos(true); renderContext(); buzz(6); } });
    const onKey = e => {
      if (SHEET || e.target.closest('input, textarea, select') || (e.key === ' ' || e.key === 'Enter') && e.target.closest('button, a')) return;
      if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); togglePlay(); } else if (e.key === 'ArrowLeft') backSentence(); else if (e.key === 'ArrowRight') fwdSentence();
      else if (e.key === 'ArrowUp') { e.preventDefault(); setSpeed(S.prefs.wpm + 10); } else if (e.key === 'ArrowDown') { e.preventDefault(); setSpeed(S.prefs.wpm - 10); } else if (e.key === 'Escape') go('#/library');
    };
    // Reading stops if the app goes to the background (the voice can't carry on there).
    const onVis = () => { if (document.hidden) pause(); };
    const onResize = () => { if (RD.M) showWord(RD.i); };
    document.addEventListener('keydown', onKey);
    document.addEventListener('visibilitychange', onVis);
    window.addEventListener('resize', onResize);
    return () => {
      pause();
      RD.loadGen++;
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('visibilitychange', onVis);
      window.removeEventListener('resize', onResize);
      clearTimeout(RD.saveSpeedT);
      save();
      RD.els = null;
      RD.M = null;
    };
  },
  act: {
    toggle: () => togglePlay(),
    close: () => { pause(); go(RD.id === '_temp' ? '#/highlights' : '#/library'); },
    back: () => backSentence(),
    fwd: () => fwdSentence(),
    slower: () => setSpeed(S.prefs.wpm - 20),
    faster: () => setSpeed(S.prefs.wpm + 20),
    voice: () => {
      if (!SYN) { toast('This browser can’t read aloud.'); return; }
      const was = RD.playing;
      if (was) pause();
      S.prefs.voiceOn = !S.prefs.voiceOn;
      save();
      updateVoiceBtn();
      toast(S.prefs.voiceOn ? `${icon('volume', 'sm')}Voice on: ${esc((currentVoice() || {}).name || '')}` : 'Voice off');
      if (was) play();
    },
    goal: () => {
      flushStats();
      const k = todayKey(), w = wordsOn(k);
      toast(w >= S.prefs.goal ? `${icon('flame', 'sm')}Goal reached today · ${plural(streak(), 'day')} in a row` : `${fmtInt(w)} of ${fmtInt(S.prefs.goal)} words today`);
    },
    menu: () => openReaderMenu(),
    contents: () => openReaderContents(),
    define: a => openDefine(a.dataset.word),
    hl: () => { if (RD.M) addHighlightAt(RD, true); },
    hlnow: () => { if (RD.M) addHighlightAt(RD, !RD.playing); },
    again: () => { RD.i = 0; setReaderState('paused'); showWord(0); play(); },
  },
};
RD.loadGen = 0;

/* ---------- reading options ---------- */
function openReaderMenu() {
  const was = RD.playing;
  if (was) pause();
  const M = RD.M, item = RD.item;
  const chs = M ? M.chapters.filter(c => c.i < RD.end) : [];
  const hlN = item ? S.hl.filter(h => h.doc === item.id).length : 0;
  const html = () => `${sheetHead('Reading options')}
    ${M ? `<section class="set"><button type="button" class="btn outline wide" data-act="contents">${icon(chs.length > 1 ? 'list' : 'search')}${chs.length > 1 ? 'Contents' : 'Search the text'}</button></section>` : ''}
    <section class="set"><h3>Voice</h3><button type="button" class="btn outline wide" data-act="voices">${icon('volume')}${esc(voiceSummary())}</button></section>
    ${lookHtml()}
    ${item && item.id !== '_temp' ? `<section class="set"><h3>This text</h3><div class="stack">
      ${hlN ? `<a class="btn outline wide" href="#/highlights/doc/${esc(item.id)}">${icon('mark')}${plural(hlN, 'highlight')}</a>` : ''}
      <button type="button" class="btn outline wide" data-act="restart">${icon('redo')}Start from the beginning</button>
      <button type="button" class="btn outline wide" data-act="finished">${icon('check')}${item.finished ? 'Mark as not finished' : 'Mark as finished'}</button>
      ${item.lic ? `<p class="attrib">${attribution(item)}</p>` : ''}</div></section>` : ''}`;
  const refresh = sh => { sh.set(html()); if (RD.M && RD.els) { showWord(RD.i); setReaderState(RD.els.root.dataset.state); } };
  const sh = openSheet(html(), {
    cls: 'tall', label: 'Reading options',
    change: (e, s) => lookChange(e, () => refresh(s)),
    act: Object.assign(lookActs(() => refresh(sh)), {
      contents: () => openReaderContents(),
      voices: () => openVoices(),
      restart: (a, e, s) => { s.close(); jump(0); },
      finished: (a, e, s) => { item.finished = item.finished ? 0 : Date.now(); save(); refresh(s); toast(item.finished ? 'Added to your shelf' : 'Marked as not finished'); },
    }),
  });
}
// Typeface and weight are CSS variables on the page, so the reader and the paused text match.
function applyLook() {
  const r = document.documentElement.style;
  r.setProperty('--read-font', FONT_STACK[S.prefs.font]);
  r.setProperty('--read-weight', S.prefs.weight === 'bold' ? 700 : 500);
  document.documentElement.classList.toggle('no-guides', !S.prefs.guides);
}
function voiceSummary() {
  if (!SYN) return 'This browser can’t read aloud';
  const v = currentVoice();
  if (!v) return 'Choose a voice';
  const r = String(v.lang).replace('_', '-').split('-')[1] || '';
  let place = '';
  try { place = /^[A-Z]{2}$/i.test(r) && REGION_NAMES ? REGION_NAMES.of(r.toUpperCase()) : langLabel(v.lang); } catch (e) { place = langLabel(v.lang); }
  if (!/^en/i.test(v.lang)) place = langLabel(v.lang);
  return `${v.name} · ${QUALITY[v.q].label} · ${place.replace('United Kingdom', 'UK').replace('United States', 'US')}`;
}

/* ---------- define a word ---------- */
const DEFS = new Map();
async function openDefine(word) {
  if (!word) return;
  const w = word.toLowerCase();
  const sh = openSheet(`${sheetHead(esc(word))}<p class="muted" id="def-body">Looking it up…</p>`, { label: `Define ${word}` });
  let html;
  try {
    let data = DEFS.get(w);
    if (!data) {
      const r = await fetch(`https://api.dictionaryapi.dev/api/v2/entries/en/${encodeURIComponent(w)}`);
      if (r.status === 404) data = [];
      else if (!r.ok) throw new Error(String(r.status));
      else data = await r.json();
      DEFS.set(w, data);
    }
    const entries = Array.isArray(data) ? data : [];
    const means = [];
    for (const en of entries) for (const m of en.meanings || []) means.push(m);
    const phon = (entries.find(en => en.phonetic) || {}).phonetic || '';
    html = means.length ? `${phon ? `<p class="muted">${esc(phon)}</p>` : ''}${means.slice(0, 4).map(m => `<p class="label">${esc(m.partOfSpeech || '')}</p><ol class="defs">${(m.definitions || []).slice(0, 3).map(d => `<li>${esc(d.definition)}${d.example ? `<br><i>“${esc(d.example)}”</i>` : ''}</li>`).join('')}</ol>`).join('')}
      <p class="hint">From the Free Dictionary API (Wiktionary).</p>`
      : `<p>No definition found for “${esc(word)}”.</p><p class="hint">Tip: touch and hold a word in the paused text, then tap Look Up to use your iPhone’s dictionary.</p>`;
  } catch (e) {
    html = `<p>You need to be online to look words up here.</p><p class="hint">Offline, touch and hold a word in the paused text, then tap Look Up to use your iPhone’s own dictionary.</p>`;
  }
  if (!sh.closed) sh.set(`${sheetHead(esc(word))}${html}`);
}
