/** Humanoid character view: body, outfit, hair, weapons, animation, cloth and state effects. */
import { BufferAttribute, BufferGeometry, Color, Group, Matrix4, Object3D, Quaternion, Vector3, type Material, type MeshStandardMaterial, type SkinnedMesh } from 'three';
import type { AnimName, Appearance, CharacterView, ClassId, LocomotionState, PlayOpts, SocketName, WeaponModelId } from '../core/contracts';
import { Animator, type Def, type Stance } from './anim';
import { type Capsule, ClothSet } from './cloth';
import { type Anims, type Manifest, type OutfitInfo, type Rig, Lease, mergeGeometries, reach } from './data';
import { type FxUniforms, depthFor, eyeMaterial, hairMaterial, makeFx, glowMaterial, outfitMaterial, rockMaterial, gloveMaterial, skinMaterial } from './materials';
import { BI, NB, NT, solve, solveFrom } from './pose';
import { type Arr, clamp, compose, damp, qAxis, qBetween, qBlend, qMul, qMulInvA, qNorm, qRot, smooth } from './quat';
import { DirectSkeleton, skinned } from './skeleton';
import { REST, Weapon } from './weapons';

export interface HumanSpec { race: string; body: 'm' | 'f'; face: number; skin: number; hair: number; hairColor: number; beard: number; eyes: number; dye: number; outfit: string; scale?: number; stance?: Stance; idle?: string; eyeGlow?: number; age?: number; /** drowned flesh */ rot?: number; /** fills the screen: gets the full textures */ near?: boolean; /** size of the head */ head?: number; /** always see-through, 0..1 */ ghost?: number; /** hovers this high above the ground */ float?: number; /** arms held away from a wide body, radians */ wide?: number; /** other clips for some actions */ moves?: Partial<Record<AnimName, Def>> }

const t4 = new Float32Array(16), t3 = new Float32Array(6), vA = new Vector3(), vB = new Vector3(), qA = new Quaternion(), mA = new Matrix4();
const qB = new Quaternion(), qC = new Quaternion(), mB = new Matrix4(), vX = new Vector3(), vY = new Vector3(), vZ = new Vector3(), vU = new Vector3(), vF = new Vector3(), vD = new Vector3();
type V3 = [number, number, number]; type CastKey = [number, V3, V3, V3];
const PUSH: CastKey[] = [[0, [-0.35, -0.80, -0.25], [-0.10, 0.45, 0.85], [-0.05, 1, -0.25]], [0.34, [-0.35, -0.80, -0.25], [-0.10, 0.45, 0.85], [-0.05, 1, -0.25]], [0.52, [-0.08, -0.42, 0.90], [0.10, 0.12, 0.98], [0.05, 0.72, 0.70]], [1, [-0.12, -0.50, 0.85], [0.08, 0.10, 0.98], [0.04, 0.80, 0.60]]];
const SWEEP: CastKey[] = [[0, [-0.60, -0.70, 0.10], [-0.75, 0.30, 0.60], [-0.45, 1, 0.05]], [0.34, [-0.65, -0.60, 0.05], [-0.80, 0.35, 0.50], [-0.55, 1, 0.05]], [0.55, [-0.05, -0.45, 0.88], [0.35, 0.15, 0.92], [0.30, 0.80, 0.60]], [1, [-0.10, -0.50, 0.85], [0.25, 0.10, 0.96], [0.20, 0.85, 0.50]]];
const SLAM: CastKey[] = [[0, [-0.42, 0.05, 0.78], [-0.05, 0.62, 0.78], [-0.08, 1, -0.05]], [0.42, [-0.36, 0.42, 0.80], [-0.02, 0.58, 0.82], [-0.05, 1, -0.08]], [0.56, [-0.18, -0.72, 0.62], [0.02, -0.30, 0.95], [0, 1, 0.12]], [1, [-0.20, -0.76, 0.58], [0.02, -0.26, 0.96], [0, 1, 0.10]]];
const RAISE: CastKey[] = [[0, [-0.40, -0.10, 0.75], [-0.05, 0.85, 0.45], [-0.05, 1, 0.05]], [0.35, [-0.36, 0.45, 0.80], [-0.02, 0.56, 0.83], [-0.03, 1, 0.02]], [1, [-0.36, 0.43, 0.80], [-0.02, 0.54, 0.83], [-0.03, 1, 0.02]]];
const HOLD: CastKey[] = [[0, [-0.16, -0.50, 0.80], [0.05, 0.16, 0.97], [0.03, 0.78, 0.62]], [1, [-0.16, -0.50, 0.80], [0.05, 0.16, 0.97], [0.03, 0.78, 0.62]]];
const CASTS: Partial<Record<AnimName, CastKey[]>> = { cast1: PUSH, cast2: SWEEP, castHeavy: SLAM, castUp: RAISE, channel: HOLD };
const CURL = [[0.58, 1.28, 0.70], [1.12, 1.19, 0.92], [1.22, 0.95, 0.95], [1.12, 0.85, 0.6]], THUMB = [[-0.750, -0.660, 0.043, 0.867], [0.5064, 0.002, 0.8623, 0.85], [0.5064, 0.002, 0.8623, 0.12]];
const frame = (x: Vector3, up: Vector3) => { vX.copy(x); vY.copy(up).addScaledVector(vX, -up.dot(vX)).normalize(); vZ.crossVectors(vX, vY); return mB.makeBasis(vX, vY, vZ); };
const hex = (s: string) => new Color(s);

/** Rotates bone b (its local value) by a world-space quaternion t4[at..], given the parent's world rotation */
function worldTurn(q: Arr, W: Arr, parents: number[], b: number, at: number) {
  const p = parents[b]; qMulInvA(t4, 8, W, p * 4, t4, at); qMul(t4, 8, t4, 8, W, p * 4); qMul(t4, 8, t4, 8, q, b * 4); q[b * 4] = t4[8]; q[b * 4 + 1] = t4[9]; q[b * 4 + 2] = t4[10]; q[b * 4 + 3] = t4[11]; qNorm(q, b * 4);
}

/** Moves hair modelled on the reference head to another skull */
function warpHair(g: BufferGeometry, a: number[] | undefined): BufferGeometry {
  const o = g.clone(), p = o.getAttribute('position') as BufferAttribute, n = p.count, d = p.array as Float32Array;
  if (a) for (let i = 0; i < n; i++) { const x = d[i * 3], y = d[i * 3 + 1], z = d[i * 3 + 2]; for (let k = 0; k < 3; k++) d[i * 3 + k] = a[k * 4] * x + a[k * 4 + 1] * y + a[k * 4 + 2] * z + a[k * 4 + 3]; }
  if (!o.getAttribute('skinIndex')) { const j = new Uint8Array(n * 4), w = new Float32Array(n * 4); for (let i = 0; i < n; i++) { j[i * 4] = BI.head; w[i * 4] = 1; } o.setAttribute('skinIndex', new BufferAttribute(j, 4)); o.setAttribute('skinWeight', new BufferAttribute(w, 4)); }
  o.computeBoundingSphere(); return o;
}

/**
 * How far each vertex steps back when drawn (0..1 of 7.5 cm), so that an outer layer always covers what lies under it:
 * what the legs wear under skirts and coats, plates under a cloak, mail under a breastplate, sleeves under a shoulder cape.
 */
const CAPED = new Set(['gown', 'cleric', 'warlock', 'rogue', 'bandit']);
function layered(g: BufferGeometry | undefined, o: OutfitInfo, key: string, height: number): BufferGeometry | undefined {
  if (!g || g.getAttribute('chrLayer')) return g; const j = g.getAttribute('skinIndex'), w = g.getAttribute('skinWeight'), p = g.getAttribute('position'), n = p.count, f = new Float32Array(n), k = height / 1.8;
  for (let i = 0; i < n; i++) { let s = 0; for (let c = 0; c < 4; c++) { const b = j.getComponent(i, c); if (b >= BI.thighL && b < NB) s += w.getComponent(i, c); } f[i] = smooth(0.1, 0.5, s) * smooth(0.17 * k, 0.32 * k, p.getY(i)); }
  if (o.plates || CAPED.has(o.id)) {
    // pieces are separate shells: find the ones that hang on the cloak's and on the mail's bones
    const up = new Int32Array(n).map((_, i) => i), top = (i: number) => { while (up[i] !== i) i = up[i] = up[up[i]]; return i; }, ix = g.index!, at = new Map<string, number>(); for (let i = 0; i < ix.count; i += 3) { const a = top(ix.getX(i)); up[top(ix.getX(i + 1))] = a; up[top(ix.getX(i + 2))] = a; }
    for (let i = 0; i < n; i++) { const q = `${Math.round(p.getX(i) * 2e4)},${Math.round(p.getY(i) * 2e4)},${Math.round(p.getZ(i) * 2e4)}`, e = at.get(q); if (e === undefined) at.set(q, i); else up[top(i)] = top(e); }
    const kin = (name: string) => { let first = NB + NT; const out = new Set<number>(); for (const c of o.chains[key] ?? []) { const m = c.joints.length * c.segs; if (c.name === name) for (let i = 0; i < n; i++) for (let q = 0; q < 4; q++) { const b = j.getComponent(i, q); if (b >= first && b < first + m && w.getComponent(i, q) > 0.05) out.add(top(i)); } first += m; } return out; };
    const arm = (i: number, lo: boolean) => { let a = 0; for (let c = 0; c < 4; c++) { const b = j.getComponent(i, c); if (lo ? b === BI.lowerL || b === BI.lowerR || (b >= NB && b < NB + NT && (b - NB) % 3 < 2) : (b > BI.clavL && b < BI.clavR) || (b > BI.clavR && b < BI.thighL) || (b >= NB && b < NB + NT)) a += w.getComponent(i, c); } return a; };
    if (!o.plates) { const sleeves = new Set<number>(); for (let i = 0; i < n; i++) if (arm(i, true) > 0.6) sleeves.add(top(i)); for (let i = 0; i < n; i++) if (sleeves.has(top(i))) f[i] = Math.max(f[i], o.show.includes('fore') ? (arm(i, true) < 0.5 ? 0.55 * smooth(1.305 * k, 1.35 * k, p.getY(i)) : 0) : 0.35); }
    else {
    const cape = kin('cape'), mail = kin('mail'), y1 = o.plates * k, y0 = 0.50 * k, leg = new Map<number, number>();
    // plates that hang from the hip and the thigh together stay outside the mail, unlike the hose and the plates on the leg itself
    for (let i = 0; i < n; i++) { let q = 0; for (let c = 0; c < 4; c++) { const b = j.getComponent(i, c); if (b >= BI.thighL && b < NB) q += w.getComponent(i, c); } const t = top(i); leg.set(t, Math.max(leg.get(t) ?? 0, q)); }
    for (let i = 0; i < n; i++) { const t = top(i), y = p.getY(i); if (cape.has(t)) { f[i] = 0; continue; } if ((leg.get(t) ?? 0) < 0.7) f[i] = 0; if (mail.has(t)) f[i] = Math.max(f[i], 0.6 * smooth(y0, y0 + 0.06 * k, y) * smooth(1.40 * k, 1.30 * k, y)); const a = arm(i, false);
      f[i] = Math.max(f[i], smooth(-0.015 * k, -0.055 * k, p.getZ(i)) * (1 - smooth(0.05, 0.3, a)) * smooth(y1, y1 - 0.03 * k, y) * smooth(0.28 * k, 0.45 * k, y)); }
    }
  }
  g.setAttribute('chrLayer', new BufferAttribute(f, 1)); return g;
}

const told = new Set<string>();
export function warnOnce(key: string, text: string) { if (!told.has(key)) { told.add(key); console.warn(`[characters] ${text}`); } }
/** Height of a race next to a human, for a stand-in body */
const STATURE: Record<string, number> = { human: 1, elf: 1.05, dwarf: 0.76, halfling: 0.66, orc: 1.12 };
/** Dark leather, corroded steel and black cloth are lifted a little, so that their pieces can be told apart in the shade */
const GAIN: Record<string, number> = { dknight: 1.7, king: 1.6, wraith: 1.6, rogue: 1.35, warlock: 1.35, bandit: 1.25, rags: 1.15 };
/** Which outfits come closest when one is not finished */
const NEAR: Record<string, string[]> = { wizard: ['warlock', 'cleric'], warlock: ['wizard', 'cleric'], cleric: ['wizard', 'warrior', 'warlock'], warrior: ['cleric', 'ranger', 'rogue'], ranger: ['rogue', 'warrior'], rogue: ['ranger', 'warrior'] };
/** Swaps parts that are not on disk yet for the nearest finished ones */
export function finished(m: Manifest, rigs: Record<string, Rig>, spec: HumanSpec): HumanSpec {
  const s = { ...spec }, has = (r: string, b: string) => m.bodies.includes(`${r}_${b}`) && `${r}_${b}` in rigs;
  if (!has(s.race, s.body)) { const race = has('human', s.body) ? 'human' : m.bodies[0].split('_')[0], body = has(race, s.body) ? s.body : (m.bodies[0].split('_')[1] as 'm' | 'f'); warnOnce(`body ${s.race}_${s.body}`, `body ${s.race}_${s.body} is not finished, using ${race}_${body}`); s.scale = ((s.scale ?? 1) * (STATURE[s.race] ?? 1)) / (STATURE[race] ?? 1); s.race = race; s.body = body; }
  const key = `${s.race}_${s.body}`, wears = (o: string) => m.wears[o]?.includes(key);
  if (s.outfit !== 'bare' && !wears(s.outfit)) { const o = [...(NEAR[s.outfit] ?? []), ...Object.keys(m.wears)].find(wears) ?? ''; warnOnce(`outfit ${s.outfit} ${key}`, `outfit ${s.outfit} for ${key} is not finished, using ${o || 'underclothes'}`); s.outfit = o; }
  return s;
}

export class Human implements CharacterView {
  readonly root = new Group(); height = 1.8;
  readonly fx: FxUniforms = makeFx(); protected anim!: Animator; protected rig!: Rig;
  private parents!: number[]; private off!: Arr; private align!: Arr; private bind!: Arr;
  private readonly q = new Float32Array(NB * 4); private readonly W = new Float32Array(NB * 4); private readonly P = new Float32Array(NB * 3); private readonly S = new Float32Array((NB + NT) * 4);
  private skel!: DirectSkeleton; private cloths: ClothSet[] = []; private caps: Capsule[] = [];
  private lods: SkinnedMesh[][] = [[], [], []]; private lod = 0; private readonly sockets = {} as Record<SocketName, Object3D>;
  private main: Weapon | null = null; private offW: Weapon | null = null; private pair: Weapon | null = null; private drawn = true; private wanted: [WeaponModelId, WeaponModelId] = ['none', 'none']; private wantKey = 0;
  private look: Vector3 | null = null; private lookYaw = 0; private lookPitch = 0; private lookW = 0; private blinkT = 2 + Math.random() * 3; private talkT = 0; private time = Math.random() * 20;
  private carryW = 0; private relaxW = 0; private castW = 0; private castK: CastKey[] | null = null; private skipped = 0; private frame = Math.floor(Math.random() * 8); private grip = new Float32Array(2); private ankleRest = 0; private ballRest = 0; private morphs: SkinnedMesh[] = []; private spec!: HumanSpec; private disposed = false; private scale = 1;
  protected readonly gripQ = { R: new Quaternion(), L: new Quaternion(), Rp: new Vector3(), Lp: new Vector3() };
  private own: Material[] = []; private lease: Lease | null = null;

  constructor(protected readonly m: Manifest, protected readonly rigs: Record<string, Rig>, protected readonly anims: Anims) {
    for (const n of ['handR', 'handL', 'back', 'hip', 'head', 'chest'] as const) { const o = new Object3D(); o.name = n; o.matrixAutoUpdate = false; this.sockets[n] = o; this.root.add(o); }
  }

  async build(wanted: HumanSpec): Promise<this> { const use = new Lease(!!wanted.near); try { return await this.make(wanted, use); } catch (e) { use.release(); throw e; } }
  private async make(wanted: HumanSpec, use: Lease): Promise<this> {
    const { m } = this, spec = finished(m, this.rigs, wanted), key = `${spec.race}_${spec.body}`, rig = this.rigs[key], outfit = m.outfits[spec.outfit], n = NB;
    const sets = m.skinSet[key], set = sets[Math.min(spec.age ?? (spec.face === 1 ? sets.length - 1 : 0), sets.length - 1)], sex = spec.body, tx = (p: string, s = false) => use.tex(p, s);
    const hooded = outfit?.headgear === 'hood', bare = !!(outfit?.nobody || outfit?.nohead), hairId = bare ? 'none' : hooded && spec.hair % m.hair[sex].length ? (sex === 'm' ? 'crop' : 'bob') : m.hair[sex][spec.hair % m.hair[sex].length], beardId = bare ? 'none' : sex === 'm' ? m.beards.m[spec.beard % m.beards.m.length] : 'none', hasHair = hairId !== 'none', hasBeard = beardId !== 'none' && beardId !== 'stubble';
    const chin = m.bearded && !m.bearded.includes(key) ? 'human_m' : key;
    const [body, og, oTex, sTex, mask, eyeT, fringeT, hairG, beardG, hairT, weave] = await Promise.all([
      use.geo(`body/body_${key}.glb`), outfit ? use.geo(`outfit/${outfit.id}_${key}.glb`) : null, outfit && !outfit.rock ? Promise.all([tx(`outfit/${outfit.tex}_albedo.webp`, true), tx(`outfit/${outfit.tex}_normal.webp`), tx(`outfit/${outfit.tex}_arm.webp`), tx(`outfit/${outfit.tex}_mask.webp`)]) : null,
      Promise.all([tx(`skin/${set}_albedo.webp`, true), tx(`skin/${set}_normal.webp`), tx(`skin/${set}_arm.webp`)]), tx(`skin/${sex}_mask.webp`), tx('skin/eye.webp', true), tx('skin/fringe.webp'),
      hasHair ? use.geo(`hair/${hairId}.glb`) : null, hasBeard ? use.geo(`hair/beard_${beardId}_${chin}.glb`) : null, hasHair || hasBeard ? tx('hair/strands.webp') : null, outfit && !outfit.rock ? tx('outfit/weave.webp') : null]);
    const rockT = outfit?.rock ? await Promise.all([use.tex('outfit/rock_albedo.webp', true, true), use.tex('outfit/rock_normal.webp', false, true), use.tex('outfit/rock_arm.webp', false, true)]) : null;
    if (this.disposed) { use.release(); return this; }
    // ---- rig
    this.clearMeshes(); this.lease?.release(); this.lease = use; this.spec = spec; this.rig = rig; this.scale = spec.scale ?? 1; this.height = rig.height * this.scale; this.root.scale.setScalar(this.scale);
    const flat = (a: number[][]) => new Float32Array(a.flat()); this.off = flat(rig.offsets); this.align = flat(rig.align); this.bind = flat(rig.joints); this.parents = this.anims.index.parents;
    const chains = outfit?.chains[key] ?? []; let first = 0; this.cloths = chains.map((c) => { const s = new ClothSet(c, Math.max(0, this.anims.index.bones.indexOf(c.parent)), first); first += s.bones; return s; });
    this.skel = new DirectSkeleton(n + NT + first); const h = rig.height;
    this.caps = [{ a: BI.thighL, b: BI.calfL, r: h * 0.052 }, { a: BI.thighR, b: BI.calfR, r: h * 0.052 }, { a: BI.calfL, b: BI.footL, r: h * 0.036 }, { a: BI.calfR, b: BI.footR, r: h * 0.036 }];
    const old = this.anim, keep = old && old.leg === rig.leg ? old : null; this.anim = keep ?? new Animator(this.anims, rig.leg); this.anim.defs = spec.moves ?? {}; this.anim.female = spec.body === 'f'; this.anim.idleClip = spec.idle ?? null; if (spec.stance) this.anim.stance = spec.stance;
    this.restPose();
    // ---- materials
    const sk = m.skins[spec.race], tone = sk[spec.skin % sk.length], hc = hex(m.hairColors[spec.hairColor % m.hairColors.length].color), bald = !hasHair, dye = (outfit?.dyes[spec.dye % outfit.dyes.length] ?? ['#777777', '#555555']) as [string, string];
    const skin = skinMaterial({ albedo: sTex[0], normal: sTex[1], arm: sTex[2], mask }, { tone: new Vector3().fromArray(tone.tone), gamma: tone.gamma, hair: hc, scalp: bald ? 0.25 : 1, rot: spec.rot, stubble: beardId === 'stubble' ? 0.85 : hasBeard ? 0.7 : spec.body === 'm' && spec.race !== 'elf' && spec.race !== 'orc' ? 0.18 : 0 }, this.fx);
    skin.normalScale.multiplyScalar(/old/.test(set) ? 0.45 : /mid/.test(set) ? 0.65 : 0.8); const eye = eyeMaterial(eyeT, hex(m.eyes[spec.eyes % m.eyes.length].color), this.fx, spec.eyeGlow ?? 0), mats: Material[] = [skin, eye];
    const oMat = outfit && rockT ? rockMaterial({ albedo: rockT[0], normal: rockT[1], arm: rockT[2] }, hex(dye[0]), hex(dye[1]), this.fx) : outfit && oTex ? outfitMaterial({ albedo: oTex[0], normal: oTex[1], arm: oTex[2], mask: oTex[3], detail: weave ?? undefined }, hex(dye[0]), hex(dye[1]), hex(outfit.emissive ?? '#000000').multiplyScalar(1.6), this.fx, outfit.texel) : null; if (oMat) { oMat.color.multiplyScalar(GAIN[spec.outfit] ?? 1); mats.push(oMat); }
    const glow = outfit?.rock ? glowMaterial(hex(outfit.emissive ?? '#5fd0ff').multiplyScalar(5), this.fx) : null; if (glow) mats.push(glow); if (outfit?.hem) this.fx.uChrHem.value.set(outfit.hem[0], outfit.hem[1]); else this.fx.uChrHem.value.set(-9, -8);
    const gMat = outfit?.gloves ? gloveMaterial(sTex[1], hex(outfit.gloves[0]), outfit.gloves[1], this.fx) : null; if (gMat) mats.push(gMat);
    const c = outfit?.crush?.[key]; if (c) { this.fx.uChrCrushC.value.set(c[0], c[1], c[2], c[3]); const hd = outfit!.headgear === 'hood' ? 0.94 : 1; this.fx.uChrCrushR.value.set(c[4] * hd, c[5] * hd, c[6] * hd, hd < 1 ? 2 : 1); } else this.fx.uChrCrushR.value.w = 0;
    // ---- meshes
    const plain = depthFor(this.fx, null, 0); mats.push(plain);
    const add = (l: number, g: BufferGeometry | undefined, mat: Material, order = 0, depth: Material | null = plain) => { if (!g) return null; const me = skinned(g, mat, this.skel, h); me.renderOrder = order; if (depth) me.customDepthMaterial = depth; else me.castShadow = false; if (g.userData.morphs) { me.updateMorphTargets(); if (l === 0) this.morphs.push(me); } this.lods[l].push(me); this.root.add(me); return me; };
    const shown = outfit?.show ?? ['hands', 'fore', 'upper', 'shins', 'under'], face = spec.face % 4;
    for (let l = 0; l < 3; l++) {
      const gl = outfit?.gloves, show = shown.filter((x) => !gl || x !== 'hands'), k = `${key}:${bare ? '-' : face}:${show.join()}:${l}`, parts = [bare ? null : body.get(`head${face}_LOD${l}`)!, ...show.map((s) => body.get(`${s}_LOD${l}`)!)].filter((x): x is BufferGeometry => !!x), merged = parts.length ? await use.get(`body:${k}`, () => mergeGeometries(parts), (g) => g.dispose()) : null; if (merged) add(l, merged, skin);
      if (gMat) add(l, body.get(`hands_LOD${l}`), gMat); if (l < 2 && !bare) add(l, body.get(`eyes${face}_LOD0`), eye, 0, null); if (glow && l < 2 && og) add(l, og.get('glow_LOD0'), glow, 0, null); if (oMat && og) add(l, layered(og.get(`LOD${l}`) ?? og.get(`outfit_LOD${l}`), outfit, key, h), oMat);
    }
    const strands = (tex: import('three').Texture, col: Color, g: [number, BufferGeometry | undefined][], soft: BufferGeometry | undefined, tip = 0.1, nape?: number, root = true) => {
      const m0 = hairMaterial(tex, col, this.fx, 0, { tip, nape, root }), m1 = soft ? hairMaterial(tex, col, this.fx, 1, { tip, nape, root }) : null, d = depthFor(this.fx, tex, 0.5, g.length > 1 ? 0.014 : 0); mats.push(m0, d);          // locks do not shade their neighbours
      if (m1) mats.push(m1);
      for (const [l, geo] of g) add(l, geo, m0, 1, d); if (m1) add(0, soft, m1, 2, null);          // the outer strands once more, with soft edges
    };
    if (!bare) strands(fringeT, hc.clone().multiplyScalar(0.55), [[0, body.get(`fringe${face}_LOD0`)]], body.get(`fringe${face}_LOD0`), 0, undefined, false);
    const wk = `${key}`; if (hairG && hairT) { const w = await use.get(`hair:${hairId}:${wk}`, () => ['hair_LOD0', 'hair_LOD1', 'hair_LOD2', 'soft_LOD0'].map((n) => { const g = hairG.get(n); return g && warpHair(g, rig.hair); }), (l) => l.forEach((g) => g?.dispose())); strands(hairT, hc, w.slice(0, 3).map((g, l) => [l, g] as [number, BufferGeometry | undefined]), w[3], undefined, /crop|parted|swept|topknot/.test(hairId) ? rig.eyes[0][0][1] - 0.075 * (h / 1.8) : undefined); }
    if (beardG && hairT) { const own = chin === key, w = await use.get(`beard:${beardId}:${key}:${face}`, () => ['LOD0', 'LOD1', 'LOD2', 'soft_LOD0'].map((n) => { const g = beardG.get(`${chin}_${face}_${n}`); return own ? g : g && warpHair(g, rig.hair); }), (l) => l.forEach((g) => g?.dispose())); strands(hairT, hc.clone().multiplyScalar(0.9), w.slice(0, 3).map((g, l) => [l, g] as [number, BufferGeometry | undefined]), w[3], undefined, undefined, false); }
    if (spec.ghost) this.setEffect('stealth', 0);
    this.own = mats; this.setLodVisible(this.lod, true); for (const s of this.cloths) s.reset(); this.root.updateMatrixWorld(true); this.pose(0, true); return this;
  }

  private clearMeshes() { for (const l of this.lods) { for (const me of l) this.root.remove(me); l.length = 0; } this.morphs.length = 0; for (const m of this.own) m.dispose(); this.own = []; this.skel?.dispose(); }
  private setLodVisible(l: number, force = false) { if (l === this.lod && !force) return; this.lod = l; this.lods.forEach((s, i) => s.forEach((m) => { m.visible = i === l; })); for (const w of [this.main, this.offW, this.pair]) w?.setLod(l); }

  /** Grip frames in the T-pose: +Y along the weapon, +Z out of the back of the hand, origin in the palm */
  private restPose() {
    const id = new Float32Array(NB * 4); for (let i = 0; i < NB; i++) id[i * 4 + 3] = 1; solve(this.parents, this.off, id, this.W, this.P, this.off[0], this.off[1], this.off[2]);
    this.ankleRest = this.P[BI.footL * 3 + 1]; this.ballRest = this.P[BI.ballL * 3 + 1]; const s = this.rig.height / 1.8;
    const J = (b: number, v: Vector3) => v.set(this.P[b * 3], this.P[b * 3 + 1], this.P[b * 3 + 2]), a = new Vector3(), b = new Vector3(), h = new Vector3(), mid = new Vector3(), x = new Vector3(), y = new Vector3(), z = new Vector3();
    for (const [side, hand, idx, pin, m1, q, p] of [['R', BI.handR, BI.indexR, BI.pinkyR, BI.middleR, this.gripQ.R, this.gripQ.Rp], ['L', BI.handL, BI.indexL, BI.pinkyL, BI.middleL, this.gripQ.L, this.gripQ.Lp]] as const) {
      J(idx, a); J(pin, b); J(hand, h); J(m1, mid); x.subVectors(mid, h).normalize(); y.subVectors(a, b).normalize(); y.addScaledVector(x, 0.22).normalize(); z.crossVectors(x, y).normalize(); if (z.y < 0) z.negate(); x.crossVectors(y, z);
      mA.makeBasis(x, y, z); q.setFromRotationMatrix(mA); p.copy(mid).lerp(h, 0.16).addScaledVector(z, -0.030 * s).sub(h); void side;
    }
  }

  // -------------------------------------------------------------- per frame
  setLocomotion(s: LocomotionState): void { Object.assign(this.anim.loco, s); }
  play(name: AnimName, opts?: PlayOpts): Promise<void> { return this.anim.play(name, opts); }
  stopAction(fade?: number): void { this.anim.stop(fade); }
  isPlaying(name?: AnimName): boolean { return this.anim.isPlaying(name); }
  lookAt(t: Vector3 | null): void { this.look = t; }
  socket(name: SocketName): Object3D { return this.sockets[name]; }
  /** Moves the mouth for the given time */
  speak(seconds: number) { this.talkT = Math.max(this.talkT, seconds); }

  update(dt: number, dist: number): void {
    this.time += dt; this.fx.uChrTime.value = this.time; this.skipped += dt; this.frame++; const far = dist / reach(); this.setLodVisible(far < 9 ? 0 : far < 32 ? 1 : 2);
    const every = dist < 18 ? 1 : dist < 40 ? 2 : dist < 80 ? 4 : 8; if (this.frame % every) return;
    const d = Math.min(this.skipped, 0.25); this.skipped = 0; this.anim.update(d); this.root.updateWorldMatrix(true, false); this.pose(d, dist < 28); this.face(d, dist);
  }
  /** Settles the pose for still pictures */
  settle(seconds: number, step = 1 / 60) { this.root.updateWorldMatrix(true, false); for (let t = 0; t < seconds; t += step) { this.time += step; this.anim.update(step); this.pose(step, true); } this.face(step, 1); }

  private face(dt: number, dist: number) {
    if (dist > 14 || !this.morphs.length) return; this.blinkT -= dt; const dead = this.anim.current() === 'death', b = this.blinkT < 0 ? Math.sin(Math.min(1, -this.blinkT / 0.16) * Math.PI) : 0; if (this.blinkT < -0.16) this.blinkT = 1.8 + Math.random() * 4.2;
    this.talkT = Math.max(0, this.talkT - dt); const talk = this.talkT > 0 ? Math.min(1, this.talkT * 4) * (0.30 + 0.30 * Math.sin(this.time * 17) * Math.sin(this.time * 7.3 + 1)) : 0, eff = this.anim.actionWeight * (this.anim.current() && !['talk', 'interact', 'drink', 'sit'].includes(this.anim.current()!) ? 1 : 0);
    for (const m of this.morphs) { const d = m.morphTargetDictionary!, i = m.morphTargetInfluences!; if (d.blink !== undefined) i[d.blink] = dead ? 0.95 : Math.max(b, eff ? 0 : 0.13 * (1 - (this.anim.loco.combat ? 1 : 0))); if (d.jaw !== undefined) i[d.jaw] = Math.max(talk, eff * 0.12); if (d.smile !== undefined) i[d.smile] = this.talkT > 0 ? 0.25 : this.anim.loco.combat || eff ? 0.03 : this.spec.body === 'f' ? 0.20 : 0.10; if (d.brow !== undefined) i[d.brow] = Math.max(eff * 0.7, this.anim.loco.combat ? 0.35 : 0); }
  }

  private pose(dt: number, simulate: boolean): void {
    const { q, W, P, S, parents, off, anim, rig } = this, src = anim.pose, leg = rig.leg; q.set(src.q); const act = anim.lowerWeight;
    // travel direction: turn the pelvis, turn the spine back
    const yaw = anim.legYaw * (1 - act); if (Math.abs(yaw) > 1e-3) { qAxis(t4, 0, 0, 1, 0, yaw); qMul(t4, 4, t4, 0, q, 0); q.set(t4.subarray(4, 8), 0); }
    solve(parents, off, q, W, P, 0, 0, 0);
    if (Math.abs(yaw) > 1e-3) for (const [b, f] of [[BI.spine1, 0.4], [BI.spine2, 0.35], [BI.spine3, 0.25]] as const) { qAxis(t4, 0, 0, 1, 0, -yaw * f); worldTurn(q, W, parents, b, 0); solveFrom(parents, off, q, W, P, b); }
    if (this.spec.wide) for (const [b, s] of [[BI.upperL, 1], [BI.upperR, -1]] as const) { qAxis(t4, 0, 0, 0, 1, s * this.spec.wide); worldTurn(q, W, parents, b, 0); }
    if (this.spec.float) { const lean = clamp(anim.speed * 0.075, 0, 0.42) * (anim.loco.forward < -0.2 ? -0.5 : 1); qAxis(t4, 0, 1, 0, 0, lean); qMul(t4, 4, t4, 0, q, 0); q.set(t4.subarray(4, 8), 0); }
    // breathing
    const br = Math.sin(this.time * 1.7) * (1 - anim.moving * 0.6); qAxis(t4, 0, 1, 0, 0, br * 0.012); worldTurn(q, W, parents, BI.spine2, 0); qAxis(t4, 0, 1, 0, 0, -br * 0.010); worldTurn(q, W, parents, BI.neck, 0);
    for (const [b, s] of [[BI.clavL, 1], [BI.clavR, -1]] as const) { qAxis(t4, 0, 0, 0, 1, s * (0.012 + br * 0.014)); worldTurn(q, W, parents, b, 0); }
    // pelvis height keeps the soles where the clip has them, whatever the leg proportions
    const fallen = this.spec.float && anim.current() === 'death' ? anim.actionWeight : 0, hover = (this.spec.float ?? 0) * (1 - fallen), free = anim.loco.swimming ? 0 : this.spec.float ? fallen : 1; solve(parents, off, q, W, P, off[0] + src.p[0] * leg, off[1] + src.p[1] * leg, off[2] + src.p[2] * leg);
    const low = Math.min(P[BI.footL * 3 + 1] - this.ankleRest, P[BI.footR * 3 + 1] - this.ankleRest, P[BI.ballL * 3 + 1] - this.ballRest, P[BI.ballR * 3 + 1] - this.ballRest); let lift = (src.p[3] * leg - low) * free + (rig.feet ?? 0) + (hover ? hover + Math.sin(this.time * 1.3) * 0.035 : 0);
    const px = off[0] + src.p[0] * leg, py = off[1] + (hover ? clamp(src.p[1] * 0.12, -0.08, 0.08) * (1 - fallen) + src.p[1] * fallen : src.p[1]) * leg + lift, pz = off[2] + src.p[2] * leg;
    this.weaponPose(dt); this.carry(dt); this.relax(dt); this.aimHead(dt);
    solve(parents, off, q, W, P, px, py, pz); 
    for (let b = 0; b < NB; b++) qMul(S, b * 4, W, b * 4, this.align, b * 4);
    this.twist(); this.write(dt, simulate);
  }

  /** Closes the fingers around the handle */
  private weaponPose(dt: number) {
    const info = [this.drawn ? this.main?.info ?? null : null, this.drawn ? (this.pair ?? this.offW)?.info ?? null : null], q = this.q;
    for (let h = 0; h < 2; h++) {
      const g = info[h], bow = this.main?.info.grip === 'bow'; let want = g ? (g.grip === 'book' ? 0.3 : 1) : 0; if (bow && this.drawn) want = h === 1 ? 1 : 0; this.grip[h] += (want - this.grip[h]) * damp(10, dt || 1); const w = this.grip[h]; if (w < 0.01) continue;
      const s = h === 0 ? -1 : 1, base = h === 0 ? BI.thumbR : BI.thumbL;
      // angles solved against a handle of 37 mm (tools/characters keeps the solver's cylinder: x .088, z -.029 in the grip frame)
      for (let f = 1; f < 5; f++) for (let j = 0; j < 3; j++) { const b = base + f * 3 + j; qAxis(t4, 0, 0, 0, 1, -s * CURL[f - 1][j]); qBlend(q, b * 4, t4, 0, w); }
      for (let j = 0; j < 3; j++) { const [x, y, z, a] = THUMB[j]; qAxis(t4, 0, x, -s * y, -s * z, a); qBlend(q, (base + j) * 4, t4, 0, w); }
    }
  }

  private aimHead(dt: number) {
    const { q, W, P, parents } = this; let ty = 0, tp = 0, on = 0;
    if (this.look && this.anim.current() !== 'death') { const e = this.root.matrixWorld.elements, i = BI.head * 3, l = this.scale; vA.copy(this.look); const dx = vA.x - e[12], dy = vA.y - e[13], dz = vA.z - e[14]; const x = (e[0] * dx + e[1] * dy + e[2] * dz) / (l * l) - P[i], y = (e[4] * dx + e[5] * dy + e[6] * dz) / (l * l) - P[i + 1] - 0.07, z = (e[8] * dx + e[9] * dy + e[10] * dz) / (l * l) - P[i + 2]; ty = Math.atan2(x, z); tp = Math.atan2(y, Math.hypot(x, z)); if (Math.abs(ty) < 1.9) { on = 1 - this.anim.lowerWeight * 0.7; ty = clamp(ty, -1.15, 1.15); tp = clamp(tp, -0.6, 0.55); } else { ty = tp = 0; } }
    const k = damp(6, dt || 1); this.lookW += (on - this.lookW) * k; this.lookYaw += (ty - this.lookYaw) * k; this.lookPitch += (tp - this.lookPitch) * k; if (this.lookW < 0.01) return;
    // replace a part of the clip's own head turn by the wanted direction
    for (const [b, f] of [[BI.neck, 0.38], [BI.head, 0.62]] as const) { qAxis(t4, 0, 0, 1, 0, this.lookYaw * f * this.lookW); qAxis(t4, 4, 1, 0, 0, -this.lookPitch * f * this.lookW); qMul(t4, 0, t4, 0, t4, 4); worldTurn(q, W, parents, b, 0); solveFrom(parents, this.off, q, W, P, b); }
  }

  /** Sets a bone to a world rotation by weight w */
  private setWorld(b: number, r: Quaternion, w: number) {
    const { q, W, parents } = this, p = parents[b] * 4; t4[0] = r.x; t4[1] = r.y; t4[2] = r.z; t4[3] = r.w; qMulInvA(t4, 4, W, p, t4, 0); qNorm(t4, 4); qBlend(q, b * 4, t4, 4, w); solveFrom(parents, this.off, q, W, this.P, b);
  }
  /**
   * Long staffs are carried upright: the arm holds the staff at the side with its foot near the ground.
   * Directions are for the right hand in character space; the T-pose arm points along -X with the palm down.
   */
  private carry(dt: number) {
    const book = this.drawn && this.main?.info.grip === 'book', staff = book || (this.drawn && this.main?.info.grip === 'staff'), act = this.anim.current(), cast = staff && !book && act ? CASTS[act] : undefined;
    const want = staff && !this.anim.loco.swimming ? (cast || (book && this.anim.lowerWeight < 0.5) || act === 'talk' || act === 'interact' ? 1 : 1 - this.anim.actionWeight) : 0; this.carryW += (want - this.carryW) * damp(want > this.carryW ? 9 : 16, dt || 1); const w = this.carryW; if (w < 0.01) { this.castW = 0; return; }
    const mv = this.anim.moving, run = clamp((this.anim.speed - 2.2) / 2.5, 0, 1), sw = Math.sin(this.anim.phase * Math.PI * 2) * mv, cb = this.anim.loco.combat ? 1 : 0;
    vU.set(-0.30 - 0.06 * cb, -0.93, 0.02 + 0.22 * cb - 0.10 * run + sw * 0.05).normalize(); vF.set(-0.20 + 0.10 * cb, -0.12 + 0.10 * cb - 0.25 * run, 0.97).normalize(); vD.set(-0.06, 1, -(0.10 * mv + 0.16 * run + 0.12 * cb));
    if (book) { vU.set(-0.24, -0.95, 0.10 + 0.04 * sw).normalize(); vF.set(0.10, 0.02, 0.99).normalize(); vD.set(-1, 0.12, 0.05); }
    // spells go through the staff: keys are [progress, upper arm, forearm, staff axis]
    if (cast) this.castK = cast; const p = this.anim.progress(); this.castW += ((cast ? 1 - smooth(0.80, 0.98, p) * (this.anim.current() === 'channel' ? 0 : 1) : 0) - this.castW) * damp(cast ? 16 : 9, dt || 1);
    if (this.castW > 0.01 && this.castK) {
      const K = this.castK; let i = 0; while (i < K.length - 2 && p > K[i + 1][0]) i++; const A = K[i], B = K[Math.min(i + 1, K.length - 1)], f = cast ? smooth(A[0], Math.max(B[0], A[0] + 1e-3), p) : 1, k = this.castW;
      const mix = (v: Vector3, j: 1 | 2 | 3) => { const a = A[j], b = B[j]; v.normalize().lerp(vA.set(a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f).normalize(), k).normalize(); }; mix(vU, 1); mix(vF, 2); mix(vD, 3);
    }
    qB.setFromUnitVectors(vX.set(-1, 0, 0), vU); this.setWorld(BI.upperR, qB, w);
    // forearm and hand: knuckles forward, thumb up, back of the hand to the side
    qC.setFromRotationMatrix(frame(vA.set(-1, 0, 0), vB.set(0, 0, 1))).invert(); const lift = Math.max(0, vF.y);
    qA.setFromRotationMatrix(frame(vF, book ? vB.set(-0.8, 0.6, 0) : vB.set(0.02, 1, -lift * 1.2))).multiply(qC); this.setWorld(BI.lowerR, qA, w);
    // the hand follows the staff axis, bent at the wrist by at most 40 degrees
    vA.copy(vF).addScaledVector(vD, -vF.dot(vD)).normalize(); const c = vA.dot(vF); if (c < 0.77) vA.lerp(vF, 1 - c / 0.77).normalize(); else if (!cast) vA.set(vF.x, vF.y * 0.3, vF.z).normalize();
    qA.setFromRotationMatrix(frame(vA, vD)).multiply(qC); this.setWorld(BI.handR, qA, w);
  }

  /** Blades hang forward and down from a relaxed hand instead of sticking out of the fist */
  private relax(dt: number) {
    const { P } = this, want = this.drawn && !this.anim.loco.swimming ? (1 - this.anim.actionWeight) * (this.anim.loco.combat ? 0 : 1) : 0; this.relaxW += (want - this.relaxW) * damp(want > this.relaxW ? 6 : 18, dt || 1); const w = this.relaxW; if (w < 0.01) return;
    for (let h = 0; h < 2; h++) {
      const g = (h ? this.pair ?? this.offW : this.main)?.info.grip; if (g !== 'sword' && g !== 'mace' && g !== 'dagger' && g !== 'axe') continue; const s = h ? 1 : -1, a = (h ? BI.lowerL : BI.lowerR) * 3, b = (h ? BI.handL : BI.handR) * 3;
      vF.set(P[b] - P[a], P[b + 1] - P[a + 1], P[b + 2] - P[a + 2]).normalize(); vD.set(s * 0.16, g === 'dagger' ? -0.42 : this.main!.info.length > 1.2 ? -0.30 : -0.60, 0.80).normalize(); vA.copy(vF).addScaledVector(vD, -vF.dot(vD)).normalize(); const c = vA.dot(vF); if (c < 0.72) vA.lerp(vF, 1 - c / 0.72).normalize();
      qC.setFromRotationMatrix(frame(vB.set(s, 0, 0), vU.set(0, 0, 1))).invert(); qA.setFromRotationMatrix(frame(vA, vD)).multiply(qC); this.setWorld(b / 3, qA, w);
    }
  }
  /** Shields stand upright and face where the back of the hand points, whatever the forearm does */
  private aimShield() {
    const t = this.offW; if (!t || t.info.grip !== 'shield' || !this.drawn) return; const down = this.anim.current() === 'death' || this.anim.current() === 'knockdown', m = this.sockets.handL.matrix.elements, k = down ? 0 : 1;
    vZ.set(m[8], m[9] * 0.3, m[10]).normalize(); vY.set(0, 1, 0.12).addScaledVector(vZ, -vZ.y - 0.12 * vZ.z).normalize(); vX.crossVectors(vY, vZ); qA.setFromRotationMatrix(mB.makeBasis(vX, vY, vZ)); qB.setFromRotationMatrix(this.sockets.handL.matrix).invert();
    const g = t.group; qC.copy(qB).multiply(qA); g.quaternion.identity().slerp(qC, k); g.position.copy(vA.copy(vY).multiplyScalar(0.10 * k * g.scale.x)).applyQuaternion(qB); g.updateMatrixWorld(true);
  }

  private twist() {
    const { S, bind } = this;
    for (const [k, up, lo, ha, cl] of [[0, BI.upperL, BI.lowerL, BI.handL, BI.clavL], [1, BI.upperR, BI.lowerR, BI.handR, BI.clavR]] as const) {
      const ang = (a: number, b: number, x: number, y: number, z: number) => { qMulInvA(t4, 0, S, a * 4, S, b * 4); let r = 2 * Math.atan2(t4[0] * x + t4[1] * y + t4[2] * z, t4[3]); if (r > Math.PI) r -= 2 * Math.PI; else if (r < -Math.PI) r += 2 * Math.PI; return r; };
      const ax = (a: number, b: number) => { const x = bind[b * 3] - bind[a * 3], y = bind[b * 3 + 1] - bind[a * 3 + 1], z = bind[b * 3 + 2] - bind[a * 3 + 2], l = Math.hypot(x, y, z); t3[0] = x / l; t3[1] = y / l; t3[2] = z / l; };
      ax(lo, ha); const [x, y, z] = [t3[0], t3[1], t3[2]], r = ang(lo, ha, x, y, z); qAxis(t4, 4, x, y, z, r * 0.42); qMul(S, (NB + k * 3) * 4, S, lo * 4, t4, 4); qAxis(t4, 4, x, y, z, r * 0.88); qMul(S, (NB + k * 3 + 1) * 4, S, lo * 4, t4, 4);
      ax(up, lo); const [x2, y2, z2] = [t3[0], t3[1], t3[2]], r2 = ang(cl, up, x2, y2, z2); qAxis(t4, 4, x2, y2, z2, -r2 * 0.6); qMul(S, (NB + k * 3 + 2) * 4, S, up * 4, t4, 4);
    }
  }

  private write(dt: number, simulate: boolean) {
    const { S, P, bind, skel } = this, M = skel.boneMatrices as Float32Array;
    for (let b = 0; b < NB; b++) compose(M, b * 16, P[b * 3], P[b * 3 + 1], P[b * 3 + 2], S, b * 4, bind[b * 3], bind[b * 3 + 1], bind[b * 3 + 2], b === BI.head ? this.spec.head ?? 1 : 1);
    for (let k = 0; k < NT; k++) { const j = [BI.lowerL, BI.lowerL, BI.upperL, BI.lowerR, BI.lowerR, BI.upperR][k]; compose(M, (NB + k) * 16, P[j * 3], P[j * 3 + 1], P[j * 3 + 2], S, (NB + k) * 4, bind[j * 3], bind[j * 3 + 1], bind[j * 3 + 2]); }
    if (this.cloths.length) { mA.copy(this.root.matrixWorld).invert(); for (const c of this.cloths) { c.update(dt, S, P, bind, this.root.matrixWorld, this.caps, 0.8 + 0.6 * Math.sin(this.time * 0.7), simulate, this.rig.height); c.write(M, S, mA); } }
    skel.dirty = true; this.placeSockets();
  }

  private placeSockets() {
    const { W, P, bind, S } = this, set = (o: Object3D, b: number, r: Quaternion | null, p: Vector3) => { const w = W; qA.set(w[b * 4], w[b * 4 + 1], w[b * 4 + 2], w[b * 4 + 3]); vA.copy(p).applyQuaternion(qA); vA.x += P[b * 3]; vA.y += P[b * 3 + 1]; vA.z += P[b * 3 + 2]; if (r) qA.multiply(r); o.matrix.compose(vA, qA, vB.setScalar(1)); o.matrixWorldNeedsUpdate = true; };
    const g = this.gripQ, s = this.sockets, k = this.rig.height / 1.8; set(s.handR, BI.handR, g.R, g.Rp); set(s.handL, BI.handL, g.L, g.Lp); void bind; void S;
    set(s.back, BI.spine3, null, vB.set(0, 0.14 * k, 0)); set(s.hip, BI.pelvis, null, vB.set(0, 0, 0)); set(s.head, BI.head, null, vB.set(0, 0.1 * k, 0.02)); set(s.chest, BI.spine3, null, vB.set(0, 0.1 * k, 0.1 * k));
    this.aimShield(); this.root.updateMatrixWorld();
  }

  // -------------------------------------------------------------- equipment and effects
  setWeapon(main: WeaponModelId, off: WeaponModelId = 'none'): void {
    if (main === this.wanted[0] && off === this.wanted[1]) return; this.wanted = [main, off]; const key = ++this.wantKey;
    void Promise.all([main !== 'none' ? Weapon.create(main, this.m, this.fx, !!this.spec?.near) : null, off !== 'none' ? Weapon.create(off, this.m, this.fx, !!this.spec?.near) : null, this.m.weapons[main]?.pair ? Weapon.create(main, this.m, this.fx, !!this.spec?.near) : null]).then(([a, b, c]) => {
      if (key !== this.wantKey || this.disposed) { a?.dispose(); b?.dispose(); c?.dispose(); return; }
      this.main?.dispose(); this.offW?.dispose(); this.pair?.dispose(); this.main = a; this.offW = b; this.pair = c; this.attach();
    });
  }
  /** Resolves when the wanted weapons are visible */
  async weaponsReady(): Promise<void> { for (let i = 0; i < 600 && ((this.wanted[0] !== 'none' && this.main?.id !== this.wanted[0] && this.m.weapons[this.wanted[0]]) || (this.wanted[1] !== 'none' && this.offW?.id !== this.wanted[1] && this.m.weapons[this.wanted[1]])); i++) await new Promise((r) => setTimeout(r, 25)); }
  private attach() {
    const g = this.main?.info.grip, o = this.offW?.info.grip; if (!this.spec.stance) this.anim.stance = o === 'shield' ? 'shield' : g === 'dagger' ? 'dual' : g === 'axe' ? 'mace' : g === 'sword' || g === 'staff' || g === 'bow' || g === 'mace' ? g : 'none';
    const k = Math.pow(this.rig.height / 1.8, 0.8), put = (w: Weapon | null, hand: 'handR' | 'handL', mirror: number) => {
      if (!w) return; const r = REST[w.info.grip], t = w.group; t.scale.setScalar(k); w.setLod(this.lod);
      if (this.drawn) { this.sockets[hand].add(t); t.position.set(0, 0, 0); t.quaternion.identity(); if (w.info.grip === 'book') { t.quaternion.setFromRotationMatrix(mB.makeBasis(vX.set(0, 1, 0), vY.set(1, 0, 0), vZ.set(0, 0, -1))); t.position.set(0.03, 0, 0.012); } } else { this.sockets[r.socket].add(t); const s = this.rig.height / 1.8; const big = w.info.grip === 'shield' ? w.inner : 0; t.position.set(r.pos[0] * mirror * s, (r.pos[1] - (big > 0.04 ? 0.12 : 0)) * s, r.pos[2] * s + big * k); t.rotation.set(r.rot[0], r.rot[1], r.rot[2] * mirror); }
    };
    put(this.main, g === 'bow' ? 'handL' : 'handR', 1); put(this.offW, 'handL', -1); put(this.pair, 'handL', -1);
  }
  setWeaponDrawn(drawn: boolean): void { if (drawn === this.drawn) return; this.drawn = drawn; this.attach(); }
  weaponTip(out: Vector3): Vector3 { const w = this.main; if (!w || !this.drawn) return this.sockets.handR.getWorldPosition(out); w.group.updateWorldMatrix(true, false); return out.copy(w.tip).applyMatrix4(w.group.matrixWorld); }
  setEffect(kind: 'flash' | 'dissolve' | 'stealth' | 'frozen' | 'burning', a: number): void { this.fx[`uChr${kind[0].toUpperCase()}${kind.slice(1)}`].value = kind === 'stealth' ? Math.max(a, this.spec.ghost ?? 0) : a; }
  tick(time: number) { this.fx.uChrTime.value = time; }
  async setAppearance(a: Appearance, classId: ClassId): Promise<void> { await this.build({ ...a, outfit: classId, near: this.spec.near }); this.attach(); }
  dispose(): void { this.disposed = true; this.wantKey++; this.anim?.stop(0); this.clearMeshes(); this.lease?.release(); this.lease = null; this.main?.dispose(); this.offW?.dispose(); this.pair?.dispose(); this.root.removeFromParent(); }
}
void qBetween; void qRot;
export type { OutfitInfo, MeshStandardMaterial };
