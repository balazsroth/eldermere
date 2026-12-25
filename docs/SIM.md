# Simulation and networking seam

For whoever builds `src/net`. The game is split in two halves that only talk through `SimLink`:

```
 this browser                                       other browser (guest)
 ┌───────────── Session (picture, input) ─┐         ┌──────────── Session ───────────┐
 │ Fighter · Controller · Actors · HUD    │         │ the same code, nothing special │
 └───────────────┬────────────────────────┘         └───────────────┬────────────────┘
             SimLink                                             SimLink
          LocalHost(sim, id)                                  RemoteLink(id, post)
                 │                                                  │
               Sim  ◄── commands ───────────── net ─────────────────┘
                 └──── Patch + events, 30 per second ──► net ──► link.receive(patch, events)
```

Single player is a host without guests. No rule lives outside `src/game/sim`; no `three`, DOM or `Math.random` lives inside it.

## Files

| File | What |
|---|---|
| `src/game/net-api.ts` | `NetContext` (what the game offers you) and `NetApi` (what the game calls) |
| `src/game/client/link.ts` | `SimLink`, `LocalHost`, `RemoteLink`, `me(link)` |
| `src/game/sim/replication.ts` | `Replicator` (one per guest), `applyPatch`, type `Patch` |
| `src/game/sim/types.ts` | all state, commands and events; plain JSON |
| `src/game/sim/sim.ts` | `Sim`: `dispatch(cmd)`, `step()`, `drain()`, `snapshot()`, `applySnapshot()` |
| `tests/game-net.test.ts` | a host and a guest over a JSON wire: the shortest working example |

Everything is exported from `src/game/index.ts`.

## Hooking in

`src/net/index.ts` exports `createNet(ctx: NetContext): NetApi`; add it to `modules` in `src/main.ts` (one line, already allowed for in `Modules`). Without it the room screens say that multiplayer is unavailable. The game routes every room action of the interface to `NetApi`, calls `update(dt)` each frame (menus too) and `meta(id)` for ping, host mark and readiness in the party list. In the lobby, before a session exists, patch `room` and `party` yourself through `ctx.ui`.

**Host**

```ts
const link = await ctx.startHost(myId);           // world is on screen, own character joined
link.onTick = (events) => {                       // after every simulation step, 30 per second
  for (const g of guests) g.send({ patch: g.rep.diff(link.sim.s), events: events.filter((e) => !e.to || e.to === g.id) });
};
// guest arrived:  g.rep = new Replicator(g.id); link.sim.dispatch({ t: 'join', id: g.id, profile, prog })
// guest command:  check it (below), then link.sim.dispatch(cmd)
// guest gone:     link.sim.dispatch({ t: 'leave', id: g.id })
```

Call `diff` once per tick and guest even when you bundle ticks: it only reports what changed since its last call. Send `{patch, events}` on a reliable, ordered channel and apply patches in order. After a reconnect start with a new `Replicator` and a new `RemoteLink`.

**Guest**

```ts
const link = new RemoteLink(myId, (cmd) => channel.send(cmd));
channel.onmessage = ({ patch, events }) => link.receive(patch, events);
// when link.ready: await ctx.startGuest(link)
```

Send commands reliably and in order as well; `move` (30 per second) is the only one that may be dropped.

Ids: use one id per connection (not `profile.id`: two tabs of one computer may use the same character). `join` is ignored when four players are in. `snapshot()` contains private monster minds and is for tests and host migration, not for the wire.

## Commands from guests: what the host must check

The simulation trusts `id`. Before `dispatch`:

- overwrite `cmd.id` with the id of the connection; never accept `join`, `leave`, `arena` or `debug` from a guest message as is (build `join` yourself, `arena` belongs to the host);
- drop messages that are not objects with a known `t`, and cap the rate (about 90 per second is normal in a fight);
- validate `profile` and `prog` of a joining guest with `migrate` from `src/game/save/store.ts` (same shape as a save file); cut names to 20 characters.

The rules themselves check cooldowns, resources, reach, unlocks, ownership and prices.

## Who decides what

| Decided by | What | Command |
|---|---|---|
| each client, for its own character | position and speed | `move` |
| | stamina, jump, dodge timing | (local, visible in `mv` flags) |
| | which of its blows and projectiles touch something | `cast`, then `hit` per contact |
| | whether a monster's strike lands on it: hit, block, parry, dodge, perfect dodge, broken guard | `resolve` |
| host | damage, crits, statuses, resources, cooldowns, zones, summons, monsters, loot, quests, shops, time, weather, arena | events and state |

So dodging feels the same for a guest as for the host, and delay only shows in numbers appearing a little later.

**A blow of a player.** `cast{seq}` starts it; the client predicts cost and cooldown at once. When the blow or projectile meets a target it sends `hit{seq, hit, n, targets}`. The host answers with `damage`/`avoid` events, or `reject{seq}`. `PlayerState.ack` is the last `seq` it has handled; predictions up to there are settled.

**A blow of a monster.** `attack{a}` announces it (wind-up, telegraph); `lock` fixes its final place; the strike happens at `hitAt`. Projectiles come as `fire{shots}` and every client flies them itself. Each client checks its own character and sends `resolve`. If a client stays silent, the host decides 0.34 s after `endAt`: a guest with more than about 300 ms of delay would start to lose strikes it dodged (raise `GRACE` in `combat.ts` then).

**Absent players.** `{ t: 'away', id, on }` takes a character out of the world's reach without removing it: no monster chooses it, nothing wounds it, the arena counts it as fallen. The game uses it for staged scenes (`src/game/client/interlude.ts`); the host can use it for a guest whose line went quiet.

**Between players** the attacker's client reports the contact and the host decides from the victim's flags (`mv` guarding/dodging). Friendly fire exists only while `arena.active`.

## Time

All `at`, `until`, `cds` values are absolute simulation seconds, so nothing changes while nothing happens. `link.now` is the current time on both sides: `RemoteLink` follows the host's clock smoothly. Other bodies are drawn `link.delay` seconds in the past (0.1 s for guests; raise it when packets arrive unevenly).

A hidden tab gets no animation frames. While `NetApi.active` is true a worker keeps `NetApi.update` and the simulation of the host running; it also never pauses then.

## State on the wire

`Patch = { tick, time, w?, p?, m?, z?, d?, a? }`: world fields, then players, monsters, zones, drops, attacks as `{ id: changed fields | null }`. Left out: monster minds, spawners, random state, casts; progress, inventory, cooldowns and dialogue of *other* players; own movement (the guest is its source); creatures farther than 190 m. Positions are rounded to 1 cm. Measured in a constant fight of two players against six creatures: 2 KB for the first patch, then 12.5 KB/s as JSON.

## Progress and saves

`PlayerState.prog` is the saved part of a character and travels with it: a guest brings its own level, gear, quests and talents, gains experience and loot in the host's world and keeps them (`Game.save` writes `prog` from the guest's own state; position, time of day and opened doors stay those of its own world). An objective reached by one player counts for everyone who is at the same step. Chests and loot are personal. Doors and lamps follow the union of what the players present have done.

## Arena

`{ t: 'arena', op: 'start', mode: 'teams' | 'ffa' }` needs two players; teams via `{ t: 'team', id, team }` before that. Best of five with countdown, normalised level and gear, separate damage factors (`ARENA` in `src/data/balance.ts`); everybody returns to their earlier place afterwards. State in `state.arena`, announcements as `arena` events; after the last round the result stays for `ARENA.resultTime` (12 s) before the match dissolves. Who has fallen watches the others (attack key: next one); the session already feeds score, countdown and result screens. `ArenaResult` calls `leaveRoom` ("back to the world") or navigates to the lobby ("again").

## Defeat

Whoever falls to an elite or a boss gets to know it (`mem['known:<monster>']`, up to 6): per defeat its blows weigh 10% less and it takes 5% more damage from this player. A respawn also fills the healing potions up to three. The relief lasts for the session and is not saved.

## Determinism

Same seed, same commands per tick, same result. `sim.rng` is the only source of chance. A simulation restored from `snapshot()` continues identically (tested).

## Trying it out

- `?debug` puts `window.__eldermere` on the page: `play('wizard')`, `spawn('wolf', 8)`, `teleport('castle')`, `setTime(12)`, `completeStep()`, `godMode()`, `state()`, `draw(false)`, `autopilot(fn)` and more (`src/game/debug-api.ts`).
- `tools/game/bot.ts` plays with the real `Fighter` in a flat test world, for load and rule tests without a browser.
- `NODE_PATH=/opt/node-tools/node_modules node tools/game/drive.cjs duel` runs the real page in a headless browser (own dev server on 4875).

In the browser (`?debug`): `__eldermere.guide()` plays the main story in the real world and lists where it needed help, `__eldermere.flood()` walks every reachable metre and names places nobody can get to, `__eldermere.speed(n)` runs several steps per frame. `tools/game/drive.cjs` runs the scenarios of `tools/game/scenarios.cjs` in a headless browser (`release`, `story`, `classes`, `bestiary`, `king`, `panels`, `scene`, `sound`, `flood`, memory tools). `npx vitest run --config tools/game/tune.config.ts` prints fight lengths per class.
