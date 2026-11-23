/* Lark — importing PDFs, EPUB books and text files. Everything is read on the phone; nothing is uploaded. */
'use strict';

/* ---------- PDF (Mozilla's pdf.js, loaded the first time you import a PDF) ---------- */
let PDFJS = null;
async function pdfLib() {
  if (PDFJS) return PDFJS;
  const m = await import('./vendor/pdf.min.mjs');
  m.GlobalWorkerOptions.workerSrc = new URL('vendor/pdf.worker.min.mjs', location.href).href;
  PDFJS = m;
  return m;
}
const median = a => { if (!a.length) return 0; const s = a.slice().sort((x, y) => x - y), h = s.length >> 1; return s.length % 2 ? s[h] : (s[h - 1] + s[h]) / 2; };
// pdf.js gives pieces of text with positions. Rebuild lines, drop running headers, footers and page numbers,
// then join lines into paragraphs (fixing words split across lines).
function pdfLines(items, pageH, pageNo) {
  const lines = [];
  let cur = null;
  for (const it of items) {
    if (typeof it.str !== 'string') continue;
    const tr = it.transform || [1, 0, 0, 1, 0, 0];
    const size = Math.abs(tr[3]) || Math.hypot(tr[2], tr[3]) || it.height || 10;
    const x = tr[4], y = tr[5];
    if (!cur || Math.abs(y - cur.y) > size * 0.5) {
      if (cur && cur.text.trim()) lines.push(cur);
      cur = { text: '', x, y, size, right: x, rt: x, page: pageNo, h: pageH, tail: false };
    }
    if (it.str) {
      const gap = x - cur.right;
      if (cur.text && !/\s$/.test(cur.text) && !/^\s/.test(it.str) && gap > size * 0.18) cur.text += ' ';
      if (it.str.trim()) {
        // A page number set well apart at the end of the line: a contents line without dot leaders.
        cur.tail = !!cur.text.trim() && x - cur.rt > size * 1.5 && /^\s*(\d{1,4}|[ivxlc]{1,7})\s*$/.test(it.str);
        cur.rt = x + (it.width || 0);
      }
      cur.text += it.str;
      cur.right = x + (it.width || 0);
      cur.size = Math.max(cur.size, size);
    }
    if (it.hasEOL) { if (cur.text.trim()) lines.push(cur); cur = null; }
  }
  if (cur && cur.text.trim()) lines.push(cur);
  return lines.map(l => Object.assign(l, { text: squash(l.text) }));
}
function pdfParas(pages) {
  const np = pages.length;
  // Headers and footers: the top-most or bottom-most lines of a page, near its edge, that repeat on many pages
  // (numbers ignored), are shorter than the body text or in another size; and page numbers.
  const key = l => l.text.toLowerCase().replace(/\d+/g, '#').replace(/\s+/g, ' ');
  const tips = new Set();
  for (const ls of pages) { const s = ls.slice().sort((a, b) => b.y - a.y); for (const l of s.slice(0, 2).concat(s.slice(-2))) tips.add(l); }
  const edge = l => tips.has(l) && (l.y > l.h * 0.9 || l.y < l.h * 0.1);
  const counts = new Map();
  for (const ls of pages) for (const k of new Set(ls.filter(edge).map(key))) counts.set(k, (counts.get(k) || 0) + 1);
  const repeat = k => np >= 2 && (counts.get(k) || 0) >= Math.max(2, Math.ceil(np * 0.4));
  const pageNum = t => /^(page\s*)?[-–(]?\s*\d{1,4}\s*[-–)]?(\s*(of|\/)\s*\d{1,4})?$/i.test(t) || /^[ivxlc]{1,7}$/i.test(t);
  const flat = pages.flat();
  const size0 = median(flat.map(l => l.size));
  const w0 = flat.filter(l => Math.abs(l.size - size0) < 1).map(l => l.right - l.x).sort((x, y) => x - y);
  const full0 = w0.length ? w0[Math.floor(w0.length * 0.8)] : 400;
  const furniture = l => edge(l) && (pageNum(l.text) || (repeat(key(l)) && (l.right - l.x < full0 * 0.75 || Math.abs(l.size - size0) > size0 * 0.12)));
  // The page numbers printed on each page, so "page 45" can mean the page that says 45.
  const pageLab = new Array(np + 2).fill('');
  const all = [];
  for (const ls of pages) {
    for (const l of ls) {
      if (!furniture(l)) { all.push(l); continue; }
      if (pageNum(l.text) && !pageLab[l.page]) { const m = /\d{1,4}/.exec(l.text) || /^[ivxlc]{1,7}$/i.exec(l.text); if (m) pageLab[l.page] = m[0].toLowerCase(); }
    }
  }
  if (!all.length) return { paras: [], heads: [], hp: [], pagePara: [], paraAt: [], pages: [], ti: [] };
  // Contents lines: the dot leaders go, and each entry is a paragraph of its own.
  for (const l of all) {
    const lead = CH_LEAD1.test(l.text) && /(\d{1,4}|[ivxlc]{1,7})$/.test(l.text);
    l.toc = lead || l.tail;
    if (lead) l.text = squash(l.text.replace(CH_LEAD, ' '));
  }
  const body = median(all.map(l => l.size));
  const gaps = [];
  for (let k = 1; k < all.length; k++) { const a = all[k - 1], b = all[k]; if (a.page === b.page && Math.abs(a.size - b.size) < 1) { const g = a.y - b.y; if (g > 0 && g < a.size * 4) gaps.push(g); } }
  const lineGap = median(gaps) || body * 1.2;
  const widths = all.filter(l => Math.abs(l.size - body) < 1).map(l => l.right - l.x);
  const fullW = widths.length ? widths.sort((x, y) => x - y)[Math.floor(widths.length * 0.8)] : 400;
  const left = median(all.filter(l => Math.abs(l.size - body) < 1).map(l => l.x));
  const paras = [], heads = [], hp = [], pagePara = new Array(np + 2).fill(-1), paraAt = [], ti = [];
  const pageAt = new Array(np + 2); // where each page starts: [paragraph, character]
  let buf = '', bufHead = false, bufPage = 1, bufY = 0, bufX = 0, bufSize = 0, bufToc = false;
  const flush = () => {
    const t = squash(buf);
    if (t && LETTER.test(t)) {
      if (bufHead) { hp.push(paras.length); heads.push({ p: paras.length, t: t.slice(0, 200), h: true, size: bufSize }); }
      if (pagePara[bufPage] < 0) pagePara[bufPage] = paras.length;
      if (bufToc) ti.push([paras.length, Math.round(bufX)]);
      paraAt.push({ page: bufPage, y: bufY });
      paras.push(t);
    }
    buf = '';
    bufHead = false;
    bufToc = false;
  };
  for (let k = 0; k < all.length; k++) {
    const l = all[k], prev = all[k - 1];
    const head = l.size >= body * 1.25 && l.text.length < 90;
    let brk = !prev;
    if (prev) {
      const prevHead = prev.size >= body * 1.25 && prev.text.length < 90;
      const ended = /[.!?:"”’)]$/.test(prev.text);
      if (head !== prevHead) brk = true;
      else if (prev.toc) brk = true;
      else if (prev.page === l.page) {
        const gap = prev.y - l.y;
        if (gap > lineGap * 1.55 || gap < 0) brk = true;
        else if (ended && prev.right - prev.x < fullW * 0.72) brk = true;
        else if (ended && l.x > left + body * 1.2) brk = true;
      } else if (ended && (prev.right - prev.x < fullW * 0.85 || l.x > left + body * 1.2)) brk = true;
      // A short line at the top of a page after a finished sentence: a heading, not more of the paragraph.
      else if (ended && prev.page !== l.page && l.right - l.x < fullW * 0.6 && !/[.!?,;:]$/.test(l.text) && /^[\p{Lu}\d]/u.test(l.text)) brk = true;
    }
    if (brk) {
      flush();
      if (pageAt[l.page] === undefined) pageAt[l.page] = [paras.length, 0];
      bufHead = head; bufPage = l.page; bufY = l.y + l.size; bufX = l.x; bufSize = l.size; bufToc = l.toc; buf = l.text;
      continue;
    }
    const glue = /[A-Za-z]-$/.test(buf) && /^[a-z]/.test(l.text);
    if (l.page !== prev.page && pageAt[l.page] === undefined) pageAt[l.page] = [paras.length, glue ? buf.length - 1 : buf.length + 1];
    buf = glue ? buf.slice(0, -1) + l.text : `${buf} ${l.text}`;
    if (l.toc) bufToc = true;
  }
  flush();
  // Heading levels from their sizes: the biggest size used more than once is level 1 (a cover title is on its own).
  const cnt = new Map();
  for (const h of heads) { const r = Math.round(h.size * 2) / 2; cnt.set(r, (cnt.get(r) || 0) + 1); }
  const multi = Array.from(cnt.keys()).filter(s => cnt.get(s) >= 2).sort((a, b) => b - a);
  for (const h of heads) { const r = Math.round(h.size * 2) / 2; const k = multi.findIndex(s => r >= s - 0.01); h.lv = Math.min(3, k < 0 ? multi.length + 1 : k + 1); delete h.size; }
  // Pages with no text of their own start where the next one does.
  const pageStarts = [];
  let next = [Math.max(0, paras.length - 1), 0];
  for (let n = np; n >= 1; n--) { const s = pageAt[n]; if (s && s[0] < paras.length) next = s; pageStarts[n - 1] = [next[0], next[1], pageLab[n]]; }
  return { paras, heads, hp, pagePara, paraAt, pages: pageStarts, ti };
}
async function importPdf(file, onProgress) {
  const lib = await pdfLib();
  const data = new Uint8Array(await file.arrayBuffer());
  let pdf, task;
  try { task = lib.getDocument({ data, isEvalSupported: false, disableFontFace: true, useWorkerFetch: false }); pdf = await task.promise; } catch (e) {
    if (task) Promise.resolve().then(() => task.destroy()).catch(() => {});
    if (e && /password/i.test(e.name + e.message)) throw new Error('This PDF is password protected.');
    throw new Error('This file doesn’t look like a PDF Lark can read.');
  }
  try { return await readPdf(pdf, file, onProgress); } finally { Promise.resolve().then(() => task.destroy()).catch(() => {}); }
}
async function readPdf(pdf, file, onProgress) {
  let title = '', author = '';
  try { const md = await pdf.getMetadata(); title = (md.info && md.info.Title) || ''; author = (md.info && md.info.Author) || ''; } catch (e) { /* no metadata */ }
  const pages = [];
  for (let n = 1; n <= pdf.numPages; n++) {
    const page = await pdf.getPage(n);
    const tc = await page.getTextContent();
    const vp = page.getViewport({ scale: 1 });
    pages.push(pdfLines(tc.items, vp.height, n));
    page.cleanup();
    if (onProgress) onProgress(n / pdf.numPages);
  }
  const out = pdfParas(pages);
  if (out.paras.join(' ').split(/\s+/).length < 5) throw new Error('This PDF has no text in it (it may be scanned pictures of pages). Use Scan pages instead.');
  // Chapters from the PDF's own bookmarks when it has them, with their sections (up to three levels).
  try {
    let outline = await pdf.getOutline();
    // A single top entry (often the book's title) holding the chapters: use the chapters.
    if (outline && outline.length === 1 && outline[0].items && outline[0].items.length > 1) outline = outline[0].items;
    const flat = [];
    const walk = (list, lv) => { for (const o of list) { if (flat.length >= 600) return; flat.push({ o, lv }); if (lv < 3 && o.items && o.items.length) walk(o.items, lv + 1); } };
    if (outline && outline.length) walk(outline, 1);
    if (flat.length > 1) {
      const norm = s => squash(s).toLowerCase().replace(/[^\p{L}\p{N} ]/gu, '');
      const found = [];
      for (const { o, lv } of flat) {
        let dest = o.dest;
        if (typeof dest === 'string') dest = await pdf.getDestination(dest);
        if (!Array.isArray(dest) || !dest[0]) continue;
        const pageNo = (await pdf.getPageIndex(dest[0])) + 1;
        const top = dest[1] && dest[1].name === 'XYZ' && typeof dest[3] === 'number' ? dest[3] : null;
        let first = -1;
        for (let q = pageNo; q <= pdf.numPages + 1 && first < 0; q++) first = out.pagePara[q];
        if (first < 0) continue;
        const t = norm(o.title || '');
        let p = -1;
        // The heading with the same words, on that page or the next; else the first paragraph below the spot it points to.
        for (let q = first; q < out.paras.length && out.paraAt[q].page <= pageNo + 1 && p < 0; q++) if (t && out.paras[q].length < 300 && norm(out.paras[q]).startsWith(t)) p = q;
        for (let q = first; q < out.paras.length && p < 0; q++) { const at = out.paraAt[q]; if (at.page > pageNo || top === null || at.y <= top + 4) p = q; }
        if (p >= 0) found.push({ p, t: squash(o.title || '').slice(0, 200) || `Page ${pageNo}`, h: false, lv });
      }
      found.sort((a, b) => a.p - b.p);
      const heads = found.filter((h, k) => !k || h.p > found[k - 1].p);
      if (heads.length > 1) out.heads = heads;
    }
  } catch (e) { /* no outline */ }
  // Page labels the PDF sets itself (i, ii, 1, 2...), else the numbers printed on its pages.
  let labels = null;
  try { labels = await pdf.getPageLabels(); } catch (e) { labels = null; }
  if (labels && labels.every((l, k) => l === String(k + 1))) labels = null;
  const pageMap = out.pages.map((p, k) => [p[0], p[1], squash(String((labels && labels[k]) || p[2] || '')).slice(0, 12)]);
  const fallback = file.name.replace(/\.pdf$/i, '').replace(/[_]+/g, ' ');
  return { title: squash(title) || fallback, author: squash(author), doc: { paras: out.paras, heads: out.heads, hp: out.hp, pages: pageMap, ti: out.ti }, src: 'pdf' };
}

/* ---------- EPUB: a zip of web pages. Unzipped with the browser's own decompressor. ---------- */
async function inflateRaw(u8) {
  const ds = new DecompressionStream('deflate-raw');
  return new Uint8Array(await new Response(new Blob([u8]).stream().pipeThrough(ds)).arrayBuffer());
}
function unzip(buf) {
  const dv = new DataView(buf);
  let eocd = -1;
  for (let i = buf.byteLength - 22; i >= Math.max(0, buf.byteLength - 65600); i--) if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  if (eocd < 0) throw new Error('This file isn’t a valid EPUB (it isn’t a zip file).');
  const count = dv.getUint16(eocd + 10, true);
  let p = dv.getUint32(eocd + 16, true);
  const files = new Map();
  const dec = new TextDecoder();
  for (let k = 0; k < count && p + 46 <= buf.byteLength; k++) {
    if (dv.getUint32(p, true) !== 0x02014b50) break;
    const method = dv.getUint16(p + 10, true), csize = dv.getUint32(p + 20, true), nlen = dv.getUint16(p + 28, true), elen = dv.getUint16(p + 30, true), clen = dv.getUint16(p + 32, true), lho = dv.getUint32(p + 42, true);
    files.set(dec.decode(new Uint8Array(buf, p + 46, nlen)), { method, csize, lho });
    p += 46 + nlen + elen + clen;
  }
  return {
    files,
    has: n => files.has(n),
    async bytes(name) {
      const f = files.get(name);
      if (!f) return null;
      const start = f.lho + 30 + dv.getUint16(f.lho + 26, true) + dv.getUint16(f.lho + 28, true);
      const raw = new Uint8Array(buf, start, f.csize);
      if (f.method === 0) return raw;
      if (f.method === 8) return inflateRaw(raw);
      throw new Error('This EPUB uses a kind of compression Lark can’t read.');
    },
    async text(name) { const b = await this.bytes(name); return b ? dec.decode(b) : null; },
  };
}
const xml = s => new DOMParser().parseFromString(s, 'application/xml');
function xhtml(s) {
  let d = new DOMParser().parseFromString(s, 'application/xhtml+xml');
  if (d.getElementsByTagName('parsererror').length || !d.body) d = new DOMParser().parseFromString(s, 'text/html');
  return d;
}
const byTag = (d, ns, tag) => Array.from(d.getElementsByTagNameNS(ns, tag));
const anyTag = (d, tag) => Array.from(d.getElementsByTagNameNS('*', tag));
function resolvePath(base, href) {
  try { return decodeURIComponent(new URL(href, `https://x/${base}`).pathname.slice(1)); } catch (e) { return href; }
}
async function importEpub(file, onProgress) {
  const z = unzip(await file.arrayBuffer());
  const enc = await z.text('META-INF/encryption.xml');
  if (z.has('META-INF/sinf.xml') || z.has('META-INF/rights.xml')) throw new Error('This book is copy protected (DRM), so it can only be opened in the app you bought it in.');
  if (enc) {
    const ed = xml(enc);
    const fontsOnly = anyTag(ed, 'EncryptionMethod').every(m => /idpf\.org\/2008\/embedding|ns\.adobe\.com\/pdf\/enc#RC/.test(m.getAttribute('Algorithm') || ''));
    if (!fontsOnly && anyTag(ed, 'CipherReference').some(c => /\.(x?html?|xml)$/i.test(c.getAttribute('URI') || ''))) throw new Error('This book is copy protected (DRM), so it can only be opened in the app you bought it in.');
  }
  const container = await z.text('META-INF/container.xml');
  if (!container) throw new Error('This file isn’t a valid EPUB.');
  const rootfile = anyTag(xml(container), 'rootfile')[0];
  const opfPath = rootfile && rootfile.getAttribute('full-path');
  const opfText = opfPath && (await z.text(opfPath));
  if (!opfText) throw new Error('This EPUB is missing its contents list.');
  const opf = xml(opfText);
  const dir = opfPath.includes('/') ? opfPath.slice(0, opfPath.lastIndexOf('/') + 1) : '';
  const DC = 'http://purl.org/dc/elements/1.1/';
  const title = squash((byTag(opf, DC, 'title')[0] || {}).textContent || '') || file.name.replace(/\.epub$/i, '');
  const author = squash((byTag(opf, DC, 'creator')[0] || {}).textContent || '');
  const manifest = new Map();
  for (const it of anyTag(opf, 'item')) manifest.set(it.getAttribute('id'), { href: resolvePath(dir, it.getAttribute('href') || ''), type: it.getAttribute('media-type') || '', props: it.getAttribute('properties') || '' });
  const spineEl = anyTag(opf, 'spine')[0];
  const spine = anyTag(opf, 'itemref').map(r => manifest.get(r.getAttribute('idref'))).filter(m => m && /x?html|xml/.test(m.type));
  // The book's contents: EPUB 3 navigation page, or the older NCX file.
  const toc = [];
  const navItem = Array.from(manifest.values()).find(m => /\bnav\b/.test(m.props));
  if (navItem) {
    const nd = xhtml(await z.text(navItem.href) || '');
    const nav = Array.from(nd.getElementsByTagName('nav')).find(n => /toc/.test(n.getAttribute('epub:type') || n.getAttributeNS('http://www.idpf.org/2007/ops', 'type') || n.getAttribute('role') || '')) || nd.getElementsByTagName('nav')[0];
    if (nav) for (const a of nav.getElementsByTagName('a')) { const h = a.getAttribute('href'); if (h) toc.push({ file: resolvePath(navItem.href.slice(0, navItem.href.lastIndexOf('/') + 1), h.split('#')[0] || navItem.href), t: squash(a.textContent || '') }); }
  }
  if (!toc.length) {
    const ncxItem = manifest.get(spineEl && spineEl.getAttribute('toc')) || Array.from(manifest.values()).find(m => /ncx/.test(m.type));
    const ncxText = ncxItem && (await z.text(ncxItem.href));
    if (ncxText) {
      const nx = xml(ncxText);
      const base = ncxItem.href.slice(0, ncxItem.href.lastIndexOf('/') + 1);
      for (const np of anyTag(nx, 'navPoint')) {
        const label = anyTag(np, 'text')[0], content = anyTag(np, 'content')[0];
        if (label && content) toc.push({ file: resolvePath(base, (content.getAttribute('src') || '').split('#')[0]), t: squash(label.textContent || '') });
      }
    }
  }
  const tocByFile = new Map();
  for (const e of toc) if (e.t && !tocByFile.has(e.file)) tocByFile.set(e.file, e.t);
  const paras = [], heads = [], hp = [];
  for (let k = 0; k < spine.length; k++) {
    const s = spine[k];
    const src = await z.text(s.href);
    if (onProgress) onProgress((k + 1) / spine.length);
    if (!src) continue;
    const d = xhtml(src);
    const body = d.body || d.documentElement;
    const part = htmlToDoc(body);
    if (!part.paras.length) continue;
    const start = paras.length;
    const t = tocByFile.get(s.href) || (part.heads[0] && part.heads[0].p === 0 ? part.heads[0].t : '');
    if (t && toc.length) heads.push({ p: start, t, h: false });
    for (const h of part.heads) hp.push(start + h.p);
    if (!toc.length) for (const h of part.heads) heads.push({ p: start + h.p, t: h.t, h: true });
    paras.push(...part.paras);
  }
  if (!paras.length) throw new Error('Couldn’t find any text in this book.');
  // The cover picture, made small, for your library and shelf.
  let cover = null;
  try {
    const coverId = (anyTag(opf, 'meta').find(m => m.getAttribute('name') === 'cover') || { getAttribute: () => '' }).getAttribute('content');
    const ci = Array.from(manifest.values()).find(m => /cover-image/.test(m.props)) || manifest.get(coverId);
    if (ci && /^image\//.test(ci.type)) { const b = await z.bytes(ci.href); if (b) cover = await shrinkImage(new Blob([b], { type: ci.type }), 420); }
  } catch (e) { cover = null; }
  return { title, author, doc: { paras, heads: heads.filter((h, i, a) => !i || h.p > a[i - 1].p), hp }, cover, src: 'epub' };
}
async function shrinkImage(blob, maxH) {
  const url = URL.createObjectURL(blob);
  try {
    const img = await new Promise((resolve, reject) => { const im = new Image(); im.onload = () => resolve(im); im.onerror = reject; im.src = url; });
    const k = Math.min(1, maxH / img.naturalHeight);
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(img.naturalWidth * k));
    c.height = Math.max(1, Math.round(img.naturalHeight * k));
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    return await new Promise(resolve => c.toBlob(b => resolve(b), 'image/jpeg', 0.82));
  } finally { URL.revokeObjectURL(url); }
}

/* ---------- web pages and text files ---------- */
// Finds the main text of a web page: the element holding the most paragraph text.
function articleRoot(d) {
  for (const sel of ['article', 'main', '[role="main"]', '#content', '.post', '.entry-content', '.article-body']) {
    const el = d.querySelector(sel);
    if (el && (el.textContent || '').trim().split(/\s+/).length > 150) return el;
  }
  let best = d.body, score = 0;
  for (const el of d.querySelectorAll('div, section')) {
    const ps = Array.from(el.children).filter(c => c.tagName === 'P');
    const s = ps.reduce((t, p) => t + (p.textContent || '').length, 0);
    if (s > score) { score = s; best = el; }
  }
  return best || d.body;
}
function htmlPageToDoc(html, fallbackTitle) {
  const d = new DOMParser().parseFromString(html, 'text/html');
  d.querySelectorAll('script, style, nav, header, footer, aside, form, noscript, iframe, .ad, .ads, .advert, .share, .social, .comments, .related').forEach(el => el.remove());
  const h1 = d.querySelector('h1');
  const title = squash((h1 && h1.textContent) || (d.title || '')) || fallbackTitle;
  const out = htmlToDoc(articleRoot(d));
  return { title, author: squash((d.querySelector('meta[name="author"]') || { content: '' }).content || ''), doc: { paras: out.paras, heads: out.heads.filter(h => h.lv <= 2), hp: out.hp } };
}
async function importFile(file, onProgress) {
  const name = file.name || 'file';
  const ext = (name.match(/\.([a-z0-9]+)$/i) || [, ''])[1].toLowerCase();
  const head = new Uint8Array(await file.slice(0, 5).arrayBuffer());
  const magic = String.fromCharCode(...head);
  if (ext === 'pdf' || file.type === 'application/pdf' || magic.startsWith('%PDF')) return importPdf(file, onProgress);
  if (ext === 'epub' || file.type === 'application/epub+zip' || (magic.startsWith('PK') && ext !== 'docx')) return importEpub(file, onProgress);
  if (['docx', 'doc', 'pages', 'mobi', 'azw', 'azw3', 'kfx'].includes(ext)) throw new Error(`Lark can’t read .${ext} files. Save it as a PDF, EPUB or text file first.`);
  const text = await file.text();
  const base = name.replace(/\.[a-z0-9]+$/i, '').replace(/[_]+/g, ' ');
  if (ext === 'html' || ext === 'htm' || file.type === 'text/html' || /^\s*<(!doctype|html)/i.test(text)) {
    const r = htmlPageToDoc(text, base);
    return Object.assign(r, { src: 'html' });
  }
  const doc = textToDoc(text, { md: ext === 'md' || ext === 'markdown' });
  let title = base;
  if (doc.heads.length && doc.heads[0].p === 0) title = doc.heads[0].t;
  return { title, author: '', doc: Object.assign(doc, { hp: doc.heads.map(h => h.p) }), src: 'txt' };
}
