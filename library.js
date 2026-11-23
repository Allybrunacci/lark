/* Lark — your library, adding texts (paste, scan, Safari, files), and your shelf of finished texts */
'use strict';

const SRC_LABEL = { paste: 'Pasted', scan: 'Scanned', article: 'Article', pdf: 'PDF', epub: 'Book', txt: 'Text file', html: 'Web page', wiki: 'Short read', classic: 'Classic', highlights: 'Highlights' };
const minsFor = words => fmtDur(words / S.prefs.wpm * 60000);
const progressOf = it => (it.finished && !it.pos ? 1 : it.words ? clamp(it.pos / Math.max(1, it.words - 1), 0, 1) : 0);
const COVER_URLS = new Map();
function coverHtml(it, cls = '') {
  const t = esc(it.title.length > 60 ? it.title.slice(0, 58) + '…' : it.title);
  return `<span class="cover ${cls}" style="--h:${it.color}" ${it.cover ? `data-cover="${esc(it.id)}"` : ''} aria-hidden="true"><span class="c-title">${t}</span>${it.author ? `<span class="c-author">${esc(it.author.slice(0, 40))}</span>` : ''}<span class="c-mark">${icon(it.src === 'wiki' ? 'globe' : it.src === 'pdf' ? 'file' : it.src === 'epub' ? 'book' : it.src === 'scan' ? 'camera' : it.src === 'classic' ? 'feather' : 'doc', 'sm')}</span></span>`;
}
// Book covers are pictures kept in the phone's storage; they're filled in after the page draws.
async function fillCovers(root) {
  for (const el of $$('[data-cover]', root)) {
    const id = el.dataset.cover;
    let url = COVER_URLS.get(id);
    if (!url) {
      try { const b = await dbGet('covers', id); if (b) { url = URL.createObjectURL(b); COVER_URLS.set(id, url); } } catch (e) { url = null; }
    }
    if (url && document.contains(el)) { el.style.backgroundImage = `url("${url}")`; el.classList.add('img'); }
  }
}
// Saves a new text: its words go into the phone's storage, its details into your library.
const ADDING = new Set(); // texts being saved right now, so the storage tidy-up leaves them alone
const REMOVING = new Set(); // texts just removed, kept in storage while Undo is offered
async function addText({ title, author = '', src = 'paste', doc, cover = null, url = '', lic = '', wiki = '', coll = '', cut = 0 }) {
  const id = uid();
  const clean = cleanDoc({ id, paras: doc.paras, heads: doc.heads || [], hp: doc.hp || [], pages: doc.pages, ti: doc.ti });
  if (!clean) throw new Error('There’s no text to read in that.');
  chapterDoc(clean, src);
  const M = buildModel(clean);
  ADDING.add(id);
  try {
    await dbPut('docs', clean);
    if (cover) await dbPut('covers', cover, id);
  } catch (e) { ADDING.delete(id); throw new Error('There isn’t enough storage space on this phone for that. Remove some texts and try again.'); }
  const it = cleanItem({ id, title: title || guessTitle(clean.paras).title, author, src, words: cut && cut < clean.paras.length ? M.pStart[cut] : M.n, created: Date.now(), cover: !!cover, url, lic, wiki, coll, heads: M.chapters.length, short: !!cut, cut });
  it.cut = cut && cut < clean.paras.length ? cut : 0;
  it.full = M.n;
  S.lib.unshift(it);
  ADDING.delete(id);
  MODELS.set(id, M);
  save();
  return it;
}
const libItem = it => {
  const p = progressOf(it);
  const state = it.finished ? 'Finished' : it.pos ? `${Math.floor(p * 100)}%` : 'Not started';
  return `<li class="lib-row"><a class="lib-main" href="#/read/${esc(it.id)}">${coverHtml(it)}
      <span class="lib-txt"><b>${esc(it.title)}</b><small>${esc([it.author, SRC_LABEL[it.src]].filter(Boolean).join(' · '))}</small>
      <span class="meta">${fmtK(it.words)} words · ${minsFor(it.words * (1 - (it.finished ? 0 : p)))}${it.finished ? '' : it.pos ? ' left' : ''} · <span class="${it.finished ? 'good' : ''}">${state}</span></span>
      ${it.pos && !it.finished ? `<span class="prog" aria-hidden="true"><i style="transform:scaleX(${p.toFixed(3)})"></i></span>` : ''}</span></a>
    <button type="button" class="icon-btn small" data-act="item" data-id="${esc(it.id)}" aria-label="More about ${esc(it.title)}">${icon('more')}</button></li>`;
};
const LB = { f: 'all', sort: 'recent' };
function todayCard() {
  const k = todayKey(), w = wordsOn(k), g = S.prefs.goal, n = streak();
  const met = w >= g;
  return `<section class="card today"><div class="today-ring">${goalRing(76)}<span class="tr-n num">${met ? icon('check') : fmtK(g - w)}</span></div>
    <div class="today-txt"><b>${met ? 'Daily goal reached' : `${fmtInt(g - w)} words to go today`}</b><small>${fmtInt(w)} of ${fmtInt(g)} words${S.days[k] && S.days[k].ms ? ` · ${fmtDur(S.days[k].ms)}` : ''}</small>
    <span class="streak${n ? ' on' : ''}">${icon('flame', 'sm')}${n ? `${plural(n, 'day')} in a row` : 'Reach your goal to start a streak'}</span></div></section>`;
}
function continueCard() {
  const it = S.lib.filter(x => x.opened && !x.finished).sort((a, b) => b.opened - a.opened)[0];
  if (!it) return '';
  const p = progressOf(it);
  return `<a class="card cont" href="#/read/${esc(it.id)}">${coverHtml(it, 'big')}<span class="cont-txt"><small class="eyebrow">Continue reading</small><b>${esc(it.title)}</b>
    <span class="prog" aria-hidden="true"><i style="transform:scaleX(${p.toFixed(3)})"></i></span><small>${Math.floor(p * 100)}% · ${minsFor(it.words * (1 - p))} left</small></span><span class="play-mini" aria-hidden="true">${icon('play')}</span></a>`;
}
VIEWS.library = {
  title: 'Library',
  render() {
    const all = S.lib.filter(it => it.src !== 'highlights');
    const fin = all.filter(x => x.finished).length;
    const head = pageHead('Library', `${plural(all.length, 'text')}${fin ? ` · ${fin} finished` : ''}`, `<button type="button" class="btn primary small" data-act="add">${icon('plus')}Add</button>`);
    if (!all.length) {
      return `${head}${todayCard()}${empty('nest', 'Nothing to read yet', 'Add a PDF or EPUB book, paste an article, scan pages from a paper book, or pick a Short Read.',
        `<div class="stack narrow"><button type="button" class="btn primary wide" data-act="add">${icon('plus')}Add something to read</button><a class="btn outline wide" href="#/browse">${icon('compass')}Browse Short Reads</a></div>`)}`;
    }
    const f = { all: () => true, reading: x => x.pos > 0 && !x.finished, new: x => !x.pos && !x.finished, done: x => !!x.finished }[LB.f] || (() => true);
    const sorter = { recent: (a, b) => Math.max(b.opened, b.created) - Math.max(a.opened, a.created), title: (a, b) => a.title.localeCompare(b.title), short: (a, b) => a.words - b.words, progress: (a, b) => progressOf(b) - progressOf(a) }[LB.sort];
    const list = all.filter(f).sort(sorter);
    return `${head}${todayCard()}${continueCard()}${dailyHighlightCard()}
      <section><div class="row-between"><h2 class="h3">Your texts</h2>
        <label class="sort"><span class="sr">Sort by</span><select id="lb-sort">${[['recent', 'Recent'], ['title', 'Title'], ['short', 'Shortest'], ['progress', 'Progress']].map(([id, n]) => `<option value="${id}"${LB.sort === id ? ' selected' : ''}>${n}</option>`).join('')}</select>${icon('chev-d', 'sm')}</label></div>
        <div class="chips scroll" role="group" aria-label="Show">${[['all', 'All'], ['reading', 'Reading'], ['new', 'Not started'], ['done', 'Finished']].map(([id, n]) => `<button type="button" class="chip${LB.f === id ? ' on' : ''}" data-act="f" data-id="${id}" aria-pressed="${LB.f === id}">${n}</button>`).join('')}</div>
        ${list.length ? `<ul class="lib-list">${list.map(libItem).join('')}</ul>` : '<p class="muted pad">Nothing here yet.</p>'}</section>
      <a class="card linkcard" href="#/shelf">${icon('shelf')}<span><b>Your shelf</b><small>${fin ? `${plural(fin, 'text')} finished` : 'Finished texts line up here'}</small></span>${icon('chev-r')}</a>`;
  },
  after(view) {
    fillCovers(view);
    const s = $('#lb-sort', view);
    if (s) s.addEventListener('change', () => { LB.sort = s.value; render(); });
  },
  act: {
    add: () => openAdd(),
    f: a => { LB.f = a.dataset.id; render(); },
    item: a => openItem(a.dataset.id),
    hlopen: () => go('#/highlights'),
  },
};

/* ---------- one text: details, rename, start again, finished, delete ---------- */
function openItem(id) {
  const it = itemById(id);
  if (!it) return;
  const html = () => `${sheetHead('About this text')}
    <div class="item-head">${coverHtml(it, 'big')}<div><label class="label" for="it-title">Title</label><input id="it-title" type="text" maxlength="200" value="${esc(it.title)}">
      <label class="label" for="it-author">Author</label><input id="it-author" type="text" maxlength="120" value="${esc(it.author)}" placeholder="Optional"></div></div>
    <ul class="facts"><li><span>Kind</span><b>${SRC_LABEL[it.src]}</b></li><li><span>Length</span><b>${fmtInt(it.words)} words · ${minsFor(it.words)}</b></li>
      ${it.heads > 1 ? `<li><span>Chapters</span><b>${it.heads}</b></li>` : ''}<li><span>Added</span><b>${fmtDate(it.created)}</b></li>
      <li><span>Progress</span><b>${it.finished ? `Finished ${fmtDate(it.finished)}` : `${Math.floor(progressOf(it) * 100)}%`}</b></li>
      ${it.read ? `<li><span>You’ve read</span><b>${fmtK(it.read)} words in ${fmtDur(it.ms)}</b></li>` : ''}</ul>
    ${it.lic ? `<p class="attrib">${attribution(it)}</p>` : ''}
    <div class="stack"><a class="btn primary wide" href="#/read/${esc(it.id)}">${icon('play')}${it.pos ? 'Carry on reading' : 'Read'}</a>
      <button type="button" class="btn outline wide" data-act="contents">${icon(it.heads > 1 ? 'list' : 'search')}${it.heads > 1 ? 'Contents' : 'Search the text'}</button>
      ${it.pos ? `<button type="button" class="btn outline wide" data-act="restart">${icon('redo')}Start from the beginning</button>` : ''}
      <button type="button" class="btn outline wide" data-act="finished">${icon('check')}${it.finished ? 'Mark as not finished' : 'Mark as finished'}</button>
      <button type="button" class="btn ghost wide danger-text" data-act="del">${icon('trash')}Remove from library</button></div>`;
  const commit = sh => {
    const t = ($('#it-title', sh.el) || {}).value, a = ($('#it-author', sh.el) || {}).value;
    if (t !== undefined && t.trim() && (t.trim() !== it.title || a.trim() !== it.author)) { it.title = t.trim().slice(0, 200); it.author = (a || '').trim().slice(0, 120); save(); return true; }
    return false;
  };
  openSheet(html(), {
    cls: 'tall', label: 'About this text',
    onOpen: sh => fillCovers(sh.el),
    onClose: sh => { if (commit(sh) && ['library', 'shelf'].includes(UI.cur)) render(); },
    act: {
      contents: (a, e, sh) => { commit(sh); openContentsFor(it.id); },
      restart: (a, e, sh) => { it.pos = 0; save(); sh.close(); go(`#/read/${it.id}`); },
      finished: (a, e, sh) => { it.finished = it.finished ? 0 : Date.now(); if (it.finished) it.pos = 0; save(); sh.set(html()); fillCovers(sh.el); if (['library', 'shelf'].includes(UI.cur)) render(); },
      del: (a, e, sh) => { commit(sh); sh.close(); removeText(it); },
    },
  });
}
function removeText(it) {
  const i = S.lib.indexOf(it);
  if (i < 0) return;
  S.lib.splice(i, 1);
  MODELS.delete(it.id);
  REMOVING.add(it.id);
  save();
  if (['library', 'shelf'].includes(UI.cur)) render();
  let undone = false;
  toast(`Removed ${esc(it.title.length > 40 ? it.title.slice(0, 38) + '…' : it.title)}`, { undo: () => { undone = true; REMOVING.delete(it.id); if (!itemById(it.id)) S.lib.splice(Math.min(i, S.lib.length), 0, it); save(); if (['library', 'shelf'].includes(UI.cur)) render(); } });
  // The words stay in storage for a few seconds so Undo can bring them back.
  setTimeout(() => { REMOVING.delete(it.id); if (!undone && !itemById(it.id)) { dbDel('docs', it.id).catch(() => {}); dbDel('covers', it.id).catch(() => {}); } }, 9000);
}

/* ---------- adding something to read ---------- */
function openAdd() {
  openSheet(`${sheetHead('Add something to read')}
    <div class="add-grid">
      <button type="button" class="add-opt" data-act="paste">${icon('clipboard')}<b>Paste text</b><small>From anywhere</small></button>
      <button type="button" class="add-opt" data-act="article">${icon('compass')}<b>Article from Safari</b><small>Paste what you copied</small></button>
      <button type="button" class="add-opt" data-act="scan">${icon('camera')}<b>Scan pages</b><small>From a paper book</small></button>
      <label class="add-opt file">${icon('file')}<b>Import a file</b><small>PDF, EPUB or text</small><input type="file" data-file="import" accept=".pdf,.epub,.txt,.md,.markdown,.html,.htm,application/pdf,application/epub+zip,text/plain,text/markdown,text/html"></label>
      <a class="add-opt" href="#/browse">${icon('book')}<b>Short Reads</b><small>Wikipedia and classics</small></a>
      <button type="button" class="add-opt" data-act="safari">${icon('share')}<b>Send from Safari</b><small>Set up the shortcut</small></button>
    </div>`, {
    label: 'Add something to read',
    change: (e, sh) => { const el = e.target; if (el.dataset.file === 'import' && el.files[0]) { const f = el.files[0]; sh.close(); runImport(f); } },
    act: { paste: () => openPaste(), article: () => pasteArticle(), scan: () => openScan(), safari: () => openSafariGuide() },
  });
}
async function runImport(file) {
  const sh = openSheet(`${sheetHead('Importing')}<p class="lead">${esc(file.name)}</p><div class="loadbar"><i id="imp-bar"></i></div><p class="muted" id="imp-msg">Reading the file…</p>`, { label: 'Importing' });
  try {
    const r = await importFile(file, f => { const b = $('#imp-bar', sh.el); if (b) b.style.transform = `scaleX(${f.toFixed(3)})`; });
    const it = await addText({ title: r.title, author: r.author, src: r.src, doc: r.doc, cover: r.cover || null });
    sh.close();
    toast(`${icon('check', 'sm')}Added: ${fmtK(it.words)} words`);
    go(`#/read/${it.id}`);
  } catch (e) {
    if (!sh.closed) sh.set(`${sheetHead('Couldn’t import that')}<p class="lead">${esc(e.message || 'Something went wrong.')}</p><button type="button" class="btn primary wide" data-close>OK</button>`);
  }
}
async function readClipboard() {
  if (!navigator.clipboard || !navigator.clipboard.readText) throw new Error('nope');
  return navigator.clipboard.readText();
}
async function saveTyped(text, title, src) {
  const doc = textToDoc(text);
  if (!doc.paras.length) throw new Error('There’s no text in that.');
  let t = (title || '').trim();
  if (!t) { const g = guessTitle(doc.paras, 'Pasted text'); t = g.title; if (g.used && doc.paras.length > 1 && src !== 'scan') { doc.paras.shift(); doc.heads = doc.heads.map(h => ({ ...h, p: h.p - 1 })).filter(h => h.p >= 0); } }
  return addText({ title: t, src, doc });
}
function openPaste(prefill = '') {
  openSheet(`${sheetHead('Paste text')}
    <label class="label" for="pt-title">Title <span class="muted">Optional</span></label><input id="pt-title" type="text" maxlength="200" placeholder="Taken from the first line if you leave it blank">
    <label class="label" for="pt-text">Text</label><textarea id="pt-text" rows="10" placeholder="Paste or type here">${esc(prefill)}</textarea>
    <p class="field-err" id="pt-err" hidden>${icon('alert', 'sm')}Paste some text first.</p>
    <div class="btn-row"><button type="button" class="btn outline" data-act="clip">${icon('clipboard')}Paste</button><button type="button" class="btn primary" data-act="save">${icon('check')}Add and read</button></div>`, {
    cls: 'tall', label: 'Paste text',
    act: {
      clip: async (a, e, sh) => { try { const t = await readClipboard(); if (t) { $('#pt-text', sh.el).value = t; $('#pt-err', sh.el).hidden = true; } else toast('Nothing to paste: copy some text first.'); } catch (err) { toast('Tap in the box, then tap Paste.'); $('#pt-text', sh.el).focus(); } },
      save: async (a, e, sh) => {
        const text = $('#pt-text', sh.el).value;
        if (!text.trim()) { $('#pt-err', sh.el).hidden = false; return; }
        try { const it = await saveTyped(text, $('#pt-title', sh.el).value, 'paste'); sh.close(); go(`#/read/${it.id}`); } catch (err) { toast(esc(err.message)); }
      },
    },
  });
}
// Text copied from Safari (with the Send to Lark shortcut, or Reader view › select all › copy).
async function pasteArticle() {
  let text = '';
  try { text = await readClipboard(); } catch (e) { openPaste(); toast('Tap in the box and paste the article.'); return; }
  text = (text || '').trim();
  if (!text) { openSafariGuide('Nothing copied yet.'); return; }
  if (/^https?:\/\/\S+$/i.test(text)) { openSafariGuide('You copied a link rather than the article.'); return; }
  try {
    const it = await saveTyped(text, '', 'article');
    closeSheet(true);
    toast(`${icon('check', 'sm')}Article added: ${fmtK(it.words)} words`);
    go(`#/read/${it.id}`);
  } catch (e) { toast(esc(e.message)); }
}
function openSafariGuide(problem) {
  S.hide.safari = true;
  save();
  openSheet(`${sheetHead('Send articles from Safari')}
    ${problem ? `<div class="note-card warn">${icon('alert')}<div><p>${esc(problem)}</p></div></div>` : ''}
    <p>Web apps can’t appear in Safari’s share sheet, so a shortcut copies the article for you. Set it up once:</p>
    <ol class="steps"><li>Open the <b>Shortcuts</b> app and tap <b>+</b>.</li>
      <li>Tap the <b>ⓘ</b> button at the bottom and turn on <b>Show in Share Sheet</b>. Set it to receive <b>Safari web pages</b>.</li>
      <li>Add the action <b>Get Article using Safari Reader</b> (it uses the Shortcut Input).</li>
      <li>Add <b>Text</b>, and put in <i>Article › Title</i>, a new line, then <i>Article › Body</i>.</li>
      <li>Add <b>Copy to Clipboard</b>. Name the shortcut <b>Send to Lark</b>.</li></ol>
    <p><b>To use it:</b> in Safari tap Share › <b>Send to Lark</b>, open Lark, tap <b>Add</b> › <b>Article from Safari</b>.</p>
    <p class="hint">No shortcut? Open the page in Safari’s Reader view, select all the text, copy, and paste it here.</p>
    <button type="button" class="btn primary wide" data-act="try">${icon('clipboard')}Paste the article now</button>`, { cls: 'tall', label: 'Send articles from Safari', act: { try: () => pasteArticle() } });
}
// Scanning uses the iPhone's own Live Text: it reads the page with the camera and types it into the box.
function openScan() {
  openSheet(`${sheetHead('Scan pages')}
    <ol class="steps compact"><li>Tap in the box below. When the menu appears, tap <b>Scan Text</b> ${icon('scan', 'sm')} (on the keyboard it’s the same icon).</li>
      <li>Point your camera at the page. When the text is highlighted, tap <b>Insert</b>.</li>
      <li>Turn the page and scan again. Each page is added at the end.</li></ol>
    <label class="label" for="sc-title">Title <span class="muted">Optional</span></label><input id="sc-title" type="text" maxlength="200" placeholder="e.g. Chapter 4">
    <label class="label" for="sc-text">Scanned text</label><textarea id="sc-text" rows="9" placeholder="Tap here, then Scan Text"></textarea>
    <p class="hint" id="sc-count">0 words</p>
    <div class="btn-row"><button type="button" class="btn outline" data-act="newpage">${icon('plus')}Next page</button><button type="button" class="btn primary" data-act="save">${icon('check')}Add and read</button></div>`, {
    cls: 'tall', label: 'Scan pages',
    input: (e, sh) => { if (e.target.id === 'sc-text') { const n = (e.target.value.match(/\S+/g) || []).length; $('#sc-count', sh.el).textContent = plural(n, 'word'); } },
    act: {
      newpage: (a, e, sh) => { const t = $('#sc-text', sh.el); if (t.value && !/\n\n$/.test(t.value)) t.value += '\n\n'; t.focus(); t.setSelectionRange(t.value.length, t.value.length); },
      save: async (a, e, sh) => {
        const text = $('#sc-text', sh.el).value;
        if (!text.trim()) { toast('Scan a page first.'); return; }
        try { const it = await saveTyped(text, $('#sc-title', sh.el).value || `Scanned pages, ${fmtDate(Date.now())}`, 'scan'); sh.close(); go(`#/read/${it.id}`); } catch (err) { toast(esc(err.message)); }
      },
    },
  });
}

/* ---------- your shelf ---------- */
VIEWS.shelf = {
  title: 'Your shelf', tab: 'library',
  render() {
    const done = S.lib.filter(x => x.finished && x.src !== 'highlights').sort((a, b) => a.finished - b.finished);
    const words = sum(Object.values(S.days).map(d => d.w)), ms = sum(Object.values(S.days).map(d => d.ms));
    const head = `${backBtn('#/library', 'Library')}<div class="shelf-head"><p class="big num">${done.length}</p><p class="eyebrow">${done.length === 1 ? 'Text finished' : 'Texts finished'}</p>
      <div class="shelf-stats"><span><b class="num">${fmtK(words)}</b><small>Words read</small></span><span><b class="num">${fmtHours(ms)}</b><small>Time read</small></span><span><b class="num">${streak()}</b><small>Day streak</small></span></div></div>`;
    if (!done.length) return `${head}${empty('shelf', 'Your shelf is empty', 'Every text you finish is added here as a book.', '<a class="btn primary" href="#/library">Go to your library</a>')}`;
    // Fill shelves left to right; each book's thickness follows its length.
    const W = Math.min(window.innerWidth, 640) - 48;
    const rows = [[]];
    let used = 0;
    for (const it of done) {
      const w = Math.round(clamp(16 + Math.sqrt(it.words) / 7, 18, 46));
      if (used + w > W && rows[rows.length - 1].length) { rows.push([]); used = 0; }
      rows[rows.length - 1].push({ it, w, h: 118 + (hashStr(it.id) % 46) });
      used += w + 3;
    }
    return `${head}<div class="shelf">${rows.map(r => `<div class="shelf-row">${r.map(({ it, w, h }) => `<button type="button" class="spine" style="--h:${it.color};width:${w}px;height:${h}px" data-act="item" data-id="${esc(it.id)}" aria-label="${esc(it.title)}"><span>${esc(it.title.length > 48 ? it.title.slice(0, 46) + '…' : it.title)}</span></button>`).join('')}</div><div class="board" aria-hidden="true"></div>`).join('')}</div>`;
  },
  act: { item: a => openItem(a.dataset.id) },
};
