// Adds simplified LODs, quantises and meshopt-compresses the raw GLB files.
// usage: node pack.mjs <raw.glb> <out.glb> [ratio1 ratio2]   (nodes already named *_LODn are left alone)
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS, EXTMeshoptCompression } from '@gltf-transform/extensions';
import { compactPrimitive, quantize, reorder, weldPrimitive, dedup, prune } from '@gltf-transform/functions';
import { MeshoptDecoder, MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer';
import path from 'node:path';
import fs from 'node:fs';
await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready, MeshoptSimplifier.ready]);
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder });

function simplified(doc, node, ratio, name) {
  const src = node.getMesh().listPrimitives()[0], pos = src.getAttribute('POSITION').getArray(), idx = new Uint32Array(src.getIndices().getArray());
  const nor = src.getAttribute('NORMAL')?.getArray(), uv = src.getAttribute('TEXCOORD_0')?.getArray(), n = pos.length / 3;
  const at = new Float32Array(n * 5); for (let i = 0; i < n; i++) { if (nor) at.set(nor.subarray(i * 3, i * 3 + 3), i * 5); if (uv) at.set(uv.subarray(i * 2, i * 2 + 2), i * 5 + 3); }
  const [out] = MeshoptSimplifier.simplifyWithAttributes(idx, pos, 3, at, 5, [.4, .4, .4, .6, .6], null, Math.floor(idx.length * ratio / 3) * 3, .2, ['LockBorder']);
  const map = new Int32Array(n).fill(-1), used = []; for (const i of out) if (map[i] < 0) { map[i] = used.length; used.push(i); }
  const buf = doc.getRoot().listBuffers()[0], prim = doc.createPrimitive();
  for (const s of src.listSemantics()) {
    const a = src.getAttribute(s), k = a.getElementSize(), A = a.getArray(), B = new A.constructor(used.length * k); used.forEach((v, j) => { for (let c = 0; c < k; c++) B[j * k + c] = A[v * k + c]; });
    prim.setAttribute(s, doc.createAccessor().setType(a.getType()).setArray(B).setNormalized(a.getNormalized()).setBuffer(buf));
  }
  prim.setIndices(doc.createAccessor().setType('SCALAR').setArray(new Uint32Array(out.map((i) => map[i]))).setBuffer(buf));
  const m = doc.createMesh(name).addPrimitive(prim); doc.getRoot().listScenes()[0].addChild(doc.createNode(name).setMesh(m)); return out.length / 3;
}

/** Most triangles the finest level may have, by mesh name; a dressed figure should stay near 45 000 */
const CAPS = [[/^head/, 5600], [/^hands/, 2600], [/^fore/, 520], [/^shins/, 2600], [/^under/, 2200], [/^upper/, 400], [/^eyes/, 760], [/^outfit_LOD0/, 15000], [/^outfit_LOD1/, 5200]], HEAVY = { king: 23000, dknight: 19000, warrior: 17000 };
/** Thins a mesh in place. Eyelids, lips and everything else that moves with an expression keep their vertices. */
function thin(prim, cap) {
  const idx = new Uint32Array(prim.getIndices().getArray()); if (idx.length / 3 <= cap) return; const pos = prim.getAttribute('POSITION').getArray(), nor = prim.getAttribute('NORMAL').getArray(), uv = prim.getAttribute('TEXCOORD_0').getArray(), wt = prim.getAttribute('WEIGHTS_0')?.getArray(), n = pos.length / 3;
  const T = prim.listTargets().slice(0, 1).map((t) => t.getAttribute('POSITION').getArray()), at = new Float32Array(n * 6), lock = new Uint8Array(n);
  for (let i = 0; i < n; i++) { at.set(nor.subarray(i * 3, i * 3 + 3), i * 6); at.set(uv.subarray(i * 2, i * 2 + 2), i * 6 + 3); at[i * 6 + 5] = wt ? wt[i * 4] : 0; for (const t of T) if (Math.hypot(t[i * 3], t[i * 3 + 1], t[i * 3 + 2]) > 0.0006) lock[i] = 1; }
  const [out] = MeshoptSimplifier.simplifyWithAttributes(idx, new Float32Array(pos), 3, at, 6, [.5, .5, .5, 1, 1, .15], T.length ? lock : null, cap * 3, .05, ['LockBorder']); prim.getIndices().setArray(new Uint32Array(out)); compactPrimitive(prim);
}

const [src, dst, r1 = '0.3', r2 = '0.09'] = process.argv.slice(2);
const files = fs.statSync(src).isDirectory() ? fs.readdirSync(src).filter((f) => f.endsWith('.glb')).map((f) => [path.join(src, f), path.join(dst, f)]) : [[src, dst]];
for (const [a, b] of files) {
  if (fs.existsSync(b) && fs.statSync(b).mtimeMs > fs.statSync(a).mtimeMs) continue;
  const doc = await io.read(a); const tris = {}, base = path.basename(a).split('_')[0];
  for (const node of doc.getRoot().listNodes()) { const n = node.getName(), c = CAPS.find(([r]) => r.test(n)); if (c && node.getMesh() && base !== 'golem') thin(node.getMesh().listPrimitives()[0], n === 'outfit_LOD0' ? HEAVY[base] ?? c[1] : c[1]); }
  for (const node of doc.getRoot().listNodes()) {
    const n = node.getName(); if (!node.getMesh()) continue; const t = node.getMesh().listPrimitives()[0].getIndices().getCount() / 3; tris[n] = [t]; if (/_LOD\d$/.test(n)) continue;
    node.setName(`${n}_LOD0`); if (!/^(eyes|fringe)/.test(n)) { const k = base === 'body' ? 1.55 : 1; tris[n].push(simplified(doc, node, +r1 * k, `${n}_LOD1`), simplified(doc, node, +r2 * k, `${n}_LOD2`)); }
  }
  await doc.transform(dedup(), reorder({ encoder: MeshoptEncoder }), quantize({ pattern: /^(POSITION|NORMAL|TEXCOORD|WEIGHTS)(_\d+)?$/, quantizePosition: 14, quantizeNormal: 10, quantizeTexcoord: 14, quantizeWeight: 8, quantizationVolume: 'scene' }));
  doc.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.FILTER });
  fs.mkdirSync(path.dirname(b), { recursive: true }); await io.write(b, doc); console.log(path.basename(b), (fs.statSync(b).size / 1024 | 0) + 'KB', JSON.stringify(tris));
}
