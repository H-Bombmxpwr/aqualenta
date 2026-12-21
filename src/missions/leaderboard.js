// The shared daily leaderboard (served by api.js): fetch a day's top tens,
// post a finished result (with the sprint's ghost, so others can race it),
// and fetch someone's ghost. Where there's no server (a static host, offline)
// every call just comes back empty and the daily panel says so.
import { settings, saveSettings } from '../core/settings.js';
import { decodeChallenge } from './ghost.js';

/** this browser's player id (random; it lets the server keep one entry per player) */
function pid() {
  if (!settings.pid) {
    settings.pid = Array.from(crypto.getRandomValues(new Uint8Array(9)), (b) => (b % 36).toString(36)).join('');
    saveSettings();
  }
  return settings.pid;
}

async function call(url, opts) {
  try {
    const r = await fetch(url, { ...opts, signal: AbortSignal.timeout(6000) });
    if (!r.ok) return { error: r.status };
    return await r.json();
  } catch { return { error: 'offline' }; }
}

export const Leaderboard = {
  /** { sprint: [{id, name, time, ghost}], delivery: [...] } or { error } */
  board(key) { return call(`/api/daily/${key}`); },

  /** post a result; ghostCode: the sprint run packed (ghost.js encodeChallenge). Returns { rank, of } or { error } */
  submit(key, event, time, ghostCode) {
    if (settings.shareDaily === false) return Promise.resolve({ error: 'off' });
    return call(`/api/daily/${key}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ event, time: +time.toFixed(2), name: settings.nick || '', pid: pid(), ghost: ghostCode || undefined }),
    });
  },

  /** someone's sprint ghost, unpacked for Ghosts.race, with their name: { run, name } or null */
  async ghost(key, id) {
    const r = await call(`/api/daily/${key}/ghost/${id}`);
    if (!r || r.error || !r.ghost) return null;
    const run = decodeChallenge(r.ghost);
    return run ? { run, name: r.name } : null;
  },
};
