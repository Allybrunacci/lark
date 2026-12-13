/* Lark — settings, choosing a voice, backups, reminders, the welcome screens and start-up */
'use strict';

const INSTALL = { prompt: null };
window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); INSTALL.prompt = e; });

/* ---------- how the reader looks (shared by Settings and Reading options) ---------- */
function lookHtml() {
  return `<section class="set"><h3>Look</h3>
      <p class="label">Theme</p>${seg('theme', S.prefs.theme, [['auto', 'Auto'], ['night', 'Night'], ['paper', 'Paper'], ['sepia', 'Sepia']], 'Theme')}
      <p class="label">Typeface</p>${seg('font', S.prefs.font, [['serif', 'Serif'], ['sans', 'Sans'], ['rounded', 'Rounded'], ['mono', 'Mono']], 'Typeface')}
      <div class="row-2"><div><p class="label">Word size</p><div class="stepper" role="group" aria-label="Word size"><button type="button" class="icon-btn" data-act="size" data-d="-1" aria-label="Smaller">${icon('minus')}</button><output>${Math.round(S.prefs.size * 100)}%</output><button type="button" class="icon-btn" data-act="size" data-d="1" aria-label="Bigger">${icon('plus')}</button></div></div>
        <div><p class="label">Weight</p>${seg('weight', S.prefs.weight, [['regular', 'Regular'], ['bold', 'Bold']], 'Weight')}</div></div>
      <p class="label">Focus letter</p><div class="swatches" role="radiogroup" aria-label="Focus letter colour">${FOCUS.map(f => `<button type="button" role="radio" aria-checked="${S.prefs.focus === f}" class="sw sw-${f}${S.prefs.focus === f ? ' on' : ''}" data-act="focus" data-id="${f}" aria-label="${{ red: 'Red', coral: 'Coral', gold: 'Gold', blue: 'Blue', none: 'No colour' }[f]}"><span>a</span></button>`).join('')}</div>
      ${switchRow('guides', 'Guide lines', 'Marks above and below the focus letter', S.prefs.guides)}</section>
    <section class="set"><h3>Pace</h3>
      <p class="label">Pause at punctuation</p>${seg('pauses', S.prefs.pauses, [['off', 'Off'], ['short', 'Short'], ['normal', 'Normal'], ['long', 'Long']], 'Pause at punctuation')}
      ${switchRow('slowStart', 'Slow start', 'Ease in over the first few words', S.prefs.slowStart)}
      ${switchRow('context', 'Show the text when paused', 'Tap any word to move there', S.prefs.context)}</section>`;
}
function lookActs(refresh) {
  const set = (k, v) => { S.prefs[k] = v; save(); applyTheme(); applyLook(); refresh(); };
  return {
    theme: a => set('theme', a.dataset.id),
    font: a => set('font', a.dataset.id),
    weight: a => set('weight', a.dataset.id),
    size: a => set('size', clamp(Math.round((S.prefs.size + 0.1 * a.dataset.d) * 10) / 10, 0.7, 1.8)),
    focus: a => set('focus', a.dataset.id),
    pauses: a => set('pauses', a.dataset.id),
  };
}
function lookChange(e, refresh) {
  const el = e.target;
  if (!['guides', 'slowStart', 'context'].includes(el.name)) return false;
  S.prefs[el.name] = el.checked;
  save();
  applyLook();
  refresh();
  return true;
}

/* ---------- choosing a voice ---------- */
let VOICE_SHEET = null;
function onVoicesChanged() {
  if (VOICE_SHEET && !VOICE_SHEET.closed) VOICE_SHEET.redraw();
  if (UI.cur === 'read') { updateVoiceBtn(); }
}
function openVoices() {
  let list = [];
  const row = (v, k) => {
    const on = currentVoice() && currentVoice().uri === v.uri;
    const c = S.cal[v.uri];
    return `<li class="voice${on ? ' on' : ''}"><button type="button" class="v-pick" data-act="pick" data-i="${k}" role="radio" aria-checked="${on}"><span class="v-name">${esc(v.name)}</span><span class="badge q-${v.q}">${QUALITY[v.q].label}</span>
      <small>${c && c.n > 2 ? `Reads up to about ${voiceMax(v.uri)} wpm` : esc(QUALITY[v.q].note)}</small></button><button type="button" class="icon-btn small" data-act="hear" data-i="${k}" aria-label="Hear ${esc(v.name)}">${icon('play')}</button></li>`;
  };
  const html = () => {
    list = voicesList();
    const groups = [];
    for (const [k, v] of list.entries()) { const g = groups[groups.length - 1]; if (!g || g.lang !== v.lang) groups.push({ lang: v.lang, items: [[k, v]] }); else g.items.push([k, v]); }
    return `${sheetHead('Voice', 'The voices built into your iPhone. They work offline.')}
      ${!SYN ? `<div class="note-card warn">${icon('alert')}<div><p>This browser can’t read aloud. On your iPhone, open Lark from your Home Screen.</p></div></div>` : ''}
      ${switchRow('voiceOn', 'Read aloud as I read', 'The voice says each word as it appears', S.prefs.voiceOn)}
      ${SYN ? `<details class="note-card why-voices"><summary>${icon('info')}<b>Where are the voices I downloaded?</b>${icon('chev-d', 'sm')}</summary>
        <p>Apple only lets websites and web apps like Lark use the voices built into iOS. Voices you download in Settings (Enhanced and Premium) and Siri’s voices won’t appear here, even after they’ve downloaded. Lark starts with the built-in voice for your accent, and you can pick any other below.</p>
        <p class="hint">To hear a downloaded voice instead, turn on <b>Speak Screen</b> in Settings › Accessibility › Spoken Content, then swipe down from the top of the screen with two fingers. Your iPhone reads what’s on screen in that voice, without Lark’s reader.</p></details>` : ''}
      ${SYN && !list.length ? '<p class="muted pad">No voices found yet. They can take a moment to load: close this and open it again.</p>' : ''}
      ${groups.map(g => `<p class="label">${esc(langLabel(g.lang))}</p><ul class="voices" role="radiogroup" aria-label="${esc(langLabel(g.lang))}">${g.items.map(([k, v]) => row(v, k)).join('')}</ul>`).join('')}
      ${switchRow('allLangs', 'Show other languages', 'For reading texts that aren’t in English', S.prefs.allLangs)}
      ${switchRow('novelty', 'Show novelty voices', 'Bells, Boing, Bubbles and friends', S.prefs.novelty)}`;
  };
  const sh = openSheet(html(), {
    cls: 'tall', label: 'Voice',
    onClose: () => { VOICE_SHEET = null; narrStop(); if (UI.cur === 'read') updateVoiceBtn(); },
    change: (e, s) => { const el = e.target; if (['voiceOn', 'allLangs', 'novelty'].includes(el.name)) { S.prefs[el.name] = el.checked; save(); s.set(html()); } },
    act: {
      pick: (a, e, s) => { const v = list[+a.dataset.i]; if (!v) return; S.prefs.voiceURI = v.uri; S.prefs.voiceOn = true; save(); previewVoice(v); s.set(html()); },
      hear: a => previewVoice(list[+a.dataset.i]),
    },
  });
  sh.redraw = () => sh.set(html());
  VOICE_SHEET = sh;
  if (SYN && !list.length) voicesReady().then(() => { if (!sh.closed) sh.set(html()); });
}

/* ---------- backups: everything, including your texts, in one file ---------- */
let RESTORING = false; // a restore is writing texts; the storage tidy-up waits for it
const blobToDataUrl = b => new Promise((resolve, reject) => { const r = new FileReader(); r.onload = () => resolve(r.result); r.onerror = reject; r.readAsDataURL(b); });
async function backupFile() {
  const docs = await dbAll('docs');
  const covers = [];
  for (const id of await dbKeys('covers')) { const b = await dbGet('covers', id); if (b && S.lib.some(x => x.id === id)) covers.push({ id, data: await blobToDataUrl(b) }); }
  const keep = new Set(S.lib.map(x => x.id));
  const body = JSON.stringify({ app: 'lark', v: 1, at: Date.now(), state: S, docs: docs.filter(d => keep.has(d.id)), covers });
  return new File([body], `lark-backup-${todayKey()}.json`, { type: 'application/json' });
}
function download(name, blob) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}
// The share sheet lets you save it to Files or iCloud Drive. Where sharing files isn't possible, it downloads.
async function shareBackup() {
  let file;
  try { file = await backupFile(); } catch (e) { toast('Couldn’t make a backup.'); return; }
  let can = false;
  try { can = !!(navigator.share && navigator.canShare && navigator.canShare({ files: [file] })); } catch (e) { can = false; }
  if (can) {
    try { await navigator.share({ files: [file], title: 'Lark backup' }); S.hide.lastBackup = Date.now(); save(); toast(`${icon('check', 'sm')}Backup saved`); return; } catch (e) { if (e && e.name === 'AbortError') return; }
  }
  download(file.name, file);
  S.hide.lastBackup = Date.now();
  save();
  toast(`${icon('check', 'sm')}Backup saved to your downloads`);
}
async function restoreFile(file) {
  let d = null;
  try { d = JSON.parse(await file.text()); } catch (e) { d = null; }
  if (!d || d.app !== 'lark' || !d.state) { toast('That file isn’t a Lark backup. Choose a file named like lark-backup-2026-11-22.json.', { ms: 6000 }); return; }
  const n = arr(d.state.lib).length;
  confirmSheet({
    title: 'Restore this backup?', body: `It replaces everything in Lark on this phone with the backup (${plural(n, 'text')}${d.at ? `, saved ${fmtDate(+d.at)}` : ''}).`, yes: 'Restore', danger: true,
    onYes: async () => {
      // The backup's texts are written first and only then does the library switch over, so a failed restore
      // leaves what you had. Texts the restored library doesn't use are cleared out afterwards.
      RESTORING = true;
      try {
        for (const raw of arr(d.docs)) { const doc = cleanDoc(raw); if (doc) await dbPut('docs', doc); }
        for (const c of arr(d.covers)) {
          if (!ID_RE.test(String(c && c.id)) || !/^data:image\/(jpeg|png|webp|gif);base64,/.test(String(c.data))) continue;
          const blob = await (await fetch(c.data)).blob();
          await dbPut('covers', blob, String(c.id));
        }
        const next = migrate(d.state);
        next.onboarded = true;
        const prev = S;
        S = next;
        if (!save()) { S = prev; throw new Error('save failed'); }
        MODELS.clear();
        COVER_URLS.clear();
        applyTheme();
        applyLook();
        go('#/library');
        render(true);
        toast(`${icon('check', 'sm')}Backup restored`);
        try {
          const keep = new Set(S.lib.map(x => x.id));
          for (const id of await dbKeys('docs')) if (!keep.has(id)) await dbDel('docs', id);
          for (const id of await dbKeys('covers')) if (!keep.has(id)) await dbDel('covers', id);
        } catch (e) { /* anything left over is cleared next time Lark opens */ }
      } catch (e) { toast('Couldn’t restore that backup (the phone may be short of space). Your library is as it was.', { ms: 7000 }); } finally { RESTORING = false; }
    },
  });
}
// A calendar file with a daily "time to read" reminder.
function reminderIcs(hm) {
  const t = new Date();
  const stamp = `${t.getUTCFullYear()}${pad(t.getUTCMonth() + 1)}${pad(t.getUTCDate())}T${pad(t.getUTCHours())}${pad(t.getUTCMinutes())}00Z`;
  const day = addDays(dkey(new Date()), 1).replace(/-/g, '');
  const url = location.href.split('#')[0];
  const [h, m] = hm.split(':');
  return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Lark//Reading reminder//EN', 'CALSCALE:GREGORIAN', 'BEGIN:VEVENT', `UID:lark-${h}${m}-${day}@lark.app`, `DTSTAMP:${stamp}`, `DTSTART:${day}T${h}${m}00`, 'DURATION:PT15M', 'RRULE:FREQ=DAILY',
    'SUMMARY:Read with Lark', `DESCRIPTION:Time for your ${S.prefs.goal} words. ${url}`, `URL:${url}`, 'TRANSP:TRANSPARENT', 'BEGIN:VALARM', 'ACTION:DISPLAY', 'DESCRIPTION:Read with Lark', 'TRIGGER:PT0M', 'END:VALARM', 'END:VEVENT', 'END:VCALENDAR'].join('\r\n') + '\r\n';
}
const fmtHM = hm => { const [h, m] = hm.split(':').map(Number); return `${h % 12 || 12}:${pad(m)} ${h < 12 ? 'am' : 'pm'}`; };

/* ---------- settings ---------- */
function openSettings() {
  let usage = '';
  const html = () => `${sheetHead('Settings')}
    <section class="set"><h3>Speed</h3><div class="stepper" role="group" aria-label="Reading speed"><button type="button" class="icon-btn" data-act="wpm" data-d="-20" aria-label="Slower">${icon('minus')}</button><output class="num">${S.prefs.wpm} wpm</output><button type="button" class="icon-btn" data-act="wpm" data-d="20" aria-label="Faster">${icon('plus')}</button></div>
      <p class="hint">Most people read 200 to 300 words a minute. Start there and speed up as it gets comfortable.</p></section>
    <section class="set"><h3>Voice</h3><button type="button" class="btn outline wide" data-act="voices">${icon('volume')}${esc(voiceSummary())}</button></section>
    ${lookHtml()}
    <section class="set"><h3>Daily reminder</h3><p class="muted">Web apps can’t send their own notifications, so your calendar reminds you.</p>
      <div class="row-between"><label class="label" for="set-remind">Remind me at</label><input id="set-remind" type="time" value="${esc(S.prefs.remind || '20:00')}"></div>
      <button type="button" class="btn outline wide" data-act="ics">${icon('cal')}Add the reminder to my calendar</button></section>
    <section class="set"><h3>Your data</h3><p class="muted">${icon('shield', 'sm')}Everything stays on this phone: your texts, highlights and stats. Back up now and then so you don’t lose them if you change phones.${S.hide.lastBackup ? ` Last backup: ${fmtDate(S.hide.lastBackup)}.` : ''}<span id="set-usage">${usage ? ` Using ${usage}.` : ''}</span></p>
      <div class="stack"><button type="button" class="btn primary wide" data-act="backup">${icon('share')}Back up to Files or iCloud</button>
      <label class="btn outline wide file">${icon('upload')}Restore a backup<input type="file" accept="application/json,.json" data-file="restore"></label>
      <button type="button" class="btn ghost wide danger-text" data-act="wipe">${icon('trash')}Delete everything</button></div></section>
    <section class="set about"><h3>About</h3><p>Lark ${APP_VERSION}. One word at a time, read aloud by your iPhone’s own voices. Short Reads come from Wikipedia (CC BY-SA 4.0); classics are public domain (Project Gutenberg); PDFs are read with Mozilla’s pdf.js; definitions from the Free Dictionary API.</p>
      <button type="button" class="btn small ghost" data-act="intro">Show the welcome again</button></section>`;
  const sh = openSheet(html(), {
    cls: 'tall', label: 'Settings',
    change: (e, s) => {
      const el = e.target;
      if (el.dataset.file === 'restore') { if (el.files[0]) { const f = el.files[0]; s.close(); restoreFile(f); } return; }
      if (el.id === 'set-remind' && /^\d\d:\d\d$/.test(el.value)) { S.prefs.remind = el.value; save(); return; }
      lookChange(e, () => s.set(html()));
    },
    act: Object.assign(lookActs(() => { sh.set(html()); if (UI.cur !== 'read') render(); }), {
      wpm: a => { S.prefs.wpm = clamp(Math.round((S.prefs.wpm + +a.dataset.d) / 10) * 10, 100, 1000); save(); sh.set(html()); },
      voices: () => openVoices(),
      ics: () => { download('lark-reading-reminder.ics', new Blob([reminderIcs(S.prefs.remind || '20:00')], { type: 'text/calendar' })); toast('Open the downloaded file to add the reminder to your calendar', { ms: 5000 }); },
      backup: async () => { await shareBackup(); if (!sh.closed) sh.set(html()); },
      wipe: () => confirmSheet({
        title: 'Delete everything?', body: `This deletes all ${plural(S.lib.length, 'text')}, your highlights, stats and settings from this phone. Back up first if you might want them back.`, yes: 'Delete everything', danger: true,
        onYes: async () => { try { await dbClear('docs'); await dbClear('covers'); } catch (e) { /* ignore */ } S = freshState(); S.onboarded = true; MODELS.clear(); save(); applyTheme(); applyLook(); go('#/library'); render(true); toast('Everything deleted'); },
      }),
      intro: () => { sh.close(); startOnboarding(); },
    }),
  });
  // Only the usage text changes, so a file chooser that's open isn't swapped out from under you.
  try { if (navigator.storage && navigator.storage.estimate) navigator.storage.estimate().then(est => { if (est && est.usage) { usage = est.usage > 1048576 ? `${(est.usage / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(est.usage / 1024))} KB`; const el = !sh.closed && $('#set-usage', sh.el); if (el) el.textContent = ` Using ${usage}.`; } }); } catch (e) { /* not supported */ }
}

/* ---------- first run ---------- */
const WELCOME = ['Lark shows you one word at a time, always in the same spot. Rest your eyes on the coloured letter and let the words come to you. Your eyes don’t have to jump along the lines, so you don’t lose your place, and most people read faster within a few days.',
  'Tap the word to pause, and tap play to carry on. When you pause you see the text around where you are: tap any word to move there. Drag the bar at the bottom to jump around, or use the arrows to go back or forward a sentence.',
  'Your iPhone’s own voice can read along with every word, in step, at the speed you choose. Tap the speaker button to turn it on or off, and choose a voice in Reading options. Lark can use the voices built into iOS. Apple doesn’t let web apps use the voices you download in Settings, or Siri’s.',
  'Start at a speed that feels easy, perhaps 250 or 300 words a minute, and nudge it up as it gets comfortable. Use the tortoise and the hare, or slide the bar.',
  'To keep a sentence, tap the highlight button while you read. Lark sorts your highlights into themes and brings old ones back to you, so you remember what you read.',
  'You can read almost anything: PDFs and EPUB books from Files, articles from Safari, text you paste, or pages from a paper book that you scan with the camera. Or browse the Short Reads for a ten to twenty minute read on nearly any subject.',
  'Set a daily goal and read a little every day to build your streak. Happy reading.'];
async function addWelcome() {
  if (S.lib.length) return;
  try { await addText({ title: 'Welcome to Lark', src: 'paste', doc: { paras: WELCOME, heads: [] } }); } catch (e) { /* storage unavailable */ }
}
function startOnboarding() {
  const root = $('#onboard-root');
  let step = 0, demo = 0, demoT = 0;
  const DEMO = ['Your', 'eyes', 'stay', 'still.', 'The', 'words', 'come', 'to', 'you.'];
  const steps = [
    () => `<div class="ob-art">${ART.lark()}</div><h1>One word at a time</h1><p class="lead">Lark shows each word in the same spot, with one letter marked for your eyes to rest on. No jumping along lines, no losing your place.</p>
      <div class="ob-demo" aria-hidden="true"><div class="guide top"></div><div class="word" id="ob-word"></div><div class="guide bottom"></div></div>`,
    () => { const v = currentVoice(); return `<div class="ob-art">${ART.voice()}</div><h1>Your iPhone reads along</h1><p class="lead">The voice says each word as it appears, using your iPhone’s own voices. No AI voices, nothing online.</p>
      ${v ? `<div class="ob-voice"><span><b>${esc(v.name)}</b><small>${QUALITY[v.q].label} · ${esc(langLabel(v.lang))}</small></span><button type="button" class="btn small outline" data-ob="hear">${icon('play')}Hear it</button></div>` : '<p class="muted">Voices appear here once your iPhone has loaded them.</p>'}
      <p class="hint">Lark uses the voices built into iOS. Apple doesn’t let web apps use voices you download in Settings, or Siri’s.</p>`; },
    () => `<div class="ob-art">${ART.flame()}</div><h1>A little every day</h1><p class="lead">Pick a daily goal. Each day you reach it adds to your streak.</p>
      <div class="chips center">${[500, 1000, 2000, 5000].map(g => `<button type="button" class="chip${S.prefs.goal === g ? ' on' : ''}" data-ob="goal" data-g="${g}" aria-pressed="${S.prefs.goal === g}">${fmtInt(g)} words</button>`).join('')}</div>
      <p class="hint center" id="ob-goal-hint">About ${fmtDur(S.prefs.goal / 250 * 60000)} a day at 250 words a minute.</p>
      ${IOS && !STANDALONE() ? `<div class="note-card">${icon('phone')}<div><b>Add Lark to your Home Screen</b><p>In Safari tap Share, then <b>Add to Home Screen</b>. It then opens like an app and works offline.</p></div></div>` : ''}`,
  ];
  const runDemo = () => {
    clearTimeout(demoT);
    const el = $('#ob-word');
    if (!el) return;
    const w = DEMO[demo % DEMO.length];
    const [L, F, R] = splitFocus(w);
    el.innerHTML = `<span class="wl">${esc(L)}</span><span class="wf">${esc(F)}</span><span class="wr">${esc(R)}</span>`;
    demo++;
    demoT = setTimeout(runDemo, /[.]$/.test(w) ? 650 : 330);
  };
  const draw = () => {
    root.innerHTML = `<div class="onboard" role="dialog" aria-modal="true" aria-label="Welcome to Lark"><div class="ob-body">${steps[step]()}</div>
      <div class="ob-foot"><div class="dots" aria-hidden="true">${steps.map((s, i) => `<i class="${i === step ? 'on' : ''}"></i>`).join('')}</div>
      <div class="btn-row">${step < steps.length - 1 ? `<button type="button" class="btn ghost" data-ob="skip">Skip</button><button type="button" class="btn primary" data-ob="next">Next${icon('chev-r')}</button>` : `<button type="button" class="btn primary wide" data-ob="done">${icon('check')}Start reading</button>`}</div></div></div>`;
    const h = $('h1', root);
    if (h) { h.tabIndex = -1; h.focus({ preventScroll: true }); }
    if (step === 0) runDemo(); else clearTimeout(demoT);
  };
  const finish = async () => { clearTimeout(demoT); narrStop(); S.onboarded = true; save(); root.innerHTML = ''; await addWelcome(); render(true); };
  root.onclick = e => {
    const b = e.target.closest('[data-ob]');
    if (!b) return;
    const k = b.dataset.ob;
    if (k === 'next') { step++; draw(); } else if (k === 'skip' || k === 'done') finish();
    else if (k === 'hear') previewVoice(currentVoice());
    else if (k === 'goal') { S.prefs.goal = +b.dataset.g; save(); draw(); }
  };
  draw();
  voicesReady().then(() => { if (step === 1 && root.innerHTML) draw(); });
}

/* ---------- start-up ---------- */
// When the app comes back on screen it checks for a newer version, but never reloads mid-read.
let UPDATE_READY = false, lastUpdateCheck = 0;
const busy = () => RD.playing || !!SHEET || !!$('#onboard-root').innerHTML;
async function checkForUpdate() {
  if (UPDATE_READY || !/^https?:$/.test(location.protocol) || /[?&]nosw/.test(location.search) || Date.now() - lastUpdateCheck < 60000) return;
  lastUpdateCheck = Date.now();
  try {
    const r = await fetch('core.js', { cache: 'no-store' });
    const m = /APP_VERSION = '([^']+)'/.exec(r.ok ? await r.text() : '');
    if (m && m[1] !== APP_VERSION) { UPDATE_READY = true; if (!busy()) location.reload(); }
  } catch (e) { /* offline */ }
}
let DAY = null;
function checkDay() {
  const t = todayKey();
  if (t === DAY) return;
  DAY = t;
  if (!SHEET && ['library', 'stats'].includes(UI.cur)) render();
}
// Texts removed from the library (after Undo has passed) are cleared out of storage.
async function tidyStore() {
  if (RESTORING) return;
  try {
    const gone = id => !itemById(id) && !ADDING.has(id) && !REMOVING.has(id);
    for (const id of await dbKeys('docs')) if (!RESTORING && gone(id)) await dbDel('docs', id);
    for (const id of await dbKeys('covers')) if (!RESTORING && gone(id)) await dbDel('covers', id);
  } catch (e) { /* storage unavailable */ }
}
function boot() {
  S = load();
  applyTheme();
  applyLook();
  DAY = todayKey();
  $('#view').addEventListener('click', onViewClick);
  document.addEventListener('click', e => { if (e.target.closest('[data-action="settings"]')) { e.preventDefault(); openSettings(); } });
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && SHEET) { closeSheet(); return; }
    const r = e.target.closest && e.target.closest('[role="button"][data-act]');
    if (r && r.tagName !== 'BUTTON' && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); r.click(); }
  });
  window.addEventListener('hashchange', () => { closeSheet(true); render(true); if (UPDATE_READY && !busy()) location.reload(); });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) { checkDay(); checkForUpdate(); } else save(); });
  setInterval(checkDay, 30000);
  window.addEventListener('storage', e => { if (e.key === STORE_KEY && UI.cur !== 'read') { S = load(); if (!SHEET) render(); } });
  window.addEventListener('pagehide', () => save());
  if (window.matchMedia) { try { matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => applyTheme()); } catch (e) { /* old */ } }
  voicesReady();
  render(true);
  if (!S.onboarded) startOnboarding();
  if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol) && !/[?&]nosw/.test(location.search)) navigator.serviceWorker.register('sw.js').catch(() => {});
  try { if (navigator.storage && navigator.storage.persist) navigator.storage.persisted().then(p => p || navigator.storage.persist()).catch(() => {}); } catch (e) { /* not supported */ }
  setTimeout(tidyStore, 15000);
}
document.addEventListener('DOMContentLoaded', boot);
