// node optimize.mjs <raw.glb> <out.glb> : reorders, quantizes and meshopt-compresses geometry. Embedded images stay as they are;
// external image URIs (shared building textures) survive because the JSON chunk is patched back after writing.
import { NodeIO } from '@gltf-transform/core'; import { ALL_EXTENSIONS, EXTMeshoptCompression } from '@gltf-transform/extensions';
import { reorder, quantize, dedup } from '@gltf-transform/functions'; import { MeshoptEncoder, MeshoptDecoder } from 'meshoptimizer'; import fs from 'node:fs';
await MeshoptEncoder.ready; await MeshoptDecoder.ready;
export function splitGlb(b) { const jl = b.readUInt32LE(12); return { json: JSON.parse(b.subarray(20, 20 + jl).toString()), bin: b.subarray(28 + jl) }; }
export function joinGlb(json, bin) {
  let j = Buffer.from(JSON.stringify(json)); while (j.length % 4) j = Buffer.concat([j, Buffer.from(' ')]);
  const h = Buffer.alloc(20); h.writeUInt32LE(0x46546C67, 0); h.writeUInt32LE(2, 4); h.writeUInt32LE(28 + j.length + bin.length, 8); h.writeUInt32LE(j.length, 12); h.writeUInt32LE(0x4E4F534A, 16);
  const c = Buffer.alloc(8); c.writeUInt32LE(bin.length, 0); c.writeUInt32LE(0x004E4942, 4); return Buffer.concat([h, j, c, bin]);
}
export async function optimize(src, out, { grid = 1024 } = {}) {
  let { json, bin } = splitGlb(fs.readFileSync(src));
  // strip external textures, remember them by material name
  const ext = {}; const imgs = json.images || []; const isExt = imgs.some(i => i.uri);
  if (isExt) {
    if (imgs.some(i => !i.uri)) throw new Error('mix of embedded and external images: ' + src);
    for (const m of json.materials) { ext[m.name] = structuredClone(m); m.pbrMetallicRoughness = {}; delete m.normalTexture; delete m.occlusionTexture; delete m.emissiveTexture; }
    var keep = { images: json.images, textures: json.textures, samplers: json.samplers };
    delete json.images; delete json.textures; delete json.samplers; json.extensionsUsed = [];
  }
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder });
  const doc = await io.readBinary(new Uint8Array(joinGlb(json, bin)));
  // Positions stay float32 (identity node transforms, so geometries can be instanced directly) but are snapped to a 1/grid metre
  // lattice, which leaves zero mantissa bytes that meshopt compresses almost as well as int16.
  for (const mesh of doc.getRoot().listMeshes()) for (const pr of mesh.listPrimitives()) for (const sem of pr.listSemantics()) {
    const a = pr.getAttribute(sem), arr = a.getArray(); if (!(arr instanceof Float32Array)) continue;
    const g = sem === 'POSITION' ? grid : sem.startsWith('TEXCOORD') ? 4096 : 0; if (g) { const o = arr.map(v => Math.round(v * g) / g); a.setArray(o); }
  }
  await doc.transform(dedup({ propertyTypes: ['Accessor', 'Mesh', 'Texture'] }), reorder({ encoder: MeshoptEncoder, target: 'size' }),
    quantize({ pattern: /^(NORMAL|TANGENT|COLOR)/, quantizeNormal: 8, quantizeColor: 8 }));
  doc.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.FILTER });
  let r = Buffer.from(await io.writeBinary(doc));
  if (isExt) {
    const g = splitGlb(r);
    for (const m of g.json.materials) { const e = ext[m.name]; Object.assign(m, e); }
    Object.assign(g.json, keep); g.json.extensionsUsed = [...new Set([...(g.json.extensionsUsed || []), 'EXT_texture_webp'])];
    r = joinGlb(g.json, g.bin);
  }
  fs.mkdirSync(out.replace(/\/[^/]*$/, ''), { recursive: true }); fs.writeFileSync(out, r); return r.length;
}
if (process.argv[1].endsWith('optimize.mjs')) console.log(process.argv[3], ((await optimize(process.argv[2], process.argv[3])) / 1e6).toFixed(2), 'MB');
