// node scan2glb.mjs <raw-models-dir> <env-out-dir> <config.json> [name...]
// Turns Poly Haven glTF scans into game GLBs: picks nodes, builds LODs with meshoptimizer, regrades and packs textures as WebP.
// config entry: { out, items:[{ src, node|nodes, name, scale, rot:[x,y,z]deg, lods:[tris...], child:{name:node,...}, keep }], tex:{src:size}, grade:{sat,mean:[r,g,b],gain}, foliage, sink }
import fs from 'node:fs'; import path from 'node:path'; import sharp from 'sharp'; import { Document, NodeIO } from '@gltf-transform/core'; import { ALL_EXTENSIONS, EXTTextureWebP } from '@gltf-transform/extensions';
import { MeshoptSimplifier, MeshoptEncoder } from 'meshoptimizer'; import { optimize } from './optimize.mjs';
await MeshoptSimplifier.ready; await MeshoptEncoder.ready; MeshoptSimplifier.useExperimentalFeatures = true;
const [,, RAW, OUT, CFG, ...only] = process.argv; const cfg = JSON.parse(fs.readFileSync(CFG));
const T = { 5126: Float32Array, 5125: Uint32Array, 5123: Uint16Array, 5121: Uint8Array }, NC = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 };
const cache = {};
function open(src) {
  if (cache[src]) return cache[src]; const d = path.join(RAW, src), g = JSON.parse(fs.readFileSync(path.join(d, src + '.gltf'))); const buf = fs.readFileSync(path.join(d, g.buffers[0].uri));
  const acc = i => { const a = g.accessors[i], v = g.bufferViews[a.bufferView], o = buf.byteOffset + (v.byteOffset || 0) + (a.byteOffset || 0), n = a.count * NC[a.type], A = T[a.componentType]; return new A(buf.buffer.slice(o, o + n * A.BYTES_PER_ELEMENT)); };
  return cache[src] = { g, acc, d };
}
const m4 = n => { const [x, y, z, w] = n.rotation || [0, 0, 0, 1], s = n.scale || [1, 1, 1], t = n.translation || [0, 0, 0];
  return [(1 - 2 * (y * y + z * z)) * s[0], 2 * (x * y + z * w) * s[0], 2 * (x * z - y * w) * s[0], 0, 2 * (x * y - z * w) * s[1], (1 - 2 * (x * x + z * z)) * s[1], 2 * (y * z + x * w) * s[1], 0, 2 * (x * z + y * w) * s[2], 2 * (y * z - x * w) * s[2], (1 - 2 * (x * x + y * y)) * s[2], 0, ...t, 1]; };
function grab(src, names) { // world-space triangle soup per material
  const { g, acc } = open(src), by = {};
  for (const n of g.nodes) { if (n.mesh === undefined || (names && !names.includes(n.name))) continue; const M = m4(n);
    for (const p of g.meshes[n.mesh].primitives) { const P = acc(p.attributes.POSITION), N = acc(p.attributes.NORMAL), U = acc(p.attributes.TEXCOORD_0), I = acc(p.indices), k = g.materials[p.material].name;
      const nor = new Float32Array(N.length), pos = new Float32Array(P.length);
      for (let i = 0; i < P.length; i += 3) { for (let c = 0; c < 3; c++) { pos[i + c] = M[c] * P[i] + M[4 + c] * P[i + 1] + M[8 + c] * P[i + 2] + M[12 + c]; nor[i + c] = M[c] * N[i] + M[4 + c] * N[i + 1] + M[8 + c] * N[i + 2]; } const l = Math.hypot(nor[i], nor[i + 1], nor[i + 2]) || 1; nor[i] /= l; nor[i + 1] /= l; nor[i + 2] /= l; }
      (by[k] ??= []).push({ pos, nor, uv: U, idx: Uint32Array.from(I) }); } }
  if (!Object.keys(by).length) throw new Error('no nodes ' + src + ' ' + names); const out = {};
  for (const k in by) { let v = 0, t = 0; for (const p of by[k]) { v += p.pos.length / 3; t += p.idx.length; } const r = { pos: new Float32Array(v * 3), nor: new Float32Array(v * 3), uv: new Float32Array(v * 2), idx: new Uint32Array(t) }; let o = 0, q = 0;
    for (const p of by[k]) { r.pos.set(p.pos, o * 3); r.nor.set(p.nor, o * 3); r.uv.set(p.uv, o * 2); for (let i = 0; i < p.idx.length; i++) r.idx[q + i] = p.idx[i] + o; q += p.idx.length; o += p.pos.length / 3; } out[k] = r; }
  return out;
}
function xform(sets, f, fn) { for (const s of sets) for (const k in s) { const { pos, nor } = s[k]; for (let i = 0; i < pos.length; i += 3) { const a = f(pos[i], pos[i + 1], pos[i + 2]); pos[i] = a[0]; pos[i + 1] = a[1]; pos[i + 2] = a[2]; const b = fn(nor[i], nor[i + 1], nor[i + 2]); nor[i] = b[0]; nor[i + 1] = b[1]; nor[i + 2] = b[2]; } } }
function bbox(sets) { const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; for (const s of sets) for (const k in s) { const p = s[k].pos, I = s[k].idx; for (const j of I) for (let c = 0; c < 3; c++) { const v = p[j * 3 + c]; if (v < lo[c]) lo[c] = v; if (v > hi[c]) hi[c] = v; } } return [lo, hi]; }
function reduce(p, target, foliage) {
  let idx = p.idx; if (idx.length / 3 > target) {
    if (foliage) { // drop whole blades/leaves, keep the largest ones
      const n = p.pos.length / 3, par = new Uint32Array(n).map((_, i) => i), f = x => { while (par[x] !== x) x = par[x] = par[par[x]]; return x; };
      const h = new Map(); for (let i = 0; i < n; i++) { const k = p.pos.subarray(i * 3, i * 3 + 3).join(); if (h.has(k)) par[f(i)] = f(h.get(k)); else h.set(k, i); }
      for (let i = 0; i < idx.length; i += 3) { par[f(idx[i])] = f(idx[i + 1]); par[f(idx[i + 1])] = f(idx[i + 2]); }
      // first simplify each blade, borders free
      idx = MeshoptSimplifier.simplify(idx, p.pos, 3, Math.max(target * 3, 3 * Math.floor(idx.length / 9)), .02, [])[0];
      const area = {}; for (let i = 0; i < idx.length; i += 3) { const r = f(idx[i]); area[r] = (area[r] || 0) + 1; } const ks = Object.keys(area); let s = 7; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647; const keep = new Set(); let c = 0; for (const k of ks.map(k => [rnd(), +k]).sort((a, b) => a[0] - b[0])) { if (c + area[k[1]] > target) continue; keep.add(k[1]); c += area[k[1]]; }
      idx = Uint32Array.from([...idx].filter((_, i) => keep.has(f(idx[i - i % 3]))));
    } else {
      const at = new Float32Array(p.pos.length / 3 * 5); for (let i = 0; i < p.pos.length / 3; i++) { at.set(p.nor.subarray(i * 3, i * 3 + 3), i * 5); at[i * 5 + 3] = p.uv[i * 2]; at[i * 5 + 4] = p.uv[i * 2 + 1]; }
      let r = MeshoptSimplifier.simplifyWithAttributes(idx, p.pos, 3, at, 5, [.35, .35, .35, .6, .6], null, target * 3, 1, [])[0];
      if (r.length / 3 > target * 1.5) r = MeshoptSimplifier.simplify(r, p.pos, 3, target * 3, 1, ['Permissive'])[0]; idx = r;
    } }
  const map = new Map(), pos = [], nor = [], uv = [], out = new Uint32Array(idx.length);
  for (let i = 0; i < idx.length; i++) { let j = map.get(idx[i]); if (j === undefined) { j = map.size; map.set(idx[i], j); const v = idx[i]; pos.push(...p.pos.subarray(v * 3, v * 3 + 3)); nor.push(...p.nor.subarray(v * 3, v * 3 + 3)); uv.push(...p.uv.subarray(v * 2, v * 2 + 2)); } out[i] = j; }
  return { pos: new Float32Array(pos), nor: new Float32Array(nor), uv: new Float32Array(uv), idx: out };
}
async function gradeTex(file, size, g = {}, alpha) {
  let im = sharp(file).removeAlpha().resize(size, size, { kernel: 'lanczos3', fit: 'fill' }); const { data, info } = await im.raw().toBuffer({ resolveWithObject: true }); const n = info.width * info.height, c = info.channels; const sat = g.sat ?? 1, gain = g.gain ?? 1; const f = new Float32Array(n * 3), m = [0, 0, 0];
  let A = null; if (alpha) A = (await sharp(alpha).resize(size, size, { fit: 'fill' }).extractChannel(0).raw().toBuffer());
  let cnt = 0; for (let i = 0; i < n; i++) { const r = data[i * c], G = data[i * c + 1 % c], b = data[i * c + 2 % c], l = .2126 * r + .7152 * G + .0722 * b; f[i * 3] = l + (r - l) * sat; f[i * 3 + 1] = l + (G - l) * sat; f[i * 3 + 2] = l + (b - l) * sat; if (!A || A[i] > 128) { cnt++; for (let k = 0; k < 3; k++) m[k] += f[i * 3 + k]; } }
  for (let k = 0; k < 3; k++) m[k] /= cnt; const t = g.mean || m, kk = g.k ?? 1, out = Buffer.alloc(n * (A ? 4 : 3)), C = A ? 4 : 3;
  for (let i = 0; i < n; i++) { for (let k = 0; k < 3; k++) { const s = (1 + kk * (t[k] / m[k] - 1)) * (g.bright ?? 1), mu = m[k] * s; out[i * C + k] = Math.max(3, Math.min(252, mu + (f[i * 3 + k] * s - mu) * gain)); } if (A) out[i * C + 3] = A[i]; }
  return sharp(out, { raw: { width: size, height: size, channels: C } }).webp({ quality: g.q ?? 76, alphaQuality: 70, smartSubsample: true, effort: 5, exact: true }).toBuffer();
}
const report = fs.existsSync(CFG + '.report.json') ? JSON.parse(fs.readFileSync(CFG + '.report.json')) : {};
for (const c of cfg) {
  if (only.length && !only.includes(c.out)) continue; const doc = new Document(); doc.createBuffer(); const scene = doc.createScene(); doc.createExtension(EXTTextureWebP).setRequired(false); const mats = {}, rep = report[c.out] = {};
  const mat = async (src, k) => { if (mats[k]) return mats[k]; const { g, d } = open(src), m = g.materials.find(x => x.name === k), pbr = m.pbrMetallicRoughness || {}, img = t => t && path.join(d, g.images[g.textures[t.index].source].uri); const size = c.size || 1024, tag = (c.names?.[k] || k.replace(/\W+/g, '_').toLowerCase()) + (c.foliage ? '_foliage' : '');
    const M = doc.createMaterial(tag).setRoughnessFactor(1).setMetallicFactor(1); const add = async (f, name, buf) => doc.createTexture(name).setMimeType('image/webp').setImage(new Uint8Array(buf));
    const alb = img(pbr.baseColorTexture), nor = img(m.normalTexture), arm = img(pbr.metallicRoughnessTexture); let al = null; if (alb) { const a = alb.replace(/_diff_2k\.jpg|_diff_1k\.jpg/, '_alpha_2k.png'); if ((c.foliage || c.alpha) && fs.existsSync(a)) al = a; }
    if (alb) M.setBaseColorTexture(await add(0, tag + '_albedo', await gradeTex(alb, size, { ...(c.grade || {}), ...(c.grades?.[k] || {}) }, al)));
    const half = c.nsize || size; if (nor) M.setNormalTexture(await add(0, tag + '_normal', await sharp(nor).resize(half, half, { kernel: 'lanczos3', fit: 'fill' }).webp({ quality: c.nq ?? 76, smartSubsample: true, effort: 5 }).toBuffer()));
    if (arm && !c.noarm) { const t = await add(0, tag + '_arm', await sharp(arm).resize(size / 2, size / 2, { fit: 'fill' }).webp({ quality: 70, effort: 5 }).toBuffer()); M.setMetallicRoughnessTexture(t).setOcclusionTexture(t); } else M.setMetallicFactor(0).setRoughnessFactor(c.rough ?? .9);
    if (al) M.setAlphaMode('MASK').setAlphaCutoff(.45).setDoubleSided(true); if (/glass/.test(k)) { M.setAlphaMode('BLEND').setBaseColorFactor([.8, .85, .8, .25]).setBaseColorTexture(null).setMetallicFactor(0).setRoughnessFactor(.1).setMetallicRoughnessTexture(null).setOcclusionTexture(null); } return mats[k] = M; };
  const acc = (a, t) => doc.createAccessor().setType(t).setArray(a).setBuffer(doc.getRoot().listBuffers()[0]);
  const mesh = async (src, set, name, targetTotal, H) => { const me = doc.createMesh(name); const tot = Object.values(set).reduce((s, p) => s + p.idx.length / 3, 0); let tris = 0;
    for (const k in set) { const want = Math.max(4, Math.round(targetTotal * set[k].idx.length / 3 / tot)); const p = reduce(set[k], want, c.foliage); if (!p.idx.length) continue; tris += p.idx.length / 3; const n = p.pos.length / 3; const pr = doc.createPrimitive().setMaterial(await mat(src, k)).setIndices(acc(p.idx, 'SCALAR'));
      if (c.foliage) { const w = new Float32Array(n * 2), col = new Float32Array(n * 4); for (let i = 0; i < n; i++) { const s = Math.min(1, Math.max(0, p.pos[i * 3 + 1] / H)), r = Math.min(1, Math.hypot(p.pos[i * 3], p.pos[i * 3 + 2]) / H); w[i * 2] = s ** 1.5; w[i * 2 + 1] = Math.min(1, s ** 1.5 + r * .4); const a = .5 + .5 * Math.min(1, s * 1.3 + r * .5); col.set([a, a, a, 1], i * 4);
          let x = p.nor[i * 3] * .45, y = Math.abs(p.nor[i * 3 + 1]) * .45 + .7, z = p.nor[i * 3 + 2] * .45; const l = Math.hypot(x, y, z); p.nor.set([x / l, y / l, z / l], i * 3); } pr.setAttribute("TEXCOORD_1", acc(w, 'VEC2')).setAttribute('COLOR_0', acc(col, 'VEC4')); }
      pr.setAttribute('POSITION', acc(p.pos, 'VEC3')).setAttribute('NORMAL', acc(p.nor, 'VEC3')).setAttribute('TEXCOORD_0', acc(p.uv, 'VEC2')); me.addPrimitive(pr); } return [me, tris]; };
  for (const it of c.items) {
    const nodes = it.nodes || (it.node ? [it.node] : null), main = grab(it.src, nodes), kids = Object.fromEntries(Object.entries(it.child || {}).map(([n, v]) => [n, { set: grab(it.src, [].concat(v.node || v)), pivot: v.pivot }]));
    const all = [main, ...Object.values(kids).map(k => k.set)], s = it.scale || 1; const piv = {}; for (const n in kids) { const nd = open(it.src).g.nodes.find(x => x.name === [].concat(it.child[n].node || it.child[n])[0]); piv[n] = kids[n].pivot || nd.translation || [0, 0, 0]; }
    const [rx, ry, rz] = (it.rot || [0, 0, 0]).map(a => a * Math.PI / 180), R = (x, y, z) => { let a = y * Math.cos(rx) - z * Math.sin(rx), b = y * Math.sin(rx) + z * Math.cos(rx); y = a; z = b; a = x * Math.cos(ry) + z * Math.sin(ry); b = -x * Math.sin(ry) + z * Math.cos(ry); x = a; z = b; a = x * Math.cos(rz) - y * Math.sin(rz); b = x * Math.sin(rz) + y * Math.cos(rz); return [a, b, z]; };
    const S3 = Array.isArray(s) ? s : [s, s, s]; xform(all, (x, y, z) => { const r = R(x, y, z); return [r[0] * S3[0], r[1] * S3[1], r[2] * S3[2]]; }, R);
    for (const n in piv) { const r = R(...piv[n]); piv[n] = [r[0] * S3[0], r[1] * S3[1], r[2] * S3[2]]; }
    let [lo, hi] = bbox(it.keep ? all : [main]); const o = it.origin === 'none' ? [0, 0, 0] : it.origin === 'back' ? [(lo[0] + hi[0]) / 2, lo[1], lo[2]] : it.origin === 'top' ? [(lo[0] + hi[0]) / 2, hi[1], (lo[2] + hi[2]) / 2] : [(lo[0] + hi[0]) / 2, lo[1] + (it.sink || 0) * (hi[1] - lo[1]), (lo[2] + hi[2]) / 2]; const mv = (x, y, z) => [x - o[0], y - o[1], z - o[2]], id = (x, y, z) => [x, y, z];
    xform(all, mv, id); for (const n in piv) { piv[n] = mv(...piv[n]); xform([kids[n].set], (x, y, z) => [x - piv[n][0], y - piv[n][1], z - piv[n][2]], id); }
    [lo, hi] = bbox([main]); const H = hi[1]; const e = rep[it.name] = { size: [0, 1, 2].map(k => +(hi[k] - lo[k]).toFixed(3)), min: lo.map(v => +v.toFixed(3)), max: hi.map(v => +v.toFixed(3)), lods: [], source: it.src };
    for (const [l, target] of it.lods.entries()) { const nm = it.lods.length > 1 ? `${it.name}_LOD${l}` : it.name; const [me, tris] = await mesh(it.src, main, nm, target, H); const nd = doc.createNode(nm).setMesh(me); e.lods.push(tris);
      if (l === 0) for (const n in kids) { const [k, kt] = await mesh(it.src, kids[n].set, n, it.childTris?.[n] || Object.values(kids[n].set).reduce((s, p) => s + p.idx.length / 3, 0) * Math.min(1, target / Object.values(main).reduce((s, p) => s + p.idx.length / 3, 0)), H); nd.addChild(doc.createNode(n).setMesh(k).setTranslation(piv[n])); e.lods[0] += kt; (e.children ??= {})[n] = piv[n].map(v => +v.toFixed(3)); }
      scene.addChild(nd); }
  }
  const tmp = path.join(path.dirname(CFG), 'tmp.glb'); fs.writeFileSync(tmp, await new NodeIO().registerExtensions(ALL_EXTENSIONS).writeBinary(doc)); const size = await optimize(tmp, path.join(OUT, c.out + '.glb'), { grid: c.grid || 2048 }); rep._bytes = size; console.log(c.out, (size / 1e6).toFixed(2), 'MB', Object.entries(rep).filter(([k]) => k[0] !== '_').map(([k, v]) => `${k}:${v.lods.map(Math.round)}`).join(' '));
  fs.writeFileSync(CFG + '.report.json', JSON.stringify(report)); for (const k in cache) delete cache[k];
}
