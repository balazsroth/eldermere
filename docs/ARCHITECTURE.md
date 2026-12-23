# Eldermere: architecture

Browser-based third-person fantasy action RPG. Static build (GitHub Pages), TypeScript, Vite,
Three.js (WebGL2), Rapier physics, Preact for the interface, WebRTC (PeerJS) for LAN multiplayer.

## Rules for everyone working here
- Only touch the folders you own. If a shared contract in `src/core/contracts.ts` blocks you, say so; do not edit it yourself.
- Do not commit or push; the lead does. Do not run `git stash`, `git checkout` or `git reset`: the working tree is shared.
- Do not start a server on port 4870 (reserved for the lead). Use the port in your brief, bound to 127.0.0.1.
- Four CPU cores and no GPU are shared by all. Keep long jobs `nice`d, one heavy process at a time per agent.
- Every external asset must be CC0 or CC-BY (never NC, ND, SA, GPL, or "no redistribution"). Record each one in
  `docs/credits/<area>.json`: `{ "name", "author", "source", "license", "usedFor" }`.
- Raw downloads go outside the repository. Only optimised, game-ready files go to `public/assets`.
- All player-visible text is bilingual (`LText`, Hungarian first). Never use an en dash in it.
- Look at what you make. Render it, open the image, criticise it honestly against a modern AA game, improve, repeat.

## Asset formats
- Models: GLB, metres, Y up, facing +Z, meshopt compressed (`EXT_meshopt_compression`), origin on the ground at the centre.
- Textures: WebP (`EXT_texture_webp`), albedo + normal (GL) + ARM (AO/rough/metal). 2k for heroes and terrain, 1k for props.
- LODs: separate nodes named `<name>_LOD0`, `_LOD1`, `_LOD2` in one GLB.
- Size budget: 230 MB for the whole `public/assets`; about 70 MB before the player can walk around.
  Characters 70, environment 95, terrain/building textures 35, audio 25, the rest 5.
- Every folder has a `manifest.json` that lists what is in it; code reads the manifest, never guesses a path.

## Coordinates
- Region is 1024 x 1024 m, x and z in [-512, 512], water level y = 0. North is -Z, east is +X.
- Yaw 0 faces +Z.

| Place | Centre (x, z) | Radius | What |
|---|---|---|---|
| Lake Eldermere (`lake`) | 0, 50 | 170 | The mere; the drowned old town glimmers below the surface |
| Mereford (`mereford`) | -215, 165 | 75 | Fishing village, start of the game, market, inn, smithy, pier |
| Castle Eldermere (`castle`) | 0, -190 | 85 | On a cliff about 48 m above the lake, bridge and gate on the south-west |
| Whisperwood (`whisperwood`) | -310, -90 | 130 | Dense old forest, wolves, spiders, shrine |
| Caer Vael (`caerVael`) | 290, -30 | 75 | Ruined elven towers and standing stones, wraiths, golem |
| Bandit camp (`banditCamp`) | 190, 265 | 50 | Palisade, tents, watch towers |
| The Sunken Crypt (`crypt`) | 235, -285 | 40 | Cave mouth in the northern cliffs; interior is built at y = -300 below the same x, z |
| The Ring (`arena`) | 360, 350 | 45 | Old amphitheatre, PvP arena |

The border is closed by mountains. A road links village, bridge, castle, ruins, camp and arena.

## Story premise
Forty years ago King Aldric drowned his own capital to silence something that spoke from beneath it. The lake kept the
secret. Now the drowned bell rings again every night, and those who hear it walk into the water. The player arrives in
Mereford on such a night. Main quest: the bell, the three wardens' seals (forest, ruins, bandit camp), the castle archive,
the Sunken Crypt, and the Drowned King. Tone: mysterious, melancholic, a little warm in the village. Age rating 12: no gore.

## Folders and owners
| Folder | Owner | Exposes |
|---|---|---|
| `src/core` | lead | contracts, events, settings, i18n, asset loading, main loop |
| `src/world` | world | `createWorld(render, quality): WorldApi` |
| `src/render` | render | `createRender(canvas, quality): RenderApi`, `createVfx(render): VfxApi` |
| `src/characters` | characters | `createCharacters(render): CharacterFactory` |
| `src/game`, `src/data` | gameplay | rules, combat, AI, quests, save, player controller, camera |
| `src/net` | net | transport, room codes, host/client sync, arena |
| `src/ui` | ui | menus, character creator, HUD |
| `src/audio` | audio | `createAudio(): AudioApi` |

## Multiplayer model
- One player hosts. Others join with a room code. Signalling uses the public PeerJS broker, after which data flows directly
  over WebRTC. Star topology, at most 4 players.
- Each client owns the movement of its own character. The host owns monsters, loot, quests, time and weather.
- The attacker's client detects its hits and asks the host to apply them; the host computes damage and broadcasts it.
  Monster attacks are announced by the host and resolved on the victim's client, so dodging feels right.
- Single player is a host with no guests: the same code path.
