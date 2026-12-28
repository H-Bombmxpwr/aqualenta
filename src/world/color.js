// Colours as the mesh builders take them: [r, g, b] in linear light. On its own, importing nothing of the world's, so
// the regions can make their palettes as they load, whichever of the world's files was asked for first.
import * as THREE from 'three';

const _c = new THREE.Color();
const colCache = new Map();
export function col(hex) {
  let v = colCache.get(hex);
  if (!v) {
    _c.set(hex); // sRGB -> linear working space
    v = [_c.r, _c.g, _c.b];
    colCache.set(hex, v);
  }
  return v;
}
/**
 * A palette widened into close shades: each colour becomes `n` neighbours (a touch of hue, saturation and
 * lightness either way), so a street isn't the same dozen paints over and over, while a place keeps its
 * own family of colours. Picks from the result as from the original list (same share per base colour).
 */
export function shades(hexes, n = 15) {
  const out = [], hsl = {};
  for (const hex of hexes) {
    _c.set(hex).getHSL(hsl, THREE.SRGBColorSpace);
    for (let k = 0; k < n; k++) {
      const f = (m) => (((k * m) % n) / (n - 1)) - 0.5; // -0.5..0.5, a different order for each axis
      const h = hsl.h + f(7) * 0.04, s = Math.min(1, Math.max(0, hsl.s * (1 + f(4) * 0.3))), l = Math.min(0.97, Math.max(0.05, hsl.l + f(11) * 0.11));
      _c.setHSL((h + 1) % 1, s, l, THREE.SRGBColorSpace);
      out.push([_c.r, _c.g, _c.b]);
    }
  }
  return out;
}
export function shade(c, k) {
  return [c[0] * k, c[1] * k, c[2] * k];
}
export function mix(a, b, t) {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
}
/** colour c in a corner the sky hardly reaches: `open`, 1 out in the open to 0 (only in the city: cityMaterials.js) */
export function nook(c, open) {
  return [c[0], c[1], c[2], open];
}
