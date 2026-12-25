/** Draws a few frames only for the picture: the software renderer is slow and the processor is shared. */
const snap = async (c, name, ms = 1800) => {
  if (process.env.NOPICS) { await c.sleep(1500); return; }
  // The slow renderer gives four frames where a player has two hundred: bring fades and entrances to their end first.
  await c.state((g) => { const G = g.game; if (!G.interlude.leaving) void G.render.fade(0, 0); if (G.preview.active) for (let i = 0; i < 40; i++) G.preview.update(0.05); window.__f0 = G.shots; g.draw(true); });
  // At least four whole frames and the given time, then the picture stands still while it is taken.
  await c.sleep(Math.min(ms, 1500)); await c.page.waitForFunction(() => window.__eldermere.game.shots >= window.__f0 + 4, null, { timeout: 120000, polling: 250 }).catch(() => c.log('slow picture'));
  await c.state((g) => g.draw(false)); await c.sleep(150); await c.shot(name);
};
const press = (page, t) => page.evaluate((t) => { const b = [...document.querySelectorAll('button')].filter((x) => x.getClientRects().length && t.some((q) => x.textContent.trim().startsWith(q))); const e = b[b.length - 1]; if (e) e.click(); return e ? e.textContent.trim().slice(0, 40) : null; }, t);
module.exports = {
  async title(c) { await c.sleep(9000); await c.shot('title'); },
  /** The way a player goes: new game, creator, name, village, a walk, a wolf. */
  async first(c) {
    const { page, state, log, sleep } = c; await sleep(4000); await c.shot('title');
    log('menu', await press(page, ['Új karakter'])); await sleep(3500); await c.shot('creator_race'); await state((g) => g.draw(false));
    log(await press(page, ['Tovább'])); await sleep(600); await snap(c, 'creator_class'); log(await press(page, ['Tovább'])); await sleep(400); log(await press(page, ['Tovább'])); await sleep(500);
    await page.fill('input[type=text]', 'Alaric'); log(await press(page, ['Indulás']));
    await page.waitForFunction(() => window.__eldermere.session()?.frames > 3, null, { timeout: 90000 }); await sleep(2500); await snap(c, 'arrive', 3500);
    const me = () => state((g) => { const p = g.me(), s = g.session(); return JSON.stringify([p.x, p.y, p.z, p.vx, p.vz, p.hp, p.main, Object.keys(p.prog.quests), s.frames, g.state().time]); });
    log('me', await me()); await page.keyboard.down('KeyW'); await sleep(4000); await page.keyboard.up('KeyW'); log('walked', await me()); await snap(c, 'walk');
    await state((g) => { g.spawn('wolf', 9, 1); }); await sleep(1200); await snap(c, 'wolf');
    await state((g) => g.autopilot((i) => { i.attack = !!i.target && Math.floor(performance.now() / 400) % 2 === 0; })); await sleep(700); await snap(c, 'fight', 900);
    for (let i = 0; i < 12; i++) { await sleep(1500); const r = await state((g) => { const s = g.state(), p = g.me(); return JSON.stringify({ t: s.time.toFixed(1), hp: p.hp, res: Math.round(p.res), m: Object.values(s.monsters).filter((m) => Math.hypot(m.x - p.x, m.z - p.z) < 40).map((m) => [m.def, m.mood, Math.round(m.hp)]), xp: p.prog.xp }); }); log(r); if (JSON.parse(r).xp > 0) break; }
    await snap(c, 'after');
  },
};
const quick = async (c, cls = 'wizard', race = 'human', body = 'm') => { await c.state((g, a) => g.play(...a), [cls, race, 'Proba', body]); await c.page.waitForFunction(() => window.__eldermere.session()?.frames > 3, null, { timeout: 300000 }); };
Object.assign(module.exports, {
  /** One duel in daylight, with pictures of the approach and the blows. */
  async duel(c) {
    const { state, log, sleep } = c, cls = process.env.CLASS || 'wizard', foe = process.env.FOE || 'wolf', L = Number(process.env.LEVEL || 1);
    await quick(c, cls, process.env.RACE || 'human', process.env.BODY || 'm'); await state((g, a) => { g.setTime(a.h); g.setWeather('clear'); g.teleport('caerVael'); if (a.L > 1) g.level(a.L); }, { h: Number(process.env.HOUR || 10), L }); await sleep(3500); await snap(c, `${cls}_stand`, 3500);
    await state((g, a) => g.spawn(a.foe, 9, a.L), { foe, L }); await sleep(900); await snap(c, `${cls}_${foe}_1`, 1200);
    await state((g) => g.autopilot((i) => { const s = g.session(), t = i.target && s.actors.map.get(i.target); if (!t) return; const d = Math.hypot(t.x - s.body.x, t.z - s.body.z), melee = ['warrior', 'rogue', 'cleric'].includes(g.me().classId); i.attack = Math.floor(performance.now() / 350) % 2 === 0; if (melee && d > 2) { i.mx = (t.x - s.body.x) / d; i.mz = (t.z - s.body.z) / d; } }));
    for (let n = 2; n < 7; n++) { await sleep(350); await snap(c, `${cls}_${foe}_${n}`, 700); const r = await state((g) => { const s = g.state(), p = g.me(); return JSON.stringify({ t: s.time.toFixed(1), hp: p.hp, res: Math.round(p.res), m: Object.values(s.monsters).filter((m) => Math.hypot(m.x - p.x, m.z - p.z) < 30).map((m) => [m.def, m.mood, Math.round(m.hp)]), xp: p.prog.xp, f: g.session().frames }); }); log(r); if (JSON.parse(r).xp > 0) break; }
  },
});
Object.assign(module.exports, {
  /** First seconds of a new game in different light. */
  async start(c) {
    const { state, log, sleep } = c; await state((g) => g.draw(false)); await quick(c); await sleep(3000);
    for (const [n, h, w] of [['clear', 23.4, 'clear'], ['fog', 23.4, 'fog'], ['dusk', 20.4, 'clear']]) { await state((g, a) => { g.setTime(a[0]); g.setWeather(a[1]); g.game.world.setTime(a[0]); g.game.world.setWeather(a[1], 0); }, [h, w]); await sleep(900); await snap(c, `start_${n}`, 3000); }
    log(await state((g) => JSON.stringify([g.session().body.x, g.session().body.y, g.session().body.z, g.game.world.markers('').length, [...g.session().actors.npcs.keys()]])));
  },
});
Object.assign(module.exports, {
  /** The staged scenes. ID=ending_bell picks one; AT is a list of seconds for pictures. */
  async scene(c) {
    const { state, log, sleep } = c, ids = (process.env.ID || 'arrival').split(','); await state((g) => g.draw(false)); await quick(c); await sleep(1500);
    for (const id of ids) {
      await state((g, id) => { g.session().cinematic(id); }, id); await sleep(2500);
      for (const at of (process.env.AT || '3,9,16').split(',').map(Number)) { await state((g, at) => { const i = g.game.interlude; let n = 0; while (i.take * 100 + i.t < at && n++ < 4000 && !i.leaving) i.update(0.05); }, at); await sleep(1200); await snap(c, `scene_${id}_${at}`, 2500); }
      log(id, await state((g) => JSON.stringify([g.game.interlude.active, g.game.interlude.take, g.game.interlude.t])));
      await state((g) => g.game.interlude.skip()); await sleep(3500); await snap(c, `scene_${id}_after`, 2500);
    }
  },
});
const FIGHTS = [['rogue', 'halfling', 'f', 'bandit', 5], ['warrior', 'dwarf', 'm', 'golem', 6], ['ranger', 'elf', 'f', 'direwolf', 5], ['cleric', 'human', 'f', 'drowned', 6], ['warlock', 'orc', 'm', 'wraith', 7], ['wizard', 'elf', 'm', 'spider', 9]];
Object.assign(module.exports, {
  /** Every class against another foe, one after the other in one page. ONLY=rogue,cleric limits it. */
  async classes(c) {
    const { state, log, sleep } = c, only = process.env.ONLY?.split(',');
    await state((g) => g.draw(false));
    for (const [cls, race, body, foe, L] of FIGHTS) {
      if (only && !only.includes(cls)) continue;
      await quick(c, cls, race, body); await state((g, a) => { g.setTime(a.h); g.setWeather('clear'); g.teleport(a.p); g.level(a.L); g.godMode?.(true); const s = g.session(); setTimeout(() => { s.body.yaw = a.y; s.cam.snap(a.y); }, 1200); }, { h: Number(process.env.HOUR || 9.5), L, p: process.env.PLACE || 'caerVael', y: Number(process.env.YAW || 3.4) }); await sleep(2500); await state((g) => { g.game.vfx.clear(); const w = g.game.world; for (let i = 0; i < 20; i++) w.update(0.4, g.game.render.camera, g.session().focus); });
      await state((g, a) => g.spawn(a.foe, 7, a.L), { foe, L }); await sleep(700);
      // Fights like a person: looks at the nearest foe, keeps the distance of the class, mixes in its abilities.
      await state((g) => { let n = 0; g.autopilot((i) => { const s = g.session(), b = s.body, L = s.d.link.state, f = Object.values(L.monsters).filter((m) => m.side === 0 && m.mood !== 'dead').map((m) => [Math.hypot(m.x - b.x, m.z - b.z), m]).sort((a, b) => a[0] - b[0])[0]; n++; if (!f || f[0] > 30) return; const [d, m] = f, y = Math.atan2(m.x - b.x, m.z - b.z), melee = ['warrior', 'rogue', 'cleric'].includes(g.me().classId); s.aim.hard = m.id; if (n < 40) s.cam.yaw = y; i.attack = n % 16 < 8; const go = d > (melee ? 2.2 : 8) ? 1 : !melee && d < 4 ? -1 : 0; i.mx = Math.sin(y) * go; i.mz = Math.cos(y) * go; if (n % 60 === 20) i.press.push(['a1', 'a2', 'a3', 'a4'][Math.floor(n / 60) % 4]); }); });
      await c.page.waitForFunction(() => { const s = window.__eldermere.session(); return [...s.actors.map.values()].some((a) => a.view && Math.hypot(a.x - s.body.x, a.z - s.body.z) < 8); }, null, { timeout: 60000 }).catch(() => log('foe has no body'));
      for (let n = 1; n < Number(process.env.PICS || 3) + 1; n++) { await sleep(1400); await snap(c, `c_${cls}_${n}`, 900); }
      log(cls, rss(), await look(c)); log(cls, await state((g) => { const s = g.state(), p = g.me(); return JSON.stringify({ hp: p.hp, res: Math.round(p.res), m: Object.values(s.monsters).filter((m) => Math.hypot(m.x - p.x, m.z - p.z) < 30).map((m) => [m.def, Math.round(m.hp), m.mood]) }); }));
      await state((g) => { g.autopilot(null); return g.quit(); }); await sleep(1200);
    }
  },
});
const info = (c) => c.state((g) => { const p = g.me(), s = g.session(), t = g.state(); return JSON.stringify({ at: [p.x, p.y, p.z].map((v) => +v.toFixed(1)), hp: p.hp, lvl: p.prog.level, gold: p.prog.gold, quests: Object.fromEntries(Object.entries(p.prog.quests).map(([k, q]) => [k, q.state === 'active' ? JSON.stringify(q.progress ?? q.counts ?? q) : q.state])), dlg: p.dialogue && p.dialogue.node, h: +t.hours.toFixed(2), frames: s.frames }); });
/** Walks with the intent of the stick, as a person would with W and the mouse. */
const walkTo = async (c, x, z, r = 2, ms = 60000) => { await c.state((g, a) => { window.__there = false; let best = 1e9, at = 0; g.autopilot((i) => { const s = g.session(), b = s.body, dx = a.x - b.x, dz = a.z - b.z, d = Math.hypot(dx, dz), now = performance.now(); if (d < a.r) { window.__there = true; return; } if (d < best - 0.3) { best = d; at = now; } const y = Math.atan2(dx, dz) + (now - at > 1500 ? (Math.floor((now - at) / 1800) % 2 ? 1.2 : -1.2) : 0); s.cam.yaw = Math.atan2(dx, dz); i.mx = Math.sin(y); i.mz = Math.cos(y); i.sprint = d > 7; }); }, { x, z, r }); await c.page.waitForFunction(() => window.__there, null, { timeout: ms }).catch(() => c.log('did not arrive', x, z)); await c.state((g) => g.autopilot(null)); };
Object.assign(module.exports, {
  /** The way of a new player, with the real buttons and keys: title, creator, arrival, Tobin, first step, first fight, save, reload, continue. */
  async release(c) {
    const { page, state, log, sleep } = c, S = process.env.TAG || 'rel';
    await sleep(3000); await snap(c, `${S}_1_title`, 2500); await state((g) => g.draw(true)); log('new', await press(page, ['Új karakter'])); await sleep(4000); await snap(c, `${S}_2_creator`, 2500);
    await state((g) => g.draw(false));
    for (let i = 0; i < 4; i++) { const r = await press(page, ['Tovább']); if (!r) break; await sleep(700); }
    await page.fill('input[type=text]', 'Alaric'); log('go', await press(page, ['Indulás'])); await page.waitForFunction(() => window.__eldermere.session()?.frames > 0, null, { timeout: 90000 }); log('in the world', c.megabytes());
    await page.waitForFunction(() => window.__eldermere.game.interlude.ready, null, { timeout: 20000 }); await sleep(3500); await snap(c, `${S}_3_arrival`, 2500); await page.keyboard.press('Space'); await page.waitForFunction(() => !window.__eldermere.game.interlude.active, null, { timeout: 60000 }); await sleep(1500); await snap(c, `${S}_4_pier`, 3500); log(await info(c));
    const npc = await state((g) => { const n = g.session().actors.npcs.get('tobin'); return n && [n.x, n.z]; }); log('tobin', JSON.stringify(npc)); await walkTo(c, npc[0], npc[1], 2.2); await sleep(500); await snap(c, `${S}_5_prompt`, 1500); await page.keyboard.press('KeyE'); await sleep(1200); await snap(c, `${S}_6_dialogue`, 2500); log(await info(c));
    for (let i = 0; i < 14; i++) { const r = await page.evaluate(() => { const b = [...document.querySelectorAll('.dialogue button, [class*=dialog] button')].filter((x) => x.getClientRects().length); if (!b.length) return null; const e = b[0]; e.click(); return e.textContent.trim().slice(0, 90); }); if (!r) break; log('says', r); await sleep(900); }
    log(await info(c));
    // The sound leads to the shore, and the first fight of the story waits there. Real clicks, real keys; only the look of the mouse is set.
    const goal = await state((g) => { const p = g.pins().find((k) => k.kind === 'quest'); return p && [p.x, p.z]; }); log('next goal', JSON.stringify(goal)); if (goal) await walkTo(c, goal[0], goal[1], 6, 90000); await sleep(2500); await snap(c, `${S}_7_shore`, 900); log(await info(c)); await page.mouse.move(400, 220);
    const foes = () => state((g) => { const s = g.session(); return Object.values(g.state().monsters).filter((m) => m.side === 0 && m.mood !== 'dead' && Math.hypot(m.x - s.body.x, m.z - s.body.z) < 30).map((m) => [m.def, Math.round(m.hp), Math.round(Math.hypot(m.x - s.body.x, m.z - s.body.z))].join(' ')).join(', '); });
    for (let i = 0; i < 70; i++) {
      await state((g) => { const s = g.session(), l = Object.values(g.state().monsters).filter((m) => m.side === 0 && m.mood !== 'dead').map((m) => [Math.hypot(m.x - s.body.x, m.z - s.body.z), m]).sort((a, b) => a[0] - b[0])[0]; if (l && l[0] < 30) { s.cam.yaw = Math.atan2(l[1].x - s.body.x, l[1].z - s.body.z); s.aim.hard = l[1].id; } });
      await page.mouse.down(); await sleep(230); await page.mouse.up(); await sleep(180); if (i % 14 === 9) await page.keyboard.press('Digit1'); if (i === 4 || i === 16) await snap(c, `${S}_8_fight_${i}`, 500);
      if (i % 8 === 7) { const f = await foes(); log('foes', f, await state((g) => g.me().hp)); if (!f && i > 20) break; }
    }
    log(await info(c)); const before = await state((g) => { const p = g.me(); return [p.x, p.z, p.prog.xp, JSON.stringify(p.prog.quests)]; });
    // save happens on leaving the page; come back and continue
    await page.reload({ waitUntil: 'commit' }); await page.waitForFunction(() => document.documentElement.dataset.ready === 'true', null, { timeout: 280000 }); await sleep(2500); await snap(c, `${S}_9_title_again`); await state((g) => g.draw(false)); log('continue', await press(page, ['Folytatás'])); await page.waitForFunction(() => window.__eldermere.session()?.frames > 3, null, { timeout: 90000 }); await sleep(2500); await snap(c, `${S}_10_continued`, 2500);
    const after = await state((g) => { const p = g.me(); return [p.x, p.z, p.prog.xp, JSON.stringify(p.prog.quests)]; }); log('same after reload', JSON.stringify([before, after].map((q) => q.slice(0, 3))), before[3] === after[3], c.megabytes());
  },
  /** The main story by the guide, at SPEED steps per frame, with god mode unless MORTAL is set. */
  async story(c) {
    const { page, state, log, sleep } = c; await state((g) => g.draw(false)); await quick(c, process.env.CLASS || 'wizard'); await sleep(1500);
    // FROM=m6 finishes everything before that quest by decree.
    if (process.env.FROM) for (let i = 0; i < 80; i++) { const on = await state((g, q) => { const p = g.me().prog.quests[q]; if (p) return true; g.completeStep(); return false; }, process.env.FROM); if (on) break; await sleep(120); }
    await state(async (g, a) => { if (!a.m) g.godMode(true); await g.guide(); g.speed(a.v); if (a.l) g.level(a.l); }, { v: Number(process.env.SPEED || 6), m: process.env.MORTAL, l: Number(process.env.LEVEL || 0) });
    let told = 0;
    let seen = 0, helped = 0; const t0 = Date.now();
    while (Date.now() - t0 < Number(process.env.LIMIT || 840) * 1000) {
      await sleep(5000); const r = await state((g) => { const q = window.__guide; if (g.game.interlude.active) g.game.interlude.skip(); const p = g.me(); return { log: q.log, helped: q.helped, stuck: q.stuck, done: q.finished, at: p && [p.x, p.y, p.z].map((v) => Math.round(v)).join(), lvl: p?.prog.level, deaths: q.deaths, low: JSON.stringify(q.low), god: p?.mem.god, now: g.session()?.d.link.now | 0, more: JSON.stringify([g.game.screen, g.game.panel, g.game.interlude.active, g.game.interlude.ready, g.game.interlude.leaving, p?.life, !!p?.mem.away, g.session()?.d.link.paused, p?.dialogue?.node, q.objective, document.hidden]) }; });
      for (; seen < r.log.length; seen++) { log(r.log[seen], r.at, 'L' + r.lvl); if (process.env.PICS) await snap(c, `st_${r.log[seen].split(' ')[1]}`, 1200); }
      for (; helped < r.helped.length; helped++) log('HELPED', r.helped[helped]);
      if (Date.now() - told > 30000) { told = Date.now(); log('..', r.at, 'at', r.now, 's', 'deaths', r.deaths, r.more); }
      if (r.stuck || r.done) { log(r.stuck ? `STUCK ${r.stuck}` : 'STORY FINISHED', r.now, 's of game time, deaths', r.deaths, 'god', r.god, 'lowest life', r.low); break; }
    }
    await state((g) => g.speed(1)); await sleep(4000); await snap(c, 'story_end', 2500); log(await info(c));
  },
});
Object.assign(module.exports, {
  /** What of the page's memory belongs to whom: enter the world, then let go of one owner after the other. */
  async mem(c) {
    const { state, log, sleep } = c; await state((g) => g.draw(false)); await sleep(1500);
    const now = async (n) => { await state(() => { for (let i = 0; i < 3; i++) globalThis.gc?.(); }); await sleep(1500); log(n, rss(), await state((g) => { const G = g.game, a = G.audio.stats(), M = (x) => Math.round(x / 1048576); let ab = 0; const seen = new Set(); const add = (v) => { const b = v?.buffer; if (b && !seen.has(b)) { seen.add(b); ab += b.byteLength; } }; G.render.scene.traverse((o) => { const q = o.geometry; if (q) { add(q.index?.array); for (const t of Object.values(q.attributes)) add((t.data || t).array); for (const l of Object.values(q.morphAttributes || {})) for (const t of l) add(t.array); } add(o.instanceMatrix?.array); add(o.instanceColor?.array); }); return JSON.stringify({ heap: M(performance.memory.usedJSHeapSize), sceneBuffers: M(ab), audioMB: Math.round(a.decodedMB), audio: [a.state, a.music, a.track, a.decks, a.beds], wasm: G.physics.wasmMB?.() }); })); };
    await now('title'); await quick(c); await now('in 1'); await sleep(12000); await now('in 2'); await sleep(15000); await now('in 3');
    await state((g) => { g.game.audio.dispose(); }); await sleep(4000); await now('no audio'); await state((g) => g.quit()); await sleep(16000); await now('menu');
  },
});
const look = (c) => c.state((g) => { globalThis.gc?.(); const G = g.game, R = G.render, s = g.session(), i = R.renderer.info; let n = 0, sk = 0; R.scene.traverse((o) => { n++; if (o.isSkinnedMesh) sk++; }); const M = (x) => Math.round(x / 1048576), st = s?.d.link.state; return JSON.stringify({ heap: M(performance.memory.usedJSHeapSize), geo: i.memory.geometries, tex: i.memory.textures, prog: i.programs?.length, nodes: n, skinned: sk, npcs: s?.actors.npcs.size, bodies: s?.actors.map.size, mon: st && Object.keys(st.monsters).length, casts: st && Object.keys(st.casts ?? {}).length, zones: st && Object.keys(st.zones).length, rapier: G.physics.world ? [G.physics.world.colliders.len(), G.physics.world.bodies.len()] : 0, frames: s?.frames, shots: G.shots, draw: [i.render.calls, +(i.render.triangles / 1e6).toFixed(2)], dom: document.getElementsByTagName('*').length }); });
/** Resident memory of the browser processes of this run in MB: page, graphics, everything. */
const rss = () => { const o = require('child_process').execSync('ps -eo pid,ppid,rss,args --no-headers').toString().split('\n').map((l) => l.trim().split(/\s+/)).filter((l) => l.length > 3), kids = new Set([String(process.pid)]); for (let i = 0; i < 6; i++) for (const l of o) if (kids.has(l[1])) kids.add(l[0]); const sum = (f) => Math.round(o.filter((l) => kids.has(l[0]) && l.slice(3).join(' ').includes(f)).reduce((a, l) => a + Number(l[2]), 0) / 1024); return `page ${sum('--type=renderer')} gpu ${sum('--type=gpu-process')}`; };
Object.assign(module.exports, {
  /** Memory over time in the village. DRAW=0 leaves the picture out; MOVE=1 walks between two places so that bodies come and go. */
  async leak(c) {
    const { state, log, sleep } = c, draw = process.env.DRAW !== '0'; await state((g) => g.draw(false)); log('title', rss()); await sleep(1500);
    log('title', await look(c)); await quick(c, process.env.CLASS || 'wizard'); await state((g) => { g.setTime(10); g.setWeather('clear'); g.teleport('mereford'); }); await sleep(3000); log('there', rss(), await look(c)); await state((g, d) => g.draw(d), draw);
    const cls = ['rogue', 'warrior', 'ranger', 'cleric', 'warlock', 'wizard'], race = ['elf', 'dwarf', 'orc', 'halfling', 'human'];
    for (let i = 0; i < Number(process.env.N || 12); i++) { if (process.env.CYCLE && i % 3 === 2) { await state((g) => { g.autopilot(null); g.draw(false); return g.quit(); }); await sleep(1500); log('menu', rss(), await look(c)); await quick(c, cls[(i / 3 | 0) % 6], race[(i / 3 | 0) % 5]); await state((g, d) => { g.setTime(10); g.teleport('mereford'); g.draw(d); }, draw); } await sleep(10000); if (process.env.MOVE) await state((g, i) => { g.teleport(i % 2 ? 'mereford' : 'caerVael'); }, i); if (process.env.FIGHT) await state((g) => { g.godMode(true); g.spawn('bandit', 5, 1, 3); g.autopilot((q) => { q.attack = Math.floor(performance.now() / 260) % 2 === 0; }); }); log(i, rss(), await look(c)); }
  },
});
Object.assign(module.exports, {
  /** Walks the whole world and names every place that cannot be reached. */
  async flood(c) { await c.state((g) => g.draw(false)); for (const from of ['start', 'crypt_in']) { const r = await c.state((g, f) => g.flood(f), from); c.log(from, r.cells, 'steps,', r.missing.length, 'out of reach'); for (const m of r.missing) c.log('  ', m); }
    // With the seals still missing nobody may get into the castle.
    await c.state((g) => { g.game.physics.gate('castle_gate', true); g.game.physics.gate('castle_postern', true); }); const r = await c.state((g) => g.flood('start')); c.log('gates shut', r.cells, 'steps,', r.missing.length, 'out of reach'); for (const m of r.missing) c.log('  ', m); },
});
Object.assign(module.exports, {
  /** One picture of every creature in front of the player, three to a picture. */
  async bestiary(c) {
    const { state, log, sleep } = c; await state((g) => g.draw(false)); await quick(c, process.env.CLASS || 'ranger', 'elf', 'f'); await state((g, h) => { g.setTime(h); g.setWeather('clear'); g.teleport('caerVael'); g.godMode(true); }, Number(process.env.HOUR || 9.5)); await sleep(2500); await state((g, y) => { const s = g.session(); s.body.yaw = y; s.cam.snap(y); }, Number(process.env.YAW || 3.4)); await sleep(600);
    const sets = process.env.SET ? [process.env.SET.split(',')] : [['wolf', 'direwolf', 'spider'], ['bandit', 'maren', 'banditArcher'], ['drowned', 'drownedKnight', 'wraith'], ['golem', 'drownedKing']];
    for (const l of sets) {
      await state((g, l) => { g.session().aim.hard = null; l.forEach((id, i) => g.send({ t: 'debug', id: g.me().id, op: 'spawn', a: id, b: 5 + (i % 2), c: 3, n: 1 })); }, l); await sleep(400);
      // Side by side, looking at the player, not yet at each other's throat.
      await state((g) => { const s = g.session(), L = s.d.link.state, b = s.body, m = Object.values(L.monsters).filter((q) => Math.hypot(q.x - b.x, q.z - b.z) < 9), y = s.cam.yaw; m.forEach((q, i) => { const a = y + 0.28 - i * 0.36, r = 5.5; q.x = b.x + Math.sin(a) * r; q.z = b.z + Math.cos(a) * r; q.yaw = a + Math.PI; q.mind.flags = q.mind.flags || {}; q.statuses.push({ id: 'stun', until: 1e9, at: 0, src: '', stacks: 1, power: 0, next: 1e9 }); }); });
      await c.page.waitForFunction((n) => { const s = window.__eldermere.session(); return [...s.actors.map.values()].filter((a) => a.view && Math.hypot(a.x - s.body.x, a.z - s.body.z) < 9).length >= n; }, l.length, { timeout: 90000 }).catch(() => log('bodies missing')); await sleep(800); const where = () => state((g) => { const s = g.session(), cam = g.game.render.camera; return JSON.stringify([[s.body.x, s.body.y, s.body.z, s.cam.yaw].map((v) => +v.toFixed(1)), [...s.actors.map.values()].map((a) => { const v = a.view, p = v && v.root.position.clone().project(cam); let shown = 0, all = 0; v?.root.traverse((o) => { if (o.isMesh) { all++; if (o.visible) shown++; } }); return [a.def, a.x.toFixed(1), a.y.toFixed(1), a.z.toFixed(1), v ? `${v.root.visible ? 'on' : 'off'} ${shown}/${all} ndc ${p.x.toFixed(2)},${p.y.toFixed(2)},${p.z.toFixed(3)}` : 'no body', s.d.link.state.monsters[a.id]?.mood].join(' '); })]); }); log('before', await where()); await snap(c, `b_${l[0]}`, 1500); log('after', await where()); log(l.join(), await look(c)); await state((g) => g.clear()); await sleep(400);
    }
  },
});
Object.assign(module.exports, {
  /** The creator with every race and class on the pedestal. */
  async creator(c) {
    const { page, state, log, sleep } = c; await state((g) => g.draw(false)); await sleep(3000); await press(page, ['Új karakter']);
    const shown = async (n) => { const t = Date.now(); await page.waitForFunction(() => window.__eldermere.game.shown, null, { timeout: 60000 }).catch(() => log('no body')); await sleep(800); log(n, Date.now() - t, 'ms'); await snap(c, n, 1500); };
    await shown('cr_human'); const list = (process.env.SET || 'Elf,Törpe,Félszerzet,Ork').split(','); for (const r of list) { log(await press(page, [r])); await sleep(3500); await shown(`cr_${r}`); }
    await press(page, ['Tovább']); await sleep(700); for (const k of (process.env.CLS || 'Zsivány,Harcos').split(',')) { log(await press(page, [k])); await sleep(3500); await shown(`cr_${k}`); }
  },
});
Object.assign(module.exports, {
  /** The Drowned King in his hall: entry, blows, second and third phase. */
  async king(c) {
    const { page, state, log, sleep } = c; await state((g) => g.draw(false)); await quick(c, process.env.CLASS || 'warrior', process.env.RACE || 'human', 'm');
    for (let i = 0; i < 90; i++) { const on = await state((g) => { if (g.me().prog.quests.m8) return true; g.completeStep(); return false; }); if (on) break; await sleep(100); }
    await state(async (g) => { g.level(10); g.godMode(true); await g.guide(); g.speed(6); }); await page.waitForFunction(() => Object.values(window.__eldermere.session().d.link.state.monsters).some((m) => m.def === 'drownedKing' && m.target), null, { timeout: 120000 }).catch(() => log('no king')); await state((g) => { g.speed(1); });
    const st = () => state((g) => { const m = Object.values(g.state().monsters).find((q) => q.def === 'drownedKing'), s = g.session(); return m && [m.phase, Math.round(m.hp), m.act && m.act.id, Math.hypot(m.x - s.body.x, m.z - s.body.z).toFixed(1), 'me', s.body.x | 0, s.body.y | 0, s.body.z | 0, 'king', m.x | 0, m.y | 0, m.z | 0, m.mood, m.target].join(' '); });
    page.on('console', (m) => { if (m.text().startsWith('[place]')) log(m.text().slice(0, 700)); }); await state((g) => { const s = g.session(); for (const [o, k] of [[s, 'applyPlace'], [s.body, 'blink'], [s.body, 'place']]) { const f = o[k].bind(o); o[k] = (...a) => { console.info('[place]', k, a.map((v) => typeof v === 'number' ? +v.toFixed(1) : v).join(','), 'from', s.body.x.toFixed(1), s.body.y.toFixed(1), s.body.z.toFixed(1), s.p.life, new Error().stack.split('\n').slice(2, 7).map((l) => l.trim().split(' ')[1]).join('<')); return f(...a); }; } });
    // Duel without his court: stands before him, looks at him, strikes when he is near.
    await state((g) => { window.__guide.stop(); g.autopilot((i) => { const s = g.session(), b = s.body, L = s.d.link.state, m = Object.values(L.monsters).find((q) => q.def === 'drownedKing'); if (!m) return; const d = Math.hypot(m.x - b.x, m.z - b.z), y = Math.atan2(m.x - b.x, m.z - b.z); s.aim.hard = m.id; s.cam.yaw = y; i.attack = d < 5 && s.frames % 16 < 8; if (d > 4) { i.mx = Math.sin(y); i.mz = Math.cos(y); i.sprint = d > 9; } }); });
    const path = async (sec) => { for (let i = 0; i < sec; i++) { await sleep(1000); if (i % 3 === 0) log(await st()); } };
    await path(12); await snap(c, 'king_1', 700); await path(3); await snap(c, 'king_2', 700);
    for (const part of [0.6, 0.28]) { await state((g, k) => { const m = Object.values(g.session().d.link.state.monsters).find((q) => q.def === 'drownedKing'); m.hp = Math.min(m.hp, m.hpMax * k); }, part); await path(9); for (const n of [1, 2]) { await path(2); await snap(c, `king_p${part}_${n}`, 700); } }
  },
});
Object.assign(module.exports, {
  /** Every panel with the data of a running game: bag, skills, journal, map, shop, death, characters. */
  async panels(c) {
    const { page, state, log, sleep } = c; await state((g) => g.draw(false)); await quick(c, process.env.CLASS || 'ranger', 'elf', 'f'); await state((g) => { g.setTime(11); g.setWeather('clear'); g.level(6); g.gold(400); for (const i of ['*weapon', '*chest', '*ring', '*amulet', '*head', '*feet']) g.send({ t: 'debug', id: g.me().id, op: 'item', a: i, b: 2, n: 1 }); g.completeStep(); g.completeStep(); g.teleport('mereford'); }); await sleep(3000); await state((g) => g.game.vfx.clear());
    for (const [k, n] of [['KeyI', 'bag'], ['KeyK', 'skills'], ['KeyJ', 'journal'], ['KeyM', 'map']]) { await page.keyboard.press(k); await sleep(900); log(n, await state((g) => g.game.panel)); await snap(c, `p_${n}`, 600); await page.keyboard.press('Escape'); await sleep(700); }
    await state((g) => { const n = g.session().actors; g.send({ t: 'debug', id: g.me().id, op: 'teleport', a: 'npc_pipkin' }); }); await sleep(1800); await page.keyboard.press('KeyE'); await sleep(1200); await snap(c, 'p_talk', 900);
    for (let i = 0; i < 6; i++) { const r = await page.evaluate(() => { const b = [...document.querySelectorAll('.dialogue button, [class*=dialog] button')].filter((x) => x.getClientRects().length), e = b.find((x) => /[Áá]ru|bolt|vásár|nálad|ware|kínál/i.test(x.textContent)) || b[0]; if (!e) return null; e.click(); return e.textContent.trim().slice(0, 60); }); log('says', r); await sleep(900); if ((await state((g) => g.game.panel)) === 'shop' || !r) break; }
    await snap(c, 'p_shop', 600); log('shop', await state((g) => g.game.panel)); await page.keyboard.press('Escape'); await sleep(800);
    await state((g) => { g.setTime(23.5); g.send({ t: 'debug', id: g.me().id, op: 'god', a: 0 }); g.send({ t: 'debug', id: g.me().id, op: 'spawn', a: 'drownedKnight', b: 3, c: 12, n: 2 }); }); await page.waitForFunction(() => window.__eldermere.me().life !== 'alive', null, { timeout: 60000 }).catch(() => log('survived')); await sleep(3500); await snap(c, 'p_death', 900); log('death', await state((g) => g.game.panel)); await press(page, ['Feléb', 'Felkel']); await sleep(5000); log('after', await state((g) => g.me().life));
    await state((g) => g.quit()); await sleep(1500); await press(page, ['Karakterek']); await sleep(2500); await snap(c, 'p_characters', 900);
  },
});
Object.assign(module.exports, {
  /** Bytes sent to the graphics card per frame, by call and caller. */
  async uploads(c) {
    const { state, log, sleep } = c; await state((g) => g.draw(false)); await quick(c); await state((g, p) => { g.setTime(10); g.teleport(p); }, process.env.PLACE || 'mereford'); await sleep(5000);
    await snap(c, 'up_warm', 500);
    await state((g) => {
      const gl = g.game.render.renderer.getContext(), U = (window.__up = { by: {}, n: 0 }); const size = (a) => { let n = 0; for (const x of a) if (x && x.byteLength) n = x.byteLength; else if (typeof x === 'object' && x && x.width) n = x.width * x.height * 4; return n; };
      for (const f of ['bufferData', 'bufferSubData', 'texImage2D', 'texSubImage2D', 'texSubImage3D', 'texImage3D', 'uniform1fv', 'uniform2fv', 'uniform3fv', 'uniform4fv', 'uniformMatrix4fv']) { const o = gl[f].bind(gl); gl[f] = (...a) => { let b = size(a); if (f === 'bufferSubData' && a.length === 5) b = a[4] * a[2].BYTES_PER_ELEMENT; const who = b > 20000 ? (new Error().stack.split('\n').slice(2, 12).map((l) => l.trim().split(' ')[1]).filter((x) => x && x.length > 2).slice(0, 7).join('<')) : ''; const k = `${f} ${who}`; const e = (U.by[k] = U.by[k] || [0, 0]); e[0]++; e[1] += b; return o(...a); }; }
    });
    const f0 = await state((g) => { const n = g.game.shots; g.draw(true); return n; }); await c.page.waitForFunction((n) => window.__eldermere.game.shots >= n + 3, f0, { timeout: 200000, polling: 500 }).catch(() => log('slow')); const r = await state((g, f0) => { g.draw(false); const n = g.game.shots - f0; return { n, l: Object.entries(window.__up.by).sort((a, b) => b[1][1] - a[1][1]).slice(0, 14).map(([k, v]) => `${(v[1] / n / 1024).toFixed(0)} KB in ${(v[0] / n).toFixed(1)} ${k}`) }; }, f0);
    log('frames', r.n); for (const l of r.l) log(l); log(rss());
  },
});
/** Memory of the page process by allocator (Chrome's own memory-infra dump). */
const allocators = async (page) => {
  const s = await page.context().browser().newBrowserCDPSession(), ev = []; s.on('Tracing.dataCollected', (e) => ev.push(...e.value));
  await s.send('Tracing.start', { transferMode: 'ReportEvents', traceConfig: { includedCategories: ['disabled-by-default-memory-infra'], excludedCategories: ['*'], memoryDumpConfig: { triggers: [] } } });
  await s.send('Tracing.requestMemoryDump', { deterministic: true, levelOfDetail: 'detailed' }).catch((e) => console.log(String(e).slice(0, 200)));
  const done = new Promise((ok) => s.once('Tracing.tracingComplete', ok)); await s.send('Tracing.end'); await done; await s.detach(); const out = [];
  for (const e of ev) { const A = e.args?.dumps?.allocators; if (!A) continue; const L = Object.entries(A).map(([k, v]) => [k, parseInt(v.attrs?.size?.value ?? '0', 16) / 1048576]).filter(([k, v]) => v > 6 && k.split('/').length <= 3).sort((a, b) => b[1] - a[1]); if (L.length) out.push(`pid ${e.pid}: ` + L.slice(0, 26).map(([k, v]) => `${k.replace(/0x[0-9a-f]+/, '')} ${v.toFixed(0)}`).join(', ')); }
  return out;
};
Object.assign(module.exports, {
  /** Page memory by allocator: title, in the world without picture, with picture. */
  async trace(c) {
    const { page, state, log, sleep } = c, show = async (n) => { log(n, rss()); for (const l of await allocators(page)) log('  ', l); }; await state((g) => g.draw(false)); await sleep(3000); await show('title');
    await quick(c); await state((g, p) => { g.setTime(10); g.teleport(p); }, process.env.PLACE || 'mereford'); await sleep(15000); await show('in, no picture'); await state((g) => { window.__f0 = g.game.shots; g.draw(true); });
    for (let i = 0; i < Number(process.env.N || 3); i++) { await sleep(30000); log('frames', await state((g) => g.game.shots - window.__f0)); await show(`picture ${i}`); }
  },
});
/** Anonymous memory of the largest page process of this run, by address range (heap cage, allocator pool, others), and its largest pieces. */
const ranges = () => {
  const o = require('child_process').execSync('ps -eo pid,ppid,rss,args --no-headers').toString().split('\n').map((l) => l.trim().split(/\s+/)).filter((l) => l.length > 3), kids = new Set([String(process.pid)]); for (let i = 0; i < 6; i++) for (const l of o) if (kids.has(l[1])) kids.add(l[0]);
  const me = o.filter((l) => kids.has(l[0]) && l.join(' ').includes('--type=renderer')).sort((a, b) => b[2] - a[2])[0]; if (!me) return ''; const by = {}, big = []; let c = null;
  try { for (const l of require('fs').readFileSync(`/proc/${me[0]}/smaps`, 'utf8').split('\n')) { const m = l.match(/^([0-9a-f]+)-([0-9a-f]+) (\S+) \S+ \S+ \d+\s*(.*)$/); if (m) { c = m; continue; } if (l.startsWith('Rss:') && !c[4]) { const mb = +l.split(/\s+/)[1] / 1024, k = c[1].length > 8 ? c[1].slice(0, -9) : '0'; by[k] = (by[k] || 0) + mb; if (mb > 12) big.push([mb, parseInt(c[2], 16) - parseInt(c[1], 16)]); } } } catch { return ''; }
  return `rss ${Math.round(me[2] / 1024)} | ` + Object.entries(by).sort((a, b) => b[1] - a[1]).slice(0, 6).map(([k, v]) => `${k}: ${v.toFixed(0)}`).join(', ') + ' | big ' + big.sort((a, b) => b[0] - a[0]).slice(0, 8).map(([a, b]) => `${a.toFixed(0)}/${(b / 1048576).toFixed(0)}`).join(' ');
};
Object.assign(module.exports, {
  /** Growth over time. OFF=ui,npcs,vfx,world,render,session leaves parts out. */
  async grow(c) {
    const { page, state, log, sleep } = c, off = (process.env.OFF || '').split(','); const wasm = () => page.evaluate(() => { const c = window.__eldermere.game.physics.world.colliders.len(); return `wasm ${(window.__wasm?.buffer.byteLength / 1048576).toFixed(0)} MB, ${c} colliders`; }); let max = 0; const clock = setInterval(() => { const r = ranges(), m = +(r.match(/rss (\d+)/) || [0, 0])[1]; if (Math.abs(m - max) > 60) { max = m; log('   *', r); } }, 2500); clock.unref();
    await page.evaluate(() => { const o = window.__eldermere.game, f = o.factory; for (const k of ['createNpc', 'createMonster', 'createPlayer']) { const g = f[k].bind(f); f[k] = async (...a) => { console.info(`[body] ${k} ${typeof a[0] === 'string' ? a[0] : ''} asked`); const v = await g(...a); console.info(`[body] ${k} ${typeof a[0] === 'string' ? a[0] : ''} there`); return v; }; } }); page.on('console', (m) => { if (m.text().startsWith('[body]')) log(m.text()); });
    if (off.includes('early')) await page.evaluate(() => { const f = window.__eldermere.game.factory; f.createNpc = f.createMonster = () => new Promise(() => {}); });
    await state((g) => g.draw(false)); await sleep(3000); log('title', ranges(), await wasm()); await state((g) => { const P = g.game.physics, l = P.api.colliders(); let tri = 0, v = 0; for (const c of l) if (c.kind === 'trimesh') { tri++; v += c.indices.length / 3; } return `${l.length} shapes, ${tri} meshes, ${v} triangles, same list ${P.known === l}`; }).then(log); await quick(c); await state((g, p) => { g.setTime(10); g.teleport(p); }, process.env.PLACE || 'mereford'); const alloc = async () => { for (const l of await allocators(page)) if (l.includes('array_buffer')) log('   alloc', l.replace(/partition_alloc\/partitions\//g, 'pa:').replace(/[a-z_/]*allocated_objects[^,]*, /g, '')); }; for (let i = 0; i < 4; i++) { await sleep(5000); log('in', ranges()); await alloc(); }
    await state((g, off) => { const s = g.session(), G = g.game; if (off.includes('npcs')) s.actors.update = () => undefined; if (off.includes('vfx')) G.vfx.update = () => undefined; if (off.includes('world')) G.world.update = () => undefined; if (off.includes('ui')) document.querySelector('#app').remove(); if (off.includes('shadow')) G.render.renderer.shadowMap.autoUpdate = false; g.draw(!off.includes('render')); window.__f0 = G.shots; }, off);
    for (let i = 0; i < Number(process.env.N || 8); i++) { await sleep(15000); log(await state((g) => [g.game.shots - window.__f0, g.session().frames, Math.round(performance.memory.usedJSHeapSize / 1048576)].join(' ')), ranges()); if (i % 2 === 1) await alloc(); }
  },
});
Object.assign(module.exports, {
  /** What the page does while its memory jumps: a processor profile laid beside the memory of the process. Needs a build without minify. */
  async jump(c) {
    const { page, state, log, sleep } = c; await state((g) => g.draw(false)); await sleep(3000); const cdp = await page.context().newCDPSession(page), mem = []; await cdp.send('Profiler.enable'); await cdp.send('Profiler.setSamplingInterval', { interval: 5000 });
    const clock = setInterval(() => mem.push([Date.now(), +(ranges().match(/rss (\d+)/) || [0, 0])[1]]), 400); clock.unref(); const T = Date.now(); await cdp.send('Profiler.start'); await quick(c); await sleep(Number(process.env.WAIT || 20000)); const { profile } = await cdp.send('Profiler.stop'); clearInterval(clock);
    const node = new Map(profile.nodes.map((n) => [n.id, n])), up = new Map(); for (const n of profile.nodes) for (const k of n.children || []) up.set(k, n.id); const name = (id) => { const l = []; for (let i = id; i; i = up.get(i)) { const f = node.get(i).callFrame; if (f.functionName && !/^\((root|program|idle)\)$/.test(f.functionName)) l.push(f.functionName); } return l; };
    let t = 0; const at = profile.samples.map((id, i) => [(t += profile.timeDeltas[i]) / 1000, id]); log('profile', profile.samples.length, 'samples', Math.round(t / 1e6), 's');
    let was = mem[0]; for (const m of mem) { if (m[1] - was[1] < 60) { if (m[1] < was[1]) was = m; continue; } const a = was[0] - T, b = m[0] - T, by = {}; for (const [ms, id] of at) if (ms > a && ms < b) { const k = name(id).slice(0, 14).join(' < '); by[k] = (by[k] || 0) + 1; } log(`+${m[1] - was[1]} MB to ${m[1]} between ${(a / 1000).toFixed(1)} and ${(b / 1000).toFixed(1)} s`); for (const [k, n] of Object.entries(by).sort((x, y) => y[1] - x[1]).slice(0, 4)) log('     ', n, k.slice(0, 420)); was = m; }
  },
});
Object.assign(module.exports, {
  /** Does the game sound? A real click unlocks the audio; then the numbers of the mixer in quiet, in a fight, at the king. */
  async sound(c) {
    const { page, state, log, sleep } = c; await state((g) => g.draw(false)); await page.mouse.click(400, 40); await sleep(4000); const now = async (n) => log(n, await state((g) => { const a = g.game.audio.stats(); return JSON.stringify({ state: a.state, music: a.music, track: a.track, level: +a.musicLevel.toFixed(3), voices: a.voices, loops: a.loops, playing: [...new Set(a.playing)].slice(0, 12), beds: a.beds, mb: Math.round(a.decodedMB) }); }));
    await now('title'); await quick(c); await sleep(9000); await now('pier'); await state((g) => { g.setTime(10); g.teleport('whisperwood'); g.godMode(true); g.spawn('wolf', 6, 1, 3); g.autopilot((i) => { const s = g.session(), f = Object.values(s.d.link.state.monsters).filter((m) => m.side === 0 && m.mood !== 'dead').map((m) => [Math.hypot(m.x - s.body.x, m.z - s.body.z), m]).sort((a, b) => a[0] - b[0])[0]; if (f) { s.aim.hard = f[1].id; s.cam.yaw = Math.atan2(f[1].x - s.body.x, f[1].z - s.body.z); } i.attack = s.frames % 16 < 8; }); });
    for (let i = 0; i < 4; i++) { await sleep(2500); await now(`fight ${i}`); } await state((g) => { g.autopilot(null); g.kill(); g.teleport('mereford'); }); await sleep(14000); await now('village'); await state((g) => g.quit()); await sleep(6000); await now('menu');
  },
});
module.exports.snap = snap; module.exports.quick = quick; module.exports.press = press;
