// A cell's triangles, packed for the GPU. The mesh builder keeps plain lists, six loose corners to a quad; here each
// quad's corners are shared (four, and an index), its colour and facing go down to a few bytes, and uvs are kept only
// where there's a texture to look up. About a third of the memory, and a third fewer corners to work out, three times
// a frame (the view, the reflection and the shadows).
import { groundFootings } from '../below/footings.js';

const FLAT = 0.9995; // two triangles facing this nearly the same way (cos) are one flat quad: they share their corners

/**
 * @param b the MeshBuilder
 * @param o { uv: keep its uvs, footings: draw what stands in the water down to the seabed }
 * @returns { attrs: { name: [array, itemSize, normalized] }, index, main: how much of the index comes before the small trim,
 *   sphere: [x, y, z, r], box: [x0, y0, z0, x1, y1, z1], moved: old vertex -> new (as long as none of it is trim) }
 *
 * Colours are 16 bits a channel (8 would band in the shadows: they're in linear light). Colours and normals come in
 * fours: graphics cards read three odd bytes slowly, and Direct3D (Windows) not at all. A colour's fourth is how open to
 * the sky its corner is (color.js nook), a normal's is spare.
 */
export function pack(b, { uv = false, footings = false } = {}) {
  const P = Float32Array.from(b.pos), C = b.colr, U = b.uv, nv = P.length / 3, open = (v) => b.nooks?.get(v) ?? 1;
  if (footings) groundFootings(P, b.floats);
  const pos = new Float32Array(nv * 3), color = new Uint16Array(nv * 4), normal = new Int8Array(nv * 4), uvs = uv ? new Float32Array(nv * 2) : null;
  const index = new Uint32Array(nv), moved = new Uint32Array(nv / 3 + 1);
  let n = 0, ni = 0;
  const put = (v, nx, ny, nz) => {
    const p = n * 3, q = n * 4, s = v * 3;
    pos[p] = P[s]; pos[p + 1] = P[s + 1]; pos[p + 2] = P[s + 2];
    color[q] = Math.min(1, C[s]) * 65535 + 0.5; color[q + 1] = Math.min(1, C[s + 1]) * 65535 + 0.5; color[q + 2] = Math.min(1, C[s + 2]) * 65535 + 0.5; color[q + 3] = Math.min(1, open(v)) * 65535;
    normal[q] = Math.round(nx * 127); normal[q + 1] = Math.round(ny * 127); normal[q + 2] = Math.round(nz * 127);
    if (uvs) { uvs[n * 2] = U[v * 2]; uvs[n * 2 + 1] = U[v * 2 + 1]; }
    return n++;
  };
  const same = (i, j) => {
    const a = i * 3, c = j * 3;
    return P[a] === P[c] && P[a + 1] === P[c + 1] && P[a + 2] === P[c + 2] && C[a] === C[c] && C[a + 1] === C[c + 1] && C[a + 2] === C[c + 2]
      && (!b.nooks || open(i) === open(j)) && (!uvs || (U[i * 2] === U[j * 2] && U[i * 2 + 1] === U[j * 2 + 1]));
  };
  const N = [0, 0, 0], M = [0, 0, 0];
  const run = (from, to) => { for (let v = from; v < to; v += 3) {
    moved[v / 3] = n;
    if (!facing(P, v, N)) continue; // (no area: nothing to draw)
    const w = v + 3;
    // a quad's two triangles come one after the other: a b c, a c d (or a c b, a d c, turned the other way)
    const way = w < to && same(v, w) ? (same(v + 2, w + 1) ? 1 : same(v + 1, w + 2) ? 2 : 0) : 0;
    if (way && facing(P, w, M) && N[0] * M[0] + N[1] * M[1] + N[2] * M[2] > FLAT) {
      const l = Math.hypot(N[0] + M[0], N[1] + M[1], N[2] + M[2]), x = (N[0] + M[0]) / l, y = (N[1] + M[1]) / l, z = (N[2] + M[2]) / l;
      const a = put(v, x, y, z), c = put(v + 1, x, y, z), d = put(v + 2, x, y, z);
      moved[w / 3] = n;
      const e = put(way === 1 ? w + 2 : w + 1, x, y, z);
      index[ni++] = a; index[ni++] = c; index[ni++] = d;
      index[ni++] = a; index[ni++] = way === 1 ? d : e; index[ni++] = way === 1 ? e : c;
      v = w;
    } else for (let k = 0; k < 3; k++) index[ni++] = put(v + k, N[0], N[1], N[2]);
  } };
  // everything but the small trim first, then the trim, so that a picture can stop before it
  let from = 0;
  for (const [a, z] of b.trims || []) { run(from, a); from = z; }
  run(from, nv);
  const main = ni;
  for (const [a, z] of b.trims || []) run(a, z);
  moved[nv / 3] = n;
  const attrs = { position: [pos.slice(0, n * 3), 3, false], color: [color.slice(0, n * 4), 4, true], normal: [normal.slice(0, n * 4), 4, true] };
  if (uvs) attrs.uv = [uvs.slice(0, n * 2), 2, false];
  return { attrs, index: n < 65536 ? Uint16Array.from(index.subarray(0, ni)) : index.slice(0, ni), main, ...bounds(attrs.position[0]), moved: (v) => moved[v / 3] };
}

/** the way the triangle at corner v faces, into out; false if it has no area */
function facing(P, v, out) {
  const i = v * 3, ax = P[i], ay = P[i + 1], az = P[i + 2];
  const ux = P[i + 3] - ax, uy = P[i + 4] - ay, uz = P[i + 5] - az, vx = P[i + 6] - ax, vy = P[i + 7] - ay, vz = P[i + 8] - az;
  const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx, l = Math.sqrt(x * x + y * y + z * z);
  if (l < 1e-9) return false;
  out[0] = x / l; out[1] = y / l; out[2] = z / l;
  return true;
}

/** a ball round all the points, [x, y, z, r], and the box round them, [x0, y0, z0, x1, y1, z1] */
function bounds(p) {
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < p.length; i++) { const k = i % 3; if (p[i] < lo[k]) lo[k] = p[i]; if (p[i] > hi[k]) hi[k] = p[i]; }
  const x = (lo[0] + hi[0]) / 2, y = (lo[1] + hi[1]) / 2, z = (lo[2] + hi[2]) / 2;
  let r = 0;
  for (let i = 0; i < p.length; i += 3) r = Math.max(r, (p[i] - x) ** 2 + (p[i + 1] - y) ** 2 + (p[i + 2] - z) ** 2);
  return { sphere: [x, y, z, Math.sqrt(r)], box: [...lo, ...hi] };
}
