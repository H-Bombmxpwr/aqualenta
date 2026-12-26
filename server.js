// Minimal zero-dependency static file server for the built game (dist/).
// The game runs in the browser; besides the files, the only thing served is the
// small daily leaderboard (api.js), and the multiplayer relay (mp.js) for anyone with their world open.
// Responses are gzip-compressed once and cached in memory to keep CPU near zero.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { handleApi } from './api.js';
import { attachMp, handleWorlds } from './mp.js';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), 'dist');
const PORT = Number(process.env.PORT) || 3000;

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.mp3': 'audio/mpeg',
  '.ico': 'image/x-icon',
  '.webmanifest': 'application/manifest+json',
  '.txt': 'text/plain; charset=utf-8',
  '.md': 'text/plain; charset=utf-8',
};
const COMPRESSIBLE = new Set(['.html', '.js', '.css', '.json', '.svg', '.txt', '.webmanifest']);

const cache = new Map(); // filePath -> { raw, gz, type }

function load(filePath) {
  if (cache.has(filePath)) return cache.get(filePath);
  let raw;
  try {
    const stat = fs.statSync(filePath);
    if (!stat.isFile()) return null;
    raw = fs.readFileSync(filePath);
  } catch {
    return null;
  }
  const ext = path.extname(filePath).toLowerCase();
  const entry = {
    raw,
    gz: COMPRESSIBLE.has(ext) ? zlib.gzipSync(raw, { level: 9 }) : null,
    type: TYPES[ext] || 'application/octet-stream',
  };
  cache.set(filePath, entry);
  return entry;
}

const server = http.createServer((req, res) => {
  if (handleWorlds(req, res)) return;
  if (req.url.startsWith('/api/')) return handleApi(req, res);
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.writeHead(405, { Allow: 'GET, HEAD' });
    return res.end();
  }
  const url = new URL(req.url, 'http://x');
  if (url.pathname === '/healthz') {
    res.writeHead(200, { 'Content-Type': 'text/plain' });
    return res.end('ok');
  }

  let rel;
  try { rel = decodeURIComponent(url.pathname); } catch { res.writeHead(400); return res.end(); } // (a bad %-escape)
  if (rel.endsWith('/')) rel += 'index.html';
  const filePath = path.normalize(path.join(ROOT, rel));
  if (!filePath.startsWith(ROOT)) {
    res.writeHead(403);
    return res.end();
  }

  let entry = load(filePath);
  let isIndex = false;
  if (!entry) {
    // Unknown paths fall back to the game page.
    entry = load(path.join(ROOT, 'index.html'));
    isIndex = true;
    if (!entry) {
      res.writeHead(500, { 'Content-Type': 'text/plain' });
      return res.end('Build missing: run `npm run build` first.');
    }
  }

  const immutable = rel.startsWith('/assets/') && !isIndex;
  const headers = {
    'Content-Type': entry.type,
    // music tracks don't change between deploys: let browsers keep them a day
    'Cache-Control': immutable ? 'public, max-age=31536000, immutable' : rel.startsWith('/music/') ? 'public, max-age=86400' : 'no-cache',
    'X-Content-Type-Options': 'nosniff',
    Vary: 'Accept-Encoding',
  };
  // byte ranges for audio (Safari streams <audio> with Range requests and won't play without them)
  const range = !entry.gz && /^bytes=(\d*)-(\d*)$/.exec(req.headers.range || '');
  if (!entry.gz) headers['Accept-Ranges'] = 'bytes';
  if (range) {
    const size = entry.raw.length;
    let start = range[1] === '' ? size - Number(range[2]) : Number(range[1]);
    let end = range[1] !== '' && range[2] !== '' ? Number(range[2]) : size - 1;
    start = Math.max(0, start); end = Math.min(end, size - 1);
    if (start > end || start >= size) {
      res.writeHead(416, { 'Content-Range': `bytes */${size}` });
      return res.end();
    }
    headers['Content-Range'] = `bytes ${start}-${end}/${size}`;
    headers['Content-Length'] = end - start + 1;
    res.writeHead(206, headers);
    return res.end(req.method === 'HEAD' ? undefined : entry.raw.subarray(start, end + 1));
  }
  const wantsGzip = entry.gz && /\bgzip\b/.test(req.headers['accept-encoding'] || '');
  const body = wantsGzip ? entry.gz : entry.raw;
  if (wantsGzip) headers['Content-Encoding'] = 'gzip';
  headers['Content-Length'] = body.length;
  res.writeHead(200, headers);
  res.end(req.method === 'HEAD' ? undefined : body);
});

// (the version being served, by its script's name: a page left open through an update has to load the new one to join in)
attachMp(server, { build: /assets\/(index-[\w-]+\.js)/.exec(load(path.join(ROOT, 'index.html'))?.raw.toString() || '')?.[1] });
server.keepAliveTimeout = 5000;
server.listen(PORT, () => console.log(`Acqua Lenta serving dist/ on :${PORT}`));

const shutdown = () => server.close(() => process.exit(0));
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
