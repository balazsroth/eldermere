# Eldermere audio

`createAudio()` (in `index.ts`) implements `AudioApi`. Everything is Web Audio; assets are in
`public/assets/audio` and are described by its `manifest.json`.

## Using it

```ts
import { createAudio, footstepId, MONSTER_SFX, VFX_SFX } from './audio';
const audio = createAudio();
await audio.unlock();                       // call from a click or key press (also self-unlocks on the first one)
audio.setVolumes({ master, music, sfx, ambience });   // 0..1 slider positions
audio.setListener(camera.position, forward);          // every frame; also moves 3D loops
audio.music('explore');                     // idempotent, safe to call every frame
audio.ambience({ place, night, rain, wind, interior });
audio.sfx(footstepId(surface), { at: feet, volume: 0.6 });
const h = audio.loop('fire_travel', { at: projectile.position });  // `at` is followed live
h.stop(0.2);
```

- Ids: `ids.ts` (`SFX_IDS`, `LOOP_IDS`, helpers and the `VFX_SFX` / `MONSTER_SFX` tables). An unknown id warns once and is silent.
- Every one-shot has several variations and a random pitch; do not add your own.
- UI: `sfx('ui_click')` or the short `UiActions.sound` names (`'click'`, `'hover'`, ...).
- Under water is detected from the listener height (below y = 0 and not in an interior). Low health muffles the
  mix while `loop('heartbeat', { volume: severity })` runs, or via `setMuffle({ lowHealth })`.
- `war_cry` has a male and a female id (`warCryId(body)`).

Extras beyond the contract: `setMuffle`, `setHrtf`, `preload(groups?)`, `stats()`, `context`, `dispose()`, and
`setPosition` on loop handles. HRTF panning is on by default only with 8 or more cores; `setHrtf(false)` for low quality.

## How it behaves

- **Buses**: effects, ambience, interface and music, then a soft clipper (no compressor make-up gain).
  World sounds and music pass low-pass filters for water and low health. Generated impulse responses give a crypt and
  a castle reverb, chosen from the `ambience()` state; the convolver is removed from the graph outdoors.
- **Voices**: at most 32 one-shots; each id has its own cap; when full, the lowest priority, quietest voice is
  replaced. Sounds too far away to hear are not started.
- **Music**: calm states play whole pieces (streamed), never the same one twice in a row, with silence between them.
  Fights are sample-accurate loops. Fight music fades in over 0.8 s, holds 1.2 s after the fight and fades over 5 s;
  the calm piece it interrupted resumes where it stopped. A change between calm states must last 2.5 s to count.
  `victory` plays through once before calm music returns.
- **Ambience**: beds cross-fade with time constant 1.5 s, unused beds are released after 20 s, and random one-shots
  (`amb_*`) play around the listener.
- **Loading**: the manifest and the `core` group first (about 0.7 MB), the other groups in the background after unlock.
  Music and beds load when first needed.

## Rebuilding the assets

Scripts are in `tools/audio` (needs ffmpeg, numpy, scipy). Raw downloads stay outside the repository
(`AUDIO_RAW=<dir>` with `fs/`, `packs/`, `music/`).

```
fs_search.py "wolf howl"            find CC0 (--by: CC BY) sounds on Freesound
fetch_fs.py <rawdir> <id> ...       download previews; refuses any licence but CC0 / CC BY
build_sfx.py core combat magic world monsters
build_beds.py
build_music.py
```

Each build step writes `tools/audio/credits/*.json` and merges them into `docs/credits/audio.json`, which holds the
attribution text for every CC BY work. **The game's credits screen must show those `attribution` strings.**

Format: Opus in WebM, no second format. Browsers that cannot decode it (Safari older than about 17) get silence,
not errors.

Tests: `npx vitest run src/audio`. `tools/audio/harness.html` is the page the browser checks use.
