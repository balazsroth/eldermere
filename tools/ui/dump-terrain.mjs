/** Writes the real terrain of the game as raw grids for the map painter.  node tools/ui/dump-terrain.mjs <out dir> */
import { rolldown } from 'rolldown'; import fs from 'node:fs'; import path from 'node:path'; import { pathToFileURL } from 'node:url';
const out = process.argv[2]; fs.mkdirSync(out, { recursive: true }); const root = path.resolve(import.meta.dirname, '../..');
const entry = path.join(out, 'entry.ts');
fs.writeFileSync(entry, `export { terrain, slopeAt, heightAt } from '${root}/src/world/terrain/height'; export { biomeAt } from '${root}/src/world/layout/biome'; export { ROADS, STREAM, PLACES, CURTAIN, BRIDGE } from '${root}/src/world/layout/layout';`);
const b = await rolldown({ input: entry, platform: 'node', resolve: { modules: [path.join(root, 'node_modules')] } }); await b.write({ file: path.join(out, 'terrain.mjs'), format: 'esm' });
const m = await import(pathToFileURL(path.join(out, 'terrain.mjs')).href), T = m.terrain(), N = 1025;
fs.writeFileSync(path.join(out, 'heights.f32'), Buffer.from(T.heights.buffer)); fs.writeFileSync(path.join(out, 'road.f32'), Buffer.from(T.roadDist.buffer)); fs.writeFileSync(path.join(out, 'flow.u8'), Buffer.from(T.flow));
const bio = new Float32Array(N * N * 3); for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const x = i - 512, z = j - 512, q = m.biomeAt(x, z, T.heights[j * N + i], m.slopeAt(x, z)); bio.set([q.old, q.pine, q.grove], (j * N + i) * 3); }
fs.writeFileSync(path.join(out, 'biome.f32'), Buffer.from(bio.buffer));
fs.writeFileSync(path.join(out, 'layout.json'), JSON.stringify({ roads: m.ROADS, stream: m.STREAM, places: m.PLACES, curtain: m.CURTAIN, bridge: m.BRIDGE, streamPts: T.stream.map(p => [p.x, p.z, p.w]), roadPts: T.roads.map(r => ({ id: r.road.id, w: r.road.w, paved: r.road.paved, pts: r.pts.map(p => [p.x, p.z]) })) }));
console.log('ok', T.heights.length);
