/* Lark — text: cleaning text, paragraphs, words, sentences, chapters, the focus letter and how long each word shows */
'use strict';

const F_SENT = 1, F_CLAUSE = 2, F_PARA = 4, F_HEAD = 8;
const ABBR = new Set(['mr', 'mrs', 'ms', 'dr', 'prof', 'sr', 'jr', 'st', 'vs', 'etc', 'eg', 'ie', 'e.g', 'i.e', 'no', 'vol', 'fig', 'figs', 'approx', 'inc', 'ltd', 'co', 'corp', 'mt', 'ft', 'gen', 'gov', 'sen', 'rep', 'rev', 'col', 'lt', 'sgt', 'capt', 'cf', 'ca', 'pp', 'p', 'ed', 'eds', 'est', 'dept', 'univ', 'assn', 'ave', 'rd', 'blvd', 'jan', 'feb', 'mar', 'apr', 'jun', 'jul', 'aug', 'sep', 'sept', 'oct', 'nov', 'dec', 'u.s', 'u.k', 'a.m', 'p.m', 'ph.d', 'b.a', 'm.a', 'al']);
const LETTER = /[\p{L}\p{N}]/u;
const CLOSERS = /["'”’»)\]}*]+$/;

// Tidy pasted or imported text: no soft hyphens, odd spaces or invisible characters.
function tidy(s) {
  return String(s || '').replace(/\r\n?/g, '\n').replace(/[\u00AD\u200B-\u200D\uFEFF\u2060]/g, '').replace(/[\u00A0\u2000-\u200A\u202F\u205F\u3000\t]/g, ' ')
    .replace(/[\u2028\u2029]/g, '\n').replace(/[ ]+\n/g, '\n');
}
const squash = s => s.replace(/\s+/g, ' ').trim();

// Plain text (and light Markdown) to paragraphs. Hard-wrapped lines are joined back into paragraphs.
function textToDoc(raw, opts = {}) {
  let t = tidy(raw);
  const md = opts.md || /^#{1,6}\s|\n#{1,6}\s|\*\*[^*]+\*\*|\[[^\]]+\]\([^)]+\)/.test(t);
  if (md) t = t.replace(/```[^\n]*\n([\s\S]*?)```/g, '$1').replace(/!\[[^\]]*\]\([^)]*\)/g, '').replace(/\[([^\]]+)\]\([^)]*\)/g, '$1');
  const paras = [], heads = [];
  for (const block of t.split(/\n\s*\n+/)) {
    const lines = block.split('\n').map(l => l.trim()).filter(Boolean);
    if (!lines.length) continue;
    const longish = lines.filter(l => l.length > 45).length;
    // Most lines long and not ending a sentence: the text was wrapped to a width, so join it up.
    const wrapped = lines.length > 1 && longish >= Math.ceil(lines.length * 0.6) && lines.slice(0, -1).filter(l => /[.!?:"”]$/.test(l)).length < lines.length * 0.5;
    const out = [];
    if (wrapped) {
      let cur = '';
      for (const l of lines) cur = !cur ? l : /[A-Za-z]-$/.test(cur) && /^[a-z]/.test(l) ? cur.slice(0, -1) + l : `${cur} ${l}`;
      out.push(cur);
    } else out.push(...lines);
    for (let l of out) {
      let head = false, lv = 1;
      if (md) {
        const m = /^(#{1,6})\s+(.*)$/.exec(l);
        if (m) { l = m[2]; head = true; lv = Math.min(3, m[1].length); }
        l = l.replace(/^\s*(?:[-*+•]|\d+[.)])\s+/, '').replace(/^>\s?/, '').replace(/(\*\*|__)(.+?)\1/g, '$2').replace(/(^|\W)[*_]([^*_\n]+)[*_](?=\W|$)/g, '$1$2').replace(/`([^`]+)`/g, '$1');
      }
      l = squash(l);
      if (!l || !LETTER.test(l)) continue;
      if (head) heads.push({ p: paras.length, t: l.slice(0, 200), h: true, lv });
      paras.push(l);
    }
  }
  return { paras, heads };
}
// A title from the first line, if it looks like one.
function guessTitle(paras, fallback = 'Untitled') {
  const f = (paras[0] || '').trim();
  if (f && f.length <= 90 && !/[.,;:]$/.test(f) && f.split(' ').length <= 14) return { title: f, used: true };
  const words = f.split(' ').slice(0, 7).join(' ');
  return { title: words ? words.replace(/[.,;:!?]+$/, '') + (f.split(' ').length > 7 ? '…' : '') : fallback, used: false };
}

/* ---------- HTML (EPUB chapters, web pages, Wikipedia) to paragraphs ---------- */
const BLOCK = new Set(['P', 'DIV', 'LI', 'BLOCKQUOTE', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'PRE', 'DD', 'DT', 'SECTION', 'ARTICLE', 'HEADER', 'FOOTER', 'MAIN', 'UL', 'OL', 'DL', 'TR', 'TD', 'TH', 'TABLE', 'TBODY', 'BODY', 'HTML', 'FIGCAPTION', 'ADDRESS', 'CENTER', 'HR', 'CAPTION', 'DETAILS', 'SUMMARY', 'HGROUP']);
const SKIP = new Set(['SCRIPT', 'STYLE', 'NOSCRIPT', 'TEMPLATE', 'SVG', 'NAV', 'ASIDE', 'FIGURE', 'IMG', 'IFRAME', 'OBJECT', 'VIDEO', 'AUDIO', 'CANVAS', 'BUTTON', 'INPUT', 'SELECT', 'TEXTAREA', 'FORM', 'HEAD', 'TITLE', 'META', 'LINK', 'TABLE', 'MAP', 'RT', 'RP']);
function htmlToDoc(root, opts = {}) {
  const paras = [], heads = [], hp = [];
  let buf = '';
  const flush = lv => {
    for (const piece of buf.split('\n')) {
      const t = squash(piece);
      if (t && LETTER.test(t)) {
        if (lv) { hp.push(paras.length); heads.push({ p: paras.length, t: t.slice(0, 200), h: true, lv }); }
        paras.push(t);
      }
    }
    buf = '';
  };
  const skipEl = el => {
    const n = el.nodeName.toUpperCase();
    if (SKIP.has(n) && !(n === 'TABLE' && opts.tables)) return true;
    if (el.getAttribute && (el.getAttribute('aria-hidden') === 'true' || el.hidden)) return true;
    const t = el.getAttribute && (el.getAttribute('epub:type') || el.getAttribute('role') || '');
    if (/footnote|endnote|rearnote|noteref|pagebreak|doc-pagebreak|doc-noteref|doc-footnote/.test(t)) return true;
    if (n === 'SUP' && el.querySelector && el.querySelector('a')) return true;
    return !!(opts.skip && el.matches && el.matches(opts.skip));
  };
  const walk = node => {
    for (let c = node.firstChild; c; c = c.nextSibling) {
      if (c.nodeType === 3) { buf += c.nodeValue; continue; }
      if (c.nodeType !== 1 || skipEl(c)) continue;
      const n = c.nodeName.toUpperCase();
      if (n === 'BR') { buf += '\n'; continue; }
      if (n === 'MATH') { buf += c.getAttribute('alttext') || ''; continue; }
      if (/^H[1-6]$/.test(n)) { flush(); buf = c.textContent || ''; flush(+n[1]); continue; }
      if (BLOCK.has(n)) { flush(); walk(c); flush(); continue; }
      walk(c);
    }
  };
  walk(root);
  flush();
  return { paras, heads, hp };
}

/* ---------- reading model: every word with where it is in its paragraph ---------- */
// Joins stray punctuation to its word, splits words glued by dashes, and breaks very long strings.
function tokenizePara(p) {
  const out = [];
  const re = /\S+/g;
  let m;
  while ((m = re.exec(p))) {
    let s = m.index;
    const e = s + m[0].length, w = m[0];
    // word—word and word–word: show as two words
    const dash = /[\p{L}\p{N}][—–][\p{L}\p{N}]/u;
    if (dash.test(w)) {
      let k = 0;
      for (const piece of w.split(/(?<=[—–])/)) { out.push([s + k, s + k + piece.length]); k += piece.length; }
      continue;
    }
    if (w.length > 22) {
      // Long strings (links, chemical names): break at - / . _ or every 16 characters.
      let a = 0;
      while (a < w.length) {
        let b = Math.min(w.length, a + 16);
        if (b < w.length) { const cut = w.slice(a + 6, b).search(/[-/._](?!.*[-/._])/); if (cut >= 0) b = a + 6 + cut + 1; }
        out.push([s + a, s + b]);
        a = b;
      }
      continue;
    }
    out.push([s, e]);
  }
  // Punctuation on its own (a spaced dash, an ampersand) goes with the word before it.
  const merged = [];
  for (const t of out) {
    if (!LETTER.test(p.slice(t[0], t[1])) && t[1] - t[0] <= 3) {
      if (merged.length) { merged[merged.length - 1][1] = t[1]; continue; }
    }
    merged.push(t);
  }
  return merged;
}
function isSentenceEnd(w, next) {
  const core = w.replace(CLOSERS, '');
  if (!/[.!?…]$/.test(core)) return false;
  if (/[!?…]$/.test(core)) return true;
  const base = core.slice(0, -1).replace(/^["'“‘(\[]+/, '').toLowerCase();
  if (ABBR.has(base)) return false;
  if (/^\p{Lu}$/u.test(core.slice(0, -1).replace(/^["'“‘(\[]+/, ''))) return false; // an initial: J.
  if (next && /^[a-z]/.test(next)) return false;
  return true;
}
// Builds the reading model for a document. Words are stored in flat arrays to keep long books light.
function buildModel(doc) {
  const P = doc.paras;
  let n = 0;
  const tokLists = P.map(p => { const t = tokenizePara(p); n += t.length; return t; });
  const tp = new Int32Array(n), ts = new Int32Array(n), te = new Int32Array(n), fl = new Uint8Array(n), pStart = new Int32Array(P.length + 1);
  const headParas = new Set(doc.heads.filter(h => h.h).map(h => h.p).concat(doc.hp || []));
  const sStarts = [];
  let i = 0;
  for (let p = 0; p < P.length; p++) {
    pStart[p] = i;
    const toks = tokLists[p], para = P[p];
    let sentOpen = false;
    for (let k = 0; k < toks.length; k++, i++) {
      tp[i] = p; ts[i] = toks[k][0]; te[i] = toks[k][1];
      if (!sentOpen) { sStarts.push(i); sentOpen = true; }
      const w = para.slice(toks[k][0], toks[k][1]);
      const next = k + 1 < toks.length ? para.slice(toks[k + 1][0], toks[k + 1][1]).replace(/^["'“‘(\[]+/, '') : '';
      let f = headParas.has(p) ? F_HEAD : 0;
      if (k === toks.length - 1) { f |= F_PARA | F_SENT; sentOpen = false; } else if (isSentenceEnd(w, next)) { f |= F_SENT; sentOpen = false; } else if (/[,;:—–)]["'”’)]*$/.test(w)) f |= F_CLAUSE;
      fl[i] = f;
    }
  }
  pStart[P.length] = n;
  const sent = Int32Array.from(sStarts);
  // A chapter can start part-way into a paragraph (a heading run into the text): o is where, in characters.
  const wordAtChar = (p, o) => { const t = tokLists[p]; let k = 0; while (k < t.length - 1 && t[k][1] <= o) k++; return pStart[p] + k; };
  const chapters = [];
  for (const h of doc.heads) {
    if (!(h.p >= 0 && h.p < P.length)) continue;
    const i = h.o ? wordAtChar(h.p, h.o) : pStart[h.p];
    if (i >= n || (chapters.length && i <= chapters[chapters.length - 1].i)) continue;
    chapters.push({ t: h.t, i, lv: h.lv || 1, pg: h.pg || '' });
  }
  // Where each page of a PDF starts (PDFs added from version 1.1).
  let pages = null;
  if (doc.pages && doc.pages.length && n) {
    const pw = new Int32Array(doc.pages.length), pl = [];
    doc.pages.forEach(([p, o, lab], k) => { pw[k] = p >= 0 && p < P.length ? Math.min(n - 1, o ? wordAtChar(p, o) : pStart[p]) : k ? pw[k - 1] : 0; pl.push(lab || ''); });
    for (let k = 1; k < pw.length; k++) if (pw[k] < pw[k - 1]) pw[k] = pw[k - 1];
    pages = { pw, pl };
  }
  return { doc, n, tp, ts, te, fl, pStart, sent, chapters, pages, meanF: {} };
}
const wordAt = (M, i) => M.doc.paras[M.tp[i]].slice(M.ts[i], M.te[i]);
// Which sentence a word is in (binary search over sentence starts).
function sentenceOf(M, i) {
  let lo = 0, hi = M.sent.length - 1;
  while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (M.sent[mid] <= i) lo = mid; else hi = mid - 1; }
  return lo;
}
const sentenceRange = (M, s) => [M.sent[s], s + 1 < M.sent.length ? M.sent[s + 1] : M.n];
function chapterOf(M, i) {
  let c = -1;
  for (let k = 0; k < M.chapters.length; k++) if (M.chapters[k].i <= i) c = k; else break;
  return c;
}

/* ---------- the focus letter (optimal recognition point) ---------- */
// The letter the eye should rest on: a little left of the middle of the word, ignoring leading quotes or brackets.
function focusIndex(w) {
  let lead = 0;
  while (lead < w.length && !LETTER.test(w[lead])) lead++;
  if (lead >= w.length) return 0;
  let len = 0;
  for (let k = lead; k < w.length; k++) if (LETTER.test(w[k]) || w[k] === '\'' || w[k] === '’' || w[k] === '-') len++; else break;
  const off = len <= 1 ? 0 : len <= 5 ? 1 : len <= 9 ? 2 : len <= 13 ? 3 : 4;
  // Don't land on an apostrophe or hyphen.
  let at = lead + off;
  while (at > lead && !LETTER.test(w[at])) at--;
  return at;
}

/* ---------- timing ---------- */
const PAUSE_F = { off: 0, short: 0.55, normal: 1, long: 1.6 };
// How long a word stays up, relative to an ordinary word: longer words, numbers and punctuation get a little more.
function wordFactor(M, i) {
  const w = wordAt(M, i);
  const pf = PAUSE_F[S.prefs.pauses];
  let len = 0;
  for (const ch of w) if (LETTER.test(ch)) len++;
  let f = 1;
  if (len > 7) f += Math.min(0.7, (len - 7) * 0.07);
  if (/\d/.test(w)) f += 0.3;
  const g = M.fl[i];
  if (g & F_PARA) f += 1.5 * pf;
  else if (g & F_SENT) f += 0.9 * pf;
  else if (g & F_CLAUSE) f += 0.45 * pf;
  if (g & F_HEAD) f += 0.4;
  return f;
}
// The average factor for a document (sampled for big books), so "300 words a minute" really is 300 on average.
function meanFactor(M) {
  const key = S.prefs.pauses;
  if (M.meanF[key]) return M.meanF[key];
  const step = Math.max(1, Math.floor(M.n / 20000));
  let t = 0, c = 0;
  for (let i = 0; i < M.n; i += step) { t += wordFactor(M, i); c++; }
  return (M.meanF[key] = c ? t / c : 1);
}
const wordMs = (M, i, wpm) => (60000 / wpm) * wordFactor(M, i) / meanFactor(M);
const countWords = doc => doc.paras.reduce((t, p) => t + tokenizePara(p).length, 0);
