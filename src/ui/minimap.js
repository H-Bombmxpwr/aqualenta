// Heading-up minimap drawn on a 2D canvas: land blocks (from the layout, so it
// also shows streets not yet built in 3D), bridges, traffic, trial gates and
// the route ahead, with the player arrow fixed in the centre.
import { S, slab, toGrid, toWorld } from '../world/layout.js';
import { islandsNear, shoreRadius } from '../world/islandLayout.js';

const RANGE = 180; // metres from centre to edge
const SUB = 4; // subdivisions per slab edge so curves follow the warp

export class Minimap {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.cache = new Map(); // cell key -> world-space polygon (or null for water)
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
  }

  setVisible(v) {
    this.visible = v;
    this.canvas.style.display = v ? 'block' : 'none';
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
    if (this.cache.size > 4000) this.cache.clear();
    this.cache.set(k, poly);
    return poly;
  }

  draw({ player, traffic, world, gates, parkingDone, markers }) {
    if (!this.visible) return;
    const g = this.ctx, W = this.size, R = W / 2;
    const k = R / RANGE;
    const sh = Math.sin(player.heading), ch = Math.cos(player.heading);
    // world -> map (heading up; the boat's local +x, its left, is screen-left)
    const tx = (x, z) => {
      const dx = x - player.x, dz = z - player.z;
      const fwd = dx * sh + dz * ch, left = dx * ch - dz * sh;
      return [R - left * k, R - fwd * k];
    };

    g.save();
    g.clearRect(0, 0, W, W);
    g.beginPath();
    g.arc(R, R, R - 1, 0, Math.PI * 2);
    g.clip();
    g.fillStyle = '#3d6f78';
    g.fillRect(0, 0, W, W);

    // land blocks
    const [gx, gz] = toGrid(player.x, player.z);
    const ci = Math.floor(gx / S), cj = Math.floor(gz / S);
    const rc = Math.ceil(RANGE / S) + 1;
    g.fillStyle = '#e3c79f';
    g.strokeStyle = 'rgba(120,80,50,0.45)';
    g.lineWidth = 1;
    for (let a = -rc; a <= rc; a++)
      for (let b = -rc; b <= rc; b++) {
        const poly = this._poly(ci + a, cj + b);
        if (!poly) continue;
        g.beginPath();
        poly.forEach(([x, z], i) => {
          const [px, py] = tx(x, z);
          if (i) g.lineTo(px, py); else g.moveTo(px, py);
        });
        g.closePath();
        g.fill();
        g.stroke();
      }

    // islands
    g.fillStyle = '#b8c47f';
    g.strokeStyle = 'rgba(90,100,50,0.6)';
    for (const isl of islandsNear(gx, gz, 2)) {
      let poly = this.cache.get(`isl${isl.id}`);
      if (!poly) {
        poly = [];
        for (let k = 0; k < 28; k++) {
          const th = (k / 28) * Math.PI * 2, r = shoreRadius(isl, th);
          poly.push(toWorld(isl.cx + Math.cos(th) * r, isl.cz + Math.sin(th) * r));
        }
        this.cache.set(`isl${isl.id}`, poly);
      }
      g.beginPath();
      poly.forEach(([x, z], i) => {
        const [px, py] = tx(x, z);
        if (i) g.lineTo(px, py); else g.moveTo(px, py);
      });
      g.closePath();
      g.fill();
      g.stroke();
    }

    // bridges
    g.strokeStyle = '#f6ecd8';
    g.lineWidth = 2.5;
    world.near(player.x, player.z, rc, (d) => {
      for (const br of d.bridges) {
        const p0 = br.axis === 0 ? [br.line - br.hs, br.along] : [br.along, br.line - br.hs];
        const p1 = br.axis === 0 ? [br.line + br.hs, br.along] : [br.along, br.line + br.hs];
        const a = tx(...toWorld(...p0)), b = tx(...toWorld(...p1));
        g.beginPath(); g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]); g.stroke();
      }
    });

    // parking berths (blue P) and lighthouses
    world.near(player.x, player.z, rc, (d) => {
      for (const p of d.parkingW || []) {
        const [x, y] = tx(p.x, p.z);
        g.fillStyle = parkingDone && parkingDone.has(p.id) ? 'rgba(125,255,154,0.9)' : '#2f6fb3';
        g.fillRect(x - 4.5, y - 4.5, 9, 9);
        g.fillStyle = '#fff';
        g.font = 'bold 8px sans-serif';
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        g.fillText('P', x, y + 0.5);
      }
      for (const l of d.lights || []) {
        const [x, y] = tx(...toWorld(l.g[0], l.g[1]));
        g.fillStyle = '#fff3c8';
        g.beginPath(); g.arc(x, y, 3, 0, Math.PI * 2); g.fill();
      }
    });

    // activities: taxi passengers, destination, bottles, viewpoints
    for (const m of markers || []) {
      const [x, y] = tx(m.x, m.z);
      if (Math.hypot(x - R, y - R) > R + 6) continue;
      if (m.kind === 'bottle') {
        g.fillStyle = '#7fe3a0';
        g.beginPath(); g.arc(x, y, 2.6, 0, Math.PI * 2); g.fill();
      } else if (m.kind === 'view') {
        g.strokeStyle = '#ff9a55'; g.lineWidth = 2;
        g.beginPath(); g.arc(x, y, 4, 0, Math.PI * 2); g.stroke();
        g.fillStyle = '#ff9a55'; g.beginPath(); g.arc(x, y, 1.4, 0, Math.PI * 2); g.fill();
      } else if (m.kind === 'taxi') {
        g.fillStyle = '#ffd24a'; g.strokeStyle = '#1c1c1c'; g.lineWidth = 1.2;
        g.beginPath(); g.arc(x, y, 4.2, 0, Math.PI * 2); g.fill(); g.stroke();
      }
    }
    // taxi destination: diamond, pinned to the rim when off the map
    for (const m of markers || []) {
      if (m.kind !== 'dest') continue;
      let [x, y] = tx(m.x, m.z);
      const dx = x - R, dy = y - R, l = Math.hypot(dx, dy);
      if (l > R - 8) { x = R + (dx / l) * (R - 8); y = R + (dy / l) * (R - 8); }
      g.fillStyle = '#ffd24a'; g.strokeStyle = '#1c1c1c'; g.lineWidth = 1.5;
      g.beginPath(); g.moveTo(x, y - 7); g.lineTo(x + 6, y); g.lineTo(x, y + 7); g.lineTo(x - 6, y); g.closePath(); g.fill(); g.stroke();
    }

    // trial route + gates
    if (gates && gates.length) {
      g.setLineDash([4, 4]);
      g.strokeStyle = 'rgba(255,170,80,0.9)';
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

    // traffic
    for (const b of traffic.boats) {
      const [x, y] = tx(b.x, b.z);
      if (Math.hypot(x - R, y - R) > R) continue;
      g.fillStyle = b.type === 'vaporetto' ? '#f2c14e' : b.type === 'police' ? '#6fb4ff' : b.type === 'gondola' ? '#1c1c1c' : '#ffffff';
      g.beginPath(); g.arc(x, y, b.type === 'vaporetto' ? 3.5 : 2.2, 0, Math.PI * 2); g.fill();
    }

    g.restore();

    // player arrow
    g.fillStyle = '#c8603f';
    g.strokeStyle = '#fbf3e6';
    g.lineWidth = 1.5;
    g.beginPath();
    g.moveTo(R, R - 8); g.lineTo(R + 5.5, R + 6); g.lineTo(R, R + 3); g.lineTo(R - 5.5, R + 6);
    g.closePath();
    g.fill();
    g.stroke();

    // rim
    g.strokeStyle = 'rgba(251,243,230,0.7)';
    g.lineWidth = 2;
    g.beginPath(); g.arc(R, R, R - 1, 0, Math.PI * 2); g.stroke();
  }
}
