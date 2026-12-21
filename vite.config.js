import { defineConfig } from 'vite';
import { handleApi } from './api.js';

// the daily leaderboard (api.js) in the dev server too, as server.js serves it in production
const leaderboard = {
  name: 'daily-leaderboard',
  configureServer(server) {
    server.middlewares.use((req, res, next) => { if (!req.url.startsWith('/api/') || !handleApi(req, res)) next(); });
  },
  configurePreviewServer(server) {
    server.middlewares.use((req, res, next) => { if (!req.url.startsWith('/api/') || !handleApi(req, res)) next(); });
  },
};

export default defineConfig({
  plugins: [leaderboard],
  build: { target: 'es2020', chunkSizeWarningLimit: 1500 },
  server: { host: true },
});
