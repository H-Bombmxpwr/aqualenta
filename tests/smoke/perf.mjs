// What a frame costs, spot by spot: npm run perf [-- quality 0-3] [another copy's folder, to compare]
// Triangles for each picture that makes up a frame (the view, the water's mirror, the shadows), the milliseconds it
// takes (the graphics card finished with it), and the memory the city takes. One fixed world, always the same views.
import { fileURLToPath } from 'node:url';
import { dirname, join, resolve } from 'node:path';
import { startBrowser, sleep, aim } from './browser.mjs';

const quality = Number(process.argv[2] ?? 2), root = resolve(process.argv[3] || join(dirname(fileURLToPath(import.meta.url)), '../..'));
// where, and the camera there: from and at, in the boat's own directions
const SPOTS = [
  ['starting canal', null, [0, 2.6, -9], [0, 3, 20]],
  ['grand canal', 'grand', [0, 5, -14], [0, 5, 30]],
  ['a campo', 'campo', [0, 5, -10], [0, 4, 20]],
  ['painted village', 'paintedVillage', [0, 4, -12], [0, 4, 30]],
  ['open water', 'lake', [0, 4, -12], [0, 4, 30]],
  ['over the roofs', 'grand', [0, 60, -60], [0, 5, 60]],
];
const MEASURE = `(() => {
  const g = __game, r = g.renderer, gl = r.getContext(), px = new Uint8Array(4), map = r.shadowMap, mesh = g.water.mesh, mirror = mesh.onBeforeRender, auto = map.autoUpdate;
  const draw = () => { r.render(g.scene, g.camera); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); };
  const tris = () => { r.info.reset(); draw(); return r.info.render.triangles; };
  r.info.autoReset = false;
  const all = tris(), calls = r.info.render.calls;
  mesh.onBeforeRender = () => {}; const noMirror = tris();
  map.autoUpdate = false; const view = tris();
  mesh.onBeforeRender = mirror; map.autoUpdate = auto;
  const t = []; for (let k = 0; k < 21; k++) { const a = performance.now(); draw(); t.push(performance.now() - a); }
  r.info.autoReset = true;
  let bytes = 0; for (const c of g.world.cells.values()) for (const m of c.meshes) { const G = m.geometry; for (const a of [...Object.values(G.attributes), G.index]) if (a) bytes += a.array.byteLength; }
  return JSON.stringify({ all, calls, view, mirror: all - noMirror, shadows: noMirror - view, ms: t.sort((a, b) => a - b)[10], MB: bytes / 1e6 }); })()`;

const s = await startBrowser({ root });
const { page, base } = s, stop = (code) => { s.close(); process.exit(code); };
process.on('SIGINT', () => stop(130));
try {
  await page.goto(`${base}/?autostart&time=day&weather=clear#715b8c74`);
  await page.waitFor(() => page.ev('!!(window.__game && window.__game.started)'), 60000, 'the game to start');
  await page.ev(`(localStorage.setItem('acqua-lenta-tutorial-v1', '1'), __game.jobs.earned = 90000, __game.setQuality(${quality}), 1)`);
  const rows = {}, k = (n) => `${Math.round(n / 1000)}k`;
  for (const [name, to, from, at] of SPOTS) {
    if (to) await page.ev(`(__game._tpHistory = {}, __game.player.place(0, 0, 0), __game.teleport('${to}'), 1)`);
    await page.waitFor(() => page.ev('__game.world.loading === 0'), 30000, 'the city');
    await aim(page, from, at);
    await sleep(1500);
    const m = JSON.parse(await page.ev(MEASURE));
    rows[name] = { triangles: k(m.all), view: k(m.view), mirror: k(m.mirror), shadows: k(m.shadows), draws: m.calls, ms: m.ms.toFixed(1), 'city MB': Math.round(m.MB) };
    await aim(page, null);
  }
  console.table(rows);
  if (page.errors.length) throw new Error(page.errors.join('\n'));
  stop(0);
} catch (e) {
  console.error(e.message);
  stop(1);
}
