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
const teleport = async (page, kind) => { await page.ev(`(${G}.teleport('${kind}'), 1)`); await sleep(2500); };

export const CHECKS = [
  ['the game starts', async (page) => {
    ok(await page.ev(`!!(${G} && ${G}.started)`), 'not started');
    const cells = await page.ev(`${G}.world.cells.size`);
    ok(cells > 20, `only ${cells} cells built`);
  }],

  ['at speed, the city ahead appears once (built past the fog, it starts hidden, with no blink)', async (page) => {
    // a fast boat's streaming builds cells out past the fog: shown until the next cull, they stood as flat
    // fog-coloured shapes against the sky, vanished, then came back
    const r = JSON.parse(await page.ev(`(() => { const W = ${G}.world, p = ${G}.player;
      W.cull({ x: p.x, z: p.z }, 300);
      const c = W._build(W.center[0] + 30, W.center[1], 0); // (a cell some 2 km out, well past the fog)
      const out = { shown: c.shown, meshes: c.meshes.every((m) => !m.visible) };
      W._dispose(c);
      W.cull(${G}.camera.position, ${G}.atmosphere.fogFar);
      return JSON.stringify(out); })()`));
    ok(!r.shown && r.meshes, `a cell built past the fog was drawn until the next cull: ${j(r)}`);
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
      const f = [...document.querySelectorAll('#paint-flag button')].find((b) => b.dataset.v && !b.disabled);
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
    await teleport(page, 'lake');
    await page.ev(`(${G}.setBoat('dinghy'), 1)`);
    await page.ev(`(${G}.action('party'), 1)`);
    let c = await card();
    ok(c.open && c.title === 'Hidden boats' && c.b.length === 7 && /Yacht/.test(c.b[0]) && /Ocean liner/.test(c.b[1]) && /A submarine that is yellow/.test(c.b[2]) && /Black galleon/.test(c.b[3]) && /Iron Runner/.test(c.b[4]) && /Fishing boat/.test(c.b[5]) && /Tour boat/.test(c.b[6]), `L should open the hidden boats: ${j(c)}`);
    await page.ev(`(window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Digit3' })), 1)`);
    await sleep(600);
    let s = await st();
    ok(s.type === 'yellowsub' && s.song && !s.party && s.home !== 'yellowsub' && !(await card()).open, `3 should give the yellow sub, its song on (and not your saved boat): ${j(s)}`);
    // aboard it, the card offers the way back; L again closes it
    await page.ev(`(${G}.action('party'), 1)`);
    c = await card();
    ok(c.b.length === 8 && /Back to the/.test(c.b[7]) && /aboard/.test(c.b[2]), `aboard a hidden boat, the card should offer the way back: ${j(c)}`);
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
    await page.ev(`(${G}.action('cycleBoat'), 1)`);
    await sleep(800);
    s = await st();
    ok(['minisub', 'tourist'].includes(s.type) && s.sub && !s.song, `V under water should swap to a small sub, the song stopped: ${j(s)}`);
    await reset(page);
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
    await page.ev(`(${G}.action('ability'), 1)`);
    await sleep(4500);
    s = await st();
    ok(s.flip > 3.1 && s.camUnder && s.murk && s.upY < -0.9, `E should roll it right over, the chase camera rolled with it under the water: ${j(s)}`);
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
  }],

  ['the aircraft carrier: on the B card; E catapults a fighter off the bow, about 400 kn, Shift faster; lands itself back aboard; a crash puts you back on the carrier; V trades it for the seaplane; the cameras follow', async (page) => {
    const st = () => page.ev(`(() => { const g = ${G}, p = g.player, S = g.abilities.special || {}, B = g.carrierDeck.base, c = g.camera.position;
      return JSON.stringify({ type: p.type, phase: S.phase, mode: S.mode, kn: +(p.forwardSpeed * 1.944).toFixed(0), lift: +(p.lift || 0).toFixed(1), flame: !!(S.flame && S.flame.visible),
        base: B ? [Math.round(B.x), Math.round(B.z)] : null, toBase: B ? Math.round(Math.hypot(B.x - p.x, B.z - p.z)) : null, out: !!S.out, pick: !!g.ui.shipPickOpen, cam: Math.round(Math.hypot(c.x - p.x, c.y - (p.lift || 0), c.z - p.z)), x: Math.round(p.x), z: Math.round(p.z) }); })()`).then(JSON.parse);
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
      await sleep(4500);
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
      // flown out and round onto its approach first; it lands itself on the wire
      await throttle(page, 0);
      await page.ev(`(() => { const g = ${G}, p = g.player, B = g.carrierDeck.base; p.x = B.x; p.z = B.z; g.world.buildAllNow(p.x, p.z); g.rig.snap(p); return 1; })()`);
      await sleep(500);
      const home0 = (await st()).base;
      await page.ev(`(${G}.action('ability'), 1)`);
      await sleep(300);
      s = await st();
      ok(s.phase === 'land' && s.mode === 'auto' && s.out && !s.pick && j(s.base) === j(home0), `E over its own carrier should head in to it where it is, out and round first: ${j(s)}`);
      const landAt = s.base;
      const jetState = () => page.ev(`(() => { const S = ${G}.abilities.special; return JSON.stringify(S && { out: S.out, toGo: Math.round(S.toGo), msg: S.msg2, alt: Math.round(S.alt) }); })()`);
      try { await page.waitFor(async () => (await st()).type === 'carrier', 180000, 'landing'); } catch { ok(false, `the automatic landing never put it down on the carrier: ${j(await st())} ${await jetState()}`); }
      s = await st();
      ok(s.type === 'carrier' && !s.base && Math.hypot(s.x - landAt[0], s.z - landAt[1]) < 2, `after the landing you should be driving the carrier, where it was: ${j(s)}`);
      // a crash: back on the carrier
      await page.ev(`(${G}.action('ability'), 1)`);
      await sleep(5500);
      // more than 6 km from it, E then 2 calls the carrier up ahead instead
      // (open water: the distance to land reads at most about 60 m out at sea, and the carrier needs 52 either side)
      const away = await page.ev(`(async () => { const { sdfWorld } = await import('/src/world/layout.js'); const g = ${G}, p = g.player, B = g.carrierDeck.base;
        for (let r = 7000; r < 20000; r += 500) for (let a = 0; a < 6.28; a += 0.4) { const x = B.x + Math.cos(a) * r, z = B.z + Math.sin(a) * r; if (sdfWorld(x, z) > 55) { p.x = x; p.z = z; g.world.buildAllNow(x, z); g.rig.snap(p); return 1; } }
        let best = -1e9; for (let r = 7000; r < 20000; r += 500) for (let a = 0; a < 6.28; a += 0.4) best = Math.max(best, sdfWorld(B.x + Math.cos(a) * r, B.z + Math.sin(a) * r));
        return JSON.stringify({ base: [Math.round(B.x), Math.round(B.z)], best: Math.round(best), type: p.type }); })()`);
      ok(away === 1, `no open water 7 km or more from the carrier to try the call from: ${away}`);
      await sleep(500);
      // the carrier you left is on the map only (a pointer on the minimap's rim): the arrow up top stays with the
      // lion you follow, and with nothing followed there's no arrow
      const home = JSON.parse(await page.ev(`(async () => { const g = ${G}, $ = (id) => document.getElementById(id), B = g.carrierDeck.base, L = g.lions, was = L.lead;
        const wait = () => new Promise((r) => setTimeout(r, 700)), arrow = () => ($('lead').classList.contains('hidden') ? null : $('lead-title').textContent);
        L.lead = null; await wait();
        const none = arrow(), l = L.list.find((q) => !q.gold);
        L.follow(L.chartLead(l, 'exact'), true); await wait();
        const lion = arrow(), kept = !!L.lead && L.lead.id === l.id, label = L.lead && L.lead.label;
        L.lead = was;
        return JSON.stringify({ mark: g._markers().some((m) => m.kind === 'carrier' && m.x === B.x && m.z === B.z), none, lion, label, kept }); })()`));
      ok(home.mark && home.none === null && home.kept && home.lion === home.label, `flying the jet, the carrier should be on the map only, the arrow staying with the lion you follow: ${j(home)}`);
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
      await sleep(5500);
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
    await teleport(page, 'lake');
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
    await reset(page);
  }],

  ['under water: murk, a seabed and fish, and the sky back on surfacing', async (page) => {
    const view = () => page.ev(`(() => { const g = ${G}, u = g.underwater; return { under: u.under, floor: u.weed.count + u.rocks.count, fish: u.fish.count, far: g.scene.fog.far, sky: g.atmosphere.sky.visible, water: g.water.mesh.visible }; })()`);
    await teleport(page, 'lake');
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
  // (last: it reloads the page twice, into the practice world and back)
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
      say({ t: 'look', look: { type: 'gondola', paint: {}, fig: false } });
      // the game joins: not without a name (the Worlds panel asks for one), then with one
      await page.ev(`(${G}.mp.setNick(''), ${G}.mp.open(), 1)`);
      await sleep(300);
      ok(!(await page.ev(`${G}.mp.want`)) && (await page.ev(`!document.getElementById('wd-name-note').classList.contains('hidden')`)), 'joined a world with no name');
      await page.ev(`(${G}.ui.closeMenu(), localStorage.removeItem('acqua-lenta-chat-hinted'), ${G}.mp.setNick('Tester'), ${G}.mp.open(), 1)`);
      await page.waitFor(() => page.ev(`${G}.mp.on`), 15000, 'the game to join the world');
      ok(!(await page.ev(`${G}.mp.isHost`)), 'the game opened the world, though the bot was there first');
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
      const fx = JSON.parse(await page.ev(`(() => { const r = [...${G}.mp.others.values()][0], F = r.fx; return JSON.stringify({ flip: r.boat.flip, lights: F.lights.length, siren: !!F.siren, cops: F.cops.length, copVis: F.cops.every((c) => c.b.root.parent === ${G}.scene), copSiren: !!F.copSiren, skier: !!(F.skier && F.skier.mesh.parent), carrier: !!(F.carrier && F.carrier.root.parent) }); })()`));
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
      const own = (on) => page.ev(`(() => { const m = ${G}.subMusic; if (${on}) { m._keep = [m.playing, m.el]; m.playing = true; m.el = m.el || { currentTime: 0 }; } else { [m.playing, m.el] = m._keep; } return 1; })()`);
      await own(true); await sleep(300);
      sg = await song();
      ok(!sg.id && !sg.src, `with your own song playing you should hear only yours: ${j(sg)}`);
      await own(false); await sleep(300);
      ok((await song()).id === 3, 'once your own song stops, the other player\'s should come back');
      // their cinematic scene (each of the three): played here where theirs is, as far in, their boat hidden meanwhile
      const errs0 = page.errors.length;
      for (const [id, at] of [[1, -2], [2, 12], [3, 9]]) {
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
      const out = { line: document.getElementById('tp-fee').textContent, off: cards.filter((b) => b.disabled).length, n: cards.length,
        tags: cards.filter((b) => (b.querySelector('.tp-price') || {}).textContent === '€150').length };
      g.ui.closeMenu(); return JSON.stringify(out); })()`);
    const short = JSON.parse(await menu(100));
    ok(short.n > 10 && short.off === short.n && short.tags === short.n && /€150.*You have €100/.test(short.line), `with €100 every card should be greyed out, priced, the line saying why: ${j(short)}`);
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

  ['the sea fortress: its moored carrier solid with a deck to land on, fighters and helicopters on their tracks, the lion in the harbour, the rocket plane from the berth down the runway and back, V home, searchlights at night', async (page) => {
    await reset(page);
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
    ok(F.berth === 1, `the flight-line berth should be on the maps: ${j(F)}`);
    const st = () => page.ev(`(() => { const g = ${G}, p = g.player, S = g.abilities.special || {}, b = g.fortress.at && g.fortress.at.P.berth, pr = g.abilities.prompt;
      return JSON.stringify({ type: p.type, phase: S.phase, mode: S.mode, runway: !!(S.home && S.home.base && S.home.base.runway), lift: +(p.lift || 0).toFixed(1), kn: Math.round(p.forwardSpeed * 1.944),
        berth: b ? Math.round(Math.hypot(p.x - b.x, p.z - b.z)) : null, prompt: pr && pr.text }); })()`);
    // stopped in the berth: the prompt, and E takes out the rocket plane down the runway
    await page.ev(`(() => { const b = ${G}.fortress.at.P.berth; ${G}.player.place(b.x + 4, b.z, b.h); return 1; })()`);
    await sleep(1500);
    let s = JSON.parse(await st());
    ok(s.prompt === 'Fly the rocket plane', `stopped in the berth, the prompt should offer the rocket plane: ${j(s)}`);
    await page.ev(`(${G}.action('ability'), 1)`);
    await sleep(1500);
    s = JSON.parse(await st());
    ok(s.type === 'rocket' && s.phase === 'roll' && s.lift < 3, `E in the berth should put you in the rocket plane, rolling down the runway: ${j(s)}`);
    await sleep(9000);
    s = JSON.parse(await st());
    ok(s.phase === 'fly' && s.lift > 20, `the rocket plane should be off the runway and climbing: ${j(s)}`);
    // E near the fortress: in to its runway, flown in; set on short final to come down without the long way round
    await page.ev(`(${G}.action('ability'), 1)`);
    await sleep(500);
    s = JSON.parse(await st());
    ok(s.phase === 'land' && s.mode === 'auto' && s.runway, `E within 6 km of the fortress should fly you in to its runway: ${j(s)}`);
    await page.ev(`(() => { const g = ${G}, p = g.player, S = g.abilities.special, T = S.home.base.touch(), d = 700;
      p.place(T.x - Math.sin(T.h) * d, T.z - Math.cos(T.h) * d, T.h); p.vx = Math.sin(T.h) * 90; p.vz = Math.cos(T.h) * 90;
      S.out = false; S.alt = S.home.base.deckY + d * Math.tan(3.5 * Math.PI / 180); return 1; })()`);
    let back = null;
    for (let k = 0; k < 40 && !back; k++) { await sleep(500); const v = JSON.parse(await st()); if (v.type !== 'rocket') back = v; }
    ok(back && back.type === 'dinghy' && back.berth < 3, `down on the runway and stopped, you should be back in your boat at the berth: ${j(back || JSON.parse(await st()))}`);
    // V in the rocket plane: straight back to your boat at the berth
    await sleep(800);
    await page.ev(`(${G}.action('ability'), 1)`);
    await sleep(1500);
    await page.ev(`(${G}.action('cycleBoat'), 1)`);
    await sleep(800);
    s = JSON.parse(await st());
    ok(s.type === 'dinghy' && s.berth < 3, `V in the rocket plane should take you back to your boat at the berth: ${j(s)}`);
    // the garrison is about, the berth marked; and a charted lion can be followed again from the cabinet
    const y = JSON.parse(await page.ev(`(() => { const g = ${G}, A = g.fortress.at, L = g.lions, was = [L.charts, L.lead]; L.charts = { seaFortress: 'exact' }; L.lead = null;
      g._renderCabinet(); const b = document.querySelector('[data-k="follow"]'); if (b) b.click();
      const r = { men: A.guard.men.length, seen: A.guard.body.visible, mark: A.mark.visible, follow: L.lead && L.lead.id }; [L.charts, L.lead] = was; return JSON.stringify(r); })()`));
    ok(y.men > 20 && y.seen && y.mark, `the garrison should be about, and the berth marked: ${j(y)}`);
    ok(y.follow === 'seaFortress', `the cabinet should put you back on the trail of a lion you have a chart to: ${j(y)}`);
    // after dark, inside in a small boat: the watch towers' lights swing on to you, with one call on the radio
    await page.ev(`(() => { const g = ${G}, P = g.fortress.at.P, [x, z] = P.local(-150, P.VQ - 130); g.player.place(x, z, 0); g.clock = 23; window.__said = [];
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

  ['heard in 3D: another player’s engine and siren from the side they’re on, dulled round the back of the houses, gone when they leave', async (page) => {
    await reset(page);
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
          if (s.way.via === 'direct') { if (f > 0.3 && f < 0.95) open.push([x, z, D, Math.sign(S.pan(x, z))]); } else shut.push([x, z, D]);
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

  ['the guided voyage: to the practice world, a step, and home again', async (page) => {
    const home = await page.ev('location.hash');
    await page.ev(`(${G}.tutorial.start(), 1)`);
    await sleep(1500);
    await page.waitFor(() => page.ev(`!!(window.__game && window.__game.started && location.hash === '#e6d5c492')`), 60000, 'the practice world');
    await page.waitFor(() => page.ev(`${G}.tutorial.active && ${G}.tutorial.i === 0`), 10000, 'the first step');
    ok(await page.ev(`${G}.tutorial.inTourWorld`), 'not flagged as the practice world');
    await page.ev(`(document.querySelector('#tutorial [data-t=skip]').click(), 1)`);
    await sleep(400);
    ok((await page.ev(`${G}.tutorial.i`)) === 1, 'skipping a step did not move on');
    await page.ev(`(document.querySelector('#tutorial [data-t=end]').click(), 1)`);
    await sleep(1500);
    await page.waitFor(() => page.ev(`!!(window.__game && window.__game.started && location.hash === '${home}')`), 60000, 'back home');
    await page.waitFor(() => page.ev(`!localStorage.getItem('acqua-lenta-tour')`), 8000, 'the voyage state to be cleared');
  }],
];
