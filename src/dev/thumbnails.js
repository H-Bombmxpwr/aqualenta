// Dev tool: photographs each teleport destination for the teleport menu.
// Open the game with ?thumbs and call  await __thumbs('fishingTown')  (or
// __thumbs.all()) in the console or from a headless browser: it teleports
// there, waits for the place to build, frames it with world/showcase.js,
// hides the boat and the fog, renders one frame and returns a JPEG data URL.
// The pictures live in public/tp/<kind>.jpg.
import { shot } from '../world/showcase.js';

const KINDS = ['lionQuay', 'grand', 'campo', 'cathedral', 'bridge', 'shipyard', 'fishingTown', 'paintedVillage', 'glassworks',
  'lake', 'lighthouse', 'marsh', 'fishFarms', 'ruins', 'island', 'lido', 'arsenale', 'port', 'riverLocks', 'grandBridge', 'deepTrench', 'seaFortress', 'oreDock'];
const W = 480, H = 300;
const frames = (n) => new Promise((res) => { const step = () => (n-- <= 0 ? res() : requestAnimationFrame(step)); step(); });
const wait = (ms) => new Promise((res) => setTimeout(res, ms));

export function installThumbnails(game) {
  const capture = async (kind) => {
    game.teleport(kind);
    game.clock = 15.5; // mid afternoon: warm light, long-ish shadows
    // let the cells, the moored boats and any lock gates come in
    for (let k = 0; k < 40 && game.world.loading > 0; k++) await wait(150);
    await wait(2500);
    await frames(3);
    let s = shot(kind, game);
    if (!s) return null;
    // the shot can stand well away from where the teleport put the boat: take
    // the (hidden) boat there so the world is built around the camera
    const p0 = game.player;
    if (Math.hypot(s.eye[0] - p0.x, s.eye[2] - p0.z) > 60) {
      p0.place(s.eye[0], s.eye[2], Math.atan2(s.at[0] - s.eye[0], s.at[2] - s.eye[2]));
      game.world.buildAllNow(p0.x, p0.z);
      for (let k = 0; k < 40 && game.world.loading > 0; k++) await wait(150);
      await wait(1500);
      s = { ...s }; // (the shot itself doesn't depend on where the boat is now)
    }
    // no gameplay markers (viewpoint rings, gates) in the picture
    const restoreMarkers = game.jobs.hideMarkers();
    const gates = game.trials.gates.beam.visible;
    game.trials.gates.beam.visible = false;
    const cam = game.camera, p = game.player, fog = game.scene.fog;
    const keep = { fov: cam.fov, near: fog.near, far: fog.far, vis: p.root.visible };
    p.root.visible = false;
    fog.near = 700; fog.far = 3200;
    cam.fov = s.fov; cam.updateProjectionMatrix();
    cam.position.set(...s.eye);
    cam.lookAt(...s.at);
    cam.updateMatrixWorld();
    game.world.cull(cam.position, 3000);
    game.renderer.render(game.scene, cam);
    // crop the middle to 16:10 and scale down
    const src = game.renderer.domElement, c = document.createElement('canvas');
    c.width = W; c.height = H;
    let sw = src.width, sh = (src.width * H) / W;
    if (sh > src.height) { sh = src.height; sw = (sh * W) / H; }
    c.getContext('2d').drawImage(src, (src.width - sw) / 2, (src.height - sh) / 2, sw, sh, 0, 0, W, H);
    p.root.visible = keep.vis;
    if (restoreMarkers) restoreMarkers();
    game.trials.gates.beam.visible = gates;
    fog.near = keep.near; fog.far = keep.far;
    cam.fov = keep.fov; cam.updateProjectionMatrix();
    return c.toDataURL('image/jpeg', 0.85);
  };
  capture.all = async () => { const out = {}; for (const k of KINDS) out[k] = await capture(k); return out; };
  capture.kinds = KINDS;
  window.__thumbs = capture;
}
