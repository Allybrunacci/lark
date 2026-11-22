/* Lark — highlights: save passages while you read, see them sorted into themes, and have old ones brought back */
'use strict';

const STOP = new Set(('about above after again against almost along already also although always among another anyone anything around because become been before being below between both cannot could does doing done down during each either else enough even ever every first from further good great have having here herself himself however into itself just know last least less like little made make many might more most much must myself near need never next none nothing often once only other others otherwise ought ours ourselves over perhaps rather really same seem seemed seems several shall should since some something sometimes still such than that their theirs them themselves then there these they thing things this those though three through thus together toward towards under until upon used using very want well were what whatever when where whether which while whom whose will with within without would year years your yours yourself yourselves said says also back came come comes each even going gone gets give given goes kind lot lots mean means part people place point right shows take taken takes tell than time times took turn turns ways went word words work world made make makes making maybe much often quite rather saying seen show small something soon still sure thought today true two upon used want whole within without yet able across actually almost another anyone become becomes began begin begins best better called certain clear close different early else ever fact feel felt find found four full gave half hand hard high keep large later left less life likely line long look looked looking main matter mind moment most move must name needs new next number nothing old open order own play put real rest round second seem self shall side simply since six sort start state stay stop such taking ten term terms there therefore thing third thus tried trying turned type under unless used using usually various whose wide wish within world worse write wrote year young first last other others which where while these those through been being have having would could should might must shall will just only also very more most much many some such than then them they this that what when with from your yours into over under about after before again because between both each every few further here himself herself itself myself ourselves themselves theirs there these whose whom why how all any are but can did does for had has her him his its not now off one our out own she the too two was way who you yet').split(' '));
function stem(w) {
  if (w.length > 5 && w.endsWith('ies')) return w.slice(0, -3) + 'y';
  if (w.length > 6 && w.endsWith('ing')) return w.slice(0, -3);
  if (w.length > 5 && w.endsWith('ed') && !w.endsWith('eed')) return w.slice(0, -2);
  if (w.length > 4 && w.endsWith('s') && !/(ss|us|is)$/.test(w)) return w.slice(0, -1);
  return w;
}
// Themes: words that come up in more than one of your highlights, worked out on the phone.
function themesOf(list) {
  const df = new Map(), forms = new Map();
  for (const h of list) {
    const seen = new Set();
    for (const raw of h.text.toLowerCase().match(/\p{L}[\p{L}'’-]*/gu) || []) {
      const w = raw.replace(/['’]s$/, '').replace(/^-+|-+$/g, '');
      if (w.length < 4 || STOP.has(w)) continue;
      const s = stem(w);
      if (s.length < 4 || STOP.has(s)) continue;
      const f = forms.get(s) || new Map();
      f.set(w, (f.get(w) || 0) + 1);
      forms.set(s, f);
      if (seen.has(s)) continue;
      seen.add(s);
      df.set(s, (df.get(s) || []).concat(h.id));
    }
  }
  const cands = Array.from(df.entries()).filter(([, ids]) => ids.length >= 2 && (list.length < 5 || ids.length <= list.length * 0.75))
    .sort((a, b) => b[1].length - a[1].length || b[0].length - a[0].length);
  const picked = [];
  for (const [s, ids] of cands) {
    const set = new Set(ids);
    if (picked.some(p => { const inter = p.ids.filter(x => set.has(x)).length; return inter / (p.ids.length + ids.length - inter) > 0.6; })) continue;
    const name = Array.from(forms.get(s).entries()).sort((a, b) => b[1] - a[1])[0][0];
    picked.push({ key: s, name: name[0].toUpperCase() + name.slice(1), ids });
    if (picked.length >= 8) break;
  }
  return picked;
}
let THEME_CACHE = { at: -1, v: [] };
const themes = () => { if (THEME_CACHE.at !== S.hl.length + S.savedAt) THEME_CACHE = { at: S.hl.length + S.savedAt, v: themesOf(S.hl) }; return THEME_CACHE.v; };

/* ---------- picked for you: older highlights you haven't seen lately come back ---------- */
let SHUFFLE = 0;
function picks(n = 5) {
  const day = todayKey(), now = Date.now();
  return S.hl.map(h => {
    const age = (now - Math.max(h.seen, h.at)) / 864e5;
    const jitter = (hashStr(`${day}:${SHUFFLE}:${h.id}`) % 1000) / 1000;
    return { h, score: Math.min(age, 60) / 60 + jitter * (SHUFFLE ? 2 : 0.6) };
  }).sort((a, b) => b.score - a.score).slice(0, n).map(x => x.h);
}
function markSeen(list) {
  const start = fromKey(todayKey()).getTime() + (S.prefs.dayStart || 0) * 3600e3;
  let changed = false;
  for (const h of list) if (h.seen < start) { h.seen = Date.now(); changed = true; }
  if (changed) save();
}
function dailyHighlightCard() {
  if (!S.hl.length) return '';
  const h = picks(1)[0];
  markSeen([h]);
  return `<a class="card hl-daily" href="#/highlights"><small class="eyebrow">${icon('mark', 'sm')}From your highlights</small><blockquote>${esc(h.text.length > 260 ? h.text.slice(0, 258) + '…' : h.text)}</blockquote><small class="muted">${esc(h.title)}</small></a>`;
}

/* ---------- saving a highlight while reading ---------- */
function sentenceText(M, a, b) {
  const parts = [];
  for (let i = a; i < b;) {
    const p = M.tp[i];
    const end = Math.min(b, M.pStart[p + 1]);
    parts.push(M.doc.paras[p].slice(M.ts[i], M.te[end - 1]));
    i = end;
  }
  return parts.join('\n\n');
}
function addHighlightAt(rd, edit) {
  const M = rd.M;
  const [a, b] = sentenceRange(M, sentenceOf(M, rd.i));
  const exists = S.hl.find(h => h.doc === rd.id && h.a === a && h.b === b);
  if (exists) { if (edit) editHighlight(exists); else toast('Already in your highlights'); return; }
  const h = cleanHl({ id: uid(), doc: rd.id === '_temp' ? '' : rd.id, title: rd.item ? rd.item.title : '', text: sentenceText(M, a, b), a, b, at: Date.now() });
  if (!h) return;
  S.hl.unshift(h);
  save();
  buzz(12);
  if (edit) editHighlight(h, M);
  else toast(`${icon('mark', 'sm')}Saved to highlights`, { action: { label: 'Edit', fn: () => { const was = RD.playing; if (was) pause(); editHighlight(h, M); } } });
}
// Edit: take in the sentence before or after, add a note, copy, share or delete.
async function editHighlight(h, model) {
  let M = model || null;
  if (!M && h.doc && itemById(h.doc)) { try { M = await loadModel(h.doc); } catch (e) { M = null; } }
  const canGrow = !!(M && h.doc && h.b <= M.n);
  const html = () => `${sheetHead('Highlight', esc(h.title))}
    <blockquote class="hl-edit">${esc(h.text)}</blockquote>
    ${canGrow ? `<div class="grow"><span class="muted">Sentences</span><div class="btn-row tight">
      <button type="button" class="btn small outline" data-act="grow" data-d="before" ${h.a <= 0 ? 'disabled' : ''}>${icon('plus', 'sm')}Before</button>
      <button type="button" class="btn small outline" data-act="grow" data-d="after" ${h.b >= M.n ? 'disabled' : ''}>${icon('plus', 'sm')}After</button>
      <button type="button" class="btn small ghost" data-act="shrink" ${sentenceOf(M, h.a) === sentenceOf(M, h.b - 1) ? 'disabled' : ''}>${icon('minus', 'sm')}Fewer</button></div></div>` : ''}
    <label class="label" for="hl-note">Your note <span class="muted">Optional</span></label><textarea id="hl-note" rows="3" maxlength="2000" placeholder="Why this stood out">${esc(h.note)}</textarea>
    <div class="btn-row"><button type="button" class="btn outline" data-act="copy">${icon('copy')}Copy</button>${navigator.share ? `<button type="button" class="btn outline" data-act="share">${icon('share')}Share</button>` : ''}
      ${h.doc && itemById(h.doc) && UI.cur !== 'read' ? `<button type="button" class="btn outline" data-act="goto">${icon('book')}Open</button>` : ''}</div>
    <button type="button" class="btn ghost wide danger-text" data-act="del">${icon('trash')}Delete highlight</button>`;
  const quote = () => `“${h.text}”${h.title ? ` — ${h.title}` : ''}`;
  // "Fewer" takes back the side you last added to (the end, unless you last added before).
  let lastDir = 'after';
  openSheet(html(), {
    cls: 'tall', label: 'Highlight',
    input: e => { if (e.target.id === 'hl-note') h.note = e.target.value.slice(0, 2000); },
    onClose: () => { save(); if (UI.cur === 'highlights') render(); },
    act: {
      grow: (a, e, sh) => {
        lastDir = a.dataset.d;
        if (a.dataset.d === 'before') { const s = sentenceOf(M, h.a); if (s > 0) h.a = M.sent[s - 1]; } else { const s = sentenceOf(M, h.b); h.b = sentenceRange(M, s)[1]; }
        h.text = sentenceText(M, h.a, h.b).slice(0, 4000);
        sh.set(html());
      },
      shrink: (a, e, sh) => {
        const s0 = sentenceOf(M, h.a), s1 = sentenceOf(M, h.b - 1);
        if (s0 >= s1) return;
        if (lastDir === 'before') h.a = M.sent[s0 + 1]; else h.b = M.sent[s1];
        h.text = sentenceText(M, h.a, h.b).slice(0, 4000);
        sh.set(html());
      },
      copy: async () => { try { await navigator.clipboard.writeText(quote()); toast(`${icon('check', 'sm')}Copied`); } catch (e) { toast('Couldn’t copy on this device.'); } },
      share: async () => { try { await navigator.share({ text: quote() }); } catch (e) { /* cancelled */ } },
      goto: (a, e, sh) => { const it = itemById(h.doc); if (it) { it.pos = h.a; save(); sh.close(); go(`#/read/${it.id}`); } },
      del: (a, e, sh) => {
        const i = S.hl.indexOf(h);
        sh.close();
        if (i < 0) return;
        S.hl.splice(i, 1);
        save();
        if (UI.cur === 'highlights') render();
        toast('Highlight deleted', { undo: () => { S.hl.splice(i, 0, h); save(); if (UI.cur === 'highlights') render(); } });
      },
    },
  });
}

/* ---------- the Highlights screen ---------- */
const HL = { order: 'latest' };
const hlCard = (h, cls = '') => `<li><button type="button" class="hl-card ${cls}" data-act="hl" data-id="${esc(h.id)}"><blockquote>${esc(h.text.length > 420 ? h.text.slice(0, 418) + '…' : h.text)}</blockquote>
  <span class="hl-meta"><span>${esc(h.title || 'Highlight')}</span><span>${plural((h.text.match(/\S+/g) || []).length, 'word')}</span></span>${h.note ? `<span class="hl-note">${icon('edit', 'sm')}${esc(h.note.slice(0, 140))}</span>` : ''}</button></li>`;
VIEWS.highlights = {
  title: 'Highlights', tab: 'highlights',
  render(param) {
    const [kind, key] = (param || '').split('/');
    if (kind === 'theme') {
      const t = themes().find(x => x.key === key);
      const list = t ? S.hl.filter(h => t.ids.includes(h.id)) : [];
      return `${backBtn('#/highlights', 'Highlights')}${pageHead(esc(t ? t.name : 'Theme'), plural(list.length, 'highlight'), list.length ? `<button type="button" class="btn small outline" data-act="readset" data-kind="theme" data-key="${esc(key)}">${icon('play')}Read</button>` : '')}
        ${list.length ? `<ul class="hl-list">${list.map(h => hlCard(h)).join('')}</ul>` : '<p class="muted">This theme has no highlights now.</p>'}`;
    }
    if (kind === 'doc') {
      const it = itemById(key);
      const list = S.hl.filter(h => h.doc === key).sort((a, b) => a.a - b.a);
      return `${backBtn('#/highlights', 'Highlights')}${pageHead(esc(it ? it.title : 'Highlights'), plural(list.length, 'highlight'), list.length ? `<button type="button" class="btn small outline" data-act="readset" data-kind="doc" data-key="${esc(key)}">${icon('play')}Read</button>` : '')}
        ${list.length ? `<ul class="hl-list">${list.map(h => hlCard(h)).join('')}</ul>` : '<p class="muted">No highlights from this text yet.</p>'}`;
    }
    if (!S.hl.length) return `${pageHead('Highlights')}${empty('quote', 'No highlights yet', 'While you read, tap the highlight button to save the sentence you’re on. Lark sorts them into themes and brings old ones back to you here.', '<a class="btn primary" href="#/library">Go to your library</a>')}`;
    const pk = picks(5);
    markSeen(pk);
    const th = themes();
    const groups = new Map();
    for (const h of S.hl) { const k = h.doc || `t:${h.title}`; if (!groups.has(k)) groups.set(k, { k, doc: h.doc, title: h.title, list: [], last: 0 }); const g = groups.get(k); g.list.push(h); g.last = Math.max(g.last, h.at); }
    const gs = Array.from(groups.values()).sort((a, b) => (HL.order === 'latest' ? b.last - a.last : a.last - b.last));
    return `${pageHead('Highlights', plural(S.hl.length, 'highlight'), `<button type="button" class="btn small outline" data-act="readall">${icon('play')}Read them</button>`)}
      <section><div class="row-between"><h2 class="h3">Picked for you</h2><button type="button" class="btn small ghost" data-act="shuffle">${icon('shuffle')}Shuffle</button></div>
        <ul class="hscroll hl-picks">${pk.map(h => hlCard(h, 'pick')).join('')}</ul></section>
      ${th.length ? `<section><h2 class="h3">Themes</h2><div class="theme-grid">${th.map(t => `<a class="theme" href="#/highlights/theme/${encodeURIComponent(t.key)}"><b>${esc(t.name)}</b><small>${plural(t.ids.length, 'highlight')}</small>${icon('spark', 'sm')}</a>`).join('')}</div></section>`
        : `<section><h2 class="h3">Themes</h2><p class="muted">Themes appear when a few of your highlights share a subject.</p></section>`}
      <section><div class="row-between"><h2 class="h3">Texts</h2>${seg('order', HL.order, [['latest', 'Latest'], ['oldest', 'Oldest']], 'Order')}</div>
        <ul class="text-groups">${gs.map(g => `<li>${g.doc && itemById(g.doc) ? `<a href="#/highlights/doc/${esc(g.doc)}">` : '<span class="tg">'}<span class="tg-txt"><b>${esc(g.title || 'Untitled')}</b><small>${plural(g.list.length, 'highlight')} · ${fmtDate(g.last)}</small></span>${g.doc && itemById(g.doc) ? `${icon('chev-r')}</a>` : '</span>'}</li>`).join('')}</ul></section>`;
  },
  act: {
    hl: a => { const h = S.hl.find(x => x.id === a.dataset.id); if (h) editHighlight(h); },
    shuffle: () => { SHUFFLE++; render(); },
    order: a => { HL.order = a.dataset.id; render(); },
    readall: () => readHighlights(S.hl.slice().reverse(), 'Your highlights'),
    readset: a => {
      const list = a.dataset.kind === 'theme' ? S.hl.filter(h => (themes().find(t => t.key === a.dataset.key) || { ids: [] }).ids.includes(h.id)) : S.hl.filter(h => h.doc === a.dataset.key).sort((x, y) => x.a - y.a);
      readHighlights(list, a.dataset.kind === 'theme' ? `Highlights: ${(themes().find(t => t.key === a.dataset.key) || {}).name || ''}` : `Highlights: ${(itemById(a.dataset.key) || {}).title || ''}`);
    },
  },
};
// Read your highlights one word at a time, like any other text.
function readHighlights(list, title) {
  if (!list.length) return;
  const paras = [], heads = [];
  let last = null;
  for (const h of list) {
    if (h.title && h.title !== last) { heads.push({ p: paras.length, t: h.title, h: true }); paras.push(h.title); last = h.title; }
    for (const p of h.text.split(/\n\n+/)) if (p.trim()) paras.push(p.trim());
  }
  readTemp({ paras, heads, hp: heads.map(x => x.p) }, title);
}
