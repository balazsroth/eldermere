/** Draws a few frames only for the picture: the software renderer is slow and the processor is shared. */
const snap = async (c, name, ms = 1800) => {
  await c.state((g) => { window.__f0 = g.game.shots; g.draw(true); });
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
const quick = async (c, cls = 'wizard', race = 'human', body = 'm') => { await c.state((g, a) => g.play(...a), [cls, race, 'Proba', body]); await c.page.waitForFunction(() => window.__eldermere.session()?.frames > 3, null, { timeout: 90000 }); };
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
      await quick(c, cls, race, body); await state((g, a) => { g.setTime(a.h); g.setWeather('clear'); g.teleport(a.p); g.level(a.L); g.godMode?.(true); }, { h: Number(process.env.HOUR || 9.5), L, p: process.env.PLACE || 'caerVael' }); await sleep(2500);
      await state((g, a) => g.spawn(a.foe, 7, a.L), { foe, L }); await sleep(700);
      await state((g) => { let n = 0; g.autopilot((i) => { const s = g.session(), t = i.target && s.actors.map.get(i.target); n++; if (!t) return; const d = Math.hypot(t.x - s.body.x, t.z - s.body.z), melee = ['warrior', 'rogue', 'cleric'].includes(g.me().classId); i.attack = Math.floor(performance.now() / 260) % 2 === 0; if (d > (melee ? 2.2 : 9)) i.mz = 1; if (n % 90 === 45) i.press.push(['a1', 'a2', 'a3', 'a4'][Math.floor(n / 90) % 4]); }); });
      for (let n = 1; n < 5; n++) { await sleep(500); await snap(c, `c_${cls}_${n}`, 900); }
      log(cls, await state((g) => { const s = g.state(), p = g.me(); return JSON.stringify({ hp: p.hp, res: Math.round(p.res), m: Object.values(s.monsters).filter((m) => Math.hypot(m.x - p.x, m.z - p.z) < 30).map((m) => [m.def, Math.round(m.hp), m.mood]) }); }));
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
    await page.waitForFunction(() => window.__eldermere.game.interlude.ready, null, { timeout: 20000 }); await sleep(3500); await snap(c, `${S}_3_arrival`, 2500); await page.keyboard.press('Space'); await page.waitForFunction(() => !window.__eldermere.game.interlude.active, null, { timeout: 15000 }); await sleep(1500); await snap(c, `${S}_4_pier`, 3500); log(await info(c));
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
    await state(async (g, a) => { if (!a.m) g.godMode(true); await g.guide(); g.speed(a.v); if (a.l) g.level(a.l); }, { v: Number(process.env.SPEED || 6), m: process.env.MORTAL, l: Number(process.env.LEVEL || 0) });
    let seen = 0, helped = 0; const t0 = Date.now();
    while (Date.now() - t0 < Number(process.env.LIMIT || 840) * 1000) {
      await sleep(5000); const r = await state((g) => { const q = window.__guide; if (g.game.interlude.active) g.game.interlude.skip(); const p = g.me(); return { log: q.log, helped: q.helped, stuck: q.stuck, done: q.finished, at: p && [p.x, p.y, p.z].map((v) => Math.round(v)).join(), lvl: p?.prog.level, now: g.session()?.d.link.now | 0 }; });
      for (; seen < r.log.length; seen++) { log(r.log[seen], r.at, 'L' + r.lvl); if (process.env.PICS) await snap(c, `st_${r.log[seen].split(' ')[1]}`, 1200); }
      for (; helped < r.helped.length; helped++) log('HELPED', r.helped[helped]);
      if (r.stuck || r.done) { log(r.stuck ? `STUCK ${r.stuck}` : 'STORY FINISHED', r.now, 's of game time'); break; }
    }
    await state((g) => g.speed(1)); await sleep(4000); await snap(c, 'story_end', 2500); log(await info(c));
  },
});
Object.assign(module.exports, {
  /** Where the memory goes: heap, buffers, textures, by owner. */
  async mem(c) {
    const { state, log, sleep } = c; await state((g) => g.draw(false)); await sleep(1500);
    const look = () => state((g) => {
      const R = g.game.render, geo = new Set(), tex = new Set(), by = {}; let gb = 0, tb = 0, bm = 0; const add = (k, v) => { by[k] = (by[k] || 0) + v; };
      const top = (o) => { let k = o; while (k.parent && k.parent !== R.scene) k = k.parent; return (k.name || k.type) + '/' + (o.name || '').slice(0, 14); };
      R.scene.traverse((o) => { if (o.geometry && !geo.has(o.geometry)) { geo.add(o.geometry); let n = o.geometry.index?.array.byteLength || 0; const seen = new Set(); for (const a of Object.values(o.geometry.attributes)) { const arr = (a.data || a).array; if (!seen.has(arr)) { seen.add(arr); n += arr.byteLength; } } gb += n; add('geo ' + top(o), n); } if (o.instanceMatrix) { gb += o.instanceMatrix.array.byteLength; add('inst', o.instanceMatrix.array.byteLength); }
        for (const m of [].concat(o.material || [])) for (const v of [...Object.values(m), ...Object.values(m.uniforms || {}).map((u) => u.value)]) if (v && v.isTexture && !tex.has(v)) { tex.add(v); const i = v.image || {}, d = [].concat(i)[0]; const px = (d?.width || 0) * (d?.height || 0) * (d?.depth || 1) * 4; tb += px; const live = d instanceof ImageBitmap ? 'bmp' : d?.data ? 'data' : 'gpu'; if (live !== 'gpu') bm += px; add(`tex ${live} ${top(o)}`, px); } });
      const M = (x) => Math.round(x / 1048576), h = performance.memory;
      return JSON.stringify({ heap: M(h.usedJSHeapSize), total: M(h.totalJSHeapSize), geo: M(gb), tex: M(tb), texInRam: M(bm), n: [geo.size, tex.size], info: g.game.render.renderer.info.memory, by: Object.entries(by).sort((a, b) => b[1] - a[1]).slice(0, 22).map(([k, v]) => k + ' ' + M(v)) });
    });
    log('title', await look()); await quick(c); await sleep(3000); log('game', await look());
    const m = await c.page.evaluate(async () => { try { const r = await performance.measureUserAgentSpecificMemory(); return JSON.stringify([r.bytes, r.breakdown.sort((a, b) => b.bytes - a.bytes).slice(0, 6).map((q) => [q.types, q.bytes])]); } catch (e) { return String(e); } }); log(m);
  },
});
module.exports.snap = snap; module.exports.quick = quick; module.exports.press = press;
