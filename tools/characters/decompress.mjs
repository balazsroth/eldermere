// Expands meshopt/quantised GLB files into plain float GLBs so the Python pipeline can read them.
// usage: node decompress.mjs <in-dir> <out-dir>
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { dequantize } from '@gltf-transform/functions';
import { MeshoptDecoder } from 'meshoptimizer';
import fs from 'node:fs';
import path from 'node:path';
const [src, dst] = process.argv.slice(2);
await MeshoptDecoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder });
for (const f of fs.readdirSync(src, { recursive: true })) {
  if (!f.endsWith('.glb')) continue;
  const doc = await io.read(path.join(src, f));
  await doc.transform(dequantize());
  for (const e of doc.getRoot().listExtensionsUsed()) if (/meshopt|quantization/i.test(e.extensionName)) e.dispose();
  // animation samplers can still be normalised integers
  for (const a of doc.getRoot().listAnimations()) for (const s of a.listSamplers()) for (const acc of [s.getInput(), s.getOutput()]) {
    if (acc && !(acc.getArray() instanceof Float32Array)) {
      const n = acc.getCount(), k = acc.getElementSize(), out = new Float32Array(n * k), t = [];
      for (let i = 0; i < n; i++) { acc.getElement(i, t); out.set(t, i * k); }
      acc.setNormalized(false).setArray(out);
    }
  }
  const o = path.join(dst, f); fs.mkdirSync(path.dirname(o), { recursive: true });
  await io.write(o, doc);
}
