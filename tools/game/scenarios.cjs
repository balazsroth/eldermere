/** Draws a few frames only for the picture: the software renderer is slow and the processor is shared. */
const snap = async (c, name, ms = 1800) => { await c.state((g) => g.draw(true)); await c.sleep(ms); await c.shot(name); await c.state((g) => g.draw(false)); };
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
module.exports.snap = snap; module.exports.quick = quick; module.exports.press = press;
