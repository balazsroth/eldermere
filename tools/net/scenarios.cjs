const KINDS = ['warrior', 'wizard', 'ranger', 'cleric'], RACES = ['human', 'elf', 'halfling', 'dwarf'];
/** The way players go: title, room, code, ready, start. Everything through the real buttons. */
async function gather(tabs, { log, sleep }, mode = 'coop') {
  const [h, ...rest] = tabs; for (const [i, t] of tabs.entries()) await t.hero(KINDS[i], RACES[i]);
  await h.do((g) => g.game.navigate('multiplayer')); await sleep(300); if (mode === 'arena') { await h.page.evaluate(() => [...document.querySelectorAll('.mode')][1].click()); await sleep(100); } await h.press('Szoba megnyitása'); await h.until((g) => g.game.screen === 'lobby', null, 40000, 'the room');
  const code = await h.page.evaluate(() => document.querySelector('.code-big').textContent.trim()); log('room', code);
  for (const t of rest) { await t.do((g) => g.game.navigate('multiplayer')); await sleep(250); await t.page.evaluate(() => [...document.querySelectorAll('[role=tab]')][1].click()); await sleep(250); await t.page.fill('.code-in input', code); await t.press('Csatlakozás'); await t.until((g) => g.game.screen === 'lobby', null, 40000, 'the lobby'); await sleep(200); await t.press('Kész vagyok'); }
  await sleep(700); return code;
}
async function start(tabs, { log }) { const t = Date.now(); await tabs[0].press('Indítás'); for (const q of tabs) await q.until((g) => g.session()?.frames > 3, null, 90000, 'the world'); log(`everybody in the world after ${((Date.now() - t) / 1000).toFixed(1)} s`); }
const others = (t) => t.do((g) => { const s = g.state(); return Object.values(s.players).map((p) => ({ id: p.id, name: p.name, x: p.x, y: p.y, z: p.z, hp: p.hp, life: p.life, xp: p.prog.xp })); });
const find = async (t, name) => (await others(t)).find((p) => p.name === name);
const D = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
/** Runs somewhere with the own legs, like a player with the keys held. */
const go = (t, x, z, near = 1.2, ms = 25000) => t.do((g, a) => new Promise((ok) => { const s = g.session(), t0 = performance.now(); s.autopilot = (i) => { const dx = a.x - s.body.x, dz = a.z - s.body.z, l = Math.hypot(dx, dz); if (l < a.near || performance.now() - t0 > a.ms) { s.autopilot = null; ok(l); return; } i.mx = dx / l; i.mz = dz / l; }; }), { x, z, near, ms });
/** Fights whatever is there until nothing hostile is left near. */
const fight = (t) => t.do((g) => { const s = g.session(); s.autopilot = (i) => { const near = [...s.actors.hostile(g.game.session().d.link.state)].sort((a, b) => Math.hypot(a.x - s.body.x, a.z - s.body.z) - Math.hypot(b.x - s.body.x, b.z - s.body.z))[0]; if (!near) return; const dx = near.x - s.body.x, dz = near.z - s.body.z, l = Math.hypot(dx, dz) || 1, melee = ['warrior', 'rogue', 'cleric'].includes(g.me().classId); i.target = near.id; i.point = { x: near.x, y: near.y, z: near.z }; i.aim = { x: s.body.x, y: s.body.y + 1.5, z: s.body.z, dx: dx / l, dy: (near.y + near.height * 0.6 - s.body.y - 1.5) / l, dz: dz / l }; i.attack = Math.floor(performance.now() / 300) % 2 === 0; if (l > (melee ? 1.8 : 12)) { i.mx = dx / l; i.mz = dz / l; } }; });
const calm = (t) => t.do((g) => { const s = g.session(); if (s) s.autopilot = null; });
const ok = (c, text) => { if (!c) throw new Error(text); };

module.exports = {
  async coop(tabs, io) {
    const { log, sleep } = io, [h, g] = tabs; await gather(tabs, io); await h.shot('lobby', 1500); await start(tabs, io); await h.do((q) => { q.setTime(11); q.setWeather('clear'); }); await sleep(1500);
    let a = await find(h, h.name), b = await find(h, g.name); log('start', JSON.stringify([a, b])); ok(D(a, b) < 8, 'the guest should stand next to the host');
    // ---- 1. see each other move
    await go(g, b.x + 5, b.z + 1, 1, 9000); await sleep(600); const own = await find(g, g.name), seen = await find(h, g.name), drawn = await h.do((q, id) => { const e = q.session().actors.map.get(id); return e && { x: e.x, z: e.z, view: !!e.view }; }, seen.id); log('guest walked', D(own, b).toFixed(2), 'm; host is', D(own, seen).toFixed(3), 'm off, drawn', D(own, drawn).toFixed(3), 'm off, visible', drawn.view); ok(D(own, b) > 1.5 && D(own, seen) < 0.3 && D(own, drawn) < 0.5 && drawn.view, 'the guest should be seen where it is');
    await go(h, a.x + 3, a.z + 3, 1, 9000); await sleep(600); ok(D(await find(h, h.name), await find(g, h.name)) < 0.3, 'the host should be seen where it is');
    // ---- 2. a fight together
    const before = await others(h), task = (t) => t.do((q) => JSON.stringify([q.me().prog.quests, q.me().prog.gold, q.me().prog.items.length])); const q0 = [await task(h), await task(g)]; await h.do((q) => { q.teleport('whisperwood'); }); await h.do((q, id) => q.game.session().d.link.sim.dispatch({ t: 'debug', id, op: 'teleport', a: 'whisperwood' }), own.id); await sleep(2500);
    await h.do((q) => q.spawn('wolf', 7, 1, 2)); await sleep(600); const n = await g.do((q) => Object.values(q.state().monsters).length); ok(n >= 2, 'the guest should see the wolves'); await fight(h); await fight(g); await g.shot('together', 1500);
    await h.until((q) => { const s = q.state(), p = q.me(); return !Object.values(s.monsters).some((m) => m.mood !== 'dead' && m.side === 0 && Math.hypot(m.x - p.x, m.z - p.z) < 25); }, null, 90000, 'dead wolves'); for (const t of tabs) await calm(t); await sleep(1500);
    const after = await others(h), gx = await g.do((q) => q.me().prog.xp); log('xp', before.map((p) => p.xp).join(), '->', after.map((p) => p.xp).join(), 'guest knows', gx); ok(after.every((p, i) => p.xp > before[i].xp) && gx === after[1].xp, 'both should gain experience');
    const loot = await h.do((q) => Object.values(q.state().drops).map((d) => d.owner)); log('drops for', JSON.stringify(loot), 'progress', q0[0] !== (await task(h)), q0[1] !== (await task(g)));
    // ---- 3. quest progress for both
    const quests = (t) => t.do((q) => JSON.stringify(q.me().prog.quests)); const k0 = await quests(g); await h.do((q) => q.completeStep()); await h.do((q, id) => q.game.session().d.link.sim.dispatch({ t: 'debug', id, op: 'step' }), own.id); await sleep(500); ok((await quests(g)) !== k0, 'the quest of the guest should move on');
    // ---- 4. down, revived; dead, back at a stone
    await h.do((q, id) => { const p = q.game.session().d.link.sim.s.players[id]; p.hp = 1; }, own.id); await g.do((q) => q.send({ t: 'fall', id: q.me().id, speed: 60 })); await g.until((q) => q.me().life === 'downed', null, 8000, 'being down'); log('guest is down'); await g.shot('downed', 1200);
    const lies = await find(h, g.name); await h.do((q, p) => q.teleport(p.x + 1, p.z), lies); await sleep(800); const timer = await h.do((q, id) => { const s = q.session(); window.__r = setInterval(() => s.d.link.send({ t: 'revive', id: q.me().id, target: id }), 120); return true; }, own.id); void timer; await g.until((q) => q.me().life === 'alive', null, 15000, 'being revived'); await h.do(() => clearInterval(window.__r)); log('revived with', await g.do((q) => q.me().hp)); await sleep(2600);
    await h.do((q) => { q.game.session().d.link.sim.s.players[q.me().id].hp = 1; }); await h.do((q) => q.send({ t: 'fall', id: q.me().id, speed: 60 })); await h.do((q, id) => { q.game.session().d.link.sim.s.players[id].hp = 1; }, own.id); await g.do((q) => q.send({ t: 'fall', id: q.me().id, speed: 60 })); await g.until((q) => q.me().life === 'dead', null, 40000, 'being dead'); await sleep(5000); await g.do((q) => q.send({ t: 'respawn', id: q.me().id })); await h.do((q) => q.send({ t: 'respawn', id: q.me().id })); await g.until((q) => q.me().life === 'alive', null, 9000, 'being back'); await sleep(1500);
    const r1 = await find(g, g.name), r2 = await find(h, g.name); log('respawned, positions differ by', D(r1, r2).toFixed(2)); ok(D(r1, r2) < 0.5, 'the guest should be at a stone, for both');
    // ---- 5. numbers
    const traffic = () => h.do((q, _a, n) => Object.values(n.room.traffic)[0]), t1 = await traffic(); await h.do((q) => q.spawn('wolf', 9, 1, 6)); await fight(h); await fight(g); await sleep(10000); const t2 = await traffic(); for (const t of tabs) await calm(t); log(`to the guest ${((t2.sent - t1.sent) / 10240).toFixed(1)} KB/s, from it ${((t2.received - t1.received) / 10240).toFixed(1)} KB/s, ping ${t2.ping} ms, fast road ${t2.fast}, guest draws others ${((await g.do((_q, _a, n) => n.room.link.delay)) * 1000).toFixed(0)} ms late, frames per second ${await h.do((q) => Math.round(q.game.render.fps))}/${await g.do((q) => Math.round(q.game.render.fps))}`); await h.do((q) => q.clear());
    // ---- 6. the guest reloads and comes back
    const was = await find(h, g.name), c = await g.do((_q, _a, n) => n.room.code); await g.page.reload(); await g.ready(); const hint = await g.page.evaluate(() => document.body.innerText.includes('nyitva lehet')); await sleep(2500); log('hint after reload', hint || await g.page.evaluate(() => document.body.innerText.includes('nyitva lehet')));
    const held = await find(h, g.name); log('place kept', !!held); await g.do((q, x) => { q.game.navigate('multiplayer'); q.game.net.join(x); }, c); await g.until((q) => q.session()?.frames > 3, null, 60000, 'coming back'); await sleep(1500); const back = await find(h, g.name), xp2 = await g.do((q) => q.me().prog.xp); log('back as', back.id === was.id ? 'the same body' : 'a new body', 'xp', xp2, 'was', was.xp); ok(xp2 >= was.xp, 'progress should survive the reload'); ok((await others(h)).length === 2, 'nobody twice');
    // ---- 7. a host in a hidden tab
    await h.page.evaluate(() => { Object.defineProperty(document, 'hidden', { get: () => true, configurable: true }); Object.defineProperty(document, 'visibilityState', { get: () => 'hidden', configurable: true }); window.requestAnimationFrame = () => 0; document.dispatchEvent(new Event('visibilitychange')); }); await sleep(1000); const s1 = await g.do((q) => q.state().time); await sleep(4000); const s2 = await g.do((q) => q.state().time); log('host hidden: the world of the guest moved on by', (s2 - s1).toFixed(2), 's in 4 s'); ok(s2 - s1 > 3, 'a hidden host must not freeze the guest');
    // ---- 8. the host goes
    await h.do((q) => { q.game.net.closed(); }); await g.until((q) => !q.session() && q.game.screen === 'multiplayer', null, 15000, 'the way out'); log('guest reads:', await g.page.evaluate(() => [...document.querySelectorAll('.notice')].map((e) => e.textContent).join(' | ').slice(0, 200)));
  },
};
Object.assign(module.exports, { gather, start, others, find, go, fight, calm, ok, D });

Object.assign(module.exports, {
  /** An arena match through all rounds, watched by nobody but the rules, and a rematch. N=4 for two against two. */
  async arena(tabs, io) {
    const { log, sleep } = io, h = tabs[0]; await gather(tabs, io, 'arena'); await h.shot('arena_lobby', 1200); await start(tabs, io); const A = (t) => t.do((q) => { const a = q.state()?.arena; return a && { active: a.active, phase: a.phase, round: a.round, scores: a.scores, winner: a.winner }; });
    await h.until((q) => q.state().arena.active, null, 70000, 'the match'); log('teams', JSON.stringify(await h.do((q) => Object.values(q.state().players).map((p) => [p.name, p.team])))); let round = 0, pictures = 0; const watched = new Set();
    for (const t of tabs) await fight(t);
    for (let i = 0; i < 1200; i++) {
      const a = await A(h); if (!a?.active) break; if (a.round !== round) { round = a.round; log('round', round, a.scores.join(':')); }
      for (const t of tabs) { const o = await t.do((q) => { const s = q.session(), p = q.me(); if (!s || !p) return null; const c = q.game.render.camera.position; return { life: p.life, d: Math.hypot(c.x - s.body.x, c.z - s.body.z), text: document.querySelector('.toasts')?.textContent }; }); if (o && o.life !== 'alive' && a.phase === 'fight' && /N\u00e9zed/.test(o.text ?? '') && !watched.has(t.name)) { watched.add(t.name); log(t.name, 'watches:', o.text.slice(-40)); if (pictures++ < 1) await t.shot('spectate', 700); } }
      if (a.phase === 'end' && Math.max(...a.scores) >= 3) { const g = await A(tabs[1]); log('decided', a.scores.join(':'), 'guest knows', g.scores.join(':')); ok(a.scores.join() === g.scores.join(), 'scores should agree'); await tabs[1].shot('result', 900); await h.do((q) => q.game.navigate('lobby')); break; }
      await sleep(250);
    }
    for (const t of tabs) await t.until((q) => q.game.screen === 'lobby' && !q.session(), null, 40000, 'the lobby'); log('everybody back in the lobby');
    for (const t of tabs.slice(1)) { await sleep(300); await t.press('Kész vagyok'); } await sleep(600); await start(tabs, io); await h.until((q) => q.state().arena.active && q.state().arena.round === 1, null, 70000, 'the rematch'); log('rematch runs'); await tabs[1].do((q) => q.game.net.closed()); if (tabs.length === 2) { await h.until((q) => q.game.screen === 'lobby', null, 30000, 'the end without opponents'); log('match without opponents ended'); }
  },
  /** Four in one world: everybody sees everybody, traffic of a busy fight, one leaves. */
  async four(tabs, io) {
    const { log, sleep } = io, h = tabs[0]; await gather(tabs.slice(0, 3), io); await start(tabs.slice(0, 3), io); const late = tabs[3], code = await h.do((q) => q.game.ui && window.__eldermereNet && document.querySelector('.code-big')?.textContent); void code; await late.hero('cleric', 'dwarf'); const c = await tabs[1].do((_q, _a, n) => n.room.code); await late.do((q, x) => q.game.net.join(x), c); await late.until((q) => q.session()?.frames > 3, null, 40000, 'joining late'); await sleep(1500);
    for (const t of tabs) { const l = await others(t); ok(l.length === 4, `${t.name} should see four`); } log('four in one world, one of them late'); await h.do((q) => { q.setTime(12); q.setWeather('clear'); const S = q.game.session().d.link.sim; for (const p of S.players) { S.dispatch({ t: 'debug', id: p.id, op: 'level', a: 6 }); S.dispatch({ t: 'debug', id: p.id, op: 'teleport', a: 'caerVael' }); } }); await sleep(2500); await h.do((q) => { q.spawn('wolf', 8, 4, 6); q.spawn('drowned', 10, 4, 5); }); for (const t of tabs) await fight(t); const T = () => h.do((_q, _a, n) => n.room.traffic), t1 = await T(), at = Date.now(); await tabs[2].shot('four', 1500); await sleep(9000); const t2 = await T(), s = (Date.now() - at) / 1000; for (const id in t2) log(id, `${((t2[id].sent - t1[id].sent) / 1024 / s).toFixed(1)} KB/s out, ${((t2[id].received - t1[id].received) / 1024 / s).toFixed(1)} KB/s in, ${((t2[id].packets - t1[id].packets) / s).toFixed(0)} packets/s, ping ${t2[id].ping} ms`);
    for (const t of tabs) await calm(t); await sleep(1200); const ref = await others(h); for (const t of tabs.slice(1)) { const l = await others(t); for (const p of l) { const r = ref.find((x) => x.id === p.id); ok(D(p, r) < 1, `${t.name} sees ${p.name} ${D(p, r).toFixed(2)} m off`); } } log('all positions agree'); await tabs[1].do((q) => { q.game.net.closed(); void q.quit(); }); await sleep(1200); for (const t of [tabs[0], tabs[2], late]) ok((await others(t)).length === 3, `${t.name} should see three`); log('one left, three remain');
  },
});
module.exports.four.pages = 4;

/** Lets one player run a wide circle and measures, frame by frame, how the other one sees it. */
async function watch(runner, seer, id, { sleep }) {
  await runner.do((g) => { const s = g.session(); let w = 0; s.autopilot = (i) => { w += 0.004; i.mx = Math.sin(w * 3); i.mz = Math.cos(w * 3); }; }); await sleep(3500);
  const see = (g, id) => new Promise((ok) => { const s = g.session(), a = id ? s.actors.map.get(id) : s.body, v = [], late = []; let was = null, t0 = performance.now(), last = t0; const f = (t) => { const dt = (t - last) / 1000; last = t; if (was && dt > 0.002) v.push([Math.hypot(a.x - was.x, a.z - was.z) / dt, dt]); was = { x: a.x, z: a.z }; late.push(g.session().d.link.delay); if (t - t0 < 9000) requestAnimationFrame(f); else ok({ v, late: late[late.length - 1] }); }; requestAnimationFrame(f); });
  const [r, own] = await Promise.all([seer.do(see, id), runner.do(see, null)]); r.own = sum(own);
  await runner.do((g) => { g.session().autopilot = null; }); return sum(r); }
function sum(r) { const s = r.v.map((q) => q[0]).sort((a, b) => a - b), mean = s.reduce((a, b) => a + b, 0) / s.length; return { frames: s.length, mean, low: s[Math.floor(s.length * 0.05)], high: s[Math.floor(s.length * 0.95)], stuck: s.filter((q) => q < mean * 0.2).length, jumps: s.filter((q) => q > mean * 2.2).length, late: r.late, own: r.own };
}
Object.assign(module.exports, {
  /** Give NETSIM=lag:30,jitter:50,loss:5 to make it hard. */
  async smooth(tabs, io) {
    const [h, g] = tabs; await gather(tabs, io); await start(tabs, io); await h.do((q) => { const S = q.game.session().d.link.sim; for (const p of S.players) S.dispatch({ t: 'debug', id: p.id, op: 'teleport', a: 'caerVael' }); S.spawning = false; q.clear(); }); await io.sleep(1500); const ids = { h: await h.do((q) => q.me().id), g: await g.do((q) => q.me().id) }, say = (n, r) => io.log(n, `${r.frames} frames, ${r.mean.toFixed(2)} m/s, 90% within ${r.low.toFixed(2)}..${r.high.toFixed(2)}, ${r.stuck} stuck, ${r.jumps} jumps, ${(r.late * 1000).toFixed(0)} ms behind; the runner itself: ${r.own.low.toFixed(2)}..${r.own.high.toFixed(2)}, ${r.own.stuck} stuck, ${r.own.jumps} jumps in ${r.own.frames}`);
    const a = await watch(h, g, ids.h, io); say('guest sees host:', a); const b = await watch(g, h, ids.g, io); say('host sees guest:', b); for (const r of [a, b]) ok(r.jumps < r.frames * 0.02 && r.stuck < r.frames * 0.02, 'movement should be even');
  },
  /** Everything that can go wrong on the way in, and a connection that breaks in the middle. Meant for NET=peer. */
  async trouble(tabs, io) {
    const { log, sleep } = io, [h, g] = tabs, note = (t) => t.page.evaluate(() => document.querySelector('.notice')?.textContent); const code = await gather([h], io); await g.hero('rogue', 'orc'); await g.do((q) => q.game.navigate('multiplayer'));
    const t = Date.now(); await g.do((q, c) => q.game.net.join(c), code === 'CCCCCC' ? 'DDDDDD' : 'CCCCCC'); await g.until(() => document.querySelector('.notice'), null, 30000, 'an answer'); log('wrong code after', ((Date.now() - t) / 1000).toFixed(1), 's:', await note(g));
    await g.do((q, c) => q.game.net.join(c), code); await g.until((q) => q.game.screen === 'lobby', null, 30000, 'the lobby'); await sleep(300); await g.press('Kész vagyok'); await sleep(700); await start(tabs, io); await sleep(1500); const id = await g.do((q) => q.me().id), frames = await g.do((q) => q.session().frames);
    // ---- the broker goes away, the game does not
    for (const q of tabs) await q.do((_q, _a, n) => { const p = n.transport.peer, f = p._cleanupPeer; p._cleanupPeer = function (id) { console.error('[net] CLEANUP ' + id + new Error().stack.split('\\n').slice(2, 5).join('|')); return f.call(this, id); }; }); await h.do((_q, _a, n) => n.transport.peer?.socket?._socket?.close()); await sleep(5000); ok((await g.do((_q, _a, n) => !n.room.lost && n.room.tries === 0)), 'the direct connection should survive that'); ok((await h.do((_q, _a, n) => n.transport.peer && !n.transport.peer.disconnected)) !== false, 'the host should find the broker again'); log('broker lost and found again');
    // ---- the direct connection breaks
    const at = Date.now(); await g.do((_q, _a, n) => { const c = [...n.transport.wires][0].c; c.peerConnection.close(); c.close(); }); await sleep(300); await g.until((_q, _a, n) => n.room.chan?.open && !n.room.lost, null, 30000, 'the way back'); log('back after', ((Date.now() - at) / 1000).toFixed(1), 's'); await sleep(800); ok((await g.do((q) => q.me().id)) === id && (await g.do((q) => q.session().frames)) > frames, 'the same session should go on'); const p = await find(g, 'Béla'); await go(g, p.x + 4, p.z, 1, 6000); await sleep(500); ok(D(await find(h, 'Béla'), await find(g, 'Béla')) < 0.3, 'movement should arrive again');
    // ---- the host's tab is closed
    const end = Date.now(); await h.page.close(); await g.until((q) => q.game.screen === 'multiplayer', null, 60000, 'the end'); log('host closed, guest knows after', ((Date.now() - end) / 1000).toFixed(1), 's:', await note(g)); tabs.shift();
  },
});

Object.assign(module.exports, {
  /** Networks that do not let us through: no broker, no internet, no direct way. NET=peer. */
  async blocked(tabs, io) {
    const { log, sleep } = io, [h, g] = tabs, note = (t) => t.page.evaluate(() => document.querySelector('.notice')?.textContent), timed = async (t, what, f) => { const at = Date.now(); await f(); await t.until((q) => q.game.net.active === false && document.querySelector('.notice'), null, 60000, what); log(what, 'after', ((Date.now() - at) / 1000).toFixed(1), 's:', await note(t)); };
    for (const t of tabs) { await t.hero('ranger', 'elf'); await t.do((q) => q.game.navigate('multiplayer')); }
    // ---- no direct way: the addresses of the other side never arrive
    await h.do((q) => q.game.net.host('coop')); const code = await h.until((_q, _a, n) => n.room?.id && document.querySelector('.code-big')?.textContent.trim(), null, 30000, 'the room'); await g.page.evaluate(() => { window.__add = RTCPeerConnection.prototype.addIceCandidate; RTCPeerConnection.prototype.addIceCandidate = async () => undefined; const s = RTCPeerConnection.prototype.setLocalDescription; RTCPeerConnection.prototype.setLocalDescription = function (d) { if (d?.sdp) d.sdp = d.sdp.replace(/a=candidate.*\r\n/g, ''); return s.call(this, d); }; });
    await h.page.evaluate(() => { RTCPeerConnection.prototype.addIceCandidate = async () => undefined; }); await timed(g, 'no direct way', () => g.do((q, c) => q.game.net.join(c), code)); await h.do((q) => q.game.net.leave());
    // ---- offline, then a broker that is blocked
    await g.page.evaluate(() => Object.defineProperty(navigator, 'onLine', { get: () => false, configurable: true })); await timed(g, 'offline', () => g.do((q) => q.game.net.join('CDFGHJ'))); await g.page.evaluate(() => { delete navigator.onLine; });
    await g.page.evaluate(() => { const W = window.WebSocket; window.WebSocket = function (u) { return new W(u.replace('0.peerjs.com', '127.0.0.1')); }; }); await timed(g, 'broker blocked', () => g.do((q) => q.game.net.host('coop'))); await sleep(200);
  },
});

Object.assign(module.exports, {
  /** The host's tab is really in the background, with all the throttling of the browser: HEADED=1 under xvfb-run. */
  async hidden(tabs, io) {
    const { log, sleep } = io, [h, g] = tabs; await h.page.bringToFront(); await gather(tabs, io); await h.page.bringToFront(); await sleep(1500); await h.press('Indítás'); for (const t of tabs) { await t.page.bringToFront(); await t.until((q) => q.session()?.frames > 3, null, 60000, 'the world'); } await sleep(1000); /* The browser really has the tab in the background and stops its pictures; only the word for it is hidden from the page by Playwright, so it is said here. */ const still = await h.do((q) => new Promise((k) => { const f = q.session().frames; setTimeout(() => k(q.session().frames - f), 3000); })); log('pictures of the host tab in 3 s:', still); ok(still < 10, 'the host tab should be in the background'); await h.page.evaluate(() => { for (const [k, v] of [['hidden', true], ['visibilityState', 'hidden']]) Object.defineProperty(document, k, { get: () => v, configurable: true }); document.dispatchEvent(new Event('visibilitychange')); });
    const frames = await h.do((q) => q.session().frames), a = await g.do((q) => q.state().time), at = Date.now(); await h.do((q) => q.spawn('wolf', 6, 1, 1)); let hits = 0; for (let i = 0; i < 14; i++) { await sleep(5000); const s = await g.do((q) => ({ time: q.state().time, hp: q.me().hp, moods: Object.values(q.state().monsters).map((m) => m.mood) })); hits = s.hp; if (i % 5 === 4) log(`after ${((Date.now() - at) / 1000).toFixed(0)} s the world has moved on by ${(s.time - a).toFixed(1)} s, wolf: ${s.moods}`); }
    void hits; const b = await g.do((q) => q.state().time), real = (Date.now() - at) / 1000; log('frames drawn by the host meanwhile:', (await h.do((q) => q.session().frames)) - frames, ', delay', await g.do((_q, _a, n) => (n.room.link.delay * 1000).toFixed(0)), 'ms'); ok(b - a > real * 0.95, 'the world should keep its pace'); ok(await g.do((_q, _a, n) => !n.room.lost && n.room.tries === 0), 'nobody should have been lost');
  },
});

/** One page of the complete game opens a room; for the full build, which is too big to run twice here. N=1. */
module.exports.open = async ([h], io) => { await h.hero('wizard', 'elf'); await h.do((q) => q.game.navigate('multiplayer')); await io.sleep(800); await h.press('Szoba megnyitása'); await h.until((q) => q.game.screen === 'lobby', null, 40000, 'the room'); io.log('room', await h.page.evaluate(() => document.querySelector('.code-big').textContent)); await h.press('Indítás'); await h.until((q) => q.session()?.frames > 5, null, 120000, 'the world'); await io.sleep(4000); await h.shot('full_host', 6000); await h.do((q) => q.game.net.leave()); await h.until((q) => !q.session(), null, 30000, 'the way out'); };
module.exports.open.pages = 1;
