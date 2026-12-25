// The fireboat: a stout red launch with two brass water cannons (monitors) on
// the cabin roof. E turns the cannons on and off; they swing onto a fire on
// the quay when one's in reach, and otherwise throw a long arc ahead (and
// soak whoever's in the way). Fires break out while you're aboard: see
// missions/fires.js.
import { hull } from './models.js';
import { col } from '../world/meshbuilder.js';
import { hitAhead } from './seaplane.js';
import { TIDE } from '../environment/tide.js';
import { sdfWorld } from '../world/layout.js';

const L = 11;
const REACH = 46; // m: how far the cannons throw
export const NOZZLE = [0, 3.1, 1.6]; // the forward monitor (model space)
export const AFT = [0, 3.05, -2.75]; // the aft monitor, pointing astern

export function modelFireboat(b) {
  const red = col('#b3221c'), white = col('#efece4'), brass = col('#c49a3c'), dark = col('#1f2326'), glass = col('#1d2328');
  const sec = hull(b, {
    L, stations: 16,
    w: (t) => (t < 0.55 ? 1.35 + 0.08 * t : 1.43 * Math.sqrt(Math.max(0, 1 - ((t - 0.55) / 0.45) ** 2))),
    h: (t) => 1.0 + 0.3 * Math.max(0, (t - 0.55) / 0.45) ** 2,
    k: (t) => -0.5 + 0.65 * Math.max(0, (t - 0.72) / 0.28) ** 2,
    stripeH: 0.2,
    colors: {
      bottom: col('#2a2220'), side: red, stripe: white,
      rim: dark, inner: col('#d8d2c6'), floor: col('#6a6a66'), transom: red,
    },
  });
  // a working deck the length of the boat, just below the gunwale (the hull's
  // own floor is down at the keel: from above you'd see into the bilge)
  const DECKY = 0.75, deckC = col('#5f615e');
  for (let i = 0; i < 18; i++) {
    const a = sec(i / 18), c = sec((i + 1) / 18);
    const wa = Math.max(0, a.w - 0.06), wc = Math.max(0, c.w - 0.06);
    b.quad([-wa, DECKY, a.z], [wa, DECKY, a.z], [wc, DECKY, c.z], [-wc, DECKY, c.z], deckC, [0, 1, 0]);
  }
  // white wheelhouse with a red roof
  b.box(-1.15, 0.7, -2.4, 1.15, 1.75, 1.2, white);
  b.box(-1.16, 1.75, -2.2, 1.16, 2.2, 1.05, glass);
  b.box(-1.2, 2.2, -2.5, 1.2, 2.35, 1.3, red);
  // the roof monitors: a turret, a barrel and a nozzle (forward, pointing ahead;
  // and a second aft, pointing astern)
  for (const [z, s, dir] of [[NOZZLE[2] - 0.6, 1, 1], [AFT[2] + 0.75, 0.8, -1]]) {
    b.cyl(0, z, 2.35, 2.75, 0.28 * s, 0.24 * s, 10, brass);
    b.rod([0, 2.75, z], [0, 3.05, z + dir * 0.9 * s], 0.11 * s, brass);
    b.cyl(0, z + dir * 0.95 * s, 3.0, 3.12, 0.08 * s, 0.06 * s, 8, dark);
  }
  // a ladder mast with a blue lamp, and hose reels on deck
  b.rod([0, 2.35, -1.2], [0, 5.2, -1.2], 0.07, white);
  for (let y = 2.7; y < 5; y += 0.45) b.box(-0.22, y, -1.24, 0.22, y + 0.05, -1.16, white);
  b.box(-0.12, 5.2, -1.32, 0.12, 5.45, -1.08, col('#2f6bff'));
  for (const sg of [-1, 1]) {
    b.cyl(sg * 0.75, -3.6, DECKY, DECKY + 0.55, 0.32, 0.32, 10, red); // hose reels, standing on the deck
    b.cyl(sg * 0.75, -3.6, DECKY + 0.55, DECKY + 0.59, 0.1, 0.1, 6, brass);
  }
  // a big number on the bow
  const bow = sec(0.8);
  for (const sg of [-1, 1]) b.quad([sg * (bow.w + 0.01), bow.h - 0.55, bow.z - 0.6], [sg * (bow.w + 0.01), bow.h - 0.55, bow.z + 0.4], [sg * (bow.w + 0.01), bow.h - 0.2, bow.z + 0.4], [sg * (bow.w + 0.01), bow.h - 0.2, bow.z - 0.6], white, [sg, 0, 0]);
  return {
    sternZ: -L / 2, gunwale: sec(0).h, noOutboard: true, standing: true, hideDriver: true,
    plate: [0, 0.6, -L / 2 - 0.03, 1.9], flag: [-1.05, 1.0, -5.0],
    driver: [0.4, 0.75, 0], passenger: [-0.5, 0.75, -3], eye: [0.55, 2.0, 1.3], // in the wheelhouse's windscreen, under the forward monitor
    lights: [[-1.0, 2.55, 1.15], [1.0, 2.55, 1.15], [0.3, 5.55, -1.2], [-0.3, 5.55, -1.2]], // roof corners and mast head
  };
}

/** the fireboat's own behaviour (see abilities.js) */
export class Fireboat {
  constructor(g) {
    this.g = g;
    this.on = false;
    this.acc = 0;
    // the two monitors: bearing relative to the way each faces (bow, stern)
    this.jets = [{ at: NOZZLE, face: 0, aim: 0, acc: 0 }, { at: AFT, face: Math.PI, aim: 0, acc: 0 }];
    g.fires.enable(true);
  }

  trigger() {
    this.on = !this.on;
    this.g.audio.waterJet(this.on ? 1 : 0);
    // blue lights flashing while the water's on
    if (this.on) this.g.abilities.beaconsOn(this.g.player);
    else this.g.abilities.beaconsOff();
    if (this.on) this.g.ui.toast(this.g.fires.fire ? 'Cannons on: get within 45 m and they swing onto the fire' : 'Cannons on', 2200);
  }

  update(dt, p) {
    if (!this.on) { this.splashes = null; return; }
    let doused = false;
    // the splashes: each lands where (and when) the water it marks comes down
    this.t = (this.t || 0) + dt;
    const q = this.splashes || (this.splashes = []);
    while (q.length && q[0].at <= this.t) { const s = q.shift(); this.g.spray.burst(s.x, s.z, 0, 0, 1.2); }
    for (const j of this.jets) doused = this._jet(dt, p, j) || doused;
    if (doused) this.g.fires.douse(dt);
  }

  // one monitor's jet: onto a fire in its reach, else out the way it faces
  // (the bow one nudged by the helm); true if it's on the fire
  _jet(dt, p, j) {
    const g = this.g;
    const bx = Math.sin(p.heading), bz = Math.cos(p.heading);
    const fx = j.face ? -bx : bx, fz = j.face ? -bz : bz, rx = fz, rz = -fx;
    const sc = p.spec.scale || 1;
    const nx = p.x + bx * j.at[2] * sc, nz = p.z + bz * j.at[2] * sc, ny = j.at[1] * sc + (p.heave || 0);
    const f = g.fires.fire;
    let tx, tz, ty = 0.2, onFire = false;
    if (f && !f.out) {
      const dx = f.x - nx, dz = f.z - nz, d = Math.hypot(dx, dz);
      const rel = Math.atan2(dx * fz - dz * fx, dx * fx + dz * fz);
      if (d < REACH && Math.abs(rel) < 2.2) { onFire = true; tx = f.x; tz = f.z; ty = f.y; }
    }
    const want = onFire ? Math.atan2((tx - nx) * rx + (tz - nz) * rz, (tx - nx) * fx + (tz - nz) * fz) : (j.face ? p.steer : -p.steer) * 0.35;
    j.aim += (want - j.aim) * Math.min(1, dt * 3);
    const D = onFire ? Math.hypot(tx - nx, tz - nz) : j.face ? 24 : 30;
    const ax = fx * Math.cos(j.aim) + rx * Math.sin(j.aim), az = fz * Math.cos(j.aim) + rz * Math.sin(j.aim);
    if (!onFire) { tx = nx + ax * D; tz = nz + az * D; }
    // a ballistic jet (the spray particles' drag is allowed for: see spray.js)
    const T = 0.6 + D / 38, drag = 0.6;
    const vh = (D * drag) / (1 - Math.exp(-drag * T)), vy = (ty - ny + 0.5 * 9.8 * T * T) / T;
    // the water stops at the first thing in its way (a wall, a bridge, a big ship): it dies there and splashes
    // back, and a fire behind a building isn't reached
    const hit = this._blocked(j, [nx, ny, nz], ax * vh + p.vx, vy, az * vh + p.vz, T, drag, onFire ? f : null);
    j.acc += dt * (j.face ? 70 : 90);
    while (j.acc >= 1) {
      j.acc -= 1;
      const jt = 0.04;
      g.spray.spawn(nx, ny, nz,
        ax * vh * (1 + (Math.random() - 0.5) * jt) + p.vx, vy * (1 + (Math.random() - 0.5) * jt), az * vh * (1 + (Math.random() - 0.5) * jt) + p.vz,
        hit ? hit.t : T + 0.25, 0.45 + Math.random() * 0.4);
    }
    if (hit) {
      j.splash = (j.splash || 0) + dt * 40;
      for (; j.splash >= 1; j.splash -= 1) {
        const s = 1 + Math.random() * 2.5;
        g.spray.spawn(hit.x - hit.dx * 0.3, hit.y, hit.z - hit.dz * 0.3,
          -hit.dx * s + (Math.random() - 0.5) * 3, Math.random() * 2.5, -hit.dz * s + (Math.random() - 0.5) * 3,
          0.5 + Math.random() * 0.5, 0.35 + Math.random() * 0.4);
      }
      return false;
    }
    if (!onFire) {
      // soak whoever's where it comes down
      for (const b of g.traffic.boats) if (Math.hypot(b.x - tx, b.z - tz) < b.spec.L * 0.5 + 2) b.rock = Math.max(b.rock || 0, 0.8);
      if (Math.random() < dt * 4) {
        // the water leaving now lands T s from now, carried on by the boat's own way too
        const carry = (1 - Math.exp(-drag * T)) / drag;
        const q = this.splashes || (this.splashes = []);
        q.push({ x: tx + p.vx * carry, z: tz + p.vz * carry, at: (this.t || 0) + T });
      }
    }
    return onFire;
  }

  // where (and when) a jet leaving `from` at (vx, vy, vz) first meets the world's meshes or a big ship: the arc
  // in six short straight pieces, each a ray (seaplane.js). The city's meshes are big (no BVH), so each frame
  // retests just one piece in turn (all six every 0.1 s), and a piece far out over open water with no big ship
  // near isn't tested at all. Water reaching the fire (`fire`: anywhere on the patch of front its flames cover)
  // isn't blocked by the wall it's burning on. null: the way is clear
  _blocked(j, from, vx, vy, vz, T, drag, fire) {
    const N = 6, segs = j.segs || (j.segs = new Array(N).fill(null)), g = this.g;
    const at = (t) => {
      const h = (1 - Math.exp(-drag * t)) / drag;
      return [from[0] + vx * h, TIDE.h + from[1] + vy * t - 4.9 * t * t, from[2] + vz * h]; // (world y: the spray rides on the tide)
    };
    const k = j.next = ((j.next ?? -1) + 1) % N;
    const a = at((T * k) / N), b = at((T * (k + 1)) / N);
    const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2], len = Math.hypot(dx, dy, dz);
    const mx = (a[0] + b[0]) / 2, mz = (a[2] + b[2]) / 2, room = len / 2 + 20; // (20: no bridge or quay that far out)
    const open = Math.min(sdfWorld(a[0], a[2]), sdfWorld(mx, mz), sdfWorld(b[0], b[2])) > room
      && !g.traffic.boats.some((s) => s.L >= 25 && Math.hypot(s.x - mx, s.z - mz) < room + s.L);
    const h = !open && len > 1e-3 && hitAhead(g.world, a[0], a[1], a[2], dx, dy, dz, len, g.traffic);
    // (the flames spread 3.5 m either way along the front and up to 8.5 m: see missions/fires.js)
    const ox = h && fire ? h.point.x - fire.x : 0, oz = h && fire ? h.point.z - fire.z : 0;
    const reachesFire = h && fire && Math.abs(ox * fire.tx + oz * fire.tz) < 5 && Math.abs(ox * fire.nx + oz * fire.nz) < 4 && h.point.y - TIDE.h < 11;
    const hl = Math.hypot(dx, dz) || 1;
    segs[k] = h && !reachesFire ? { t: (T * (k + h.distance / len)) / N, x: h.point.x, y: h.point.y - TIDE.h, z: h.point.z, dx: dx / hl, dz: dz / hl } : null;
    return segs.find((s) => s) || null;
  }

  dispose() {
    this.g.audio.waterJet(0);
    this.g.abilities.beaconsOff();
    this.g.fires.enable(false);
  }
}
