// Heading-up minimap drawn on a 2D canvas: land blocks (from the layout, so it
// also shows streets not yet built in 3D), bridges, traffic, trial gates and
// the route ahead, with the player arrow fixed in the centre.
import { S, slab, toGrid, toWorld, cellOpen } from '../world/layout.js';
import { islandsNear, shoreRadius } from '../world/islandLayout.js';
import { lighthouseCell } from '../world/layout.js';
import { bridgeOnEdge, grandPiazzaAt } from '../world/cell/plan.js';
import { hash } from '../core/rng.js';
import { settings } from '../core/settings.js';
import { regionsNear, regionStyle } from '../world/regions/index.js';
import { districtSite, landmarkCell, PITCH } from '../world/districts/index.js';
import { MAP_MARKS } from '../physics/extras.js';

// invented island names (two or three syllables; nothing real)
const SY1 = ['Ca', 'Sa', 'Mo', 'Ve', 'Ri', 'Lo', 'To', 'Ba', 'Fe', 'Ne', 'Pa', 'Di', 'Ro', 'Ga', 'Se', 'Ar'];
const SY2 = ['re', 'no', 'le', 'vi', 'sco', 'ri', 'na', 'tel', 'lan', 'go', 'ber', 'mi', 'den', 'sar'];
const SY3 = ['', '', 'na', 'lo', 'ra', 'ta', 'sia', 'ne'];
export function islandName(isl) {
  const h = (k) => hash(Math.round(isl.cx), Math.round(isl.cz) * 7 + k, 9970); // (by where it is: ids aren't numbers)
  const w = SY1[Math.floor(h(1) * SY1.length)] + SY2[Math.floor(h(2) * SY2.length)] + SY3[Math.floor(h(3) * SY3.length)];
  return (isl.kind === 'huge' ? 'Isola Grande di ' : isl.kind === 'rock' ? 'Scoglio ' : 'Isola ') + w;
}

export const RANGE = 180; // metres from centre to edge
const TILE = 192, STEP = 4; // region land: contoured in world-space tiles (m), sampled every STEP m
// each region kind has its own colour on the map (no labels)
const KIND_COL = {
  fishingTown: '#eb9f5a', paintedVillage: '#eaa6bd', glassworks: '#86c3c6', // (the towns: clear of the city's sand and of each other)
  marsh: '#a9b47c', fishFarms: '#8fae73', ruins: '#bfb08c', lido: '#eadca8',
  arsenale: '#c47c64', port: '#c9b28c', riverLocks: '#b3c47a', grandBridge: '#d8c7a2',
  deepTrench: '#0f2f6e', // (no land: its deep water, drawn by its mapShapes)
  seaFortress: '#b06a52', // (its brick; the runway, hangars and carrier drawn by its mapShapes)
  oreDock: '#a58a72', // (its cinders; the dock, trestle and heaps drawn by its mapShapes)
};
const SUB = 4; // subdivisions per slab edge so curves follow the warp
const MAX_RANGE = 2500; // m: the big map zoomed right out (see game/map.js)
const BASE_PAD = 1.5; // the big map's cached base is this much wider than the view, so you can move before it redraws
// two palettes: the usual one, and one that keeps its colours apart for
// red-green colour blindness (blues, oranges, yellow, white; Okabe-Ito based)
const STD = { water: '#3d6f78', land: '#e3c79f', isle: '#b8c47f', park: '#2f6fb3', parkDone: 'rgba(125,255,154,0.9)', bottle: '#7fe3a0', view: '#ff9a55', taxi: '#ffd24a', route: 'rgba(255,170,80,0.9)', ferry: '#ff6fb5' };
const CVD = { water: '#2b5c8a', land: '#e6dcc4', isle: '#cfc8a8', park: '#1d3f8f', parkDone: '#ffffff', bottle: '#56b4e9', view: '#e69f00', taxi: '#f0e442', route: 'rgba(230,159,0,0.95)', ferry: '#cc79a7' };
let PAL = STD;
let WATER = STD.water;

/** the big map's compass: four points and their letters, north (up) picked out in red */
function compassRose(g, x, y, r) {
  g.save();
  g.translate(x, y);
  g.fillStyle = 'rgba(30,22,16,0.62)'; g.strokeStyle = 'rgba(214,178,106,0.7)'; g.lineWidth = 1.2;
  g.beginPath(); g.arc(0, 0, r, 0, Math.PI * 2); g.fill(); g.stroke();
  g.font = `bold ${Math.round(r * 0.34)}px Georgia, serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
  ['N', 'E', 'S', 'W'].forEach((c, i) => {
    const a = (i * Math.PI) / 2, tip = r * 0.58, w = r * 0.15;
    g.save();
    g.rotate(a);
    // each point half light, half dark, as on an old chart
    for (const [sg, col] of [[-1, i ? '#fbf3e6' : '#e2694a'], [1, i ? '#b39a6a' : '#a8432a']]) {
      g.fillStyle = col;
      g.beginPath(); g.moveTo(0, -tip); g.lineTo(sg * w, -w); g.lineTo(0, 0); g.closePath(); g.fill();
    }
    g.restore();
    g.fillStyle = i ? '#fbf3e6' : '#ff9a7a';
    g.fillText(c, Math.sin(a) * r * 0.77, -Math.cos(a) * r * 0.77 + 0.5);
  });
  g.restore();
}

export class Minimap {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.cache = new Map(); // cell key -> world-space polygon (or null for water)
    // what built cells add (docks, beacons, parking), kept after they unload so
    // the zoomed-out map shows the same detail as close in
    this.features = new Map();
    this.visible = true;
    this.resize();
    window.addEventListener('resize', () => this.resize());
  }

  resize() {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const css = this.canvas.clientWidth || 170;
    this.size = css;
    this.canvas.width = css * dpr;
    this.canvas.height = css * dpr;
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  reset() {
    this.cache.clear();
    this.features.clear();
    this.tiles = null;
    this._seenCells = new WeakSet();
    this._featureVersion = 0;
    this._base = null;
  }

  // The regions' land (world/regions/): contoured from each region's distance
  // field with marching squares, so the shores come out smooth like the
  // islands'. Done in world-space tiles, a few new ones a frame.
  _regionTile(tx, tz, budget) {
    const tiles = (this.tiles ||= new Map());
    const k = `${tx},${tz}`;
    let t = tiles.get(k);
    if (t !== undefined || budget.n <= 0) return t;
    budget.n--;
    t = null;
    const [cgx, cgz] = toGrid((tx + 0.5) * TILE, (tz + 0.5) * TILE);
    const N = TILE / STEP, x0 = tx * TILE, z0 = tz * TILE;
    for (const r of regionsNear(cgx, cgz, TILE)) {
      if (r.type !== 'lagoon') continue;
      const v = new Float32Array((N + 1) * (N + 1));
      let any = false;
      for (let b = 0; b <= N; b++)
        for (let a = 0; a <= N; a++) {
          const [gx, gz] = toGrid(x0 + a * STEP, z0 + b * STEP);
          const d = (r.K.mapSdf || r.K.sdf)(r, gx, gz); // (a region may draw a simpler outline than it collides with)
          v[b * (N + 1) + a] = d;
          if (d < 0) any = true;
        }
      if (!any) continue;
      const fill = [], edge = [];
      const V = (a, b) => v[b * (N + 1) + a];
      for (let b = 0; b < N; b++) {
        let run = -1; // a run of squares wholly inside: one rectangle
        for (let a = 0; a <= N; a++) {
          const full = a < N && V(a, b) < 0 && V(a + 1, b) < 0 && V(a + 1, b + 1) < 0 && V(a, b + 1) < 0;
          if (full) { if (run < 0) run = a; continue; }
          if (run >= 0) { fill.push([run * STEP, b * STEP, a * STEP, b * STEP, a * STEP, (b + 1) * STEP, run * STEP, (b + 1) * STEP]); run = -1; }
          if (a === N) break;
          const c = [[a, b], [a + 1, b], [a + 1, b + 1], [a, b + 1]], cv = c.map(([p, q]) => V(p, q));
          if (cv.every((d) => d >= 0)) continue;
          const poly = [], cross = [];
          for (let e = 0; e < 4; e++) {
            const f = (e + 1) % 4, d0 = cv[e], d1 = cv[f];
            if (d0 < 0) poly.push(c[e][0] * STEP, c[e][1] * STEP);
            if ((d0 < 0) !== (d1 < 0)) {
              const u = d0 / (d0 - d1);
              const px = (c[e][0] + (c[f][0] - c[e][0]) * u) * STEP, pz = (c[e][1] + (c[f][1] - c[e][1]) * u) * STEP;
              poly.push(px, pz); cross.push(px, pz);
            }
          }
          fill.push(poly);
          for (let q = 0; q + 3 < cross.length; q += 4) edge.push(cross.slice(q, q + 4));
        }
      }
      (t ||= []).push({ col: KIND_COL[r.kind] || '#c9c19a', fill, edge, x0, z0 });
    }
    if (tiles.size > 8000) tiles.delete(tiles.keys().next().value); // (the 5 km map holds ~1,600)
    tiles.set(k, t);
    return t;
  }

  /**
   * In spare time, every frame: work out what the fully zoomed-out big map needs around you (the region
   * shores and the land blocks), nearest first, a ring at a time, for up to `ms` ms. Then opening the map
   * (M) at 5 km finds it all ready rather than filling in its edges over a second or two.
   */
  warm(p, ms = 1.5) {
    const end = performance.now() + ms;
    const span = MAX_RANGE * BASE_PAD;
    // region tiles
    const cx = Math.floor(p.x / TILE), cz = Math.floor(p.z / TILE), key = `${cx},${cz}`;
    if (key !== this._wKey) { this._wKey = key; this._wR = 0; }
    const R = Math.ceil(span / TILE) + 1, none = { n: 0 };
    while (this._wR <= R) {
      const r = this._wR;
      for (let a = -r; a <= r; a++)
        for (let b = -r; b <= r; b += (Math.abs(a) === r ? 1 : 2 * r || 1)) {
          if (this._regionTile(cx + a, cz + b, none) !== undefined) continue;
          if (performance.now() > end) return;
          this._regionTile(cx + a, cz + b, { n: 1 });
        }
      this._wR++;
    }
    // land blocks
    const [gx, gz] = toGrid(p.x, p.z);
    const ci = Math.floor(gx / S), cj = Math.floor(gz / S), ck = `${ci},${cj}`;
    if (ck !== this._cKey) { this._cKey = ck; this._cR = 0; }
    const RC = Math.ceil(span / S) + 1;
    while (this._cR <= RC) {
      const r = this._cR;
      for (let a = -r; a <= r; a++)
        for (let b = -r; b <= r; b += (Math.abs(a) === r ? 1 : 2 * r || 1)) {
          if (this.cache.has(`${ci + a},${cj + b}`)) continue;
          if (performance.now() > end) return;
          this._poly(ci + a, cj + b);
        }
      this._cR++;
    }
  }

  /** work out up to n region tiles not yet done within `span` m of (p.x, p.z); true while some remain */
  _warmTiles(p, span, n) {
    const budget = { n };
    const t0x = Math.floor((p.x - span) / TILE), t1x = Math.floor((p.x + span) / TILE);
    const t0z = Math.floor((p.z - span) / TILE), t1z = Math.floor((p.z + span) / TILE);
    for (let a = t0x; a <= t1x; a++)
      for (let b = t0z; b <= t1z; b++) {
        if (this._regionTile(a, b, budget) === undefined) return true;
      }
    return false;
  }

  /**
   * The big map's place names, in world coordinates: regions and towns, islands, cathedrals, lighthouses.
   * Each says up to which map range it shows (small things only closer in), biggest first.
   */
  _collectLabels(gx, gz, ci, cj, rc, span) {
    const out = [];
    const L = (text, x, z, size, color, maxRange, sub = null, bold = true) => out.push({ text, x, z, size, color, maxRange, sub, font: `${bold ? 'bold ' : ''}${size}px Georgia, serif` });
    for (const r of regionsNear(gx, gz, span)) {
      const [x, z] = toWorld(r.cx, r.cz);
      L(r.name || r.K.label, x, z, r.type === 'town' ? 16 : 14, r.type === 'town' ? '#fff3dc' : '#f1ead2', 9999, r.K.label);
      // (and any names of its own parts: the grand bridge's two quarters)
      if (r.K.labels) for (const l of r.K.labels(r)) { const [lx, lz] = toWorld(l.g[0], l.g[1]); L(l.text, lx, lz, 12, '#efe4c8', 3000, null, false); }
    }
    // the city's districts, each at its middle (where that's city, not water or a town), and its landmark
    const di = Math.ceil(rc / PITCH) + 1, I0 = Math.floor(ci / PITCH), J0 = Math.floor(cj / PITCH);
    for (let I = I0 - di; I <= I0 + di; I++)
      for (let J = J0 - di; J <= J0 + di; J++) {
        const d = districtSite(I, J), at = landmarkCell(d);
        if (!cellOpen(d.ci, d.cj) && !regionStyle(d.ci, d.cj) && slab(d.ci, d.cj)) {
          const [x, z] = toWorld((d.ci + 0.5) * S, (d.cj + 0.5) * S);
          out.push({ text: d.name.toUpperCase(), x, z, size: 12, color: 'rgba(255,246,228,0.92)', maxRange: 9999, minRange: 280, font: 'bold 12px Georgia, serif', spaced: true, sub: d.K.label });
        }
        if (at) { const [x, z] = toWorld((at[0] + 0.5) * S, (at[1] + 0.5) * S); L(d.K.sight, x, z, 11, '#ffe2a8', 700, null, false); }
      }
    for (const isl of islandsNear(gx, gz, Math.ceil(span / 144) + 1)) {
      const [x, z] = toWorld(isl.cx, isl.cz);
      const huge = isl.kind === 'huge', big = huge || isl.kind === 'large';
      L(islandName(isl), x, z, huge ? 15 : big ? 12 : 11, '#eef3d6', huge ? 9999 : big ? 1800 : 700, null, huge);
    }
    for (let a = -rc; a <= rc; a++)
      for (let b = -rc; b <= rc; b++) {
        const key = `p${ci + a},${cj + b}`;
        let v = this.cache.get(key);
        if (v === undefined) { v = grandPiazzaAt(ci + a, cj + b) ? 1 : lighthouseCell(ci + a, cj + b) ? 2 : 0; this.cache.set(key, v); }
        if (!v) continue;
        const [x, z] = toWorld((ci + a + 0.5) * S, (cj + b + 0.5) * S);
        if (v === 1) L('Cathedral', x, z, 11, '#ffe6b8', 1300, null, false);
        else L('Lighthouse', x, z + 14, 10, '#fff3c8', 900, null, false);
      }
    out.sort((p, q) => q.size - p.size);
    return out;
  }

  setVisible(v) {
    this.visible = v;
    this.canvas.style.display = v ? 'block' : 'none';
  }

  // bridges come straight from the layout, so they show at any distance
  _bridges(ci, cj) {
    const k = `b${ci},${cj}`;
    let v = this.cache.get(k);
    if (v === undefined) {
      v = [];
      for (const axis of [0, 1]) {
        const br = bridgeOnEdge(axis, ci, cj);
        if (!br) continue;
        const p0 = br.axis === 0 ? [br.line - br.hs, br.along] : [br.along, br.line - br.hs];
        const p1 = br.axis === 0 ? [br.line + br.hs, br.along] : [br.along, br.line + br.hs];
        v.push([toWorld(...p0), toWorld(...p1)]);
      }
      this.cache.set(k, v);
    }
    return v;
  }

  _remember(world) {
    const seen = (this._seenCells ||= new WeakSet());
    for (const [k, c] of world.cells) {
      if (this.features.has(k) && seen.has(c)) continue;
      seen.add(c);
      this._featureVersion = (this._featureVersion || 0) + 1;
      const d = c.data;
      this.features.set(k, {
        piers: (d.piers || []).map((pr) => ({ a: toWorld(...pr.a), b: toWorld(...pr.b), w: pr.w, kind: pr.kind })),
        lights: (d.lights || []).map((l) => toWorld(l.g[0], l.g[1])),
        parkingW: d.parkingW || [],
      });
      if (this.features.size > 8000) this.features.delete(this.features.keys().next().value);
    }
  }

  _poly(ci, cj) {
    const k = `${ci},${cj}`;
    if (this.cache.has(k)) return this.cache.get(k);
    const s = slab(ci, cj);
    let poly = null;
    if (s) {
      poly = [];
      const corners = [[s.x0, s.z0], [s.x1, s.z0], [s.x1, s.z1], [s.x0, s.z1]];
      for (let e = 0; e < 4; e++) {
        const a = corners[e], b = corners[(e + 1) % 4];
        for (let t = 0; t < SUB; t++) {
          const f = t / SUB;
          poly.push(toWorld(a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f));
        }
      }
    }
    // a town of one of the regions: its own colour
    // (not .fill: every array already has a fill() method, and a canvas handed that keeps its last colour)
    if (poly) { const st = regionStyle(ci, cj); if (st) poly.town = KIND_COL[st.reg.kind]; }
    if (this.cache.size > 90000) this.cache.clear(); // (5 km across is ~25,000 blocks)
    this.cache.set(k, poly);
    return poly;
  }

  draw(state) {
    if (!this.visible) return;
    this._render(this.ctx, this.size, state, { range: RANGE, headingUp: true, round: true });
  }

  // The large map (M): north-up, zoomable, drawn into its own canvas.
  drawBig(canvas, state, range) {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const css = canvas.clientWidth || 600;
    if (canvas.width !== Math.round(css * dpr)) { canvas.width = canvas.height = Math.round(css * dpr); }
    const g = canvas.getContext('2d');
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    // The map itself (water, land, regions, islands, piers, bridges, lighthouses) is drawn into a larger canvas
    // around where you are and only redrawn when you've moved well across it, zoomed, or more of it has loaded:
    // zoomed right out there are tens of thousands of blocks, far too many to draw every frame. Same pixels
    // per metre and full detail, so it looks the same as drawing it fresh.
    const p = state.player, now = performance.now();
    let b = this._base;
    const BW = css * BASE_PAD, k = css / 2 / range, cvd = !!settings.cvd;
    const off = b ? Math.max(Math.abs(p.x - b.x), Math.abs(p.z - b.z)) * k : Infinity;
    // (far region tiles are worked out a few a frame in between, and the base redrawn once they're all in or
    // every 1.5 s meanwhile; newly remembered detail (piers, lights, berths) every few seconds)
    if (b && b.pending) { this.warm(p, 10); b.pending = this._warmTiles(p, range * BASE_PAD, 6); }
    const stale = !b || b.range !== range || b.css !== css || b.cvd !== cvd || off > css * (BASE_PAD - 1) * 0.4
      || (b.hadPending && !b.pending) || (b.pending && now - b.t > 1500)
      || (this._featureVersion !== b.featureVersion && now - b.t > (range > 1500 ? 6000 : 2500));
    if (stale) {
      if (!b) b = this._base = { canvas: document.createElement('canvas') };
      const c = b.canvas, px = Math.round(BW * dpr);
      if (c.width !== px) c.width = c.height = px;
      const bg = c.getContext('2d');
      bg.setTransform(dpr, 0, 0, dpr, 0, 0);
      this._pending = false;
      this._render(bg, BW, state, { range: range * BASE_PAD, headingUp: false, round: false, big: true, layer: 'base', k });
      Object.assign(b, { x: p.x, z: p.z, range, css, cvd, t: now, pending: this._pending, hadPending: this._pending, featureVersion: this._featureVersion });
    }
    this._render(g, css, state, { range, headingUp: false, round: false, big: true, layer: 'over', base: b, dpr });
  }

  _render(g, W, { player, traffic, world, gates, parkingDone, markers, guide, pin, fliers, labels }, o) {
    const R = W / 2;
    const k = R / o.range;
    const h = o.headingUp ? player.heading : 0;
    const sh = Math.sin(h), ch = Math.cos(h);
    // world -> map (heading up; the boat's local +x, its left, is screen-left)
    const tx = (x, z) => {
      const dx = x - player.x, dz = z - player.z;
      const fwd = dx * sh + dz * ch, left = dx * ch - dz * sh;
      return [R - left * k, R - fwd * k];
    };
    const onMap = (x, y, pad = 0) => (o.round ? Math.hypot(x - R, y - R) <= R + pad : x > -pad && y > -pad && x < W + pad && y < W + pad);
    const path = (poly, close = true) => {
      g.beginPath();
      poly.forEach(([x, z], i) => {
        const [px, py] = tx(x, z);
        if (i) g.lineTo(px, py); else g.moveTo(px, py);
      });
      if (close) g.closePath();
    };
    this._remember(world);

    g.save();
    g.clearRect(0, 0, W, W);
    g.beginPath();
    if (o.round) g.arc(R, R, R - 1, 0, Math.PI * 2); else g.rect(0, 0, W, W);
    g.clip();
    PAL = settings.cvd ? CVD : STD;
    WATER = PAL.water;
    const [gx, gz] = toGrid(player.x, player.z);
    const ci = Math.floor(gx / S), cj = Math.floor(gz / S);
    // how far out to look: a round map, or a north-up square one, reaches `range` along each axis (only a
    // square turned heading-up would need its corners, 1.42 x)
    const EX = o.headingUp && !o.round ? 1.42 : 1;
    const rc = Math.ceil((o.range * EX) / S) + 1;
    // remembered detail of the cells in view
    const cells = [];
    for (let a = -rc; a <= rc; a++)
      for (let b = -rc; b <= rc; b++) {
        const f = this.features.get(`${ci + a},${cj + b}`);
        if (f) cells.push(f);
      }
    if (o.layer === 'over') {
      // the cached base (see drawBig), shifted by how far you've moved since it was drawn
      const B = o.base, BW = B.css * BASE_PAD;
      g.drawImage(B.canvas, R - BW / 2 + (player.x - B.x) * k, R - BW / 2 + (player.z - B.z) * k, BW, BW);
    } else {
    g.fillStyle = WATER;
    g.fillRect(0, 0, W, W);

    // land blocks
    g.fillStyle = PAL.land;
    g.strokeStyle = 'rgba(120,80,50,0.45)';
    g.lineWidth = 1;
    const outline = !o.big || k > 0.25;
    // zoomed out (no outlines): every block of a colour goes in one path and is filled at once, from its
    // corners alone when a block is only a few pixels across: tens of thousands of blocks at 5 km
    const batch = outline ? null : new Map(), stride = k < 0.3 ? SUB : 1;
    for (let a = -rc; a <= rc; a++)
      for (let b = -rc; b <= rc; b++) {
        const poly = this._poly(ci + a, cj + b);
        if (!poly) continue;
        if (batch) {
          const c = poly.town || PAL.land;
          let P = batch.get(c);
          if (!P) batch.set(c, (P = new Path2D()));
          for (let q = 0; q < poly.length; q += stride) { const [px, py] = tx(...poly[q]); if (q) P.lineTo(px, py); else P.moveTo(px, py); }
          P.closePath();
          continue;
        }
        path(poly);
        g.fillStyle = poly.town || PAL.land;
        g.fill();
        g.stroke();
      }
    if (batch) for (const [c, P] of batch) { g.fillStyle = c; g.fill(P); }

    // the regions' land, contoured (a few new tiles a frame)
    {
      const budget = { n: o.layer === 'base' ? 12 : o.big ? 10 : 3 };
      const span = o.range * EX;
      const t0x = Math.floor((player.x - span) / TILE), t1x = Math.floor((player.x + span) / TILE);
      const t0z = Math.floor((player.z - span) / TILE), t1z = Math.floor((player.z + span) / TILE);
      const m0 = g.getTransform();
      // world (relative to the boat) -> map, as a canvas transform
      g.transform(-ch * k, -sh * k, sh * k, -ch * k, R, R);
      g.lineJoin = g.lineCap = 'round';
      for (let a = t0x; a <= t1x; a++)
        for (let b = t0z; b <= t1z; b++) {
          const t = this._regionTile(a, b, budget);
          if (budget.n <= 0 && t === undefined) this._pending = true;
          if (!t) continue;
          for (const part of t) {
            const ox = part.x0 - player.x, oz = part.z0 - player.z;
            g.beginPath();
            for (const p of part.fill) {
              g.moveTo(ox + p[0], oz + p[1]);
              for (let q = 2; q < p.length; q += 2) g.lineTo(ox + p[q], oz + p[q + 1]);
              g.closePath();
            }
            g.fillStyle = part.col;
            g.fill();
            // fill seams: the same colour, a hair wide, then the shore line
            g.strokeStyle = part.col; g.lineWidth = 0.6 / k; g.stroke();
            g.beginPath();
            for (const e of part.edge) { g.moveTo(ox + e[0], oz + e[1]); g.lineTo(ox + e[2], oz + e[3]); }
            g.strokeStyle = 'rgba(90,100,50,0.6)'; g.lineWidth = 1 / k; g.stroke();
          }
        }
      // what some regions draw over their land (the port's ships, causeway and containers)
      for (const r of regionsNear(gx, gz, span)) {
        if (!r.K.mapShapes) continue;
        const shapes = (r._mapShapes ||= r.K.mapShapes(r).map((sh) => ({ ...sh, poly: sh.poly.map(([a, b]) => toWorld(a, b)) })));
        for (const sh of shapes) {
          g.beginPath();
          sh.poly.forEach(([x, z], q) => (q ? g.lineTo(x - player.x, z - player.z) : g.moveTo(x - player.x, z - player.z)));
          g.closePath();
          g.fillStyle = sh.fill; g.fill();
          if (sh.stroke) { g.strokeStyle = sh.stroke; g.lineWidth = 1 / k; g.stroke(); }
        }
      }
      g.setTransform(m0);
    }

    // islands, with their rivers cut through
    g.lineJoin = g.lineCap = 'round';
    const isles = islandsNear(gx, gz, Math.ceil((o.range * EX) / 144) + 1);
    for (const isl of isles) {
      const key = `isl${isl.id}`;
      let poly = this.cache.get(key);
      if (!poly) {
        poly = [];
        const n = isl.kind === 'huge' ? 360 : 28;
        for (let q = 0; q < n; q++) {
          const th = (q / n) * Math.PI * 2, r = shoreRadius(isl, th);
          poly.push(toWorld(isl.cx + Math.cos(th) * r, isl.cz + Math.sin(th) * r));
        }
        this.cache.set(key, poly);
      }
      g.fillStyle = PAL.isle;
      g.strokeStyle = 'rgba(90,100,50,0.6)';
      g.lineWidth = 1;
      path(poly);
      g.fill();
      g.stroke();
      for (const T of isl.towns || []) {
        g.fillStyle = 'rgba(214,150,105,0.6)';
        const [x, y] = tx(...toWorld(T.x, T.z));
        g.beginPath(); g.arc(x, y, Math.max(2, T.r * 0.9 * k), 0, Math.PI * 2); g.fill();
      }
      for (const rv of isl.rivers || []) {
        let line = this.cache.get(`${key}r${rv.dir}`);
        if (!line) {
          line = [];
          for (let t = -isl.R * 1.3; t <= isl.R * 1.3; t += 8) {
            const off = rv.amp * Math.sin(t * rv.k + rv.ph);
            line.push(toWorld(rv.px + rv.dx * t - rv.dz * off, rv.pz + rv.dz * t + rv.dx * off));
          }
          this.cache.set(`${key}r${rv.dir}`, line);
        }
        g.strokeStyle = WATER;
        g.lineWidth = Math.max(2, rv.hw * 2 * k);
        path(line, false);
        g.stroke();
      }
    }

    // the land the scenes leave (an island with a wreck, an iceberg): a round patch of sand and green, or of ice
    for (const m of MAP_MARKS) {
      const [x, y] = tx(m.x, m.z);
      if (!onMap(x, y, m.r * k + 2)) continue;
      g.beginPath(); g.arc(x, y, Math.max(2.5, m.r * k), 0, Math.PI * 2);
      g.fillStyle = m.kind === 'ice' ? '#eef6fa' : PAL.isle; g.fill();
      g.strokeStyle = m.kind === 'ice' ? 'rgba(120,150,170,0.8)' : 'rgba(90,100,50,0.6)'; g.lineWidth = 1; g.stroke();
    }
    // piers, pontoons and loading docks: a cargo dock in timber brown (its crate marker shows when it has a load),
    // a vaporetto stop in the vaporetto's yellow with a stop sign, so the two never read the same
    const stops = [];
    for (const d of cells)
      for (const pr of d.piers) {
        const a = tx(...pr.a), b = tx(...pr.b);
        if (!onMap(a[0], a[1], 20) && !onMap(b[0], b[1], 20)) continue;
        g.strokeStyle = pr.kind === 'stop' ? '#f2c14e' : pr.kind === 'cargo' ? '#b07a3e' : '#a5794a';
        g.lineWidth = Math.max(2, pr.w * k);
        g.beginPath(); g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]); g.stroke();
        if (pr.kind === 'stop') stops.push([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]);
      }
    if (labels) this.stopsShown = stops.length; // (for the big map's legend)
    // the stop's sign: a dark tile with a yellow V (square, so it's never taken for a fare's yellow dot)
    g.font = 'bold 8px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    for (const [x, y] of stops) {
      g.fillStyle = '#1e3e4e'; g.strokeStyle = '#f2c14e'; g.lineWidth = 1.3;
      g.fillRect(x - 4.5, y - 4.5, 9, 9); g.strokeRect(x - 4.5, y - 4.5, 9, 9);
      g.fillStyle = '#f2c14e'; g.fillText('V', x, y + 0.5);
    }

    // bridges
    g.strokeStyle = '#f6ecd8';
    g.lineWidth = 2.5;
    for (let a = -rc; a <= rc; a++)
      for (let b = -rc; b <= rc; b++)
        for (const [p0, p1] of this._bridges(ci + a, cj + b)) {
          const A = tx(...p0), B = tx(...p1);
          if (!onMap(A[0], A[1], 10)) continue;
          g.beginPath(); g.moveTo(A[0], A[1]); g.lineTo(B[0], B[1]); g.stroke();
        }

    // lighthouses: from the layout, so the big map shows ones not built yet
    // (a built one is drawn where it really stands, below: not twice, once from the layout and once built)
    const built = new Set();
    for (const d of cells) for (const l of d.lights) { const [lx, lz] = toGrid(l[0], l[1]); built.add(`${Math.floor(lx / S)},${Math.floor(lz / S)}`); }
    const lc = Math.ceil((o.range * EX) / S) + 1;
    for (let a = -lc; a <= lc; a++)
      for (let b = -lc; b <= lc; b++) {
        if (!lighthouseCell(ci + a, cj + b) || built.has(`${ci + a},${cj + b}`)) continue;
        const [x, y] = tx(...toWorld((ci + a + 0.5) * S, (cj + b + 0.5) * S));
        if (!onMap(x, y)) continue;
        g.fillStyle = '#fff3c8'; g.strokeStyle = '#8a3b2b'; g.lineWidth = 1.2;
        g.beginPath(); g.arc(x, y, o.big ? 4.5 : 3.2, 0, Math.PI * 2); g.fill(); g.stroke();
      }

    for (const d of cells)
      for (const l of d.lights) {
        const [x, y] = tx(...l);
        if (!onMap(x, y)) continue;
        g.fillStyle = '#fff3c8'; g.strokeStyle = '#8a3b2b'; g.lineWidth = 1.2;
        g.beginPath(); g.arc(x, y, o.big ? 4.5 : 3.2, 0, Math.PI * 2); g.fill(); g.stroke();
      }
    }
    if (o.layer === 'base') {
      if (labels) this._labels = this._collectLabels(gx, gz, ci, cj, rc, o.range * EX);
      g.restore();
      return;
    }

    // parking berths (blue P)
    const ps = o.big ? 11 : 9;
    for (const d of cells)
      for (const p of d.parkingW) {
        const [x, y] = tx(p.x, p.z);
        if (!onMap(x, y, 6)) continue;
        g.fillStyle = parkingDone && parkingDone.has(p.id) ? PAL.parkDone : PAL.park;
        g.fillRect(x - ps / 2, y - ps / 2, ps, ps);
        g.fillStyle = PAL === CVD && parkingDone && parkingDone.has(p.id) ? '#1d3f8f' : '#fff';
        g.font = `bold ${ps - 1}px sans-serif`;
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        g.fillText('P', x, y + 0.5);
      }

    // the way along the canals to the goal: a bright line with a dark edge, under the markers
    if (guide && guide.length > 1) {
      g.lineJoin = 'round'; g.lineCap = 'round';
      for (const [w, c] of [[o.big ? 7 : 5, 'rgba(20, 30, 40, 0.65)'], [o.big ? 3.5 : 2.6, '#ffd24a']]) {
        g.strokeStyle = c; g.lineWidth = w;
        g.beginPath();
        guide.forEach((p, i) => { const [x, y] = tx(p[0], p[1]); if (i) g.lineTo(x, y); else g.moveTo(x, y); });
        g.stroke();
      }
      g.lineCap = 'butt';
    }

    // activities: taxi passengers, destination, bottles, viewpoints
    for (const m of markers || []) {
      const [x, y] = tx(m.x, m.z);
      if (!onMap(x, y, m.kind === 'lionArea' ? m.r * k : 6)) continue;
      if (m.kind === 'town-board' || m.kind === 'town-stop') {
        // a town's job board (its colour; a lantern when open, grey when shut) or a stop on its job
        const r = m.kind === 'town-board' ? (o.big ? 7 : 5.5) : (o.big ? 5 : 4);
        g.fillStyle = m.open === false ? '#8a8378' : m.css; g.strokeStyle = 'rgba(30,22,16,0.85)'; g.lineWidth = 1.4;
        if (m.kind === 'town-board') { g.fillRect(x - r, y - r, r * 2, r * 2); g.strokeRect(x - r, y - r, r * 2, r * 2); g.fillStyle = m.open === false ? '#555' : '#fff3c8'; g.beginPath(); g.arc(x, y, r * 0.4, 0, Math.PI * 2); g.fill(); }
        else { g.beginPath(); g.moveTo(x, y - r); g.lineTo(x + r, y); g.lineTo(x, y + r); g.lineTo(x - r, y); g.closePath(); g.fill(); g.stroke(); }
        continue;
      }
      if (m.kind.startsWith('air-')) {
        // air jobs: a coloured disc with a symbol (a flare, H, a ring, a camera, a red cross)
        const col = { 'air-rescue': '#ff7a2a', 'air-taxi': '#4fc3ff', 'air-race': '#ffcf4a', 'air-photo': '#d98cff', 'air-hospital': '#f4f1ea' }[m.kind];
        const r = o.big ? 7 : 5.5;
        g.fillStyle = col; g.strokeStyle = 'rgba(30,22,16,0.85)'; g.lineWidth = 1.4;
        g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill(); g.stroke();
        g.strokeStyle = g.fillStyle = m.kind === 'air-hospital' ? '#d8282e' : '#1e1712'; g.lineWidth = 1.6;
        if (m.kind === 'air-taxi') { g.font = `bold ${Math.round(r * 1.3)}px sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('H', x, y + 0.5); }
        else if (m.kind === 'air-race') { g.beginPath(); g.arc(x, y, r * 0.5, 0, Math.PI * 2); g.stroke(); }
        else if (m.kind === 'air-photo') { g.fillRect(x - r * 0.55, y - r * 0.35, r * 1.1, r * 0.75); g.fillStyle = col; g.beginPath(); g.arc(x, y + 0.02 * r, r * 0.25, 0, Math.PI * 2); g.fill(); }
        else if (m.kind === 'air-hospital') { g.fillRect(x - r * 0.18, y - r * 0.6, r * 0.36, r * 1.2); g.fillRect(x - r * 0.6, y - r * 0.18, r * 1.2, r * 0.36); }
        else { g.beginPath(); g.moveTo(x, y - r * 0.6); g.lineTo(x + r * 0.35, y + r * 0.4); g.lineTo(x - r * 0.35, y + r * 0.4); g.closePath(); g.fill(); }
        continue;
      }
      if (m.kind === 'player') {
        // another player in a shared world: a bright dot with a pale ring, and on the big map their name
        const r = o.big ? 5.5 : 4;
        g.fillStyle = '#ffb347'; g.strokeStyle = '#fff6e0'; g.lineWidth = 1.6;
        g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill(); g.stroke();
        if (labels && m.label) {
          g.font = '600 12px Georgia, serif'; g.textAlign = 'center'; g.textBaseline = 'bottom';
          g.lineWidth = 3; g.strokeStyle = 'rgba(24, 17, 12, 0.8)'; g.strokeText(m.label, x, y - r - 2);
          g.fillStyle = '#ffe39a'; g.fillText(m.label, x, y - r - 2);
        }
        continue;
      }
      if (m.kind === 'ping') {
        // a spot a player's marked for everyone: a ring going out from it, and on the big map whose it is
        const r = o.big ? 5 : 3.6;
        g.save();
        g.globalAlpha = m.fade; g.strokeStyle = g.fillStyle = '#7fe0ff'; g.lineWidth = 2;
        g.beginPath(); g.arc(x, y, r * 0.7, 0, Math.PI * 2); g.fill();
        g.globalAlpha = m.fade * (1 - m.beat);
        g.beginPath(); g.arc(x, y, r * (0.7 + 2.6 * m.beat), 0, Math.PI * 2); g.stroke();
        g.globalAlpha = m.fade;
        if (labels) {
          g.font = '600 12px Georgia, serif'; g.textAlign = 'center'; g.textBaseline = 'top';
          g.lineWidth = 3; g.strokeStyle = 'rgba(24, 17, 12, 0.8)'; g.strokeText(m.label, x, y + r + 3); g.fillText(m.label, x, y + r + 3);
        }
        g.restore();
        continue;
      }
      if (m.kind === 'sonar') {
        // a sub's sonar echo: pale green, fading out (a ring for a boat, a scatter for fish, a diamond to salvage)
        if (!m.fade) continue;
        const r = o.big ? 5 : 3.6;
        g.save();
        g.globalAlpha = m.fade;
        g.strokeStyle = g.fillStyle = '#9ff7e0';
        g.lineWidth = 1.6;
        if (m.what === 'boat') { g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.stroke(); }
        else if (m.what === 'fish') for (const [a, b] of [[-1, 0], [1, -0.6], [0.4, 1], [-0.5, -1]]) { g.beginPath(); g.arc(x + a * r * 0.6, y + b * r * 0.6, 1.1, 0, Math.PI * 2); g.fill(); }
        else { g.beginPath(); g.moveTo(x, y - r); g.lineTo(x + r, y); g.lineTo(x, y + r); g.lineTo(x - r, y); g.closePath(); g.fill(); }
        g.restore();
        continue;
      }
      if (m.kind === 'bottle') {
        g.fillStyle = PAL.bottle;
        g.beginPath(); g.arc(x, y, 2.6, 0, Math.PI * 2); g.fill();
      } else if (m.kind === 'view') {
        g.strokeStyle = PAL.view; g.lineWidth = 2;
        g.beginPath(); g.arc(x, y, 4, 0, Math.PI * 2); g.stroke();
        g.fillStyle = PAL.view; g.beginPath(); g.arc(x, y, 1.4, 0, Math.PI * 2); g.fill();
      } else if (m.kind === 'carrier') {
        // your carrier, left behind while you fly its jet: a slate disc with its white flight deck
        g.fillStyle = '#56636c'; g.strokeStyle = '#f4f1ea'; g.lineWidth = 1.4;
        g.beginPath(); g.arc(x, y, 6, 0, Math.PI * 2); g.fill(); g.stroke();
        g.fillStyle = '#f4f1ea'; g.fillRect(x - 1.3, y - 4, 2.6, 8);
      } else if (m.kind === 'berth' || m.kind === 'helipad') {
        // a sea fortress's flight-line berths: a yellow-and-black square with a little white delta (the rocket plane) or
        // an H (the helicopter)
        g.fillStyle = '#d8b23a'; g.strokeStyle = '#2a2420'; g.lineWidth = 1.4;
        g.fillRect(x - 5, y - 5, 10, 10); g.strokeRect(x - 5, y - 5, 10, 10);
        if (m.kind === 'helipad') { g.fillStyle = '#2a2420'; g.fillRect(x - 3, y - 3.2, 1.6, 6.4); g.fillRect(x + 1.4, y - 3.2, 1.6, 6.4); g.fillRect(x - 2, y - 0.8, 4, 1.6); continue; }
        g.fillStyle = '#f4f1ea'; g.beginPath(); g.moveTo(x, y - 3.6); g.lineTo(x + 3, y + 3); g.lineTo(x - 3, y + 3); g.closePath(); g.fill(); g.stroke();
      } else if (m.kind === 'play') {
        // something to do at a place: a gold ring, as it is on the water, with a star in it
        g.fillStyle = 'rgba(58,26,18,0.75)'; g.strokeStyle = '#ffb52e'; g.lineWidth = 1.8;
        g.beginPath(); g.arc(x, y, 5.6, 0, Math.PI * 2); g.fill(); g.stroke();
        g.fillStyle = '#ffd98a'; g.beginPath();
        for (let k = 0; k < 10; k++) { const a = (k * Math.PI) / 5 - Math.PI / 2, r = k % 2 ? 1.5 : 3.6; g.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r); }
        g.fill();
      } else if (m.kind === 'ore') {
        // a berth at an ore dock: a rust-red square with a heap in it
        g.fillStyle = '#f4f1ea'; g.strokeStyle = '#3a1a12'; g.lineWidth = 1.4;
        g.fillRect(x - 5, y - 5, 10, 10); g.strokeRect(x - 5, y - 5, 10, 10);
        g.fillStyle = '#8c4530'; g.beginPath(); g.moveTo(x - 4, y + 3.4); g.lineTo(x, y - 3); g.lineTo(x + 4, y + 3.4); g.closePath(); g.fill();
      } else if (m.kind === 'fruit') {
        // a fruit stand: a little striped awning
        g.fillStyle = '#f4f1ea'; g.strokeStyle = '#3a1a14'; g.lineWidth = 1.2;
        g.fillRect(x - 4, y - 3, 8, 6); g.strokeRect(x - 4, y - 3, 8, 6);
        g.fillStyle = '#c8282e'; g.fillRect(x - 4, y - 3, 2.6, 6); g.fillRect(x + 1.4, y - 3, 2.6, 6);
      } else if (m.kind === 'dock') {
        // a crate: cargo to pick up for delivery
        g.fillStyle = '#b07a3e'; g.strokeStyle = '#3a2412'; g.lineWidth = 1.2;
        g.fillRect(x - 3.5, y - 3.5, 7, 7); g.strokeRect(x - 3.5, y - 3.5, 7, 7);
        g.beginPath(); g.moveTo(x - 3.5, y); g.lineTo(x + 3.5, y); g.stroke();
      } else if (m.kind === 'ferry') {
        // someone stranded on a flooded campo: a ring and a dot
        g.strokeStyle = PAL.ferry; g.lineWidth = 2;
        g.beginPath(); g.arc(x, y, 4.6, 0, Math.PI * 2); g.stroke();
        g.fillStyle = PAL.ferry; g.beginPath(); g.arc(x, y, 2, 0, Math.PI * 2); g.fill();
      } else if (m.kind === 'debris') {
        // floating junk for the garbage barge's crane
        g.fillStyle = '#8a6a44'; g.strokeStyle = '#2a1c10'; g.lineWidth = 1;
        g.fillRect(x - 2.6, y - 2.6, 5.2, 5.2); g.strokeRect(x - 2.6, y - 2.6, 5.2, 5.2);
      } else if (m.kind === 'lionArea') {
        // a clue: a dashed gold circle the lion is somewhere in
        const r = Math.max(8, m.r * k);
        g.setLineDash([5, 4]); g.strokeStyle = m.gold ? '#e6edf7' : '#e0b45a'; g.lineWidth = 2;
        g.fillStyle = 'rgba(230, 180, 80, 0.12)';
        g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill(); g.stroke(); g.setLineDash([]);
      } else if (m.kind === 'lionQuay') {
        // the Lion Quay: a white horseshoe on a crimson disc
        g.fillStyle = '#8e1c22'; g.strokeStyle = '#e0b45a'; g.lineWidth = 1.4;
        g.beginPath(); g.arc(x, y, 6.4, 0, Math.PI * 2); g.fill(); g.stroke();
        g.strokeStyle = '#fff6e4'; g.lineWidth = 2;
        g.beginPath(); g.arc(x, y, 3, Math.PI * 0.8, Math.PI * 2.2); g.stroke();
      } else if (m.kind === 'lion') {
        // a chart: a gold pin with the lion's face
        g.fillStyle = m.gold ? '#e6edf7' : '#d8a23c'; g.strokeStyle = '#3a2408'; g.lineWidth = 1.5;
        g.beginPath(); g.arc(x, y - 5, 5, Math.PI * 0.85, Math.PI * 2.15); g.lineTo(x, y + 3); g.closePath(); g.fill(); g.stroke();
        g.fillStyle = '#3a2408'; g.beginPath(); g.arc(x, y - 5, 1.8, 0, Math.PI * 2); g.fill();
      } else if (m.kind === 'taxi') {
        g.fillStyle = PAL.taxi; g.strokeStyle = '#1c1c1c'; g.lineWidth = 1.2;
        g.beginPath(); g.arc(x, y, 4.2, 0, Math.PI * 2); g.fill(); g.stroke();
      }
    }
    // taxi destination: diamond, pinned to the rim when off the map
    for (const m of markers || []) {
      if (m.kind !== 'dest' && m.kind !== 'fire' && m.kind !== 'lionArrow' && m.kind !== 'carrier') continue;
      let [x, y] = tx(m.x, m.z);
      const dx = x - R, dy = y - R, l = Math.hypot(dx, dy);
      const lim = o.round ? R - 8 : (R - 8) / Math.max(Math.abs(dx), Math.abs(dy), 1e-6) * l;
      if (l > lim) { x = R + (dx / l) * lim; y = R + (dy / l) * lim; }
      if (m.kind === 'lionArrow' || m.kind === 'carrier') {
        // nine lions found: a gold arrowhead on the rim, toward the nearest one left; and flying a plane, a smaller
        // slate one toward the carrier you left (only that: the arrow up top is for what you're following)
        if (l <= lim) continue; // on the map already: its glint (or the carrier's own mark) is enough
        const ship = m.kind === 'carrier', ux = dx / l, uy = dy / l, s = ship ? 0.8 : 1;
        g.fillStyle = ship ? '#56636c' : m.gold ? '#e6edf7' : '#e0a838'; g.strokeStyle = ship ? '#f4f1ea' : '#3a2408'; g.lineWidth = 1.4;
        g.beginPath(); g.moveTo(x + ux * 6 * s, y + uy * 6 * s); g.lineTo(x - (ux * 4 + uy * 5) * s, y - (uy * 4 - ux * 5) * s); g.lineTo(x - (ux * 4 - uy * 5) * s, y - (uy * 4 + ux * 5) * s); g.closePath(); g.fill(); g.stroke();
        continue;
      }
      if (m.kind === 'fire') {
        // a fire for the fireboat: a pulsing red flame, pinned to the rim when far
        const pulse = 1 + 0.15 * Math.sin(performance.now() / 160);
        g.fillStyle = '#ff5a1f'; g.strokeStyle = '#3a0c04'; g.lineWidth = 1.5;
        g.beginPath(); g.moveTo(x, y - 8 * pulse); g.quadraticCurveTo(x + 6 * pulse, y, x, y + 5); g.quadraticCurveTo(x - 6 * pulse, y, x, y - 8 * pulse); g.fill(); g.stroke();
        g.fillStyle = '#ffd04a'; g.beginPath(); g.arc(x, y + 1, 2, 0, Math.PI * 2); g.fill();
        continue;
      }
      g.fillStyle = PAL.taxi; g.strokeStyle = '#1c1c1c'; g.lineWidth = 1.5;
      g.beginPath(); g.moveTo(x, y - 7); g.lineTo(x + 6, y); g.lineTo(x, y + 7); g.lineTo(x - 6, y); g.closePath(); g.fill(); g.stroke();
    }

    // trial route + gates
    if (gates && gates.length) {
      g.setLineDash([4, 4]);
      g.strokeStyle = PAL.route;
      g.lineWidth = 2;
      g.beginPath();
      let [px, py] = [R, R];
      g.moveTo(px, py);
      for (const gt of gates.slice(0, 8)) {
        [px, py] = tx(gt.x, gt.z);
        g.lineTo(px, py);
      }
      g.stroke();
      g.setLineDash([]);
      gates.slice(0, 8).forEach((gt, i) => {
        const [x, y] = tx(gt.x, gt.z);
        g.fillStyle = i === 0 ? '#ff7a2a' : gt.finish ? '#ffffff' : 'rgba(255,220,180,0.85)';
        g.beginPath(); g.arc(x, y, i === 0 ? 5 : 3.2, 0, Math.PI * 2); g.fill();
      });
    }

    // traffic (police on your tail are drawn last, flashing)
    for (const b of traffic.boats) {
      if (b.chase) continue;
      const [x, y] = tx(b.x, b.z);
      if (!onMap(x, y)) continue;
      g.fillStyle = b.type === 'vaporetto' ? '#f2c14e' : b.type === 'police' ? '#6fb4ff' : b.type === 'gondola' ? '#1c1c1c' : '#ffffff';
      g.beginPath(); g.arc(x, y, b.type === 'vaporetto' || b.type === 'barge' || b.type === 'garbage' ? 3.5 : b.type === 'cruise' ? 5 : 2.2, 0, Math.PI * 2); g.fill();
    }

    if (o.big) {
      // every boat about, to scale (at least a speck), the big ships outlined; then whatever's flying
      for (const b of traffic.boats) {
        if (b.chase) continue;
        const [x, y] = tx(b.x, b.z);
        if (!onMap(x, y, 20)) continue;
        const L = Math.max(4, b.L * k), Bm = Math.max(2, (b.spec?.beam || b.L / 4) * k);
        g.save(); g.translate(x, y); g.rotate(-(b.heading - h)); // (nose up the screen at heading 0, as the player's arrow)
        g.fillStyle = b.L > 40 ? '#f4efe4' : '#e9dcc4'; g.strokeStyle = 'rgba(30,22,16,0.75)'; g.lineWidth = b.L > 40 ? 1.4 : 1;
        g.beginPath(); g.moveTo(0, -L / 2); g.lineTo(Bm / 2, -L / 2 + Bm * 0.6); g.lineTo(Bm / 2, L / 2); g.lineTo(-Bm / 2, L / 2); g.lineTo(-Bm / 2, -L / 2 + Bm * 0.6); g.closePath();
        g.fill(); g.stroke(); g.restore();
      }
      for (const f of fliers || []) {
        const [x, y] = tx(f.x, f.z);
        if (!onMap(x, y, 10)) continue;
        g.save(); g.translate(x, y); g.rotate(-(f.heading - h));
        g.fillStyle = f.kind === 'heli' ? '#ffd9b0' : '#fbf3e6'; g.strokeStyle = 'rgba(30,22,16,0.8)'; g.lineWidth = 1;
        if (f.kind === 'heli') { g.beginPath(); g.arc(0, 0, 3, 0, Math.PI * 2); g.fill(); g.stroke(); g.beginPath(); g.moveTo(-6, 0); g.lineTo(6, 0); g.moveTo(0, -6); g.lineTo(0, 6); g.stroke(); }
        else { g.beginPath(); g.moveTo(0, -6); g.lineTo(1.4, -1); g.lineTo(7, 0.5); g.lineTo(1.4, 1.6); g.lineTo(1, 4.5); g.lineTo(3, 6); g.lineTo(-3, 6); g.lineTo(-1, 4.5); g.lineTo(-1.4, 1.6); g.lineTo(-7, 0.5); g.lineTo(-1.4, -1); g.closePath(); g.fill(); g.stroke(); }
        g.restore();
      }
      // place names, biggest first, skipping any that would overlap one already written
      if (labels && this._labels) {
        const placed = [];
        g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round';
        for (const lb of this._labels) {
          if (o.range > lb.maxRange || o.range < (lb.minRange || 0)) continue;
          const [x, y] = tx(lb.x, lb.z);
          if (!onMap(x, y, 40)) continue;
          g.font = lb.font;
          const w = g.measureText(lb.text).width, hh = lb.size + 4;
          const r = [x - w / 2 - 3, y - hh / 2, x + w / 2 + 3, y + hh / 2 + (lb.sub ? lb.size : 0)];
          if (placed.some((q) => r[0] < q[2] && r[2] > q[0] && r[1] < q[3] && r[3] > q[1])) continue;
          placed.push(r);
          g.strokeStyle = 'rgba(30,22,16,0.7)'; g.lineWidth = 3.2; g.fillStyle = lb.color;
          g.strokeText(lb.text, x, y); g.fillText(lb.text, x, y);
          if (lb.sub) { g.font = `italic ${Math.round(lb.size * 0.72)}px Georgia, serif`; g.lineWidth = 2.6; g.fillStyle = 'rgba(251,243,230,0.85)'; g.strokeText(lb.sub, x, y + lb.size * 0.95); g.fillText(lb.sub, x, y + lb.size * 0.95); }
        }
      }
    }
    // your map pin: a red drop with a white dot; on the round minimap, pinned to the rim when off it
    if (pin) {
      let [x, y] = tx(pin.x, pin.z), off = false;
      if (!onMap(x, y, -8)) {
        off = true;
        if (o.round) { const a = Math.atan2(y - R, x - R); x = R + Math.cos(a) * (R - 9); y = R + Math.sin(a) * (R - 9); }
        else { x = Math.max(9, Math.min(W - 9, x)); y = Math.max(16, Math.min(W - 9, y)); }
      }
      const s = (o.big ? 1.25 : 0.9) * (off ? 0.8 : 1);
      g.save(); g.translate(x, y); g.scale(s, s);
      g.fillStyle = '#d9412f'; g.strokeStyle = '#fbf3e6'; g.lineWidth = 1.6;
      g.beginPath(); g.moveTo(0, 0); g.bezierCurveTo(-3, -5, -7, -8, -7, -12.5); g.arc(0, -12.5, 7, Math.PI, 0); g.bezierCurveTo(7, -8, 3, -5, 0, 0); g.closePath();
      g.fill(); g.stroke();
      g.fillStyle = '#fbf3e6'; g.beginPath(); g.arc(0, -12.5, 2.6, 0, Math.PI * 2); g.fill();
      g.restore();
    }

    // the police chasing you: flashing red and blue, pinned to the rim when off the map
    const now = performance.now() / 1000;
    for (const b of traffic.boats) {
      if (!b.chase) continue;
      let [x, y] = tx(b.x, b.z);
      if (!onMap(x, y, -6)) {
        if (o.round) { const a = Math.atan2(y - R, x - R); x = R + Math.cos(a) * (R - 7); y = R + Math.sin(a) * (R - 7); }
        else { x = Math.max(7, Math.min(W - 7, x)); y = Math.max(7, Math.min(W - 7, y)); }
      }
      const ph = (now * 3 + (b.x * 0.013 % 1)) % 1, red = ph < 0.5;
      const pulse = 1 + 0.6 * Math.sin(now * Math.PI * 6);
      if (PAL === CVD) {
        // colour-blind: a flashing white ring round a black dot (shape and flash, not hue)
        g.strokeStyle = red ? '#ffffff' : 'rgba(255,255,255,0.35)'; g.lineWidth = 2.2;
        g.beginPath(); g.arc(x, y, 5.5 * pulse, 0, Math.PI * 2); g.stroke();
        g.fillStyle = '#111'; g.beginPath(); g.arc(x, y, 3.2, 0, Math.PI * 2); g.fill();
        g.strokeStyle = '#fff'; g.lineWidth = 1; g.stroke();
        continue;
      }
      g.fillStyle = red ? 'rgba(255,60,60,0.35)' : 'rgba(70,140,255,0.35)';
      g.beginPath(); g.arc(x, y, 6.5 * pulse, 0, Math.PI * 2); g.fill();
      g.fillStyle = red ? '#ff3b3b' : '#3d8bff';
      g.beginPath(); g.arc(x, y, 3.4, 0, Math.PI * 2); g.fill();
      g.strokeStyle = '#ffffff'; g.lineWidth = 1;
      g.stroke();
    }

    g.restore();

    // scale bar on the big map
    if (o.big) {
      const nice = [50, 100, 200, 500, 1000, 2000, 5000, 10000, 20000];
      const m = nice.find((v) => v * k > W * 0.12) || 20000;
      const L = m * k, x0 = 16, y0 = W - 18;
      g.fillStyle = 'rgba(30,22,16,0.55)';
      g.fillRect(x0 - 8, y0 - 20, L + 16, 30);
      g.strokeStyle = '#fbf3e6'; g.lineWidth = 2;
      g.beginPath(); g.moveTo(x0, y0 - 4); g.lineTo(x0, y0); g.lineTo(x0 + L, y0); g.lineTo(x0 + L, y0 - 4); g.stroke();
      g.fillStyle = '#fbf3e6'; g.font = '11px sans-serif'; g.textAlign = 'left'; g.textBaseline = 'alphabetic';
      g.fillText(m >= 1000 ? `${m / 1000} km` : `${m} m`, x0, y0 - 7);
      compassRose(g, 46, 46, 34);
    }

    // player arrow (turns with the boat on the north-up map)
    g.save();
    g.translate(R, R);
    if (!o.headingUp) g.rotate(-player.heading);
    const as = o.big ? 1.4 : 1;
    g.fillStyle = '#c8603f';
    g.strokeStyle = '#fbf3e6';
    g.lineWidth = 1.5;
    g.beginPath();
    g.moveTo(0, -8 * as); g.lineTo(5.5 * as, 6 * as); g.lineTo(0, 3 * as); g.lineTo(-5.5 * as, 6 * as);
    g.closePath();
    g.fill();
    g.stroke();
    g.restore();
    if (!o.round) return;

    // rim
    g.strokeStyle = 'rgba(251,243,230,0.7)';
    g.lineWidth = 2;
    g.beginPath(); g.arc(R, R, R - 1, 0, Math.PI * 2); g.stroke();

    // north: an arrow with an N on it, going round the rim as you turn (further in at the foot of the map, where the
    // coordinates lie over it)
    const cos = Math.cos(h), foot = W * 0.73 - R, r = Math.min(R - 17, cos < 0 ? foot / -cos : Infinity);
    g.save();
    g.translate(R + Math.sin(h) * r, R - cos * r);
    g.save();
    g.rotate(h);
    g.fillStyle = '#2a2018'; g.strokeStyle = '#f2c14e'; g.lineWidth = 1.5; g.lineJoin = 'round'; // (dark and gold: the red arrow is you)
    g.beginPath(); g.moveTo(0, -16); g.lineTo(7, -6); g.arc(0, 0, 9, -0.7, Math.PI + 0.7); g.lineTo(-7, -6); g.closePath();
    g.fill(); g.stroke();
    g.restore();
    // (the letter stays upright)
    g.fillStyle = '#fff8ea'; g.font = 'bold 11px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText('N', 0, 0.5);
    g.restore();
  }
}
