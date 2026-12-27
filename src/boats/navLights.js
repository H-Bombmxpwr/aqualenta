// Aircraft lights: red to port, green to starboard, white at the tail, and a red
// anti-collision beacon that flashes. The navigation lights and the strobe come on at dusk; by day only the
// beacon blinks. Small lit beads that are always there,
// each with a soft glow round it that grows after dark, so a helicopter reads
// at night as a cluster of coloured points.
import * as THREE from 'three';
import { carries } from '../environment/nightLights.js';

const COLOURS = { red: 0xff3a2a, green: 0x3cff6a, white: 0xfff6e6, beacon: 0xff2a1a, strobe: 0xffffff };

/** where each aircraft carries them (its model's own space) */
export const SPOTS = {
  // the sea helicopter: on the tailplane's tips
  seaHeli: [
    { kind: 'red', at: [0.94, 2.6, -4.85] }, { kind: 'green', at: [-0.94, 2.6, -4.85] },
    { kind: 'white', at: [0, 2.9, -7.05] }, { kind: 'beacon', at: [0, 3.6, -0.7], size: 0.13 }, { kind: 'strobe', at: [0, 1.25, -0.6] },
  ],
  // the sea fortress's military ones: the cabin's sides, the tail's end, and the beacon behind the mast
  military: [
    { kind: 'red', at: [1.3, 1.0, -1.6] }, { kind: 'green', at: [-1.3, 1.0, -1.6] },
    { kind: 'white', at: [0, 1.75, -8.95] }, { kind: 'beacon', at: [0, 3.2, -1.3], size: 0.14 },
  ],
  // the cruise ship's and the escorts (one model)
  heli: [
    { kind: 'red', at: [1.05, 1.45, 0.6] }, { kind: 'green', at: [-1.05, 1.45, 0.6] },
    { kind: 'white', at: [0, 2.3, -7.95] }, { kind: 'beacon', at: [0, 3.1, -1.0], size: 0.14 },
  ],
  // the seaplane: on the wingtips, and the top of the fin
  seaplane: [
    { kind: 'red', at: [5.6, 2.52, 1.0] }, { kind: 'green', at: [-5.6, 2.52, 1.0] },
    { kind: 'white', at: [0, 3.7, -5.7] }, { kind: 'beacon', at: [0, 2.75, 1.0], size: 0.13 },
  ],
  // the fighter: the same places
  fighter: [
    { kind: 'red', at: [4.72, 2.2, -3.1] }, { kind: 'green', at: [-4.72, 2.2, -3.1] },
    { kind: 'white', at: [0, 5.45, -7.1] },
  ],
};
let GLOW_TEX = null;
function glowTexture() {
  if (GLOW_TEX) return GLOW_TEX;
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, 'rgba(255,255,255,1)');
  gr.addColorStop(0.25, 'rgba(255,255,255,0.55)');
  gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr;
  g.fillRect(0, 0, 64, 64);
  GLOW_TEX = new THREE.CanvasTexture(c);
  return GLOW_TEX;
}

const BEAD = new THREE.SphereGeometry(1, 8, 6);

/**
 * parent: the group to hang them on (model space). spots: [{ kind, at: [x, y, z], size? }], where kind is
 * red | green | white | beacon (flashes red) | strobe (flashes white). Returns { update(dt, night), dispose() }.
 */
export function navLights(parent, spots) {
  const lights = spots.map(({ kind, at, size = 0.12 }) => {
    const col = COLOURS[kind];
    const bead = new THREE.Mesh(BEAD, new THREE.MeshBasicMaterial({ color: col, toneMapped: false }));
    bead.scale.setScalar(size);
    bead.position.set(...at);
    const glow = new THREE.Sprite(carries(new THREE.SpriteMaterial({ map: glowTexture(), color: col, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false })));
    glow.position.set(...at);
    bead.userData.shared = glow.userData.shared = true; // (a boat rebuilt in new paint mustn't dispose the shared bead)
    parent.add(bead, glow);
    return { kind, bead, glow, size, phase: Math.random() };
  });
  let t = 0;
  return {
    update(dt, night = 0) {
      t += dt;
      // the navigation lights (and the strobe) come on at dusk; by day only the beacon blinks, without a glow
      const dusk = Math.max(0, Math.min(1, (night - 0.08) / 0.3));
      for (const L of lights) {
        let on;
        if (L.kind === 'beacon') on = (t + L.phase) % 1.1 < 0.18 ? 1 : 0;
        else if (L.kind === 'strobe') { const f = (t + L.phase) % 1.6; on = (f < 0.06 || (f > 0.16 && f < 0.22) ? 1 : 0) * dusk; }
        else on = dusk;
        L.bead.visible = on > 0.05;
        L.glow.visible = on > 0.05 && dusk > 0.05;
        const s = (0.6 + 2.4 * dusk) * (L.kind === 'strobe' ? 1.6 : 1);
        L.glow.scale.setScalar(s * on);
        L.glow.material.opacity = 0.9 * dusk * on;
      }
    },
    dispose() {
      for (const L of lights) {
        parent.remove(L.bead, L.glow);
        L.bead.material.dispose();
        L.glow.material.dispose();
      }
    },
  };
}
