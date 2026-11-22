/* Lark — illustrations: a little lark, nests, shelves and feathers. Colours come from the theme. */
'use strict';

const ART = (() => {
  const svg = (vb, body, cls = 'art') => `<svg class="${cls}" viewBox="${vb}" aria-hidden="true" focusable="false">${body}</svg>`;
  // The lark: crest up, perched, a little round.
  const bird = (x = 0, y = 0, s = 1, flip = false) => `<g transform="translate(${x} ${y}) scale(${flip ? -s : s} ${s})">
    <path class="a-tail" d="M-22 10 L-44 18 L-38 9 L-43 3 L-20 4 Z"/>
    <path class="a-body" d="M-24 8 C-27 -6 -14 -18 2 -17 C13 -16 20 -9 21 -1 C22 9 13 16 0 17 C-10 18 -20 15 -24 8 Z"/>
    <path class="a-wing" d="M-17 1 C-9 -7 4 -6 9 3 C1 8 -10 8 -17 1 Z"/>
    <circle class="a-body" cx="17" cy="-12" r="10"/>
    <path class="a-crest" d="M12 -20 L13 -30 L17 -21 L19 -29 L21 -20 Z"/>
    <path class="a-beak" d="M26 -13 L35 -11 L26 -8 Z"/>
    <circle class="a-eye" cx="20" cy="-14" r="1.7"/>
    <path class="a-belly" d="M-6 13 C2 15 12 11 16 4 C14 12 6 17 -4 16 Z"/>
    <path class="a-leg" d="M-2 17 L-4 25 M6 16 L7 25"/></g>`;
  const guides = (y, w = 200, x = 20, fx = 0.38) => `<path class="a-guide" d="M${x} ${y} H${x + w} M${x} ${y + 34} H${x + w} M${x + w * fx} ${y} v7 M${x + w * fx} ${y + 34} v-7"/>`;
  const lark = () => svg('0 0 240 150', `<circle class="a-sun" cx="188" cy="44" r="22"/>${guides(84)}
    <text x="${20 + 200 * 0.38}" y="110" class="a-word" text-anchor="middle"><tspan class="a-w">re</tspan><tspan class="a-focus">a</tspan><tspan class="a-w">d</tspan></text>${bird(118, 62, 1)}`);
  const voice = () => svg('0 0 240 150', `<path class="a-branch" d="M20 112 C80 104 150 108 222 100"/>${bird(96, 82, 1.1)}
    <path class="a-wave" d="M150 52 q8 12 0 24 M162 44 q14 20 0 40 M174 36 q20 28 0 56"/>`);
  const flame = () => svg('0 0 240 150', `<path class="a-hill" d="M0 132 C60 112 120 116 240 104 V150 H0 Z"/><circle class="a-sun" cx="120" cy="104" r="34"/>
    <path class="a-ray" d="M120 52 v-14 M84 66 l-10 -10 M156 66 l10 -10 M70 100 h-14 M170 100 h14"/>${bird(60, 108, 0.62)}${bird(184, 102, 0.55, true)}`);
  const nest = () => `<ellipse class="a-shadow" cx="60" cy="74" rx="40" ry="6"/><path class="a-nest" d="M22 52 C24 70 44 76 60 76 C76 76 96 70 98 52 Z"/>
    <path class="a-twig" d="M22 52 C40 58 80 58 98 52 M26 60 C44 66 76 66 94 60 M34 69 C48 72 72 72 86 69"/>
    <ellipse class="a-egg" cx="48" cy="50" rx="9" ry="11"/><ellipse class="a-egg2" cx="64" cy="48" rx="9" ry="11.5"/><ellipse class="a-egg" cx="78" cy="51" rx="8" ry="10"/>
    <path class="a-feather" d="M98 18 C88 26 86 38 90 46 C98 40 102 28 98 18 Z M90 46 L102 14"/>`;
  const shelfArt = () => `<rect class="a-board" x="14" y="64" width="92" height="7" rx="2"/>
    <rect class="a-book1" x="30" y="30" width="11" height="34" rx="1.5"/><rect class="a-book2" x="42" y="36" width="9" height="28" rx="1.5"/>
    <rect class="a-book3" x="54" y="27" width="13" height="37" rx="1.5" transform="rotate(14 60 64)"/>${bird(84, 52, 0.42)}`;
  const quote = () => `<path class="a-quote" d="M30 56 C24 44 30 28 46 24 L48 30 C40 34 38 40 40 44 C48 44 52 50 50 58 C46 66 34 66 30 56 Z M64 56 C58 44 64 28 80 24 L82 30 C74 34 72 40 74 44 C82 44 86 50 84 58 C80 66 68 66 64 56 Z"/>
    <path class="a-feather" d="M98 64 C92 54 94 40 102 34 C106 44 104 56 98 64 Z M98 64 L106 30"/>`;
  const EMPTY = { nest, shelf: shelfArt, quote };
  const empty = k => svg('0 0 120 86', (EMPTY[k] || nest)(), 'empty-art');
  const done = () => svg('0 0 240 130', `<path class="a-hill" d="M0 120 C70 104 150 108 240 98 V130 H0 Z"/>
    <path class="a-confetti" d="M40 30 l4 6 M190 24 l-3 7 M70 16 l2 6 M160 40 l5 3 M210 60 l-6 2 M30 70 l6 1"/>${bird(120, 64, 1.05)}
    <path class="a-ribbon" d="M60 96 C90 88 150 88 180 96"/>`, 'art done-art');
  const VIG = {
    feather: '<circle cx="24" cy="24" r="24" class="v-bg"/><path class="v-fg" d="M31 9 C20 14 15 26 17 36 C27 31 33 20 31 9 Z"/><path class="v-line" d="M17 36 L32 8 M20 30 l6 1 M22 25 l6 0 M25 19 l5 0"/>',
  };
  const vig = k => svg('0 0 48 48', VIG[k] || VIG.feather, 'vig');
  const logo = () => svg('0 0 48 48', `<rect width="48" height="48" rx="12" class="l-bg"/><path class="l-line" d="M8 33 H40"/><path class="l-tick" d="M22 33 v5"/>${bird(25, 24, 0.42).replace(/class="a-/g, 'class="l-')}`, 'logo');
  return { lark, voice, flame, empty, done, vig, logo, bird };
})();
