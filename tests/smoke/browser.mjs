// Starts the Vite dev server and a muted, headless Chrome for the smoke tests, and drives a page over the
// DevTools protocol. Both are always shut down again (see close(), and the signal handlers in run.mjs).
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import net from 'node:net';

const WINDOWS = process.platform === 'win32';
// each in a process group of its own, to be stopped whole; on Windows that would open a console window instead
const OWN_GROUP = { stdio: 'ignore', detached: !WINDOWS, windowsHide: true };
// how Chrome draws: the graphics card through Metal on a Mac and Direct3D on Windows, as players' browsers do
const GL = { darwin: ['--use-angle=metal'], win32: ['--use-angle=d3d11'] }[process.platform] || ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'];

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** a free TCP port */
function freePort() {
  return new Promise((res, rej) => {
    const s = net.createServer();
    s.unref();
    s.on('error', rej);
    s.listen(0, () => { const { port } = s.address(); s.close(() => res(port)); });
  });
}

/** Chrome or Chromium: $CHROME, then the usual install places, then Playwright's download */
function findChrome() {
  if (process.env.CHROME) return process.env.CHROME;
  const home = homedir(), local = process.env.LOCALAPPDATA || join(home, 'AppData/Local');
  const list = [
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/Applications/Chromium.app/Contents/MacOS/Chromium',
    '/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/usr/bin/chromium', '/usr/bin/chromium-browser',
    // (Windows: for everyone, 32-bit, or for one user; Edge is on every Windows machine and is a Chromium too)
    ...[process.env.PROGRAMFILES, process.env['PROGRAMFILES(X86)'], local].filter(Boolean).map((d) => join(d, 'Google/Chrome/Application/chrome.exe')),
    ...[process.env['PROGRAMFILES(X86)'], process.env.PROGRAMFILES].filter(Boolean).map((d) => join(d, 'Microsoft/Edge/Application/msedge.exe')),
  ];
  const playwright = [join(home, 'Library/Caches/ms-playwright'), join(home, '.cache/ms-playwright'), join(local, 'ms-playwright')].filter((d) => existsSync(d));
  // first choice: Playwright's headless shell, a Chrome built only for this, which never goes near the macOS
  // keychain (the full Chrome for Testing asks for its "Chromium Safe Storage" password, flags or no flags)
  for (const base of playwright) {
    for (const d of readdirSync(base).filter((n) => n.startsWith('chromium_headless_shell')).sort().reverse()) {
      for (const sub of ['chrome-headless-shell-mac-arm64', 'chrome-headless-shell-mac-x64', 'chrome-headless-shell-linux64', 'chrome-headless-shell-win64']) {
        const exe = join(base, d, sub, WINDOWS ? 'chrome-headless-shell.exe' : 'chrome-headless-shell');
        if (existsSync(exe)) return exe;
      }
    }
  }
  for (const p of list) if (existsSync(p)) return p;
  for (const base of playwright) {
    for (const d of readdirSync(base).filter((n) => n.startsWith('chromium')).sort().reverse()) {
      for (const sub of ['chrome-mac-arm64', 'chrome-mac', 'chrome-linux', 'chrome-linux64', 'chrome-win', 'chrome-win64']) {
        const dir = join(base, d, sub);
        if (!existsSync(dir)) continue;
        const app = readdirSync(dir).find((n) => n.endsWith('.app'));
        if (app) { const mac = join(dir, app, 'Contents/MacOS'); const exe = readdirSync(mac)[0]; if (exe) return join(mac, exe); }
        for (const exe of ['chrome', 'chrome.exe']) if (existsSync(join(dir, exe))) return join(dir, exe);
      }
    }
  }
  return null;
}

/** stop a program started here, and everything it started. (Windows has no process groups to signal: taskkill
 *  walks the tree instead) */
function stopTree(p) {
  if (WINDOWS) { spawnSync('taskkill', ['/PID', String(p.pid), '/T', '/F'], { stdio: 'ignore', windowsHide: true }); return; }
  try { process.kill(-p.pid, 'SIGKILL'); } catch { try { p.kill('SIGKILL'); } catch { /* gone */ } }
}

async function waitFor(fn, ms, what) {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) {
    try { const v = await fn(); if (v) return v; } catch { /* not yet */ }
    await sleep(250);
  }
  throw new Error(`timed out waiting for ${what}`);
}

export async function startBrowser({ root, args = [] }) {
  const procs = [];
  const profile = mkdtempSync(join(tmpdir(), 'acqua-smoke-'));
  const close = () => {
    for (const p of procs) stopTree(p);
    procs.length = 0;
    // (Windows keeps a file locked for a moment after its program has gone)
    try { rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch { /* fine */ }
  };
  try {
    const vitePort = await freePort(), cdpPort = await freePort();
    const vite = spawn(process.execPath, [join(root, 'node_modules/vite/bin/vite.js'), '--port', String(vitePort), '--strictPort'], { cwd: root, ...OWN_GROUP });
    procs.push(vite);
    const chrome = findChrome();
    if (!chrome) throw new Error('no Chrome found: set the CHROME environment variable to its path');
    // (--autoplay-policy: the page's sound runs without a click, silently, so the checks can look at it)
    // (--disable-audio-output: muted isn't enough: Chrome still held the speakers open, and made them pop under load)
    // (--use-mock-keychain / --password-store=basic: never ask macOS for the keychain's "Chromium Safe Storage")
    const ch = spawn(chrome, ['--headless=new', `--remote-debugging-port=${cdpPort}`, '--mute-audio', '--disable-audio-output', '--autoplay-policy=no-user-gesture-required', '--use-mock-keychain', '--password-store=basic', '--no-first-run', '--no-default-browser-check', ...GL, ...args, `--user-data-dir=${profile}`, 'about:blank'], OWN_GROUP);
    procs.push(ch);
    const base = `http://localhost:${vitePort}`;
    await waitFor(async () => (await fetch(base)).ok, 30000, 'the Vite dev server');
    const target = await waitFor(async () => (await fetch(`http://localhost:${cdpPort}/json/new?about:blank`, { method: 'PUT' })).json(), 20000, 'Chrome');
    const page = await connect(target.webSocketDebuggerUrl);
    return { page, base, close };
  } catch (e) {
    close();
    throw e;
  }
}

/** a page over the DevTools protocol: ev(expression), goto(url), errors (uncaught + console.error) */
async function connect(url) {
  const ws = new WebSocket(url);
  await new Promise((r, j) => { ws.addEventListener('open', r); ws.addEventListener('error', j); });
  let id = 0;
  const pend = new Map(), errors = [];
  ws.addEventListener('message', (e) => {
    const m = JSON.parse(e.data);
    if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); }
    if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.exception?.description?.slice(0, 500) || m.params.exceptionDetails.text);
    if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') errors.push('console.error: ' + m.params.args.map((a) => a.value ?? a.description).join(' ').slice(0, 400));
  });
  const send = (method, params = {}) => new Promise((r) => { const i = ++id; pend.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
  await send('Page.enable');
  await send('Runtime.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
  return {
    errors,
    send,
    async ev(expr) {
      const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
      if (r.result.exceptionDetails) throw new Error(r.result.exceptionDetails.exception?.description || r.result.exceptionDetails.text);
      return r.result.result.value;
    },
    async goto(u) { await send('Page.navigate', { url: u }); },
    // (a real reload: going to the same address again, #seed and all, only jumps within the page, and the game
    // never starts over, so whatever it does at start never runs)
    async reload() { await send('Page.reload', { ignoreCache: false }); },
    async screenshot() { const r = await send('Page.captureScreenshot', { format: 'png' }); return Buffer.from(r.result.data, 'base64'); },
    waitFor: (fn, ms, what) => waitFor(fn, ms, what),
  };
}

// ---- helpers shared by the smoke checks and the shots script ----

/** load the fixed world by day and clear the welcome offers and the tour out of the way */
export async function boot(page, base, seed = '715b8c74', query = '') {
  await page.goto(`${base}/?autostart&${query}time=day#${seed}`);
  await page.waitFor(() => page.ev('!!(window.__game && window.__game.started)'), 60000, 'the game to start');
  await sleep(3000);
  await page.ev(`(document.querySelectorAll('button').forEach((b) => { if (['No thanks', 'Skip to my world'].includes(b.textContent.trim())) b.click(); }), window.__game.tutorial && window.__game.tutorial.stop && window.__game.tutorial.stop(), 1)`);
}

/** move the player out to water at least minSdf m from any land (open water reads at most 60), within 2.5 km */
export function toOpenWater(page, minSdf = 50, heading = null) {
  return page.ev(`(async () => {
    const { sdfWorld } = await import('/src/world/layout.js');
    const p = window.__game.player;
    for (let r = 0; r < 2500; r += 25)
      for (let a = 0; a < 6.28; a += 0.25) {
        const x = p.x + Math.cos(a) * r, z = p.z + Math.sin(a) * r;
        if (sdfWorld(x, z) > ${minSdf}) { p.place(x, z, ${heading ?? 'p.heading'}); return true; }
      }
    return false;
  })()`);
}

/** hold the camera at a point in the boat's own frame (x right, y up, z forward; metres), looking at another;
 * aim(page, null) hands it back to the game's camera */
export function aim(page, from, at = [0, 0, 0]) {
  if (!from) return page.ev('(delete window.__game.rig.update, 1)');
  return page.ev(`(() => { const g = window.__game, f = ${JSON.stringify(from)}, t = ${JSON.stringify(at)};
    const w = (v) => { const p = g.player, s = Math.sin(p.heading), c = Math.cos(p.heading); return [p.x + v[0] * c + v[2] * s, (p.lift || 0) + v[1], p.z - v[0] * s + v[2] * c]; }; // (right = (cos h, -sin h), as cameraRig)
    g.rig.update = function () { const a = w(f), b = w(t); this.camera.position.set(...a); this.camera.lookAt(...b); };
    return 1; })()`);
}
