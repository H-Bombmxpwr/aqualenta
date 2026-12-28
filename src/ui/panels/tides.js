// The tide planner: the next day of tides and weather, drawn on a canvas.
// Methods of UI (ui.js), mixed into its prototype.
import { fmtClock } from '../../environment/timeOfDay.js';

const $ = (id) => document.getElementById(id);

export const tidesPanel = {
  /**
   * the tide planner: pts [{t (h ahead), clock, h (m), kind}], marks (high/low/alta lines),
   * alta (m), block (m: the level at which your boat is stopped by the low bridges, or null)
   */
  renderTides({ pts, now, items, alta, block, stopped }) {
    const cv = $('td-chart'), g = cv.getContext('2d'), W = cv.width, H = cv.height;
    const L = 46, R = 12, T = 14, B = 40;
    const lo = -0.7, hi = 1.4;
    const X = (t) => L + (t / 24) * (W - L - R), Y = (h) => T + (1 - (h - lo) / (hi - lo)) * (H - T - B);
    g.clearRect(0, 0, W, H);
    g.font = '11px system-ui, sans-serif';
    // the weather forecast along the bottom
    const WX = { clear: '#8fb7c9', rain: '#5d6f7a', fog: '#a9a39a', storm: '#3d4650' };
    for (let i = 0; i < pts.length - 1; i++) { g.fillStyle = WX[pts[i].kind] || '#888'; g.fillRect(X(pts[i].t), H - B + 4, X(pts[i + 1].t) - X(pts[i].t) + 0.5, 8); }
    // levels
    g.strokeStyle = 'rgba(255,245,230,0.12)'; g.lineWidth = 1; g.fillStyle = 'rgba(255,245,230,0.55)'; g.textAlign = 'right'; g.textBaseline = 'middle';
    for (let h = -0.5; h <= 1.25; h += 0.25) { g.beginPath(); g.moveTo(L, Y(h)); g.lineTo(W - R, Y(h)); g.stroke(); if (Math.abs(h * 4 - Math.round(h * 4)) < 1e-6 && Math.round(h * 4) % 2 === 0) g.fillText(`${h >= 0 ? '+' : '−'}${Math.abs(h).toFixed(1)}`, L - 6, Y(h)); }
    // acqua alta band
    g.fillStyle = 'rgba(255,111,181,0.14)'; g.fillRect(L, T, W - L - R, Y(alta) - T);
    g.strokeStyle = 'rgba(255,111,181,0.7)'; g.setLineDash([5, 4]); g.beginPath(); g.moveTo(L, Y(alta)); g.lineTo(W - R, Y(alta)); g.stroke();
    if (block != null && block < hi) { g.strokeStyle = '#e6c35c'; g.beginPath(); g.moveTo(L, Y(block)); g.lineTo(W - R, Y(block)); g.stroke(); }
    g.setLineDash([]);
    // the water
    g.beginPath();
    pts.forEach((p, i) => (i ? g.lineTo(X(p.t), Y(p.h)) : g.moveTo(X(p.t), Y(p.h))));
    g.lineTo(X(24), Y(lo)); g.lineTo(X(0), Y(lo)); g.closePath();
    g.fillStyle = 'rgba(80,160,190,0.35)'; g.fill();
    g.beginPath();
    pts.forEach((p, i) => (i ? g.lineTo(X(p.t), Y(p.h)) : g.moveTo(X(p.t), Y(p.h))));
    g.strokeStyle = '#9fd6e8'; g.lineWidth = 2.2; g.stroke();
    // flooded stretches drawn pink on the line
    g.strokeStyle = '#ff6fb5'; g.lineWidth = 3;
    for (let i = 0; i < pts.length - 1; i++) if (pts[i].h > alta && pts[i + 1].h > alta) { g.beginPath(); g.moveTo(X(pts[i].t), Y(pts[i].h)); g.lineTo(X(pts[i + 1].t), Y(pts[i + 1].h)); g.stroke(); }
    // hours along the bottom
    g.fillStyle = 'rgba(255,245,230,0.7)'; g.textAlign = 'center'; g.textBaseline = 'top';
    for (let t = 0; t <= 24; t += 3) g.fillText(t === 0 ? 'now' : fmtClock(pts[Math.min(pts.length - 1, Math.round(t * 4))].clock), X(t), H - B + 16);
    // now
    g.fillStyle = '#fbf3e6'; g.beginPath(); g.arc(X(0), Y(pts[0].h), 4, 0, Math.PI * 2); g.fill();
    $('td-now').textContent = now + (stopped ? ' · the clock is stopped (Time menu): this is how the next day would go' : '');
    $('td-list').innerHTML = items.map((x) => `<li>${x}</li>`).join('');
  },
};
