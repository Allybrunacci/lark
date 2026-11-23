/* Lark — Contents: the text's chapters (nested, with the guide's own page numbers), going to a page, and finding words
   anywhere in the text. Opens from the reader's top bar, Reading options and the library. */
'use strict';

const CT_FROM = { contents: 'Taken from its contents page.', bookmarks: 'Taken from the PDF’s bookmarks.', book: 'Taken from the book’s contents.', headings: 'Taken from the headings in the text.' };

// Chapters as a tree: each entry holds the ones under it.
function ctTree(chs) {
  const root = [], stack = [];
  chs.forEach((c, k) => {
    while (stack.length && stack[stack.length - 1].c.lv >= c.lv) stack.pop();
    const n = { c, k, kids: [], parent: stack.length ? stack[stack.length - 1] : null };
    (stack.length ? stack[stack.length - 1].kids : root).push(n);
    stack.push(n);
  });
  // One title at the top with everything under it (a cover heading): bring what's under it up a level.
  if (root.length === 1 && root[0].kids.length >= 2) { const t = root[0], kids = t.kids; t.kids = []; for (const n of kids) n.parent = null; return [t, ...kids]; }
  return root;
}
const ctAll = nodes => nodes.flatMap(n => [n, ...ctAll(n.kids)]);
const ctNorm = s => s.toLowerCase().replace(/[’‘]/g, '\'');
// Every place the words appear (up to max), with the word each one starts at.
function ctSearchText(M, needle, max) {
  const n = ctNorm(needle);
  if (n.length < 2) return { hits: [], more: false };
  if (!M._low) M._low = M.doc.paras.map(ctNorm);
  const hits = [];
  for (let p = 0; p < M._low.length; p++) {
    const s = M._low[p];
    for (let at = s.indexOf(n); at >= 0; at = s.indexOf(n, at + n.length)) {
      if (hits.length >= max) return { hits, more: true };
      let i = M.pStart[p];
      const e = M.pStart[p + 1];
      while (i < e - 1 && M.te[i] <= at) i++;
      hits.push({ p, at, i });
    }
  }
  return { hits, more: false };
}
function ctSnippet(M, h, len) {
  const s = M.doc.paras[h.p];
  let a = Math.max(0, h.at - 48), b = Math.min(s.length, h.at + len + 72);
  if (a > 0) { const sp = s.indexOf(' ', a); if (sp > 0 && sp < h.at) a = sp + 1; }
  if (b < s.length) { const sp = s.lastIndexOf(' ', b); if (sp > h.at + len) b = sp; }
  return `${a > 0 ? '…' : ''}${esc(s.slice(a, h.at))}<mark>${esc(s.slice(h.at, h.at + len))}</mark>${esc(s.slice(h.at + len, b))}${b < s.length ? '…' : ''}`;
}
function ctMark(t, q) {
  const k = ctNorm(t).indexOf(ctNorm(q));
  return k < 0 || !q ? esc(t) : `${esc(t.slice(0, k))}<mark>${esc(t.slice(k, k + q.length))}</mark>${esc(t.slice(k + q.length))}`;
}

// M: the reading model; pos: where you are; end: where reading stops (short reads); onPick(word) when you choose a place.
function openContents({ M, item, pos, end, onPick }) {
  if (CT_TOAST && $('#toast-root .toast.ct-moved:not(.out)')) CT_TOAST(); // the last "Moved to" note would sit over the sheet
  CT_TOAST = null;
  const chs = M.chapters.filter(c => c.i < end);
  const tree = ctTree(chs);
  const all = ctAll(tree);
  const byK = new Map(all.map(n => [n.k, n]));
  const pages = chPages(M);
  const cur = chs.length ? chapterOf(M, pos) : -1;
  const path = new Set();
  for (let n = byK.get(cur); n; n = n.parent) path.add(n.k);
  const st = { q: '', more: 60, open: new Set(), t: 0 };
  // Short contents start open; long ones start folded, with the chapter you're in open.
  if (chs.length <= 24) for (const n of all) if (n.kids.length) st.open.add(n.k);
  for (const k of path) st.open.add(k);
  const span = Math.max(1, end - 1);
  const where = c => (c.pg ? `p.&nbsp;${esc(c.pg)}` : `${Math.floor(c.i / span * 100)}%`);
  const src = (M.doc.toc && M.doc.toc.src) || chSrcOf(M.doc, item ? item.src : '');
  const secs = chs.length - tree.length;
  const sub = chs.length > 1 ? `${plural(tree.length, 'chapter')}${secs > 0 ? ` · ${plural(secs, 'section')}` : ''}` : '';

  const row = (n, depth, opts = {}) => {
    const c = n.c, kids = opts.flat ? 0 : n.kids.length, open = kids && st.open.has(n.k), on = n.k === cur;
    const par = opts.flat && n.parent ? n.parent.c.t : '';
    return `<li><div class="toc-row${on ? ' on' : ''}${kids && !on && path.has(n.k) ? ' holds' : ''}">
      <button type="button" class="toc-go${depth ? '' : ' top'}" data-act="go" data-i="${c.i}"${on ? ' aria-current="location"' : ''}><span class="toc-main">${par ? `<small class="toc-par">${esc(par)}</small>` : ''}<span class="toc-t">${opts.q ? ctMark(c.t, opts.q) : esc(c.t)}</span>${on ? '<small class="toc-here">Reading now</small>' : ''}</span><span class="toc-pg num">${where(c)}</span></button>
      ${kids ? `<button type="button" class="toc-tog" data-act="tog" data-k="${n.k}" aria-expanded="${!!open}" aria-label="${open ? 'Hide' : 'Show'} the ${plural(kids, 'section')} in ${esc(c.t)}">${icon('chev-d')}</button>` : ''}
    </div>${open ? `<ol class="toc-kids">${n.kids.map(x => row(x, depth + 1)).join('')}</ol>` : ''}</li>`;
  };
  const treeHtml = () => (chs.length
    ? `<ol class="toc">${tree.map(n => row(n, 0)).join('')}</ol><p class="hint">${CT_FROM[src] || ''}</p>`
    : `<div class="note-card">${icon('info')}<div><b>No chapters found in this text</b><p>Type above to find any words in it${pages ? ', or a page number' : ''}.</p></div></div>`);
  const results = () => {
    const q = st.q;
    let h = '';
    // A page: a number ("45", "p. 45"), or small roman numerals only when asked for as a page ("p. iv"), so words
    // like "pi" or "IV" are searched for, not taken as pages.
    const pm = /^(?:(?:p(?:age|g)?\.?\s*)?(\d{1,4})|(?:p\.|pg\.?|page)\s*([ivxlc]{1,7}))$/i.exec(q);
    const pq = pm && (pm[1] || pm[2].toLowerCase());
    if (pq && pages) {
      const w = pages.word(pq);
      h += w && w.i < end
        ? `<ol class="toc"><li><div class="toc-row"><button type="button" class="toc-go top" data-act="go" data-page="1" data-i="${w.i}"><span class="toc-main"><span class="toc-t">Go to ${w.approx ? 'about ' : ''}page ${esc(w.label || pq)}</span>${(() => { const c = chapterOf(M, w.i); return c >= 0 ? `<small class="toc-par">${esc(chName(M, c))}</small>` : ''; })()}</span><span class="toc-pg num">${Math.floor(w.i / span * 100)}%</span></button></div></li></ol>`
        : `<p class="muted">This text has no page ${esc(pq)}.</p>`;
    }
    const found = all.filter(n => ctNorm(n.c.t).includes(ctNorm(q))).sort((a, b) => a.k - b.k).slice(0, 60);
    if (found.length) h += `<h3 class="toc-h">Chapters</h3><ol class="toc">${found.map(n => row(n, 0, { flat: true, q })).join('')}</ol>`;
    if (q.length >= 2) {
      const r = ctSearchText(M, q, 400);
      const hits = r.hits.filter(x => x.i < end);
      h += `<h3 class="toc-h">In the text</h3>`;
      if (!hits.length) h += `<p class="muted">No matches for “${esc(q)}”.</p>`;
      else {
        h += `<p class="hint tight">${r.more ? 'More than 400 places' : plural(hits.length, 'place')}</p><ol class="hits">${hits.slice(0, st.more).map(x => {
          const c = chapterOf(M, x.i);
          return `<li><button type="button" class="hit" data-act="go" data-i="${x.i}">${c >= 0 ? `<small>${esc(chName(M, c))}</small>` : ''}<span>${ctSnippet(M, x, q.length)}</span></button></li>`;
        }).join('')}</ol>${hits.length > st.more ? `<button type="button" class="btn outline wide" data-act="more">Show more</button>` : ''}`;
      }
    } else if (!h) h = `<p class="muted">Type a little more to search the text.</p>`;
    return h;
  };
  const bodyHtml = () => (st.q ? results() : treeHtml());
  let sh = null;
  const refresh = () => { const b = $('#ct-body', sh.el); if (b) b.innerHTML = bodyHtml(); };
  sh = openSheet(`${sheetHead('Contents', sub)}
    <form class="search ct-search" role="search">${icon('search')}<input type="search" id="ct-q" placeholder="${pages ? 'Find a chapter, page or words' : 'Find a chapter or words'}" aria-label="Find a chapter${pages ? ', a page' : ''} or words in the text" autocomplete="off" autocorrect="off" spellcheck="false" enterkeyhint="search"></form>
    <div id="ct-body">${bodyHtml()}</div>`, {
    cls: 'tall contents', label: 'Contents',
    onOpen: s => { const on = $('.toc-row.on', s.el); if (on) s.el.scrollTop = Math.max(0, on.offsetTop - s.el.clientHeight * 0.35); },
    onClose: () => clearTimeout(st.t),
    input: e => {
      if (e.target.id !== 'ct-q') return;
      clearTimeout(st.t);
      st.t = setTimeout(() => { st.q = e.target.value.trim(); st.more = 60; refresh(); }, 160);
    },
    submit: () => {
      clearTimeout(st.t);
      const inp = $('#ct-q', sh.el);
      st.q = inp.value.trim();
      st.more = 60;
      refresh();
      const pg = $('#ct-body [data-page]', sh.el);
      if (pg) { sh.close(); onPick(+pg.dataset.i); return; }
      inp.blur();
    },
    act: {
      go: (a, e, s) => { s.close(); onPick(+a.dataset.i); },
      tog: a => {
        const k = +a.dataset.k;
        if (st.open.has(k)) st.open.delete(k); else st.open.add(k);
        refresh();
        const b = $(`[data-act="tog"][data-k="${k}"]`, sh.el);
        if (b) b.focus({ preventScroll: true });
      },
      more: () => { st.more += 60; refresh(); },
    },
  });
  return sh;
}
// Where a move from Contents landed, with a way back to where you were.
let CT_TOAST = null;
function ctMoved(M, i, back) {
  const c = chapterOf(M, i);
  CT_TOAST = toast(`Moved to ${esc(c >= 0 ? chName(M, c) : `${Math.floor(i / Math.max(1, M.n - 1) * 100)}%`)}`, { action: { label: 'Back', fn: back }, cls: 'ct-moved' });
}
// From the reader: choosing a place moves there (paused, so you can see where you are).
function openReaderContents() {
  if (!RD.M) return;
  if (RD.playing) pause();
  const M = RD.M, from = RD.i;
  openContents({ M, item: RD.item, pos: RD.i, end: RD.end, onPick: i => { jump(i); if (i !== from) ctMoved(M, i, () => { if (RD.M === M) jump(from); }); } });
}
// From the library: choosing a place opens the text there.
async function openContentsFor(id) {
  const it = itemById(id);
  if (!it) return;
  let M = null;
  try { M = await loadModel(id); } catch (e) { M = null; }
  if (!M) { toast('Couldn’t open this text.'); return; }
  if (!itemById(id)) return;
  const from = it.pos || 0;
  openContents({
    M, item: it, pos: clamp(from, 0, M.n - 1), end: endOf(it, M),
    onPick: i => {
      it.pos = i;
      save();
      go(`#/read/${id}`);
      if (i !== from) ctMoved(M, i, () => { if (RD.M === M) jump(from); else { it.pos = from; save(); } });
    },
  });
}
