/* Lark — stats: your daily goal, streak, words read, time and speed */
'use strict';

function weekDots() {
  const t = todayKey();
  return `<ol class="week-dots">${Array.from({ length: 7 }, (_, k) => {
    const day = addDays(t, k - 6), w = wordsOn(day), met = goalMet(day), f = met ? 1 : clamp(w / S.prefs.goal, 0, 1);
    return `<li class="${met ? 'met' : w ? 'some' : ''}${day === t ? ' today' : ''}" style="--f:${f.toFixed(2)}" title="${fmtDay(day)}: ${fmtInt(w)} words"><i></i><span>${WD[fromKey(day).getDay()][0]}</span></li>`;
  }).join('')}</ol>`;
}
function barsChart(days) {
  const W = 340, H = 150, L = 34, R = 6, T = 10, B = 22;
  const vals = days.map(k => wordsOn(k));
  const max = Math.max(S.prefs.goal * 1.15, ...vals, 1);
  const bw = (W - L - R) / days.length;
  const y = v => T + (1 - v / max) * (H - T - B);
  const gy = y(S.prefs.goal);
  return `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Words read each day: ${days.map((k, i) => `${fmtDay(k)} ${vals[i]}`).join(', ')}">
    <line x1="${L}" x2="${W - R}" y1="${gy.toFixed(1)}" y2="${gy.toFixed(1)}" class="goal-line"/><text x="${L - 4}" y="${(gy + 4).toFixed(1)}" class="ax" text-anchor="end">${fmtK(S.prefs.goal)}</text>
    ${vals.map((v, i) => `<rect x="${(L + i * bw + bw * 0.18).toFixed(1)}" y="${y(v).toFixed(1)}" width="${(bw * 0.64).toFixed(1)}" height="${(H - B - y(v)).toFixed(1)}" rx="3" class="bar${goalMet(days[i]) ? ' met' : ''}"/>`).join('')}
    ${days.map((k, i) => (i % 2 === days.length % 2 || days.length <= 7 ? `<text x="${(L + i * bw + bw / 2).toFixed(1)}" y="${H - 6}" class="ax" text-anchor="middle">${fromKey(k).getDate()}</text>` : '')).join('')}
  </svg>`;
}
function speedChart(days) {
  const pts = days.map(k => ({ k, d: S.days[k] })).filter(x => x.d && x.d.ms >= 60000 && x.d.w >= 50).map(x => ({ k: x.k, v: x.d.w / (x.d.ms / 60000) }));
  if (pts.length < 2) return '<p class="muted">Read on a couple more days to see your speed over time.</p>';
  const W = 340, H = 140, L = 34, R = 8, T = 10, B = 22;
  const lo = Math.min(...pts.map(p => p.v)) * 0.85, hi = Math.max(...pts.map(p => p.v)) * 1.1;
  const x = i => L + (i / Math.max(1, days.length - 1)) * (W - L - R), y = v => T + (1 - (v - lo) / Math.max(1, hi - lo)) * (H - T - B);
  const line = pts.map((p, j) => `${j ? 'L' : 'M'}${x(days.indexOf(p.k)).toFixed(1)},${y(p.v).toFixed(1)}`).join(' ');
  return `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Reading speed by day: ${pts.map(p => `${fmtDay(p.k)} ${Math.round(p.v)} words a minute`).join(', ')}">
    ${[lo, (lo + hi) / 2, hi].map(v => `<line x1="${L}" x2="${W - R}" y1="${y(v).toFixed(1)}" y2="${y(v).toFixed(1)}" class="grid"/><text x="${L - 4}" y="${(y(v) + 4).toFixed(1)}" class="ax" text-anchor="end">${Math.round(v)}</text>`).join('')}
    <path d="${line}" class="ln"/>${pts.map(p => `<circle cx="${x(days.indexOf(p.k)).toFixed(1)}" cy="${y(p.v).toFixed(1)}" r="3.6" class="pt"/>`).join('')}
    <text x="${L}" y="${H - 6}" class="ax">${fmtDay(days[0])}</text><text x="${W - R}" y="${H - 6}" class="ax" text-anchor="end">Today</text></svg>`;
}
const ST = { m: 0 };
function monthGrid(off) {
  const now = fromKey(todayKey());
  const d = new Date(now.getFullYear(), now.getMonth() + off, 1);
  const y = d.getFullYear(), m = d.getMonth(), t = todayKey();
  const cells = Array.from({ length: (d.getDay() + 6) % 7 }, () => '<span class="mc blank"></span>');
  for (let i = 1; i <= new Date(y, m + 1, 0).getDate(); i++) {
    const k = dkey(new Date(y, m, i)), w = wordsOn(k), met = goalMet(k), f = met ? 1 : clamp(w / S.prefs.goal, 0, 1);
    cells.push(`<span class="mc${k > t ? ' future' : ''}${met ? ' met' : w ? ' some' : ''}${k === t ? ' today' : ''}" style="--f:${f.toFixed(2)}" title="${fmtDay(k)}: ${fmtInt(w)} words"><span>${i}</span></span>`);
  }
  return `<div class="mc-head"><button type="button" class="icon-btn small" data-act="mprev" aria-label="Previous month">${icon('chev-l')}</button><b>${MON_LONG[m]} ${y}</b><button type="button" class="icon-btn small" data-act="mnext" aria-label="Next month"${off < 0 ? '' : ' disabled'}>${icon('chev-r')}</button></div>
    <div class="mc-wd" aria-hidden="true">${['M', 'T', 'W', 'T', 'F', 'S', 'S'].map(x => `<span>${x}</span>`).join('')}</div><div class="mc-grid">${cells.join('')}</div>`;
}
VIEWS.stats = {
  title: 'Stats', tab: 'stats',
  render() {
    const t = todayKey();
    const days = Object.values(S.days);
    const words = sum(days.map(d => d.w)), ms = sum(days.map(d => d.ms));
    const speed = ms >= 60000 ? Math.round(words / (ms / 60000)) : 0;
    const week = Array.from({ length: 7 }, (_, k) => addDays(t, k - 6)).reduce((a, k) => a + wordsOn(k), 0);
    const fin = S.lib.filter(x => x.finished && x.src !== 'highlights').length;
    const last14 = Array.from({ length: 14 }, (_, k) => addDays(t, k - 13));
    const last30 = Array.from({ length: 30 }, (_, k) => addDays(t, k - 29));
    return `${pageHead('Stats', 'Your reading, day by day')}
      ${todayCard()}
      <section class="card"><div class="row-between"><h2 class="h3">${icon('flame')}Streak</h2><span class="muted">Best ${plural(bestStreak(), 'day')}</span></div>
        <p class="big-stat"><span class="num">${streak()}</span><small>${streak() === 1 ? 'day' : 'days'} in a row reaching ${fmtInt(S.prefs.goal)} words</small></p>${weekDots()}</section>
      <section class="kpis">
        <div class="kpi"><span class="k-label">Words read</span><span class="k-val num">${fmtK(words)}</span><span class="k-sub">${fmtK(week)} this week</span></div>
        <div class="kpi"><span class="k-label">Time read</span><span class="k-val num">${fmtHours(ms)}</span><span class="k-sub">${S.days[t] && S.days[t].ms ? `${fmtDur(S.days[t].ms)} today` : 'Nothing yet today'}</span></div>
        <div class="kpi"><span class="k-label">Average speed</span><span class="k-val num">${speed || '–'}</span><span class="k-sub">words a minute</span></div>
        <a class="kpi" href="#/shelf"><span class="k-label">Texts finished</span><span class="k-val num">${fin}</span><span class="k-sub">See your shelf ›</span></a></section>
      <section class="card"><h2 class="h3">Words each day</h2>${barsChart(last14)}<p class="chart-key"><span><i class="k-bar"></i>Words read</span><span><i class="k-goal"></i>Daily goal</span></p></section>
      <section class="card"><h2 class="h3">Speed</h2>${speedChart(last30)}<p class="hint">Words a minute while reading, last 30 days. Pauses at punctuation are included.</p></section>
      <section class="card"><h2 class="h3">Goal days</h2>${monthGrid(ST.m)}</section>
      <section class="card"><h2 class="h3">Daily goal</h2>
        <div class="stepper" role="group" aria-label="Daily goal"><button type="button" class="icon-btn" data-act="goal" data-d="-1" aria-label="Lower goal">${icon('minus')}</button><output class="num">${fmtInt(S.prefs.goal)} words</output><button type="button" class="icon-btn" data-act="goal" data-d="1" aria-label="Higher goal">${icon('plus')}</button></div>
        <p class="hint">About ${fmtDur(S.prefs.goal / S.prefs.wpm * 60000)} a day at ${S.prefs.wpm} words a minute.</p>
        <label class="set-row"><span><b>A new day starts at</b><small>Late-night reading counts for the day before</small></span><select id="st-day">${[0, 1, 2, 3, 4, 5, 6].map(h => `<option value="${h}"${S.prefs.dayStart === h ? ' selected' : ''}>${h ? `${h} am` : 'Midnight'}</option>`).join('')}</select></label></section>
      <button type="button" class="card linkcard" data-act="lock">${icon('lock')}<span><b>Read before you scroll</b><small>Nudge yourself to read before opening other apps</small></span>${icon('chev-r')}</button>`;
  },
  after(view) {
    const s = $('#st-day', view);
    if (s) s.addEventListener('change', () => { S.prefs.dayStart = +s.value; save(); render(); });
  },
  act: {
    goal: a => {
      const steps = [250, 500, 750, 1000, 1500, 2000, 2500, 3000, 4000, 5000, 7500, 10000, 15000, 20000];
      let i = steps.findIndex(x => x >= S.prefs.goal);
      if (i < 0) i = steps.length - 1;
      i = clamp(i + +a.dataset.d, 0, steps.length - 1);
      S.prefs.goal = steps[i];
      save();
      render();
    },
    mprev: () => { ST.m--; render(); },
    mnext: () => { ST.m = Math.min(0, ST.m + 1); render(); },
    lock: () => openLockGuide(),
  },
};
// Real app locking needs Apple's Screen Time permission, which only App Store apps can get. This is the closest a web app can do.
function openLockGuide() {
  openSheet(`${sheetHead('Read before you scroll')}
    <div class="note-card">${icon('info')}<div><p>Locking other apps needs Apple’s Screen Time permission, which only App Store apps can have. Instead, a Shortcuts automation can stop and ask you each time you open an app that eats your day.</p></div></div>
    <ol class="steps"><li>Open <b>Shortcuts</b> › <b>Automation</b> › <b>+</b> › <b>App</b>.</li>
      <li>Choose the apps (for example Instagram, TikTok, YouTube), tick <b>Is Opened</b>, and choose <b>Run Immediately</b>.</li>
      <li>Add <b>Choose from Menu</b> with the prompt <i>“Have you read your ${fmtInt(S.prefs.goal)} words today?”</i> and two options: <b>Read first</b> and <b>Open anyway</b>.</li>
      <li>Under <b>Read first</b>, add <b>Go to Home Screen</b>. Leave <b>Open anyway</b> empty.</li></ol>
    <p>Then tap Lark on your Home Screen and read. Your streak only grows on days you reach your goal.</p>
    <p class="hint">For a firmer limit, also set a daily App Limit in Settings › Screen Time › App Limits.</p>
    <button type="button" class="btn primary wide" data-close>Got it</button>`, { cls: 'tall', label: 'Read before you scroll' });
}
