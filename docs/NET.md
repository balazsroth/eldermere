# Multiplayer

Eldermere has no server of its own. The page comes from GitHub Pages (static, HTTPS), so it cannot open plain `ws://`
connections to addresses in the local network. Rooms therefore use WebRTC: one browser hosts and runs the simulation,
up to three others connect to it directly.

```
 guest ──(1) "where is room CDF743?"──► 0.peerjs.com ◄──(1) "I am room CDF743"── host
 guest ◄═══════════(2) direct WebRTC connection, encrypted, inside the LAN══════► host
```

After step 1 the broker sees nothing of the game. No personal data goes there: only the room code and the technical
addresses that the two browsers need to find each other. A short question goes to a STUN server (Google, Cloudflare).

## Files

| File | What |
|---|---|
| `src/net/index.ts` | `createNet(ctx)`: opens, joins and leaves rooms, survives page reloads (`sessionStorage`) |
| `host.ts`, `guest.ts`, `room.ts` | the two sides of a room and their life cycle |
| `transport.ts`, `peer.ts`, `local.ts` | the road: WebRTC, or `BroadcastChannel` between tabs with `?net=local` |
| `channel.ts`, `pack.ts`, `motion.ts` | messages, compact encoding, movement records |
| `feed.ts`, `link.ts` | what the host sends to a guest, and how the guest puts it together |
| `flow.ts` | clock following, jitter buffer, rate limits |
| `guard.ts` | checks of everything a guest sends |
| `code.ts`, `text.ts` | room codes and build id; every message to players (Hungarian, English) |

## Rooms

A code has six characters out of `CDFGHJKMNPQRTWXY34679` (about 86 million rooms; nothing that looks or reads alike).
The address of the host at the broker is `eldermere-v<PROTOCOL>-<code>`. If a code is taken, another one is tried.

Both sides must run the same build, because rules and data have to match. The build id is the hash in the name of the
script file, so nobody has to raise a number. `PROTOCOL` only changes when the greeting itself changes.

`hello` (build, look, level) is answered by `welcome` (id, secret token, seats) or `no` (reason). On `start` every guest
sends its whole character (`enter`), the host adds it to the simulation, the guest gets a full first state, loads the
picture and says `in`. Until then it cannot be touched. Co-op rooms can be joined at any time; the newcomer appears a
few steps behind the host. In an arena room a newcomer waits in the lobby for the next match.

**Losing the connection.** Silence for 9 s or a closed connection means "lost". In the world the character stays for
30 s, untouchable and ignored by monsters, while the guest tries to come back. It returns to the same body without a
loading screen: new `Replicator`, full state, own position kept. After a page reload the same code leads back to the same
body too. When the host is gone for good, guests read why and keep everything they have earned.

**Hidden tabs.** Browsers stop drawing a hidden page. A worker timer in `game.ts` keeps the simulation and the network
of a hidden host running. A computer that goes to sleep does stop, of course.

**Arena.** The match starts when everybody is in, at least after 60 s. After it everyone returns to the lobby with the
connection still open; "start" is the rematch.

## Traffic

Two roads on one connection. The reliable, ordered one carries commands, events and changes of state, the fast one
(`maxRetransmits: 0`, unordered) movement. If the fast road is missing or leads nowhere, movement goes over the reliable
one. A record of movement always holds the full position and is repeated for six ticks, so losses repair themselves.

State is packed in a binary form that remembers words: names of fields and ids cost one or two bytes after their first
use. Messages above 15 KB are cut into pieces. If a guest cannot keep up (64 KB waiting), it gets nothing for a moment
and then one combined change; after 15 s of that it is let go.

Measured in `tests/net-rate.test.ts`, four players against twelve monsters without a pause, per guest:

| | |
|---|---|
| first message | 1.4 KB for a new character, 5.7 KB with 80 items and every quest done |
| a change of the own character (gold, items, experience) | 3.4 KB for that same full character |
| state and events | 6 KB/s |
| movement | 4 KB/s |
| packet headers (UDP, DTLS, SCTP) | about 4 KB/s |
| busiest second | 17 KB |
| from a guest to the host | about 1 KB/s |

Real pages in a browser: 7 KB/s to each guest in a fight of four players against eleven creatures.

## Smoothness

`Follower` learns how the host's clock runs against the own one: the quickest packets of the last three seconds give the
offset, the slowest how long to wait. `link.delay` is usually 50 to 100 ms, rises within a moment when packets come
unevenly (at most 450 ms) and falls slowly. The host plays the movement of guests back through the same kind of buffer,
one pose per tick, so that they run evenly for everybody. Its own body is sent as it was drawn, not as the tick happened
to catch it (`Trace`), and both sides count time in frames that lean toward the real clock (`EvenClock`): without these
two, others seem to tremble. Dodges and blinks of others wait until their delayed bodies get
there; other actions show at once.

A teleport is counted on both sides. The host ignores movement from before a teleport, so nobody jumps back and forth.

`?net=local&netsim=lag:40,jitter:60,loss:5` makes the local road worse on purpose.

## What a guest may do

Everything that arrives is rebuilt from known fields (`guard.ts`); the rest disappears. A guest can only command its own
character. `join`, `leave`, `team`, `arena` and `debug` are not accepted. `away` (a staged scene covers the screen) is
allowed in co-op, for at most 75 s and with a pause of 20 s. Numbers must be finite and in range, ids
must look like ids, names lose control and direction characters and are cut to 20 characters. Broken bytes end the
connection. Commands are limited to 100 per second, data to 60 KB per second (with a reserve for the first character).

Movement faster than 15 m/s (with a reserve of 26 m for leaps) is refused, and the character is put back.

**Limits of trust.** The rules decide damage, prices and loot on the host, but a guest reports which of its blows touched
something and whether it dodged a strike, and it brings its own character file. Somebody who changes the program can
still cheat in these. That is fine among friends on one network; ranked games would need a real server. The host can do
anything in its own world.

## Limits

- **The introduction needs the internet**, also when everybody sits in one room. Once connected, a room survives the loss of
  the internet; only newcomers cannot join then.
- **Client isolation**: guest, hotel and many school networks forbid devices to talk to each other. WebRTC then tries
  the way over the public address, which most routers do not allow either. There is no relay (TURN) server, because a
  free and dependable one does not exist, so such a network cannot be used. A phone hotspot works.
- **Strict firewalls** that block UDP or `0.peerjs.com` stop it as well. A VPN on one of the machines often has the same
  effect.
- Browsers hide local addresses behind random `.local` names, which are found through multicast (mDNS). Networks without
  multicast need the way over the public address.
- `0.peerjs.com` is a free public service without a guarantee.
- Four players at most. The host's computer does the work of the rules; its upload must carry about 15 KB/s per guest.
- A reload of the host's page closes the room for good.

## Trying it out

`tests/net*.test.ts` cover encoding, checks (with random garbage and 60,000 random commands against the rules), rooms,
the arena and traffic, without a browser (`tools/net/harness.ts`).

Real pages: `tools/net/drive.cjs` starts them, `tools/net/scenarios.cjs` plays. `LITE=1` builds the real game in an empty
valley, because a full page takes several gigabytes without a graphics card.

```
LITE=1 OUT=/tmp/lite npx vite build --configLoader runner -c tools/net/vite.config.ts
NODE_PATH=<playwright> DIST=/tmp/lite node tools/net/drive.cjs coop      # arena, four, smooth, hidden
NET=peer NODE_PATH=<playwright> DIST=/tmp/lite node tools/net/drive.cjs trouble   # real broker and WebRTC; also blocked
```

By hand: open the page twice with `?net=local`, or without it on two computers. With `?debug`, `__eldermereNet.room.traffic`
shows bytes, ping and which road is in use.

## Hibaelhárítás játékosoknak

**„Ezzel a kóddal nincs nyitott szoba.”**
Nézd meg a kódot betűről betűre. Nulla, O, egyes, I és L nem fordul elő benne. Ha a házigazda újratöltötte az oldalt, a
szoba megszűnt, kérj tőle új kódot.

**„A szoba megvan, de a két gép nem éri el egymást közvetlenül.”**
1. Legyetek ugyanazon a wifin. A telefon mobilneten nem elég.
2. Ne a vendéghálózatot használjátok: ott az eszközök általában nem láthatják egymást.
3. Kapcsoljátok ki a VPN-t mindkét gépen.
4. A Windows tűzfal első alkalommal rákérdezhet a böngészőre. Engedélyezzétek magánhálózaton.
5. Ha iskolában vagy szállodában vagytok, nyissatok hotspotot az egyik telefonon, és mindenki arra csatlakozzon.

**„Nem érem el a kapcsolatközvetítőt.”**
Megy az internet? Egyes iskolai és céges hálózatok, valamint reklámszűrők letiltják a 0.peerjs.com címet. Próbáljátok meg
hotspotról, vagy kapcsold ki a szűrőt ezen az oldalon.

**„Nem ugyanaz a játékváltozat fut nálatok.”**
Mindketten nyomjatok Ctrl+F5-öt (Macen Cmd+Shift+R), és ugyanarról a címről játsszatok.

**Akadozik a többiek mozgása.**
A legerősebb gép legyen a házigazda, lehetőleg kábeles hálózaton. A házigazda vegye lejjebb a grafikát,
mert az ő gépe számol mindenkinek. Ne fusson közben nagy letöltés a hálózaton.

**Kiestem a játékból.**
A játék fél percig magától próbál visszavinni. Ha közben újratöltötted az oldalt, írd be újra ugyanazt a kódot: ott
folytatod, ahol voltál. Amit szereztél, nem vész el.

**A házigazda gépe elaludt.**
Amíg alszik, mindenkinek áll a világ. Állítsátok be, hogy játék közben ne aludjon el, és ne hajtsátok le a laptopot.
