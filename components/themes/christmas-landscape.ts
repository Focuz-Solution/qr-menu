// The still winter landscape of the Christmas theme (mountains, forest, snow field, cottage, snowman, decorated tree),
// built as SVG text once at build time and served as a file: /api/themes/christmas.svg
// (app/api/themes/christmas.svg/route.ts) — cached by the browser and shared by every page, instead of hundreds of
// shapes inside each page. Shown by ChristmasScene.tsx. Fixed text only (no user input).

/** the theme's colours (also used by Santa's sleigh) */
export const C = {
  fur: "oklch(0.45 0.07 55)",
  furDark: "oklch(0.34 0.05 50)",
  ruff: "oklch(0.88 0.03 80)",
  antler: "oklch(0.62 0.05 75)",
  red: "oklch(0.55 0.2 25)",
  gold: "oklch(0.82 0.14 85)",
  skin: "oklch(0.85 0.05 60)",
  pine: "oklch(0.47 0.08 170)",
  pineFar: "oklch(0.66 0.05 200)",
  trunk: "oklch(0.42 0.07 50)",
};

/** one decimal is plenty: keeps the file small */
const r = (n: number) => Math.round(n * 10) / 10;

/** a mountain range: zig-zag ridge + a snow cap on each peak */
function range(ridge: [number, number][], fill: string, cap: number) {
  const line = ridge.map(([x, y], i) => `${i ? "L" : "M"}${x} ${y}`).join(" ");
  const caps = ridge
    .filter(([, y], i) => i > 0 && i < ridge.length - 1 && y < ridge[i - 1][1] && y < ridge[i + 1][1])
    .map(([x, y]) => `M${x} ${y} L${x - cap} ${r(y + cap * 0.95)} L${r(x - cap * 0.45)} ${r(y + cap * 0.7)} L${r(x - cap * 0.1)} ${r(y + cap * 1.05)} L${r(x + cap * 0.4)} ${r(y + cap * 0.7)} L${r(x + cap * 1.05)} ${y + cap} Z`)
    .join(" ");
  return `<path d="${line} L1600 420 L0 420 Z" fill="${fill}"/><path d="${caps}" fill="white" opacity="0.92"/>`;
}

/** a snowy pine (three tiers + snow on each tier), standing on (x, base), `h` tall */
function pine(x: number, base: number, h: number) {
  base = r(base);
  const w = h * 0.46;
  const tiers = [0, 1, 2].map((t) => ({
    top: r(base - h + t * h * 0.26),
    bottom: r(base - h * 0.08 - (2 - t) * h * 0.24),
    half: r(w * (0.55 + t * 0.22)),
  }));
  return {
    body: tiers.map(({ top, bottom, half }) => `M${x} ${top} L${r(x + half)} ${bottom} L${r(x - half)} ${bottom} Z`).join(" "),
    snow: tiers.map(({ bottom, half }) => `M${r(x - half)} ${bottom} Q${x} ${r(bottom - h * 0.06)} ${r(x + half)} ${bottom} Q${x} ${r(bottom + h * 0.035)} ${r(x - half)} ${bottom} Z`).join(" "),
    trunk: `M${r(x - h * 0.04)} ${r(base - h * 0.09)} H${r(x + h * 0.04)} V${base} H${r(x - h * 0.04)} Z`,
  };
}

/** a row of pines along the forest hill */
function forest(step: number, from: number, y: (x: number) => number, size: (i: number) => number) {
  const trees = [];
  for (let x = from, i = 0; x < 1620; x += step + ((i * 13) % 9), i++) trees.push(pine(x, y(x), size(i)));
  return { body: trees.map((t) => t.body).join(" "), snow: trees.map((t) => t.snow).join(" ") };
}

/** the decorated Christmas tree with a star, garland, baubles and gifts (drawn at 200 × 230) */
const bigTree = (at: string) => `<g transform="${at}">
<rect x="70" y="182" width="20" height="26" rx="3" fill="${C.trunk}"/>
<path d="M80 30 L132 110 L28 110 Z" fill="oklch(0.47 0.12 155)"/>
<path d="M80 62 L144 150 L16 150 Z" fill="oklch(0.43 0.12 155)"/>
<path d="M80 98 L154 188 L6 188 Z" fill="oklch(0.38 0.11 155)"/>
<path d="M28 110 Q 54 102 80 108 Q 106 102 132 110 Q 106 114 80 112 Q 54 114 28 110 Z M16 150 Q 48 142 80 148 Q 112 142 144 150 Q 112 155 80 152 Q 48 155 16 150 Z M6 188 Q 44 180 80 186 Q 116 180 154 188 Q 116 193 80 190 Q 44 193 6 188 Z" fill="white" opacity="0.92"/>
<path d="M44 92 Q 82 104 112 86 M34 132 Q 84 146 128 124 M24 170 Q 84 186 138 160" fill="none" stroke="${C.gold}" stroke-width="2" stroke-dasharray="1 5" stroke-linecap="round"/>
<circle cx="62" cy="96" r="5" fill="${C.red}"/><circle cx="98" cy="122" r="5" fill="${C.gold}"/><circle cx="50" cy="138" r="5" fill="${C.gold}"/>
<circle cx="112" cy="166" r="5.5" fill="${C.red}"/><circle cx="40" cy="176" r="5.5" fill="oklch(0.6 0.15 250)"/><circle cx="84" cy="160" r="5" fill="${C.red}"/>
<path d="M80 6 L85 20 L100 20 L88 29 L92 43 L80 35 L68 43 L72 29 L60 20 L75 20 Z" fill="oklch(0.85 0.15 85)"/>
<rect x="96" y="190" width="34" height="30" rx="3" fill="${C.red}"/>
<path d="M113 190 V220 M96 203 H130" stroke="${C.gold}" stroke-width="4"/>
<path d="M113 190 Q 104 180 108 190 M113 190 Q 122 180 118 190" fill="none" stroke="${C.gold}" stroke-width="3"/>
<rect x="134" y="200" width="26" height="20" rx="3" fill="oklch(0.5 0.12 160)"/>
<path d="M147 200 V220" stroke="${C.red}" stroke-width="3.5"/>
<rect x="-30" y="196" width="24" height="24" rx="3" fill="oklch(0.62 0.12 250)"/>
<path d="M-30 207 H-6" stroke="white" stroke-width="3"/>
</g>`;

/** a small red cottage with a snowy roof, two lit windows and chimney smoke */
const cottage = (at: string) => `<g transform="${at}">
<g fill="oklch(0.9 0.01 240)" opacity="0.85"><circle cx="72" cy="-14" r="6"/><circle cx="80" cy="-26" r="8"/><circle cx="92" cy="-40" r="10"/></g>
<rect x="64" y="0" width="13" height="28" fill="oklch(0.45 0.06 40)"/>
<path d="M62 0 H79 V-3 Q 70 -7 62 -3 Z" fill="white"/>
<rect x="0" y="30" width="110" height="52" fill="oklch(0.55 0.13 28)"/>
<path d="M-12 34 L55 -8 L122 34 Z" fill="oklch(0.38 0.05 30)"/>
<path d="M-14 36 Q 55 20 124 36 L 118 29 L 55 -10 L -8 29 Z" fill="white"/>
<rect x="12" y="44" width="22" height="18" rx="2" fill="oklch(0.9 0.14 85)"/>
<rect x="76" y="44" width="22" height="18" rx="2" fill="oklch(0.9 0.14 85)"/>
<path d="M23 44 V62 M12 53 H34 M87 44 V62 M76 53 H98" stroke="oklch(0.55 0.13 28)" stroke-width="2"/>
<rect x="44" y="50" width="20" height="32" rx="2" fill="oklch(0.35 0.06 40)"/>
<circle cx="59" cy="67" r="1.6" fill="${C.gold}"/>
<path d="M-6 82 Q 55 74 116 82 L116 86 L-6 86 Z" fill="white"/>
</g>`;

/** a snowman with a hat, red scarf, carrot nose and stick arms */
const snowman = (at: string) => `<g transform="${at}">
<path d="M-30 18 L-48 4 M-42 9 L-46 0 M30 18 L48 6 M42 10 L47 1" stroke="oklch(0.4 0.05 50)" stroke-width="2.4" stroke-linecap="round"/>
<circle cx="0" cy="52" r="30" fill="white" stroke="oklch(0.88 0.03 240)" stroke-width="2"/>
<circle cx="0" cy="12" r="22" fill="white" stroke="oklch(0.88 0.03 240)" stroke-width="2"/>
<circle cx="0" cy="-22" r="16" fill="white" stroke="oklch(0.88 0.03 240)" stroke-width="2"/>
<path d="M-18 -6 Q 0 2 18 -6 L 16 0 Q 0 8 -16 0 Z M8 -2 L 14 16 L 6 16 L 4 0 Z" fill="${C.red}"/>
<circle cx="-6" cy="-26" r="2" fill="oklch(0.2 0 0)"/><circle cx="6" cy="-26" r="2" fill="oklch(0.2 0 0)"/>
<path d="M0 -21 L 14 -18 L 0 -17 Z" fill="oklch(0.7 0.17 55)"/>
<circle cx="0" cy="6" r="2.2" fill="oklch(0.2 0 0)"/><circle cx="0" cy="16" r="2.2" fill="oklch(0.2 0 0)"/>
<rect x="-16" y="-40" width="32" height="4" rx="1" fill="oklch(0.25 0.02 260)"/>
<rect x="-10" y="-58" width="20" height="19" rx="1" fill="oklch(0.25 0.02 260)"/>
<rect x="-10" y="-44" width="20" height="3" fill="${C.red}"/>
</g>`;

/** one layer of the scene: 1600 × 420 drawing, scaled like the others (same viewBox + "slice" = same scale), pinned
 *  to the left / middle / right edge of the strip. So on a narrow phone, where the middle of the drawing fills the
 *  screen, the tree (pinned left) and the cottage + snowman (pinned right) are still on screen; on wide screens all three line up. */
const layer = (align: "xMin" | "xMid" | "xMax", body: string) =>
  `<svg width="100%" height="100%" viewBox="0 0 1600 420" preserveAspectRatio="${align}YMax slice">${body}</svg>`;

/** the whole scene: mountains → forest hill → snow field (pines) → tree (left edge) + cottage and snowman together (right edge) →
 *  front snowdrift. The outer <svg> has no viewBox: it takes the size of the <img> it is shown in. */
export function landscapeSvg() {
  const far = forest(24, -6, (x) => 300 + Math.sin(x / 140) * 9, (i) => 30 + ((i * 7) % 12));
  const near = forest(46, 10, (x) => 322 + Math.sin(x / 170 + 1) * 8, (i) => 46 + ((i * 11) % 16));
  const pines = [pine(470, 368, 74), pine(520, 372, 52), pine(1050, 372, 70), pine(1100, 376, 48), pine(1560, 380, 80)];
  return `<svg xmlns="http://www.w3.org/2000/svg" width="100%" height="100%">
${layer("xMid", `
${range([[0, 240], [90, 168], [170, 214], [270, 128], [370, 204], [460, 150], [550, 210], [650, 118], [770, 198], [870, 140], [970, 214], [1090, 124], [1200, 200], [1300, 150], [1400, 208], [1510, 132], [1600, 186]], "oklch(0.86 0.035 255)", 26)}
${range([[0, 270], [140, 212], [240, 252], [360, 196], [480, 258], [600, 206], [720, 262], [840, 200], [980, 256], [1110, 204], [1240, 262], [1370, 212], [1490, 254], [1600, 216]], "oklch(0.8 0.04 245)", 20)}
<path d="M0 300 C 200 272 400 282 600 300 C 800 318 1000 276 1200 288 C 1380 298 1500 280 1600 288 L1600 420 L0 420 Z" fill="oklch(0.93 0.02 240)"/>
<path d="${far.body}" fill="${C.pineFar}"/><path d="${far.snow}" fill="white" opacity="0.85"/>
<path d="${near.body}" fill="oklch(0.56 0.06 180)"/><path d="${near.snow}" fill="white" opacity="0.9"/>
<path d="M0 344 C 260 322 520 330 800 346 C 1060 362 1320 326 1600 338 L1600 420 L0 420 Z" fill="oklch(0.965 0.012 240)"/>
${pines.map((p) => `<path d="${p.trunk}" fill="${C.trunk}"/><path d="${p.body}" fill="${C.pine}"/><path d="${p.snow}" fill="white" opacity="0.92"/>`).join("")}`)}
${layer("xMin", bigTree("translate(30 175)"))}
${layer("xMax", cottage("translate(1340 268)") + snowman("translate(1530 330)"))}
${layer("xMid", `<path d="M0 392 C 300 372 600 380 900 396 C 1150 410 1400 378 1600 388 L1600 420 L0 420 Z" fill="white"/>
<path d="M0 392 C 300 372 600 380 900 396 C 1150 410 1400 378 1600 388" fill="none" stroke="oklch(0.9 0.025 240)" stroke-width="3"/>`)}
</svg>`;
}
