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
    }
  }
} catch (e) {
  failed++;
  console.log(`  ✖ setup\n    ${e.message}`);
  if (session && session.page.errors.length && !/errors while/.test(e.message)) console.log(`    errors in the page:\n      ${session.page.errors.join('\n      ')}`);
}
console.log(`\n${failed ? `${failed} failed` : 'all passed'} in ${((Date.now() - t0) / 1000).toFixed(0)} s`);
shutdown(failed ? 1 : 0);
