// Starts the Vite dev server and a muted, headless Chrome for the smoke tests, and drives a page over the
// DevTools protocol. Both are always shut down again (see close(), and the signal handlers in run.mjs).
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import net from 'node:net';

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
  const home = process.env.HOME || '';
  const list = [
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/Applications/Chromium.app/Contents/MacOS/Chromium',
    '/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/usr/bin/chromium', '/usr/bin/chromium-browser',
  ];
  for (const p of list) if (existsSync(p)) return p;
  for (const base of [join(home, 'Library/Caches/ms-playwright'), join(home, '.cache/ms-playwright')]) {
    if (!existsSync(base)) continue;
    for (const d of readdirSync(base).filter((n) => n.startsWith('chromium')).sort().reverse()) {
      for (const sub of ['chrome-mac-arm64', 'chrome-mac', 'chrome-linux']) {
        const dir = join(base, d, sub);
        if (!existsSync(dir)) continue;
        const app = readdirSync(dir).find((n) => n.endsWith('.app'));
        if (app) { const mac = join(dir, app, 'Contents/MacOS'); const exe = readdirSync(mac)[0]; if (exe) return join(mac, exe); }
        if (existsSync(join(dir, 'chrome'))) return join(dir, 'chrome');
      }
    }
  }
  return null;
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
    for (const p of procs) { try { process.kill(-p.pid, 'SIGKILL'); } catch { try { p.kill('SIGKILL'); } catch { /* gone */ } } }
    procs.length = 0;
    try { rmSync(profile, { recursive: true, force: true }); } catch { /* fine */ }
  };
  try {
    const vitePort = await freePort(), cdpPort = await freePort();
    const vite = spawn(process.execPath, [join(root, 'node_modules/vite/bin/vite.js'), '--port', String(vitePort), '--strictPort'], { cwd: root, stdio: 'ignore', detached: true });
    procs.push(vite);
    const chrome = findChrome();
    if (!chrome) throw new Error('no Chrome found: set CHROME=/path/to/chrome');
    const gl = process.platform === 'darwin' ? ['--use-angle=metal'] : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'];
    const ch = spawn(chrome, ['--headless=new', `--remote-debugging-port=${cdpPort}`, '--mute-audio', '--no-first-run', '--no-default-browser-check', ...gl, ...args, `--user-data-dir=${profile}`, 'about:blank'], { stdio: 'ignore', detached: true });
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
    async screenshot() { const r = await send('Page.captureScreenshot', { format: 'png' }); return Buffer.from(r.result.data, 'base64'); },
    waitFor: (fn, ms, what) => waitFor(fn, ms, what),
  };
}
