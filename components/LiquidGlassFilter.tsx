// The "water" of liquid glass: an SVG filter that bends what is behind a glass surface in soft waves, then blurs it
// (used by the .glass-liquid utility: backdrop-filter: url(#liquid-glass)). Chrome / Edge / Android draw it; Safari
// and Firefox can't use SVG filters as a backdrop, so .glass-liquid gives them a plain frosted blur instead.
// Rendered once in the shop shell; 0×0 and hidden from screen readers (not display:none: Chrome then ignores the filter).
export function LiquidGlassFilter() {
  return (
    <svg aria-hidden width="0" height="0" className="pointer-events-none absolute">
      <filter id="liquid-glass" x="0" y="0" width="100%" height="100%" colorInterpolationFilters="sRGB">
        {/* soft, slow waves (low frequency noise), smoothed so the bends have no sharp edges */}
        <feTurbulence type="fractalNoise" baseFrequency="0.011 0.016" numOctaves={2} seed={7} result="noise" />
        <feGaussianBlur in="noise" stdDeviation={2} result="waves" />
        {/* push each pixel of the backdrop along the waves (the bend), then frost it */}
        <feDisplacementMap in="SourceGraphic" in2="waves" scale={42} xChannelSelector="R" yChannelSelector="G" result="bent" />
        <feGaussianBlur in="bent" stdDeviation={4} />
      </filter>
    </svg>
  );
}
