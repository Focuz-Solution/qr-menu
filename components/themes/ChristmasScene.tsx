// Christmas look of the shop (Settings → Appearance → Seasonal theme). No JavaScript in the browser: plain SVG + CSS
// (globals.css). The landscape is its own cached SVG file (christmas-landscape.ts → /api/themes/christmas.svg).
// Built so it costs (almost) nothing on phones:
// · the scenery (sky, moon, stars, mountains, forest, cottage, snowman, trees) is a still picture fixed BEHIND the page —
//   nothing moves behind the glass header / buttons, so their blur is never redrawn.
// · falling snow is IN FRONT of the page (taps go through it): two light layers of dots that only slide (transform),
//   which the phone's graphics chip does without redrawing.
// · Santa's sleigh flies BEHIND the page now and then, faint, across the middle of the screen — below the glass header
//   and category bar (moving things behind blurred glass would redraw the blur every frame); its reindeer gallop.
//   "Reduce motion" → the snow stays still, the sleigh doesn't fly.
// Rendered once in the shop shell; hidden from screen readers.


import { C } from "./christmas-landscape";

// ---------- Santa's sleigh ----------

/** a reindeer mid-gallop, facing left (≈ 122 × 72): body, raised neck + head, branched antlers, bent legs, harness */
function Reindeer({ x, y, nose, offset }: { x: number; y: number; nose?: boolean; /** gallop out of step with the other reindeer */ offset?: string }) {
  const thigh = { fill: "none", stroke: C.fur, strokeWidth: 5, strokeLinecap: "round", strokeLinejoin: "round" } as const;
  const shin = { fill: "none", stroke: C.furDark, strokeWidth: 2.6, strokeLinecap: "round", strokeLinejoin: "round" } as const;
  return (
    <g transform={`translate(${x} ${y})`} style={{ "--deer": offset ?? "0s" } as React.CSSProperties}>
      {/* long jointed legs in a flying gallop: hind legs stretched back, front legs reaching forward; each swings from
          its hip/shoulder (CSS .xmas-leg in globals.css), the second of a pair a little behind */}
      <g className="xmas-leg xmas-leg-hind">
        <path d="M100 52 L110 64" {...thigh} />
        <path d="M110 64 L125 68" {...shin} />
        <path d="M124 66 L129 68 L124 70.5 Z" fill={C.furDark} />
      </g>
      <g className="xmas-leg xmas-leg-hind xmas-leg-late">
        <path d="M94 53 L102 68" {...thigh} />
        <path d="M102 68 L117 76" {...shin} />
        <path d="M116 73.5 L121 77 L115.5 78.5 Z" fill={C.furDark} />
      </g>
      <g className="xmas-leg xmas-leg-front">
        <path d="M52 55 L46 67" {...thigh} />
        <path d="M46 67 L35 76" {...shin} />
        <path d="M36.5 73.5 L31 78 L37.5 78 Z" fill={C.furDark} />
      </g>
      <g className="xmas-leg xmas-leg-front xmas-leg-late">
        <path d="M58 57 L54 70" {...thigh} />
        <path d="M54 70 L45 81" {...shin} />
        <path d="M46.5 78.5 L41.5 83.5 L48 83 Z" fill={C.furDark} />
      </g>
      {/* torso: hump at the withers, long straight back, round rump, deep chest, belly tucked up at the flank */}
      <path d="M44 41 C48 35 56 33 64 34 C76 35 90 35 100 36 C108 37 113 42 112 48 C111 53 107 57 101 58 C95 57 90 55 84 55 C76 55 68 57 60 60 C54 62 47 60 44 54 C42 49 42 45 44 41 Z" fill={C.fur} />
      {/* muscles (shoulder, thigh), pale belly, white rump patch + short tail */}
      <path d="M48 40 C56 39 62 45 61 54 C56 58 49 58 45 53 C44 48 45 44 48 40 Z" fill={C.furDark} opacity="0.28" />
      <path d="M94 39 C103 38 110 43 110 50 C108 56 100 58 93 56 C95 51 95 45 94 39 Z" fill={C.furDark} opacity="0.28" />
      <path d="M62 58 C70 55 78 54 86 55 C78 56 70 58 63 61 Z" fill={C.ruff} opacity="0.75" />
      <path d="M105 37 C110 38 113 42 112 47 C109 45 107 41 105 37 Z" fill={C.ruff} />
      <path d="M110 38 L116 35 L114 41 Z" fill={C.ruff} />
      {/* thick neck stretched forward-up, with the pale shaggy mane underneath */}
      <path d="M45 44 C41 36 35 28 29 21 L39 15 C45 22 53 29 60 36 Z" fill={C.fur} />
      <path d="M44 47 C39 40 34 33 29 26 C33 31 37 33 40 33 C41 36 44 38 44 40 C46 42 46 44 44 47 Z" fill={C.ruff} />
      {/* long head angled down to the muzzle, ear laid back */}
      <path d="M40 15 C36 11 30 11 24 13 C19 15 15 19 12.5 23 C12.5 26 15.5 27 19 26 C24 25 30 25 35 24 C39 22 41 18 40 15 Z" fill={C.fur} />
      <path d="M38 13 L47 9 L41 16.5 Z" fill={C.furDark} />
      <circle cx="31" cy="16" r="1.3" fill="oklch(0.15 0 0)" />
      <circle cx="13.5" cy="23.8" r={nose ? 2.8 : 1.8} fill={nose ? "oklch(0.6 0.24 25)" : C.furDark} />
      {/* antlers sweeping back with forward tines */}
      <g fill="none" stroke={C.antler} strokeWidth="2" strokeLinecap="round">
        <path d="M35 12 C34 5 38 0 45 -4 M36 6 L30 2 M40 0 L37 -6" />
        <path d="M38 12 C42 6 48 3 55 2 M45 5 L46 -3 M51 3 L58 -2" />
      </g>
      {/* harness: red strap with a gold bell */}
      <path d="M46 42 C52 48 55 54 53 60" fill="none" stroke={C.red} strokeWidth="3" />
      <circle cx="48" cy="49" r="2.4" fill={C.gold} />
    </g>
  );
}

/** Santa in his sleigh pulled by two reindeer, facing left (the way it flies) */
function Sleigh() {
  return (
    <svg viewBox="0 0 380 130" className="w-full">
      {/* a little trail of gold sparkles behind the sleigh */}
      <path d="M322 96 Q 345 88 376 100" fill="none" stroke={C.gold} strokeWidth="2.4" strokeDasharray="0.5 7" strokeLinecap="round" />
      <Reindeer x={0} y={10} nose />
      <Reindeer x={78} y={22} offset="-0.4s" />
      {/* reins from the harnesses to Santa's hands */}
      <path d="M50 60 Q 90 72 128 72 Q 190 84 262 70" fill="none" stroke={C.furDark} strokeWidth="1.3" />
      <g transform="translate(70 4)">
        {/* sack behind Santa */}
        <path d="M226 70 Q 224 48 238 46 Q 254 48 252 70 Z" fill="oklch(0.5 0.08 60)" />
        <path d="M232 49 Q 238 44 245 49" fill="none" stroke="oklch(0.4 0.06 60)" strokeWidth="2" />
        {/* Santa: red suit with white trim, face, beard, hat with a bobble */}
        <path d="M203 70 Q 203 55 215 56 Q 227 55 228 70 Z" fill={C.red} />
        <path d="M204 66 H 227" stroke="white" strokeWidth="3" />
        <circle cx="215" cy="50" r="6.5" fill={C.skin} />
        <path d="M208 49 Q 215 64 222 49 Q 215 55 208 49 Z" fill="white" />
        <path d="M207 46 L 223 46 L 231 33 Z" fill={C.red} />
        <path d="M206 46.5 H 224" stroke="white" strokeWidth="3" strokeLinecap="round" />
        <circle cx="231" cy="33" r="2.8" fill="white" />
        {/* sleigh: red body with a gold edge, curled front, gold runner */}
        <path d="M168 70 Q 170 90 194 90 L 238 90 Q 250 90 250 76 L 250 64 L 226 70 L 206 70 L 200 62 L 178 62 Q 168 60 168 70 Z" fill={C.red} />
        <path d="M168 70 Q 170 90 194 90 L 238 90 Q 250 90 250 76" fill="none" stroke={C.gold} strokeWidth="2" />
        <path d="M160 98 L 242 98 Q 256 98 256 86" fill="none" stroke={C.gold} strokeWidth="2.6" strokeLinecap="round" />
        <path d="M156 98 Q 150 98 152 92" fill="none" stroke={C.gold} strokeWidth="2.6" strokeLinecap="round" />
        <path d="M182 90 L 180 98 M234 90 L 236 98" stroke={C.gold} strokeWidth="2" />
      </g>
    </svg>
  );
}

export function ChristmasScene() {
  return (
    <>
      <div aria-hidden className="xmas-scene">
        {/* moon with a soft glow (CSS) */}
        <div className="xmas-moon" />
        {/* the landscape: one still picture, downloaded once and cached for every page (api/themes/christmas.svg) */}
        {/* eslint-disable-next-line @next/next/no-img-element -- a decorative SVG drawing, not a photo */}
        <img src="/api/themes/christmas.svg?v=3" alt="" className="xmas-land" decoding="async" />
        {/* Santa flying across now and then, BEHIND the page (faint through the product cards), below the glass
            header + category bar so their blur isn't redrawn while it passes */}
        <div className="xmas-sleigh">
          <div className="xmas-sleigh-bob">
            <Sleigh />
          </div>
        </div>
      </div>

      {/* in front of the page (taps pass through): falling snow */}
      <div aria-hidden className="xmas-snow">
        <div className="xmas-snow-far" />
        <div className="xmas-snow-near" />
      </div>
    </>
  );
}
