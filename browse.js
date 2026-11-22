/* Lark — Short Reads: non-fiction from Wikipedia (CC BY-SA) in collections, today's featured article, any topic you
   search for, picks based on what you've read, and a shelf of public-domain classics that works offline. */
'use strict';

const WIKI = 'https://en.wikipedia.org';
const COLLECTIONS = [
  { id: 'universe', name: 'The universe', blurb: 'The Big Bang, black holes, dark matter and whether we’re alone', hue: 230, titles: ['Big Bang', 'Black hole', 'Dark matter', 'Cosmic microwave background', 'Exoplanet', 'Fermi paradox'] },
  { id: 'body', name: 'Your body and mind', blurb: 'Sleep, stress, the vagus nerve and the life in your gut', hue: 150, titles: ['Sleep', 'Circadian rhythm', 'Vagus nerve', 'Stress (biology)', 'Placebo', 'Gut microbiota'] },
  { id: 'history', name: 'Turning points', blurb: 'Plague, printing, trade routes and the Moon landing', hue: 28, titles: ['Black Death', 'Printing press', 'Silk Road', 'Columbian exchange', 'Industrial Revolution', 'Apollo 11'] },
  { id: 'money', name: 'Money and markets', blurb: 'Inflation, bubbles, crashes and how we really choose', hue: 95, titles: ['Inflation', 'Tulip mania', 'Great Depression', 'Hyperinflation in the Weimar Republic', 'Compound interest', 'Behavioral economics'] },
  { id: 'mind', name: 'How we think', blurb: 'Biases, habits, flow and the stories we tell ourselves', hue: 280, titles: ['Cognitive bias', 'Dunning–Kruger effect', 'Flow (psychology)', 'Habit', 'Confirmation bias', 'Stanford marshmallow experiment'] },
  { id: 'australia', name: 'Wild Australia', blurb: 'Strange animals, a living reef and ancient places', hue: 18, titles: ['Platypus', 'Great Barrier Reef', 'Kangaroo', 'Uluru', 'Australian magpie', 'Box jellyfish'] },
  { id: 'inventions', name: 'Inventions that changed everything', blurb: 'From steam power to the internet', hue: 195, titles: ['Steam engine', 'Penicillin', 'Transistor', 'Internet', 'Incandescent light bulb', 'Vaccine'] },
  { id: 'power', name: 'Power and persuasion', blurb: 'Negotiation, influence and the games people play', hue: 350, titles: ['Negotiation', 'Persuasion', 'Propaganda', 'Nudge theory', 'Game theory', 'Prisoner’s dilemma'] },
];
const wikiTitle = t => String(t).replace(/’/g, '\'');
const collById = id => COLLECTIONS.find(c => c.id === id) || null;
const inLibrary = title => S.lib.find(x => x.src === 'wiki' && x.wiki.toLowerCase() === wikiTitle(title).toLowerCase()) || null;

/* ---------- Wikipedia ---------- */
// Short descriptions and pictures are kept so collections still show offline.
const WSUM = (() => { try { return Object.assign(dict(), JSON.parse(localStorage.getItem('lark:wiki') || '{}') || {}); } catch (e) { return dict(); } })();
function keepSum(title, s) {
  WSUM[title] = s;
  const keys = Object.keys(WSUM);
  if (keys.length > 250) for (const k of keys.slice(0, keys.length - 250)) delete WSUM[k];
  try { localStorage.setItem('lark:wiki', JSON.stringify(WSUM)); } catch (e) { /* full */ }
}
async function getJson(url, ms = 15000) {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), ms);
  try {
    const r = await fetch(url, { signal: ctl.signal, headers: { 'Api-User-Agent': 'Lark reader (personal use)' } });
    if (!r.ok) throw new Error(r.status === 404 ? 'not found' : `HTTP ${r.status}`);
    return await r.json();
  } finally { clearTimeout(t); }
}
async function wikiSummary(title) {
  const t = wikiTitle(title);
  if (WSUM[t]) return WSUM[t];
  const j = await getJson(`${WIKI}/api/rest_v1/page/summary/${encodeURIComponent(t.replace(/ /g, '_'))}?redirect=true`);
  const s = { t: j.title || t, d: str(j.description, 200), x: str(j.extract, 600), th: safeUrl(j.thumbnail && j.thumbnail.source) };
  keepSum(t, s);
  return s;
}
async function wikiSearch(q) {
  const j = await getJson(`${WIKI}/w/rest.php/v1/search/page?q=${encodeURIComponent(q)}&limit=12`);
  return (j.pages || []).map(p => ({ t: p.title, d: str(p.description, 200), th: p.thumbnail && p.thumbnail.url ? safeUrl(`https:${p.thumbnail.url.replace(/^https?:/, '')}`) : '' }));
}
const FEATURED = { day: '', v: null };
async function wikiFeatured() {
  const d = new Date(), key = dkey(d);
  if (FEATURED.day === key && FEATURED.v) return FEATURED.v;
  const feed = (y, m, dd) => getJson(`${WIKI}/api/rest_v1/feed/featured/${y}/${pad(m)}/${pad(dd)}`).catch(() => ({}));
  // Your date first; Wikipedia's own (UTC) date if yours is a day ahead and it isn't out yet.
  let j = await feed(d.getFullYear(), d.getMonth() + 1, d.getDate());
  if (!j.tfa && d.getUTCDate() !== d.getDate()) j = await feed(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate());
  const a = j.tfa;
  if (!a) { if (!Object.keys(j).length) throw new Error('offline'); return null; }
  const t = (a.titles && a.titles.normalized) || a.normalizedtitle || a.title;
  const v = { t, d: str(a.description, 200), x: str(a.extract, 600), th: safeUrl(a.thumbnail && a.thumbnail.source) };
  keepSum(t, v);
  FEATURED.day = key;
  FEATURED.v = v;
  return v;
}
async function wikiMoreLike(titles) {
  const q = titles.slice(0, 3).map(t => wikiTitle(t)).join('|');
  const j = await getJson(`${WIKI}/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(`morelike:${q}`)}&srlimit=10&srnamespace=0&srprop=&format=json&origin=*`);
  return ((j.query && j.query.search) || []).map(s => s.title);
}
const END_SECTIONS = /^(see also|references|notes|further reading|external links|bibliography|sources|citations|footnotes|explanatory notes|works cited|notes and references|general and cited sources|cited sources|general sources|gallery|literature|selected works|discography|filmography)$/i;
// A Wikipedia article as plain reading text: no tables, boxes, references or pronunciation guides.
function wikiToDoc(html) {
  const d = new DOMParser().parseFromString(html, 'text/html');
  const root = d.querySelector('.mw-parser-output') || d.body;
  for (const h of root.querySelectorAll('h2')) {
    if (!END_SECTIONS.test(squash(h.textContent || ''))) continue;
    let el = h.closest('.mw-heading') || h;
    while (el.parentElement && el.parentElement !== root) el = el.parentElement;
    while (el) { const nx = el.nextElementSibling; el.remove(); el = nx; }
    break;
  }
  root.querySelectorAll('.mwe-math-element').forEach(el => { const m = el.querySelector('math'); const t = squash((m && m.textContent) || ''); el.replaceWith(d.createTextNode(t && t.length <= 40 ? t : 'a formula')); });
  root.querySelectorAll('.infobox, .navbox, .vertical-navbox, .sidebar, .reflist, .references, sup, .mw-editsection, figure, .thumb, .hatnote, .metadata, .ambox, .noprint, style, link, .mw-empty-elt, .gallery, .toc, table, .shortdescription, .mw-references-wrap, .refbegin, .portalbox, .sistersitebox, .side-box, .catlinks, .IPA, .rt-commentedText, .nowrap .IPA, [title^="Representation in the International Phonetic"], .mw-kartographer-maplink, .geo-default, .plainlinks.metadata, .dablink, .rellink, .quotebox, .mod-gallery, .reference, .mw-cite-backlink').forEach(el => el.remove());
  const out = htmlToDoc(root);
  const tidyP = p => p.replace(/\[(\d+|[a-z]|citation needed|note \d+|clarification needed)\]/gi, '').replace(/\(\s*(listen|help·info|[;,:/·\s]*)\s*\)/gi, '').replace(/\(\s*[;,]\s*/g, '(').replace(/\s+([,.;:!?])/g, '$1').replace(/\s{2,}/g, ' ').trim();
  const keep = [], map = new Map();
  out.paras.forEach((p, k) => { const t = tidyP(p); if (t && LETTER.test(t)) { map.set(k, keep.length); keep.push(t); } });
  const heads = out.heads.filter(h => h.lv === 2 && map.has(h.p)).map(h => ({ p: map.get(h.p), t: tidyP(h.t), h: true }));
  if (keep.length && (!heads.length || heads[0].p > 0)) heads.unshift({ p: 0, t: 'Introduction', h: false });
  const hp = out.hp.filter(p => map.has(p)).map(p => map.get(p));
  return { paras: keep, heads, hp };
}
const ARTICLES = new Map();
async function wikiArticle(title) {
  const t = wikiTitle(title);
  if (ARTICLES.has(t)) return ARTICLES.get(t);
  const j = await getJson(`${WIKI}/w/api.php?action=parse&page=${encodeURIComponent(t)}&prop=text&formatversion=2&format=json&origin=*&redirects=1&disableeditsection=1&disabletoc=1`, 25000);
  if (j.error) throw new Error(j.error.code === 'missingtitle' ? 'That article doesn’t exist.' : j.error.info || 'Wikipedia error');
  const real = j.parse.title || t;
  const doc = wikiToDoc(j.parse.text || '');
  const words = countWords(doc);
  const a = { t: real, url: `${WIKI}/wiki/${encodeURIComponent(real.replace(/ /g, '_'))}`, doc, words };
  ARTICLES.set(t, a);
  return a;
}
// A short read stops at a section break near 15 minutes at your speed.
function shortCut(doc, words) {
  const target = 15 * S.prefs.wpm;
  if (words <= target * 1.25) return 0;
  let acc = 0;
  const counts = doc.paras.map(p => tokenizePara(p).length);
  const starts = new Set(doc.heads.map(h => h.p));
  let best = 0;
  for (let p = 0; p < counts.length; p++) {
    if (starts.has(p) && p > 0 && acc >= target * 0.5 && acc <= target * 1.15) best = p;
    acc += counts[p];
    if (acc > target * 1.15) break;
  }
  if (best) return best;
  acc = 0;
  for (let p = 0; p < counts.length; p++) { acc += counts[p]; if (acc >= target) return p + 1; }
  return 0;
}
const offlineMsg = '<p class="muted">You’re offline, or Wikipedia didn’t answer. Short Reads need the internet to download. Once added, they’re saved on your phone for offline reading.</p>';

/* ---------- covers for reads ---------- */
const readCover = (title, hue, th, cls = '') => `<span class="rcover ${cls}" style="--h:${hue}"${th ? ` data-th="${esc(th)}"` : ''}><span>${esc(title)}</span></span>`;
// Pictures come from Wikipedia, so they only show when you're online.
function fillThumbs(root) {
  for (const el of $$('[data-th]', root)) {
    const img = new Image();
    img.onload = () => { if (document.contains(el)) { el.style.backgroundImage = `url("${el.dataset.th}")`; el.classList.add('img'); } };
    img.src = el.dataset.th;
  }
}

/* ---------- the Browse screen ---------- */
const BR = { q: '', results: null, searching: false, picks: null, picksFor: '' };
VIEWS.browse = {
  title: 'Short Reads', tab: 'browse',
  render(param) {
    if (param === 'classics') return classicsView();
    if (param) return collectionView(param);
    const counts = id => S.lib.filter(x => x.coll === id).length;
    return `${pageHead('Short Reads', '10 to 20 minute non-fiction, in collections. New reads every day.')}
      <div class="search"><label class="sr" for="br-q">Search any topic</label>${icon('search')}<input id="br-q" type="search" placeholder="Search any topic on Wikipedia" value="${esc(BR.q)}" autocomplete="off" enterkeyhint="search"></div>
      <div id="br-results">${resultsHtml()}</div>
      <section id="br-featured"><h2 class="h3">Today’s featured article</h2><div class="feat-card skeleton"></div></section>
      <section id="br-picks" hidden><h2 class="h3">Picked for you</h2><p class="sub tight">Based on what you’ve been reading</p><div class="hscroll" id="br-picks-list"></div></section>
      <section><h2 class="h3">Collections</h2><p class="sub tight">Short reads on one theme</p>
        <div class="coll-grid">${COLLECTIONS.map(c => `<a class="coll" href="#/browse/${c.id}"><span class="stack3">${c.titles.slice(0, 3).map((t, k) => readCover(t, (c.hue + k * 14) % 360, '', `s${k}`)).join('')}</span>
          <b>${esc(c.name)}</b><small>${esc(c.blurb)}</small><span class="meta">${plural(c.titles.length, 'read')}${counts(c.id) ? ` · ${counts(c.id)} in your library` : ''}</span></a>`).join('')}</div></section>
      <a class="card linkcard classics-link" href="#/browse/classics">${ART.vig('feather')}<span><b>Classics: time, rest and a good life</b><small>Short public domain essays that work offline</small></span>${icon('chev-r')}</a>
      <p class="attrib">Short Reads come from Wikipedia, the free encyclopedia, under CC BY-SA 4.0.</p>`;
  },
  after(view, param) {
    if (param) { fillThumbs(view); if (param !== 'classics') loadCollectionSums(param); return null; }
    const q = $('#br-q', view);
    let t = 0;
    q.addEventListener('input', () => { clearTimeout(t); BR.q = q.value; t = setTimeout(runSearch, 400); });
    q.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); clearTimeout(t); BR.q = q.value; runSearch(); q.blur(); } });
    loadFeatured();
    loadPicks();
    return () => clearTimeout(t);
  },
  act: {
    open: a => openWikiPreview(a.dataset.t, a.dataset.coll || ''),
    clear: () => { BR.q = ''; BR.results = null; render(); },
    classic: a => openClassic(a.dataset.id),
  },
};
function resultsHtml() {
  if (!BR.q.trim()) return '';
  if (BR.searching) return '<p class="muted pad">Searching…</p>';
  if (BR.results === 'offline') return offlineMsg;
  if (!BR.results) return '';
  if (!BR.results.length) return `<p class="muted pad">Nothing found for “${esc(BR.q)}”.</p>`;
  return `<ul class="res-list">${BR.results.map(r => `<li><button type="button" data-act="open" data-t="${esc(r.t)}">${readCover(r.t, hashStr(r.t) % 360, r.th, 'sm')}<span><b>${esc(r.t)}</b><small>${esc(r.d || 'Wikipedia article')}</small></span>${inLibrary(r.t) ? `<span class="tag">${icon('check', 'sm')}In library</span>` : ''}</button></li>`).join('')}</ul>
    <button type="button" class="btn ghost small" data-act="clear">${icon('close', 'sm')}Clear search</button>`;
}
async function runSearch() {
  const q = BR.q.trim();
  const box = $('#br-results');
  if (!q) { BR.results = null; if (box) box.innerHTML = ''; return; }
  BR.searching = true;
  if (box) box.innerHTML = resultsHtml();
  try { BR.results = await wikiSearch(q); } catch (e) { BR.results = 'offline'; }
  BR.searching = false;
  if (BR.q.trim() !== q) return;
  const b = $('#br-results');
  if (b) { b.innerHTML = resultsHtml(); fillThumbs(b); }
}
async function loadFeatured() {
  const box = $('#br-featured');
  if (!box) return;
  try {
    const f = await wikiFeatured();
    if (!f || !document.contains(box)) { if (box) box.hidden = true; return; }
    box.innerHTML = `<h2 class="h3">Today’s featured article</h2><button type="button" class="feat-card" data-act="open" data-t="${esc(f.t)}">${readCover(f.t, hashStr(f.t) % 360, f.th, 'wide')}
      <span class="feat-txt"><small class="eyebrow">${esc(fmtDay(dkey(new Date())))}</small><b>${esc(f.t)}</b><small>${esc(excerpt(f.x, 190))}</small></span></button>`;
    fillThumbs(box);
  } catch (e) { if (document.contains(box)) box.innerHTML = `<h2 class="h3">Today’s featured article</h2>${offlineMsg}`; }
}
async function loadPicks() {
  const box = $('#br-picks');
  const seeds = S.recent.concat(S.lib.filter(x => x.src === 'wiki').sort((a, b) => b.opened - a.opened).map(x => x.wiki)).filter((t, k, a) => t && a.indexOf(t) === k);
  if (!box || !seeds.length) return;
  const key = seeds.slice(0, 3).join('|');
  try {
    if (BR.picksFor !== key) { BR.picks = await wikiMoreLike(seeds); BR.picksFor = key; }
    const list = BR.picks.filter(t => !inLibrary(t)).slice(0, 8);
    if (!list.length || !document.contains(box)) return;
    $('#br-picks-list').innerHTML = list.map(t => `<button type="button" class="pick" data-act="open" data-t="${esc(t)}">${readCover(t, hashStr(t) % 360, (WSUM[wikiTitle(t)] || {}).th, 'tall')}<b>${esc(t)}</b></button>`).join('');
    box.hidden = false;
    fillThumbs(box);
  } catch (e) { /* offline: no picks */ }
}
function collectionView(id) {
  const c = collById(id);
  if (!c) return `${backBtn('#/browse', 'Short Reads')}${empty('nest', 'Collection not found', '')}`;
  return `${backBtn('#/browse', 'Short Reads')}${pageHead(esc(c.name), esc(c.blurb))}
    <ul class="res-list big" id="coll-list">${c.titles.map(t => { const s = WSUM[wikiTitle(t)] || {}; const it = inLibrary(t); return `<li><button type="button" data-act="open" data-t="${esc(t)}" data-coll="${c.id}">${readCover(t, (c.hue + hashStr(t) % 40) % 360, s.th, 'sm')}
      <span><b>${esc(t)}</b><small data-sum="${esc(wikiTitle(t))}">${esc(s.d || s.x ? (s.d || s.x.slice(0, 120)) : 'Tap to preview')}</small>${it ? `<span class="meta good">${it.finished ? 'Finished' : 'In your library'}</span>` : ''}</span>${icon('chev-r')}</button></li>`; }).join('')}</ul>
    <p class="attrib">From Wikipedia, under CC BY-SA 4.0.</p>`;
}
async function loadCollectionSums(id) {
  const c = collById(id);
  if (!c) return;
  for (const t of c.titles) {
    if (WSUM[wikiTitle(t)]) continue;
    try {
      const s = await wikiSummary(t);
      const el = $(`[data-sum="${CSS.escape(wikiTitle(t))}"]`);
      if (el) el.textContent = s.d || s.x.slice(0, 120);
      const btn = el && el.closest('button');
      const cov = btn && $('.rcover', btn);
      if (cov && s.th) { cov.dataset.th = s.th; fillThumbs(btn); }
    } catch (e) { return; }
  }
}
// Preview: what it's about, and how long the short and full versions take at your speed.
async function openWikiPreview(title, coll) {
  const have = inLibrary(title);
  if (have) { go(`#/read/${have.id}`); return; }
  const sh = openSheet(`${sheetHead(esc(title))}<p class="muted">Loading…</p>`, { cls: 'tall', label: title });
  let sum = WSUM[wikiTitle(title)] || null, art = null;
  try {
    [sum, art] = await Promise.all([sum ? Promise.resolve(sum) : wikiSummary(title).catch(() => null), wikiArticle(title)]);
  } catch (e) {
    if (!sh.closed) sh.set(`${sheetHead(esc(title))}${e.message === 'That article doesn’t exist.' ? '<p>That article doesn’t exist.</p>' : offlineMsg}`);
    return;
  }
  if (sh.closed) return;
  const cut = shortCut(art.doc, art.words);
  const shortWords = cut ? sum0(art.doc.paras.slice(0, cut)) : art.words;
  sh.set(`${sheetHead(esc(art.t), sum && sum.d ? esc(sum.d) : 'Wikipedia')}
    ${sum && sum.th ? `<div class="prev-img" style="background-image:url('${esc(sum.th)}')"></div>` : ''}
    <p class="lead">${esc(excerpt(sum && sum.x ? sum.x : art.doc.paras[0], 360))}</p>
    <div class="stack">${cut ? `<button type="button" class="btn primary wide" data-act="add" data-cut="${cut}">${icon('play')}Short read · ${minsFor(shortWords)}</button>
      <button type="button" class="btn outline wide" data-act="add" data-cut="0">${icon('book')}Full article · ${minsFor(art.words)}</button>`
      : `<button type="button" class="btn primary wide" data-act="add" data-cut="0">${icon('play')}Read · ${minsFor(art.words)}</button>`}</div>
    <p class="attrib">From the Wikipedia article <a href="${esc(art.url)}" target="_blank" rel="noopener">${esc(art.t)}</a>, under CC BY-SA 4.0. Lark keeps the main text and leaves out tables, boxes and references.</p>`);
  sh.opts.act = {
    add: async (a) => {
      try {
        const it = await addText({ title: art.t, src: 'wiki', doc: art.doc, url: art.url, lic: 'cc-by-sa', wiki: art.t, coll, cut: +a.dataset.cut });
        sh.close();
        go(`#/read/${it.id}`);
      } catch (e) { toast(esc(e.message)); }
    },
  };
}
const sum0 = paras => paras.reduce((t, p) => t + tokenizePara(p).length, 0);
// A few sentences of a description, ending at a full stop (or a whole word) rather than mid-word.
function excerpt(s, n) {
  s = squash(s || '');
  if (s.length <= n) return s;
  const cut = s.slice(0, n);
  const end = Math.max(cut.lastIndexOf('. '), cut.lastIndexOf('! '), cut.lastIndexOf('? '));
  return end > n * 0.45 ? cut.slice(0, end + 1) : `${cut.slice(0, cut.lastIndexOf(' ')).replace(/[,;:]$/, '')}…`;
}

/* ---------- classics, bundled with the app (public domain) ---------- */
let CLASSICS = null;
async function loadClassics() {
  if (CLASSICS) return CLASSICS;
  const r = await fetch('classics.json');
  CLASSICS = await r.json();
  return CLASSICS;
}
function classicsView() {
  setTimeout(async () => {
    const box = $('#cl-list');
    if (!box) return;
    try {
      const list = await loadClassics();
      box.innerHTML = list.map(c => { const it = S.lib.find(x => x.src === 'classic' && x.coll === c.id); const w = sum0(c.paras); return `<li><button type="button" data-act="classic" data-id="${esc(c.id)}">${readCover(c.title, c.hue || 40, '', 'sm')}
        <span><b>${esc(c.title)}</b><small>${esc(c.author)}, ${esc(String(c.year))}</small><span class="meta${it ? ' good' : ''}">${it ? (it.finished ? 'Finished' : 'In your library') : `${fmtK(w)} words · ${minsFor(w)}`}</span></span>${icon('chev-r')}</button></li>`; }).join('');
    } catch (e) { box.innerHTML = '<li class="muted pad">Couldn’t load the classics.</li>'; }
  }, 0);
  return `${backBtn('#/browse', 'Short Reads')}${pageHead('Classics', 'Time, rest and a good life: short essays from writers who thought hard about how to spend a day')}
    <ul class="res-list big" id="cl-list"><li class="muted pad">Loading…</li></ul>
    <p class="attrib">These texts are in the public domain. Transcriptions from Project Gutenberg.</p>`;
}
async function openClassic(id) {
  const list = await loadClassics();
  const c = list.find(x => x.id === id);
  if (!c) return;
  const have = S.lib.find(x => x.src === 'classic' && x.coll === c.id);
  if (have) { go(`#/read/${have.id}`); return; }
  const w = sum0(c.paras);
  openSheet(`${sheetHead(esc(c.title), `${esc(c.author)}, ${esc(String(c.year))}`)}<p class="lead">${esc(c.about)}</p>
    <button type="button" class="btn primary wide" data-act="add">${icon('play')}Read · ${minsFor(w)}</button>
    <p class="attrib">Public domain${c.url ? `, from <a href="${esc(c.url)}" target="_blank" rel="noopener">Project Gutenberg</a>` : ''}.</p>`, {
    label: c.title,
    act: { add: async (a, e, sh) => { try { const it = await addText({ title: c.title, author: c.author, src: 'classic', doc: { paras: c.paras, heads: c.heads || [], hp: [] }, url: safeUrl(c.url), lic: 'pd', coll: c.id }); sh.close(); go(`#/read/${it.id}`); } catch (err) { toast(esc(err.message)); } } },
  });
}
