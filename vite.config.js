import { defineConfig } from 'vite';
import { handleApi } from './api.js';
import { attachMp, handleWorlds } from './mp.js';

// the daily leaderboard (api.js) and the multiplayer relay (mp.js) in the dev server too, as server.js serves them
const api = (req, res, next) => { if (handleWorlds(req, res)) return; if (!req.url.startsWith('/api/') || !handleApi(req, res)) next(); };
const leaderboard = {
  name: 'daily-leaderboard',
  configureServer(server) {
    server.middlewares.use(api);
    if (server.httpServer) attachMp(server.httpServer);
  },
  configurePreviewServer(server) {
    server.middlewares.use(api);
    if (server.httpServer) attachMp(server.httpServer);
  },
};

export default defineConfig({
  plugins: [leaderboard],
  build: { target: 'es2020', chunkSizeWarningLimit: 1500 },
  server: { host: true },
});
