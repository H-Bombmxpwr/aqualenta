// npm run shots -- <boat> [more boats]: a fixed set of pictures of a boat, to look over after changing its model.
// Out on open water by day: from behind, the side, close on the stern and on top, and the C (cockpit) view;
// a submarine also from its C view at periscope depth and down deep, and from the chase camera down there.
// Pictures go to tests/smoke/out/shots/<boat>-<view>.png. Starts and stops its own dev server and muted Chrome.
// npm run shots -- --gallery <boat> [more boats]: instead, the docs' boat gallery pictures, one each, straight to
// docs/_static/shots/boat-<boat>.webp: 800×500, the interface hidden, midday, clear, from ahead and to the left.
// npm run shots -- --place <kind> [more kinds] [--thumb]: a place instead (any teleport kind: a region, 'lake'…):
// from a boat where the teleport leaves you, from the air, the big map, and for a place with a seabed of its own
// (a region with `bed`) from a mini-sub down on its floor, to tests/smoke/out/shots/place-<kind>-<view>.png.
// --thumb also frames its teleport card picture (dev/thumbnails.js) into public/tp/<kind>.jpg and docs/_static/tp/.
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { writeFileSync, mkdirSync, unlinkSync, copyFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { startBrowser, sleep, boot, toOpenWater, aim } from './browser.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '../..');
const OUT = join(ROOT, 'tests/smoke/out/shots');
const FLAGS = ['--gallery', '--place', '--thumb', '--cards', 'cards', '--menu'];
const cards = process.argv.includes('--cards') || process.argv.includes('cards'), menu = process.argv.includes('--menu');
const gallery = process.argv.includes('--gallery'), places = process.argv.includes('--place'), thumb = process.argv.includes('--thumb');
const boats = process.argv.slice(2).filter((a) => !FLAGS.includes(a));
if (!boats.length && !cards && !menu) { console.log('usage: npm run shots -- [--gallery] <boat> [more boats]   (e.g. minisub tourist military)\n       npm run shots -- --place [--thumb] <kind> [more kinds]   (e.g. deepTrench ruins)\n       npm run shots -- cards | --menu'); process.exit(2); }
const DOCS = join(ROOT, 'docs/_static/shots');

mkdirSync(OUT, { recursive: true });
const s = await startBrowser({ root: ROOT });
let code = 0;
try {
  const { page, base } = s, G = 'window.__game';
  await boot(page, base, undefined, thumb ? 'thumbs&' : '');
  if (cards) {
    const types = await page.ev(`import('/src/boats/playerBoats.js').then((m) => [...m.BOAT_ORDER, ...m.BIG_SHIPS])`);
    for (const dir of ['public/boats', 'docs/_static/boats']) mkdirSync(join(ROOT, dir), { recursive: true });
    await page.ev(`${G}.ui.openMenu('boats-menu')`);
    await sleep(300);
    for (const type of types) {
      const url = await page.ev(`(async () => {
        const { settings } = await import('/src/core/settings.js'), was = { paint: settings.paint, skipper: settings.skipper, figurehead: settings.figurehead, lionLantern: settings.lionLantern };
        try {
          Object.assign(settings, { paint: {}, skipper: null, figurehead: false, lionLantern: false });
          const P = ${G}.boatPreview;
          P.slider.value = 315; P.update('${type}');
          P._w = 480; P._h = 300; P.renderer.setPixelRatio(1); P.renderer.setSize(480, 300, false); P._frame();
          return P.renderer.domElement.toDataURL('image/webp', 0.86);
        } finally { Object.assign(settings, was); }
      })()`);
      for (const dir of ['public/boats', 'docs/_static/boats']) writeFileSync(join(ROOT, dir, `${type}.webp`), Buffer.from(url.split(',')[1], 'base64'));
      console.log(`  boat card: ${type}`);
    }
    await page.ev(`${G}.ui.closeMenu()`);
  }
  if (menu) {
    if (cards) { await page.reload(); await boot(page, base); }
    await page.ev(`${G}.ui.openMenu('boats-menu')`);
    for (const [width, height] of [[1440, 900], [390, 844], [844, 390]]) {
      await page.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: width < 900 });
      await page.ev(`document.body.classList.toggle('touch', ${width < 900})`);
      for (const tab of ['boats', 'paint', 'extras', 'skipper']) {
        await page.ev(`${G}.ui._boatTab('${tab}')`);
        await sleep(400);
        const f = join(OUT, `menu-${width}-${tab}.png`);
        writeFileSync(f, await page.screenshot()); console.log(`  ${f}`);
      }
    }
    await page.ev(`${G}.ui.closeMenu()`);
  }
  if (places) {
    for (const kind of boats) code = (await shootPlace(page, G, kind)) || code;
    if (page.errors.length) { console.log(`  ✖ errors in the page:\n    ${page.errors.join('\n    ')}`); code = 1; }
    s.close();
    process.exit(code);
  }
  if (gallery) {
    await page.send('Emulation.setDeviceMetricsOverride', { width: 800, height: 500, deviceScaleFactor: 1, mobile: false });
    await page.ev(`(${G}.weather.setMode('clear'), document.body.classList.add('hud-off'), 1)`);
  }
  for (const boat of boats) {
    await page.ev(`(${G}.teleport('lake'), 1)`);
    await sleep(2500);
    // the big ships only come by B (they need open water); the rest by name
    const ok = await page.ev(`(() => { const g = ${G}; const big = ${JSON.stringify(['barge', 'garbage', 'cruise', 'military'])}.includes('${boat}'); return big ? !!g._bigShip('${boat}') : (g.setBoat('${boat}'), g.player.type === '${boat}'); })()`);
    if (!ok) { console.log(`  ✖ ${boat}: no such boat, or no room for it`); code = 1; continue; }
    await toOpenWater(page, 55, 0);
    await sleep(2000);
    const L = await page.ev(`${G}.player.spec.length`);
    if (gallery) {
      // midday, from ahead and to the left and a little above, the boat filling the middle (as the gallery's others)
      await page.ev(`(${G}.clock = 12, 1)`);
      const k = L > 50 ? 0.62 : 1; // (a 100 m hull from as far would be a speck: closer and lower)
      await aim(page, [-L * 0.85 * k, L * 0.32 * k * k, L * 0.95 * k], [0, L * 0.04, 0]);
      await sleep(1800);
      const png = join(OUT, `gallery-${boat}.png`), webp = join(DOCS, `boat-${boat}.webp`);
      writeFileSync(png, await page.screenshot());
      execFileSync('cwebp', ['-quiet', '-q', '80', png, '-o', webp]);
      unlinkSync(png);
      console.log(`  ${webp}`);
      await aim(page, null);
      await page.ev(`(${G}.setBoat('dinghy'), 1)`);
      continue;
    }
    const shot = async (view) => { const f = join(OUT, `${boat}-${view}.png`); writeFileSync(f, await page.screenshot()); console.log(`  ${f}`); };
    // the outside views, in the boat's own frame (metres; scaled to its length)
    const views = {
      back: [[L * 0.25, L * 0.3, -L * 0.9], [0, 0, 0]],
      side: [[L * 1.1, L * 0.15, 0], [0, 0, 0]],
      stern: [[L * 0.12, L * 0.08, -L * 0.75], [0, 0, -L * 0.45]],
      top: [[L * 0.35, L * 0.45, L * 0.2], [0, 0, 0]],
    };
    for (const [view, [from, at]] of Object.entries(views)) { await aim(page, from, at); await sleep(900); await shot(view); }
    await aim(page, null);
    await page.ev(`(${G}.rig.setMode('cockpit'), 1)`);
    await sleep(1000);
    await shot('cockpit');
    if (await page.ev(`!!(${G}.abilities.special && ${G}.abilities.special.ping)`)) {
      await page.ev(`(${G}.action('ability'), 1)`);
      await sleep(8000);
      await shot('cockpit-periscope');
      await page.ev(`(${G}.action('ability'), 1)`);
      await sleep(12000);
      await shot('cockpit-deep');
      await page.ev(`(${G}.rig.setMode('chase'), 1)`);
      await sleep(2500);
      await shot('chase-deep');
    }
    if (boat === 'speedboat') {
      for (const [view, width, height] of [['jump-chase', 1280, 800], ['jump-portrait', 390, 844], ['jump-rider', 1280, 800]]) {
        await page.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
        await sleep(200);
        const url = await page.ev(`(() => { const g = ${G}, p = g.player, A = g.abilities;
          A._skierOff(); p.vx = 0; p.vz = 12; p.heading = 0; A._skierOn(p);
          g._blend(1); for (let i = 0; i < 900 && !(A.skier.jump >= 0.85); i++) A._skierUpdate(1/60, p);
          g.rig.setMode('chase'); g.rig.orbitYaw = g.rig.orbitPitch = 0; g.rig.snap(p);
          if ('${view}' === 'jump-rider') { const s = A.skier; g.camera.position.set(s.x + 3, s.y + 2, s.z + 4); g.camera.lookAt(s.x, s.y + .8, s.z); }
          g.renderer.render(g.scene, g.camera); const url = g.renderer.domElement.toDataURL('image/png');
          A._skierOff(); p.vx = p.vz = 0; return url;
        })()`);
        const f = join(OUT, `${boat}-${view}.png`); writeFileSync(f, Buffer.from(url.split(',')[1], 'base64')); console.log(`  ${f}`);
      }
      await page.send('Emulation.clearDeviceMetricsOverride');
    }
    await page.ev(`(${G}.rig.setMode('chase'), ${G}.setBoat('dinghy'), 1)`);
  }
  if (page.errors.length) { console.log(`  ✖ errors in the page:\n    ${page.errors.join('\n    ')}`); code = 1; }
} finally { s.close(); }
process.exit(code);

/** the place views for one teleport kind; returns 1 if it couldn't be shot */
async function shootPlace(page, G, kind) {
  const shot = async (view) => { const f = join(OUT, `place-${kind}-${view}.png`); writeFileSync(f, await page.screenshot()); console.log(`  ${f}`); };
  await page.ev(`(${G}.weather.setMode('clear'), ${G}.clock = 11, ${G}.setBoat('dinghy'), ${G}.teleport('${kind}'), 1)`);
  await sleep(4000);
  // the region you landed by (null for a city place or open water): its middle in world space, and whether it has a floor of its own
  const reg = await page.ev(`(async () => { const { toGrid, toWorld } = await import('/src/world/layout.js'); const R = await import('/src/world/regions/index.js');
    const p = ${G}.player, [gx, gz] = toGrid(p.x, p.z), r = R.regionsNear(gx, gz).filter((q) => q.kind === '${kind}').sort((a, b) => Math.hypot(a.cx - gx, a.cz - gz) - Math.hypot(b.cx - gx, b.cz - gz))[0];
    return r ? { c: toWorld(r.cx, r.cz), bed: !!r.K.bed, ext: r.ext } : null; })()`);
  await shot('boat');
  // from the air: well back and up from where you are, looking at the middle of the place (or ahead, without one)
  const c = reg ? reg.c : await page.ev(`(() => { const p = ${G}.player; return [p.x + Math.sin(p.heading) * 150, p.z + Math.cos(p.heading) * 150]; })()`);
  const up = reg ? Math.min(420, reg.ext * 0.45) : 160;
  // (one frame drawn by hand with the haze held back, as the teleport cards' pictures are (dev/thumbnails.js): the
  // game sets the fog afresh every frame, and from up there it hides the place. Twice: the cells stream in first)
  const air = `(() => { const g = ${G}, c = ${JSON.stringify(c)}, p = g.player, dx = p.x - c[0], dz = p.z - c[1], l = Math.hypot(dx, dz) || 1;
    const f = g.scene.fog, cam = g.camera, keep = [f.near, f.far, cam.position.clone(), cam.quaternion.clone()];
    f.near = 700; f.far = 3200;
    cam.position.set(c[0] + (dx / l) * ${up * 1.2}, ${up}, c[1] + (dz / l) * ${up * 1.2}); cam.lookAt(c[0], 0, c[1]); cam.updateMatrixWorld();
    g.world.cull(cam.position, 3000);
    g.renderer.render(g.scene, cam);
    const url = g.renderer.domElement.toDataURL('image/png');
    [f.near, f.far] = keep; cam.position.copy(keep[2]); cam.quaternion.copy(keep[3]);
    return url; })()`;
  await page.ev(air); await sleep(2500);
  const f = join(OUT, `place-${kind}-air.png`);
  writeFileSync(f, Buffer.from((await page.ev(air)).split(',')[1], 'base64'));
  console.log(`  ${f}`);
  await page.ev(`(${G}._toggleMap(true), 1)`); await sleep(2500);
  await shot('map');
  await page.ev(`(${G}._toggleMap(false), 1)`); await sleep(600);
  if (reg && reg.bed) {
    // down on its own floor in a mini-sub, the chase camera looking on
    await page.ev(`(${G}.setBoat('minisub'), ${G}.player.place(${c[0]} + 25, ${c[1]} + 25, 0), 1)`); await sleep(1200);
    await page.ev(`(${G}.action('ability'), 1)`); await sleep(1500);
    await page.ev(`(${G}.action('ability'), 1)`); await sleep(24000);
    await shot('under');
    await page.ev(`(${G}.setBoat('dinghy'), 1)`);
  }
  if (thumb) {
    // (framed twice: the first pass streams the cells in round the eye)
    const url = await page.ev(`(async () => { const t = window.__thumbs; if (!t || !t.kinds.includes('${kind}')) return null;
      await t('${kind}'); await new Promise((r) => setTimeout(r, 800)); return t('${kind}'); })()`);
    if (!url) { console.log(`  ✖ ${kind}: no teleport card picture (not a thumbnail kind? see dev/thumbnails.js KINDS)`); return 1; }
    const f = join(ROOT, `public/tp/${kind}.jpg`);
    writeFileSync(f, Buffer.from(url.split(',')[1], 'base64'));
    copyFileSync(f, join(ROOT, `docs/_static/tp/${kind}.jpg`));
    console.log(`  ${f} (and docs/_static/tp/)`);
  }
  return 0;
}
