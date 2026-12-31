// The smoke checks: each drives the running game through window.__game and throws if something's wrong.
// They run in order, in one page, on one fixed world (see SEED in run.mjs).
import { sleep, toOpenWater } from './browser.mjs';

const G = '__game';
const ok = (cond, msg) => { if (!cond) throw new Error(msg); };
const j = (v) => JSON.stringify(v);

async function boatState(page) {
  return page.ev(`(() => { const p = ${G}.player, s = ${G}.abilities.special; return { type: p.type, lift: +(p.lift || 0).toFixed(1), kn: p.forwardSpeed * 1.944, flying: !!(s && s.flying), onLand: !!(s && s.onLand) }; })()`);
}
const reset = (page) => page.ev(`(${G}.setBoat('dinghy'), ${G}.input.lever = 0, 1)`);
const throttle = (page, v) => page.ev(`(() => { const i = ${G}.input; i.lever = ${v}; i.leverUsed = true; return 1; })()`);
/** back to the start, so that a teleport after it gives the same place whatever was played before */
const home = (page) => page.ev(`(${G}._tpHistory = {}, ${G}.player.place(0, 0, 0), 1)`);
const teleport = async (page, kind) => { await page.ev(`(${G}.teleport('${kind}'), 1)`); await sleep(2500); };
/** the lake nearest where the game starts, at high water: room for a cruise ship, and deep enough to dive whatever the hour */
const deepLake = async (page) => {
  await page.ev(`import('/src/world/layout.js').then(({ findStart }) => { const g = ${G}, s = findStart(); g._tpHistory = {}; g.player.place(s.x, s.z, s.heading); g.tide.setMode('high'); return 1; })`);
  await teleport(page, 'lake');
};

/** at an attraction (src/attractions/): off to the nearest, into its ring, and E starts it */
const playAt = async (page, kind, id, boat = 'dinghy') => {
  // (their how-to cards read already: the check of the rings sees to those)
  await page.ev(`Promise.all([import('/src/attractions/game.js'), import('/src/attractions/attractions.js')]).then(([m, a]) => m.kept.set('how', Object.fromEntries(a.LIST.map((K) => [K.id, 1]))))`);
  await page.ev(`(${G}.setBoat('${boat}'), ${G}.input.lever = 0, 1)`);
  await home(page); // (from wherever the checks before left it, the nearest could be another one, set down out of sight of its ring)
  await teleport(page, kind);
  const at = `[...${G}.attractions.near.values()].find((A) => A.K.id === '${id}')`;
  await page.waitFor(() => page.ev(`!!${at}`), 8000, `the ring of ${id}`);
  await page.ev(`(() => { const g = ${G}, P = ${at}.place; g.player.place(P.x, P.z, P.h); g.player.updateVisual(0); g.world.buildAllNow(P.x, P.z); g.rig.snap(g.player); return 1; })()`);
  await sleep(900);
  const pr = JSON.parse(await page.ev(`JSON.stringify(${G}.abilities.prompt)`));
  ok(pr && pr.key, `stopped in the ring, the prompt should offer it: ${j(pr)}`);
  await page.ev(`(${G}.action('ability'), 1)`);
  await sleep(300);
  ok((await page.ev(`${G}.attractions.on && ${G}.attractions.on.C.id`)) === id, `E should start ${id}`);
};
const won = (page, id) => page.ev(`!!${G}.achievements.got['${id}']`);
/** hold these controls down in the game being played: { up, side, shift } */
const keys = (page, k) => page.ev(`(() => { const o = ${G}.attractions.on; window.__keys = ${j({ up: 0, side: 0, shift: false, ...k })}; if (o && !o.__held) { o.__held = 1; const u = o.update.bind(o); o.update = (dt) => u(dt, window.__keys); } return 1; })()`);

export const CHECKS = [
  ['speedboat shark jump stays in chase view and clears on E', async (page) => {
    await teleport(page, 'lake'); await toOpenWater(page, 50);
    await page.ev(`(() => { const g = ${G}, p = g.player; g.setBoat('speedboat'); p.vx = 0; p.vz = 12; p.heading = 0;
      g.action('ability'); window.__skierUpdate = g.abilities._skierUpdate; window.__skierStep = p.step;
      g.abilities._skierUpdate = () => {}; p.step = () => {};
      // (_blend(1): the boat drawn where it is. Then to the top of the first jump)
      g._blend(1); for (let i = 0; i < 900 && !(g.abilities.skier.jump >= 0.85); i++) window.__skierUpdate.call(g.abilities, 1/60, p);
      p.vx = p.vz = 0; g.rig.mode = 'chase'; g.rig.orbitYaw = g.rig.orbitPitch = 0; g.rig.snap(p);
    })()`);
    try {
      const state = await page.ev(`({ y: ${G}.abilities.skier.y, sharks: ${G}.abilities.skierSharks.filter(s => s.visible).length })`);
      ok(state.y > 2 && state.sharks === 3, `no shark-jump apex: ${j(state)}`);
      for (const [width, height] of [[1280, 800], [390, 844]]) {
        await page.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false }); await sleep(200);
        // (the jump over again at this size: how far out he and the sharks are goes by the window's shape)
        const visible = await page.ev(`(() => { const g = ${G}, s = g.abilities.skier; g.player.vz = 12; s.jump = null; s.wait = 0;
          for (let i = 0; i < 900 && !(s.jump >= 0.85); i++) window.__skierUpdate.call(g.abilities, 1/60, g.player);
          g.player.vz = 0; g.rig.snap(g.player); g.camera.updateMatrixWorld();
          return [g.abilities.skierMesh, ...g.abilities.skierSharks, g.player.root].filter(Boolean).every(o => {
            const v = o.position.clone(); v.y += o === g.abilities.skierMesh ? 0.8 : 0; v.project(g.camera);
            return Math.abs(v.x) < .9 && Math.abs(v.y) < .9 && v.z > -1 && v.z < 1;
          }); })()`);
        ok(visible, `skier/sharks outside chase frame at ${width}x${height}`);
      }
      const towDistance = await page.ev(`(() => { const g = ${G}, p = g.player, A = g.abilities;
        p.vz = 46;
        for (let i = 0; i < 120; i++) { p.z += 46/60; g._blend(1); window.__skierUpdate.call(A, 1/60, p); }
        p.vz = 0; return Math.hypot(p.x - A.skier.x, p.z - A.skier.z);
      })()`);
      ok(towDistance < 12, `tow stretches out of view at full speed: ${towDistance}`);
      // a 120 Hz screen: every other frame falls between two physics steps, and he must keep his place behind the boat as drawn
      const shake = await page.ev(`(() => { const g = ${G}, p = g.player, A = g.abilities; let was = null, most = 0;
        p.vz = 46;
        for (let i = 0; i < 120; i++) {
          if (i % 2) g._blend(1); else { p.px = p.x; p.pz = p.z; p.ph = p.heading; p.z += 46/60; g._blend(0.5); }
          window.__skierUpdate.call(A, 1/120, p);
          const back = p.rz - A.skierMesh.position.z;
          if (was != null) most = Math.max(most, Math.abs(back - was));
          was = back;
        }
        p.vz = 0; return most;
      })()`);
      ok(shake < 0.1, `the skier shakes ${shake} m a frame against the boat between physics steps`);
      const landed = await page.ev(`(() => { const g = ${G}, p = g.player, A = g.abilities; p.vz = 12;
        for (let i = 0; i < 50; i++) window.__skierUpdate.call(A, 1/60, p);
        p.vz = 0; return A.skier.jump == null && A.skier.y < .5 && A.skierSharks.every(s => !s.visible);
      })()`);
      ok(landed, 'skier or sharks did not settle after landing');
      const wait = await page.ev(`${G}.abilities.skier.wait`);
      ok(wait > 6, `the next jump comes too soon after the last: ${wait} s`);
      await page.ev(`(() => { const g = ${G}; g.action('ability'); })()`);
      ok(await page.ev(`!${G}.abilities.skier && !${G}.player.camExtra && !${G}.player.camLookBack && ${G}.abilities.skierSharks.every(s => !s.parent)`), 'stunt/camera survives E off');
      await page.ev(`(${G}.action('ability'), ${G}.setBoat('dinghy'), 1)`);
      ok(await page.ev(`!${G}.abilities.skier && ${G}.abilities.skierSharks.every(s => !s.parent) && !${G}.player.camLookBack`), 'stunt survives boat switch');
    } finally {
      await page.ev(`(() => { const g = ${G}; g.abilities._skierUpdate = window.__skierUpdate; g.player.step = window.__skierStep; g.abilities._skierOff(); })()`);
      await page.send('Emulation.clearDeviceMetricsOverride'); await reset(page);
    }
  }],

  ['playtest carrier tops out at 30 knots with and without boost', async (page) => {
    const speeds = await page.ev(`(() => { const g = ${G}; g.setBoat('carrier'); const p = g.player, speeds = [];
      for (const boost of [false, true]) { p.vx = p.vz = 0; p.noWalls = p.fixedAttitude = p.unlimitedBoost = true; p.chop = 0;
        for (let i = 0; i < 12000; i++) p.step(1/60, { throttle: 1, steer: 0, boost });
        speeds.push(p.forwardSpeed * 1.944);
      }
      g.setBoat('dinghy'); return speeds;
    })()`);
    ok(speeds.every(v => v > 29.8 && v <= 30.01), `carrier speeds: ${j(speeds)}`);
  }],
  ['playtest collected lions leave marked empty pedestals and need no delivery', async (page) => {
    const result = await page.ev(`(() => { const g = ${G}, L = g.lions, was = JSON.stringify(L.data), l = L.list.find(l => l.rio && !l.gold); if (!l) throw Error('No canal lion');
      try { L.data.core = L.data.core.filter(id => id !== 'rio'); L._found(l); L.quay.update(0, g.player);
        return { gone: !l.mesh.visible, marker: l.collected.visible, pedestal: l.root.children[0].visible, home: L.quay.home.includes('rio'), fee: g._teleportFee('lionQuay') };
      } finally { L.data = JSON.parse(was); L._save(); L._setupClues(); }
    })()`);
    ok(result.gone && result.marker && result.pedestal && result.home && result.fee === 0, j(result));
  }],
  ['playtest gondola uses continuous throttle without the rhythm game', async (page) => {
    await reset(page); await teleport(page, 'lake');
    await page.ev(`(${G}.setBoat('gondola'), 1)`);
    await throttle(page, 1); await sleep(4000);
    ok(await page.ev(`${G}.player.forwardSpeed > 1`), 'holding throttle must keep rowing');
    ok(await page.ev(`!document.getElementById('row-meter') && !document.getElementById('touch-row')`), 'rhythm controls remain');
    await reset(page);
  }],
  ['playtest preview water respects open hull masks', async (page) => {
    await page.ev(`(${G}.ui.openMenu('boats-menu'), 1)`);
    await page.waitFor(() => page.ev(`!!${G}.boatPreview.boat`), 3000, 'boat preview');
    const order = await page.ev(`(() => { const b = ${G}.boatPreview; b.update('skiff'); const masks = []; b.boat.root.traverse(o => { if (o.material?.colorWrite === false) masks.push(o.renderOrder); }); return { masks, water: b.stage.children.filter(o => o.material === b.stageMaterials.water).map(o => o.renderOrder) }; })()`);
    ok(order.masks.length && order.water.every(w => order.masks.every(m => w > m)), `preview water draws over the open hull floor: ${j(order)}`);
    await page.ev(`(${G}.ui.closeMenu(), 1)`);
  }],
  ['playtest jump wakes stop in the air and resume after a landing splash', async (page) => {
    await reset(page);
    await toOpenWater(page, 50);
    for (const type of ['dinghy', 'steamboat']) {
      await page.ev(`(() => { const g = ${G}; g.setBoat('${type}'); g.player.vz = 8; g.player.hop(5.2); return 1; })()`);
      await sleep(180);
      const state = await page.ev(`({ air: ${G}.player.air, wake: ${G}.wake.on })`);
      ok(state.air > 0 && !state.wake, `${type} emits a wake in the air: ${j(state)}`);
      const splash = await page.ev(`(() => { const g = ${G}; g.spray.clear(); g.player.air = 0; g.player.airVel = 0; g.player.landed = 2; g.abilities.update(1/60, g.player); return Array.from(g.spray.life).some(v => v > 0); })()`);
      ok(splash, `${type} needs a small landing splash`);
    }
    await reset(page);
  }],
  ['automatic touchdown completes without a crash on carriers and fortress runways', async (page) => {
    await reset(page);
    await home(page);
    await teleport(page, 'seaFortress');
    const results = await page.ev(`(() => {
      const g = ${G}, results = [];
      const runway = g.fortress.runwayNear(g.player.x, g.player.z, 6000);
      for (const hz of [30, 60, 120, 144]) for (const kind of ['carrier', 'runway']) for (const type of ['jet', 'rocket']) {
        const dt = 1 / hz;
        g.setBoat(type);
        if (kind === 'carrier') g.carrierDeck._put(...g.carrierDeck._spotNear(runway.x, runway.z, 0));
        const B = kind === 'carrier' ? g.carrierDeck.base : runway, T = B.touch(), p = g.player, S = g.abilities.special;
        p.place(T.x - Math.sin(T.h) * 1500, T.z - Math.cos(T.h) * 1500, T.h);
        S.alt = p.lift = 160; p.vx = Math.sin(T.h) * 140; p.vz = Math.cos(T.h) * 140;
        g.world.buildAllNow(B.x, B.z);
        const C = S.home, crash = C.crash;
        let failure = null;
        C.crash = (p, msg) => { failure = { msg, left: S.toGo, alt: S.alt, deck: B.deckY, phase: S.phase }; };
        try {
          S.landHome(B);
          let acc = 0;
          for (let n = 0; n < hz * 120 && !failure && S.phase !== 'wire'; n++) {
            acc += dt;
            while (acc >= 1 / 60) { acc -= 1 / 60; p.step(1 / 60, g.abilities.preStep(1 / 60, p, { throttle: 0, steer: 0, boost: false })); }
            S.update(dt, p);
          }
          results.push({ hz, kind, type, phase: S.phase, failure });
        } finally { C.crash = crash; }
      }
      g.setBoat('dinghy');
      return results;
    })()`);
    ok(results.every((r) => !r.failure && r.phase === 'wire'), `touchdown failed: ${j(results)}`);
  }],
  ['the game starts', async (page) => {
    ok(await page.ev(`!!(${G} && ${G}.started)`), 'not started');
    const cells = await page.ev(`${G}.world.cells.size`);
    ok(cells > 20, `only ${cells} cells built`);
  }],

  ['at speed, the city ahead appears once (built past the fog, it starts hidden, with no blink)', async (page) => {
    // a fast boat's streaming builds cells out past the fog: shown until the next cull, they stood as flat
    // fog-coloured shapes against the sky, vanished, then came back
    const r = JSON.parse(await page.ev(`(async () => { const { cellParts } = await import('/src/world/cell.js'); const W = ${G}.world, p = ${G}.player;
      W.cull({ x: p.x, z: p.z }, 300);
      const a = W.center[0] + 30, b = W.center[1]; // (a cell some 2 km out, well past the fog)
      W._place(a, b, 0, cellParts(a, b, 0));
      const k = a + ',' + b, c = W.cells.get(k);
      const out = { shown: c.shown, meshes: c.meshes.every((m) => !m.visible) };
      W._dispose(c); W.cells.delete(k);
      W.cull(${G}.camera.position, ${G}.atmosphere.fogFar);
      return JSON.stringify(out); })()`));
    ok(!r.shown && r.meshes, `a cell built past the fog was drawn until the next cull: ${j(r)}`);
  }],

  ['blocks hidden behind others are left out of the picture, and it looks exactly the same', async (page) => {
    // the same moment drawn with and without them, all the way round, from each place: not a pixel may differ (skyline.js)
    let left = 0, asked = 0;
    for (const to of ['grand', 'campo', 'bridge', 'arsenale', 'lake']) {
      await teleport(page, to);
      const r = JSON.parse(await page.ev(`(() => {
        const g = ${G}, W = g.world, r = g.renderer, gl = r.getContext(), w = gl.drawingBufferWidth, h = gl.drawingBufferHeight, cam = g.camera.clone();
        const shot = (on) => { W.hides = on; r.render(g.scene, cam); const px = new Uint8Array(w * h * 4); gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, px); return new Uint32Array(px.buffer); };
        const bad = []; let left = 0, asked = 0;
        for (const y of [1.6, 4.5, 18]) for (let k = 0; k < 8; k++) {
          const a = (k / 8) * Math.PI * 2 + 0.2;
          cam.position.set(g.player.x, y, g.player.z); cam.lookAt(g.player.x + Math.sin(a) * 30, y + 1, g.player.z + Math.cos(a) * 30); cam.updateMatrixWorld();
          const A = shot(false), B = shot(true);
          let n = 0; for (let i = 0; i < A.length; i++) if (A[i] !== B[i]) n++;
          if (n) bad.push([y, k, n]);
          for (const c of W.cells.values()) if (c.shown) { asked++; if (c.hidden) left++; }
        }
        return JSON.stringify({ bad, left, asked }); })()`));
      ok(!r.bad.length, `${to}: the picture changes when hidden blocks are left out [height, way, pixels]: ${j(r.bad)}`);
      left += r.left; asked += r.asked;
    }
    ok(left > asked * 0.3, `only ${left} of ${asked} blocks were left out`);
    await reset(page);
  }],

  ['every boat can be taken out', async (page) => {
    await teleport(page, 'lake');
    const order = await page.ev(`import('/src/boats/playerBoats.js').then((m) => m.BOAT_ORDER)`);
    ok(order.length >= 15, `only ${order.length} boats`);
    for (const t of order) {
      await page.ev(`(${G}.setBoat('${t}'), 1)`);
      await sleep(250);
      const s = await boatState(page);
      ok(s.type === t, `asked for ${t}, got ${s.type}`);
    }
    await reset(page);
  }],

  ['the boat shop tabs: a whole outfit tried on, bought together, or taken off; cards and a standing skipper', async (page) => {
    await reset(page);
    const out = await page.ev(`(async () => {
      const g = ${G}, { settings, saveSettings } = await import('/src/core/settings.js'), { BOAT_ORDER, BIG_SHIPS } = await import('/src/boats/playerBoats.js');
      const keep = { paint: settings.paint, skipper: settings.skipper, bought: settings.bought, skipBoats: settings.skipBoats }, purse = g.jobs.earned, out = {};
      const wait = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      const pick = async (part, value) => { document.querySelector('[data-part="' + part + '"] [data-v="' + value + '"]').click(); await wait(); };
      const tab = async (name) => { document.querySelector('[data-boat-tab="' + name + '"]').click(); await wait(); };
      try {
        Object.assign(settings, { paint: {}, skipper: null, bought: {} }); g._repaint(); g.jobs.earned = 2000;
        g.ui.openMenu('boats-menu'); await tab('boats');
        out.cards = [...document.querySelectorAll('#m-boat button[data-v]')].map((b) => ({ type: b.dataset.v, loaded: b.querySelector('img').naturalWidth > 0 }));
        out.types = [...BOAT_ORDER, ...BIG_SHIPS];
        document.querySelector('[data-group="2"]').click(); document.querySelector('#m-boat .bg-rot[data-g="2"]').click();
        out.groupKept = document.querySelector('[data-group="2"]').getAttribute('aria-pressed') === 'true';
        await tab('skipper');
        out.standing = g.boatPreview.boat.type === 'skipper';
        const before = JSON.stringify(settings.skipper);
        await pick('hat', 'captain'); await pick('top', 'jacket'); await pick('face', 'shades');
        out.tried = { count: g.ui.trying.length, unchanged: JSON.stringify(settings.skipper) === before, look: JSON.parse(g.boatPreview.key)[3], price: document.getElementById('shop-what').textContent, disabled: document.getElementById('shop-buy').disabled };
        document.getElementById('shop-buy').click(); out.noPartial = g.jobs.earned === 2000 && Object.keys(settings.bought).length === 0;
        await pick('hat', 'straw'); out.replaced = g.ui.trying.length === 3 && g.ui.trying.find((it) => it.part === 'hat').v === 'straw';
        await pick('shirt', '#8e1f24'); out.freeKept = g.ui.trying.length === 3;
        await tab('extras'); await pick('awning', 'red'); await tab('skipper');
        g.jobs.earned = 4000; g.ui.renderShop('dinghy', g.lions.count); document.getElementById('shop-buy').click(); await wait();
        out.bought = { money: g.jobs.earned, skipper: settings.skipper, awning: settings.paint.dinghy.awning, clear: !g.ui.trying, owned: Object.keys(settings.bought).length };
        await pick('hat', 'tricorn'); await pick('face', 'scarf'); document.getElementById('shop-no').click(); await wait();
        out.removed = !g.ui.trying && settings.skipper.hat === 'straw' && JSON.parse(g.boatPreview.key)[3].hat === 'straw';
        await pick('hat', 'tricorn'); g.setBoat('skiff'); out.switched = !g.ui.trying && settings.skipper.hat === 'straw';
        await tab('paint'); out.oneTab = document.querySelectorAll('#boats-menu [role=tabpanel]:not([hidden])').length === 1;
        g.setBoat('minisub'); await tab('skipper'); g.jobs.earned = 2000; await pick('hat', 'tricorn');
        const ability = g.abilities.special; document.getElementById('shop-buy').click();
        out.keptAbility = ability === g.abilities.special;
        g.setBoat('barge'); await tab('extras');
        out.earnedClickable = getComputedStyle(document.querySelector('#paint-figure-seg button')).pointerEvents !== 'none' && getComputedStyle(document.querySelector('#paint-lantern-seg button')).pointerEvents !== 'none';
      } finally { Object.assign(settings, keep); g.jobs.earned = purse; g.ui.closeMenu(); g.ui._boatTab('boats'); g.setBoat('dinghy'); g._repaint(); saveSettings(); }
      return out;
    })()`);
    ok(j(out.cards.map((b) => b.type)) === j(out.types) && out.cards.every((b) => b.loaded), `the public fleet's cards should all load: ${j(out.cards)}`);
    ok(out.standing && out.oneTab && out.groupKept && out.earnedClickable, `tabs, group, earned extras or standing skipper missing: ${j(out)}`);
    ok(out.tried.count === 3 && out.tried.unchanged && out.tried.look.hat === 'captain' && out.tried.look.top === 'jacket' && out.tried.look.face === 'shades' && /€2,600/.test(out.tried.price) && out.tried.disabled && out.noPartial, `outfit preview or affordability failed: ${j(out)}`);
    ok(out.replaced && out.freeKept && out.bought.money === 900 && out.bought.awning === 'red' && out.bought.skipper.hat === 'straw' && out.bought.skipper.top === 'jacket' && out.bought.skipper.face === 'shades' && out.bought.owned === 4 && out.bought.clear, `Buy all should apply the whole look once: ${j(out)}`);
    ok(out.removed && out.switched && out.keptAbility, `unpaid choices should be cleared; buying clothes should keep the boat's ability: ${j(out)}`);
  }],

  ['the boat shop: tried on before it’s paid for, dear things stay out of reach, bought once for every boat, worn and kept', async (page) => {
    await reset(page);
    const s = JSON.parse(await page.ev(`(async () => {
      const g = ${G}, $ = (q) => document.querySelector(q), { settings } = await import('/src/core/settings.js'), purse = g.jobs.earned, was = JSON.stringify([settings.paint || {}, settings.skipper || null, settings.bought || null]), out = {};
      const wait = () => new Promise((r) => setTimeout(r, 250)), press = async (part, v) => { $('[data-part=' + part + '] [data-v="' + v + '"]').click(); await wait(); };
      const parts = (b) => { let n = 0; b.decor.traverse(() => n++); return n; };
      try {
        settings.bought = null; g.jobs.earned = 1000; g.ui.openMenu('boats-menu'); await wait();
        const bare = [parts(g.player), parts(g.boatPreview.boat)];
        await press('awning', 'red');
        out.tried = [parts(g.player) === bare[0], parts(g.boatPreview.boat) > bare[1], $('#shop-what').textContent, $('#shop-buy').disabled, g.jobs.earned];
        await press('awning', 'brocade'); out.dear = [$('#shop-buy').disabled, $('#shop-what').textContent];
        await press('awning', 'red'); $('#shop-buy').click(); await wait();
        out.bought = [g.jobs.earned, parts(g.player) > bare[0], settings.paint.dinghy.awning, $('#shop-bar').classList.contains('hidden'), $('[data-part=awning] [data-v=red]').textContent];
        g.jobs.earned = 9000;
        for (const [p, v] of [['lamp', 'paper'], ['finish', 'gloss'], ['hat', 'tricorn'], ['face', 'shades'], ['top', 'jacket']]) { await press(p, v); $('#shop-buy').click(); await wait(); }
        out.all = [settings.paint.dinghy, settings.skipper, g.jobs.earned, g.player.tilt.children[0].material !== g.boatMat];
        await press('hat', 'captain'); g.ui.closeMenu(); await wait(); out.shut = settings.skipper.hat; // (tried on only: gone with the menu)
        g.setBoat('skiff'); g.ui.openMenu('boats-menu'); await wait(); await press('awning', 'red'); out.skiff = [settings.paint.skiff.awning, g.jobs.earned];
        for (const t of ['gondola', 'runabout', 'speedboat', 'topo', 'vaporetto', 'fanboat', 'duck', 'seaplane', 'minisub']) { g.setBoat(t); await wait(); for (const p of ['awning', 'lamp']) if (!$('#shop-' + p).classList.contains('hidden')) await press(p, p === 'lamp' ? 'paper' : 'red'); }
      } finally { const [p, k, b] = JSON.parse(was); Object.assign(settings, { paint: p, skipper: k, bought: b }); g.ui.closeMenu(); g.setBoat('dinghy'); g.jobs.earned = purse; g._repaint(); (await import('/src/core/settings.js')).saveSettings(); }
      return JSON.stringify(out); })()`));
    ok(j(s.tried) === j([true, true, 'Red stripes · €900', false, 1000]), `an awning not paid for should be on the model only: ${j(s)}`);
    ok(s.dear[0] && /you have €1,000/.test(s.dear[1]), `what the purse can't cover can't be bought: ${j(s)}`);
    ok(j(s.bought) === j([100, true, 'red', true, 'Red stripes']), `bought, it should be on, paid, with no price left on it: ${j(s)}`);
    ok(s.all[0].lamp === 'paper' && s.all[0].finish === 'gloss' && s.all[1].hat === 'tricorn' && s.all[1].top === 'jacket' && s.all[2] === 9000 - 700 - 2500 - 1200 - 400 - 1500 && s.all[3], `the lantern, the finish and the clothes: ${j(s)}`);
    ok(s.shut === 'tricorn' && j(s.skiff) === j(['red', 2700]), `a hat tried on should go with the menu, and the awning be free on another boat: ${j(s)}`);
  }],

  ['the Boats menu shows your boat beside it, repainted as you paint (flag, lettering and name each boat\u2019s own), turned by dragging', async (page) => {
    const look = () => page.ev(`(() => { const P = ${G}.boatPreview, el = document.getElementById('boat-preview');
      return JSON.stringify({ open: P.open, seen: !el.classList.contains('hidden'), type: P.boat && P.boat.type, id: P.boat && P.boat.root.id, yaw: P.boat && +P.boat.root.rotation.y.toFixed(2), canvas: !!el.querySelector('canvas') }); })()`).then(JSON.parse);
    await page.ev(`(${G}.switchBoat('runabout'), ${G}.ui.openMenu('boats-menu'), 1)`); await sleep(400);
    const a = await look();
    ok(a.open && a.seen && a.canvas && a.type === 'runabout' && Math.abs(a.yaw - (315 * Math.PI) / 180) < 0.02, `the model isn't there, three-quarter on: ${j(a)}`);
    await page.ev(`(document.querySelector('#paint-shop [data-part=hull] button:nth-child(4)').click(), 1)`); await sleep(300);
    const b = await look();
    ok(b.id !== a.id, 'repainting didn\u2019t rebuild the model');
    // a drag 90 px to the right turns it 45 degrees
    const box = JSON.parse(await page.ev(`JSON.stringify(document.querySelector('#boat-preview .bp-view').getBoundingClientRect())`));
    const [mx, my] = [box.x + box.width / 2, box.y + box.height / 2];
    await page.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: mx, y: my, button: 'left', clickCount: 1 });
    for (let i = 1; i <= 6; i++) await page.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: mx + i * 15, y: my, button: 'left', buttons: 1 });
    await page.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: mx + 90, y: my, button: 'left', clickCount: 1 });
    const c = await look();
    ok(Math.min(Math.abs(c.yaw), Math.abs(c.yaw - 2 * Math.PI)) < 0.1, `a drag didn't turn it about 45 degrees on from 315: ${j(c)}`);
    // the flag, the lettering and the name are the runabout's own: the dinghy keeps its own; then Apply to all
    // paints the name on every boat (the dinghy too)
    const fl = JSON.parse(await page.ev(`(async () => { const { paintFor } = await import('/src/boats/paint.js');
      const f = [...document.querySelectorAll('#paint-shop [data-part=flag] button')].find((b) => b.dataset.v && !b.disabled);
      f.click(); document.querySelector('#paint-shop [data-part=letters] button:nth-child(4)').click();
      const i = document.getElementById('paint-name'); i.value = 'Smoke Test'; i.dispatchEvent(new Event('change'));
      const run = { ...paintFor('runabout') }, din = { ...paintFor('dinghy') };
      document.getElementById('paint-name-all').click();
      return JSON.stringify({ want: f.dataset.v, run, din, after: paintFor('dinghy').name || '' }); })()`));
    ok(fl.run.flag === fl.want && fl.run.letters && fl.din.flag !== fl.want && !fl.din.letters, `the flag or lettering isn't the boat's own: ${j(fl)}`);
    ok(fl.run.name === 'Smoke Test' && !fl.din.name && fl.after === 'Smoke Test', `the name isn't the boat's own, or Apply to all didn't paint it on every boat: ${j(fl)}`);
    await page.ev(`(async () => { const { nameAll } = await import('/src/boats/paint.js'); nameAll(''); ${G}._repaint(); return 1; })()`); // (the rest of the run unnamed, as before)
    await page.ev(`(${G}.ui.closeMenu(), 1)`); await sleep(200);
    ok(!(await look()).seen, 'the model stayed after the menu closed');
  }],

  ['every teleport lands on the water', async (page) => {
    const kinds = ['lake', 'island', 'lighthouse', 'grand', 'cathedral', 'bridge', 'shipyard', 'campo',
      ...(await page.ev(`import('/src/world/regions/index.js').then((m) => Object.keys(m.KINDS))`))];
    const bad = [];
    for (const k of kinds) {
      await teleport(page, k);
      const d = await page.ev(`import('/src/world/layout.js').then((m) => m.sdfWorld(${G}.player.x, ${G}.player.z))`);
      if (!(d > 0)) bad.push(`${k} (${d.toFixed(1)} m)`);
    }
    ok(!bad.length, `on land after: ${bad.join(', ')}`);
  }],

  ['the seaplane takes off and lands', async (page) => {
    await reset(page);
    await teleport(page, 'lake');
    await page.ev(`(${G}.setBoat('seaplane'), 1)`);
    await sleep(500);
    // turned to the longest clear run of water (teleports pick a different spot each time)
    await page.ev(`import('/src/world/layout.js').then(({ sdfWorld }) => { const p = ${G}.player; let best = p.heading, run = 0; for (let k = 0; k < 32; k++) { const h = (k / 32) * Math.PI * 2; let d = 0; while (d < 600 && sdfWorld(p.x + Math.sin(h) * d, p.z + Math.cos(h) * d) > 14) d += 10; if (d > run) { run = d; best = h; } } p.place(p.x, p.z, best); p.vx = Math.sin(best) * 32; p.vz = Math.cos(best) * 32; return run; })`);
    await throttle(page, 1);
    await sleep(300); // (the speed counts once a physics step has run)
    await page.ev(`(${G}.action('ability'), 1)`);
    await sleep(6000);
    let s = await boatState(page);
    ok(s.flying && s.lift > 30, `not flying after take-off: ${j(s)} · ${await page.ev("document.getElementById('toast').textContent")}`);
    await page.ev(`(${G}.action('ability'), 1)`);
    await throttle(page, 0.5);
    await page.waitFor(async () => !(await boatState(page)).flying, 60000, 'the seaplane to land');
    s = await boatState(page);
    ok(s.lift < 2, `landed but lift ${s.lift}`);
    await reset(page);
  }],

  ['the helicopter lifts off, flies and lands', async (page) => {
    await teleport(page, 'port');
    await page.ev(`(${G}.setBoat('heli'), 1)`);
    await sleep(500);
    await page.ev(`(${G}.action('ability'), 1)`);
    await sleep(9000);
    let s = await boatState(page);
    ok(s.flying && s.lift > 60, `not up at cruising height: ${j(s)}`);
    await throttle(page, 1);
    await sleep(4000);
    s = await boatState(page);
    ok(s.kn > 30, `not flying forward: ${j(s)}`);
    await throttle(page, 0);
    await page.ev(`(${G}.action('ability'), 1)`);
    await page.waitFor(async () => !(await boatState(page)).flying, 60000, 'the helicopter to land');
    await reset(page);
  }],

  ['the submarine dives, swaps under water, and stops at periscope depth in a canal', async (page) => {
    const sub = () => page.ev(`(() => { const p = ${G}.player, s = ${G}.abilities.special; return { type: p.type, lift: +(p.lift || 0).toFixed(1), kn: p.forwardSpeed * 1.944, level: s && s.level, allowed: s && s.allowed, sub: !!p.submerged }; })()`);
    const E = () => page.ev(`(${G}.action('ability'), 1)`);
    await teleport(page, 'lake');
    await page.ev(`(${G}.setBoat('minisub'), 1)`);
    await sleep(800);
    let s = await sub();
    ok(s.allowed === 2, `a lake should be deep enough to dive: ${j(s)}`);
    // the dive panel over the speedometer: green on a lake
    const dive = () => page.ev(`(() => { const e = document.getElementById('dive'); return { shown: !e.classList.contains('hidden'), light: document.getElementById('dv-light').className, under: +document.getElementById('dv-under').textContent }; })()`);
    await sleep(400);
    let d = await dive();
    ok(d.shown && /\bgo\b/.test(d.light) && d.under > 5, `the dive panel isn't green over a lake: ${j(d)}`);
    await E();
    await sleep(3000);
    s = await sub();
    ok(s.level === 1 && s.lift < -1.2 && s.lift > -2.5, `not at periscope depth: ${j(s)}`);
    await E();
    await sleep(12000);
    s = await sub();
    ok(s.level === 2 && s.lift < -8 && s.sub, `did not dive deep: ${j(s)}`);
    await throttle(page, 1);
    await sleep(3000);
    s = await sub();
    ok(s.kn > 6 && s.sub, `not driving under water: ${j(s)}`);
    await throttle(page, 0);
    await page.ev(`(${G}.action('cycleBoat'), 1)`);
    await sleep(800);
    s = await sub();
    ok(s.type === 'tourist' && s.sub, `V under water should swap to the tourist sub, still under: ${j(s)}`);
    await E(); await E(); // (back up: deep -> periscope -> surface)
    await page.waitFor(async () => (await sub()).lift > -0.2, 30000, 'the sub to surface');
    // a city canal (found from the world's own distance to land: 4-9 m from the quays both sides): periscope
    // depth, and no deeper
    await page.ev(`(${G}.setBoat('minisub'), 1)`);
    const spot = await page.ev(`(async () => {
      const { sdfWorld } = await import('/src/world/layout.js');
      const p = ${G}.player;
      for (let r = 20; r < 1500; r += 15)
        for (let a = 0; a < 6.28; a += 0.2) {
          const x = p.x + Math.cos(a) * r, z = p.z + Math.sin(a) * r, d = sdfWorld(x, z);
          if (d > 4 && d < 9 && sdfWorld(x + 20, z) < 25 && sdfWorld(x, z + 20) < 25) { p.place(x, z, p.heading); return [x, z, d]; }
        }
      return null;
    })()`);
    ok(spot, 'no city canal within 1.5 km');
    await sleep(800);
    await E();
    await sleep(3000);
    await E(); // (asks for deep: a canal can't, so it goes back up instead)
    s = await sub();
    ok(s.allowed <= 1, `a canal let it dive deep: ${j(s)}`);
    d = await dive();
    ok(d.shown && /\b(mid|stop)\b/.test(d.light), `the dive panel is green in a canal: ${j(d)}`);
    await sleep(6000);
    s = await sub();
    ok(s.lift > -3, `went deeper than periscope depth in a canal: ${j(s)}`);
    await reset(page);
    await sleep(500);
    ok(!(await dive()).shown, 'the dive panel stayed up out of the sub');
  }],

  ['L: the card of hidden boats; 3 is the yellow submarine, with its song, and it dives as the other subs do', async (page) => {
    const card = () => page.ev(`JSON.stringify({ open: ${G}.ui.shipPickOpen, title: document.querySelector('#ship-pick small').textContent, b: [...document.querySelectorAll('#ship-pick .sp-row button')].map((e) => e.textContent) })`).then(JSON.parse);
    const st = () => page.ev(`(async () => { const { settings } = await import('/src/core/settings.js'); const p = ${G}.player, s = ${G}.abilities.special; return JSON.stringify({ type: p.type, lift: +(p.lift || 0).toFixed(1), level: s && s.level, sub: !!p.submerged, song: ${G}.subMusic.playing, party: ${G}.partyMusic.playing, home: settings.boat }); })()`).then(JSON.parse);
    await home(page);
    await teleport(page, 'lake');
    await page.ev(`(${G}.setBoat('dinghy'), 1)`);
    await page.ev(`(${G}.action('party'), 1)`);
    let c = await card();
    ok(c.open && c.title === 'Hidden boats' && c.b.length === 9 && /Yacht/.test(c.b[0]) && /Ocean liner/.test(c.b[1]) && /A submarine that is yellow/.test(c.b[2]) && /Black galleon/.test(c.b[3]) && /Iron Runner/.test(c.b[4]) && /Fishing boat/.test(c.b[5]) && /Tour boat/.test(c.b[6]) && /Lifeboat/.test(c.b[7]) && /Steamboat/.test(c.b[8]), `L should open the hidden boats: ${j(c)}`);
    await page.ev(`(window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Digit3' })), 1)`);
    await sleep(600);
    let s = await st();
    ok(s.type === 'yellowsub' && s.song && !s.party && s.home !== 'yellowsub' && !(await card()).open, `3 should give the yellow sub, its song on (and not your saved boat): ${j(s)}`);
    // aboard it, the card offers the way back; L again closes it
    await page.ev(`(${G}.action('party'), 1)`);
    c = await card();
    ok(c.b.length === 10 && /^0 Back to the/.test(c.b[9]) && /aboard/.test(c.b[2]), `aboard a hidden boat, the card should offer the way back: ${j(c)}`);
    await page.ev(`(${G}.action('party'), 1)`);
    ok(!(await card()).open, 'L again should close the card');
    // E, E: periscope depth, then deep, as the other subs; V down there swaps to a small sub, still under
    await page.ev(`(${G}.action('ability'), 1)`);
    await sleep(3000);
    ok(await page.ev(`!!${G}.achievements.got.hidSub`), 'diving the yellow sub should win its trophy');
    await page.ev(`(${G}.action('ability'), 1)`);
    await sleep(12000);
    s = await st();
    ok(s.type === 'yellowsub' && s.level === 2 && s.lift < -8 && s.sub, `the yellow sub should dive deep on a lake: ${j(s)}`);
    // down there the card offers submarines only: no surface boat, not even your own
    await page.ev(`(${G}.action('party'), 1)`);
    const down = await page.ev(`JSON.stringify([...document.querySelectorAll('#ship-pick .sp-row button')].filter((b) => !b.disabled).map((b) => b.dataset.v))`).then(JSON.parse);
    ok(down.every((t) => t === 'yellowsub'), `under water only the submarine should be on offer: ${j(down)}`);
    await page.ev(`(${G}.action('party'), 1)`);
    await page.ev(`(${G}.action('cycleBoat'), 1)`);
    await sleep(800);
    s = await st();
    ok(['minisub', 'tourist'].includes(s.type) && s.sub && !s.song, `V under water should swap to a small sub, the song stopped: ${j(s)}`);
    await reset(page);
  }],

  ['no lion figurehead on any hidden boat, whichever lion you have; still there on your own', async (page) => {
    await home(page);
    const got = await page.ev(`(async () => {
      const { settings } = await import('/src/core/settings.js'); const { PLAYER_BOATS } = await import('/src/boats/playerBoats.js');
      const g = ${G}, was = settings.figurehead, out = {};
      const has = (t) => { g.player.setType(t); let n = 0; g.player.tilt.traverse((o) => { if (o.userData.figurehead) n++; }); return n; };
      const type = g.player.type;
      for (const fig of [true, 'silver', 'gold']) { settings.figurehead = fig; for (const [t, s] of Object.entries(PLAYER_BOATS)) if (s.hidden || t === 'dinghy') out[t] = (out[t] || 0) + has(t); }
      settings.figurehead = was; g.setBoat(type);
      return JSON.stringify(out);
    })()`).then(JSON.parse);
    const { dinghy, ...hidden } = got;
    ok(dinghy === 3, `your own boat should have its lion: ${j(got)}`);
    ok(Object.keys(hidden).length >= 9 && Object.values(hidden).every((n) => n === 0), `a hidden boat has a lion on it: ${j(got)}`);
  }],

  ['L then 5: the Iron Runner; the cinematic camera offers its storm: a gale, its song from 60 s, the searchlight out, it sinks and you are back in your own boat', async (page) => {
    const st = () => page.ev(`JSON.stringify((() => { const g = ${G}, S = g.ironStorm, m = g.ironMusic;
      return { type: g.player.type, active: S.active, storm: g.weather.kind, song: m.playing, at: m.el ? +m.el.currentTime.toFixed(1) : -1, lamp: g.searchlight.on, lit: g.searchlight.light.intensity, shown: g.player.root.visible, fish: g._canFish, t: S.t, rain: g.weather.downpour, q: g.cutscene && [g.scenes.indexOf(g.cutscene) + 1, ...g.cutscene.fx] }; })())`).then(JSON.parse);
    await page.ev(`(${G}._tpHistory = {}, ${G}.player.place(0, 0, 0), 1)`); // (from the start, the lake teleport gives first: the storm wants a long run of open water)
    await teleport(page, 'lake');
    await page.ev(`(${G}.weather.setMode('clear'), ${G}.setBoat('dinghy'), 1)`);
    await toOpenWater(page, 120);
    await page.ev(`(${G}.action('party'), 1)`);
    await page.ev(`(window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Digit5' })), 1)`);
    await sleep(1500);
    let s = await st();
    ok(s.type === 'iron' && !s.fish, `5 should give the Iron Runner (no fishing from it): ${j(s)}`);
    // E: a hold of ore over the side, and she rides higher and quicker (others see it: fx o)
    const ore = () => page.ev(`(async () => { const { localFx } = await import('/src/net/fx.js'); const g = ${G}, S = g.abilities.special; return JSON.stringify({ heaps: S.heaps.userData.holds.map((m) => (m.visible ? +m.scale.y.toFixed(2) : 0)), empty: S.empty, pour: S.pour, rise: +S.rise.toFixed(2), thrust: g.player.mods.thrust, o: localFx(g).o }); })()`).then(JSON.parse);
    await page.ev(`(${G}.action('ability'), 1)`);
    await sleep(500);
    let o = await ore();
    ok(o.pour === 0 && o.o && o.o[1] === 1, `E should start the first hold pouring, sent to others: ${j(o)}`);
    await sleep(4500);
    o = await ore();
    ok(o.empty === 1 && o.pour === -1 && o.rise > 0.2 && o.thrust > 1.2 && j(o.heaps) === '[0,1,1]', `a hold gone (its heap of ore with it), she should ride higher and drive harder: ${j(o)}`);
    await page.ev(`(${G}.searchlight.on = true, ${G}.setCamera('cinematic'), 1)`);
    await sleep(400);
    const card = await page.ev(`document.getElementById('voyage').innerText`);
    ok(/Ride out the gale/.test(card), `the cinematic camera aboard should offer the storm: ${j(card)}`);
    await page.ev(`(document.querySelector('#voyage button[data-v=yes]').click(), 1)`);
    await sleep(3000);
    s = await st();
    ok(s.active && s.storm === 'storm' && s.rain === 1 && s.song && s.at >= 60 && !s.lamp && s.lit === 0 && !s.shown && s.q && s.q[0] === 2, `the scene should play in a storm, pouring, its song from 60 s in, the searchlight out, sent to others: ${j(s)}`);
    await page.waitFor(async () => !(await st()).active, 40000, 'the Iron Runner to sink');
    ok(await page.ev(`!!${G}.achievements.got.hidIron`), 'the storm seen through should win its trophy');
    s = await st();
    ok(s.type === 'dinghy' && s.storm === 'clear' && !s.rain && !s.song && s.lamp && s.shown, `after it, back in your own boat, the weather and searchlight as they were: ${j(s)}`);
    await page.ev(`(${G}.setCamera('chase'), 1)`);
    await reset(page);
  }],

  ['L then 6: the fishing boat; E chums up a shark and harpoons it with a barrel; the cinematic camera offers its shark scene, and you are back in your own boat after', async (page) => {
    const st = () => page.ev(`(async () => { const { localFx } = await import('/src/net/fx.js'); const g = ${G}, S = g.abilities.special, sc = g.sharkScene;
      return JSON.stringify({ type: g.player.type, state: S && S.state, shark: !!(S && S.shark && S.shark.parent), barrel: !!(S && S.barrel && S.barrel.parent), w: localFx(g).w || null, active: sc.active, song: g.jawsMusic.playing, at: g.jawsMusic.el ? g.jawsMusic.el.currentTime : -1, shown: g.player.root.visible }); })()`).then(JSON.parse);
    await teleport(page, 'lake');
    await page.ev(`(${G}.weather.setMode('clear'), ${G}.setBoat('dinghy'), 1)`);
    await toOpenWater(page, 120);
    await page.ev(`(${G}.action('party'), 1)`);
    await page.ev(`(window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Digit6' })), 1)`);
    await sleep(1000);
    let s = await st();
    ok(s.type === 'sharkboat' && s.state === 'idle', `6 should give the fishing boat: ${j(s)}`);
    await page.ev(`(${G}.action('ability'), 1)`);
    await sleep(5600);
    s = await st();
    ok(s.state === 'strike' && s.shark, `it should come up for the chum first: ${j(s)}`);
    await sleep(2600);
    s = await st();
    ok(s.state === 'circling' && s.shark && s.w && s.w.length === 4, `chum should bring a shark circling, seen by others: ${j(s)}`);
    await page.ev(`(${G}.action('ability'), 1)`);
    await sleep(3000);
    s = await st();
    ok(s.state === 'hooked' && s.barrel && s.w.length === 6 && s.w[3] < -1, `E should harpoon it, a barrel on the line, the shark diving (not climbing away): ${j(s)}`);
    await page.ev(`(${G}.setCamera('cinematic'), 1)`);
    await sleep(400);
    const card = await page.ev(`document.getElementById('voyage').innerText`);
    ok(/Go after the shark/.test(card), `the cinematic camera aboard should offer the shark: ${j(card)}`);
    await page.ev(`(document.querySelector('#voyage button[data-v=yes]').click(), 1)`);
    await sleep(2000);
    s = await st();
    ok(s.active && s.song && s.at >= 25 && !s.shown && !s.shark, `the scene should play with its song (from 25 s in), the boat's own shark put away: ${j(s)}`);
    await page.waitFor(async () => !(await st()).active, 35000, 'the fishing boat to sink');
    ok(await page.ev(`!!${G}.achievements.got.hidShark`), 'the shark scene seen through should win its trophy');
    s = await st();
    ok(s.type === 'dinghy' && !s.song && s.shown, `after it, back in your own boat: ${j(s)}`);
    await page.ev(`(${G}.setCamera('chase'), 1)`);
    await reset(page);
  }],

  ['L then 2: the liner; the cinematic camera offers its iceberg scene, and the iceberg stays (saved, solid, shared, on the map) until it plays again', async (page) => {
    const st = () => page.ev(`(async () => { const { localFx } = await import('/src/net/fx.js'); const { EXTRA_OBSTACLES, MAP_MARKS } = await import('/src/physics/extras.js'); const g = ${G}, f = localFx(g);
      return JSON.stringify({ type: g.player.type, active: g.voyage.active, q: f.q || null, b: f.b || null, berg: !!g.iceberg.view, saved: !!localStorage.getItem(g.iceberg.key), solid: EXTRA_OBSTACLES.length, marks: MAP_MARKS.map((m) => m.kind) }); })()`).then(JSON.parse);
    await teleport(page, 'lake');
    await page.ev(`(localStorage.removeItem(${G}.iceberg.key), ${G}.iceberg.clear(), ${G}.weather.setMode('clear'), ${G}.setBoat('dinghy'), 1)`);
    await toOpenWater(page, 400);
    const solid0 = (await st()).solid;
    await page.ev(`(${G}.action('party'), 1)`);
    await page.ev(`(window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Digit2' })), 1)`);
    await sleep(1500);
    let s = await st();
    ok(s.type === 'liner' && !s.berg, `2 should give the liner: ${j(s)}`);
    await page.ev(`(${G}.setCamera('cinematic'), 1)`);
    await sleep(400);
    await page.ev(`(document.querySelector('#voyage button[data-v=yes]').click(), 1)`);
    await sleep(1500);
    s = await st();
    ok(s.active && s.q && s.q[0] === 1 && !s.berg, `the scene should play, shared: ${j(s)}`);
    await page.waitFor(async () => !(await st()).active, 60000, 'the liner to go down');
    s = await st();
    ok(s.type === 'dinghy' && s.berg && s.saved && s.b && s.b.length === 4 && s.solid === solid0 + 1 && s.marks.includes('ice'), `after it the iceberg should stay, saved, solid, shared and on the map: ${j(s)}`);
    const b0 = s.b;
    // played again: the old berg goes, and a new one is left where she strikes this time
    await page.ev(`(${G}.setCamera('chase'), 1)`);
    await page.ev(`(${G}.action('party'), 1)`);
    await page.ev(`(window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Digit2' })), 1)`);
    await sleep(1500);
    await page.ev(`(${G}.setCamera('cinematic'), 1)`);
    await sleep(400);
    await page.ev(`(document.querySelector('#voyage button[data-v=yes]').click(), 1)`);
    await sleep(1500);
    s = await st();
    ok(s.active && !s.berg && !s.saved && s.solid === solid0 && !s.marks.includes('ice'), `playing it again should take the old iceberg away: ${j(s)}`);
    await page.waitFor(async () => !(await st()).active, 60000, 'the second sinking');
    s = await st();
    ok(s.berg && s.b && s.b.join() !== b0.join(), `a new iceberg should be left: ${j({ s, b0 })}`);
    await page.ev(`(localStorage.removeItem(${G}.iceberg.key), ${G}.iceberg.clear(), ${G}.setCamera('chase'), 1)`);
    await reset(page);
  }],

  ['L then 7: the tour boat; E fires a flare and lights the signal fire; the cinematic camera offers the island, which stays (wreck and all, saved, solid, shared) until the scene plays again', async (page) => {
    const st = () => page.ev(`(async () => { const { localFx } = await import('/src/net/fx.js'); const { EXTRA_OBSTACLES } = await import('/src/physics/extras.js'); const g = ${G}, S = g.abilities.special, sc = g.castScene, f = localFx(g);
      const { MAP_MARKS } = await import('/src/physics/extras.js');
      return JSON.stringify({ type: g.player.type, flare: !!(S && S.flare && S.flare.on), fire: !!(S && S.fire && S.fire.on), r: f.r || null, q: f.q || null, i: f.i || null, active: sc.active, song: g.minnowMusic.playing, at: g.minnowMusic.el ? g.minnowMusic.el.currentTime : -1, shown: g.player.root.visible,
        isle: !!g.castaway.view, saved: !!localStorage.getItem(g.castaway.key), solid: EXTRA_OBSTACLES.length, mapped: MAP_MARKS.some((m) => m.kind === 'isle'), crew: !!(g.castaway.view && g.castaway.view.camp.lit) }); })()`).then(JSON.parse);
    await teleport(page, 'lake');
    await page.ev(`(localStorage.removeItem(${G}.castaway.key), ${G}.castaway.clear(), ${G}.weather.setMode('clear'), ${G}.setBoat('dinghy'), 1)`);
    await toOpenWater(page, 160);
    await page.ev(`(${G}.action('party'), 1)`);
    await page.ev(`(window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Digit7' })), 1)`);
    await sleep(1000);
    let s = await st();
    ok(s.type === 'tourboat' && !s.flare && !s.fire && !s.isle, `7 should give the tour boat: ${j(s)}`);
    const solid0 = s.solid;
    await page.ev(`(${G}.action('ability'), 1)`);
    await sleep(1500);
    s = await st();
    ok(s.flare && s.fire && s.r && s.r.length === 5 && s.r[0] === 1, `E should fire a flare and light the signal fire, both seen by others: ${j(s)}`);
    await page.ev(`(${G}.setCamera('cinematic'), 1)`);
    await sleep(400);
    const card = await page.ev(`document.getElementById('voyage').innerText`);
    ok(/Take the tour/.test(card), `the cinematic camera aboard should offer the tour: ${j(card)}`);
    await page.ev(`(document.querySelector('#voyage button[data-v=yes]').click(), 1)`);
    await sleep(2000);
    s = await st();
    ok(s.active && s.song && s.at >= 21 && !s.shown && s.q && s.q[0] === 4, `the scene should play with its song (from 21 s in), shared: ${j(s)}`);
    await page.waitFor(async () => !(await st()).active, 30000, 'the tour boat to run aground');
    ok(await page.ev(`!!${G}.achievements.got.hidTour`), 'the tour seen through should win its trophy');
    s = await st();
    ok(s.type === 'dinghy' && !s.song && s.shown && s.isle && s.saved && s.i && s.i.length === 4 && s.solid === solid0 + 1 && s.mapped && s.crew, `after it, back in your own boat, the island and wreck there (the pair by their fire), saved, solid, shared and on the map: ${j(s)}`);
    // a reload of the world keeps it; playing the scene again takes it away for the new one
    await page.ev(`(${G}.castaway.reload(), 1)`);
    s = await st();
    ok(s.isle && s.solid === solid0 + 1, `the island should come back from the browser: ${j(s)}`);
    await page.ev(`(${G}.setCamera('chase'), ${G}.setBoat('tourboat'), 1)`);
    await sleep(800);
    await page.ev(`(${G}.setCamera('cinematic'), 1)`);
    await sleep(400);
    await page.ev(`(document.querySelector('#voyage button[data-v=yes]').click(), 1)`);
    await sleep(1500);
    s = await st();
    ok(s.active && !s.isle && !s.saved && !s.i && s.solid === solid0, `playing it again should take the old island away: ${j(s)}`);
    await page.waitFor(async () => !(await st()).active, 30000, 'the second tour to end');
    await page.ev(`(localStorage.removeItem(${G}.castaway.key), ${G}.castaway.clear(), ${G}.setCamera('chase'), 1)`);
    await reset(page);
  }],

  ['L then 8: the lifeboat; E has the tiger roar, take a fish, snap at flying fish and swim, in turn; the cinematic camera offers what became of the two of them, with no song, and leaves you aboard; 0 puts you back in your own boat; the oars are rowed by hand', async (page) => {
    const st = () => page.ev(`(async () => { const { localFx } = await import('/src/net/fx.js'); const g = ${G}, p = g.player, C = p.parts && p.parts.userData.crew, sc = g.tigerScene;
      return JSON.stringify({ type: p.type, act: C && C.act, love: C && +C.love.toFixed(2), msg: g.abilities.special && g.abilities.special.msg, active: sc.active, q: localFx(g).q || null, shown: p.root.visible, left: !!(sc.root && sc.root.parent), songs: [g.partyMusic, g.subMusic, g.pirateMusic, g.steamMusic, g.crashMusic, g.ironMusic, g.jawsMusic, g.minnowMusic].some((m) => m.playing) }); })()`).then(JSON.parse);
    await teleport(page, 'lake');
    await page.ev(`(${G}.weather.setMode('clear'), ${G}.setBoat('dinghy'), 1)`);
    await toOpenWater(page, 60);
    await page.ev(`(${G}.action('party'), 1)`);
    await page.ev(`(window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Digit8' })), 1)`);
    await sleep(1000);
    let s = await st();
    ok(s.type === 'lifeboat' && !s.songs && !s.act && /roars/.test(s.msg), `8 should give the lifeboat, with no song: ${j(s)}`);
    // (every kind of noise it makes, played)
    await page.ev(`(['growl', 'roar', 'snarl', 'snap', 'purr'].forEach((k) => ${G}.audio.tiger(k)), 1)`);
    const purse = await page.ev(`${G}.jobs.earned`);
    for (const [act, next] of [['roar', /fish/], ['fish', /[Ff]lying/], ['shoal', /swim/], ['swim', /roars/]]) {
      await page.ev(`(${G}.action('ability'), 1)`);
      await sleep(300);
      s = await st();
      ok(s.act === act, `E should have it ${act}: ${j(s)}`);
      await page.waitFor(async () => !(await st()).act, 40000, `the ${act} to be over`);
      s = await st();
      ok(next.test(s.msg), `after ${act}, the prompt should say what E does next: ${j(s)}`);
      if (act === 'fish') ok(s.love > 0.9, `a fish should sweeten the tiger: ${j(s)}`);
    }
    ok(await page.ev(`${G}.jobs.earned`) > purse, 'flying fish aboard should be worth a few euros');
    await page.ev(`(${G}.action('party'), 1)`);
    await page.ev(`(window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Digit0' })), 1)`);
    await sleep(600);
    ok((await st()).type === 'dinghy', `0 aboard a hidden boat should put you back in your own: ${j(await st())}`);
    await page.ev(`(${G}.setBoat('lifeboat'), 1)`);
    await sleep(600);
    await page.ev(`(${G}.setCamera('cinematic'), 1)`);
    await sleep(400);
    const card = await page.ev(`document.getElementById('voyage').innerText`);
    ok(/Lift the tarpaulin/.test(card), `the cinematic camera aboard should offer the scene: ${j(card)}`);
    await page.ev(`(document.querySelector('#voyage button[data-v=yes]').click(), 1)`);
    await sleep(2000);
    s = await st();
    ok(s.active && !s.songs && !s.shown && s.q && s.q[0] === 5, `the scene should play, shared, with no song: ${j(s)}`);
    await page.waitFor(async () => !(await st()).active, 90000, 'the two of them to make friends');
    ok(await page.ev(`!!${G}.achievements.got.hidLife`), 'the scene seen through should win its trophy');
    s = await st();
    ok(s.type === 'lifeboat' && s.shown && !s.left && s.love > 2.5, `after it, still in the lifeboat (it never sank), the tiger friends with him, the scene cleared away: ${j(s)}`);
    ok((await page.ev(`${G}.audio._tiger.then((b) => (b ? b.duration : 0))`)) > 14, 'the tiger’s recordings should have loaded');
    await page.ev(`(${G}.setCamera('chase'), 1)`);
    // rowing: his hands stay on the handles, the blades are under while they sweep aft and out while they come back
    await page.ev(`(window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyW' })), 1)`);
    await sleep(3000);
    const row = await page.ev(`(async () => { const g = ${G}, Vector3 = g.camera.position.constructor, C = g.player.parts.userData.crew, out = { hand: 0, wet: 0, dry: 0, turn: 0 }, was = [null, null];
      for (let n = 0; n < 60; n++) { await new Promise((r) => requestAnimationFrame(r)); C.root.updateWorldMatrix(true, true);
        C.oars.forEach((o, i) => { const s = i ? 1 : -1, h = o.localToWorld(new Vector3(-s * 0.56, 0, 0)), p = C.man.j[i ? 'al2' : 'ar2'].localToWorld(new Vector3(0, -0.28, 0));
          out.hand = Math.max(out.hand, h.distanceTo(p)); const b = C.root.worldToLocal(o.localToWorld(new Vector3(s * 3.1, 0, 0)));
          if (was[i]) { const dz = b.z - was[i].z; out.turn = Math.max(out.turn, b.distanceTo(was[i])); if (dz < -0.04) out.wet = Math.max(out.wet, b.y); if (dz > 0.04) out.dry = Math.max(out.dry, b.y); } was[i] = b; }); }
      return JSON.stringify(out); })()`).then(JSON.parse);
    await page.ev(`(window.dispatchEvent(new KeyboardEvent('keyup', { code: 'KeyW' })), 1)`);
    ok(row.hand < 0.06 && row.dry > row.wet + 0.1 && row.turn < 0.6, `the oars should be rowed, steadily and by hand: ${j(row)}`);
    await reset(page);
  }],

  ['L then 9: the steamboat, her song on; E toots, springs her into the air and turns the world to an old film; E again, or leaving her, brings the colour back', async (page) => {
    const st = () => page.ev(`JSON.stringify((() => { const g = ${G}, p = g.player; return { type: p.type, song: g.steamMusic.playing, film: document.body.classList.contains('film-1928'), reel: document.querySelectorAll('#film').length, grey: getComputedStyle(document.querySelector('#app canvas')).filter, squash: +(p.tilt.scale.y / (p.spec.scale || 1)).toFixed(2), act: p.parts && p.parts.userData.crew.act }; })())`).then(JSON.parse);
    await teleport(page, 'lake');
    await page.ev(`(${G}.setBoat('dinghy'), 1)`);
    await toOpenWater(page, 60);
    await page.ev(`(${G}.action('party'), 1)`);
    await page.ev(`(window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Digit9' })), 1)`);
    await sleep(1000);
    let s = await st();
    ok(s.type === 'steamboat' && s.song && !s.film, `9 should give the steamboat, her song on: ${j(s)}`);
    const at = await page.ev(`${G}.steamMusic.el.currentTime`);
    ok(at >= 26 && at < 40, `her song should start 26 s in: ${at}`);
    // past a festival her song is all you hear; in a boat without one, the band's there
    const band = (me) => page.ev(`(() => { const g = ${G}, B = g.festaBand, p = g.player, own = B.vol; B.vol = 0; const v = B.update(1, true, { x: p.x, z: p.z }, ${me}); B.vol = own; B.on = false; return v; })()`);
    ok(await band('null') === 0 && await band('{ x: p.x, z: p.z, heading: 0 }') > 0.5, 'the festival band should be silent for you while your boat has its own song, and heard otherwise');
    ok(await page.ev(`${G}.funnelSmoke.puffs.some((q) => q.visible && q.material.color.r > 1)`), 'steam should come from her funnels');
    await page.ev(`(window.__top = 0, window.__low = 1, window.__iv = setInterval(() => { const p = ${G}.player; window.__top = Math.max(window.__top, p.air || 0); window.__low = Math.min(window.__low, p.tilt.scale.y); }, 15), 1)`);
    await page.ev(`(${G}.action('ability'), 1)`);
    await page.waitFor(async () => !(await st()).act, 20000, 'the whistles to be over');
    const m = await page.ev(`(clearInterval(window.__iv), JSON.stringify([window.__top, window.__low]))`).then(JSON.parse);
    s = await st();
    ok(m[0] > 0.7 && m[1] < 0.85, `she should squash down and spring out of the water: ${j(m)}`);
    ok(s.film && s.reel === 1 && /grayscale/.test(s.grey) && s.song, `the world should be an old film: ${j(s)}`);
    ok(await page.ev(`!!${G}.achievements.got.hidSteam`), 'the whistles should win their trophy');
    await page.ev(`(${G}.action('ability'), 1)`);
    await page.waitFor(async () => !(await st()).act, 20000, 'the second whistles to be over');
    s = await st();
    ok(!s.film && s.reel === 0 && !/grayscale/.test(s.grey), `E again should bring the colour back: ${j(s)}`);
    // leaving her with the film on: it goes too, and her song
    await page.ev(`(${G}.action('ability'), 1)`);
    await page.waitFor(async () => (await st()).film, 20000, 'the film again');
    await page.ev(`(${G}.setBoat('dinghy'), 1)`);
    await sleep(500);
    s = await st();
    ok(!s.film && s.reel === 0 && !s.song && s.squash === 1, `out of her, colour, no song and a boat of the right shape: ${j(s)}`);
    await reset(page);
  }],

  ['L then 4: the black galleon, its song on; E rolls it over and the camera rolls with it, under the water', async (page) => {
    const st = () => page.ev(`(async () => { const { TIDE } = await import('/src/environment/tide.js'); const g = ${G}, p = g.player, c = g.camera;
      return JSON.stringify({ type: p.type, flip: +(p.flip || 0).toFixed(2), song: g.pirateMusic.playing, kn: +(p.forwardSpeed * 1.944).toFixed(1), camUnder: c.position.y < TIDE.h, upY: +c.up.y.toFixed(2), murk: g.underwater.under }); })()`).then(JSON.parse);
    await teleport(page, 'lake');
    await page.ev(`(${G}.setBoat('dinghy'), 1)`);
    await page.ev(`(${G}.action('party'), 1)`);
    await page.ev(`(window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Digit4' })), 1)`);
    await sleep(1500);
    let s = await st();
    ok(s.type === 'galleon' && s.song && s.flip === 0 && !s.camUnder, `4 should give the black galleon, its song on: ${j(s)}`);
    // upright it sails by the wind, as the sailboat does and faster (its own hull stepped, on open water of its own)
    const sail = JSON.parse(await page.ev(`(async () => {
      const W = await import('/src/environment/wind.js'), g = ${G}, p = g.player, was = { ...W.wind }, at = [p.x, p.z, p.heading], out = {};
      Object.assign(W.wind, { level: 2, storm: 0 });
      const run = (type, rel, flip = 0) => {
        g.setBoat(type); p.place(at[0], at[1], at[2]); p.flip = flip; p.vx = p.vz = p.yawRate = p.throttle = 0; p.carry = false;
        for (let k = 0; k < 60 * 60; k++) { W.setWindFrom(p.heading + rel); p.x = at[0]; p.z = at[1]; p.mods = { thrust: 1, boost: 1, drag: 1, latDrag: 1, turn: 1, response: 1 }; p.step(1 / 60, { throttle: 1, steer: 0, boost: false }); }
        const kn = p.forwardSpeed * 1.944, roll = Math.abs(p.roll); p.flip = 0; p.vx = p.vz = 0;
        return { kn: +kn.toFixed(1), roll: +roll.toFixed(3) };
      };
      out.boat = run('sailboat', 1.4); out.reach = run('galleon', 1.4); out.irons = run('galleon', 0);
      out.under = run('galleon', 0, Math.PI); out.under2 = run('galleon', 1.4, Math.PI);
      Object.assign(W.wind, was); p.place(at[0], at[1], at[2]);
      return JSON.stringify(out); })()`));
    ok(sail.reach.kn > sail.boat.kn * 1.6 && sail.reach.roll > 0.04, `across the wind it should outrun the sailboat, and heel: ${j(sail)}`);
    ok(sail.irons.kn < sail.reach.kn * 0.4, `head to wind it should barely move: ${j(sail)}`);
    ok(sail.under.kn > 17 && Math.abs(sail.under.kn - sail.under2.kn) < 0.5, `rolled over, the wind should make no difference: ${j(sail)}`);
    await sleep(400);
    ok(await page.ev(`!document.getElementById('wind').classList.contains('hidden')`), 'the wind panel should be up');
    const from = await page.ev(`(async () => { const W = await import('/src/environment/wind.js'); W.setWindFrom(${G}.player.heading + 1); ${G}.action('sonar'); return ${G}.player.heading; })()`);
    await throttle(page, 1);
    await sleep(9000);
    const came = await page.ev(`(() => { const d = ${G}.player.heading - ${from}; return Math.atan2(Math.sin(d), Math.cos(d)); })()`);
    ok(Math.abs(came - 2) < 0.4, `G should tack it through the wind, 2 radians round: ${came}`);
    await throttle(page, 0);
    await page.ev(`(${G}.action('ability'), 1)`);
    await sleep(4500);
    s = await st();
    ok(s.flip > 3.1 && s.camUnder && s.murk && s.upY < -0.9, `E should roll it right over, the chase camera rolled with it under the water: ${j(s)}`);
    ok(await page.ev(`document.getElementById('wind').classList.contains('hidden')`), 'and the wind panel should go: the sails are under the water');
    ok(await page.ev(`!!${G}.achievements.got.hidGalleon`), 'rolling the galleon over should win its trophy');
    // it drives just the same upside down
    await throttle(page, 1);
    await sleep(6000);
    s = await st();
    ok(s.kn > 6 && s.flip > 3.1, `upside down it should still drive: ${j(s)}`);
    await throttle(page, 0);
    // the cinematic camera's shots go under the water too
    await page.ev(`(${G}.rig.setMode('cinematic'), 1)`);
    await sleep(1500);
    s = await st();
    ok(s.camUnder && s.upY < -0.9, `cinematic shots should roll over under the water with it: ${j(s)}`);
    await page.ev(`(${G}.rig.setMode('chase'), 1)`);
    await page.ev(`(${G}.action('ability'), 1)`);
    await sleep(4500);
    s = await st();
    ok(s.flip === 0 && !s.camUnder && s.upY > 0.99, `E again should roll it back up, the camera too: ${j(s)}`);
    await reset(page);
    s = await st();
    ok(!s.song && s.flip === 0, `out of the galleon its song stops: ${j(s)}`);
    // every boat with a song of its own: the background music (both styles of it) goes quiet for you, and stays quiet
    const quiet = () => page.ev(`JSON.stringify([${G}.music.level, ${G}.score.level])`);
    for (const type of ['yellowsub', 'galleon', 'steamboat', 'yacht']) {
      await page.ev(`(${G}.setBoat('${type}'), 1)`); await sleep(1200);
      ok(await quiet() === '[0,0]', `aboard the ${type}, with its song on, the background music should be silent: ${await quiet()}`);
    }
    await page.ev(`(${G}.setBoat('dinghy'), 1)`); await sleep(600);
    ok(await quiet() === '[1,1]', `back in your own boat the background music should be back: ${await quiet()}`);
  }],

  ['wakes: they start at the boat, leave nothing behind when it’s changed or moved, are its own size, and on Ultra bend the water', async (page) => {
    // the foam that shows, from the hull: the nearest and furthest of it (m), and how wide it spreads
    const wake = () => page.ev(`(() => { const g = ${G}, w = g.wake, p = g.player, n = w.mesh.geometry.drawRange.count ? w.samples.length * 8 : 0, c = Math.cos(p.heading), s = Math.sin(p.heading);
      const r = { n: 0, near: 1e9, far: 0, wide: 0, L: p.L, type: p.type, on: g.water.uniforms.uWake.value.w, map: !!g.water.uniforms.tWake.value };
      for (let i = 0; i < n; i++) if (w.foam[i * 4] > 0.02) { const dx = w.pos[i * 3] - p.x, dz = w.pos[i * 3 + 2] - p.z, d = Math.hypot(dx, dz); r.n++; r.near = Math.min(r.near, d); r.far = Math.max(r.far, d); r.wide = Math.max(r.wide, Math.abs(dx * c - dz * s) * 2); }
      return JSON.stringify(r); })()`).then(JSON.parse);
    const was = await page.ev(`import('/src/core/settings.js').then((m) => m.settings.quality)`);
    try {
      await teleport(page, 'lake');
      await toOpenWater(page, 120);
      await throttle(page, 1);
      await sleep(4000);
      const small = await wake();
      ok(small.n > 40 && small.near < small.L && small.far > 15, `the dinghy should trail a wake from its hull: ${j(small)}`);
      // a hard turn: the bigger wave on the outside, and none of the V inside the banked hull
      await page.ev(`(window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyA' })), 1)`);
      await sleep(1200);
      const turn = JSON.parse(await page.ev(`(() => { const w = ${G}.wake, [x, z, h] = w.at, c = Math.cos(h), s = Math.sin(h), { L, beam } = w.shape, r = { roll: ${G}.player.roll, arms: [w.foam[32], w.foam[40]], in: 9, n: 0 };
        for (let i = 0; i < w.samples.length; i++) for (const k of [0, 1]) { const v = (i * 4 + k) * 6, dx = (w.pos[v] + w.pos[v + 3]) / 2 - x, dz = (w.pos[v + 2] + w.pos[v + 5]) / 2 - z; if (Math.abs(dx * s + dz * c) < L * 0.15) { r.n++; r.in = Math.min(r.in, Math.abs(dx * c - dz * s) - beam / 2); } }
        return JSON.stringify(r); })()`));
      await page.ev(`(window.dispatchEvent(new KeyboardEvent('keyup', { code: 'KeyA' })), 1)`);
      ok(Math.abs(turn.roll) > 0.1 && turn.n > 0 && turn.in > -0.02, `in a turn the wave should stay outside the hull: ${j(turn)}`);
      ok(turn.arms[0] > turn.arms[1] * 1.3, `turning left, the wave off the right side should be the bigger: ${j(turn)}`);
      await page.ev(`(${G}.setBoat('taxi'), 1)`);
      const fresh = await wake();
      ok(fresh.n === 0, `the old boat's wake should go with it, at once: ${j(fresh)}`);
      await sleep(1500);
      await page.ev(`(${G}.player.x += 60, 1)`);
      await sleep(500);
      const moved = await wake();
      ok(moved.far < 45, `moved away, no wake should reach back to where it was: ${j(moved)}`);
      await throttle(page, 0);
      ok(await page.ev(`${G}.switchBoat('barge')`), 'no room for the barge on open water');
      await throttle(page, 1);
      await sleep(14000);
      const big = await wake();
      ok(big.n > 40 && big.wide > small.wide * 2.5, `the barge's wake should be far bigger than the dinghy's: ${j({ small, big })}`);
      ok(await page.ev(`${G}.traffic.boats.some((b) => b.wake && b.wake.samples.length > 2)`), 'the traffic should leave wakes');
      await page.ev(`(${G}.setQuality(3), 1)`);
      await sleep(1500);
      let u = await wake();
      ok(u.on === 1 && u.map, `on Ultra the wakes should bend the water: ${j(u)}`);
      await page.ev(`(${G}.setQuality(1), 1)`);
      await sleep(1000);
      u = await wake();
      ok(u.on === 0 && !u.map, `off Ultra that should be put away: ${j(u)}`);
    } finally {
      await page.ev(`(${G}.setQuality(${was}), 1)`);
      await throttle(page, 0);
      await home(page);
      await reset(page);
    }
  }],

  ['the aircraft carrier: on the B card; E catapults a fighter off the bow, about 400 kn, Shift faster; lands itself back aboard; a crash puts you back on the carrier; V trades it for the seaplane; the cameras follow', async (page) => {
    const st = () => page.ev(`(() => { const g = ${G}, p = g.player, S = g.abilities.special || {}, B = g.carrierDeck.base, c = g.camera.position;
      return JSON.stringify({ type: p.type, phase: S.phase, mode: S.mode, kn: +(p.forwardSpeed * 1.944).toFixed(0), lift: +(p.lift || 0).toFixed(1), flame: !!(S.flame && S.flame.visible),
        base: B ? [Math.round(B.x), Math.round(B.z)] : null, toBase: B ? Math.round(Math.hypot(B.x - p.x, B.z - p.z)) : null, pick: !!g.ui.shipPickOpen, cam: Math.round(Math.hypot(c.x - p.x, c.y - (p.lift || 0), c.z - p.z)), x: Math.round(p.x), z: Math.round(p.z) }); })()`).then(JSON.parse);
    const key = (type, code) => page.ev(`(window.dispatchEvent(new KeyboardEvent('${type}', { code: '${code}' })), 1)`);
    const at = JSON.parse(await page.ev(`JSON.stringify({ x: ${G}.player.x, z: ${G}.player.z, h: ${G}.player.heading, tp: JSON.stringify(${G}._tpHistory || {}) })`));
    try {
      await teleport(page, 'lake');
      await toOpenWater(page, 120);
      await page.ev(`(${G}.action('barge'), 1)`);
      const card = await page.ev(`[...document.querySelectorAll('#ship-pick button')].map((b) => b.dataset.v).join(',')`);
      ok(/carrier/.test(card), `the B card has no carrier: ${j(card)}`);
      await page.ev(`(${G}.ui.closeShipPick(), 1)`);
      ok(await page.ev(`${G}.switchBoat('carrier')`), 'no room for the carrier on open water');
      await sleep(800);
      // first person: up in the bridge on the island, well over the deck
      await page.ev(`(${G}.rig.setMode('cockpit'), 1)`);
      await sleep(400);
      const eye = await page.ev(`(async () => { const { TIDE } = await import('/src/environment/tide.js'); return +(${G}.camera.position.y - TIDE.h).toFixed(1); })()`);
      ok(eye > 33 && eye < 40, `the carrier's first-person view isn't up in its bridge: ${eye} m over the water`);
      // the watch at work round you; and a drag looks all the way round behind you, and stays there
      const look = await page.ev(`(async () => { const g = ${G}, L = g.player.tilt.children.find((o) => o.isLOD), arms = () => { let s = 0; L.traverse((o) => { s += o.rotation.x + o.rotation.y; }); return s; };
        g.rig.orbit(-Math.PI, 0); const was = arms(); await new Promise((r) => setTimeout(r, 1200));
        const v = g.camera.getWorldDirection(g.camera.position.clone()), h = g.player.heading; let n = 0; L.traverse((o) => { if (o.isMesh) n++; });
        return JSON.stringify({ near: L.levels[0].object.visible, n, moved: Math.abs(arms() - was) > 1e-4, ahead: +(v.x * Math.sin(h) + v.z * Math.cos(h)).toFixed(2) }); })()`).then(JSON.parse);
      ok(look.near && look.n > 30 && look.moved && look.ahead < -0.9, `the bridge should have its watch at work, and the view turn right round to see them: ${j(look)}`);
      await page.ev(`(${G}.rig.setMode('chase'), 1)`);
      // the fog stands back from a ship this size
      await sleep(2500);
      const fogFar = await page.ev(`${G}.atmosphere.fogFar`);
      ok(fogFar > 1200, `aboard the carrier the fog should stand well back: ${Math.round(fogFar)} m`);
      ok(!(await page.ev(`${G}._canFish`)), 'no fishing from a big ship, even stopped out on open water');
      // E: on the catapult, then off the bow
      await page.ev(`(${G}.action('ability'), 1)`);
      await sleep(600);
      let s = await st();
      ok(s.type === 'jet' && s.phase === 'cat' && Math.abs(s.lift - 21) < 0.5 && s.base, `E should put a fighter on the catapult, the carrier left where it was: ${j(s)}`);
      // the launch crew at it: coupled to the shuttle and the blast shield up, still held; E again and it's off at
      // once, the shuttle with it, which then goes back for the next one
      const gear = () => page.ev(`(() => { const d = ${G}.carrierDeck.base.movers.gear, S = ${G}.abilities.special; return JSON.stringify({ t: +S.t.toFixed(2), phase: S.phase, shield: +d.shield.rotation.x.toFixed(2), run: Math.round(d.shuttle.position.z - d.home), out: Math.round(Math.max(...d.wires.map((w) => w.at.distanceTo(w.mid)))) }); })()`).then(JSON.parse);
      await page.waitFor(async () => (await gear()).t > 2.4, 20000, 'the catapult');
      let d = await gear();
      ok(d.phase === 'cat' && d.shield > 0.3 && d.run === 0, `coupled on, the blast shield should be up and the fighter held: ${j(d)}`);
      await page.ev(`(${G}.action('ability'), 1)`);
      ok((await gear()).t >= 5, 'E again on the catapult should launch it at once');
      await page.waitFor(async () => (await gear()).phase === 'fly', 20000, 'the launch');
      d = await gear();
      ok(d.run > 60, `the shuttle should have run down the track with it: ${j(d)}`);
      await sleep(900);
      s = await st();
      ok(s.phase === 'fly' && s.lift > 21 && s.kn > 130, `the fighter should be off the bow and flying: ${j(s)}`);
      // its own sound: a rocket's roar, not the boat engine (when the page's audio is running at all)
      const snd = JSON.parse(await page.ev(`(() => { const a = ${G}.audio; return JSON.stringify({ on: !!(a.ctx && a.ctx.state === 'running'), state: a.ctx && a.ctx.state, rocket: !!a.own?.rocket, roar: a.own?.rocket ? a.own.rocket.roarG.gain.value : 0, boat: a.own ? a.own.gain.gain.value : 0 }); })()`));
      ok(!snd.on || (snd.rocket && snd.roar > 0.05 && snd.boat < 0.01), `the fighter should roar, not a boat engine: ${j(snd)}`);
      // full throttle: the fighter's 400 kn (the rocket plane's 540 is the fortresses'); Shift lights the afterburner for more
      await throttle(page, 1);
      await sleep(12000);
      s = await st();
      ok(s.kn > 380 && s.kn < 420, `at full throttle the fighter should go about 400 kn: ${j(s)}`);
      await key('keydown', 'ShiftLeft');
      await sleep(5000);
      const ab = await st();
      await key('keyup', 'ShiftLeft');
      ok(ab.kn > 560 && ab.flame, `Shift should light the afterburner and go about 600 kn: ${j(ab)}`);
      // the cameras: first person in the canopy, cinematic shots kept near it (not cut off as it flashes past)
      await page.ev(`(${G}.rig.setMode('cockpit'), 1)`);
      await sleep(300);
      s = await st();
      ok(s.cam < 8, `the jet's first-person view isn't in its cockpit: ${j(s)}`);
      await page.ev(`(${G}.rig.setMode('cinematic'), 1)`);
      let far = 0;
      for (let i = 0; i < 6; i++) { await sleep(500); far = Math.max(far, (await st()).cam); }
      ok(far < 2500, `cinematic shots of the jet lose it: ${far} m away`);
      await page.ev(`(${G}.rig.setMode('chase'), 1)`);
      // E near its own carrier (here, right over it): no card and no new carrier called up, but in to this one,
      // round onto its approach; it lands itself on the wire
      await throttle(page, 0);
      await page.ev(`(() => { const g = ${G}, p = g.player, B = g.carrierDeck.base; p.x = B.x; p.z = B.z; g.world.buildAllNow(p.x, p.z); g.rig.snap(p); return 1; })()`);
      await sleep(500);
      const home0 = (await st()).base;
      await page.ev(`(${G}.action('ability'), 1)`);
      await sleep(300);
      // (a fortress within 6 km too: a card of where to put down, its own carrier among them)
      await page.ev(`(document.querySelector('#ship-pick:not(.hidden) button[data-v="own"]')?.click(), 1)`);
      await sleep(200);
      s = await st();
      ok(s.phase === 'land' && s.mode === 'auto' && !s.pick && j(s.base) === j(home0), `E over its own carrier should head in to it where it is: ${j(s)}`);
      const landAt = s.base;
      d = await gear();
      ok(d.run === 0 && d.shield === 0, `the catapult should be ready again, its shuttle back and its shield down: ${j(d)}`);
      const jetState = () => page.ev(`(() => { const S = ${G}.abilities.special; return JSON.stringify(S && { toGo: Math.round(S.toGo), msg: S.msg2, alt: Math.round(S.alt) }); })()`);
      ok(/^\d+$/.test(await page.ev(`document.querySelector('#fl-count:not(.hidden) b')?.textContent || ''`)), `the flight panel should count down to the touchdown: ${await jetState()}`);
      let wire = 0; // (m the wire it caught ran out)
      try { await page.waitFor(async () => { if ((await st()).phase === 'wire') wire = Math.max(wire, (await gear()).out); return (await st()).type === 'carrier'; }, 180000, 'landing'); } catch { ok(false, `the automatic landing never put it down on the carrier: ${j(await st())} ${await jetState()}`); }
      s = await st();
      ok(s.type === 'carrier' && !s.base && Math.hypot(s.x - landAt[0], s.z - landAt[1]) < 2, `after the landing you should be driving the carrier, where it was: ${j(s)}`);
      ok(wire > 20, `the wire it caught should run out behind it: ${wire} m`);
      // a crash: back on the carrier
      await page.ev(`(${G}.action('ability'), 1)`);
      await page.waitFor(async () => (await st()).phase === 'fly', 25000, 'the second launch');
      // more than 6 km from it, E then 2 calls the carrier up ahead instead
      // (open water: the distance to land reads at most about 60 m out at sea, and the carrier needs 52 either side)
      const away = await page.ev(`(async () => { const { sdfWorld } = await import('/src/world/layout.js'); const g = ${G}, p = g.player, B = g.carrierDeck.base;
        for (let r = 7000; r < 20000; r += 500) for (let a = 0; a < 6.28; a += 0.4) { const x = B.x + Math.cos(a) * r, z = B.z + Math.sin(a) * r; if (sdfWorld(x, z) > 55) { p.x = x; p.z = z; g.world.buildAllNow(x, z); g.rig.snap(p); return 1; } }
        let best = -1e9; for (let r = 7000; r < 20000; r += 500) for (let a = 0; a < 6.28; a += 0.4) best = Math.max(best, sdfWorld(B.x + Math.cos(a) * r, B.z + Math.sin(a) * r));
        return JSON.stringify({ base: [Math.round(B.x), Math.round(B.z)], best: Math.round(best), type: p.type }); })()`);
      ok(away === 1, `no open water 7 km or more from the carrier to try the call from: ${away}`);
      await sleep(500);
      // the carrier you left is on the map only (a pointer on the minimap's rim): the arrow up top stays with the
      // lion you're after
      const home = JSON.parse(await page.ev(`(async () => { const g = ${G}, $ = (id) => document.getElementById(id), B = g.carrierDeck.base, L = g.lions, was = JSON.stringify(L.data), away = L.away;
        const wait = () => new Promise((r) => setTimeout(r, 700)), arrow = () => ($('lead').classList.contains('hidden') ? null : $('lead-title').textContent);
        L.away = true; await wait();
        const none = arrow(), l = L.list.find((q) => !q.gold);
        L.know(l, 'exact'); await wait();
        const lion = arrow(), kept = !!L.lead && L.lead.id === l.id, label = L.lead && L.lead.label;
        L.data = JSON.parse(was); L._setupClues(); L.away = away; L._save();
        return JSON.stringify({ mark: g._markers().some((m) => m.kind === 'carrier' && m.x === B.x && m.z === B.z), none, lion, label, kept }); })()`));
      ok(home.mark && home.kept && home.lion.toLowerCase() === `next: find the ${home.label.toLowerCase()}`, `flying the jet, the carrier should be on the map only, the arrow staying with the lion you follow: ${j(home)}`);
      let called = false;
      for (let k = 0; k < 8 && !called; k++) {
        await page.ev(`(${G}.player.heading = ${k} * Math.PI / 4, ${G}.action('ability'), 1)`);
        await sleep(200);
        await key('keydown', 'Digit2');
        await sleep(300);
        called = (await st()).phase === 'land';
        if (!called) await page.ev(`(${G}.ui.closeShipPick(), 1)`);
      }
      s = await st();
      ok(called && s.mode === 'auto' && s.toBase < 11000, `far from its carrier, E then 2 should call it up ahead: ${j(s)}`);
      await page.ev(`(${G}.action('ability'), 1)`); // (called off)
      await page.ev(`(${G}.abilities.special.alt = 0.2, 1)`);
      await sleep(600);
      s = await st();
      ok(s.type === 'carrier' && !s.base, `a crash should put you back on the carrier: ${j(s)}`);
      // up again, V: the seaplane, still flying, the carrier gone; and V from there never comes back to the plane
      await page.ev(`(${G}.action('ability'), 1)`);
      await page.waitFor(async () => (await st()).phase === 'fly', 25000, 'the third launch');
      await page.ev(`(${G}.action('cycleBoat'), 1)`);
      await sleep(600);
      s = await st();
      const vFly = await page.ev(`!!(${G}.abilities.special && ${G}.abilities.special.flying)`);
      ok(s.type === 'seaplane' && vFly && s.lift > 20 && !s.base && !(await page.ev(`!!${G}.carrierDeck.base`)), `V in the air should trade the fighter for the seaplane, flying, the carrier gone: ${j(s)}`);
      await page.ev(`(${G}.action('cycleBoat'), 1)`);
      await sleep(400);
      ok((await st()).type === 'heli', 'V from the seaplane should go to the helicopter, not back to the fighter');
    } finally {
      await key('keyup', 'ShiftLeft');
      await throttle(page, 0);
      await page.ev(`(${G}.ui.closeShipPick(), ${G}.rig.setMode('chase'), 1)`);
      await reset(page);
      // (back where it started, the teleports' memory too: the checks after this one go on from the same place as before)
      await page.ev(`(() => { const g = ${G}, p = g.player; p.place(${at.x}, ${at.z}, ${at.h}); g._tpHistory = ${at.tp}; g.world.buildAllNow(p.x, p.z); g.rig.snap(p); return 1; })()`);
    }
  }],

  ['a submerged sub passes under a taxi but hits a cruise ship', async (page) => {
    // a real traffic boat of `type`, held still across the way `ahead` m in front
    const park = (type, ahead) => page.ev(`(() => { const g = ${G}, p = g.player, T = g.traffic; const x = p.x + Math.sin(p.heading) * ${ahead}, z = p.z + Math.cos(p.heading) * ${ahead}; const sh = T._create('${type}', [0, 0], [1, 0], 0.5, x, z); sh.heading = p.heading + Math.PI / 2; sh.pilot.update = () => ({ speed: 0, heading: sh.heading }); sh.smokeTest = true; sh.root.position.set(x, 0, z); sh.root.rotation.y = sh.heading; sh.root.updateMatrixWorld(true); return 1; })()`);
    const unpark = () => page.ev(`(() => { const T = ${G}.traffic; for (const b of T.boats.filter((b) => b.smokeTest)) { T._remove(b); T.boats.splice(T.boats.indexOf(b), 1); } return 1; })()`);
    const from = () => page.ev(`(() => { const p = ${G}.player; return [p.x, p.z, p.heading]; })()`);
    const gone = (o) => page.ev(`(() => { const p = ${G}.player; return (p.x - ${o[0]}) * Math.sin(${o[2]}) + (p.z - ${o[1]}) * Math.cos(${o[2]}); })()`);
    await deepLake(page);
    await page.ev(`(${G}.setBoat('minisub'), 1)`);
    await sleep(800);
    await page.ev(`(${G}.action('ability'), 1)`); // periscope depth
    await sleep(3000);
    ok(await page.ev(`${G}.player.submerged`), 'not submerged at periscope depth');
    let o = await from();
    await park('taxi', 12);
    await throttle(page, 1);
    await sleep(7000);
    await throttle(page, 0);
    let d = await gone(o);
    // (clear of it: the taxi's 12 m ahead and 1.2 m thick, the sub 8 m long)
    ok(d > 20, `the taxi stopped it at periscope depth: only ${d.toFixed(1)} m on`);
    await unpark();
    await sleep(2500);
    o = await from();
    await park('cruise', 45);
    await throttle(page, 1);
    await sleep(7000);
    await throttle(page, 0);
    d = await gone(o);
    ok(d < 38, `went through the cruise ship's hull: ${d.toFixed(1)} m on`);
    await unpark();
    await page.ev(`(${G}.tide.setMode('auto'), 1)`);
    await reset(page);
  }],

  ['under water: murk, a seabed and fish, and the sky back on surfacing', async (page) => {
    const view = () => page.ev(`(() => { const g = ${G}, u = g.underwater; return { under: u.under, floor: u.weed.count + u.rocks.count, fish: u.fish.count, far: g.scene.fog.far, sky: g.atmosphere.sky.visible, water: g.water.mesh.visible }; })()`);
    await deepLake(page);
    await page.ev(`(${G}.setBoat('minisub'), 1)`);
    await sleep(800);
    const before = await view();
    await page.ev(`(${G}.action('ability'), 1)`); await sleep(2500);
    await page.ev(`(${G}.action('ability'), 1)`); await sleep(14000);
    let v = await view();
    ok(v.under && v.floor > 20 && v.fish > 0 && v.far < 80 && !v.sky && !v.water, `not a proper underwater view: ${j(v)}`);
    await page.ev(`(${G}.action('ability'), 1)`); await page.ev(`(${G}.action('ability'), 1)`);
    await page.waitFor(async () => !(await view()).under, 30000, 'the camera to come up');
    await sleep(500);
    v = await view();
    ok(v.sky === before.sky && v.water && v.far > 100, `the sky or the fog didn't come back: ${j(v)} (before ${j(before)})`);
    await page.ev(`(${G}.tide.setMode('auto'), 1)`);
    await reset(page);
  }],

  ['navigation lights: another player’s red, green and white show at night from as far off as their boat is drawn', async (page) => {
    await teleport(page, 'lake');
    await page.ev(`(${G}.weather.setMode('clear'), ${G}.clock = 23.5, 1)`); await sleep(1500);
    const far = Math.round((await page.ev(`${G}.scene.fog.far`)) * 0.9);
    // (looking along a clear stretch of water that long)
    ok(await page.ev(`(async () => { const { sdfWorld } = await import('/src/world/layout.js'), g = ${G}, p = g.player, X = p.x, Z = p.z;
      for (let r = 0; r < 900; r += 50) for (let k = 0; k < 12; k++) for (let h = 0; h < 6.2; h += 0.3) {
        const x = X + Math.cos(k * 0.5236) * r, z = Z + Math.sin(k * 0.5236) * r; let clear = true;
        for (let d = 0; d <= ${far} + 60 && clear; d += 15) clear = sdfWorld(x + Math.sin(h) * d, z + Math.cos(h) * d) > 20;
        if (clear) { p.place(x, z, h); g.world.buildAllNow(x, z); return true; }
      }
      return false; })()`), `there should be ${far} m of open water somewhere on the lake`);
    // someone else's boat, d m off across it, turned that much from going straight away: how much red, green and white there is round it
    const look = async (type, d, lift, turn) => JSON.parse(await page.ev(`(async () => {
      const { RemoteBoat } = await import('/src/net/remoteBoats.js'), { RemoteFx } = await import('/src/net/fx.js');
      const g = ${G}, p = g.player, cam = g.camera.clone(), h = p.heading, R = g.renderer, W = 640, H = 360;
      cam.layers.set(0); cam.aspect = W / H; cam.updateProjectionMatrix();
      const r = new RemoteBoat(g.scene, g.boatMat, { id: 99, nick: 'Lamp', look: { type: '${type}' } }); r.fx = new RemoteFx(g, r);
      const x = p.x + Math.sin(h) * ${d}, z = p.z + Math.cos(h) * ${d};
      r.push(0, [x, z, h + ${turn}, ${lift}, 0, 0, 0]);
      for (let k = 0; k < 3; k++) { r.update(0.02, 0.2, true, cam.position); r.fx.update(0.02, cam.position); }
      cam.position.set(p.x, 5, p.z); cam.lookAt(x, 2 + ${lift}, z); cam.updateMatrixWorld();
      const RT = new (Object.getPrototypeOf(g.water.mesh.getRenderTarget()).constructor)(W, H), px = new Uint8Array(80 * 60 * 4);
      const water = g.water.mesh.visible; g.water.mesh.visible = false; p.root.visible = false;
      const shoot = () => { R.setRenderTarget(RT); R.clear(); R.render(g.scene, cam); R.readRenderTargetPixels(RT, W / 2 - 40, H / 2 - 30, 80, 60, px); R.setRenderTarget(null); return px.slice(); };
      const a = shoot(); r.boat.root.visible = false; const b = shoot();
      g.water.mesh.visible = water; p.root.visible = true;
      let red = 0, green = 0, white = 0;
      for (let i = 0; i < a.length; i += 4) { const [dr, dg, db] = [a[i] - b[i], a[i + 1] - b[i + 1], a[i + 2] - b[i + 2]]; if (dr > 40 && dr > dg * 2) red++; if (dg > 40 && dg > dr * 2) green++; if (dr > 40 && dg > 40 && db > 25) white++; }
      r.fx.dispose(); r.dispose(); RT.dispose();
      return JSON.stringify({ red, green, white, fog: Math.round(g.scene.fog.far) }); })()`));
    const port = await look('barge', far, 0, -Math.PI / 2), stbd = await look('barge', far, 0, Math.PI / 2), stern = await look('runabout', far, 0, 0), heli = await look('heli', Math.round(far * 1.4), 60, 0);
    const [a, b] = port.red ? [port, stbd] : [stbd, port];
    ok(a.red && !a.green && b.green && !b.red, `${far} m off, red should show on one side and green on the other: ${j([port, stbd])}`);
    ok(stern.white, `going away, ${far} m off, its white should show: ${j(stern)}`);
    ok(heli.red + heli.green + heli.white > 0, `a helicopter up in the air should show from further still: ${j(heli)}`);
    await page.ev(`(${G}.clock = 12, 1)`);
    await reset(page);
  }],

  ['emergency calls: time enough to get there; the ambulance delivers late for half; a fire out of time is over', async (page) => {
    await teleport(page, 'grand');
    await page.ev(`(${G}.switchBoat('ambulance'), 1)`); await sleep(500);
    const run = async (left) => JSON.parse(await page.ev(`(async () => { const g = ${G}, J = g.jobs, p = g.player; if (!J.dispatch(p, 'emergency')) return 'null';
      const f = J.taxi, r = { pace: f.dist / f.total, full: Math.round(f.fare * (p.spec.fareMult || 1)) }; ${left === null ? '' : `f.time = ${left};`}
      await new Promise((q) => setTimeout(q, 400)); r.on = J.taxi === f; r.sub = document.getElementById('job').textContent;
      const was = J.earned; J._dropoff(p); r.paid = J.earned - was; return JSON.stringify(r); })()`));
    const quick = await run(null), late = await run(-20);
    ok(quick && quick.pace < 4 && quick.paid > quick.full, `an ambulance call should leave time for the canals’ bends, and pay a bonus: ${j(quick)}`);
    ok(late.on && /half/.test(late.sub) && late.paid === Math.round(late.full / 2), `late, the patient should still be delivered, for half: ${j(late)}`);
    await page.ev(`(${G}.switchBoat('fireboat'), 1)`); await sleep(500);
    await page.ev(`(${G}.fires.timer = 0, 1)`);
    await page.waitFor(() => page.ev(`!!${G}.fires.fire`), 12000, 'a fire to break out');
    ok(await page.ev(`${G}.fires.fire.left > 300`), 'there should be over five minutes to get to it');
    await page.ev(`(${G}.fires.fire.left = 0.1, ${G}.fires.fire.hosed = 0, 1)`);
    await page.waitFor(() => page.ev(`!${G}.fires.fire && document.getElementById('job').classList.contains('hidden')`), 6000, 'the call to end, and its panel to go');
    await reset(page);
  }],

  ['the fireboat’s cannons: the water stops at a house front in its way, and flies clear over open water', async (page) => {
    await teleport(page, 'grand'); // (the city's main canal, houses along it: wherever the last check left off)
    await page.ev(`(${G}.switchBoat('fireboat'), 1)`); await sleep(800);
    // a spot on the water with a wall 12-22 m dead ahead (want 'wall'), or 45 m of clear water ahead ('open').
    // (a wall that stands up at the monitor's height, as the cannon's own ray test sees it: a bare quay edge
    // with the house set back lets the water arc on over it, which is right, but no test of a wall)
    const place = (want) => page.ev(`(async () => {
      const { sdfWorld } = await import('/src/world/layout.js'); const { hitAhead } = await import('/src/boats/seaplane.js');
      const { TIDE } = await import('/src/environment/tide.js');
      const g = ${G}, p = g.player, x0 = p.x, z0 = p.z;
      for (let r = 0; r < 600; r += 20) for (let a = 0; a < 6.28; a += 0.4) {
        const x = x0 + Math.cos(a) * r, z = z0 + Math.sin(a) * r;
        if (sdfWorld(x, z) < 6) continue;
        for (let h = 0; h < 6.28; h += 0.2) {
          let d = 0; for (; d < 45; d++) if (sdfWorld(x + Math.sin(h) * d, z + Math.cos(h) * d) < 0) break;
          const wall = () => { const w = hitAhead(g.world, x, TIDE.h + 4, z, Math.sin(h), 0, Math.cos(h), 30); return w && w.distance < d + 2; };
          if ('${want}' === 'wall' ? d > 12 && d < 22 && wall() : d >= 45 && sdfWorld(x - Math.sin(h) * 30, z - Math.cos(h) * 30) > 8) { p.place(x, z, h); return d; }
        }
      }
      return null;
    })()`);
    const bow = () => page.ev(`(() => { const g = ${G}, s = g.abilities.special, h = (s.jets[0].segs || []).find((q) => q); return h && { at: +Math.hypot(h.x - g.player.x, h.z - g.player.z).toFixed(1), t: +h.t.toFixed(2) }; })()`);
    const d = await place('wall');
    ok(d, 'no wall to aim at near the start');
    await sleep(2000);
    await page.ev(`(${G}.abilities.special.on || ${G}.abilities.special.trigger(), 1)`); await sleep(600);
    const w = await bow();
    // (the bow monitor sits 1.6 m forward of the middle: a hit about the wall's distance away, not past it)
    ok(w && w.at > d - 3 && w.at < d + 5, `the bow jet went through the wall ${d} m ahead: ${j(w)}`);
    ok(await place('open'), 'no open water to aim at near the start');
    await sleep(2000);
    const o = await bow();
    ok(!o, `the bow jet stopped over open water: ${j(o)}`);
    await page.ev(`(${G}.abilities.special.on && ${G}.abilities.special.trigger(), 1)`);
    await reset(page);
  }],

  ['the deep trench: blue on the surface, a sub dives on past its usual limit, wrecks below, under the station', async (page) => {
    await teleport(page, 'deepTrench');
    const at = await page.ev(`(async () => { const { toGrid, toWorld } = await import('/src/world/layout.js'); const R = await import('/src/world/regions/index.js'); const p = ${G}.player, [gx, gz] = toGrid(p.x, p.z);
      const r = R.regionsNear(gx, gz).find((q) => q.kind === 'deepTrench'); return r && { st: toWorld(...r.station.g), deep: ${G}.water.uniforms.uDeep.value.some((v) => v.w > 0) }; })()`);
    ok(at && at.deep, `no trench by the teleport, or its water isn't marked: ${j(at)}`);
    await page.ev(`(${G}.setBoat('minisub'), ${G}.player.place(${at.st[0]}, ${at.st[1]} + 45, 0), 1)`);
    await sleep(1000);
    await page.ev(`(${G}.action('ability'), 1)`); await sleep(1500);
    await page.ev(`(${G}.action('ability'), 1)`); await sleep(9000);
    const d = await page.ev(`(() => { const s = ${G}.abilities.special; return { depth: s.depth, max: s.cfg.maxDeep, light: s.instruments(${G}.player).light.text, wrecks: ${G}.underwater.depths.built.size }; })()`);
    // (it sinks at 3.9 m/s, as anywhere: only in a trench does it carry on past its 22 m limit)
    ok(d.depth > d.max + 5 && /trench/i.test(d.light) && d.wrecks > 0, `not diving the trench: ${j(d)}`);
    // other subs down there (at least two, all deep), and a lion standing on the floor rather than afloat
    const o = await page.ev(`(() => { const g = ${G}; return { subs: g.deepSubs.list.filter((s) => s.trench).map((s) => [s.type, +s.depth.toFixed(1)]), lion: (g.lions.list.find((l) => l.deep) || {}).y }; })()`);
    // (deep, never at periscope depth: the military sub's periscope depth is 11.2 m, the others' less)
    ok(o.subs.length >= 2 && o.subs.every(([, v]) => v > 16), `the trench should hold two deep subs: ${j(o)}`);
    ok(!(o.lion > -50), `the trench lion isn't down on the floor: ${j(o)}`);
    // the dive station floats: a sub with its tower under passes beneath it
    await page.ev(`(${G}.player.place(${at.st[0]} + 12, ${at.st[1]}, -Math.PI / 2), 1)`);
    await throttle(page, 1); await sleep(6000); await throttle(page, 0);
    const x = await page.ev(`${G}.player.x`);
    ok(x < at.st[0] - 4, `the sub didn't pass under the station: x ${x.toFixed(1)} (station at ${at.st[0].toFixed(1)})`);
    // down there the trench's side is a wall: driven at it, the sub bumps and stays deep (it used to be lifted up
    // over the rim, and lost the gates of a trial down there); risen (E) back to its usual limit, it's let out
    const wall = await page.ev(`(async () => {
      const { seabedDepth } = await import('/src/world/below/seabed.js'); const { TIDE } = await import('/src/environment/tide.js');
      const g = ${G}, p = g.player, s = g.abilities.special, ox = ${at.st[0]}, oz = ${at.st[1]};
      // out from the station to 20 m of floor short of the wall, facing it
      for (let r = 0; r < 2000; r += 2) {
        const x = ox + r, z = oz;
        if (seabedDepth(x, z) + TIDE.h < s.wallAt + 20) { p.place(x - 12, z, Math.PI / 2); return { x, wallAt: s.wallAt }; }
      }
      return null; })()`);
    ok(wall, 'no trench wall east of the station');
    await sleep(1500);
    await throttle(page, 1); await sleep(10000); await throttle(page, 0);
    const held = await page.ev(`(async () => { const { seabedDepth } = await import('/src/world/below/seabed.js'); const { TIDE } = await import('/src/environment/tide.js');
      const p = ${G}.player, s = ${G}.abilities.special; return { walled: s.walled, depth: s.depth, max: s.cfg.maxDeep, water: seabedDepth(p.x, p.z) + TIDE.h, x: p.x }; })()`);
    ok(held.walled && held.depth > held.max + 10 && held.water > wall.wallAt, `driven at the trench wall the sub didn't stay deep inside it: ${j(held)}`);
    await page.ev(`(${G}.action('ability'), 1)`); await sleep(9000);
    await throttle(page, 1); await sleep(12000); await throttle(page, 0);
    const out = await page.ev(`(async () => { const { seabedDepth } = await import('/src/world/below/seabed.js'); const { TIDE } = await import('/src/environment/tide.js');
      const p = ${G}.player, s = ${G}.abilities.special; return { walled: s.walled, depth: s.depth, water: seabedDepth(p.x, p.z) + TIDE.h, x: p.x }; })()`);
    ok(!out.walled && out.x > wall.x + 5, `risen with E, the sub wasn't let out of the trench: ${j(out)}`);
    await reset(page);
  }],

  ['the military submarine: B to it on a lake, E dives it, V and B swap with a small sub under water', async (page) => {
    await teleport(page, 'lake');
    const got = await page.ev(`${G}._bigShip('military')`);
    ok(got, 'no room for the military sub on the lake');
    // (out to water deep enough for it: every lake has room for the ship, not all are deep enough to dive it)
    const deep = await page.ev(`(async () => {
      const { sdfWorld } = await import('/src/world/layout.js');
      const p = ${G}.player;
      for (let r = 0; r < 2500; r += 25)
        for (let a = 0; a < 6.28; a += 0.25) {
          const x = p.x + Math.cos(a) * r, z = p.z + Math.sin(a) * r;
          if (sdfWorld(x, z) > 50) { p.place(x, z, p.heading); return true; } // (open water reads at most 60)
        }
      return false;
    })()`);
    ok(deep, 'no deep water within 2.5 km');
    await sleep(1000);
    await page.ev(`(${G}.action('ability'), 1)`);
    await sleep(10000);
    let s = await boatState(page);
    ok(s.type === 'military' && s.lift < -7, `not down at periscope depth: ${j(s)}`);
    await page.ev(`(${G}.action('barge'), 1)`);
    await sleep(500);
    s = await boatState(page);
    ok(s.type === 'military', `B under water left the sub: ${j(s)}`);
    // E again: right down, and the chase camera goes under with it (it used to stay up in the air)
    await page.ev(`(${G}.action('ability'), 1)`);
    await sleep(9000);
    const cam = await page.ev(`JSON.stringify({ y: ${G}.camera.position.y, under: ${G}.underwater.under, lift: ${G}.player.lift })`);
    ok(JSON.parse(cam).under && JSON.parse(cam).lift < -20, `deep dive: the camera didn't follow it down: ${cam}`);
    // G: a sonar ping spreads its ring and puts what it found on the minimap
    await page.ev(`(${G}.action('sonar'), 1)`);
    await sleep(1200);
    const so = await page.ev(`JSON.stringify({ ring: ${G}.abilities.special.ring.visible, n: (${G}.abilities.special.contacts || []).length, shown: ${G}._markers().filter((m) => m.kind === 'sonar').length })`);
    ok(JSON.parse(so).ring && JSON.parse(so).shown === JSON.parse(so).n, `no sonar ping: ${so}`);
    // V down there: back to a small sub, still dived; and B from it to the military one again
    await page.ev(`(${G}.action('cycleBoat'), 1)`);
    await sleep(800);
    s = await boatState(page);
    ok(['minisub', 'tourist'].includes(s.type) && s.lift < -5, `V under water didn't give a small sub, still under: ${j(s)}`);
    await page.ev(`(${G}.action('barge'), 1)`);
    await sleep(800);
    s = await boatState(page);
    ok(s.type === 'military' && s.lift < -5, `B in a dived small sub didn't give the military one: ${j(s)}`);
    await reset(page);
  }],

  ['a flier crashes into a cruise ship', async (page) => {
    await teleport(page, 'port');
    await page.ev(`(${G}.setBoat('heli'), 1)`);
    await sleep(500);
    await page.ev(`(${G}.action('ability'), 1)`);
    await sleep(1200);
    // a real traffic cruise ship, held still, 45 m ahead across the way
    await page.ev(`(() => { const g = ${G}, p = g.player, T = g.traffic; const x = p.x + Math.sin(p.heading) * 45, z = p.z + Math.cos(p.heading) * 45; const sh = T._create('cruise', [0, 0], [1, 0], 0.5, x, z); sh.heading = p.heading; sh.pilot.update = () => ({ speed: 0, heading: sh.heading }); sh.smokeTest = true; sh.root.position.set(x, 0, z); sh.root.rotation.y = sh.heading; sh.root.updateMatrixWorld(true); return 1; })()`);
    await throttle(page, 1);
    await page.waitFor(async () => !(await boatState(page)).flying, 8000, 'the helicopter to hit the ship');
    await page.ev(`(() => { const T = ${G}.traffic; for (const b of T.boats.filter((b) => b.smokeTest)) { T._remove(b); T.boats.splice(T.boats.indexOf(b), 1); } return 1; })()`);
    await reset(page);
  }],

  ['big ships: B opens the picker, 1 and 2 choose, each set down where there is room', async (page) => {
    await teleport(page, 'port');
    const key = (code) => page.ev(`(window.dispatchEvent(new KeyboardEvent('keydown', { code: '${code}', bubbles: true })), 1)`);
    await page.ev(`(${G}.action('barge'), 1)`);
    await sleep(300);
    ok(await page.ev(`${G}.ui.shipPickOpen`), 'B did not open the big-ship picker');
    const n = await page.ev(`document.querySelectorAll('#ship-pick button').length`);
    ok(n === 5, `the picker lists ${n} ships`);
    await key('Digit1');
    await sleep(500);
    let s = await boatState(page);
    ok(s.type === 'barge' && !(await page.ev(`${G}.ui.shipPickOpen`)), `1 in the picker gave ${s.type}`);
    await page.ev(`(${G}.action('barge'), 1)`);
    await sleep(300);
    // (the next one with room here: the cruise ship needs far more than the barges)
    const i = await page.ev(`[...document.querySelectorAll('#ship-pick button')].findIndex((b) => !b.disabled && !b.classList.contains('on'))`);
    ok(i > 0, 'no other big ship has room at the port');
    await key(`Digit${i + 1}`);
    await sleep(500);
    s = await boatState(page);
    ok(s.type !== 'barge', `${i + 1} in the picker left you in the barge`);
    await page.ev(`(${G}.action('barge'), 1)`);
    await sleep(300);
    ok(await page.ev(`${G}.ui.shipPickOpen`), 'B did not open the picker again');
    await key('Escape');
    await sleep(300);
    ok(!(await page.ev(`${G}.ui.shipPickOpen`)), 'Esc did not close the picker');
    ok(!(await page.ev(`${G}.ui.menuOpen`)), 'Esc opened the menu as well as closing the picker');
    await reset(page);
  }],

  ['the big map zooms out to 5 km with the right colours', async (page) => {
    await page.ev(`(${G}._toggleMap(true), ${G}.mapRange = 2500, ${G}._mapT = 1, 1)`);
    await sleep(4000);
    const r = await page.ev(`import('/src/world/regions/index.js').then((R) => { let bad = 0, n = 0; for (const [k, v] of ${G}.minimap.cache) { if (!/^-?\\d+,-?\\d+$/.test(k) || !v) continue; n++; const [a, b] = k.split(',').map(Number); if (!!R.regionStyle(a, b) !== !!v.town) bad++; } return { n, bad }; })`);
    ok(r.n > 2000, `only ${r.n} blocks drawn at 5 km`);
    ok(r.bad === 0, `${r.bad} of ${r.n} blocks in the wrong colour`);
    await page.ev(`(${G}._toggleMap(false), 1)`);
  }],
  ['the minimap’s N points north whichever way you face', async (page) => {
    const r = await page.ev(`(() => { const g = ${G}, m = g.minimap, p = Object.create(g.player), at = [], c = m.ctx, was = c.fillText;
      c.fillText = function (s, ...a) { if (s === 'N') { const t = c.getTransform(), k = c.canvas.width / m.size; at.push([t.e / k - m.size / 2, t.f / k - m.size / 2]); } return was.call(this, s, ...a); };
      try { for (const h of [0, Math.PI / 2, Math.PI, -Math.PI / 2]) { p.heading = h; m.draw({ player: p, traffic: g.traffic, world: g.world, gates: [], parkingDone: g.parking.done, markers: [] }); } } finally { delete c.fillText; }
      return at; })()`);
    ok(r.length === 4, `the N was drawn ${r.length} times in 4`);
    // facing north, west (+x), south and east: north is up, to the right, down and to the left
    const want = [[0, -1], [1, 0], [0, 1], [-1, 0]];
    r.forEach(([x, y], i) => ok((x * want[i][0] + y * want[i][1]) / Math.hypot(x, y) > 0.99, `turned ${i * 90}°, the N is at ${x.toFixed(0)}, ${y.toFixed(0)}`));
  }],
  ['a pin on the big map routes there, and the autopilot follows', async (page) => {
    await reset(page);
    await page.ev(`(${G}.setBoat('speedboat'), ${G}._toggleMap(true), ${G}.mapRange = 600, 1)`);
    await sleep(2000);
    const pt = await page.ev(`import('/src/world/layout.js').then(({ sdfWorld }) => { const g = ${G}, p = g.player, c = document.getElementById('bigmap-canvas'), r = c.getBoundingClientRect(), W = c.clientWidth, k = W / 2 / g.mapRange; for (let a = 0; a < 64; a++) { const th = a / 64 * 6.283, x = p.x + Math.sin(th) * 300, z = p.z + Math.cos(th) * 300; if (sdfWorld(x, z) > 4) return { cx: r.left + W / 2 - (x - p.x) * k, cy: r.top + W / 2 - (z - p.z) * k }; } return null; })`);
    ok(pt, 'no water 300 m off to pin');
    for (const type of ['mousePressed', 'mouseReleased']) await page.send('Input.dispatchMouseEvent', { type, x: pt.cx, y: pt.cy, button: 'left', clickCount: 1 });
    await sleep(1500);
    ok(await page.ev(`!!${G}.mapPin`), 'no pin after a click on the map');
    ok(await page.ev(`(${G}.guide.path || []).length > 1`), 'no route to the pin');
    ok(/Tap the map/.test(await page.ev(`document.getElementById('bigmap-legend').textContent`)), 'no legend');
    ok(/Tide/.test(await page.ev(`document.getElementById('bigmap-strip').textContent`)), 'no weather strip');
    await page.ev(`(${G}._toggleMap(false), 1)`);
    // the autopilot, in the city and out on open water (where it used to roam off its own way)
    for (const where of ['city', 'port']) {
      if (where === 'port') {
        await teleport(page, 'port');
        await page.ev(`import('/src/world/layout.js').then(({ sdfWorld }) => { const p = ${G}.player; for (let a = 0; a < 64; a++) { const th = a / 64 * 6.283, x = p.x + Math.sin(th) * 300, z = p.z + Math.cos(th) * 300; if (sdfWorld(x, z) > 4) return (${G}._setPin({ x, z }), 1); } return 0; })`);
        await sleep(500);
      }
      const d0 = await page.ev(`Math.hypot(${G}.mapPin.x - ${G}.player.x, ${G}.mapPin.z - ${G}.player.z)`);
      await page.ev(`(${G}.action('autopilot'), 1)`);
      await sleep(25000);
      const d1 = await page.ev(`${G}.mapPin ? Math.hypot(${G}.mapPin.x - ${G}.player.x, ${G}.mapPin.z - ${G}.player.z) : 0`);
      ok(d1 < d0 * 0.6, `${where}: the autopilot got only from ${d0.toFixed(0)} to ${d1.toFixed(0)} m from the pin in 25 s`);
      await page.ev(`(${G}.autopilot.enabled && ${G}.action('autopilot'), ${G}.mapPin && ${G}._setPin(null), 1)`);
    }
    await reset(page);
  }],
  ['air jobs are offered in a flier, and a ring race can be flown', async (page) => {
    await reset(page);
    await teleport(page, 'port');
    await page.ev(`(${G}.setBoat('heli'), 1)`);
    await sleep(600);
    await page.ev(`(${G}.action('ability'), 1)`);
    await sleep(8000);
    // (offers are sparse, a new one every 35-70 s: speed the timer up rather than wait)
    await page.ev(`(${G}.airJobs.t = 0, 1)`);
    await page.waitFor(() => page.ev(`${G}.airJobs.offers.length >= 1`), 15000, 'air job offers');
    ok(await page.ev(`${G}.airJobs.offers.length <= 2`), 'too many air jobs on offer at once');
    ok(await page.ev(`${G}._markers().some((m) => m.kind.startsWith('air-'))`), 'air jobs not on the map');
    // (they're sparse now: put a race on offer rather than wait for one)
    await page.ev(`(${G}.airJobs.offers.some((o) => o.kind === 'race') || ${G}.airJobs._offer(${G}.player, 'race'), 1)`);
    await page.waitFor(() => page.ev(`${G}.airJobs.offers.some((o) => o.kind === 'race')`), 15000, 'a ring race on offer');
    const go = (expr) => page.ev(`(() => { const t = ${expr}; const p = ${G}.player; p.place(t.x, t.z, Math.atan2(t.x - p.x, t.z - p.z)); return 1; })()`);
    await go(`${G}.airJobs.offers.find((o) => o.kind === 'race')`);
    await sleep(1000);
    ok(!(await page.ev(`!!${G}.airJobs.job`)), 'the race started without being accepted');
    ok(String(await page.ev(`${G}.ui.asking`)).startsWith('airrace'), 'no offer to take the race at its marker');
    await page.ev(`(${G}.action('accept'), 1)`);
    await sleep(300);
    ok(await page.ev(`${G}.airJobs.job && ${G}.airJobs.job.kind === 'race'`), 'the race did not start once accepted');
    const before = await page.ev(`${G}.jobs.earned`);
    for (let n = 0; n < 10 && (await page.ev(`!!${G}.airJobs.job`)); n++) { await go(`${G}.airJobs.job.target`); await sleep(700); }
    ok(!(await page.ev(`!!${G}.airJobs.job`)), 'the race did not finish');
    ok((await page.ev(`${G}.jobs.earned`)) > before, 'no pay for the race');
    await toOpenWater(page, 60); // (not down among whatever houses the last ring was over)
    await page.ev(`(${G}.action('ability'), 1)`);
    await page.waitFor(async () => !(await boatState(page)).flying, 60000, 'the helicopter to land');
    await reset(page);
  }],
  ['the fruit boat: E sets a route to the nearest buyer; there the route ends and the prompt offers the E to sell', async (page) => {
    const st = () => page.ev(`JSON.stringify({ lead: ${G}.marketLead, prompt: document.getElementById('prompt').classList.contains('hidden') ? '' : document.getElementById('prompt').innerText, earned: ${G}.jobs.earned })`).then(JSON.parse);
    // somewhere in the city not already alongside a buyer (there E would sell at once), with a full hold
    let s = null;
    for (const at of ['grand', 'campo', 'bridge', 'cathedral']) {
      await teleport(page, at);
      await page.ev(`(${G}.setBoat('market'), ${G}.abilities.stall = null, 1)`);
      await sleep(800);
      await page.ev(`(${G}.action('ability'), 1)`);
      await sleep(500);
      s = await st();
      if (s.lead) break;
    }
    ok(s.lead && Number.isFinite(s.lead.x), `E should set a route to a buyer: ${j(s)}`);
    // there (put alongside it), stopped: the route gone, the prompt offering the sale
    await page.ev(`(() => { const p = ${G}.player, L = ${G}.marketLead; p.x = L.x; p.z = L.z; p.vx = p.vz = 0; return 1; })()`);
    await sleep(1200);
    s = await st();
    ok(!s.lead && /Sell 12 crates/.test(s.prompt), `alongside, the route should end and the prompt offer the sale: ${j(s)}`);
    await page.ev(`(${G}.action('ability'), 1)`);
    await sleep(1000);
    const s2 = await st();
    ok(s2.earned > s.earned && /Sold out/.test(s2.prompt), `E should sell the lot, the prompt then saying sold out: ${j(s2)}`);
    await reset(page);
  }],
  ['a town job: the painted village market, closed then open', async (page) => {
    await reset(page);
    await page.ev(`(${G}.setBoat('runabout'), ${G}.teleport('paintedVillage'), 1)`);
    await sleep(3000);
    const go = (expr) => page.ev(`(() => { const t = ${expr}; const p = ${G}.player; p.place(t.x, t.z, p.heading); p.vx = p.vz = 0; return 1; })()`);
    await page.ev(`(${G}.deliveries.job && ${G}.deliveries.cancel(), ${G}.clock = 20, 1)`);
    await page.waitFor(() => page.ev(`!!${G}.townJobs.board && ${G}.townJobs.board.kind === 'paintedVillage'`), 12000, 'the village job board');
    await go(`${G}.townJobs.board`);
    await sleep(1200);
    ok(!(await page.ev(`!!${G}.townJobs.job`)), 'the market started after hours');
    await page.ev(`(${G}.townJobs._nagT = 0, ${G}.clock = 8, 1)`);
    await sleep(1200);
    ok(!(await page.ev(`!!${G}.townJobs.job`)), 'the market started without being accepted');
    ok(String(await page.ev(`${G}.ui.asking`)).startsWith('town'), 'no offer of the market job at the board');
    await page.ev(`(${G}.action('accept'), 1)`);
    await sleep(300);
    ok(await page.ev(`${G}.townJobs.job && ${G}.townJobs.job.kind === 'market'`), 'the market did not start in the morning');
    const before = await page.ev(`${G}.jobs.earned`);
    for (let n = 0; n < 6 && (await page.ev(`!!${G}.townJobs.job`)); n++) { await go(`${G}.townJobs.goal`); await sleep(2000); }
    ok((await page.ev(`${G}.jobs.earned`)) > before, 'the market run was not paid');
    await page.ev(`(${G}.clock = 13, 1)`);
    await reset(page);
  }],
  ['multiplayer: join a world, follow its sky, see and bump another boat, chat, leave', async (page) => {
    // the other player is a script on a plain WebSocket: it opens the world first (so it sets the sky)
    await reset(page);
    await teleport(page, 'port');
    const origin = await page.ev('location.origin');
    const seed = await page.ev(`${G}.mp.seedHex`);
    const bot = new WebSocket(`${origin.replace(/^http/, 'ws')}/mp?seed=${seed}&nick=Bot`);
    const got = [];
    bot.addEventListener('message', (e) => got.push(JSON.parse(e.data)));
    await new Promise((r, x) => { bot.addEventListener('open', r); bot.addEventListener('error', x); });
    const say = (m) => bot.send(JSON.stringify(m));
    try {
      await sleep(300);
      say({ t: 'sky', sky: { clock: 4.5, cycle: false, dm: 30, wx: 'fog', tide: 'auto' } });
      say({ t: 'look', look: { type: 'gondola', paint: {}, fig: false, home: 0b101 } }); // (two lions home at its Lion Quay)
      // the game joins: not without a name (the Worlds panel asks for one), then with one
      await page.ev(`(${G}.mp.setNick(''), ${G}.mp.open(), 1)`);
      await sleep(300);
      ok(!(await page.ev(`${G}.mp.want`)) && (await page.ev(`!document.getElementById('wd-name-note').classList.contains('hidden')`)), 'joined a world with no name');
      await page.ev(`(${G}.ui.closeMenu(), localStorage.removeItem('acqua-lenta-chat-hinted'), ${G}.mp.setNick('Tester'), ${G}.mp.open(), 1)`);
      await page.waitFor(() => page.ev(`${G}.mp.on`), 15000, 'the game to join the world');
      ok(!(await page.ev(`${G}.mp.isHost`)), 'the game opened the world, though the bot was there first');
      await page.waitFor(() => page.ev(`${G}.lions.quay.statues.count === 2`), 5000, 'the opener’s lions on the Lion Quay');
      // someone to talk to: the first time, a hint says how to chat, until the chat is opened
      const hint = await page.ev(`(() => { const h = document.querySelector('#chat .ch-hint'); return h.classList.contains('hidden') ? '' : h.textContent; })()`);
      ok(/Enter to chat/.test(hint), `no "Enter to chat" hint the first time there's someone to chat with: ${j(hint)}`);
      await page.ev(`(${G}.chat.open(), ${G}.chat.close(), 1)`);
      ok(await page.ev(`document.querySelector('#chat .ch-hint').classList.contains('hidden') && !!localStorage.getItem('acqua-lenta-chat-hinted')`), 'the chat hint stayed after the chat was opened');
      // a new name goes out when it's finished, not letter by letter as it's typed
      await page.ev(`(() => { const i = document.getElementById('wd-nick'); i.value = 'Tes'; i.dispatchEvent(new Event('input')); i.value = 'Tessa'; i.dispatchEvent(new Event('input')); })()`);
      await sleep(400);
      ok(!got.some((m) => m.t === 'nick'), 'a half-typed name was sent');
      await page.ev(`document.getElementById('wd-nick').dispatchEvent(new Event('change'))`);
      await sleep(400);
      const nicks = got.filter((m) => m.t === 'nick').map((m) => m.nick);
      ok(nicks.length === 1 && nicks[0] === 'Tessa', `the finished name wasn't sent once: ${j(nicks)}`);
      // the bot sails right alongside, then on top of you
      const p0 = JSON.parse(await page.ev(`JSON.stringify({ x: ${G}.player.x, z: ${G}.player.z, h: ${G}.player.heading })`));
      const side = [Math.cos(p0.h), -Math.sin(p0.h)];
      for (let i = 0; i < 15; i++) { say({ t: 's', d: [p0.x + side[0] * 12, p0.z + side[1] * 12, p0.h, 0, 0, 0, 0] }); await sleep(100); }
      const seen = JSON.parse(await page.ev(`(() => { const g = ${G}, r = [...g.mp.others.values()][0]; return JSON.stringify(r && { type: r.boat.type, nick: r.nick, vis: r.boat.root.visible, d: Math.hypot(r.x - g.player.x, r.z - g.player.z), sky: g.mp.sky && g.mp.sky.wx, wx: g.weather.mode, clock: g.clock, map: g._markers().filter((m) => m.kind === 'player').length }); })()`));
      ok(seen && seen.type === 'gondola' && seen.nick === 'Bot' && seen.vis && Math.abs(seen.d - 12) < 3, `the other boat isn't drawn alongside: ${j(seen)}`);
      // it leaves a wake as it goes by, and none reaching back when it's suddenly somewhere else
      for (let i = 0; i < 12; i++) { say({ t: 's', d: [p0.x + side[0] * 12 + Math.sin(p0.h) * i * 0.4, p0.z + side[1] * 12 + Math.cos(p0.h) * i * 0.4, p0.h, 0, 4, 1, 0] }); await sleep(100); }
      const left = await page.ev(`[...${G}.mp.others.values()][0].wake.samples.length`);
      ok(left > 3, `the other boat should leave a wake: ${left}`);
      for (let i = 0; i < 15; i++) { say({ t: 's', d: [p0.x + side[0] * 12, p0.z + side[1] * 12, p0.h, 0, 0, 0, 0] }); await sleep(100); }
      ok(seen.wx === 'fog' && Math.abs(seen.clock - 4.5) < 0.6, `the sky doesn't follow the world's opener: ${j(seen)}`);
      ok(seen.map === 1, 'the other player is not on the map');
      // not the opener: the sky's controls are greyed out and a change is refused; and a menu doesn't stop the world
      const lock = JSON.parse(await page.ev(`(() => { const g = ${G}, $ = (id) => document.getElementById(id);
        g.ui.openMenu('time-menu'); g.ui.h.onWeather('storm');
        return JSON.stringify({ wx: $('m-weather').querySelector('button').disabled, hour: $('m-hour').disabled, note: !$('m-sky-lock').classList.contains('hidden'), mode: g.weather.mode }); })()`));
      ok(lock.wx && lock.hour && lock.note && lock.mode === 'fog', `a joiner could change the opener's sky: ${j(lock)}`);
      const t0 = await page.ev(`(${G}.traffic.boats[0] || {}).x`);
      await sleep(1500);
      const t1 = await page.ev(`(${G}.traffic.boats[0] || {}).x`);
      ok(t0 !== t1, `the world stopped for a menu in a shared world (traffic at ${t0} then ${t1})`);
      await page.ev(`(${G}.ui.closeMenu(), 1)`);
      // the tab hidden (faked: the drawing loop stopped, as the browser stops it): the world still goes on
      await page.ev(`(() => { const g = ${G}; window.__hid = true; Object.defineProperty(document, 'hidden', { configurable: true, get: () => !!window.__hid });
        g.renderer.setAnimationLoop(null); document.dispatchEvent(new Event('visibilitychange')); return 1; })()`);
      const h0 = await page.ev(`(${G}.traffic.boats[0] || {}).x`);
      await sleep(1500);
      const hid = JSON.parse(await page.ev(`JSON.stringify({ x: (${G}.traffic.boats[0] || {}).x, worker: !!${G}._behind })`));
      await page.ev(`(() => { const g = ${G}; window.__hid = false; document.dispatchEvent(new Event('visibilitychange')); g.renderer.setAnimationLoop(() => g.frame()); return 1; })()`);
      ok(hid.worker && hid.x !== h0 && !(await page.ev(`!!${G}._behind`)), `a hidden tab stopped the shared world: ${j({ h0, ...hid })}`);
      ok(got.some((m) => m.t === 's') && got.some((m) => m.t === 'look' && m.look.type === 'dinghy'), 'the bot never heard the game’s boat');
      // a bump: the bot parks right on you, and your boat eases off it
      for (let i = 0; i < 15; i++) { say({ t: 's', d: [p0.x, p0.z, p0.h + 1.2, 0, 0, 0, 0] }); await sleep(100); }
      const off = await page.ev(`Math.hypot(${G}.player.x - ${p0.x}, ${G}.player.z - ${p0.z})`);
      ok(off > 0.8, `two boats on the same spot didn't bump apart (moved ${off.toFixed(2)} m)`);
      // chat both ways, filtered
      await page.ev(`(${G}.mp.chat('ahoy there'), 1)`);
      await sleep(600);
      ok(got.some((m) => m.t === 'chat' && m.text === 'ahoy there'), 'the bot never heard the game’s chat');
      say({ t: 'chat', text: 'shit, nice boat' });
      await sleep(600);
      const log = await page.ev(`document.querySelector('#chat .ch-log').textContent`);
      ok(/Bot ★★★★, nice boat/.test(log) && /ahoy there/.test(log), `the chat box shows: ${j(log)}`);
      // what the bot's E shows is drawn on its boat: rolled over, lights flashing and a siren, two police boats after it
      say({ t: 'fx', fx: { f: 3.1, s: 2, j: [0.2, -0.2], k: [p0.x, p0.z - 8, 0, 0], a: [p0.x + 600, p0.z, 0], p: [[p0.x + 25, p0.z, 0], [p0.x - 25, p0.z, 0]] } });
      await sleep(700);
      const fx = JSON.parse(await page.ev(`(() => { const r = [...${G}.mp.others.values()][0], F = r.fx; return JSON.stringify({ flip: r.boat.flip, lights: F.lights.length, siren: !!F.siren, cops: F.cops.length, copVis: F.cops.every((c) => c.b.root.parent === ${G}.scene), copSiren: !!F.copSiren, skier: !!(F.skier && F.skier.mesh.parent), carrier: !!(F.carrier && F.carrier.boat.root.parent) }); })()`));
      ok(Math.abs(fx.flip - 3.1) < 0.01 && fx.lights > 0 && fx.siren && fx.cops === 2 && fx.copVis && fx.copSiren && fx.skier && fx.carrier, `the other boat's E (flip, siren, skier, its carrier, police after it) isn't shown: ${j(fx)}`);
      // their police boats are solid to you too: driven into one, you're pushed off it
      const bump = JSON.parse(await page.ev(`(() => { const g = ${G}, p = g.player, c = [...g.mp.others.values()][0].fx.cops[0].b, at = [p.x, p.z, p.heading];
        p.place(c.x + 0.6, c.z, c.heading); const d0 = Math.hypot(p.x - c.x, p.z - c.z);
        for (let i = 0; i < 5; i++) g.mp.step(0.016, p);
        const d1 = Math.hypot(p.x - c.x, p.z - c.z); p.place(...at); return JSON.stringify({ d0, d1 }); })()`));
      ok(bump.d1 > bump.d0 + 0.5, `the other player's police boat should be solid to you: ${j(bump)}`);
      // its easter-egg song: heard here, in step with it; quiet while your own song plays, back when yours stops
      say({ t: 'fx', fx: { m: [3, 40] } });
      await sleep(700);
      const song = () => page.ev(`(() => { const S = ${G}.mp.songs, P = S.players[S.id]; return JSON.stringify({ id: S.id, src: !!S.src, at: P && P.el ? Math.round(P.el.currentTime) : null }); })()`).then(JSON.parse);
      let sg = await song();
      ok(sg.id === 3 && sg.src, `the other player's song isn't heard: ${j(sg)}`);
      ok(await page.ev(`${G}.music.level === 1 && ${G}.score.level === 1`), 'near another player’s song your own background music should play on');
      const own = (on) => page.ev(`(() => { const m = ${G}.subMusic; if (${on}) { m._keep = [m.playing, m.el]; m.playing = true; m.el = m.el || { currentTime: 0 }; } else { [m.playing, m.el] = m._keep; } return 1; })()`);
      await own(true); await sleep(300);
      sg = await song();
      ok(!sg.id && !sg.src, `with your own song playing you should hear only yours: ${j(sg)}`);
      await own(false); await sleep(300);
      ok((await song()).id === 3, 'once your own song stops, the other player\'s should come back');
      // their cinematic scene: played here where theirs is, as far in, their boat hidden meanwhile
      const errs0 = page.errors.length;
      for (const [id, at] of [[1, -2], [2, 12], [3, 9], [5, 11]]) {
        say({ t: 'fx', fx: { q: [id, p0.x + 15, p0.z, p0.h, 1, at] } });
        await sleep(700);
        const sc = JSON.parse(await page.ev(`(() => { const r = [...${G}.mp.others.values()][0], S = r.fx.scene; return JSON.stringify({ kind: S && S.kind, active: S && S.active, watching: S && S.watching, t: S && S.t, shown: r.boat.root.visible, mine: !!${G}.cutscene }); })()`));
        ok(sc.kind === id && sc.active && sc.watching && Math.abs(sc.t - at) < 1.5 && !sc.shown && !sc.mine, `the other player's scene ${id} isn't played here in step, their boat hidden: ${j(sc)}`);
        // the liner's and the Iron Runner's are set at night: near one, it's night here too (whose world it is)
        const night = { 1: 23.2, 2: 19.4 }[id], clock = await page.ev(`${G}.clock`);
        if (night) ok(Math.abs(clock - night) < 0.05, `near the other player's scene ${id} it should be its night here (${night}), not ${clock}`);
      }
      say({ t: 'fx', fx: {} });
      for (let i = 0; i < 5; i++) { say({ t: 's', d: [p0.x + 15, p0.z, p0.h, 0, 0, 0, 0] }); await sleep(100); }
      await sleep(500);
      const sc0 = JSON.parse(await page.ev(`(() => { const r = [...${G}.mp.others.values()][0]; return JSON.stringify({ scene: !!r.fx.scene, shown: r.boat.root.visible }); })()`));
      ok(!sc0.scene && sc0.shown, `once their scene stops, it should go and their boat come back: ${j(sc0)}`);
      const back = JSON.parse(await page.ev(`JSON.stringify({ clock: ${G}.clock, sky: ${G}.mp.sky && ${G}.mp.sky.clock, held: !!${G}._skyHeld })`));
      ok(!back.held && Math.abs(back.clock - 23.2) > 0.1 && Math.abs(back.clock - 19.4) > 0.1, `after their scene, the world's own hour should come back: ${j(back)}`);
      // your own night-time scene in someone else's world keeps its hour (the opener's sky no longer pulls it back)
      // (the liner scene marked as playing and the clock stepped on half a minute, in one go: no frame between)
      const mine = JSON.parse(await page.ev(`(() => { const g = ${G}, S = g.scenes[0]; S.active = true; g.clock = 23.2;
        const own = g._sceneNight(); for (let k = 0; k < 30; k++) g._timeOfDay(1); const c = g.clock; S.active = false; return JSON.stringify({ own, c, sky: !!g.mp.sky }); })()`));
      ok(mine.sky && mine.own === 'own' && Math.abs(mine.c - 23.2) < 0.01, `your own night-time scene in someone else's world lost its hour: ${j(mine)}`);
      ok(page.errors.length === errs0, `errors playing their scenes: ${j(page.errors.slice(errs0))}`);
      say({ t: 'fx', fx: {} });
      await sleep(500);
      const fx0 = JSON.parse(await page.ev(`(() => { const r = [...${G}.mp.others.values()][0], F = r.fx; return JSON.stringify({ flip: r.boat.flip, lights: F.lights.length, siren: !!F.siren, cops: F.cops.length, copSiren: !!F.copSiren, skier: !!F.skier, carrier: !!F.carrier }); })()`));
      ok(!fx0.flip && !fx0.lights && !fx0.siren && !fx0.cops && !fx0.copSiren && !fx0.skier && !fx0.carrier, `the other boat's E stayed after it stopped: ${j(fx0)}`);
      // the lifeboat's tiger and the steamboat's whistles, on the other player's boat: seen, and heard from there (their film isn't yours)
      await page.ev(`(() => { const A = ${G}.audio; window.__heard = []; for (const n of ['tiger', 'steamWhistle']) { const f = A[n].bind(A); A[n] = (k, at) => { window.__heard.push([n, k, !!at]); f(k, at); }; } })()`);
      for (const [type, e, kind] of [['lifeboat', 'cat-roar', 'tiger'], ['steamboat', 'toot', 'steamWhistle']]) {
        say({ t: 'look', look: { type, paint: {}, fig: false } });
        for (let i = 0; i < 6; i++) { say({ t: 's', d: [p0.x + 15, p0.z, p0.h, 0, 0, 0, 0] }); await sleep(100); }
        say({ t: 'ev', e });
        await sleep(1100);
        const o = JSON.parse(await page.ev(`(() => { const r = [...${G}.mp.others.values()][0], C = r.boat.parts && r.boat.parts.userData.crew; return JSON.stringify({ type: r.boat.type, act: C && C.act, heard: window.__heard, film: document.body.classList.contains('film-1928') }); })()`));
        ok(o.type === type && o.act && o.heard.some((h) => h[0] === kind && h[2]) && !o.film, `the other player's ${type} isn't seen and heard at it: ${j(o)}`);
      }
      await page.ev(`(delete ${G}.audio.tiger, delete ${G}.audio.steamWhistle, 1)`);
      ok(page.errors.length === errs0, `errors showing their boats: ${j(page.errors.slice(errs0))}`);
      // and yours reaches the bot: a siren on, a horn
      await page.ev(`(${G}.abilities._sirenOn(${G}.player), ${G}.mp.event('horn'), 1)`);
      await sleep(600);
      await page.ev(`(${G}.abilities._sirenOff(), 1)`);
      ok(got.some((m) => m.t === 'fx' && m.fx.s === 3) && got.some((m) => m.t === 'ev' && m.e === 'horn'), `the bot never saw your siren or heard your horn: ${j(got.filter((m) => m.t === 'fx' || m.t === 'ev').slice(-4))}`);
      // a paid jump to the bot from somewhere else: the button in the Worlds panel, then the jump itself
      await page.ev(`(${G}.jobs.earned = 400, ${G}.lobby.render(), 1)`);
      const btn = await page.ev(`(() => { const b = document.querySelector('#wd-here button[data-do="tp"]'); return b ? b.textContent + (b.disabled ? ' (off)' : '') : ''; })()`);
      ok(btn === 'Teleport · €150', `no teleport button by the other player: ${j(btn)}`);
      await teleport(page, 'lake');
      await page.ev(`(document.querySelector('#wd-here button[data-do="tp"]').click(), 1)`);
      await sleep(300);
      const tp = JSON.parse(await page.ev(`(() => { const g = ${G}, r = [...g.mp.others.values()][0]; return JSON.stringify({ d: Math.hypot(r.x - g.player.x, r.z - g.player.z), eur: g.jobs.earned }); })()`));
      ok(tp.d < 80 && tp.eur === 250, `the paid jump to the other player didn't land by them for €150: ${j(tp)}`);
      // come by an invite link: the same jump by itself, free
      await teleport(page, 'lake');
      await page.ev(`(${G}.mp.arriving = true, 1)`);
      await sleep(500);
      const inv = JSON.parse(await page.ev(`(() => { const g = ${G}, r = g.mp.others.get(g.mp.host); return JSON.stringify({ d: Math.hypot(r.x - g.player.x, r.z - g.player.z), eur: g.jobs.earned, on: g.mp.arriving }); })()`));
      ok(inv.d < 80 && inv.eur === 250 && !inv.on, `invited in, you should start beside the opener, free: ${j(inv)}`);
      // leave: the other boat goes, the sky is yours again
      await page.ev(`(${G}.mp.leave(), 1)`);
      await sleep(800);
      const after = JSON.parse(await page.ev(`JSON.stringify({ n: ${G}.mp.others.size, on: ${G}.mp.on, wx: ${G}.weather.mode, url: location.search })`));
      ok(after.n === 0 && !after.on && after.wx !== 'fog' && !/mp/.test(after.url), `leaving didn't put things back: ${j(after)}`);
      ok(got.some((m) => m.t === 'leave'), 'the bot never heard the game leave');
    } finally {
      bot.close();
      await page.ev(`(${G}.mp.want && ${G}.mp.leave(), 1)`);
    }
  }],

  ['underwater trials: dived deep, the gates are down there (a lake, then a trench’s floor), count only dived, and the regatta’s rivals are subs', async (page) => {
    for (const place of ['lake', 'deepTrench']) {
      await reset(page); // (a fresh sub each time: one still deep from the last place would go up on E)
      await teleport(page, place);
      await page.ev(`(${G}.switchBoat('minisub'), 1)`); await sleep(800);
      await page.ev(`(${G}.action('ability'), 1)`); await sleep(1500);
      await page.ev(`(${G}.action('ability'), 1)`); await sleep(8000);
      ok(await page.ev(`${G}.abilities.special.deep`), `the mini-sub didn't get down deep in the ${place}`);
      await page.ev(`(${G}.startTrial('sprint'), 1)`); await sleep(500);
      const t = JSON.parse(await page.ev(`(() => { const T = ${G}.trials; return JSON.stringify({ under: !!T.under, ys: T.route.map((g) => g.y), lift: ${G}.player.lift, name: document.getElementById('trial-name').textContent }); })()`));
      const floor = place === 'deepTrench' ? -50 : -10; // (a lake: the mini-sub's 22 m; a trench: its floor, ~70 m)
      ok(t.under && t.name === 'Underwater Sprint' && t.ys.every((y) => y < floor) && Math.abs(t.lift - t.ys[0]) < 8, `not an underwater course in the ${place}: ${j(t)}`);
      // through the first gate on the surface: not counted; dived: counted
      const pass = JSON.parse(await page.ev(`(() => { const g = ${G}, T = g.trials, q = T.gates.gates[0], p = g.player, h = Math.atan2(q.dx, q.dz);
        T.state = 'running';
        const through = () => { p.place(q.x - q.dx * 8, q.z - q.dz * 8, h); T.update(0.016, p); p.place(q.x + q.dx * 6, q.z + q.dz * 6, h); T.update(0.016, p); return T.active_i; };
        const lift = p.lift; p.lift = 0; p.submerged = false;
        const surf = through();
        p.lift = lift; p.submerged = true;
        return JSON.stringify({ surf, dived: through() }); })()`));
      ok(pass.surf === 0 && pass.dived === 1, `an underwater gate counted on the surface, or not dived: ${j(pass)}`);
      // (no ghost being raced: no "behind the ghost" at the gates. It used to call your whole time the gap)
      ok(await page.ev(`${G}.ghosts.split(0, 12) === null`), 'a trial with no ghost calls out a gap to one');
      await page.ev(`(${G}.trials.cancel(null), 1)`);
      await page.ev(`(${G}.startTrial('regatta'), 1)`); await sleep(1500);
      const r = JSON.parse(await page.ev(`JSON.stringify(${G}.regatta.rivals.map((r) => [r.sub, r.b.lift]))`));
      ok(r.length >= 2 && r.every(([s, l]) => s && l < -5) && r.some(([s]) => s !== 'minisub'), `the regatta's rivals aren't other subs, dived: ${j(r)}`);
      await page.ev(`(${G}.trials.cancel(null), 1)`);
    }
    await reset(page);
  }],

  ['a teleport from the menu costs €150: priced on every card, greyed out when the purse is short, paid and said so', async (page) => {
    await reset(page);
    // the menu as it opens with n in the purse: the fee line, and each card's price tag and whether it can be pressed
    const menu = (n) => page.ev(`(() => { const g = ${G}; g.jobs.earned = ${n}; g.ui.openMenu('teleport-menu');
      const cards = [...document.querySelectorAll('#teleport-menu [data-tp]')];
      const quay = cards.shift(); // (the Lion Quay's comes first, and it's free)
      const out = { quay: !quay.disabled && quay.dataset.tp + ' ' + quay.querySelector('.tp-price').textContent, line: document.getElementById('tp-fee').textContent, off: cards.filter((b) => b.disabled).length, n: cards.length,
        tags: cards.filter((b) => (b.querySelector('.tp-price') || {}).textContent === '€150').length };
      g.ui.closeMenu(); return JSON.stringify(out); })()`);
    const short = JSON.parse(await menu(100));
    ok(short.n > 10 && short.off === short.n && short.tags === short.n && /€150.*You have €100/.test(short.line), `with €100 every card should be greyed out, priced, the line saying why: ${j(short)}`);
    ok(short.quay === 'lionQuay Free', `the Lion Quay should be free whatever's in the purse: ${j(short)}`);
    // (including lions collected before delivery was removed)
    const cargo = JSON.parse(await page.ev(`(() => { const g = ${G}, L = g.lions, was = JSON.stringify(L.data); L.data.core = [...new Set([...L.data.core, 'column'])]; L.data.home = [];
      const fee = g._teleportFee('lionQuay'); L.data = JSON.parse(was); return JSON.stringify([fee, g._teleportFee('lionQuay')]); })()`));
    ok(cargo[0] === 0 && cargo[1] === 0, `the Lion Quay must remain free with previously undelivered lions: ${j(cargo)}`);
    const rich = JSON.parse(await menu(200));
    ok(rich.off === 0 && rich.tags === rich.n && /you have €200/.test(rich.line), `with €200 every card should be open: ${j(rich)}`);
    const paid = JSON.parse(await page.ev(`(() => { const g = ${G}, x = g.player.x;
      document.querySelector('#teleport-menu [data-tp="lake"]').click();
      return JSON.stringify({ left: g.jobs.earned, moved: Math.abs(g.player.x - x) > 1, said: document.getElementById('toast').textContent }); })()`));
    ok(paid.moved && paid.left === 50 && /−€150/.test(paid.said), `a €150 teleport with €200: ${j(paid)}`);
    // (and short of the fee by another way in, the jump itself still refuses)
    const refused = JSON.parse(await page.ev(`(() => { const g = ${G}, x = g.player.x; g.jobs.earned = 100; g.teleport('grand', 150);
      return JSON.stringify({ left: g.jobs.earned, moved: Math.abs(g.player.x - x) > 1, said: document.getElementById('toast').textContent }); })()`));
    ok(!refused.moved && refused.left === 100 && /Not enough money/.test(refused.said), `a teleport with €100 should be refused: ${j(refused)}`);
    await page.ev(`(${G}.jobs.earned = 0, 1)`);
    await reset(page);
  }],

  ['on land, the duck boat and the parked helicopter swap where they stand (V and the menu); nothing else does', async (page) => {
    await reset(page);
    await teleport(page, 'island');
    // open flat ground on the island: well above the water, far from houses and slopes
    const spot = JSON.parse(await page.ev(`(async () => { const { groundAt, duckSdf } = await import('/src/boats/duckboat.js'); const { TIDE } = await import('/src/environment/tide.js');
      const g = ${G}, p = g.player, x0 = p.x, z0 = p.z;
      g.setBoat('duck');
      // (and room there for the helicopter too, as the game itself judges it: trees and sheds count)
      for (let d = 20; d < 900; d += 10) for (let k = 0; k < 36; k++) {
        const a = (k / 36) * Math.PI * 2, x = x0 + Math.cos(a) * d, z = z0 + Math.sin(a) * d;
        if (groundAt(x, z) - TIDE.h > 1 && duckSdf(x, z) > 7) { p.place(x, z, 0); if (g.landFits('heli')) return JSON.stringify({ x, z }); }
      }
      return 'null'; })()`));
    ok(spot, 'open ground on the island for the duck boat, with room for the helicopter');
    // (both in the V list)
    await page.ev(`(async () => { const { settings } = await import('/src/core/settings.js'); settings.skipBoats = (settings.skipBoats || []).filter((t) => t !== 'heli' && t !== 'duck'); return 1; })()`);
    await page.ev(`(${G}.setBoat('duck'), ${G}.player.place(${spot.x}, ${spot.z}, 0), 1)`);
    await sleep(1500);
    const state = () => page.ev(`(() => { const g = ${G}, S = g.abilities.special; return JSON.stringify({ t: g.player.type, land: !!(S && (S.onLand || S.ashore)), lift: +g.player.lift.toFixed(2) }); })()`).then(JSON.parse);
    const s0 = await state();
    ok(s0.t === 'duck' && s0.land, `the duck boat should be up on its wheels: ${j(s0)}`);
    await page.ev(`(${G}.action('cycleBoat'), 1)`); await sleep(600);
    const s1 = await state();
    ok(s1.t === 'heli' && s1.land && s1.lift > 0.5, `V on land should park the helicopter there: ${j(s1)} (${await page.ev("document.getElementById('toast').textContent")})`);
    await page.ev(`(${G}.switchBoat('dinghy'), 1)`); await sleep(300);
    const s2 = await state();
    ok(s2.t === 'heli', `a water boat shouldn't be put on land: ${j(s2)}`);
    await page.ev(`(${G}.switchBoat('duck'), 1)`); await sleep(1000);
    const s3 = await state();
    ok(s3.t === 'duck' && s3.land, `from the menu, the helicopter should swap back to the duck boat on its wheels: ${j(s3)}`);
    await reset(page);
  }],

  ['the shipyard giant: a boat steers in through the breach in its side, into the flooded hold', async (page) => {
    await reset(page);
    await page.ev(`(${G}.setBoat('dinghy'), 1)`);
    await teleport(page, 'arsenale');
    // the giant's frame, as arsenale.js works it out (rigid in world space, across the basin at v = 15)
    const F = JSON.parse(await page.ev(`(async () => { const { toGrid, toWorld } = await import('/src/world/layout.js'); const R = await import('/src/world/regions/index.js');
      const p = ${G}.player, [gx, gz] = toGrid(p.x, p.z), r = R.regionsNear(gx, gz).filter((q) => q.kind === 'arsenale').sort((a, b) => Math.hypot(a.cx - gx, a.cz - gz) - Math.hypot(b.cx - gx, b.cz - gz))[0];
      const at = (u) => toWorld(...r.f.grid(u, 15)), [cx, cz] = at(0), a = at(-30), c = at(30), yaw = Math.atan2(a[0] - c[0], a[1] - c[1]);
      return JSON.stringify({ cx, cz, c: Math.cos(yaw), s: Math.sin(yaw), side: r.h(61) < 0.5 ? -1 : 1 }); })()`));
    const local = async () => JSON.parse(await page.ev(`(() => { const p = ${G}.player, dx = p.x - ${F.cx}, dz = p.z - ${F.cz};
      return JSON.stringify({ x: dx * ${F.c} - dz * ${F.s}, z: dx * ${F.s} + dz * ${F.c} }); })()`));
    // 45 m off the breach, bow on to it
    const x0 = F.cx + F.side * 45 * F.c - 13.7 * F.s, z0 = F.cz - F.side * 45 * F.s - 13.7 * F.c;
    const head = Math.atan2(-F.side * F.c, F.side * F.s);
    await page.ev(`(${G}.player.place(${x0}, ${z0}, ${head}), 1)`);
    await sleep(800);
    await throttle(page, 0.6);
    await sleep(9000);
    await throttle(page, 0);
    const p = await local();
    ok(F.side * p.x < 15 && Math.abs(p.z + 13.7) < 9, `the dinghy should be inside the hold (past the hull at 17.5 m from the middle): ${j(p)}`);
    // the shipyard lion's boat is moored in there: in the hold of its own shipyard's giant
    const lion = JSON.parse(await page.ev(`(async () => { const { toGrid, toWorld } = await import('/src/world/layout.js'); const R = await import('/src/world/regions/index.js');
      const l = ${G}.lions.list.find((q) => q.id === 'arsenale'); if (!l) return 'null';
      const [gx, gz] = toGrid(l.x, l.z), r = R.regionsNear(gx, gz).filter((q) => q.kind === 'arsenale').sort((a, b) => Math.hypot(a.cx - gx, a.cz - gz) - Math.hypot(b.cx - gx, b.cz - gz))[0];
      const at = (u) => toWorld(...r.f.grid(u, 15)), [cx, cz] = at(0), a = at(-30), c = at(30), yaw = Math.atan2(a[0] - c[0], a[1] - c[1]), C = Math.cos(yaw), S = Math.sin(yaw);
      const dx = l.x - cx, dz = l.z - cz; return JSON.stringify({ x: dx * C - dz * S, z: dx * S + dz * C }); })()`));
    ok(lion && Math.abs(lion.x) < 14 && Math.abs(lion.z + 14) < 20, `the shipyard lion should be in the giant's hold: ${j(lion)}`);
    await reset(page);
  }],

  ['the sea fortress: its moored carrier solid with a deck to land on, fighters and helicopters on their tracks, the lion in the harbour, the rocket plane from the berth, 1111 kn, both planes flown in straight down the runway, V the seaplane, no fishing, searchlights at night', async (page) => {
    await reset(page);
    await home(page);
    await teleport(page, 'seaFortress');
    await sleep(1500);
    const F = JSON.parse(await page.ev(`(async () => { const { sdfWorld } = await import('/src/world/layout.js'); const { surfaceAt } = await import('/src/boats/seaHeli.js');
      const g = ${G}, A = g.fortress.at; if (!A) return 'null';
      const P = A.P, C = P.carrier, S = A.stands[0].track, H = A.pads[0].track, l = g.lions.list.find((q) => q.id === 'seaFortress');
      const deck = surfaceAt(g.world, C.x, C.z), luv = l ? P.uv(l.x, l.z) : null;
      return JSON.stringify({ stands: A.stands.length, pads: A.pads.length, hull: +sdfWorld(C.x, C.z).toFixed(1), deck: +deck.h.toFixed(1), water: deck.water,
        start: [Math.round(S.at(0).u), Math.round(S.at(0).v)], up: Math.round(S.at(S.T * 0.45).y - P.pave), heliUp: Math.round(H.at(H.T * 0.5).y - P.pave), turn: Math.round(S.T),
        lion: luv && luv.map(Math.round), berth: g.fortress.markers.length, VQ: P.VQ, B: P.B }); })()`));
    ok(F && F.stands === 6 && F.pads === 3, `the fortress's life should be built round you: ${j(F)}`);
    ok(F.hull < 0, `the moored carrier's hull should be solid: ${j(F)}`);
    ok(!F.water && Math.abs(F.deck - 21) < 1.5, `a helicopter should set down on the moored carrier's deck, 21 m up: ${j(F)}`);
    ok(F.up > 150 && F.heliUp > 50 && F.turn < 380, `a fighter's turn should climb out round the circuit (and fit its 380 s), a helicopter's lift it: ${j(F)}`);
    ok(F.lion && F.lion[1] < F.VQ && F.lion[1] > -F.B, `the fortress lion should be moored in the inner harbour: ${j(F)}`);
    ok(F.berth === 2, `the flight line's two berths should be on the maps: ${j(F)}`);
    const st = () => page.ev(`(() => { const g = ${G}, p = g.player, S = g.abilities.special || {}, b = g.fortress.at && g.fortress.at.P.berth, pr = g.abilities.prompt;
      return JSON.stringify({ type: p.type, phase: S.phase, mode: S.mode, runway: !!(S.dest && S.dest.runway), pick: g.ui.shipPickOpen ? [...document.querySelectorAll('#ship-pick button')].map((q) => q.dataset.v) : null, lift: +(p.lift || 0).toFixed(1), kn: Math.round(p.forwardSpeed * 1.944),
        berth: b ? Math.round(Math.hypot(p.x - b.x, p.z - b.z)) : null, prompt: pr && pr.text }); })()`);
    // the test station: its engine stand put to just before a run lights, and the flame's out again after
    const stand = () => page.ev(`(() => { const S = ${G}.fortress.at.station; return JSON.stringify({ burning: S.burning, fire: S.fire.visible, steam: S.steam.filter((s) => s.visible).length }); })()`).then(JSON.parse);
    await page.ev(`import('/src/life/testStation.js').then((m) => { const S = ${G}.fortress.at.station; S.skip = (238 - m.runAt(Date.now() / 1000, S.salt)) % 240; return 1; })`);
    await sleep(300);
    ok(!(await stand()).fire, 'the engine stand should be quiet before its run');
    await page.ev(`(${G}.fortress.at.station.skip += 5, 1)`);
    await sleep(500);
    let run = await stand();
    ok(run.burning && run.fire && run.steam > 5, `the engine stand should be firing, in a cloud of steam: ${j(run)}`);
    await page.ev(`(${G}.fortress.at.station.skip += 40, 1)`);
    await sleep(300);
    run = await stand();
    ok(!run.fire && !run.steam, `its run over, the engine stand should be quiet again: ${j(run)}`);
    await page.ev(`(${G}.fortress.at.station.skip = 0, 1)`);
    // stopped in the berth: the prompt, and E takes out the rocket plane down the runway
    await page.ev(`(() => { const P = ${G}.fortress.at.P, b = P.berth; window.__fort = [P.carrier.x, P.carrier.z]; ${G}.player.place(b.x + 4, b.z, b.h); return 1; })()`);
    await sleep(1500);
    let s = JSON.parse(await st());
    ok(s.prompt === 'Fly the rocket plane', `stopped in the berth, the prompt should offer the rocket plane: ${j(s)}`);
    // (its own fighter just then lined up at the runway's end; and, coming back, one about to touch down)
    const fighterAt = (tt) => page.ev(`(() => { const A = ${G}.fortress.at, F = A.flights, O = F.F[1]; for (const f of F.F) Object.assign(f, { late: 0, held: false, aside: 0, phi: null, round: 0, up: 0, end: 0 }); const q = F._turn(1, Date.now() / 1000); O.late = q.tt - q.track.T - 1; /* (the other flight parked: it might want the runway first) */ F.F[0].late = F._turn(0, Date.now() / 1000).tt - ${tt}; return 1; })()`);
    const onRunway = () => page.ev(`(() => { const A = ${G}.fortress.at, P = A.P; return A.stands.filter((S) => { const q = S.root.position, [u, v] = P.runway.uv(q.x, q.z); return Math.abs(u) < P.RL + 20 && Math.abs(v - P.RV) < 22 && q.y < P.pave + 20; }).length; })()`);
    await fighterAt(21);
    await sleep(300);
    ok(await onRunway() === 1, 'its own fighter should be on the runway, for the check');
    await page.ev(`(${G}.action('ability'), 1)`);
    await sleep(1500);
    ok(await onRunway() === 0, 'you’re taking off: its own fighters should be off the runway');
    s = JSON.parse(await st());
    ok(s.type === 'rocket' && s.phase === 'roll' && s.lift < 3 && s.kn === 0, `E in the berth should put you in the rocket plane at the end of the runway, held for the countdown: ${j(s)}`);
    ok(/T minus \d/.test(await page.ev(`document.getElementById('fl-status').textContent`)), 'the flight panel should show the countdown');
    try { await page.waitFor(async () => { s = JSON.parse(await st()); return s.phase === 'fly' && s.lift > 20; }, 30000, 'the take-off'); } catch { /* (said below) */ }
    // the station's dishes swing round after it
    const aim = () => page.ev(`(() => { const S = ${G}.fortress.at?.station, T = S && S.target; if (!T) return 9; return Math.max(...S.trackers.map(({ turn }) => { const o = turn.position, a = Math.atan2(T.x - o.x, T.z - o.z) - turn.rotation.y; return Math.abs(Math.atan2(Math.sin(a), Math.cos(a))); })); })()`);
    let off = 9;
    try { await page.waitFor(async () => (off = await aim()) < 0.25, 9000, 'the dishes'); } catch { /* (said below) */ }
    ok(off < 0.25, `the tracking dishes should follow the rocket plane: ${off} rad off it`);
    ok(s.phase === 'fly' && s.lift > 20, `the rocket plane should be off the runway and climbing: ${j(s)}`);
    // full burn: 1111 kn
    const shift = (type) => page.ev(`(window.dispatchEvent(new KeyboardEvent('${type}', { code: 'ShiftLeft' })), 1)`);
    await throttle(page, 1);
    await shift('keydown');
    const shown = () => page.ev(`document.getElementById('hud-speed').textContent + ' ' + document.getElementById('fl-kn').textContent`);
    try { await page.waitFor(async () => (await shown()) === '1111 1111', 60000, 'full burn'); } catch { /* (said below) */ }
    await sleep(1500);
    s = await shown();
    await shift('keyup');
    await throttle(page, 0);
    ok(s === '1111 1111', `on full burn the rocket plane should go 1111 kn, and both readouts say so: ${s}`);
    // back near the fortress, E: a choice of its runway or a carrier. Its runway: flown in, on the
    // centreline over the threshold (whichever end it comes in by), and never turned harder than its helm can
    const landAt = async (type) => {
      await page.ev(`(() => { const g = ${G}, p = g.player, [x, z] = window.__fort; p.x = x + 1500; p.z = z + 1500; p.vx = p.vz = 0; g.world.buildAllNow(p.x, p.z); g.rig.snap(p); return 1; })()`);
      await sleep(1200);
      await page.ev(`(${G}.action('ability'), 1)`);
      await sleep(300);
      s = JSON.parse(await st());
      ok(s.pick && s.pick[0] === 'fort' && s.pick.includes('auto'), `E near the fortress should offer its runway or a carrier: ${j(s)}`);
      await page.ev(`(() => { document.querySelector('#ship-pick button[data-v="fort"]').click(); const g = ${G}, p = g.player, S = g.abilities.special, T = S.dest.touch(); window.__in = []; window.__took = 0;
        window.__roll = [0, 0]; // (s from the touchdown to being back in the boat; s of it stood still)
        const u = S.update.bind(S); S.update = (dt, q) => { if (S.phase === 'wire') { window.__roll[0] += dt; if (p.speed < 0.5) window.__roll[1] += dt; window.__end = S.dest.places.uv(p.x, p.z)[0] / S.dest.places.RL; } if (S.phase === 'land') window.__took += dt; if (S.phase === 'land' && S.toGo < 150) window.__in.push([(p.x - T.x) * Math.cos(T.h) - (p.z - T.z) * Math.sin(T.h), Math.asin(Math.sin(p.heading - T.h))]); return u(dt, q); }; return 1; })()`);
      await sleep(300);
      s = JSON.parse(await st());
      ok(s.phase === 'land' && s.mode === 'auto' && s.runway, `choosing the runway should fly you in to it: ${j(s)}`);
      await fighterAt(175); // (a fighter on its last way in)
      let back = null, met = 0, who = '';
      for (let k = 0; k < 240 && !back; k++) { await sleep(500); const v = JSON.parse(await st()); if (v.type !== type) back = v; else if (v.phase === 'wire' || k > 30) if (await onRunway()) { met++; who ||= `${k / 2} s in, you ${v.phase}: ${await page.ev(`JSON.stringify(${G}.fortress.at.flights.F)`)}`; } }
      ok(met === 0, `you’re landing: its own fighters should keep off the runway till you’re down and out of the way: ${who}`);
      ok(back && back.type === 'dinghy' && back.berth < 3, `down on the runway and stopped, you should be back in your boat at the berth: ${j(back || JSON.parse(await st()))}`);
      const way = JSON.parse(await page.ev(`JSON.stringify([window.__in.length, Math.max(...window.__in.map((q) => Math.abs(q[0]))), Math.max(...window.__in.map((q) => Math.abs(q[1])))])`));
      ok(way[0] > 30 && way[1] < 1 && way[2] < 0.015, `the last 150 m should be flown straight down the centreline: [samples, m off it, rad] ${j(way)}`);
      const took = await page.ev('window.__took');
      ok(took > 12 && took < 45, `from E to the wheels touching: ${took}`);
      const roll = JSON.parse(await page.ev(`JSON.stringify([...window.__roll, window.__end])`));
      ok(roll[0] > 9 && roll[1] > 2.5 && Math.abs(roll[2]) < 0.97, `the landing should be watched to a stand, on the runway: [s, s stood, how far down it] ${j(roll)}`);
    };
    // (as if it had taken off from some other fortress: the boat's to be at the one it lands at all the same)
    await page.ev(`(${G}.fortress.flightLine.flight = { places: { id: 'elsewhere', berth: { x: 0, z: 0, h: 0 } } }, 1)`);
    await landAt('rocket');
    // no fishing in there
    ok(await page.ev(`${G}.fortress.inside(${G}.player.x, ${G}.player.z) && !${G}._canFish`), 'no fishing inside the fortress');
    // the fighter can come down there too
    await page.ev(`(${G}.setBoat('jet'), 1)`);
    await landAt('jet');
    // V in the rocket plane: the seaplane, still flying, in the same spot
    await sleep(800);
    await page.ev(`(${G}.action('ability'), 1)`);
    await sleep(700);
    const held = await page.ev(`${G}.abilities.special.count`);
    await page.ev(`(${G}.action('ability'), 1)`); // (E again: no waiting for the rest of the countdown)
    await sleep(300);
    ok(held > 2 && await page.ev(`${G}.abilities.special.count`) === 0, `E again should cut the countdown short: ${held} s left before it`);
    try { await page.waitFor(async () => JSON.parse(await st()).lift > 20, 30000, 'the take-off'); } catch { /* (said below) */ }
    const from =JSON.parse(await page.ev(`JSON.stringify([${G}.player.x, ${G}.player.z])`));
    ok(JSON.parse(await st()).lift > 20, `the rocket plane should be in the air by now: ${await st()}`);
    await page.ev(`(${G}.action('cycleBoat'), 1)`);
    await sleep(150);
    const to = JSON.parse(await page.ev(`(() => { const p = ${G}.player, S = ${G}.abilities.special; return JSON.stringify({ type: p.type, flying: !!(S && S.flying), lift: Math.round(p.lift), moved: Math.round(Math.hypot(p.x - ${from[0]}, p.z - ${from[1]})) }); })()`));
    ok(to.type === 'seaplane' && to.flying && to.lift > 20 && to.moved < 160, `V in the rocket plane should make it the seaplane, still flying, where it was: ${j(to)}`);
    await page.ev(`(() => { const g = ${G}, b = g.fortress.at.P.berth; g.setBoat('dinghy'); g.player.place(b.x, b.z, b.h); g.world.buildAllNow(b.x, b.z); g.rig.snap(g.player); return 1; })()`);
    await sleep(1200);
    // the garrison is about, the berths marked
    const y = JSON.parse(await page.ev(`(() => { const A = ${G}.fortress.at; return JSON.stringify({ men: A.guard.men.length, seen: A.guard.body.visible, mark: A.marks.every((M) => M.group.visible) }); })()`));
    ok(y.men > 20 && y.seen && y.mark, `the garrison should be about, and the berths marked: ${j(y)}`);
    // after dark, inside in a small boat: the watch towers' lights swing on to you, with one call on the radio
    await page.ev(`(() => { const g = ${G}, P = g.fortress.at.P, [x, z] = P.local(-150, P.VQ - 130); g.player.place(x, z, 0); g.clock = 23; g.fortress.at.guard.away = Infinity; window.__said = []; // (a new visit: if it was dark earlier on they've called already)
      const t = g.ui.toast; g.ui.toast = function (m, ...a) { window.__said.push(m); return t.call(this, m, ...a); }; window.__unsay = () => { g.ui.toast = t; }; return 1; })()`);
    await sleep(9000);
    const w = JSON.parse(await page.ev(`(() => { const g = ${G}; window.__unsay(); return JSON.stringify({ lit: g.fortress.at.guard.lit, spot: !!g.lamps.spot, calls: window.__said.filter((m) => /in our lights/.test(m)).length }); })()`));
    ok(w.lit > 0 && w.spot && w.calls === 1, `at night in the harbour the towers should light you up and call you once: ${j(w)}`);
    // and the big searchlights sweep outside, the flag down
    const n = JSON.parse(await page.ev(`(() => { const A = ${G}.fortress.at; return JSON.stringify({ lights: A.lights.filter((L) => L.mesh.visible).length, flagUp: A.flagUp, night: +(${G}.atmosphere.night || 0).toFixed(2) }); })()`));
    ok(n.lights > 3 && n.flagUp === 0, `at night the searchlights should be on and the flag coming down: ${j(n)}`);
    await page.ev(`(${G}.clock = 11, 1)`);
    await reset(page);
  }],

  ['the military helicopter: off its pad at the fortress, faster and tighter than the sea helicopter, never down on water, across to a quay by it, V the sea helicopter, and home on its pad', async (page) => {
    await reset(page);
    await home(page);
    await teleport(page, 'seaFortress');
    await sleep(1500);
    const at = (what) => page.ev(`(() => { const g = ${G}, b = g.fortress.at.P.${what}; g.player.place(b.x, b.z, b.h); g.world.buildAllNow(b.x, b.z); g.rig.snap(g.player); return 1; })()`);
    const st = async () => JSON.parse(await page.ev(`(() => { const g = ${G}, p = g.player, S = g.abilities.special || {}, A = g.fortress.at, b = A && A.P.heliBerth, pr = g.abilities.prompt;
      return JSON.stringify({ type: p.type, flying: !!S.flying, landing: !!S.landing, onLand: !!S.onLand, lift: +(p.lift || 0).toFixed(1), kn: Math.round(p.forwardSpeed * 1.944), parked: !!(A && A.heli.visible),
        berth: b ? Math.round(Math.hypot(p.x - b.x, p.z - b.z)) : null, prompt: pr && pr.text, says: document.getElementById('toast').textContent }); })()`));
    const E = () => page.ev(`(${G}.action('ability'), 1)`);
    const until = async (what, fn, ms = 30000) => { let s; try { await page.waitFor(async () => fn(s = await st()), ms, what); } catch { ok(false, `${what}: ${j(s)}`); } return s; };
    await at('heliBerth');
    await sleep(1200);
    let s = await st();
    ok(s.prompt === 'Fly the military helicopter' && s.parked, `stopped in its berth, the prompt should offer the helicopter on its pad: ${j(s)}`);
    await E();
    s = await until('it to lift off', (q) => q.lift > 60);
    ok(s.type === 'milheli' && s.flying && !s.parked, `E in the berth should have you up in it, the pad empty: ${j(s)}`);
    // full throttle with boost, and then the helm hard over, against the sea helicopter's: [kn, rad/s round]
    const best = async (type) => {
      await page.ev(`(() => { const g = ${G}, p = g.player, [x, z] = g.fortress.at.P.local(-900, 0); if (p.type !== '${type}') g.setBoat('${type}'); const S = g.abilities.special; S.flying = true; S.landing = S.onLand = false; S.alt = p.lift = 85; p.x = x; p.z = z; p.vx = p.vz = 0; g.input.keys.add('ShiftLeft'); return 1; })()`);
      await throttle(page, 1);
      await sleep(18000);
      const { kn } = await st();
      await page.ev(`(${G}.input.keys.add('KeyD'), 1)`);
      await sleep(2500);
      const yaw = await page.ev(`Math.abs(${G}.player.yawRate)`);
      await page.ev(`(${G}.input.keys.clear(), 1)`);
      await throttle(page, 0);
      return [kn, +yaw.toFixed(2)];
    };
    const mil = await best('milheli'), sea = await best('heli');
    ok(mil[0] > sea[0] * 1.15 && mil[0] < 240 && mil[1] > sea[1] * 1.3, `it should be faster than the sea helicopter, and quicker round: [kn, rad/s] ${j({ mil, sea })}`);
    await page.ev(`(() => { const g = ${G}; g.setBoat('milheli'); g.fortress.flightLine.flight = { places: g.fortress.at.P }; return 1; })()`);
    // over open water E says no, and it stays up
    await page.ev(`(() => { const g = ${G}, p = g.player, [x, z] = g.fortress.at.P.local(-900, 0); p.x = x; p.z = z; p.vx = p.vz = 0; g.world.buildAllNow(x, z); g.rig.snap(p); return 1; })()`);
    await sleep(500);
    await E();
    await sleep(400);
    s = await st();
    ok(s.flying && !s.landing && /can’t land on water/.test(s.says), `over open water E should be refused: ${j(s)}`);
    // just off the quay: across to it, and down on the stone
    await page.ev(`(() => { const g = ${G}, p = g.player, P = g.fortress.at.P, [x, z] = P.local(-240, P.VQ - 30); p.x = x; p.z = z; p.vx = p.vz = 0; g.world.buildAllNow(x, z); g.rig.snap(p); return 1; })()`);
    await sleep(500);
    await E();
    s = await until('it to come down on the quay', (q) => q.onLand, 40000);
    const dry = await page.ev(`import('/src/world/layout.js').then(({ sdfWorld }) => sdfWorld(${G}.player.x, ${G}.player.z))`);
    ok(s.type === 'milheli' && dry < -1 && s.lift > 0.3 && s.lift < 6, `off the quay it should slide over and land on the stone: ${j(s)}, ${dry} m from the water`);
    // V there: the sea helicopter, stood where it was; and back the other way through the pad
    await page.ev(`(${G}.action('cycleBoat'), 1)`);
    await sleep(300);
    s = await st();
    ok(s.type === 'heli' && s.onLand, `V should make it the sea helicopter, stood where it was: ${j(s)}`);
    await page.ev(`(${G}.setBoat('dinghy'), 1)`);
    await at('heliBerth');
    await sleep(1000);
    await E();
    await until('it to lift off again', (q) => q.type === 'milheli' && q.lift > 50);
    await E();
    s = await until('to be back in the boat, down on its pad', (q) => q.type === 'dinghy', 40000);
    ok(s.berth < 3 && s.lift === 0 && s.parked, `down on its pad you should be back in your boat in the berth beside it: ${j(s)}`);
    // into a tower: back in the boat too
    await E();
    await until('it to lift off a third time', (q) => q.type === 'milheli' && q.lift > 40);
    await page.ev(`(${G}.abilities.special._crash(${G}.player), 1)`);
    await sleep(300);
    s = await st();
    ok(s.type === 'dinghy' && s.berth < 3, `a crash should put you back in your boat: ${j(s)}`);
    await reset(page);
  }],

  ['the ore dock: the barge loads under the chutes and shows it, sells (then waits for more), tips out (never waits)', async (page) => {
    await reset(page);
    await page.ev(`(localStorage.removeItem('acqua-lenta-ore-v1'), ${G}.oreDock.until = 0, 1)`);
    await teleport(page, 'oreDock');
    await page.waitFor(() => page.ev(`!!${G}.oreDock.at`), 8000, 'the ore dock');
    await page.ev(`(${G}.switchBoat('barge'), 1)`);
    // alongside: v 29.5 leaves a metre between the barge (37 m across) and the dock (9.5 m either side of its middle)
    await page.ev(`(() => { const g = ${G}, p = g.player, P = g.oreDock.at.P, [x, z] = P.local(280, 29.5); p.place(x, z, P.h); return 1; })()`);
    const st = () => page.ev(`(async () => { const { localFx } = await import('/src/net/fx.js'); const g = ${G}, p = g.player, S = g.abilities.special, A = g.oreDock.at;
      return JSON.stringify({ type: p.type, v: Math.round(A.P.uv(p.x, p.z)[1]), full: S.full, ore: !!(S.heap && S.heap.visible), down: [...A.angle].filter((a) => a > 0.3).length, prompt: g.abilities.prompt, wait: Math.round(g.oreDock.wait), eur: g.jobs.earned, fx: localFx(g), won: g.achievements.has ? g.achievements.has('oreDock') : null }); })()`).then(JSON.parse);
    const E = () => page.ev(`(${G}.action('ability'), 1)`), pick = (v) => page.ev(`(document.querySelector('#ship-pick button[data-v="${v}"]').click(), 1)`);
    const full = (want, what) => page.waitFor(async () => { const s = await st(); return Math.abs(s.full - want) < 0.001 && !s.fx.l; }, 60000, what);
    await sleep(1500);
    let s = await st();
    ok(s.type === 'barge' && s.prompt && s.prompt.key && /Load/.test(s.prompt.text), `alongside, the prompt should offer to load: ${j(s)}`);
    await E();
    await page.waitFor(async () => (await st()).down > 4, 20000, 'the chutes to come down');
    s = await st();
    ok(s.fx.l && s.fx.l.length === 7, `the others should be sent the loading: ${j(s.fx)}`);
    await full(1, 'a full hold');
    s = await st();
    ok(s.ore && s.fx.e === 1, `a loaded barge should show its ore, to the others too: ${j(s)}`);
    // tipped out: nothing earned, more straight away
    const before = s.eur;
    await E(); await sleep(300); await pick('tip'); await sleep(500);
    s = await st();
    ok(s.full === 0 && !s.ore && s.eur === before && s.wait === 0 && /Load/.test(s.prompt.text), `tipped out, it should be free to load again: ${j(s)}`);
    await E(); await full(1, 'a second full hold');
    await E(); await sleep(300); await pick('sell'); await sleep(500);
    s = await st();
    ok(s.eur === before + 600 && s.wait > 280, `sold: €600, and a wait for more: ${j(s)}`);
    await full(0, 'the hold to empty');
    await E(); await sleep(300);
    s = await st();
    ok(s.full === 0 && !s.fx.l && !s.prompt.key, `no more ore until the pockets fill: ${j(s)}`);
    // the countdown shows all round the dock, whatever you're in; in another boat by the chutes, the barge is what's wanted
    await page.ev(`(() => { const g = ${G}, P = g.oreDock.at.P, [x, z] = P.local(280, 30); g.setBoat('dinghy'); g.player.place(x, z, P.h); return 1; })()`);
    await sleep(1200);
    const left = JSON.parse(await page.ev(`JSON.stringify([document.getElementById('ore-dock').classList.contains('hidden'), document.getElementById('ore-n').textContent, document.getElementById('prompt').textContent])`));
    ok(!left[0] && /^4:/.test(left[1]) && /barge/.test(left[2]), `the panel should count down, and the prompt point to the barge: ${j(left)}`);
    await page.ev(`(localStorage.removeItem('acqua-lenta-ore-v1'), ${G}.oreDock.until = 0, 1)`);
    // the big one: anywhere in the gold box will do, a little askew: the lines bring it in; ten times the barge's hold
    await page.ev(`(() => { const g = ${G}, P = g.oreDock.at.P, [x, z] = P.local(260, 58); g.setBoat('iron'); g.player.place(x, z, P.h + 0.15); g.rig.snap(g.player); return 1; })()`);
    await sleep(900);
    s = await st();
    ok(s.full === 1 && s.prompt.key && /Sell/.test(s.prompt.text), `out in the box with a full hold it should offer to sell: ${j(s)}`);
    const had = s.eur;
    await E(); await sleep(300); await pick('sell');
    await page.waitFor(async () => (await st()).eur > had, 45000, 'the ship to be brought alongside and the ore sold');
    s = await st();
    ok(s.eur === had + 6000 && Math.abs(s.v) <= 23, `ten times the barge's price, lying alongside: ${j(s)}`);
    await full(0, 'the big hold to empty');
    await page.ev(`(${G}.oreDock.until = 0, 1)`);
    await E(); await page.waitFor(async () => (await st()).down > 6, 30000, 'the chutes over the big hold');
    await page.ev(`(localStorage.removeItem('acqua-lenta-ore-v1'), ${G}.oreDock.until = 0, 1)`);
    await reset(page);
  }],

  ['the games’ rings: E is the game’s there whatever else is near, what E had going is put away and comes back, the stands are solid and float, no teleport lands in one', async (page) => {
    await reset(page);
    // out in the speedboat with a skier, into the ring at the glassworks, a dock for cargo right beside it
    await page.ev(`(${G}.setBoat('speedboat'), ${G}._tpHistory = {}, 1)`);
    await teleport(page, 'glassworks');
    const A = (id) => `[...${G}.attractions.near.values()].find((A) => A.K.id === '${id}')`;
    await page.waitFor(() => page.ev(`!!${A('glassblowing')}`), 8000, 'the ring');
    await page.ev(`(() => { const g = ${G}, P = ${A('glassblowing')}.place; g.player.place(P.x, P.z, P.h); g.abilities._skierOn(g.player); const D = g.deliveries, was = D.update; D.update = () => 'Stop at the loading dock'; window.__undock = () => { D.update = was; }; return 1; })()`);
    await sleep(600);
    const says = await page.ev(`document.getElementById('prompt').textContent`);
    ok(/Blow some glass/.test(says), `the ring should come before the loading dock: ${says}`);
    await page.ev(`(window.__undock(), import('/src/attractions/game.js').then((m) => { m.kept.set('how', null); ${G}.action('ability'); return 1; }))`);
    // the first time, how it's played: up until you begin it
    await sleep(400);
    const card = () => page.ev(`document.getElementById('how').classList.contains('hidden') ? '' : document.getElementById('how').innerText`);
    const said = await card();
    ok(/draw it out/.test(said) && /Trophy/.test(said) && (await page.ev(`${G}.attractions.on.t`)) === 0, `a card should say how it's played, and the game wait: ${said}`);
    await page.ev(`(${G}.action('ability'), 1)`);
    await sleep(300);
    ok(!(await card()) && (await page.ev(`${G}.attractions.on.phase === 'colour' && ${G}.attractions.on.t > 0`)), 'E should begin it');
    ok(await page.ev(`!!${G}.attractions.on && !${G}.abilities.skier`), 'the skier should be put away for the game');
    // W is the game's: held with the boat lying still, it mustn't bring up the way out for a boat that's stuck
    const w = (t) => page.ev(`(window.dispatchEvent(new KeyboardEvent('${t}', { code: 'KeyW' })), 1)`);
    await w('keydown'); await sleep(4500);
    const stuck = await page.ev(`!document.getElementById('rescue').classList.contains('hidden')`);
    await w('keyup');
    ok(!stuck, 'no game should offer to teleport you to safety');
    await page.ev(`(${G}.action('trial'), 1)`);
    ok(await page.ev(`!!${G}.abilities.skier`), 'and be back after it');
    await page.ev(`(${G}.abilities._skierOff(), ${G}.setBoat('dinghy'), 1)`);
    // every stand: solid (a boat put down in it is pushed out), and up and down with the tide
    for (const [kind, id] of [['glassworks', 'glassblowing'], ['paintedVillage', 'housePaint'], ['fishingTown', 'trawler'], ['marsh', 'marshPunt'], ['lido', 'jetSki']]) {
      await page.ev(`(${G}._tpHistory = {}, 1)`);
      await teleport(page, kind);
      await page.waitFor(() => page.ev(`!!${A(id)}`), 8000, `the ring of ${id}`);
      const r = JSON.parse(await page.ev(`(async () => { const g = ${G}, A = ${A(id)}, { TIDE } = await import('/src/environment/tide.js'), o = A.solids[Math.floor(A.solids.length / 2)], p = g.player; p.place(o.x + 0.3, o.z, 0);
        await new Promise((q) => setTimeout(q, 700));
        const out = Math.min(...A.solids.map((s) => Math.hypot(p.x - s.x, p.z - s.z) - s.r)), V = p.root.position.constructor,
          // the stand itself: the big mesh nearest to what's solid (the marsh has birds on posts too, which don't float)
          top = () => { let y = -99, near = 1e9; A.scenery.root.updateMatrixWorld(true); A.scenery.root.traverse((m) => { if (!m.isMesh || m.isInstancedMesh) return; m.geometry.computeBoundingSphere(); const w = m.getWorldPosition(new V()), d = Math.hypot(w.x - o.x, w.z - o.z); if (m.geometry.boundingSphere.radius > 2 && d < near) { near = d; y = w.y; } }); return y; };
        const h = TIDE.h, mode = g.tide.mode, u = g.tide.update; g.tide.update = () => {}; const at = [];
        for (const q of [-0.4, 0.9]) { TIDE.h = q; await new Promise((s) => setTimeout(s, 120)); at.push(top()); }
        TIDE.h = h; g.tide.update = u; return JSON.stringify({ out, rise: at[1] - at[0], mode }); })()`));
      ok(r.out > 0, `${id}’s stand should be solid: ${j(r)}`);
      ok(Math.abs(r.rise - 1.3) < 0.15, `${id}’s stand should rise 1.3 m with the tide: ${j(r)}`);
    }
    // teleports: to every kind of place, more than once
    const bad = [];
    for (const kind of ['marsh', 'glassworks', 'paintedVillage', 'fishingTown', 'lido', 'fishFarms', 'ruins', 'port', 'arsenale', 'grandBridge', 'riverLocks', 'deepTrench', 'island']) {
      await page.ev(`(${G}._tpHistory = {}, 1)`);
      for (let n = 0; n < 3; n++) {
        const d = await page.ev(`(() => { const g = ${G}; g.teleport('${kind}'); const p = g.player; return Math.min(...[...g.attractions._around(p.x, p.z)].map(([, , P]) => Math.hypot(P.x - p.x, P.z - p.z))); })()`);
        if (d < 20) bad.push([kind, Math.round(d)]);
      }
    }
    ok(!bad.length, `a teleport should land outside the rings: ${j(bad)}`);
    await reset(page);
  }],

  ['the diving bell: wound down on to the wreck, a relic grabbed, up and paid for; out of air the relics are lost', async (page) => {
    await playAt(page, 'deepTrench', 'divingBell');
    const st = () => page.ev(`(() => { const o = ${G}.attractions.on; return JSON.stringify(o && { y: +o.y.toFixed(1), s: +o.s.toFixed(1), aboard: o.aboard.length, left: o.left.length, eur: ${G}.jobs.earned, fx: ${G}.attractions.fx }); })()`).then(JSON.parse);
    const before = (await st()).eur;
    await keys(page, { up: 1, shift: true });
    await page.waitFor(async () => (await st()).y < -30, 40000, 'the bell to go down');
    ok((await st()).fx.length === 8, 'the others should be sent the bell');
    // set down by the chest of coins, right beside it
    await page.ev(`(() => { const o = ${G}.attractions.on, r = o.left.find((q) => q.name === 'a chest of coins'); o.s = r.s; o.vs = 0; o.y = r.y + 1; return 1; })()`);
    await page.waitFor(async () => (await st()).aboard === 1, 10000, 'a relic to be grabbed');
    await keys(page, { up: -1, shift: true });
    await page.ev(`(${G}.attractions.on.y = -8, 1)`);
    await page.waitFor(async () => (await st()).eur === before + 60, 30000, 'the relic to be paid for');
    // down again, and the air runs out: hauled up with nothing, and it's over
    await keys(page, { up: 1 });
    await page.waitFor(async () => (await st()).y < -6, 30000, 'the bell to go down again');
    await page.ev(`(${G}.attractions.on.air = 0.2, 1)`);
    await page.waitFor(async () => (await st()) === null, 40000, 'the empty bell to be hauled up');
    ok((await page.ev(`${G}.jobs.earned`)) === before + 60, 'nothing should be paid for a bell out of air');
    await reset(page);
  }],

  ['the hang glider: up in the cable car, off the ramp, carried up by the warm air, down on the water by the boat', async (page) => {
    await playAt(page, 'island', 'hangGlider');
    const st = () => page.ev(`(() => { const o = ${G}.attractions.on; return JSON.stringify(o && { ph: o.phase, x: o.x, z: o.z, y: o.y, vy: o.vy, u: o.u }); })()`).then(JSON.parse);
    await page.waitFor(async () => (await st()).u > 10, 8000, 'the cable car to leave');
    await page.ev(`(${G}.action('ability'), 1)`); // straight to the top
    await page.waitFor(async () => (await st()).ph === 'ramp', 8000, 'the top');
    const top = (await st()).y;
    ok(top > 90, `the summit's only ${top.toFixed(0)} m up`);
    await page.ev(`(${G}.action('ability'), 1)`);
    await page.waitFor(async () => (await st()).ph === 'fly', 12000, 'the jump');
    await sleep(2500);
    await page.ev(`(() => { const o = ${G}.attractions.on; o.x = o.place.x; o.z = o.place.z; o.y = 100; return 1; })()`); // (out over the water, away from the slopes)
    await sleep(2000);
    ok((await st()).vy < -0.4, `in still air it should sink: ${j(await st())}`);
    // into a column of warm air, turning
    await page.ev(`(() => { const o = ${G}.attractions.on, A = o.place.airs[0]; o.x = A.x + 12; o.z = A.z; o.y = Math.max(o.y, A.h + 90); return 1; })()`);
    await keys(page, { side: 1 });
    await sleep(2500);
    ok((await st()).vy > 1, `the warm air should carry it up: ${(await st()).vy}`);
    // down by the boat
    const before = await page.ev(`${G}.jobs.earned`);
    await page.ev(`(() => { const o = ${G}.attractions.on, P = o.place; o.x = P.x - Math.sin(P.h) * 45; o.z = P.z - Math.cos(P.h) * 45; o.y = 3; return 1; })()`);
    await page.waitFor(async () => (await st()) === null, 12000, 'the landing');
    ok((await page.ev(`${G}.jobs.earned`)) >= before + 140, 'a landing by the boat should be paid for');
    ok(await won(page, 'hangGlider'), 'and win its trophy');
    await reset(page);
  }],

  ['the jet ski: round the slalom through every gate for a medal, then back in your own boat', async (page) => {
    await playAt(page, 'lido', 'jetSki');
    ok((await page.ev(`${G}.player.type`)) === 'jetski', 'you should be on the jet ski');
    ok((await page.ev(`${G}.homeBoat`)) === 'dinghy', 'the ski should never become your own boat');
    ok(await page.ev(`!${G}.switchBoat('runabout') && ${G}.player.type === 'jetski'`), 'and there’s no changing boats: the slalom’s for the ski');
    // steered for each gold ring in turn, as you would
    await page.ev(`(() => {
      const g = ${G}, o = g.attractions.on, i = g.input, u = i.update;
      i.update = function (...a) {
        const r = u.apply(this, a), p = g.player, q = o.gate.position, e = Math.atan2(q.x - p.x, q.z - p.z) - p.heading;
        this.throttle = 1; this.steer = Math.max(-1, Math.min(1, -2.2 * Math.atan2(Math.sin(e), Math.cos(e))));
        return r;
      };
      window.__unski = () => { i.update = u; };
      return 1;
    })()`);
    try {
      await page.waitFor(() => page.ev(`!!${G}.attractions.on.done`), 90000, 'the finish line');
    } finally { await page.ev(`(window.__unski(), 1)`); }
    const r = JSON.parse(await page.ev(`JSON.stringify([${G}.attractions.on.done.time, ${G}.attractions.on.extra])`));
    ok(r[0] > 20 && r[0] < 50 && r[1] === -2, `a clean run should win a medal, with a second back for each wave: ${j(r)}`);
    ok(await won(page, 'jetSki'), 'and its trophy');
    await page.ev(`(${G}.action('trial'), 1)`);
    ok((await page.ev(`${G}.player.type + !!${G}.attractions.on`)) === 'dinghyfalse', 'T should put you back in your boat');
    await reset(page);
  }],

  ['glassblowing: a colour, a twist, blown and drawn out, finished, and kept on the shelf', async (page) => {
    await playAt(page, 'glassworks', 'glassblowing');
    const st = () => page.ev(`(() => { const o = ${G}.attractions.on; return JSON.stringify(o && { ph: o.phase, R: Math.max(...o.p), L: o.L, a: o.a, big: o.panel.big, shelf: o.S.root.children[2].children.length }); })()`).then(JSON.parse);
    const s0 = await st();
    await keys(page, { side: 1 }); await sleep(250); await keys(page, {});
    ok((await st()).a !== s0.a, 'D should choose the next colour');
    await page.ev(`(${G}.action('ability'), ${G}.action('ability'), 1)`);
    ok((await st()).ph === 'shape', 'E twice should get you to the shaping');
    await keys(page, { up: 1 }); await sleep(1800);
    const s1 = await st();
    ok(s1.R > s0.R * 1.2, `blowing should swell it: ${s0.R} to ${s1.R}`);
    await keys(page, { up: -1 }); await sleep(1500);
    const s2 = await st();
    ok(s2.L > s1.L + 0.1 && s2.R < s1.R, `drawing it out should make it longer and thinner: ${j([s1, s2])}`);
    const album = await page.ev(`${G}.album.cards.length`);
    await page.ev(`(${G}.action('ability'), 1)`);
    const s3 = await st();
    ok((await page.ev(`${G}.album.cards.length`)) === album + 1, 'and its picture go in the album');
    ok(s3.ph === 'done' && s3.shelf === s0.shelf + 1, `finished, it should stand on the shelf: ${j(s3)}`);
    ok(await won(page, 'glassblowing'), 'and win its trophy');
    await page.ev(`(${G}.action('trial'), 1)`);
    ok((await st()) === null, 'T should leave');
    await reset(page);
  }],

  ['the trawler: the net shot and dragged through a shoal, hauled and sold; left too long it tears', async (page) => {
    await playAt(page, 'fishingTown', 'trawler');
    const st = () => page.ev(`(() => { const o = ${G}.attractions.on; return JSON.stringify(o && { net: o.net, kg: o.kg, fish: o.fish, shoals: o.S.shoals.length, fx: ${G}.attractions.fx }); })()`).then(JSON.parse);
    ok((await page.ev(`${G}.player.type`)) === 'trawler', 'you should be aboard the trawler');
    ok((await st()).shoals >= 3, 'there should be shoals to find');
    await page.ev(`(${G}.action('ability'), 1)`);
    await throttle(page, 1);
    await sleep(2500);
    let s = await st();
    ok(s.net === 'out' && s.fx, `E should shoot the net, for the others to see too: ${j(s)}`);
    // a shoal kept under the net
    await page.ev(`(() => { const o = ${G}.attractions.on, q = o.S.shoals[0]; q.kg = 5000; window.__shoal = setInterval(() => { q.at = { x: o.nx - Math.cos(q.a) * 11, z: o.nz - Math.sin(q.a * 1.3) * 11 }; }, 16); return 1; })()`);
    try {
      await page.waitFor(async () => (await st()).kg > 250, 20000, 'the net to fill');
      await page.ev(`(${G}.action('ability'), 1)`);
      await page.waitFor(async () => (await st()).net === 'in', 15000, 'the net to be hauled');
      s = await st();
      ok(s.fish > 200, `the catch should be aboard: ${j(s)}`);
      await page.ev(`(${G}.action('ability'), 1)`);
      await page.waitFor(async () => { const q = await st(); return q.net === 'in' && q.kg === 0; }, 45000, 'the net to tear');
      ok((await st()).fish === s.fish, 'a torn net should lose its fish, not what’s aboard');
    } finally { await page.ev(`(clearInterval(window.__shoal), 1)`); }
    await throttle(page, 0);
    // J sells anywhere, for less than on the market's scales
    const sold = async (at) => {
      await page.ev(`(() => { const p = ${G}.player, o = ${G}.attractions.on, P = o.place; o.fish = 1000; p.place(P.x + ${at}, P.z, P.h); return 1; })()`);
      const before = await page.ev(`${G}.jobs.earned`);
      await page.ev(`(${G}.action('fish'), 1)`);
      return [(await st()).fish, (await page.ev(`${G}.jobs.earned`)) - before];
    };
    ok(j([await sold(60), await sold(0)]) === '[[0,210],[0,280]]', 'J should sell the catch anywhere, for more at the market');
    ok(await won(page, 'trawler'), 'and win its trophy');
    await page.ev(`(${G}.action('trial'), 1)`);
    ok((await page.ev(`${G}.player.type`)) === 'dinghy', 'T should put you back in your boat');
    await reset(page);
  }],

  ['the painted village: a waterfront house painted wall, shutters and door, and still so when its block is built again', async (page) => {
    await playAt(page, 'paintedVillage', 'housePaint');
    // alongside the first house with water before it
    ok(await page.ev(`(async () => { const g = ${G}, p = g.player, L = await import('/src/world/layout.js');
      for (const c of g.world.cells.values()) for (const F of c.data.fronts) { const [x, z] = L.toWorld((F.a[0] + F.b[0]) / 2 + F.n[0] * 7, (F.a[1] + F.b[1]) / 2 + F.n[1] * 7);
        if (L.sdfWorld(x, z) > 2.5) { p.place(x, z, 0); return true; } }
      return false; })()`), 'the village should have houses to paint');
    await page.waitFor(() => page.ev(`!!${G}.attractions.on.near`), 5000, 'a house beside you');
    await page.ev(`(${G}.action('ability'), 1)`);
    const st = () => page.ev(`(() => { const o = ${G}.attractions.on, H = o.at, c = ${G}.world.cells.get(H.k); return JSON.stringify({ k: H.k, id: H.id, coat: o.coat, part: o.part, built: ${G}.world._built(c, c.detail), n: c.meshes.reduce((a, m) => a + m.geometry.attributes.position.count, 0) }); })()`).then(JSON.parse);
    const was = await st();
    const tap = async (k) => { await keys(page, k); await sleep(120); await keys(page, {}); await sleep(150); };
    for (const part of [0, 1, 2]) { await tap({ side: 1 }); if (part < 2) await tap({ up: -1 }); }
    const s = await st();
    ok(s.coat.every(Boolean) && s.part === 2, `all three should have a colour: ${j(s)}`);
    // the walls take it at once, without the block being built again, and every tap counts however quick
    const wall = () => page.ev(`(() => { const o = ${G}.attractions.on, W = ${G}.world, m = W.cells.get('${s.k}').meshes.find((q) => q.material === W.mats.facade); return JSON.stringify([m.geometry.attributes.color.getX(o.at.F.skinEnd - 1), m.uuid, !!o.dress]); })()`).then(JSON.parse);
    await tap({ up: 1 }); await tap({ up: 1 });
    const w0 = await wall();
    await page.ev(`(() => { const o = ${G}.attractions.on; delete o.update; o.__held = 0; const k = (t) => window.dispatchEvent(new KeyboardEvent(t, { code: 'KeyD' })); for (let i = 0; i < 5; i++) { k('keydown'); k('keyup'); } return 1; })()`);
    await sleep(200);
    const w1 = await wall(), s2 = await st();
    ok(w1[0] !== w0[0] && w1[1] === w0[1] && w1[2] && s2.part === 0, `the walls should change colour in place: ${j([w0, w1, s2.part])}`);
    const { COLOURS } = JSON.parse(await page.ev(`import('/src/attractions/housePaint.js').then((m) => JSON.stringify({ COLOURS: m.COLOURS.map((c) => c[1]) }))`));
    ok(COLOURS.indexOf(s2.coat[0]) - COLOURS.indexOf(s.coat[0]) === 5, `five quick taps should be five colours on: ${s.coat[0]} to ${s2.coat[0]}`);
    await page.ev(`(${G}.action('ability'), 1)`);
    await page.waitFor(() => page.ev(`(() => { const W = ${G}.world, c = W.cells.get('${s.k}'); return W._built(c, c.detail) && !${G}.attractions.on.dress; })()`), 10000, 'the block to be built again');
    s.n = await page.ev(`${G}.world.cells.get('${s.k}').meshes.reduce((a, m) => a + m.geometry.attributes.position.count, 0)`);
    ok(s.n > was.n, 'the shutters and doors should stand on the house');
    ok(await won(page, 'housePaint'), 'and win its trophy');
    const kept = await page.ev(`(() => { const g = ${G}; g.action('trial'); g.world.reset(); g.world.buildAllNow(g.player.x, g.player.z); return g.world.cells.get('${s.k}').meshes.reduce((a, m) => a + m.geometry.attributes.position.count, 0); })()`);
    ok(kept === s.n, `the village should keep your colours: ${kept} for ${s.n}`);
    await reset(page);
  }],

  ['a minigame’s trophy is won when it’s earned, however you leave: a house painted, the last relic dug, the water touched, 100 kg lifted; and one an older version kept back is given on starting', async (page) => {
    const lose = (id) => page.ev(`(() => { const a = ${G}.achievements; delete a.got['${id}']; a._save(); return 1; })()`);
    const leave = (how) => page.ev(how === 'T' ? `(${G}.action('trial'), 1)` : `(${G}.attractions.stop('teleport'), 1)`);
    const forget = () => page.ev(`import('/src/attractions/game.js').then(({ kept }) => { kept.set('housePaint', undefined); return 1; })`);
    try {
      for (const how of ['T', 'teleport']) {
        await forget(); await lose('housePaint');
        await playAt(page, 'paintedVillage', 'housePaint');
        ok(await page.ev(`(async () => { const g = ${G}, p = g.player, L = await import('/src/world/layout.js');
          for (const c of g.world.cells.values()) for (const F of c.data.fronts) { const [x, z] = L.toWorld((F.a[0] + F.b[0]) / 2 + F.n[0] * 7, (F.a[1] + F.b[1]) / 2 + F.n[1] * 7);
            if (L.sdfWorld(x, z) > 2.5) { p.place(x, z, 0); return true; } }
          return false; })()`), 'the village should have houses to paint');
        await page.waitFor(() => page.ev(`!!${G}.attractions.on.near`), 5000, 'a house beside you');
        await page.ev(`(${G}.action('ability'), 1)`);
        await keys(page, { side: 1 }); await sleep(120); await keys(page, {}); await sleep(100);
        ok(await page.ev(`!!${G}.attractions.on.coat[0]`), 'the walls should have a colour');
        await leave(how);
        ok(await won(page, 'housePaint'), `a painted house should win its trophy, left by ${how}`);
      }
      // an older save: the paint there, the trophy never given
      await lose('housePaint');
      await page.ev(`(window.__old = 1)`);
      await page.reload();
      await page.waitFor(() => page.ev(`!window.__old && !!(window.__game && window.__game.started)`), 60000, 'the game to start again');
      await page.waitFor(() => won(page, 'housePaint'), 8000, 'the trophy owed for a house painted before');

      await lose('ghostLights');
      await playAt(page, 'fishFarms', 'liftNet'); await lose('liftNet');
      await page.ev(`(() => { const o = ${G}.attractions.on; o.kg = 99; o.shoals.push({ K: { kg: 60, eur: 1, n: 9, v: 0 }, m: o.mark.clone(), z: 9.2, x: 0, a: 0, side: 0, kg: 60, pace: 1 }); o._catch(); return 1; })()`);
      ok(await page.ev(`${G}.attractions.on.kg > 100`), 'the shoal should come up in the net');
      await leave('teleport');
      ok(await won(page, 'liftNet'), '100 kg lifted should win its trophy, the pond unfinished');

      await lose('bungee');
      await playAt(page, 'grandBridge', 'bungee');
      await page.ev(`(${G}.action('ability'), 1)`);
      await keys(page, { up: 1 });
      await page.waitFor(() => page.ev(`${G}.attractions.on.wet`), 12000, 'the jumper to touch the water');
      ok(await page.ev(`${G}.attractions.on.phase === 'fall'`), 'still on the cord');
      await leave('T');
      ok(await won(page, 'bungee'), 'the water touched should win its trophy, left while still bouncing');

      await page.ev(`(${G}.clock = 23, 1)`);
      await sleep(1500);
      await playAt(page, 'ruins', 'ghostLights');
      await page.ev(`(() => { const o = ${G}.attractions.on; o.i = o.place.stops.length - 1; o._found(); return 1; })()`);
      await leave('T');
      ok(await won(page, 'ghostLights'), 'the last relic dug should win its trophy, left without E');
    } finally {
      await page.ev(`(${G}.attractions.stop('leave'), ${G}.clock = 12, 1)`);
      await forget(); await reset(page);
    }
  }],

  ['the marsh’s punt: the birds come to it; one photographed goes in the book and the album, one rushed at flies off', async (page) => {
    await page.ev(`(import('/src/attractions/game.js').then((m) => m.kept.set('marshPunt', null)), 1)`);
    const fov = await page.ev(`${G}.camera.fov`);
    await playAt(page, 'marsh', 'marshPunt');
    const st = () => page.ev(`(() => { const g = ${G}, o = g.attractions.on, p = g.player; return JSON.stringify({ type: p.type, up: o.up, fov: g.camera.fov, finder: !document.querySelector('.viewfinder').hidden, kinds: new Set(o.S.birds.map((b) => b.K.id)).size, book: o.book, album: g.album.cards.length,
      about: o.S.birds.map((b, i) => [Math.round(Math.hypot(b.x - p.x, b.z - p.z)), i, b.K.id, b.gone > 0 || b.coming > 0]).filter((q) => q[0] < 72 && !q[3]) }); })()`).then(JSON.parse);
    await sleep(500);
    const s = await st();
    ok(s.type === 'punt' && s.kinds === 8, `you should be in the punt, all eight kinds in the marsh: ${j(s)}`);
    ok(s.up && s.finder && s.fov < 30 && s.about.length >= 4, `the camera should be up from the start, with birds all round: ${j(s)}`);
    // each of them in turn, without moving the punt; they make way for others, those not yet in the book first
    for (let k = 0; k < 24 && Object.keys((await st()).book).length < 6; k++) {
      const q = await st(), b = q.about.find((a) => !q.book[a[2]]);
      if (!b) { await sleep(1500); continue; }
      await page.ev(`(() => { const o = ${G}.attractions.on, p = ${G}.player, b = o.S.birds[${b[1]}]; o.yaw = Math.atan2(b.x - p.x, b.z - p.z); o.fov = Math.max(5.6, Math.atan2(b.tall, ${b[0]}) * 57.3 / 0.5); return 1; })()`);
      await sleep(1100);
      await page.ev(`(${G}.action('ability'), 1)`);
      await sleep(200);
    }
    const e = await st();
    ok(Object.keys(e.book).length >= 6 && Object.values(e.book).some((v) => v === 3), `six kinds should come to a punt lying still: ${j(e.book)}`);
    ok(e.album >= Math.min(60, s.album + 6), `and every picture go in the album: ${s.album} to ${e.album}`);
    // J puts the camera down; a bird crowded flies off
    await page.ev(`(${G}.action('fish'), 1)`);
    await sleep(300);
    ok(!(await st()).up && Math.abs((await page.ev(`${G}.camera.fov`)) - fov) < 3, 'J should put the camera down, the view as it was');
    const near = (await st()).about[0][1];
    await page.ev(`(() => { const g = ${G}, b = g.attractions.on.S.birds[${near}]; b.leave = 0; g.player.place(b.x + 4, b.z, 0); return 1; })()`);
    await page.waitFor(() => page.ev(`${G}.attractions.on.S.birds[${near}].gone > 0`), 6000, 'a bird crowded to fly off');
    await page.ev(`(${G}.action('trial'), 1)`);
    ok(await page.ev(`${G}.player.type === 'dinghy' && !document.querySelector('.viewfinder')`), 'T should put you back in your boat');
    await reset(page);
  }],

  ['the lift net: the sluice raised, the shoals lifted, paid when the pond’s run out', async (page) => {
    await playAt(page, 'fishFarms', 'liftNet');
    const before = await page.ev(`${G}.jobs.earned`);
    await page.waitFor(() => page.ev(`${G}.attractions.on.net === 'down'`), 8000, 'the net to go down');
    ok(await page.ev(`${G}.attractions.on.pond === 1`), 'with the sluice shut the pond should keep its water');
    // lifted as anything worth having crosses the middle
    await page.ev(`(() => { const g = ${G}; window.__bot = setInterval(() => { const o = g.attractions.on; if (!o) return clearInterval(window.__bot);
      if (o.net === 'down' && o.shoals.some((s) => { const z = s.z + s.K.v * s.pace * (0.3 + 0.7 * o.open) * 0.55; return z > 7.8 && z < 10.6; })) o.press(); }, 25); return 1; })()`);
    await keys(page, { up: 1 });
    await page.waitFor(() => page.ev(`!${G}.attractions.on`), 90000, 'the pond to run out');
    const kg = await page.ev(`JSON.parse(localStorage['acqua-lenta-games-v1']).liftNet.best`);
    ok(kg >= 100, `a good hand should lift 100 kg: ${kg}`);
    ok((await page.ev(`${G}.jobs.earned`)) > before + 30, 'and be paid for it');
    ok(await won(page, 'liftNet'), 'and win its trophy');
    await reset(page);
  }],

  ['the ghost light: only after dark; it waits for you, goes to ground at each ruin, and there’s a relic to dig', async (page) => {
    await reset(page);
    await page.ev(`(${G}.setBoat('dinghy'), ${G}.clock = 12, 1)`);
    await teleport(page, 'ruins');
    await page.waitFor(() => page.ev(`[...${G}.attractions.near.values()].some((A) => A.K.id === 'ghostLights')`), 8000, 'the ghost light’s ring');
    await page.ev(`(() => { const g = ${G}, A = [...g.attractions.near.values()].find((A) => A.K.id === 'ghostLights'); g.player.place(A.place.x, A.place.z, A.place.h); return 1; })()`);
    await sleep(300);
    ok(await page.ev(`${G}.attractions.prompt(${G}.player).key === false`), 'by day there should be nothing to follow');
    await page.ev(`(${G}.clock = 23, 1)`);
    await page.waitFor(() => page.ev(`${G}.attractions.prompt(${G}.player).key`), 6000, 'the light to show itself after dark');
    await page.ev(`(${G}.action('ability'), 1)`);
    ok(await page.ev(`!!${G}.attractions.on`), 'E should set it off');
    const st = () => page.ev(`(() => { const o = ${G}.attractions.on; return JSON.stringify(o && { i: o.i, phase: o.phase, x: o.x, z: o.z, last: o.last, n: o.place.stops.length }); })()`).then(JSON.parse);
    // any boat will do: the menu and V both change it, and the light's still there to follow
    await page.ev(`(${G}.attractions.card && ${G}.action('ability'), 1)`);
    ok(await page.ev(`${G}.switchBoat('fireboat') && ${G}.player.type === 'fireboat' && !!${G}.attractions.on`), 'you should be free to change boats on its trail');
    await page.ev(`(${G}.action('cycleBoat'), 1)`); await sleep(200);
    ok(await page.ev(`${G}.player.type !== 'fireboat' && !!${G}.attractions.on`), 'by V too');
    await page.ev(`(${G}.setBoat('dinghy'), 1)`);
    // left far behind, it waits
    await page.ev(`(() => { const g = ${G}, o = g.attractions.on; o.x = g.player.x + 200; o.z = g.player.z; return 1; })()`);
    const a = await st(); await sleep(700); const b = await st();
    ok(Math.hypot(a.x - b.x, a.z - b.z) < 1, 'it should wait for a boat that’s fallen behind');
    // and with you at its heels, all the way round
    await page.ev(`(() => { const g = ${G}, o = g.attractions.on; o.x = g.player.x; o.z = g.player.z; window.__heel = setInterval(() => { const q = g.attractions.on; if (!q) return clearInterval(window.__heel);
      if (q.phase === 'lead') { const S = q.stop, d = Math.hypot(S.ox - q.x, S.oz - q.z); if (d > 40) { q.x = S.ox + (q.x - S.ox) * 40 / d; q.z = S.oz + (q.z - S.oz) * 40 / d; } g.player.place(S.ox, S.oz, 0); } }, 50); return 1; })()`);
    for (let k = 0; k < b.n; k++) {
      await page.waitFor(async () => (await st()).phase === 'there', 15000, `the light to go to ground at ruin ${k + 1}`);
      await page.ev(`(${G}.action('ability'), 1)`);
      await page.waitFor(() => page.ev(`(() => { const o = ${G}.attractions.on; return o.phase === 'relic' && o.rise > 0.7; })()`), 9000, 'something to be dug up');
      await page.ev(`(${G}.action('ability'), 1)`);
    }
    ok(!(await st()), 'the last relic should end it');
    ok(await won(page, 'ghostLights'), 'and win its trophy');
    await page.ev(`(${G}.clock = 12, 1)`);
    await reset(page);
  }],

  ['the grand bridge’s bungee: a dive touches the water, and the flag comes off the boat beneath', async (page) => {
    await playAt(page, 'grandBridge', 'bungee');
    await page.waitFor(() => page.ev(`(() => { const S = ${G}.attractions.on.S; return Math.abs(S.v) > 3 && Math.abs(S.z + S.v * 4) < 0.9; })()`), 40000, 'the boat to come round');
    await page.ev(`(${G}.action('ability'), 1)`);
    await keys(page, { up: 0.6 });
    await page.waitFor(() => page.ev(`${G}.attractions.on.phase === 'hang'`), 15000, 'the bouncing to stop');
    const s = await page.ev(`(() => { const o = ${G}.attractions.on; return JSON.stringify({ low: o.low, took: o.took, fx: o.g.attractions.fx }); })()`).then(JSON.parse);
    ok(s.low < 0.45 && s.low > -2.5, `it should come down to the water, no further: ${s.low}`);
    ok(s.took, 'and take the flag as the boat passes');
    ok(s.fx && s.fx.length === 8, 'the others should be sent the jumper');
    ok(await won(page, 'bungee'), 'and win its trophy');
    await page.ev(`(${G}.action('ability'), 1)`);
    ok(await page.ev(`${G}.attractions.on.phase === 'stand' && ${G}.attractions.on.S.boat.userData.flag.visible`), 'E should take you up again, with a new flag flying');
    await page.ev(`(${G}.action('trial'), 1)`);
    await reset(page);
  }],

  ['the grand bridge’s keeper: nobody’s lifted, a tall ship passes, the span comes down for the people', async (page) => {
    await playAt(page, 'grandBridge', 'bridgeKeeper');
    const st = () => page.ev(`(() => { const o = ${G}.attractions.on; return JSON.stringify(o && { open: o.open, walkers: o.walkers, under: o.under, passed: o.passed, crossed: o.crossed, ships: o.ships.length }); })()`).then(JSON.parse);
    await page.waitFor(async () => (await st()).walkers, 20000, 'somebody to walk onto the leaves');
    await keys(page, { up: 1 });
    await sleep(200);
    ok((await st()).open === 0, 'the span shouldn’t go up with people on it');
    await page.waitFor(async () => (await st()).open === 1, 25000, 'the leaves to go right up once it’s clear');
    await page.waitFor(async () => (await st()).under, 60000, 'a ship between the leaves');
    await keys(page, { up: -1 });
    await sleep(400);
    ok((await st()).open === 1, 'nor come down on a ship');
    await page.waitFor(async () => { const s = await st(); return s.passed >= 1 && s.open === 0; }, 30000, 'the ship to pass and the leaves to come down');
    const before = (await st()).crossed;
    await page.waitFor(async () => (await st()).crossed > before + 3, 20000, 'the people to cross');
    ok(!(await won(page, 'bridgeKeeper')), 'no trophy short of a bronze');
    await page.ev(`(${G}.attractions.on.passed = 12, 1)`);
    await sleep(300);
    ok(await won(page, 'bridgeKeeper'), 'the trophy should come with the bronze, not only at the end of the watch');
    await page.ev(`(${G}.attractions.on.left = 0.05, 1)`);
    await page.waitFor(() => page.ev(`!${G}.attractions.on`), 3000, 'the watch to end');
    await reset(page);
  }],

  ['the walled shipyard’s gun: a led shot knocks a target down, a wild one only splashes', async (page) => {
    await playAt(page, 'arsenale', 'giantGuns');
    // a wild one first, off to the side
    await page.ev(`(() => { const o = ${G}.attractions.on; o.yaw = 0.8; o.el = 0.1; o.press(); o.press(); return 1; })()`);
    ok(await page.ev(`${G}.attractions.on.fired === 1`), 'it shouldn’t fire again before it’s loaded');
    await page.waitFor(() => page.ev(`${G}.attractions.on.balls.length === 0`), 12000, 'the ball to come down');
    ok(await page.ev(`${G}.attractions.on.hits === 0`), 'a wild shot shouldn’t hit');
    // then one laid on where the nearest will be when the ball gets there
    await page.waitFor(() => page.ev(`(() => { const o = ${G}.attractions.on, T = o.targets[0]; return o.load <= 0 && Math.abs(T.x) < 30; })()`), 40000, 'a target to come across');
    await page.ev(`(async () => {
      const { flight } = await import('/src/attractions/giantGuns.js'), o = ${G}.attractions.on, T = o.targets[0], y = 1 + T.L.r;
      for (let n = 0; n < 6; n++) {
        const m = o.S.muzzle(), x = T.x + T.dir * T.L.v * (o.lead || 0), d = Math.hypot(x - m[0], T.L.z - m[2]);
        let a = -0.48, b = 0.22;
        for (let i = 0; i < 24; i++) { const c = (a + b) / 2; if (flight(m[1], c, d).y > y) b = c; else a = c; }
        o.el = o.S.up = (a + b) / 2; o.yaw = o.S.yaw = Math.atan2(x - m[0], T.L.z - m[2]); o.lead = flight(m[1], o.el, d).t;
      }
      o.press(); return 1;
    })()`);
    await page.waitFor(() => page.ev(`${G}.attractions.on.hits === 1`), 6000, 'the ball to hit');
    ok(await page.ev(`${G}.attractions.on.score === 10 && ${G}.attractions.on.targets[0].down > 0`), 'the target should go over and score');
    ok(await page.ev(`${G}.attractions.fx?.length === 8`), 'the others should be sent the gun');
    await page.ev(`(() => { const o = ${G}.attractions.on; o.score = 300; o.left = 0.05; return 1; })()`);
    await page.waitFor(() => page.ev(`!${G}.attractions.on`), 5000, 'the shoot to end');
    ok(await won(page, 'giantGuns'), 'and win its trophy');
    await reset(page);
  }],

  ['the walled shipyard’s gun in a shared world: hitting a player pays €200, being hit sinks you, and you see theirs fire', async (page) => {
    await playAt(page, 'arsenale', 'giantGuns');
    const origin = await page.ev('location.origin'), seed = await page.ev(`${G}.mp.seedHex`), got = [];
    const bot = new WebSocket(`${origin.replace(/^http/, 'ws')}/mp?seed=${seed}&nick=Bot`);
    bot.addEventListener('message', (e) => got.push(JSON.parse(e.data)));
    await new Promise((r, x) => { bot.addEventListener('open', r); bot.addEventListener('error', x); });
    const say = (m) => bot.send(JSON.stringify(m)), heard = (op) => got.find((m) => m.t === 'gun' && m.op === op);
    let beat = null;
    try {
      say({ t: 'look', look: { type: 'topo', paint: {}, fig: false } });
      await page.ev(`(${G}.mp.setNick('Tester'), ${G}.mp.open(), 1)`);
      await page.waitFor(() => page.ev(`${G}.mp.on`), 15000, 'the game to join the world');
      // you at the gun: the bot lies 70 m out, where no target goes; laid on it, the ball strikes
      const B = JSON.parse(await page.ev(`(() => { const o = ${G}.attractions.on; o.left = 60; o.targets.forEach((T) => (T.down = 1e6)); return JSON.stringify([...o._at(10, 72), o.place.yaw + 1.57]); })()`));
      beat = setInterval(() => say({ t: 's', d: [...B, 0, 0, 0, 0] }), 100);
      await sleep(1200);
      const purse = await page.ev(`${G}.jobs.earned`);
      await page.ev(`(async () => {
        const { flight } = await import('/src/attractions/giantGuns.js'), o = ${G}.attractions.on;
        for (let n = 0; n < 5; n++) {
          const m = o.S.muzzle(), d = Math.hypot(10 - m[0], 72 - m[2]);
          let a = -0.48, b = 0.22;
          for (let i = 0; i < 24; i++) { const c = (a + b) / 2; if (flight(m[1], c, d).y > 0.8) b = c; else a = c; }
          o.el = o.S.up = (a + b) / 2; o.yaw = o.S.yaw = Math.atan2(10 - m[0], 72 - m[2]);
        }
        o.press(); return 1;
      })()`);
      await page.waitFor(() => heard('hit'), 6000, 'the bot to be told it’s hit');
      ok(heard('shot'), 'the others should be sent the shot');
      ok(got.some((m) => m.t === 'fx' && m.fx.u?.length === 6), 'the others should be sent the targets');
      ok((await page.ev(`${G}.jobs.earned`)) === purse, 'no money before the boat has sunk');
      say({ t: 'gun', op: 'sunk', by: got.find((m) => m.t === 'join').id });
      await sleep(1500);
      ok((await page.ev(`${G}.jobs.earned`)) === purse + 200, 'sinking another player’s boat should pay €200');
      ok(await page.ev(`[...${G}.mp.others.values()][0].boat.foundering > 0.2 && !!${G}.attractions.on`), 'their boat should be going down, and your game going on');
      // the other way about: the bot at the gun, you in the basin before it
      const at = JSON.parse(await page.ev(`(() => { const g = ${G}, o = g.attractions.on, P = o.place, i = g.attractions.fx[0]; g.attractions.stop('leave');
        const [x, z] = o._at(10, 72); g.player.place(x, z, P.yaw); g.rig.snap(g.player); return JSON.stringify([i, P.gx, P.y, P.gz, P.yaw + 0.3, 0.1, 0]); })()`));
      say({ t: 'fx', fx: { t: [...at, 0], u: [0, 10, -20, 30, 1, 2] } });
      await sleep(1200);
      say({ t: 'gun', op: 'shot', at: [0.3, 0.05] });
      say({ t: 'fx', fx: { t: [...at, 11], u: [0, 10, -20, 30, 1, 2] } });
      await sleep(400);
      const seen = JSON.parse(await page.ev(`(() => { const A = [...${G}.attractions.near.values()].find((q) => q.K.id === 'giantGuns'), S = A.scenery, F = S.root.children.find((c) => c.userData.rafts);
        return JSON.stringify({ yaw: S.yaw, rafts: F?.userData.rafts.length, balls: F ? F.children.length - F.userData.rafts.length : 0, down: F?.userData.rafts[0].userData.board.rotation.x }); })()`));
      ok(Math.abs(seen.yaw - 0.3) < 0.1 && seen.rafts === 4 && seen.balls === 1 && seen.down < -1, `the other player’s gun, targets and ball should show: ${j(seen)}`);
      say({ t: 'gun', op: 'hit', to: got.find((m) => m.t === 'join').id });
      await page.waitFor(() => heard('sunk'), 3000, 'the others to hear you’ve sunk');
      await sleep(1500);
      ok(await page.ev(`${G}.player.foundering > 0.2 && ${G}.input && !!${G}.gunfire.sinking`), 'your boat should be going down');
      await page.waitFor(() => page.ev(`!${G}.gunfire.sinking`), 6000, 'to start again');
      const front = JSON.parse(await page.ev(`Promise.all([import('/src/world/layout.js'), import('/src/world/regions/index.js')]).then(([L, R]) => { const p = ${G}.player, g = L.toGrid(p.x, p.z), r = R.regionSpots('arsenale', ...g, 1)[0], [x, z] = L.toWorld(...r.K.spots(r)[0].g);
        return JSON.stringify({ d: Math.hypot(p.x - x, p.z - z), water: L.sdfWorld(p.x, p.z), down: p.foundering }); })`));
      ok(front.d < 60 && front.water > 2 && !front.down, `you should start again, afloat, outside the shipyard’s gate: ${j(front)}`);
    } finally {
      clearInterval(beat);
      bot.close();
      await page.ev(`(${G}.mp.leave(), 1)`);
    }
    await reset(page);
  }],

  ['the mainland port’s gantry: a crate comes off its wagon and goes down neatly in the hold, not on the deck', async (page) => {
    await playAt(page, 'port', 'gantryCrane');
    // (put the trolley somewhere, the load hanging still, and lower away)
    const lower = async (x, z) => {
      await page.ev(`(() => { const o = ${G}.attractions.on; Object.assign(o.S, { x: ${x}, z: ${z}, ox: 0, oz: 0 }); o.vx = o.vz = o.sx = o.sz = 0; o.press(); return 1; })()`);
      await page.waitFor(() => page.ev(`${G}.attractions.on.go === 0`), 8000, 'the hook to go down and come up');
    };
    const st = () => page.ev(`(() => { const o = ${G}.attractions.on; return JSON.stringify({ load: o.S.load, put: o.put, points: o.points, left: o.S.loads.filter((m) => m.visible).length }); })()`).then(JSON.parse);
    await keys(page, { up: 1 });
    await sleep(500);
    ok(await page.ev(`Math.abs(${G}.attractions.on.S.oz) > 0.05`), 'the hook should swing when the trolley starts off');
    await keys(page, {});
    await lower(3.1, -6.5);
    let s = await st();
    ok(s.load === 2 && s.left === 3, `the crate should come up off its wagon: ${JSON.stringify(s)}`);
    ok(await page.ev(`${G}.attractions.fx?.length === 8`), 'the others should be sent the crane');
    await lower(3.1, 5.2);
    s = await st();
    ok(s.load === 2 && s.put === 0, 'it shouldn’t be let go on the edge of the deck');
    await lower(3.1, 11);
    s = await st();
    ok(s.load === -1 && s.put === 1 && s.points === 3, `it should go down neatly in the hold: ${JSON.stringify(s)}`);
    await lower(-3.1, -6.5);
    await lower(-3.1 + 1.2, 11);
    s = await st();
    ok(s.put === 2 && s.points === 4, `one set down crooked should be worth less: ${JSON.stringify(s)}`);
    // between two places: it goes to the nearer one. And one on its way down as the time runs out still counts
    await lower(9.3, -6.5);
    await lower(6.4, 12.5);
    s = await st();
    ok(s.put === 3 && s.points === 5, `one let go between two places should still go aboard: ${JSON.stringify(s)}`);
    ok(await page.ev(`${G}.attractions.on.tally === '1 neat, 0 fair, 2 crooked'`), 'and the panel should count each kind');
    await lower(-9.3, -6.5);
    await page.ev(`(() => { const o = ${G}.attractions.on; Object.assign(o.S, { x: -9.3, z: 11, ox: 0, oz: 0 }); o.vx = o.vz = o.sx = o.sz = 0; o.points = 18; window.__crane = o; o.press(); o.left = 0.05; return 1; })()`);
    await page.waitFor(() => page.ev(`!${G}.attractions.on`), 5000, 'the time to run out');
    ok(await page.ev(`window.__crane.put === 4 && window.__crane.points === 21`), 'the last crate, already going down, should count');
    ok(await won(page, 'gantryCrane'), 'and win its trophy');
    await reset(page);
  }],

  ['the river’s lock: gates only open on level water, never both pairs, and a boat goes up and out', async (page) => {
    await playAt(page, 'riverLocks', 'lockKeeper');
    const st = () => page.ev(`(() => { const o = ${G}.attractions.on; return JSON.stringify({ up: o.want[1], low: o.want[-1], sUp: o.swung[1], sLow: o.swung[-1], level: o.level, through: o.through, points: o.points }); })()`).then(JSON.parse);
    const tap = async (up) => { await keys(page, { up }); await sleep(120); await keys(page, {}); await sleep(120); };
    const press = () => page.ev(`(${G}.action('ability'), 1)`);
    await tap(1);
    ok((await st()).up === 0, 'the upper gates shouldn’t open on an empty chamber');
    await tap(-1);
    ok((await st()).low === 1, 'the lower ones should');
    await press();
    await sleep(300);
    ok((await st()).level === 0, 'and the sluices should stay shut while they’re open');
    await page.waitFor(() => page.ev(`${G}.attractions.on.boats.some((b) => b.in && Math.abs(b.s) < 16 && b.v < 0.4)`), 30000, 'a boat to come in and stop');
    await page.waitFor(async () => { if ((await st()).low) await tap(-1); return !(await st()).low; }, 30000, 'the gateway to clear and the lower gates to be shut');
    await page.waitFor(async () => (await st()).sLow < 0.02, 6000, 'them to swing shut');
    await press();
    await page.waitFor(async () => (await st()).level === 1, 8000, 'the chamber to fill');
    ok(await page.ev(`${G}.attractions.on.boats.some((b) => b.in && b.m.position.y > 1)`), 'the boat should rise with the water');
    await tap(1);
    ok((await st()).up === 1, 'now the upper gates should open');
    ok(await page.ev(`${G}.attractions.fx?.length === 8`), 'the others should be sent the gates');
    await page.waitFor(async () => (await st()).through >= 1, 20000, 'the boat to go out at the top');
    await page.ev(`(() => { const o = ${G}.attractions.on; o.points = 20; o.left = 0.05; return 1; })()`);
    await page.waitFor(() => page.ev(`!${G}.attractions.on`), 3000, 'the shift to end');
    ok(await won(page, 'lockKeeper'), 'and win its trophy');
    await page.waitFor(() => page.ev(`!${G}.riverWorks.hand`), 3000, 'the lock to go back to its own keeper');
    await reset(page);
  }],

  ['heard in 3D: another player’s engine and siren from the side they’re on, dulled round the back of the houses, gone when they leave', async (page) => {
    await reset(page);
    await home(page);
    await teleport(page, 'grand');
    const origin = await page.ev('location.origin'), seed = await page.ev(`${G}.mp.seedHex`);
    const bot = new WebSocket(`${origin.replace(/^http/, 'ws')}/mp?seed=${seed}&nick=Bot`);
    await new Promise((r, x) => { bot.addEventListener('open', r); bot.addEventListener('error', x); });
    const say = (m) => bot.send(JSON.stringify(m));
    try {
      await page.ev(`(${G}.mp.setNick('Tester'), ${G}.mp.open(), ${G}.rig.setMode('chase'), 1)`);
      await page.waitFor(() => page.ev(`${G}.mp.on`), 15000, 'the game to join the world');
      const at = async (x, z, ms = 1800) => { for (let t = 0; t < ms; t += 100) { say({ t: 's', d: [x, z, 0, 0, 0, 0.8, 0] }); await sleep(100); } };
      // what's heard of them: each source's voice, the side it's on, and the side their boat is on the screen
      const heard = () => page.ev(`(() => { const g = ${G}, r = [...g.mp.others.values()][0], S = g.audio.space, v = g.camera.position.clone().set(r.x, 1, r.z).project(g.camera);
        const all = [...S.sources].filter((s) => s.follow === r);
        return JSON.stringify({ on: g.audio.ctx?.state, n: all.length, voiced: all.filter((s) => s.voice).length, side: Math.sign(v.x), ears: all[0]?.voice?.pan.positionX.value, gain: all[0]?.voice?.g.gain.value, cut: all[0]?.voice?.air.frequency.value, via: all[0]?.way?.via }); })()`).then(JSON.parse);
      const spots = JSON.parse(await page.ev(`(async () => { const { sdfWorld } = await import('/src/world/layout.js'); const g = ${G}, S = g.audio.space, p = g.player, d = g.camera.getWorldDirection(g.camera.position.clone());
        if (!S) return '{}';
        const open = [], shut = [];
        for (let a = -60; a <= 60; a += 3) for (let b = -60; b <= 60; b += 3) {
          const x = p.x + a, z = p.z + b, D = Math.hypot(a, b); if (D < 14 || D > 80 || sdfWorld(x, z) < 1) continue;
          const s = { x, y: 1.5, z }; S._solve(s); const f = (a * d.x + b * d.z) / D;
          if (s.way.via === 'direct') { if (f > 0.3 && f < 0.95) open.push([x, z, D, Math.sign(S.pan(x, z))]); } else if ([[3, 0], [-3, 0], [0, 3], [0, -3]].every(([i, k]) => { const q = { x: x + i, y: 1.5, z: z + k }; S._solve(q); return q.way.via !== 'direct'; })) shut.push([x, z, D]); // (well round the corner, not just)
        }
        const pick = (l) => l.sort((q, r) => q[2] - r[2])[0];
        return JSON.stringify({ left: pick(open.filter((q) => q[3] < 0)), right: pick(open.filter((q) => q[3] > 0)), shut: pick(shut) }); })()`));
      say({ t: 'look', look: { type: 'police' } });
      say({ t: 'fx', fx: { s: 2 } });
      for (const side of ['left', 'right']) {
        if (!spots[side]) continue;
        await at(spots[side][0], spots[side][1]);
        const h = await heard();
        if (h.on !== 'running') return; // (no audio in this browser: nothing to hear)
        ok(h.n === 2 && h.voiced === 2, `their engine and siren should both be heard: ${j(h)}`);
        ok(Math.sign(h.ears) === h.side && h.via === 'direct' && h.gain > 0.05, `a boat on the ${side} should be heard there: ${j(h)}`);
      }
      ok(spots.shut && (spots.left || spots.right), `no spots to try from here: ${j(spots)}`);
      const clear = await heard();
      await at(spots.shut[0], spots.shut[1]);
      const h = await heard();
      ok(h.via !== 'direct' && h.cut < clear.cut * 0.7, `behind the houses they should sound duller: ${j({ clear, h })}`);
      bot.close();
      await sleep(1500);
      ok(await page.ev(`${G}.audio.engines.on.size === 0 || ![...${G}.audio.engines.on.keys()].some((b) => b.boat)`), 'their engine should stop when they leave');
    } finally {
      try { bot.close(); } catch { /* gone */ }
      await page.ev(`(${G}.mp.leave ? ${G}.mp.leave() : 0, 1)`);
      await reset(page);
    }
  }],

  ['an underwater course always comes to an end, however little deep water there is', async (page) => {
    await reset(page);
    await teleport(page, 'lake');
    // forty from here, each wandering its own way (one with nowhere left to go used to be looked for for ever)
    const r = JSON.parse(await page.ev(`(() => { const g = ${G}, out = [], was = Math.random; let s = 1;
      Math.random = () => (s = (s * 16807) % 2147483647) / 2147483647;
      try { for (let i = 0; i < 40; i++) if (g.trials.start('sprint', g.player, null, null, { type: 'minisub', v: 10 })) out.push(g.trials.route.length); g.trials.cancel(null);
        // and one whose planner has nowhere to go at all
        const P = { start: null, wps: [{ x: 0, z: 0 }], shift: () => ({ x: g.player.x, z: g.player.z, hw: 8 }) }, planner = g.trials.planner, under = g.trials.under;
        g.trials.planner = P; g.trials.under = null; g.trials._lay({ length: 600, gateEvery: 85 }, g.player); out.push(g.trials.boxedIn ? 'ends' : 'no');
        g.trials.planner = planner; g.trials.under = under; g.trials.route = [];
      } finally { Math.random = was; }
      return JSON.stringify(out); })()`));
    ok(r.pop() === 'ends' && r.length && r.every((n) => n >= 1), `gates on each: ${j(r)}`);
    await reset(page);
  }],

  ['a shared world is one city for everybody: another city, or an old version of the game, isn’t let in', async (page) => {
    await reset(page);
    const home = await page.ev(`${G}.mp.seedHex`);
    await page.ev(`(${G}.mp.setNick('Tester'), ${G}.mp.open(), 1)`);
    await page.waitFor(() => page.ev(`${G}.mp.on`), 15000, 'the world to open');
    ok(/[?&]mp/.test(await page.ev('location.search')), 'the address should say you’re in a shared world');
    // the daily challenge builds a city of its own round you: you're out of the shared one
    await page.ev(`(${G}.startDaily('sprint'), 1)`);
    await page.waitFor(() => page.ev(`!${G}.mp.want && !${G}.mp.on`), 20000, 'to leave the shared world for the daily’s');
    ok((await page.ev(`${G}.mp.seedHex`)) !== home && !/[?&]mp/.test(await page.ev('location.search')), 'in the daily’s city, alone');
    await page.ev(`(${G}.trials.cancel(null), ${G}.regenerate(parseInt('${home}', 16)), 1)`);
    // going to another world goes there alone; joining one says so in the address; an old version is sent for the new one
    const went = JSON.parse(await page.ev(`(() => { const g = ${G}, was = g.goToSeed, out = [], at = location.pathname + location.search + location.hash; g.goToSeed = (...a) => out.push(a);
      document.getElementById('wd-nick').value = 'Tester';
      try { g.lobby.join('deadbeef'); sessionStorage.removeItem('acqua-lenta-reloaded'); g.mp._msg({ t: 'no', why: 'old' }); } finally { setTimeout(() => { g.goToSeed = was; window.__went = out; }, 1500); }
      history.replaceState(null, '', at); return JSON.stringify(out); })()`));
    ok(went.length === 1 && went[0][0] === 0xdeadbeef && went[0][2] === true, `joining a world: ${j(went)}`);
    await sleep(1800);
    const again = JSON.parse(await page.ev('JSON.stringify(window.__went)'));
    ok(again.length === 2 && again[1][0] === parseInt(home, 16) && again[1][2] === true, `an old version should load the new one, and come back: ${j(again)}`);
    await page.ev(`(sessionStorage.removeItem('acqua-lenta-reloaded'), 1)`);
    await reset(page);
  }],

  ['multiplayer, sailing together: the same traffic, signals, pings and jobs shared with another player', async (page) => {
    await reset(page);
    await home(page);
    const origin = await page.ev('location.origin'), seed = await page.ev(`${G}.mp.seedHex`);
    const bot = new WebSocket(`${origin.replace(/^http/, 'ws')}/mp?seed=${seed}&nick=Bot`), got = [];
    bot.addEventListener('message', (e) => got.push(JSON.parse(e.data)));
    await new Promise((r, x) => { bot.addEventListener('open', r); bot.addEventListener('error', x); });
    const say = (m) => bot.send(JSON.stringify(m)), last = (t) => got.filter((m) => m.t === t).pop();
    let P, sail = null;
    try {
      await sleep(200);
      say({ t: 'look', look: { type: 'dinghy', paint: {}, fig: false } });
      await page.ev(`(${G}.mp.setNick('Tester'), ${G}.mp.open(), 1)`);
      await page.waitFor(() => page.ev(`${G}.mp.on`), 15000, 'the game to join the world');
      const me = await page.ev(`${G}.mp.id`);
      P = JSON.parse(await page.ev(`JSON.stringify([${G}.player.x, ${G}.player.z, ${G}.player.heading])`));
      // the bot lies 30 m off, and says so ten times a second
      sail = setInterval(() => { try { say({ t: 's', d: [P[0] + 30, P[1], P[2], 0, 0, 0, 0] }); } catch { /* closing */ } }, 100);
      // your traffic goes to it
      await page.waitFor(() => (last('tr')?.b.length || 0) > 1, 15000, 'the bot to hear of the traffic');
      const [n, , x, z] = last('tr').b[0];
      const own = JSON.parse(await page.ev(`(() => { const b = ${G}.traffic.boats.find((q) => q.n === ${n}); return JSON.stringify(b && [b.x, b.z]); })()`));
      ok(own && Math.hypot(own[0] - x, own[1] - z) < 15, `the traffic the bot hears of isn't where it is here: ${j({ own, x, z })}`);
      // its traffic comes here, moves as it says, and is left to you when it goes quiet
      let bx = P[0] - 40;
      const row = () => [777, 0, bx, P[1] + 10, Math.PI / 2, 2, 0];
      for (let i = 0; i < 12; i++) { say({ t: 'tr', to: [me], b: [row()] }); bx += 0.5; await sleep(250); }
      const theirs = `${G}.traffic.boats.find((q) => q.n === 777)`;
      const t = JSON.parse(await page.ev(`JSON.stringify({ owner: ${theirs}?.owner, x: ${theirs}?.x, shown: !!${theirs}?.root.parent })`));
      ok(t.owner != null, `the bot's boat isn't in the traffic: ${j(t)}`);
      ok(t.shown && Math.abs(t.x - bx) < 4, `the bot's boat isn't where it says: ${j({ ...t, bx })}`);
      ok(!last('tr').b.some((q) => q[0] === 777), 'the bot was told of its own boat');
      await page.waitFor(() => page.ev(`!!${theirs} && ${theirs}.owner == null`), 6000, 'the bot’s boat to be taken up here once it goes quiet');
      await page.waitFor(() => last('tr').b.some((q) => q[0] === 777), 3000, 'the bot to be told of the boat it left');
      // signals and pings, both ways
      say({ t: 'sig', i: 1 }); say({ t: 'ping', x: P[0] + 100, z: P[1] });
      await page.ev(`(${G}.action('signal'), 1)`);
      await sleep(300);
      const s = JSON.parse(await page.ev(`JSON.stringify({ up: ${G}.signals.up.size, pings: ${G}._markers().filter((m) => m.kind === 'ping').map((m) => m.label), card: ${G}.ui.shipPickOpen })`));
      ok(s.up === 1 && s.pings[0] === 'Bot' && s.card, `the bot's signal and ping, and the card of phrases: ${j(s)}`);
      await page.ev(`(document.querySelector('#ship-pick button').click(), ${G}.signals.ping(${P[0]}, ${P[1] + 50}), 1)`);
      await sleep(400);
      ok(last('sig')?.i === 0 && last('ping') && !(await page.ev(`${G}.ui.shipPickOpen`)), `the bot never got yours: ${j([last('sig'), last('ping')])}`);
      // its job: asked, taken with Y, and paid in full once you're both there
      say({ t: 'crew', op: 'ask', to: [me], kid: 9, kind: 'fare', x: P[0] + 200, z: P[1] });
      await sleep(400);
      ok(/Sail with Bot/.test(await page.ev(`document.getElementById('ask').textContent`)), 'not asked along on the bot’s fare');
      await page.ev(`(${G}.action('accept'), 1)`);
      await sleep(400);
      ok(last('crew')?.op === 'join' && last('crew').kid === 9, `the bot wasn't told you're coming: ${j(last('crew'))}`);
      ok(await page.ev(`${G}._busy() && ${G}.crew.goal.x === ${P[0] + 200}`), 'the job joined isn’t yours to do');
      const eur = await page.ev(`${G}.jobs.earned`);
      say({ t: 'crew', op: 'done', to: [me], kid: 9, pay: 40 });
      await sleep(400);
      ok((await page.ev(`${G}.jobs.earned`)) === eur, 'paid before getting there');
      await page.ev(`(${G}.crew.job.x = ${G}.player.x, ${G}.crew.job.z = ${G}.player.z, 1)`);
      await sleep(400);
      ok((await page.ev(`${G}.jobs.earned`)) === eur + 40 && !(await page.ev(`${G}.crew.job`)), 'not paid in full on getting there');
      // yours: the bot is asked, comes along, and hears what it brought in
      const booked = await page.ev(`(() => { const g = ${G}, J = g.jobs, st = J.nearStand(g.player.x, g.player.z, 600); return !!st && J._book(st, g.player, 'taxi'); })()`);
      ok(booked, 'no fare to be had near the start');
      await page.waitFor(() => last('crew')?.op === 'ask', 3000, 'the bot to be asked along');
      const kid = last('crew').kid;
      say({ t: 'crew', op: 'join', to: [me], kid });
      await sleep(300);
      await page.ev(`(${G}.jobs._dropoff(${G}.player), 1)`);
      await page.waitFor(() => last('crew').op === 'done', 3000, 'the bot to hear the job is done');
      ok(last('crew').kid === kid && last('crew').pay > 0, `the bot's pay: ${j(last('crew'))}`);
      await page.ev(`(${G}.mp.leave(), 1)`);
      await sleep(300);
      ok(!(await page.ev(`${G}.traffic.boats.some((b) => b.owner != null) || ${G}.signals.up.size || ${G}.signals.pings.length`)), 'something of the shared world stayed after leaving it');
    } finally {
      clearInterval(sail);
      bot.close();
      await page.ev(`(${G}.mp.want && ${G}.mp.leave(), 1)`);
    }
  }],
  ['multiplayer races: asked to race, lined up in the starter’s boat, locked in it, out and back; starting one asks the others', async (page) => {
    await reset(page);
    await teleport(page, 'grand');
    const origin = await page.ev('location.origin');
    const seed = await page.ev(`${G}.mp.seedHex`);
    const bot = new WebSocket(`${origin.replace(/^http/, 'ws')}/mp?seed=${seed}&nick=Bot`);
    const got = [];
    bot.addEventListener('message', (e) => got.push(JSON.parse(e.data)));
    await new Promise((r, x) => { bot.addEventListener('open', r); bot.addEventListener('error', x); });
    const say = (m) => bot.send(JSON.stringify(m));
    const race = (op) => got.filter((m) => m.t === 'race' && m.op === op);
    try {
      await sleep(300);
      const botId = got.find((m) => m.t === 'welcome').id;
      await page.ev(`(${G}.mp.setNick('Tester'), ${G}.mp.open(), 1)`);
      await page.waitFor(() => page.ev(`${G}.mp.on`), 15000, 'the game to join the world');
      const me = await page.ev(`${G}.mp.id`);
      // a real course from here (made by the trial itself, then put away), for the bot to send as its own
      const course = JSON.parse(await page.ev(`(() => { const g = ${G}; g.trials.start('sprint', g.player); const c = g.trials.course, s = c.start; g.trials.cancel(null);
        return JSON.stringify({ s: [s.x, s.z, s.h], g: c.gates.map((q) => [q.x, q.z, q.dx, q.dz, q.w, q.dist]) }); })()`));
      const p0 = JSON.parse(await page.ev(`JSON.stringify({ x: ${G}.player.x, z: ${G}.player.z, h: ${G}.player.heading })`));
      const near = async () => { for (let i = 0; i < 8; i++) { say({ t: 's', d: [p0.x + 15, p0.z, p0.h, 0, 0, 0, 0] }); await sleep(100); } };
      await near();
      // 1. the bot starts a Sprint: the game is asked (Y), joins, and is lined up in the bot's runabout
      say({ t: 'race', op: 'invite', to: [me], rid: 7, type: 'sprint', boat: 'runabout' });
      await sleep(500);
      ok((await page.ev(`${G}.ui.asking`)) === 'race7', 'the game was not asked to race');
      await page.ev(`(${G}.ui.answer(true), 1)`);
      await sleep(400);
      ok(race('join').length === 1, 'joining never reached the starter');
      const slot = [course.s[0] - 6, course.s[1] - 6];
      say({ t: 'race', op: 'go', to: [me], rid: 7, type: 'sprint', boat: 'runabout', course, racers: [botId, me], slots: [[me, slot[0], slot[1], course.s[2]]] });
      await sleep(800);
      const on = JSON.parse(await page.ev(`(() => { const g = ${G}, p = g.player; const swap = g.switchBoat('dinghy');
        return JSON.stringify({ type: p.type, active: g.trials.active, shared: g.trials.shared, d: Math.hypot(p.x - ${slot[0]}, p.z - ${slot[1]}), swap, after: p.type, state: g.race.state }); })()`));
      ok(on.type === 'runabout' && on.active && on.shared && on.d < 1.5 && on.state === 'racing', `not lined up in the starter's boat on its place: ${j(on)}`);
      ok(on.swap === false && on.after === 'runabout', `changed boats in the middle of a race: ${j(on)}`);
      // the bot gets home first; the game quits: out, its own boat back, and a board of both
      say({ t: 'race', op: 'gate', to: [me], rid: 7, i: 0 });
      say({ t: 'race', op: 'res', to: [me], rid: 7, time: 40 });
      await sleep(400);
      await page.ev(`(${G}.action('trial'), 1)`);
      await sleep(600);
      const out = JSON.parse(await page.ev(`JSON.stringify({ type: ${G}.player.type, active: ${G}.trials.active, card: !document.getElementById('trial-result').classList.contains('hidden'),
        board: [...document.querySelectorAll('#rb-list li')].map((li) => li.textContent), state: ${G}.race.state })`));
      ok(out.type === 'dinghy' && !out.active && out.card, `out of the race, but not back in the dinghy with the board up: ${j(out)}`);
      ok(out.board.length === 2 && /Bot/.test(out.board[0]) && /0:40/.test(out.board[0]) && /out/.test(out.board[1]), `the board reads: ${j(out.board)}`);
      ok(race('res').some((m) => m.time === null), 'the bot never heard the game was out');
      await page.ev(`(${G}.ui.hideResult(), 1)`);
      // 2. the game starts a Regatta: the bot nearby is asked, joins, and is sent the course; no computer rivals
      got.length = 0;
      await near();
      await page.ev(`(${G}.startTrial('regatta'), 1)`);
      await sleep(400);
      const inv = race('invite')[0];
      ok(inv && inv.type === 'regatta' && inv.boat === 'dinghy', `the bot wasn't asked to the regatta: ${j(inv)}`);
      say({ t: 'race', op: 'join', to: [me], rid: inv.rid });
      await page.waitFor(() => page.ev(`${G}.trials.active`), 14000, 'the regatta to start after the answers');
      await sleep(300);
      const go = race('go')[0];
      const st = JSON.parse(await page.ev(`JSON.stringify({ type: ${G}.trials.type, rivals: ${G}.regatta.active, shared: ${G}.trials.shared })`));
      ok(go && go.course.g.length > 3 && go.slots.length === 1 && go.slots[0][0] === botId, `the bot wasn't sent the course and its place: ${j(go)}`);
      ok(st.type === 'regatta' && !st.rivals && st.shared, `a shared regatta should have only the players: ${j(st)}`);
      ok(await page.ev(`${G}.ui.asking`) === null, 'the starter was asked to its own race');
      say({ t: 'race', op: 'res', to: [me], rid: inv.rid, time: null });
      await sleep(300);
      await page.ev(`(${G}.trials.cancel(null), 1)`);
      await sleep(300);
      // 3. an underwater race: the game, in its dinghy on a lake, joins and starts in the bot's mini-sub, dived
      await page.ev(`(${G}.ui.hideResult(), ${G}.race.end(), 1)`);
      await reset(page);
      await teleport(page, 'lake');
      const deep = JSON.parse(await page.ev(`(() => { const g = ${G}; g.trials.start('sprint', g.player, null, null, { type: 'minisub', v: 10 }); const c = g.trials.course, s = c.start; g.trials.cancel(null);
        return JSON.stringify({ s: [s.x, s.z, s.h], g: c.gates.map((q) => [q.x, q.z, q.dx, q.dz, q.w, q.dist]) }); })()`));
      got.length = 0;
      say({ t: 'race', op: 'invite', to: [me], rid: 9, type: 'sprint', boat: 'minisub', under: true });
      await sleep(500);
      await page.ev(`(${G}.ui.answer(true), 1)`);
      await sleep(400);
      say({ t: 'race', op: 'go', to: [me], rid: 9, type: 'sprint', boat: 'minisub', under: true, course: deep, racers: [botId, me], slots: [[me, deep.s[0], deep.s[1], deep.s[2]]] });
      await sleep(800);
      const sub = JSON.parse(await page.ev(`JSON.stringify({ type: ${G}.player.type, under: !!${G}.trials.under, sub: ${G}.player.submerged, lift: ${G}.player.lift, gy: ${G}.trials.route[0].y })`));
      ok(sub.type === 'minisub' && sub.under && sub.sub && sub.lift < -10 && Math.abs(sub.lift - sub.gy) < 8, `an underwater race's joiner wasn't put in the sub, dived to the gates: ${j(sub)}`);
      await page.ev(`(${G}.action('trial'), 1)`);
      await sleep(400);
    } finally {
      bot.close();
      await page.ev(`(${G}.ui.hideResult(), ${G}.race.end(), ${G}.mp.want && ${G}.mp.leave(), 1)`);
      await reset(page);
    }
  }],

  ['the chase camera: a look round holds while the button’s down and about two seconds after, then swings back', async (page) => {
    await page.ev(`(${G}._tpHistory = {}, ${G}.teleport('lake'), ${G}.rig.mode = 'chase', 1)`);
    await sleep(2500);
    const yaw = () => page.ev(`Math.abs(${G}.rig.orbitYaw)`);
    const mouse = (type, x) => page.send('Input.dispatchMouseEvent', { type, x, y: 300, button: 'left', buttons: type === 'mouseReleased' ? 0 : 1, clickCount: 1 });
    await page.ev(`(${G}.input.keys.add('KeyW'), 1)`);
    try {
      await page.waitFor(() => page.ev(`${G}.player.speed > 2`), 10000, 'under way');
      await mouse('mousePressed', 500);
      await mouse('mouseMoved', 620);
      await sleep(200);
      const turned = await yaw();
      ok(turned > 0.1, `the drag turned the view only ${turned}`);
      await sleep(3000);
      ok(Math.abs((await yaw()) - turned) < 0.02, 'swung back with the button still down');
      await mouse('mouseReleased', 620);
      await sleep(1200);
      ok(Math.abs((await yaw()) - turned) < 0.02, 'swung back within 1.2 s of letting go');
      await page.waitFor(async () => (await yaw()) < turned * 0.3, 8000, 'the camera to come back behind the boat');
    } finally {
      await page.ev(`(${G}.input.keys.delete('KeyW'), 1)`);
      await reset(page);
    }
  }],

  ['the lion you’re after: a passenger’s clue circles it, its chart pins it, the logbook picks another, the Next line goes and comes back, found it’s the next one’s turn', async (page) => {
    await reset(page);
    await home(page);
    const s = JSON.parse(await page.ev(`(async () => {
      const g = ${G}, L = g.lions, $ = (q) => document.querySelector(q), was = JSON.stringify(L.data), purse = g.jobs.earned, rnd = Math.random, out = {};
      const wait = () => new Promise((r) => setTimeout(r, 300)).then(() => g._updateNext()); // (the game waits while a panel's open)
      const { named } = await import('/src/ui/nextLine.js'), next = () => 'Next: find ' + named(L.nameOf(L.current));
      const line = () => ($('#lead').classList.contains('hidden') ? null : $('#lead-title').textContent), arrow = () => line() === next() && !$('#lead-go').classList.contains('hidden');
      const kinds = () => L.markers.map((m) => m.kind).filter((k) => k !== 'lionQuay').join();
      const cur = () => $('.looking b').textContent;
      try {
        L.data = { core: [], gold: {}, charts: {}, bought: {} }; L._setupClues(); L.quietUntil = 0;
        g.ui.openMenu('cabinet-menu'); await wait();
        out.first = [cur() === L.nameOf(L.current) && line() === next(), arrow(), kinds(), $('.cab-tabs [data-tab="silver"]').classList.contains('hidden')];
        Math.random = () => 0.1; g.jobs.onFare(g.player); Math.random = rnd; await wait();
        out.said = document.getElementById('toast').textContent;
        out.clue = [arrow(), kinds()];
        g.jobs.earned = 500; g._renderCabinet(); $('#cab-looking [data-pick=""]').click(); await wait();
        out.chart = [kinds(), g.jobs.earned, !!$('#cab-looking [data-pick=""]')];
        const other = [...document.querySelectorAll('#cab-lions button')].find((b) => !b.classList.contains('on')), id = other.dataset.pick; other.click(); await wait();
        out.pick = [L.current.id === id, $('#cab-lions .on').dataset.pick === id, arrow(), kinds()];
        L.know(L.current, 'rough'); await wait(); $('#lead-x').click(); await wait();
        out.away = line(); $('#m-next').click(); await wait(); out.back = arrow();
        const c = L.current; L._found(c); await wait();
        out.next = [L.count, L.current.id !== c.id, kinds(), arrow()];
      } finally { Math.random = rnd; g.ui.closeMenu(); L.data = JSON.parse(was); L._setupClues(); L._save(); g.jobs.earned = purse; }
      return JSON.stringify(out); })()`));
    ok(j(s.first) === j([true, false, '', true]), `to begin with: a lion to look for, no arrow, no marks, no silver tab: ${j(s)}`);
    ok(/^Your passenger, leaving: “.*winged lion.* It’s circled on your map$/.test(s.said) && j(s.clue) === j([true, 'lionArea']), `a clue should circle it and bring the arrow: ${j(s)}`);
    ok(j(s.chart) === j(['lion', 380, false]), `its chart should pin it, for €120: ${j(s)}`);
    ok(j(s.pick) === j([true, true, false, 'lion']), `another picked in the logbook should be the one looked for: ${j(s)}`);
    ok(s.away === null && s.back, `the line should go with its cross, and come back from Settings: ${j(s)}`);
    ok(j(s.next) === j([1, true, 'lion', true]), `found, the one with a chart should be next: ${j(s)}`);
    await reset(page);
  }],

  ['a chart bought always leads somewhere: with the Next line put away and an old pin dropped, with the line closed again, and after a refresh, from the Lion Quay', async (page) => {
    await reset(page);
    const keep = await page.ev(`JSON.stringify([${G}.lions.data, ${G}.jobs.earned])`);
    // does the gold line end at the lion? (and is the "Next" line up)
    const way = () => page.ev(`(() => { const g = ${G}, l = g.lions.current, e = g.guide.path && g.guide.path.at(-1);
      return JSON.stringify([!!e && Math.hypot(e[0] - l.x, e[1] - l.z) < 30, !document.getElementById('lead').classList.contains('hidden')]); })()`);
    const leads = (up, what) => page.waitFor(async () => (await way()) === j([true, up]), 20000, what);
    try {
      await page.ev(`(() => { const g = ${G}, L = g.lions;
        L.data = { core: [], gold: {}, charts: {}, bought: {} }; L._setupClues();
        document.getElementById('lead-x').click(); g._setPin({ x: g.player.x + 400, z: g.player.z });
        g.jobs.earned = 500; g._renderCabinet(); document.querySelector('#cab-looking [data-pick=""]').click(); })()`);
      await leads(true, 'the gold line and the Next line, the chart bought');
      const id = await page.ev(`${G}.lions.current.id`);
      await page.ev(`document.getElementById('lead-x').click()`);
      await sleep(400);
      await leads(false, 'the gold line, the Next line put away again');
      await page.ev(`(() => { const p = ${G}.player; p.place(p.x + 900, p.z, 0); window.__old = 1; })()`);
      await page.reload();
      await page.waitFor(() => page.ev(`!window.__old && !!(window.__game && window.__game.started)`), 60000, 'the game to start again');
      await leads(false, 'the gold line after a refresh');
      const back = JSON.parse(await page.ev(`JSON.stringify([${G}.lions.current.id, ${G}.lions.lead.pin, ${G}.lions.quay.dist(${G}.player.x, ${G}.player.z) < 60])`));
      ok(j(back) === j([id, true, true]), `after a refresh: the same lion, its pin, and you at the Lion Quay: ${j(back)}`);
    } finally {
      await page.ev(`(() => { const g = ${G}, [d, e] = ${keep}; g.lions.data = d; g.lions._setupClues(); g.lions._save(); g.jobs.earned = e;
        const b = document.getElementById('m-next'); if (!b.classList.contains('on')) b.click(); })()`);
      await reset(page);
    }
  }],

  ['the lion lantern: at 13 bronze lions, in place of the white stern light, off and on again, on no hidden boat; figureheads at 5 silver and 10 gold', async (page) => {
    const s = await page.ev(`(async () => {
      const g = ${G}, { settings } = await import('/src/core/settings.js'), { CORE, SILVER_FIGURE, GOLD_FIGURE } = await import('/src/missions/lions/index.js');
      const { PLAYER_BOATS } = await import('/src/boats/playerBoats.js');
      const L = g.lions, was = JSON.stringify(L.data), type = g.player.type, fig = settings.figurehead, lan = settings.lionLantern, out = {};
      const lit = () => { let n = 0; g.player.tilt.traverse((o) => { if (o.userData.lantern) n++; }); return n; };
      const have = (n) => { L.data.core = CORE.slice(0, n).map((c) => c.id); g._lanternEarned(); };
      g.setBoat('dinghy');
      have(12); out.at12 = lit();
      have(13); out.at13 = lit(); out.white = g.player.nav.userData.stern.light.some((o) => o.visible);
      settings.lionLantern = false; g._lanternEarned(); g._repaint(); out.off = lit(); // (taken off, it stays off)
      settings.lionLantern = true; g._repaint(); out.on = lit();
      out.hidden = Object.keys(PLAYER_BOATS).filter((t) => PLAYER_BOATS[t].hidden).filter((t) => { g.player.setType(t); return lit() > 0; });
      g.player.setType('dinghy');
      have(12); out.lost = lit();
      L.data.goldKept = false; L.data.luck = GOLD_FIGURE - 1; out.gold9 = L.goldFigure;
      L.data.luck = GOLD_FIGURE; out.gold10 = L.goldFigure;
      L.data.luck = 5; L.data.goldKept = true; out.kept = L.goldFigure; // (had it when it took five)
      out.need = [SILVER_FIGURE, GOLD_FIGURE];
      L.data = JSON.parse(was); L._save();
      settings.figurehead = fig; settings.lionLantern = lan ?? null;
      g._lanternEarned(); g.setBoat(type); g._repaint();
      return JSON.stringify(out);
    })()`);
    const want = { at12: 0, at13: 1, white: false, off: 0, on: 1, hidden: [], lost: 0, gold9: false, gold10: true, kept: true, need: [5, 10] };
    ok(s === j(want), `the lantern or the figureheads: ${s}`);
  }],

  ['a district’s name comes up the first time you go into it, and only then', async (page) => {
    const s = JSON.parse(await page.ev(`(async () => {
      const g = ${G}, p = g.player, was = [p.x, p.z], met = g._districtsMet;
      const { S, toWorld, sdfWorld } = await import('/src/world/layout.js'), { whereAmI } = await import('/src/world/whereAmI.js');
      const el = document.getElementById('place-card'), at = [];
      for (let i = -30; i < 30 && at.length < 2; i++) for (let k = -30; k < 30 && at.length < 2; k++) {
        const [x, z] = toWorld(i * S, k * S), d = whereAmI(x, z).district;
        if (d && sdfWorld(x, z) > 2 && !at.some((q) => q.name === d.name)) at.push({ x, z, name: d.name, label: d.K.label });
      }
      g._updateWhere(); g._districtsMet = null;
      const go = (q) => { el.classList.remove('show'); p.x = q.x; p.z = q.z; g._whereKey = null; g._updateWhere(); return el.classList.contains('show') ? el.children[0].textContent : ''; };
      const out = { first: go(at[0]), next: go(at[1]), label: el.children[1].textContent, again: go(at[0]) + go(at[1]), want: at[1] };
      p.x = was[0]; p.z = was[1]; g._districtsMet = met; g._whereKey = null; el.classList.remove('show');
      return JSON.stringify(out);
    })()`));
    ok(s.first === '' && s.again === '', `a card for the first district, or twice: ${j(s)}`);
    ok(s.next === s.want.name && s.label === s.want.label, `the wrong card: ${j(s)}`);
  }],

  ['the browser’s own shortcuts (Cmd on a Mac, Ctrl on Windows) are left alone, and stick no key down', async (page) => {
    const r = JSON.parse(await page.ev(`(() => {
      const i = ${G}.input, cam = ${G}.rig.mode, boat = ${G}.player.type, out = {};
      const press = (code, mod = {}) => { const e = new KeyboardEvent('keydown', { code, bubbles: true, cancelable: true, ...mod }); window.dispatchEvent(e); return e.defaultPrevented; };
      i.keys.clear();
      for (const [k, mod] of [['cmd', { metaKey: true }], ['ctrl', { ctrlKey: true }]]) out[k] = [press('KeyR', mod), press('KeyC', mod), press('KeyW', mod), i.keys.size];
      press('KeyW');
      out.held = i.keys.has('KeyW');
      press('MetaLeft', { metaKey: true }); // (from here a Mac says nothing of W being let go)
      out.stuck = i.keys.size;
      return JSON.stringify({ ...out, same: ${G}.rig.mode === cam && ${G}.player.type === boat });
    })()`));
    for (const k of ['cmd', 'ctrl']) ok(j(r[k]) === j([false, false, false, 0]), `${k} shortcuts taken for the boat's keys: ${j(r[k])}`);
    ok(r.held && r.stuck === 0, `a key held as Cmd goes down should be let go: ${j(r)}`);
    ok(r.same, 'a shortcut changed the camera or the boat');
  }],

  ['the first voyage: out of the Lion Quay, a passenger, their clue, the lion, and home with it to its plinth', async (page) => {
    await reset(page);
    const step = async (i, what) => page.waitFor(() => page.ev(`${G}.tutorial.i === ${i}`), 15000, what);
    const title = () => page.ev(`document.getElementById('lead').classList.contains('hidden') ? '' : document.getElementById('lead-title').textContent`);
    const stop = `p.vx = p.vz = 0; p.throttle = 0; p.updateVisual(0); g.world.buildAllNow(p.x, p.z);`;
    try {
      const q = JSON.parse(await page.ev(`(() => { const g = ${G}, p = g.player, L = g.lions, b = L.quay.berth(p.spec.length); window.__was = JSON.stringify(L.data);
        L.data = { core: [], gold: {}, charts: {}, bought: {} }; L._setupClues(); L.quietUntil = 0;
        p.place(b.x, b.z, b.heading); ${stop} g.rig.snap(p); g.tutorial.start(); return JSON.stringify(b); })()`));
      await sleep(1500);
      const at = JSON.parse(await page.ev(`JSON.stringify([${G}.player.x, ${G}.player.z, ${G}.lions.quay.statues.count, document.getElementById('lead-step').textContent])`));
      ok(Math.hypot(at[0] - q.x, at[1] - q.z) < 2 && at[2] === 0 && at[3] === '1 of 4', `the boat should lie still in its berth, the plinths empty: ${j(at)}`);
      ok(/^Drive out/.test(await title()), `the first step isn't in the Next line: ${await title()}`);
      await throttle(page, 1); // out through the mouth, touching nothing
      await step(1, 'the drive out to be done');
      await throttle(page, 0);
      ok(await page.ev(`${G}.lions.quay.dist(${G}.player.x, ${G}.player.z) > 30`), 'did not get out through the mouth of the quay');
      // to a passenger, and to their quay
      await page.ev(`(() => { const { G: g, p } = { G: ${G}, p: ${G}.player }, s = g._lionStart; p.place(s[0], s[1], 0); ${stop} return 1; })()`);
      await page.waitFor(() => page.ev(`${G}.jobs.markers.some((m) => m.kind === 'taxi')`), 15000, 'a passenger to show');
      await page.ev(`(() => { const g = ${G}, p = g.player, m = g.tutorial.line.at; p.place(m.x, m.z, 0); ${stop} return 1; })()`);
      await step(2, 'the passenger to get in');
      await sleep(400);
      const one = JSON.parse(await page.ev(`JSON.stringify([document.getElementById('lead').classList.contains('hidden'), document.getElementById('job-step').textContent])`));
      ok(one[0] && /^3 of 4 Follow the gold line/.test(one[1]), `with the fare on, the step should be a line in its panel, not a panel of its own: ${j(one)}`);
      await page.ev(`(() => { const g = ${G}, p = g.player, d = g.jobs.taxi.dest.water; p.place(d[0], d[1], 0); ${stop} return 1; })()`);
      await step(3, 'the passenger to get out');
      await page.waitFor(() => page.ev(`!!${G}.lions.lead`), 15000, 'their clue');
      ok(/^Find the /.test(await title()), `the lion isn't the Next line: ${await title()}`);
      await page.ev(`(() => { const g = ${G}, p = g.player, l = g.lions.current; if (l.rio) g.setBoat('gondola'); g.lions._found(l); return 1; })()`);
      await page.waitFor(() => page.ev(`!${G}.tutorial.active`), 15000, 'the lion to finish the voyage');
      await page.ev(`(() => { const g = ${G}, p = g.player, b = g.lions.quay.berth(p.spec.length); p.place(b.x, b.z, b.heading); ${stop} return 1; })()`);
      await page.waitFor(() => page.ev(`!${G}.tutorial.active`), 15000, 'the voyage to end');
      const end = JSON.parse(await page.ev(`JSON.stringify([${G}.lions.quay.statues.count, ${G}.lions.quay.home.length, localStorage.getItem('acqua-lenta-tutorial-v1')])`));
      ok(j(end) === j([1, 1, '1']), `the lion should stand on its plinth, saved, and the voyage be over: ${j(end)}`);
      await sleep(400);
      ok(/^Next: find the /.test(await title()), `the next lion should be the Next line: ${await title()}`);
    } finally {
      await page.ev(`(() => { const g = ${G}, L = g.lions; if (g.tutorial.active) g.tutorial.end(); L.data = JSON.parse(window.__was); L._setupClues(); L._save(); g.jobs.cancelTaxi(null, g.player); return 1; })()`);
      await reset(page);
    }
  }],
];
