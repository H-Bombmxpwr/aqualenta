// Aircraft lights: red to port, green to starboard, white at the tail, and a red
// anti-collision beacon that flashes. Small lit beads that are always there,
// each with a soft glow round it that grows after dark, so a helicopter reads
// at night as a cluster of coloured points.
import * as THREE from 'three';

const COLOURS = { red: 0xff3a2a, green: 0x3cff6a, white: 0xfff6e6, beacon: 0xff2a1a, strobe: 0xffffff };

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
    const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), color: col, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }));
    glow.position.set(...at);
    bead.userData.shared = glow.userData.shared = true; // (a boat rebuilt in new paint mustn't dispose the shared bead)
    parent.add(bead, glow);
    return { kind, bead, glow, size, phase: Math.random() };
  });
  let t = 0;
  return {
    update(dt, night = 0) {
      t += dt;
      for (const L of lights) {
        // the beacon flashes about once a second; the strobe a quick double blink
        let on = 1;
        if (L.kind === 'beacon') on = (t + L.phase) % 1.1 < 0.18 ? 1 : 0.12;
        else if (L.kind === 'strobe') { const f = (t + L.phase) % 1.6; on = f < 0.06 || (f > 0.16 && f < 0.22) ? 1 : 0; }
        L.bead.visible = on > 0.05;
        L.glow.visible = on > 0.05;
        const s = (0.6 + 2.6 * night) * (L.kind === 'strobe' ? 1.6 : 1);
        L.glow.scale.setScalar(s * on);
        L.glow.material.opacity = (0.35 + 0.65 * night) * on;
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
