/* Lark — chapters: a text's contents. Taken from the guide's own contents page when it has one (each entry is found
   at its heading in the text), else from the PDF's bookmarks or the book's contents, else from headings such as
   "Topic 3" or "2.1". Also pages: exact for PDFs added from version 1.1, estimated from the contents page before that.
   Plain logic with no screen work, so it can be tested on its own. */
'use strict';

const CHAP_V = 2; // raised when chapter finding improves, so texts saved earlier are looked at again
const CH_KINDS = new Set(['part', 'book', 'volume', 'chapter', 'module', 'unit', 'topic', 'lesson', 'section', 'week', 'session', 'theme', 'block', 'lecture', 'tutorial', 'workshop', 'practical', 'lab', 'appendix']);
const CH_TOP = new Set(['part', 'book', 'volume']);
const CH_QUAL = new Set(['study', 'learning']);
const CH_NUMW = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19, twenty: 20 };
const CH_STOP = new Set(['and', 'the', 'of', 'a', 'an']);
// Words a number follows when it's a label rather than a page number ("Activity 3", "Year 12").
const CH_LABELW = new Set([...CH_KINDS, 'figure', 'fig', 'table', 'activity', 'exercise', 'question', 'task', 'example', 'step', 'worksheet', 'quiz', 'year', 'grade', 'stage', 'phase', 'no', 'number', 'version', 'edition', 'term', 'semester', 'trimester', 'level', 'day']);
const CH_BACK = /^(glossary|index|answers?|solutions?|worked solutions?|references|reference list|bibliography|further reading|reading list|appendix|appendices|acknowledgements?|acknowledgments?|about the authors?|credits|resources|useful (links|resources)|key terms|formula sheet|conclusion|final words|abbreviations|list of (figures|tables))\b/;
const CH_TOCHEADS = ['table of contents', 'contents at a glance', 'brief contents', 'detailed contents', 'summary of contents', 'overview of contents', 'course contents', 'unit contents',
  'subject contents', 'module contents', 'topic contents', 'session contents', 'chapter contents', 'guide contents', 'contents page', 'contents', 'what s inside', 'whats inside', 'in this guide', 'in this book',
  'in this unit', 'in this module', 'in this topic', 'in this session', 'in this chapter', 'in this workbook']
  .map(s => s.split(' ')).sort((a, b) => b.length - a.length);
const CH_MINI = /^(in this (unit|module|topic|session|chapter)|(unit|module|topic|session|chapter) contents)$/;
const CH_TOK = /[\p{L}\p{N}]+(?:\.[\p{N}]+)*/gu;
const CH_LEAD = /(?:\s*[.·•‧⋅∙]\s*){4,}|(?:\s*…\s*){2,}|_{4,}/g; // dot leaders between a title and its page number
const CH_LEAD1 = new RegExp(CH_LEAD.source);
const chOwn = (o, k) => Object.prototype.hasOwnProperty.call(o, k);

/* ---------- words, numbers and labels ---------- */
function chToRoman(n) {
  let s = '';
  for (const [v, r] of [[1000, 'm'], [900, 'cm'], [500, 'd'], [400, 'cd'], [100, 'c'], [90, 'xc'], [50, 'l'], [40, 'xl'], [10, 'x'], [9, 'ix'], [5, 'v'], [4, 'iv'], [1, 'i']]) while (n >= v) { s += r; n -= v; }
  return s;
}
function chRoman(s) {
  if (!/^[ivxlcdm]{1,9}$/.test(s)) return 0;
  const V = { i: 1, v: 5, x: 10, l: 50, c: 100, d: 500, m: 1000 };
  let t = 0;
  for (let k = 0; k < s.length; k++) { const a = V[s[k]], b = V[s[k + 1]] || 0; t += a < b ? -a : a; }
  return t > 0 && t < 4000 && chToRoman(t) === s ? t : 0;
}
// Lower case words and numbers ("1.2" stays together), with accents and ligatures undone.
const chToks = s => String(s).normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().match(CH_TOK) || [];
function chNum(t) {
  if (/^\d{1,3}(?:\.\d{1,3}){0,3}$/.test(t)) return t.split('.').map(Number).join('.');
  if (chOwn(CH_NUMW, t)) return String(CH_NUMW[t]);
  const r = chRoman(t);
  if (r && r < 60) return String(r);
  return /^[a-z]$/.test(t) ? t : '';
}
// "Topic 3", "Study session 2", "Part IV", "Appendix B", "2.1": a label at the start of a heading.
function chLabel(tk) {
  if (!tk.length) return null;
  const i = CH_QUAL.has(tk[0]) && CH_KINDS.has(tk[1]) ? 1 : 0;
  if (CH_KINDS.has(tk[i]) && tk.length > i + 1) {
    const num = chNum(tk[i + 1]);
    if (num) return { kind: tk[i], num, depth: num.split('.').length, n: i + 2 };
  }
  if (/^\d{1,3}(?:\.\d{1,3}){0,3}$/.test(tk[0])) { const num = chNum(tk[0]); return { kind: '', num, depth: num.split('.').length, n: 1 }; }
  return null;
}
const chCore = (tk, lab) => tk.slice(lab ? lab.n : 0).filter(t => !CH_STOP.has(t));
const chSameLab = (a, b) => a.num === b.num && (a.kind === b.kind || !a.kind || !b.kind);
const chStarts = (a, b) => { if (b.length > a.length) return false; for (let k = 0; k < b.length; k++) if (a[k] !== b[k]) return false; return true; };
// A page number on a contents line: 12, or front-matter pages in small roman numerals (ix). Roman pages sort first.
function chPageVal(w) {
  const t = String(w).replace(/^[([]+|[)\],;]+$/g, '');
  if (/^\d{1,4}$/.test(t)) return +t <= 3000 ? +t : null;
  if (/^[ivxl]{1,7}$/.test(t)) { const r = chRoman(t); if (r && r < 50) return r - 1000; }
  const m = /^(\d{1,2})[-–](\d{1,3})$/.exec(t); // pages numbered by chapter: 3-12
  if (m) return 4000 + +m[1] * 1000 + +m[2];
  return null;
}
const chPageText = (w, v) => (v < 0 ? String(w).replace(/[^ivxl]/g, '') : v >= 4000 ? String(w).replace(/[^\d–-]/g, '').replace('–', '-') : String(v));
const chLeaders = s => (String(s).match(CH_LEAD) || []).length;
const chEnded = s => /[.!?]["”’)]?$/.test(s);
// Where the text continues after its first n words (and the spaces or punctuation after them).
function chAfterWords(s, n) {
  const re = /[\p{L}\p{N}]+(?:\.[\p{N}]+)*/gu;
  let m, k = 0, end = 0;
  while (k < n && (m = re.exec(s))) { k++; end = re.lastIndex; }
  return end + s.slice(end).match(/^[^\p{L}\p{N}]*/u)[0].length;
}

/* ---------- each paragraph, ready to compare with a contents entry ---------- */
function chPrep(doc) {
  const hp = new Set(doc.hp || []);
  for (const h of doc.heads) if (h.h) hp.add(h.p);
  return doc.paras.map((s, q) => {
    const full = s.length <= 320;
    const tk = chToks(full ? s : s.slice(0, 320));
    if (!full) tk.pop(); // the cut may split the last word
    const lab = chLabel(tk);
    return { tk, lab, core: chCore(tk, lab), full, hp: hp.has(q) };
  });
}

/* ---------- the contents page ---------- */
// 2: certainly contents lines (dot leaders), 1: looks like contents (entries ending in page numbers), 0: ordinary text.
function chTocish(t) {
  const s = t.trim();
  if (!s) return 0;
  const lead = chLeaders(s);
  if (lead >= 2 || (lead === 1 && /\S\s*$/.test(s) && chPageVal(s.split(/\s+/).pop()) !== null)) return 2;
  const w = s.split(/\s+/);
  if (w.length === 1 && chPageVal(w[0]) !== null) return 1; // a contents table: the page number in a cell of its own
  if (w.length >= 2 && w.length <= 24 && chPageVal(w[w.length - 1]) !== null && /\p{L}/u.test(s)) return 1;
  // Entries run together: page numbers followed by the next title, often, near the start (text after them is fine:
  // Lark 1.0 ran the first page of the guide on after its contents).
  const head = w.slice(0, 80);
  let ends = 0;
  for (let k = 1; k < head.length; k++) if (chPageVal(head[k - 1]) !== null && /^[\p{Lu}\d"“‘(]/u.test(head[k])) ends++;
  if (head.length >= 8 && ends / head.length >= 0.06 && (ends >= 4 || !chEnded(s))) return 1;
  return 0;
}
function chTocBlock(doc, st) {
  const N = doc.paras.length;
  let last = -1, neutral = 0, top = -Infinity;
  for (let q = st.q; q < N; q++) {
    const t = q === st.q && st.off ? doc.paras[q].slice(st.off) : doc.paras[q];
    const v = chTocish(t);
    // Page numbers only go up: a heading after the contents that ends in a number ("Topic 1"), or a module's own
    // list of sections straight after the guide's contents, isn't part of it.
    const pg = chPageVal(t.trim().split(/\s+/).pop());
    if (v && (pg === null || pg >= top)) { last = q; neutral = 0; if (pg !== null) top = Math.max(top, pg); continue; }
    // A list of figures or tables after the contents isn't part of it.
    if (/^\s*list of (figures|tables|illustrations|diagrams|maps|charts|plates)\b/i.test(t)) break;
    // Short lines in between: a part heading, "Contents (continued)", or a line introducing the list.
    if (t.trim().split(/\s+/).length <= 12 && !chEnded(t.trim()) && neutral < 3) { neutral++; continue; }
    break;
  }
  return last >= st.q ? { a: st.q, off: st.off, b: last } : null;
}
// Contents pages near the start: after a "Contents" heading, or a run of dot leaders.
function chTocBlocks(doc, P) {
  const N = doc.paras.length, lim = Math.min(N, Math.max(80, Math.ceil(N * 0.3)), 5000);
  const tiSet = doc.ti && doc.ti.length ? new Set(doc.ti.map(x => x[0])) : null; // contents lines the PDF import marked
  const blocks = [];
  let after = -1;
  for (let q = 0; q < N; q++) {
    if (q <= after) continue;
    const tk = P[q].tk;
    const head = CH_TOCHEADS.find(h => chStarts(tk, h));
    const mini = !!head && CH_MINI.test(head.join(' '));
    // The guide's contents is near the start; a module's own list ("In this module") can be anywhere.
    if (q >= lim && !mini) continue;
    let st = null;
    if (head) st = P[q].full && tk.length <= head.length + 1 ? { q: q + 1, off: 0 } : { q, off: chAfterWords(doc.paras[q], head.length) };
    else if (chLeaders(doc.paras[q]) >= 3 || (tiSet && tiSet.has(q) && tiSet.has(q + 1) && tiSet.has(q + 2))) st = { q, off: 0 };
    if (!st || st.q >= N) continue;
    const blk = chTocBlock(doc, st);
    if (blk) { blk.mini = mini; blocks.push(blk); after = blk.b; }
  }
  return blocks;
}
// One contents entry: the words between the last page number and this one. Scored so the best split wins.
function chEntry(items, s, e, pvPrev, pvCur, lowPen) {
  const ws = [];
  let lead = false, inner = false;
  for (let k = s; k < e; k++) {
    const it = items[k];
    if (it.t === 1) { lead = true; continue; }
    if (it.t === 2) continue;
    if (lead && ws.length) inner = true;
    lead = false;
    ws.push(it.w);
    if (ws.length > 31) return null; // too long for a title (31: a trailing "page" word comes off below)
  }
  const pw = ws.length > 1 && /^(p|pp|pg|page)\.?$/i.test(ws[ws.length - 1]);
  if (pw) ws.pop();
  if (!ws.length || ws.length > 30 || !ws.some(w => /\p{L}/u.test(w))) return null;
  if (pvPrev !== null && pvCur < pvPrev) return null;
  let v = 1;
  if (lead || pw) v += 1.5;
  if (inner) v -= 1;
  v += /^[\p{Lu}\d"“‘'(]/u.test(ws[0]) ? 0.3 : -lowPen;
  const lw = ws[ws.length - 1].toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
  if (!lead && !pw && CH_LABELW.has(lw)) v -= ws.length === 1 ? 2 : 1.5;
  if (!lead && /^\d+$/.test(lw)) v -= 0.8;
  if (ws.length > 15) v -= 0.5;
  if (pvPrev !== null && pvCur - pvPrev > 200) v -= 0.5;
  return { v, ws };
}
// "Part 1 Foundations Chapter 1 Cells" (a part heading with no page number, run into the next entry): split it. There
// must be a title between the two labels, so "Module 4 Topic 2" stays one entry.
function chSplitInner(ws) {
  const low = ws.map(w => w.toLowerCase().replace(/[^\p{L}\p{N}.]/gu, '').replace(/\.$/, ''));
  const n0 = CH_KINDS.has(low[0]) && chNum(low[1] || '') ? 2 : /^\d/.test(low[0]) ? 1 : 0;
  if (!n0) return [ws];
  for (let k = n0 + 1; k < ws.length - 1; k++) {
    if (/^\p{Lu}/u.test(ws[k]) && CH_KINDS.has(low[k]) && chNum(low[k + 1]) && !CH_STOP.has(low[k - 1]) && !/^(to|in|on|for|with|see)$/.test(low[k - 1])) return [ws.slice(0, k), ...chSplitInner(ws.slice(k))];
  }
  return [ws];
}
// Reads the entries of a contents page. Dot leaders make it easy; without them the page numbers are told apart
// from numbers in titles by trying every split and keeping the best (page numbers only go up).
function chTocParse(doc, blk) {
  const items = [], lineAt = []; // lineAt: where each item's line (paragraph) starts
  for (let q = blk.a; q <= blk.b; q++) {
    const s = (q === blk.a && blk.off ? doc.paras[q].slice(blk.off) : doc.paras[q]).replace(CH_LEAD, ' \u0001 ');
    const first = items.length;
    for (const w of s.split(/\s+/)) if (w) { items.push({ w, t: w === '\u0001' ? 1 : 0, q }); lineAt.push(first); }
    items.push({ w: '', t: 2, q });
    lineAt.push(first);
  }
  const cand = [], pv = [];
  for (let k = 0; k < items.length; k++) if (!items[k].t) { const v = chPageVal(items[k].w); if (v !== null) { cand.push(k); pv.push(v); } }
  const n = cand.length;
  if (n < 2) return [];
  // Titles start with a capital or a number, unless this whole contents page is in lower case.
  let lowN = 0, allN = 0;
  for (const k of cand) { const nx = items[k + 1]; if (nx && !nx.t && /\p{L}/u.test(nx.w[0] || '')) { allN++; if (/^\p{Ll}/u.test(nx.w)) lowN++; } }
  const lowPen = allN >= 3 && lowN / allN > 0.6 ? 0 : 1.5;
  // The first entry starts with its line (or the line before, when the page number sits on a line of its own).
  const startOf = e => {
    const s = lineAt[e];
    return s === e && s > 0 ? lineAt[s - 1] : s;
  };
  const dp = new Float64Array(n).fill(-Infinity), back = new Int32Array(n).fill(-2);
  let best = -1;
  for (let j = 0; j < n; j++) {
    const e = cand[j];
    const endBonus = !items[e + 1] || items[e + 1].t === 2 ? 0.6 : 0;
    const r0 = chEntry(items, startOf(e), e, null, pv[j], lowPen);
    if (r0) { dp[j] = r0.v + endBonus; back[j] = -1; }
    for (let a = j - 1; a >= 0 && e - cand[a] <= 64; a--) {
      if (dp[a] === -Infinity) continue;
      const r = chEntry(items, cand[a] + 1, e, pv[a], pv[j], lowPen);
      if (r && dp[a] + r.v + endBonus > dp[j]) { dp[j] = dp[a] + r.v + endBonus; back[j] = a; }
    }
    if (dp[j] > -Infinity && (best < 0 || dp[j] > dp[best])) best = j;
  }
  if (best < 0) return [];
  const path = [];
  for (let j = best; j >= 0; j = back[j]) path.push(j);
  path.reverse();
  const out = [];
  let prev = -1;
  for (const j of path) {
    const e = cand[j];
    const s = prev < 0 ? 0 : cand[prev] + 1;
    prev = j;
    // Lines without a page number before an entry: a part heading becomes an entry of its own; anything else
    // (a line introducing the list) is left out.
    const segs = [[]];
    for (let k = s; k < e; k++) { const it = items[k]; if (it.t === 2) { if (segs[segs.length - 1].length) segs.push([]); } else if (!it.t) segs[segs.length - 1].push(it); }
    if (!segs[segs.length - 1].length) segs.pop();
    if (!segs.length) continue;
    for (let g = 0; g < segs.length - 1; g++) {
      const seg = segs[g];
      if (seg.length <= 10 && /^[\p{Lu}\d]/u.test(seg[0].w) && seg.some(it => /\p{L}/u.test(it.w)) && !/[:.]$/.test(seg[seg.length - 1].w)) out.push({ ws: seg.map(it => it.w), pg: '', pv: null, q: seg[0].q });
    }
    const ws = segs[segs.length - 1].map(it => it.w);
    if (ws.length > 1 && /^(p|pp|pg|page)\.?$/i.test(ws[ws.length - 1])) ws.pop();
    const parts = chSplitInner(ws);
    parts.forEach((p, k) => out.push(k < parts.length - 1 ? { ws: p, pg: '', pv: null, q: items[e].q } : { ws: p, pg: chPageText(items[e].w, pv[j]), pv: pv[j], q: items[e].q }));
  }
  // Text after the last entry, in the same paragraph: the guide's first page run on after its contents (Lark 1.0).
  const e = cand[path[path.length - 1]];
  let k = 0;
  for (let x = e + 1; x < items.length && items[x].t !== 2; x++) if (!items[x].t) k++;
  let tail = null;
  if (k) {
    const q = items[e].q, base = q === blk.a ? blk.off : 0;
    const ws = Array.from(doc.paras[q].slice(base).matchAll(/\S+/g));
    if (ws.length >= k) tail = { q, o: base + ws[ws.length - k].index };
  }
  out.tail = tail;
  return out;
}
function chTocEntries(raw) {
  const E = [];
  for (const r of raw) {
    const title = squash(r.ws.join(' ')).replace(/^[•·▪■►*]+\s*/, '').replace(/[\s:;,|–—-]+$/, '');
    const tk = chToks(title);
    const lab = chLabel(tk);
    const core = chCore(tk, lab);
    if ((!core.length && !lab) || core.length > 24) continue;
    if (/^(figure|fig|table|diagram|photo|image|plate|map|chart|graph)$/.test(tk[0]) && tk[1] && /^\d/.test(tk[1])) continue; // captions
    if (!r.pg && tk.length === 1 && /^(section|sections|page|pages|pg|topic|topics|chapter|chapters|title|contents|no|number|unit|units|module|modules|week|weeks|lesson|lessons)$/.test(tk[0])) continue; // a table's column heading
    E.push({ title: title.slice(0, 200), tk, lab, core, pg: r.pg, pv: r.pv, q: r.q, lv: 1 });
  }
  // The heading of the contents page itself is not an entry.
  return E.filter((e, k) => !(k === 0 && CH_TOCHEADS.some(h => h.join(' ') === e.tk.join(' '))));
}
// Levels: Part > Chapter/Module/Topic... > 2.1 > 2.1.1. Entries without numbers sit with the entry they follow
// (a topic's "Summary"), except front and back matter (a Preface before the first part, Glossary, Answers...).
function chLevels(E, ind) {
  const main = (E.find(e => e.lab && e.lab.kind && !CH_TOP.has(e.lab.kind) && e.lab.kind !== 'appendix' && e.lab.depth === 1) || {}).lab;
  const mainKind = main ? main.kind : '';
  for (const e of E) {
    const l = e.lab;
    if (!l) { e.d = null; continue; }
    if (CH_TOP.has(l.kind)) e.d = 0;
    else if (l.kind === 'appendix') e.d = 1;
    else if (l.depth > 1) e.d = l.depth;
    else if (l.kind && mainKind && l.kind !== mainKind) e.d = 2;
    else e.d = 1;
  }
  const topD = E.some(e => e.d === 0) ? 0 : 1;
  // How far each contents line is indented, when the PDF told us (imports from version 1.1).
  let rank = null;
  if (ind) {
    const xs = E.map(e => ind.get(e.q)).filter(x => x !== undefined);
    if (xs.length >= E.length * 0.6) {
      const cl = [];
      for (const x of Array.from(new Set(xs.map(Math.round))).sort((a, b) => a - b)) if (!cl.length || x - cl[cl.length - 1] > 4) cl.push(x);
      if (cl.length >= 2) rank = x => { let k = 0; while (k + 1 < cl.length && x >= cl[k + 1] - 2) k++; return topD + Math.min(k, 2); };
    }
  }
  // Entries without numbers between two chapters are part of the one before ("Summary"); after the last chapter
  // they are too, unless no chapter had any (then "Exam tips" after Topic 15 is a chapter of its own).
  const lastNum = E.reduce((k, e, i) => (e.d !== null && e.d <= 1 ? i : k), -1);
  const between = E.some((e, i) => e.d === null && i < lastNum && E.slice(0, i).some(x => x.d !== null));
  let last = null; // the last entry with a number
  E.forEach((e, i) => {
    if (e.d !== null) { last = e; return; }
    const x = rank ? ind.get(e.q) : undefined;
    if (x !== undefined) e.d = rank(x);
    else if (!last || CH_BACK.test(e.tk.join(' ')) || (i > lastNum && !between && last.d <= 1)) e.d = topD;
    else e.d = last.d === 0 ? 1 : 2;
  });
  const min = Math.min(...E.map(e => e.d));
  for (const e of E) e.lv = Math.max(1, Math.min(3, e.d - min + 1));
}
// Does a paragraph start with these words and then a capital (a heading run into the text: "Summary Cells are...")?
function chNextCap(s, tk) {
  if (!tk.length) return false;
  const re = new RegExp(`^[^\\p{L}\\p{N}]*${tk.map(t => t.replace(/\./g, '\\.')).join('[^\\p{L}\\p{N}]+')}(?![\\p{L}\\p{N}])[^\\p{L}\\p{N}]*([\\s\\S])`, 'iu');
  const m = re.exec(s.normalize('NFKD').replace(/[\u0300-\u036f]/g, ''));
  return !!m && /[\p{Lu}\d]/u.test(m[1]);
}
// Finds each entry at its heading in the text. Every entry may match several places ("Summary" ends each topic),
// so the places are chosen together: in order, preferring real headings (best total).
function chAlign(doc, P, E, from, skip, tail) {
  const N = doc.paras.length;
  const byFirst = new Map(), byLab = new Map();
  const add = (m, k, q) => { let a = m.get(k); if (!a) m.set(k, a = []); a.push(q); };
  for (let q = from; q < N; q++) {
    if (skip(q)) continue;
    if (P[q].core.length) add(byFirst, P[q].core[0], q);
    if (P[q].lab) add(byLab, P[q].lab.num, q);
  }
  // The text run on after the contents (see chTocParse) can hold the first heading.
  let T = null;
  if (tail) {
    const s = doc.paras[tail.q].slice(tail.o);
    const tk = chToks(s.slice(0, 320));
    const lab = chLabel(tk);
    T = { s, lab, core: chCore(tk, lab) };
  }
  const cands = [];
  const low = [];
  const lowOf = q => low[q] || (low[q] = doc.paras[q].toLowerCase());
  let midLeft = 60; // headings run into paragraphs are looked for at most this many times (it's the slow search)
  E.forEach((e, ei) => {
    const list = new Map();
    let labelled = false; // a line starting with this entry's number was found
    const put = (q, o, w, h, lab) => { const key = q * 1e6 + o; const x = list.get(key); if (lab) labelled = true; if (!x || x.w < w) list.set(key, { e: ei, q, o, w, h, key }); };
    const c = e.core;
    if (T && c.length && chStarts(T.core, c) && (!e.lab || !T.lab || chSameLab(e.lab, T.lab))) {
      const w = c.length >= 2 || e.lab ? 2 : chNextCap(T.s, e.tk) ? 1.5 : 0;
      if (w) put(tail.q, tail.o, w, false, !!(e.lab && T.lab));
    }
    if (c.length) {
      for (const q of byFirst.get(c[0]) || []) {
        const pq = P[q];
        if (e.lab && pq.lab && !chSameLab(e.lab, pq.lab)) continue;
        let w = 0, exact = false;
        if (chStarts(pq.core, c)) {
          exact = pq.full && pq.core.length <= c.length + 2;
          // A one-word title ("Summary") run into its paragraph counts only when a new sentence follows it.
          w = exact ? 3 : c.length >= 2 || e.lab ? 2 : chNextCap(doc.paras[q], e.tk) ? 1.5 : 0;
        } else if (pq.full && pq.core.length >= 2 && pq.core.length >= c.length * 0.6 && chStarts(c, pq.core)) { w = 2; exact = true; }
        if (!w) continue;
        if (e.lab && pq.lab) w += 0.5; else if (e.lab || pq.lab) w -= 0.5;
        if (pq.hp) w += 1;
        put(q, 0, w, exact, !!(e.lab && pq.lab));
        // "Topic 3" on a line of its own just before the title: start there.
        const pr = q - 1 >= from && !skip(q - 1) ? P[q - 1] : null;
        if (pr && pr.lab && pr.full && !pr.core.length && (!e.lab || chSameLab(e.lab, pr.lab))) put(q - 1, 0, w + (e.lab ? 1 : 0.25), true, !!e.lab);
      }
    }
    if (e.lab) {
      for (const q of byLab.get(e.lab.num) || []) {
        const pq = P[q];
        if (chSameLab(e.lab, pq.lab) && pq.full && pq.core.length <= 12 && (e.lab.kind || pq.lab.kind || pq.hp || !c.length)) put(q, 0, pq.hp ? 2 : 1.5, true, true);
      }
    }
    // The heading run into a paragraph ("...the end of the last part. 1.2 Cell structure Cells are..."), looked for when
    // nothing better turned up: numbered entries by their number; others only between two sentences, with a capital
    // after them ("...the right terms. Glossary Remember that...").
    if (c.length && (e.lab ? !labelled : !list.size) && midLeft-- > 0) {
      const words = e.tk.slice(0, Math.min(e.tk.length, (e.lab ? e.lab.n : 0) + 6)).map(t => t.replace(/[.]/g, '\\.'));
      const re = new RegExp(`(${e.lab ? '^|' : ''}[.!?${e.lab ? ':;' : ''}]["”’)]?\\s+)${words.join('[^\\p{L}\\p{N}]+')}(?![\\p{L}\\p{N}])`, 'giu');
      const key = e.lab ? e.lab.kind || e.lab.num : c[0];
      let found = 0;
      for (let q = from; q < N && found < 40; q++) {
        if (skip(q) || lowOf(q).indexOf(key) < 0) continue;
        const s = doc.paras[q];
        re.lastIndex = 0;
        for (let m = re.exec(s); m; m = re.exec(s)) {
          const o = m.index + m[1].length;
          if (!e.lab) {
            const next = s.slice(m.index + m[0].length).match(/^[^\p{L}\p{N}]*([\s\S]?)/u)[1];
            if (!/[\p{Lu}\d]/u.test(s[o]) || (e.tk.length <= words.length && next && !/[\p{Lu}\d]/u.test(next))) continue;
          }
          put(q, o, e.lab ? (o ? 2 : 2.5) : 1, false);
          found++;
          break;
        }
      }
    }
    const arr = Array.from(list.values()).sort((a, b) => a.key - b.key).slice(0, 400);
    for (const x of arr) cands.push(x);
  });
  if (!cands.length) return [];
  // The best set of places in order: a running best over earlier places (a Fenwick tree of maxima).
  cands.sort((a, b) => a.e - b.e || b.key - a.key);
  const keys = Array.from(new Set(cands.map(c => c.key))).sort((a, b) => a - b);
  const rank = new Map();
  keys.forEach((k, i) => rank.set(k, i + 1));
  const K = keys.length;
  const bv = new Float64Array(K + 1), bi = new Int32Array(K + 1).fill(-1);
  const par = new Int32Array(cands.length);
  const query = r => { let v = 0, id = -1; for (; r > 0; r -= r & -r) if (bi[r] >= 0 && bv[r] > v) { v = bv[r]; id = bi[r]; } return [v, id]; };
  cands.forEach((c, k) => {
    const r = rank.get(c.key);
    const [v, id] = query(r - 1);
    const val = v + c.w - (c.q / N) * 0.01; // earlier places win ties
    par[k] = id;
    for (let x = r; x <= K; x += x & -x) if (bi[x] < 0 || val > bv[x]) { bv[x] = val; bi[x] = k; }
  });
  const chosen = [];
  for (let id = query(K)[1]; id >= 0; id = par[id]) chosen.push(cands[id]);
  return chosen.reverse();
}
function chFromContents(doc, P, blk, skip) {
  const raw = chTocParse(doc, blk);
  const E = chTocEntries(raw);
  if (E.length < 2) return null;
  chLevels(E, doc.ti && doc.ti.length ? new Map(doc.ti) : null);
  const chosen = chAlign(doc, P, E, blk.b + 1, skip, raw.tail);
  const heads = chosen.map(c => { const e = E[c.e]; const h = { p: c.q, t: e.title, h: c.h, lv: e.lv }; if (c.o) h.o = c.o; if (e.pg) h.pg = e.pg; return h; });
  chFixParents(heads, chosen.map(c => E[c.e].lab));
  return { heads, ok: heads.length >= 2 && (heads.length >= E.length * 0.5 || heads.length >= 8), total: E.length };
}
// A numbered section whose chapter wasn't found ("3.1" with no "Topic 3") goes to the top level, not under Topic 2.
function chFixParents(heads, labs) {
  let top = null;
  heads.forEach((h, k) => {
    const l = labs[k];
    if (h.lv === 1) { top = l; return; }
    if (l && l.depth > 1 && top && /^\d+$/.test(top.num) && l.num.split('.')[0] !== top.num) h.lv = 1;
    if (k === 0) h.lv = 1;
  });
}

/* ---------- headings such as "Topic 3", "Module 2: Cells" or "2.1 Cell parts" ---------- */
function chFromPatterns(doc, P, from, skip) {
  const N = doc.paras.length;
  const hits = [];
  for (let q = from; q < N; q++) {
    const pq = P[q], l = pq.lab;
    if (!l || !pq.full || skip(q)) continue;
    const s = doc.paras[q].trim();
    if (l.kind) {
      if (pq.core.length > 12 && !pq.hp) continue;
      if (chEnded(s) && pq.core.length > 3) continue; // a sentence, not a heading
      let t = s;
      const nx = q + 1 < N ? P[q + 1] : null;
      // "Module 1" on its own line takes the next line as its title, unless that's "In this module" or a numbered line.
      const nxText = nx ? nx.tk.join(' ') : '';
      if (!pq.core.length && nx && nx.full && nx.core.length && nx.core.length <= 12 && !nx.lab && !chEnded(doc.paras[q + 1].trim()) && !CH_TOCHEADS.some(h => h.join(' ') === nxText)) t = `${s.replace(/[\s:.–—-]+$/, '')}: ${doc.paras[q + 1].trim()}`;
      hits.push({ q, kind: l.kind, num: l.num, depth: l.depth, t, hp: pq.hp });
    } else {
      if (!pq.core.length || pq.core.length > 12 || /[.!?:;,]$/.test(s)) continue;
      if (!/^\p{Lu}/u.test(s.replace(/^[\d.]+\s*/, ''))) continue;
      if (!pq.hp && l.depth < 2) continue;
      hits.push({ q, kind: '', num: l.num, depth: l.depth, t: s, hp: pq.hp });
    }
  }
  const picked = [];
  // Each kind of heading ("topic", "module"...): one place per number, skipping tables that list them all together.
  const kinds = new Map();
  for (const h of hits) if (h.kind) { let a = kinds.get(h.kind); if (!a) kinds.set(h.kind, a = []); a.push(h); }
  for (const [kind, hs] of kinds) {
    // A run of numbers close together (a timetable or overview listing every module) isn't where they start.
    const inList = new Set();
    let run = [hs[0]];
    const endRun = () => { if (run.length >= 3) for (const h of run) inList.add(h); };
    for (let k = 1; k < hs.length; k++) {
      if (hs[k].q - hs[k - 1].q <= 2 && chNumCmp(hs[k - 1].num, hs[k].num) < 0) run.push(hs[k]); else { endRun(); run = [hs[k]]; }
    }
    endRun();
    kinds.set(kind, hs.filter(h => !inList.has(h)));
  }
  const ranked = Array.from(kinds.entries()).map(([k, hs]) => [k, hs, new Set(hs.map(h => h.num)).size]).filter(x => x[2] >= 2).sort((a, b) => b[2] - a[2] || a[1][0].q - b[1][0].q);
  const main = ranked.length ? ranked[0][0] : '';
  for (const [kind, hs] of ranked) {
    // One place per number: the import's own heading when there's one, else the first ("In this module" lists come first).
    const byNum = new Map();
    for (const h of hs) if (!byNum.has(h.num) || (h.hp && !byNum.get(h.num).hp)) byNum.set(h.num, h);
    let lastN = -Infinity;
    for (const h of Array.from(byNum.values()).sort((a, b) => a.q - b.q)) {
      const v = parseFloat(h.num);
      if (!isNaN(v) && v < lastN) continue;
      if (!isNaN(v)) lastN = v;
      picked.push({ q: h.q, t: h.t, d: CH_TOP.has(kind) ? 0 : kind === main || kind === 'appendix' ? 1 : 2 });
    }
  }
  // Numbered headings, when they follow on from each other: one place per number, preferring the import's own heading.
  const nums = hits.filter(h => !h.kind && (!main || h.depth >= 2));
  if (nums.length >= 3) {
    let ok = 0;
    for (let k = 1; k < nums.length; k++) if (chNumCmp(nums[k - 1].num, nums[k].num) < 0) ok++;
    if (ok >= (nums.length - 1) * 0.7) {
      const byNum = new Map();
      for (const h of nums) if (!byNum.has(h.num) || (h.hp && !byNum.get(h.num).hp)) byNum.set(h.num, h);
      for (const h of byNum.values()) picked.push({ q: h.q, t: h.t, d: main ? Math.max(2, h.depth) : h.depth });
    }
  }
  if (picked.length < 2) return null;
  picked.sort((a, b) => a.q - b.q);
  const min = Math.min(...picked.map(h => h.d));
  return picked.filter((h, k) => !k || h.q > picked[k - 1].q).map(h => ({ p: h.q, t: h.t.slice(0, 200), h: true, lv: Math.max(1, Math.min(3, h.d - min + 1)) }));
}
function chNumCmp(a, b) {
  const x = a.split('.').map(Number), y = b.split('.').map(Number);
  for (let k = 0; k < Math.max(x.length, y.length); k++) { const d = (x[k] || 0) - (y[k] || 0); if (d) return d; }
  return 0;
}
// Bookmarks that are only Word's hidden marks ("_Toc48291234") or "Page 3" aren't real chapters.
const chJunk = hs => hs.filter(h => /^_?(toc|hlk|ref|bookmark)\d+$/i.test(h.t.replace(/\s/g, '')) || /^page\s*\d+$/i.test(h.t)).length >= hs.length * 0.5;

/* ---------- putting it together ---------- */
// Adds headings to a list of chapters without repeating any. Ones before the first chapter, and front or back matter,
// go at the top level; the rest sit in the chapter they're in.
function chMerge(base, extra, skip) {
  if (!extra.length) return base;
  const out = base.slice();
  const byP = new Map(base.map(h => [h.p, h]));
  const first = base.length ? base[0].p : Infinity;
  for (const h of extra) {
    if (byP.has(h.p) || skip(h.p)) continue;
    const tk = chToks(h.t);
    const prev = byP.get(h.p - 1);
    if (prev && tk.length) { const a = chToks(prev.t); if (tk.every(t => a.includes(t))) continue; } // "Module 1" + "Working safely", read as one
    const s = tk.join(' ');
    if (!tk.length || CH_TOCHEADS.some(x => x.join(' ') === s)) continue;
    out.push(Object.assign({}, h, { lv: h.p < first || CH_BACK.test(s) ? 1 : Math.min(3, Math.max(2, h.lv || 2)) }));
    byP.set(h.p, h);
  }
  return out.sort((a, b) => a.p - b.p || (a.o || 0) - (b.o || 0));
}
// Returns { heads, toc: { src } } with better chapters, or null to keep the ones the import found.
function findChapters(doc, src) {
  if (!doc || !doc.paras || !doc.paras.length || ['wiki', 'classic', 'highlights'].includes(src)) return null;
  const marks = doc.heads.filter(h => !h.h);
  const good = marks.length >= 2 && !chJunk(marks);
  if (src === 'epub' && good) return null;
  const N = doc.paras.length;
  const P = chPrep(doc);
  const blocks = chTocBlocks(doc, P);
  const skip = q => blocks.some(b => q >= b.a && q <= b.b);
  // The guide's contents page, and any module's own list of its sections ("In this module").
  let main = null, minis = [];
  for (const b of blocks) {
    const r = chFromContents(doc, P, b, skip);
    if (!r) continue;
    if (b.mini) minis = minis.concat(r.heads.map(h => Object.assign({}, h, { lv: Math.min(3, h.lv + 1) })));
    else if (!main || r.heads.length > main.heads.length) main = r;
  }
  minis = minis.sort((a, b) => a.p - b.p || (a.o || 0) - (b.o || 0)).filter((h, k, a) => !k || h.p !== a[k - 1].p || (h.o || 0) !== (a[k - 1].o || 0));
  // It's the guide's contents if its entries were found right through the text, not just near the start.
  const mainOk = main && main.ok && main.heads[main.heads.length - 1].p >= (N - 1) * 0.4;
  const contents = () => ({ heads: chMerge(main.heads, minis, skip), toc: { src: 'contents' } });
  if (good) return mainOk && main.heads.length >= Math.max(marks.length + 3, marks.length * 1.5) ? contents() : null;
  if (mainOk) return contents();
  // Otherwise headings in the text ("Topic 3", "2.1 Cells"), added to the ones the import found, never fewer.
  const own = marks.length ? (doc.hp || []).map(p => ({ p, t: doc.paras[p].slice(0, 200), h: true })) : doc.heads.filter(h => h.h);
  const pat = chFromPatterns(doc, P, 0, skip) || [];
  const found = pat.length >= 2 || minis.length;
  let heads = pat.length >= 2 ? chMerge(pat, own, skip) : own.slice();
  heads = chMerge(heads, minis, skip);
  if (main && main.heads.length >= 2 && main.heads.length >= heads.length) return contents();
  if (found && heads.length >= 2) return { heads, toc: { src: 'headings' } };
  if (marks.length && !good) return { heads: own, toc: { src: 'headings' } }; // Word's hidden bookmarks: the headings instead
  return null;
}
// Where a text's chapters came from when findChapters kept them.
const chSrcOf = (doc, src) => (src === 'epub' || src === 'classic' ? 'book' : src === 'wiki' ? 'headings' : doc.heads.some(h => !h.h) ? 'bookmarks' : 'headings');
// Works out a text's chapters and notes that it's been done, so it isn't worked out again each time it opens. What the
// import found is kept (h0), so a later version can work them out again from the start.
function chapterDoc(doc, src) {
  const base = Object.assign({}, doc, { heads: doc.h0 || doc.heads });
  let r = null;
  try { r = findChapters(base, src); } catch (e) { r = null; }
  if (r) {
    if (!doc.h0) doc.h0 = doc.heads;
    doc.heads = r.heads;
    doc.toc = r.toc;
  } else {
    if (doc.h0) { doc.heads = doc.h0; delete doc.h0; }
    doc.toc = { src: chSrcOf(base, src) };
  }
  doc.cv = CHAP_V;
  return !!r;
}

// A chapter's name for the top bar: a section without its own number says which chapter it's in ("Topic 2 · Summary").
function chName(M, k) {
  const c = M.chapters[k];
  if (!c) return '';
  if (c.lv <= 1 || chLabel(chToks(c.t))) return c.t;
  for (let j = k - 1; j >= 0; j--) {
    const p = M.chapters[j];
    if (p.lv >= c.lv) continue;
    const lab = chLabel(chToks(p.t));
    const short = lab && lab.kind ? p.t.split(/\s+/).slice(0, lab.n).join(' ').replace(/[:.–—-]+$/, '') : p.t;
    return `${short} · ${c.t}`;
  }
  return c.t;
}

/* ---------- pages ---------- */
// The physical page (0-based) a word is on, for texts that know where their pages start.
function chPhys(pw, i) {
  let lo = 0, hi = pw.length - 1, k = 0;
  while (lo <= hi) { const mid = (lo + hi) >> 1; if (pw[mid] <= i) { k = mid; lo = mid + 1; } else hi = mid - 1; }
  return k;
}
// Pages for a reading model: exact when the PDF import kept page starts, else estimated from the page numbers on the
// contents page (only between entries it found). Null when there's nothing to go on.
function chPages(M) {
  if (M._pg !== undefined) return M._pg;
  let out = null;
  if (M.pages && M.pages.pw.length) {
    const { pw, pl } = M.pages;
    const byLabel = new Map();
    pl.forEach((l, k) => { const key = String(l).toLowerCase(); if (l && !byLabel.has(key)) byLabel.set(key, k); });
    // No printed page numbers: line the contents page's numbers up with the real pages.
    let off = 0;
    if (!byLabel.size) {
      const diffs = new Map();
      let tot = 0;
      for (const c of M.chapters) { const v = +c.pg; if (!(v > 0)) continue; const d = chPhys(pw, c.i) + 1 - v; diffs.set(d, (diffs.get(d) || 0) + 1); tot++; }
      let cnt = 0;
      for (const [d, k] of diffs) if (k > cnt) { cnt = k; off = d; }
      if (cnt < 2 || cnt < tot * 0.5) off = 0;
    }
    // Pages without a printed number (a chapter's first page often has none) are counted from the nearest one.
    const numLab = [];
    pl.forEach((l, k) => { if (/^\d{1,5}$/.test(l)) numLab.push([+l, k]); });
    const near = (key, v) => { let b = numLab[0]; for (const x of numLab) if (Math.abs(x[key] - v) < Math.abs(b[key] - v)) b = x; return b; };
    const labelOf = k => {
      if (pl[k]) return pl[k];
      if (numLab.length) { const b = near(1, k); const v = b[0] + k - b[1]; return v >= 1 ? String(v) : ''; }
      return k + 1 - off >= 1 ? String(k + 1 - off) : '';
    };
    out = {
      exact: true,
      label: i => labelOf(chPhys(pw, i)),
      word(q) {
        const s = String(q).trim().toLowerCase();
        let k = byLabel.get(s);
        if (k === undefined && /^\d{1,5}$/.test(s)) { const v = +s; if (numLab.length) { const b = near(0, v); k = b[1] + v - b[0]; } else k = v - 1 + off; }
        if (k === undefined || k < 0 || k >= pw.length) return null;
        return { i: pw[k], label: labelOf(k), approx: false };
      },
    };
  } else {
    const pts = [];
    for (const c of M.chapters) {
      const v = /^\d{1,4}$/.test(c.pg) ? +c.pg : 0;
      const last = pts[pts.length - 1];
      if (v > 0 && (!last || (v > last.v && c.i > last.i))) pts.push({ v, i: c.i }); // the first entry on each page
    }
    if (pts.length >= 2 && pts[pts.length - 1].v > pts[0].v) {
      const a = pts[0], b = pts[pts.length - 1];
      const per = (b.i - a.i) / (b.v - a.v);
      const lastPage = b.v + Math.ceil((M.n - 1 - b.i) / Math.max(1, per));
      out = {
        exact: false,
        label: () => '',
        word(q) {
          const s = String(q).trim();
          if (!/^\d{1,4}$/.test(s)) return null;
          const v = +s;
          if (v < 1 || v > lastPage + 2) return null;
          let i;
          if (v <= a.v) i = a.i;
          else {
            const k = pts.findIndex(p => v < p.v);
            if (k > 0) { const x = pts[k - 1], y = pts[k]; i = x.i + (v - x.v) / (y.v - x.v) * (y.i - x.i); } else i = b.i + (v - b.v) * per;
          }
          return { i: Math.max(0, Math.min(M.n - 1, Math.round(i))), label: s, approx: v !== a.v && !pts.some(p => p.v === v) };
        },
      };
    }
  }
  return (M._pg = out);
}
