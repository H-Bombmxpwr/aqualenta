// Seeded, stateless hashing and noise. Everything in the world derives from these
// so the same seed always produces the same Venice.

let SEED = 0x715b8c74;

export function setSeed(s) {
  SEED = s >>> 0;
}
export function getSeed() {
  return SEED;
}

// 32-bit integer hash of up to 4 ints + seed -> uint32
export function hashi(a, b = 0, c = 0, d = 0) {
  let h = SEED ^ 0x9e3779b9;
  h = Math.imul(h ^ (a | 0), 0x85ebca6b);
  h = (h ^ (h >>> 13)) >>> 0;
  h = Math.imul(h ^ (b | 0), 0xc2b2ae35);
  h = (h ^ (h >>> 16)) >>> 0;
  h = Math.imul(h ^ (c | 0), 0x27d4eb2f);
  h = (h ^ (h >>> 15)) >>> 0;
  h = Math.imul(h ^ (d | 0), 0x165667b1);
  h ^= h >>> 13;
  h = Math.imul(h, 0x5bd1e995);
  h ^= h >>> 15;
  return h >>> 0;
}

// hash -> [0,1)
export function hash(a, b = 0, c = 0, d = 0) {
  return hashi(a, b, c, d) / 4294967296;
}

// Small sequential PRNG (mulberry32), seeded from a hash, for building details.
export function rngFrom(a, b = 0, c = 0, d = 0) {
  let t = hashi(a, b, c, d), marked = t;
  const next = () => {
    t = (t + 0x6d2b79f5) >>> 0;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r ^= r + Math.imul(r ^ (r >>> 7), 61 | r);
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
  next.range = (lo, hi) => lo + (hi - lo) * next();
  next.int = (lo, hi) => lo + Math.floor((hi - lo + 1) * next());
  next.pick = (arr) => arr[Math.floor(next() * arr.length)];
  next.chance = (p) => next() < p;
  // remember this point in the stream, and go back to it
  next.mark = () => { marked = t; };
  next.rewind = () => { t = marked; };
  return next;
}

const smooth = (t) => t * t * (3 - 2 * t);

// 2D value noise in [-1,1]
export function vnoise(x, y, salt = 0) {
  const xi = Math.floor(x), yi = Math.floor(y);
  const xf = x - xi, yf = y - yi;
  const a = hash(xi, yi, salt), b = hash(xi + 1, yi, salt);
  const c = hash(xi, yi + 1, salt), d = hash(xi + 1, yi + 1, salt);
  const u = smooth(xf), v = smooth(yf);
  return (a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v) * 2 - 1;
}

export function fbm(x, y, salt = 0, oct = 3) {
  let s = 0, amp = 0.5, f = 1, norm = 0;
  for (let i = 0; i < oct; i++) {
    s += amp * vnoise(x * f, y * f, salt + i * 101);
    norm += amp;
    amp *= 0.5;
    f *= 2.03;
  }
  return s / norm;
}

// Parse/format seeds for the URL hash, e.g. "#7a1f03c2"
export function seedFromHash(h) {
  const m = /^#?([0-9a-f]{1,8})/i.exec(h || '');
  return m ? parseInt(m[1], 16) >>> 0 : null;
}
export function seedToHex(s) {
  return (s >>> 0).toString(16).padStart(8, '0');
}
export function randomSeed() {
  return (Math.random() * 4294967296) >>> 0;
}
