// Smoke tests: npm run smoke [-- name-filter]
// Starts the dev server and a muted headless Chrome, loads one fixed world, runs every check in checks.mjs,
// fails on any uncaught error or console.error, and always shuts both down again.
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { writeFileSync, mkdirSync } from 'node:fs';
import { startBrowser, sleep } from './browser.mjs';
import { CHECKS } from './checks.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '../..');
const SEED = '715b8c74';
const filter = process.argv[2];

let session = null;
const shutdown = (code) => { if (session) session.close(); process.exit(code); };
process.on('SIGINT', () => shutdown(130));
process.on('SIGTERM', () => shutdown(143));

// what a check may leave open over the game (and how to shut it): the next check would run blind under it
// (an Esc that opened the menu as well as closing a card once failed three unrelated checks after it)
const LEFT_OPEN = `(() => { const g = window.__game, open = [];
  if (g.ui.menuOpen) { open.push('the menu'); g.ui.closeMenu(); }
  if (g.ui.shipPickOpen) { open.push('the big-ship card'); g.ui.closeShipPick(); }
  if (g.bigMap) { open.push('the big map'); g._toggleMap(false); }
  if (g.photo && g.photo.active) { open.push('photo mode'); g.photo.exit(); }
  if (g.mp.want) { open.push('a shared world'); g.mp.leave(); }
  return open.join(', '); })()`;

const t0 = Date.now();
let failed = 0;
try {
  session = await startBrowser({ root: ROOT });
  const { page, base } = session;
  await page.goto(`${base}/?autostart&time=day#${SEED}`);
  await page.waitFor(() => page.ev('!!(window.__game && window.__game.started)'), 60000, 'the game to start');
  await sleep(3000);
  // no offers or tours in the way
  if (page.errors.length) throw new Error(`errors while the game started:\n    ${page.errors.join('\n    ')}`);
  await page.ev(`(document.querySelectorAll('button').forEach((b) => { if (b.textContent.trim() === 'No thanks') b.click(); }), __game.tutorial && __game.tutorial.stop && __game.tutorial.stop(), 1)`);
  for (const [name, fn] of CHECKS) {
    if (filter && !name.includes(filter)) continue;
    const before = page.errors.length, t = Date.now();
    try {
      await fn(page);
      const errs = page.errors.slice(before);
      if (errs.length) throw new Error(`errors in the page:\n    ${errs.join('\n    ')}`);
      const left = await page.ev(LEFT_OPEN);
      if (left) throw new Error(`left ${left} open (closed again for the next check)`);
      console.log(`  ✔ ${name} (${((Date.now() - t) / 1000).toFixed(1)} s)`);
    } catch (e) {
      failed++;
      console.log(`  ✖ ${name}\n    ${e.message}`);
      try {
        mkdirSync(join(ROOT, 'tests/smoke/out'), { recursive: true });
        const file = join(ROOT, 'tests/smoke/out', name.replace(/\W+/g, '-') + '.png');
        writeFileSync(file, await page.screenshot());
        console.log(`    screenshot: ${file}`);
      } catch { /* no picture */ }
      // whatever it failed with, the next check starts with nothing open
      try { await page.ev(LEFT_OPEN); } catch { /* the page is gone: the next check reports it */ }
    }
  }
} catch (e) {
  failed++;
  console.log(`  ✖ setup\n    ${e.message}`);
  if (session && session.page.errors.length && !/errors while/.test(e.message)) console.log(`    errors in the page:\n      ${session.page.errors.join('\n      ')}`);
}
console.log(`\n${failed ? `${failed} failed` : 'all passed'} in ${((Date.now() - t0) / 1000).toFixed(0)} s`);
shutdown(failed ? 1 : 0);
