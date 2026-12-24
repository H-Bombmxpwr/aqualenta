// npm run shots -- <boat> [more boats]: a fixed set of pictures of a boat, to look over after changing its model.
// Out on open water by day: from behind, the side, close on the stern and on top, and the C (cockpit) view;
// a submarine also from its C view at periscope depth and down deep, and from the chase camera down there.
// Pictures go to tests/smoke/out/shots/<boat>-<view>.png. Starts and stops its own dev server and muted Chrome.
// npm run shots -- --gallery <boat> [more boats]: instead, the docs' boat gallery pictures, one each, straight to
// docs/_static/shots/boat-<boat>.webp: 800×500, the interface hidden, midday, clear, from ahead and to the left.
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { writeFileSync, mkdirSync, unlinkSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { startBrowser, sleep, boot, toOpenWater, aim } from './browser.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '../..');
const OUT = join(ROOT, 'tests/smoke/out/shots');
const gallery = process.argv.includes('--gallery');
const boats = process.argv.slice(2).filter((a) => a !== '--gallery');
if (!boats.length) { console.log('usage: npm run shots -- [--gallery] <boat> [more boats]   (e.g. minisub tourist military)'); process.exit(2); }
const DOCS = join(ROOT, 'docs/_static/shots');

mkdirSync(OUT, { recursive: true });
const s = await startBrowser({ root: ROOT });
let code = 0;
try {
  const { page, base } = s, G = 'window.__game';
  await boot(page, base);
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
    await page.ev(`(${G}.rig.setMode('chase'), ${G}.setBoat('dinghy'), 1)`);
  }
  if (page.errors.length) { console.log(`  ✖ errors in the page:\n    ${page.errors.join('\n    ')}`); code = 1; }
} finally { s.close(); }
process.exit(code);
