/** Four- and eight-legged creatures: own skeleton, planted feet with inverse kinematics, procedural actions, shell fur. */
import { type BufferGeometry, Color, FrontSide, Group, InstancedBufferGeometry, Matrix4, MeshBasicMaterial, MeshStandardMaterial, Object3D, SkinnedMesh, Vector3, type Material } from 'three';
import type { AnimName, CharacterView, LocomotionState, PlayOpts, SocketName } from '../core/contracts';
import { cached, Lease, reach, url } from './data';
import { depthFor, type FxUniforms, hook, makeFx } from './materials';
import { type Arr, clamp, compose, damp, qAxis, qBetween, qMul, qRot, smooth } from './quat';
import { DirectSkeleton, skinned } from './skeleton';

interface LegInfo { a: string; b: string; c: string; d?: string; girdle?: string; foot?: number[]; front: number }
interface BeastInfo { id: string; kind: 'quad' | 'spider'; bones: string[]; parents: number[]; joints: number[][]; legs: LegInfo[]; height: number; head: string; mouth: number[]; shells: number[]; fur: number; eye: string }
export interface BeastLook { model: 'wolf' | 'spider'; scale: number; tint?: [number, number, number]; fur?: number; mane?: number; eye?: string }
interface Leg { a: number; b: number; c: number; d: number; g: number; front: boolean; phase: number; side: number; home: Vector3; foot: Vector3; from: Vector3; t: number; dur: number; l1: number; l2: number }

/** Everything an action can ask of the body, in model units and radians */
interface Motion { x: number; y: number; z: number; pitch: number; roll: number; yaw: number; flex: number; neck: number; head: number; turn: number; tilt: number; jaw: number; ears: number; tail: number; abdomen: number; air: number; limp: number; pawY: number; pawZ: number; pawX: number; reach: number; hackle: number; fangs: number; curl: number }
const REST: Motion = { x: 0, y: 0, z: 0, pitch: 0, roll: 0, yaw: 0, flex: 0, neck: 0, head: 0, turn: 0, tilt: 0, jaw: 0, ears: 0, tail: 0, abdomen: 0, air: 0, limp: 0, pawY: 0, pawZ: 0, pawX: 0, reach: 0, hackle: 0, fangs: 0, curl: 0 };
const KEYS = Object.keys(REST) as (keyof Motion)[];
type Key = [number, Partial<Motion>];
/** Actions as poses on a 0..1 time line; blows land near .42 to .52, where the game expects them */
const QUAD: Partial<Record<AnimName, Key[]>> = {
  stab1: [[0, {}], [0.26, { z: -0.13, y: -0.07, pitch: -0.10, neck: -0.30, head: 0.25, jaw: 0.35, ears: 1, hackle: 1 }], [0.40, { z: 0.24, y: -0.02, pitch: 0.05, neck: 0.34, head: -0.12, jaw: 0.75, ears: 1, hackle: 1 }], [0.47, { z: 0.27, y: -0.03, pitch: 0.08, neck: 0.38, head: 0.10, jaw: 0, ears: 1, tilt: 0.35 }], [0.62, { z: 0.15, y: -0.03, neck: 0.25, head: 0.15, jaw: 0.05, tilt: -0.35, ears: 1 }], [1, {}]],
  heavy: [[0, {}], [0.30, { z: -0.16, y: -0.20, pitch: -0.05, neck: 0.10, head: 0.05, ears: 1, hackle: 1, jaw: 0.2, flex: 0.18 }], [0.36, { z: -0.05, y: -0.08, pitch: -0.35, neck: 0.1, ears: 1, jaw: 0.4, flex: -0.1 }], [0.45, { z: 0.16, y: 0.34, pitch: -0.12, neck: 0.15, jaw: 0.75, air: 1, reach: 1, flex: -0.22, ears: 1 }], [0.53, { z: 0.22, y: 0.10, pitch: 0.22, neck: 0.25, head: -0.1, jaw: 0.6, air: 0.6, reach: 0.6, ears: 1 }], [0.62, { z: 0.18, y: -0.14, pitch: 0.14, neck: 0.3, jaw: 0.05, flex: 0.15, ears: 1 }], [1, {}]],
  slash1: [[0, {}], [0.28, { z: -0.08, y: 0.02, pitch: -0.20, yaw: 0.22, pawY: 0.34, pawZ: 0.08, pawX: -0.10, neck: 0.12, jaw: 0.4, ears: 1, hackle: 1 }], [0.42, { z: 0.16, y: -0.05, pitch: 0.05, yaw: -0.30, pawY: 0.20, pawZ: 0.38, pawX: 0.20, neck: 0.1, jaw: 0.6, ears: 1 }], [0.56, { z: 0.10, y: -0.08, pitch: 0.10, yaw: -0.20, pawY: 0.02, pawZ: 0.16, pawX: 0.16, jaw: 0.2, ears: 1 }], [1, {}]],
  howl: [[0, {}], [0.20, { y: -0.05, pitch: 0.04, neck: 0.35, head: 0.20, ears: 0.5 }], [0.40, { y: -0.03, pitch: -0.16, neck: -0.72, head: -0.42, jaw: 0.48, ears: 1, tail: -0.35 }], [0.80, { y: -0.03, pitch: -0.18, neck: -0.78, head: -0.46, jaw: 0.40, ears: 1, tail: -0.35 }], [1, {}]],
  roar: [[0, {}], [0.25, { y: -0.08, z: -0.05, neck: 0.1, hackle: 1, ears: 1 }], [0.5, { y: -0.06, z: 0.05, neck: 0.22, head: -0.12, jaw: 0.65, hackle: 1, ears: 1, tilt: 0.1 }], [0.75, { y: -0.06, z: 0.05, neck: 0.22, head: -0.1, jaw: 0.5, hackle: 1, ears: 1, tilt: -0.1 }], [1, {}]],
  hit: [[0, {}], [0.22, { z: -0.10, y: -0.06, x: 0.05, yaw: 0.16, roll: 0.10, neck: -0.12, turn: -0.4, tilt: 0.3, jaw: 0.4, ears: 1 }], [1, {}]],
  stagger: [[0, {}], [0.16, { z: -0.16, y: -0.12, x: 0.08, yaw: 0.25, roll: 0.20, neck: 0.25, turn: -0.5, tilt: 0.4, jaw: 0.5, ears: 1 }], [0.5, { z: -0.10, y: -0.16, x: -0.04, yaw: -0.08, roll: -0.10, neck: 0.4, turn: 0.35, ears: 1 }], [1, {}]],
  knockdown: [[0, {}], [0.12, { y: 0.05, z: -0.15, roll: 0.5, yaw: 0.2, limp: 0.6, jaw: 0.5, ears: 1 }], [0.26, { y: -0.53, z: -0.20, roll: 1.42, limp: 1, neck: 0.1, jaw: 0.3, ears: 1 }], [0.62, { y: -0.53, z: -0.20, roll: 1.42, limp: 1, neck: 0.15, jaw: 0.1, ears: 0.6 }], [0.82, { y: -0.24, z: -0.1, roll: 0.35, limp: 0.3, neck: 0.1 }], [1, {}]],
  getUp: [[0, { y: -0.53, z: -0.20, roll: 1.42, limp: 1 }], [0.5, { y: -0.30, z: -0.1, roll: 0.5, limp: 0.4 }], [1, {}]],
  death: [[0, {}], [0.16, { z: -0.10, y: -0.06, roll: 0.18, neck: -0.25, head: -0.2, jaw: 0.6, ears: 1 }], [0.40, { z: -0.10, y: -0.30, roll: 0.75, neck: 0.1, turn: -0.2, jaw: 0.4, limp: 0.6, ears: 1 }], [0.58, { z: -0.08, y: -0.545, roll: 1.50, neck: 0.10, turn: 0.12, jaw: 0.22, limp: 1, ears: 0.6, tail: 0.3 }], [0.68, { z: -0.08, y: -0.535, roll: 1.44, neck: 0.12, turn: 0.18, jaw: 0.26, limp: 1, ears: 0.4, tail: 0.3 }], [1, { z: -0.08, y: -0.545, roll: 1.47, neck: 0.12, turn: 0.18, jaw: 0.24, limp: 1, ears: 0.3, tail: 0.3 }]],
  dodge: [[0, {}], [0.2, { y: -0.12, flex: 0.1, ears: 1 }], [0.5, { y: 0.16, air: 0.8, z: -0.05, ears: 1 }], [0.75, { y: -0.08, ears: 1 }], [1, {}]],
};
const ARACHNID: Partial<Record<AnimName, Key[]>> = {
  stab1: [[0, {}], [0.27, { z: -0.12, y: 0.10, pitch: -0.42, pawY: 0.55, pawZ: 0.05, fangs: -0.9, abdomen: 0.25 }], [0.42, { z: 0.24, y: -0.06, pitch: 0.24, pawY: 0.02, pawZ: 0.30, fangs: 0.35, abdomen: -0.1 }], [0.55, { z: 0.20, y: -0.05, pitch: 0.20, pawZ: 0.25, fangs: 0.45 }], [1, {}]],
  heavy: [[0, {}], [0.30, { z: -0.14, y: -0.20, pitch: -0.12, fangs: -0.6 }], [0.44, { z: 0.10, y: 0.42, pitch: -0.30, air: 1, reach: 1, fangs: -0.9 }], [0.52, { z: 0.18, y: 0.05, pitch: 0.16, air: 0.4, reach: 0.6, fangs: 0.2 }], [0.62, { z: 0.16, y: -0.18, pitch: 0.14, fangs: 0.5 }], [1, {}]],
  cast1: [[0, {}], [0.30, { z: -0.08, y: -0.05, pitch: -0.16, abdomen: -0.5, fangs: -0.5 }], [0.45, { z: 0.06, y: 0.13, pitch: 0.42, abdomen: -1.05, fangs: -0.3 }], [0.62, { z: 0.04, y: 0.12, pitch: 0.38, abdomen: -0.95 }], [1, {}]],
  castUp: [[0, {}], [0.30, { y: 0.10, pitch: -0.30, pawY: 0.45, abdomen: 0.2, fangs: -0.8 }], [0.45, { y: -0.12, pitch: 0.10, abdomen: 0.55 }], [0.55, { y: 0.03, abdomen: -0.35 }], [0.68, { y: -0.10, abdomen: 0.5 }], [0.80, { y: 0.02, abdomen: -0.25 }], [1, {}]],
  roar: [[0, {}], [0.3, { y: 0.12, pitch: -0.45, pawY: 0.60, fangs: -1, z: -0.06 }], [0.75, { y: 0.12, pitch: -0.48, pawY: 0.66, fangs: -1, z: -0.04 }], [1, {}]],
  hit: [[0, {}], [0.2, { z: -0.12, y: -0.12, roll: 0.18, yaw: 0.2, fangs: -0.4 }], [1, {}]],
  stagger: [[0, {}], [0.15, { z: -0.20, y: -0.20, roll: 0.28, yaw: 0.3, fangs: -0.5 }], [0.5, { z: -0.1, y: -0.22, roll: -0.15, yaw: -0.1 }], [1, {}]],
  knockdown: [[0, {}], [0.15, { y: 0.15, roll: 0.9, air: 0.6, limp: 0.3 }], [0.28, { y: -0.20, roll: 2.9, limp: 1, curl: 0.45 }], [0.65, { y: -0.20, roll: 3.0, limp: 1, curl: 0.35 }], [0.85, { y: -0.05, roll: 0.8, limp: 0.4 }], [1, {}]],
  getUp: [[0, { y: -0.20, roll: 3.0, limp: 1, curl: 0.4 }], [0.6, { y: -0.05, roll: 0.8, limp: 0.4 }], [1, {}]],
  death: [[0, {}], [0.18, { y: 0.10, pitch: -0.30, pawY: 0.3, fangs: -0.8 }], [0.42, { y: 0.06, roll: 1.7, air: 0.6, limp: 0.6, curl: 0.2 }], [0.60, { y: -0.215, roll: 3.02, limp: 1, curl: 0.35 }], [0.80, { y: -0.21, roll: 2.95, limp: 1, curl: 0.95, fangs: 0.3 }], [1, { y: -0.21, roll: 2.95, limp: 1, curl: 1, fangs: 0.3 }]],
};
const LIKE: Partial<Record<AnimName, AnimName>> = { stab2: 'stab1', stab3: 'heavy', slash2: 'slash1', slash3: 'slash1', cast1: 'stab1', cast2: 'cast1', castHeavy: 'heavy', castUp: 'roar', channel: 'roar', shieldBash: 'stab1', dualSpin: 'slash1', howl: 'roar', cheer: 'howl', jump: 'dodge', slash1: 'stab1', blockHit: 'hit' };

const v0 = new Vector3(), v1 = new Vector3(), v2 = new Vector3(), v3 = new Vector3(), v4 = new Vector3(), mInv = new Matrix4(), t4 = new Float32Array(16), t3 = new Float32Array(3);
const turn = (q: Arr, at: number, v: Vector3) => { qRot(t3, 0, q, at, v.x, v.y, v.z); return v.set(t3[0], t3[1], t3[2]); };

/** Fur in one instanced draw: instance 0 is the hide, the others are slices through the hairs */
function furMaterial(fx: FxUniforms, info: BeastInfo, look: BeastLook, shells: number, hackle: { value: number }): MeshStandardMaterial {
  const m = new MeshStandardMaterial({ vertexColors: true, roughness: 0.86, metalness: 0, side: FrontSide, envMapIntensity: 0.7 });
  const uniforms = { uChrShells: { value: shells }, uChrFur: { value: look.fur ?? 1 }, uChrMane: { value: look.mane ?? 0 }, uChrCell: { value: info.fur }, uChrTint: { value: new Vector3(...(look.tint ?? [1, 1, 1])) }, uChrHackle: hackle };
  hook(m, fx, 'fur', { uniforms,
    vert: (s) => s.replace('#include <common>', '#include <common>\nattribute vec3 _flow;attribute vec2 uv;uniform float uChrShells,uChrFur,uChrMane,uChrHackle;varying float vChrH;varying float vChrLen;varying vec3 vChrFlow;')
      .replace('vChrBind=position;', `vChrBind=position;{float i=float(gl_InstanceID);vChrH=uChrShells>1.?i/(uChrShells-1.):0.;float back=smoothstep(.45,.95,normal.y)*smoothstep(-.55,.1,position.z)*step(.55,position.y);
	float len=uv.x*uChrFur*(1.+uChrMane*smoothstep(.15,.35,position.z)*smoothstep(.62,.50,position.z)+uChrHackle*back*.45);vChrLen=len;float stand=uChrHackle*back*.7;
	vec3 d=normalize(normal*(1.-.55*vChrH+stand)+_flow*(.35+.85*vChrH)*(1.-stand));transformed+=d*len*vChrH;vChrFlow=_flow;}`).replace('attribute vec2 uv;', ''),
    frag: (s) => s.replace('#include <common>', '#include <common>\nuniform float uChrCell,uChrShells;uniform vec3 uChrTint;varying float vChrH;varying float vChrLen;varying vec3 vChrFlow;vec3 chrFurJ=vec3(0.);')
      .replace('#include <map_fragment>', `#include <map_fragment>
	float chrFw=max(length(dFdx(vChrBind)),length(dFdy(vChrBind)));float chrLv=max(0.,floor(log2(chrFw*1.6/uChrCell)));float chrCell=uChrCell*exp2(chrLv),chrSharp=1./(1.+chrLv*1.3);
	vec3 chrP=vChrBind/chrCell,chrI=floor(chrP),chrF=fract(chrP)-.5;float chrA=chrHash(chrI*.137+.21),chrB=chrHash(chrI*.173+3.7),chrC=chrHash(chrI*.119+7.9);float chrTuft=chrNoise(vChrBind*38.),chrBig=chrNoise(vChrBind*9.);
	if(vChrH>.001){float tall=.45+.55*chrA;tall*=.72+.5*chrTuft;float k=1.-vChrH/tall;vec3 o=chrF-(vec3(chrB,chrC,chrA)-.5)*.3;if(k<=0.||dot(o,o)>.62*k)discard;}
	chrFurJ=vec3(chrA,chrB,chrC)-.5;float chrRoot=smoothstep(0.,.75,vChrH);float chrFurry=smoothstep(.0008,.006,vChrLen);
	diffuseColor.rgb=uChrTint*(1.+(chrA+chrB-1.)*.42*chrSharp*smoothstep(0.,.3,vChrH)+(chrNoise(vChrBind*330.)-.5)*.5*chrSharp)*(.82+.36*chrBig)*mix(1.,mix(mix(.78,.34,chrSharp),mix(1.05,1.22,chrSharp),chrRoot)*(.80+.40*chrTuft),chrFurry);`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\nnormal=normalize(normal+(viewMatrix*vec4(vChrFlow,0.)).xyz*0.+chrFurJ*.5*chrFurry*chrSharp*smoothstep(0.,.3,vChrH));`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor=mix(.42,.88,chrFurry);') });
  return m;
}
function hardMaterial(fx: FxUniforms, eye: Color): MeshStandardMaterial {
  const m = new MeshStandardMaterial({ vertexColors: true, roughness: 0.5, metalness: 0, envMapIntensity: 1.1 });
  hook(m, fx, 'beast-hard', { uniforms: { uChrEye: { value: eye } }, vert: (s) => s.replace('#include <common>', '#include <common>\nvarying vec2 vChrMat;').replace('vChrBind=position;', 'vChrBind=position;vChrMat=uv;'),
    frag: (s) => s.replace('#include <common>', '#include <common>\nuniform vec3 uChrEye;varying vec2 vChrMat;').replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor=vChrMat.x;').replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance+=uChrEye*vChrMat.y*uChrGlow;') });
  return m;
}

export class Beast implements CharacterView {
  readonly root = new Group(); height = 1; readonly fx = makeFx();
  private info!: BeastInfo; private look!: BeastLook; private skel!: DirectSkeleton; private lods: SkinnedMesh[][] = [[], [], []]; private lod = -1; private own: Material[] = []; private use = new Lease();
  private rest!: Arr; private W!: Arr; private P!: Arr; private legs: Leg[] = []; private readonly sockets = {} as Record<SocketName, Object3D>; private hackle = { value: 0 }; private B: Record<string, number> = {};
  private loco: LocomotionState = { forward: 0, right: 0, vertical: 0, grounded: true, swimming: false, crouching: false, combat: false }; private act: { name: AnimName; keys: Key[]; t: number; d: number; loop: boolean; w: number; fade: number; ending: boolean; done: () => void } | null = null;
  private M: Motion = { ...REST }; private T: Motion = { ...REST }; private time = Math.random() * 40; private phase = Math.random(); private vx = 0; private vz = 0; private skipped = 0; private frame = Math.floor(Math.random() * 8); private last = new Vector3(); private lastYaw = 0; private spin = 0; private fresh = true; private combat = 0; private lookT: Vector3 | null = null; private lookYaw = 0; private lookPitch = 0; private bob = 0; private gone = false; private side = Math.random() < 0.5 ? 1 : -1; private nextIdle = 2;

  async build(look: BeastLook): Promise<this> {
    this.look = look; const info = (this.info = await cached(`beast:${look.model}`, () => fetch(url(`beast/${look.model}.json`)).then((r) => { if (!r.ok) throw new Error(`beast ${look.model}: ${r.status}`); return r.json() as Promise<BeastInfo>; })));
    const g = await this.use.geo(`beast/${look.model}.glb`); if (this.gone) return this; const n = info.bones.length; this.height = info.height * look.scale; this.root.scale.setScalar(look.scale); this.skel = new DirectSkeleton(n); this.rest = new Float32Array(info.joints.flat()); this.W = new Float32Array(n * 4); this.P = new Float32Array(n * 3);
    info.bones.forEach((b, i) => { this.B[b] = i; }); const depth = depthFor(this.fx, null, 0), hard = hardMaterial(this.fx, new Color(look.eye ?? info.eye)), ghost = new MeshBasicMaterial({ colorWrite: false, depthWrite: false }); this.own.push(depth, hard, ghost); const R = this.rest, at = (i: number, v: Vector3) => v.set(R[i * 3], R[i * 3 + 1], R[i * 3 + 2]);
    for (let l = 0; l < 3; l++) {
      const src = g.get(`fur_LOD${l}`); if (src) { const inst = await this.use.get(`shells:${look.model}:${l}`, () => shelled(src, info.shells[l]), (q) => q.dispose()), mat = furMaterial(this.fx, info, look, info.shells[l], this.hackle); this.own.push(mat); const me = skinned(inst, mat, this.skel, info.height); me.castShadow = false; me.boundingSphere!.radius *= 1.6; this.lods[l].push(me); }
      const h = g.get(`hard_LOD${l}`); if (h) { const me = skinned(h, hard, this.skel, info.height); me.customDepthMaterial = depth; me.castShadow = l === 0; this.lods[l].push(me); }
      const sh = g.get(`fur_LOD${l ? 2 : 1}`); if (sh) { const me = skinned(sh, ghost, this.skel, info.height); me.customDepthMaterial = depth; me.receiveShadow = false; me.renderOrder = -1; this.lods[l].push(me); }   // casts the shadow for all shells
    }
    for (const l of this.lods) for (const m of l) this.root.add(m);
    this.legs = info.legs.map((L) => { const a = this.B[L.a], b = this.B[L.b], c = this.B[L.c], d = L.d ? this.B[L.d] : -1, home = L.foot ? new Vector3(...(L.foot as [number, number, number])) : at(d, new Vector3()); return { a, b, c, d, g: L.girdle ? this.B[L.girdle] : -1, front: !!L.front, phase: 0, side: Math.sign(R[a * 3]) || 1, home, foot: home.clone(), from: home.clone(), t: -1, dur: 0.2, l1: at(a, v0).distanceTo(at(b, v1)), l2: at(b, v0).distanceTo(at(c, v1)) }; });
    for (const s of ['handR', 'handL', 'back', 'hip', 'head', 'chest'] as const) { const o = new Object3D(); o.name = s; this.sockets[s] = o; this.root.add(o); }
    this.setLod(0); this.root.updateMatrixWorld(true); this.pose(1 / 60); return this;
  }
  private setLod(l: number) { if (l === this.lod) return; this.lod = l; this.lods.forEach((s, i) => s.forEach((m) => { m.visible = i === l; })); }

  setLocomotion(s: LocomotionState): void { Object.assign(this.loco, s); }
  play(name: AnimName, o: PlayOpts = {}): Promise<void> {
    const set = this.info.kind === 'quad' ? QUAD : ARACHNID, k = set[name] ?? set[LIKE[name] ?? 'roar'] ?? set[LIKE[LIKE[name] ?? 'roar'] ?? 'roar']; if (['idle', 'idleCombat', 'walk', 'run', 'talk', 'sit', 'interact'].includes(name) || !k) return Promise.resolve();
    this.act?.done(); if (name === 'hit' || name === 'stagger') this.side = -this.side; const base = name === 'death' ? 1.3 : name === 'hit' ? 0.45 : name === 'howl' ? 2.6 : 1;
    return new Promise((done) => { this.act = { name, keys: k, t: 0, d: Math.max(0.1, o.duration ?? base / (o.speed ?? 1)), loop: !!o.loop, w: 0, fade: o.fade ?? 0.1, ending: false, done }; });
  }
  stopAction(fade = 0.15): void { if (this.act) { this.act.done(); this.act.ending = true; this.act.fade = Math.max(0.02, fade); } }
  isPlaying(n?: AnimName): boolean { return !!this.act && !this.act.ending && (!n || this.act.name === n); }
  setWeapon(): void { /* teeth and claws only */ }
  setWeaponDrawn(): void { /* nothing to draw */ }
  socket(n: SocketName): Object3D { return this.sockets[n]; }
  weaponTip(out: Vector3): Vector3 { return this.sockets.handR.getWorldPosition(out); }
  lookAt(t: Vector3 | null): void { this.lookT = t; }
  setEffect(k: 'flash' | 'dissolve' | 'stealth' | 'frozen' | 'burning', a: number): void { this.fx[`uChr${k[0].toUpperCase()}${k.slice(1)}`].value = a; }
  dispose(): void { this.gone = true; this.act?.done(); this.act = null; for (const m of this.own) m.dispose(); this.skel?.dispose(); this.use.release(); this.root.removeFromParent(); }

  update(dt: number, dist: number): void {
    this.skipped += dt; this.frame++; const far = dist / reach(); this.setLod(far < 11 ? 0 : far < 36 ? 1 : 2); const every = dist < 24 ? 1 : dist < 50 ? 2 : dist < 90 ? 4 : 8; if (this.frame % every) return;
    const d = Math.min(this.skipped, 0.2); this.skipped = 0; this.root.updateWorldMatrix(true, false); const n = Math.max(1, Math.ceil(d / 0.034)); for (let i = 0; i < n; i++) this.step(d / n); this.pose(d);
  }
  settle(sec: number, dt = 1 / 60) { this.root.updateWorldMatrix(true, false); for (let t = 0; t < sec; t += dt) { this.step(dt); } this.pose(dt); }

  /** Advances time: action, gait and footfalls */
  private step(dt: number): void {
    const { M, T, loco, info } = this, e = this.root.matrixWorld.elements, S = Math.hypot(e[0], e[1], e[2]) || 1; this.time += dt; this.fx.uChrTime.value = this.time;
    // --- action
    Object.assign(T, REST); const a = this.act; if (a) {
      a.t += dt; let k = a.t / a.d; if (k >= 1 && !a.ending) { if (a.loop) { a.t %= a.d; k = a.t / a.d; } else if (a.name === 'death') k = 1; else { a.done(); a.ending = true; a.fade = 0.12; } } a.w = a.ending ? a.w - dt / a.fade : Math.min(1, a.w + dt / Math.max(0.01, a.fade)); k = Math.min(k, 1);
      let i = 0; while (i < a.keys.length - 2 && a.keys[i + 1][0] <= k) i++; const [ta, A] = a.keys[i], [tb, Z] = a.keys[i + 1], u = smooth(ta, tb, k), w = smooth(0, 1, a.w); for (const n of KEYS) T[n] = ((A[n] ?? 0) + ((Z[n] ?? 0) - (A[n] ?? 0)) * u) * w;
      for (const n of ['x', 'roll', 'yaw', 'turn', 'tilt'] as const) if (a.name === 'hit' || a.name === 'stagger' || a.name === 'death' || a.name === 'knockdown') T[n] *= this.side; if (a.w <= 0) this.act = null;
    }
    for (const n of KEYS) M[n] = T[n];
    // --- how the body moved over the ground, in model units
    v0.setFromMatrixPosition(this.root.matrixWorld); const yaw = Math.atan2(e[8], e[10]); if (this.fresh) { this.last.copy(v0); this.lastYaw = yaw; }
    let mx = v0.x - this.last.x, mz = v0.z - this.last.z, dy = yaw - this.lastYaw; dy = Math.atan2(Math.sin(dy), Math.cos(dy)); this.last.copy(v0); this.lastYaw = yaw; const moved = Math.hypot(mx, mz); if (moved > 2) this.fresh = true;
    const c = Math.cos(yaw), s = Math.sin(yaw); let lx = (mx * c - mz * s) / S, lz = (mx * s + mz * c) / S; if (moved < 1e-5) { lx = (-loco.right * dt) / S; lz = (loco.forward * dt) / S; } mx = lx; mz = lz;
    const k = damp(12, dt); this.vx += (-loco.right / S - this.vx) * k; this.vz += (loco.forward / S - this.vz) * k; this.spin += (dy / Math.max(dt, 1e-3) - this.spin) * damp(8, dt); this.combat += ((loco.combat ? 1 : 0) - this.combat) * damp(4, dt); if (dt <= 0) return;
    // --- planted feet stay where they are while the body travels
    const cy = Math.cos(-dy), sy = Math.sin(-dy); for (const L of this.legs) for (const f of [L.foot, L.from]) { const x = f.x - mx, z = f.z - mz; f.x = x * cy + z * sy; f.z = -x * sy + z * cy; }
    const v = Math.hypot(this.vx, this.vz), quad = info.kind === 'quad', gait = quad ? this.quadGait(v, S) : { f: clamp(v * 0.44 / 0.50, 1.3, 5.5), duty: clamp(0.62 - v * 0.03, 0.42, 0.62) }, busy = M.air + M.limp > 0.5; this.phase = (this.phase + dt * gait.f) % 1; const walking = v > 0.12;
    this.legs.forEach((L, i) => {
      const swing = 1 - gait.duty, off = quad ? QUADRUPED[this.gaitId][i] : ((i % 4) + (i > 3 ? 1 : 0)) % 2 ? 0.5 + (i % 4) * 0.035 : (i % 4) * 0.035; const err = Math.hypot(L.foot.x - L.home.x, L.foot.z - L.home.z); if (this.fresh || err > 1.4) { L.foot.copy(L.home); L.t = -1; }
      if (busy) { L.t = -1; L.foot.copy(L.home); L.foot.y = 0; return; }
      if (walking) { const p = (this.phase + off) % 1; if (p < swing) { if (L.t < 0) { L.from.copy(L.foot); L.t = 0; } L.dur = swing / gait.f; L.t = Math.max(L.t, p / swing); } else if (L.t >= 0) { L.t = 1; } }
      else if (L.t < 0 && err > (quad ? 0.05 : 0.07) && !this.legs.some((o, j) => o !== L && o.t >= 0 && (quad ? true : Math.abs(j % 4 - i % 4) < 2))) { L.from.copy(L.foot); L.t = 0; L.dur = 0.22; } else if (L.t >= 0) L.t += dt / L.dur;
      if (L.t >= 0) {
        const st = walking ? gait.duty / gait.f / 2 : 0, u = Math.min(L.t, 1), tx = L.home.x + this.vx * st + this.spin * st * L.home.z, tz = L.home.z + this.vz * st - this.spin * st * L.home.x, q = u * u * (3 - 2 * u), up = quad ? 0.055 + Math.min(v, 6) * 0.018 : 0.09 + Math.min(v, 4) * 0.02;
        L.foot.set(L.from.x + (tx - L.from.x) * q, Math.sin(Math.PI * Math.pow(u, 0.85)) * up, L.from.z + (tz - L.from.z) * q); if (L.t >= 1) { L.foot.y = 0; L.t = -1; }
      } else L.foot.y = 0;
    });
    this.fresh = false;
  }
  private gaitId: 0 | 1 | 2 = 0;
  private quadGait(v: number, S: number): { f: number; duty: number } {
    const r = 1 / Math.sqrt(S); if (this.gaitId === 0 && v > 1.9) this.gaitId = 1; else if (this.gaitId === 1 && v < 1.6) this.gaitId = 0; else if (this.gaitId === 1 && v > 4.1) this.gaitId = 2; else if (this.gaitId === 2 && v < 3.7) this.gaitId = 1; void r;
    if (this.gaitId === 0) return { f: clamp(v * 0.62 / 0.46, 0.7, 2), duty: 0.62 }; if (this.gaitId === 1) return { f: clamp(v * 0.44 / 0.56, 1.5, 3), duty: 0.44 }; return { f: clamp(v * 0.27 / 0.60, 1.9, 3.6), duty: 0.27 };
  }

  /** Body attitude, spine, head, tail, then the legs, then the matrices */
  private pose(dt: number): void {
    const { M, W, P, rest: R, info, B, legs } = this, quad = info.kind === 'quad', n = info.bones.length, t = this.time, v = Math.hypot(this.vx, this.vz), go = smooth(0.1, 1.2, v), run = quad && this.gaitId === 2 ? 1 : 0, ph = this.phase * Math.PI * 2, still = (1 - go) * (1 - M.limp), br = Math.sin(t * (this.combat > 0.5 ? 3.4 : 1.9)), cmb = this.combat * (1 - M.limp);
    this.bob += ((run ? 1 : 0) - this.bob) * damp(6, dt); const gal = this.bob, q = t4;
    // idle glances and sniffs
    const gl = Math.sin(t * 0.37) * Math.sin(t * 0.83 + 1) * still * (1 - cmb), sniff = smooth(0.80, 0.95, Math.sin(t * 0.19 + 2)) * still * (1 - cmb);
    let by = M.y - cmb * 0.045 * (quad ? 1 : 1.3) + br * 0.004 * still, bz = M.z, bp = M.pitch, br2 = M.roll, bya = M.yaw, flex = M.flex;
    if (quad) { by += go * (1 - gal) * Math.cos(ph * 2) * (this.gaitId ? 0.018 : 0.008) + gal * (Math.sin(ph + 0.6) * 0.045 - 0.03); bp += gal * Math.sin(ph + 2.2) * 0.13; flex += gal * Math.sin(ph + 3.6) * 0.20; br2 += go * (1 - gal) * Math.sin(ph) * 0.025; bya += -this.spin * 0.05; br2 += clamp(-this.spin * v * 0.02, -0.18, 0.18); }
    else { by += go * Math.cos(ph * 2) * 0.012 + Math.sin(t * 2.1) * 0.006 * still; bp += go * 0.03; }
    const body = quad ? B.pelvis : B.body, cx = 0, cyy = quad ? 0.68 : R[body * 3 + 1], cz = quad ? -0.08 : 0.05, base = q; qAxis(base, 0, 0, 1, 0, bya); qAxis(base, 4, 1, 0, 0, bp); qMul(base, 8, base, 0, base, 4); qAxis(base, 4, 0, 0, 1, br2); qMul(base, 12, base, 8, base, 4);
    W.set([0, 0, 0, 1], 0); P.set([0, 0, 0], 0); W.set(base.subarray(12, 16), body * 4); qRot(P, body * 3, W, body * 4, R[body * 3] - cx, R[body * 3 + 1] - cyy, R[body * 3 + 2] - cz); P[body * 3] += cx + M.x; P[body * 3 + 1] += cyy + by; P[body * 3 + 2] += cz + bz;
    const legBone = new Set<number>(); for (const L of legs) { legBone.add(L.a); legBone.add(L.b); legBone.add(L.c); if (L.d >= 0) legBone.add(L.d); }
    // look direction
    let ly = 0, lp = 0; if (this.lookT && M.limp < 0.3) { v0.copy(this.lookT).applyMatrix4(mInv.copy(this.root.matrixWorld).invert()); const hx = v0.x, hy = v0.y - R[B.head * 3 + 1], hz = v0.z - R[B.head * 3 + 2]; if (hz > -0.5) { ly = clamp(Math.atan2(hx, Math.max(hz, 0.05)), -1.1, 1.1); lp = clamp(-Math.atan2(hy, Math.hypot(hx, hz)), -0.5, 0.5); } } this.lookYaw += (ly - this.lookYaw) * damp(5, dt); this.lookPitch += (lp - this.lookPitch) * damp(5, dt);
    const loc = (b: number, x: number, y: number, z: number) => { const p = info.parents[b]; qAxis(t4, 0, 1, 0, 0, x); qAxis(t4, 4, 0, 1, 0, y); qMul(t4, 8, t4, 4, t4, 0); qAxis(t4, 0, 0, 0, 1, z); qMul(t4, 4, t4, 8, t4, 0); qMul(W, b * 4, W, p * 4, t4, 4); qRot(P, b * 3, W, p * 4, R[b * 3] - R[p * 3], R[b * 3 + 1] - R[p * 3 + 1], R[b * 3 + 2] - R[p * 3 + 2]); for (let k = 0; k < 3; k++) P[b * 3 + k] += P[p * 3 + k]; };
    const act = this.act ? clamp(this.act.w, 0, 1) : 0, mow = Math.sin(ph * 2 + 0.8) * go * (1 - gal) * 0.035;
    for (let b = 1; b < n; b++) {
      if (b === body || legBone.has(b)) continue; const nm = info.bones[b]; let x = 0, y = 0, z = 0;
      if (quad) {
        if (nm === 'spine1') { x = flex; y = go * (1 - gal) * Math.sin(ph) * 0.05 + this.spin * 0.05; } else if (nm === 'spine2') { x = flex * 0.8; y = this.spin * 0.05; } else if (nm === 'chest') { x = -flex * 0.6; y = this.spin * 0.05; }
        else if (nm === 'neck1') { x = M.neck * 0.6 + cmb * 0.24 * (1 - act) + go * 0.16 + sniff * 0.5 - bp * 0.5 + mow; y = this.lookYaw * 0.3 + gl * 0.35 + M.turn * 0.4 + this.spin * 0.08; } else if (nm === 'neck2') { x = M.neck * 0.4 + cmb * 0.08 * (1 - act) + go * 0.10 + sniff * 0.35; y = this.lookYaw * 0.3 + gl * 0.3 + M.turn * 0.3; }
        else if (nm === 'head') { x = M.head - cmb * 0.30 * (1 - act) - go * 0.22 - sniff * 0.5 + this.lookPitch * 0.6 - bp * 0.3 - mow; y = this.lookYaw * 0.3 + gl * 0.35 + M.turn * 0.3; z = M.tilt; } else if (nm === 'jaw') x = -0.045 + M.jaw * 0.75 + cmb * 0.10 * (1 - act) + (run * 0.16 + go * 0.05) * (1 - act) + sniff * 0;
        else if (nm.startsWith('ear')) { const l = nm.endsWith('l') ? 1 : -1, tw = Math.max(0, Math.sin(t * 1.3 + l * 2.1) - 0.93) * 6 * still; const bk = Math.max(M.ears, cmb * 0.8, gal * 0.7); x = -bk * 0.85; z = -l * (bk * 0.25 + tw * 0.3); y = l * tw * 0.8; }
        else if (nm.startsWith('tail')) { const i = +nm[4]; x = (i === 1 ? 1 : 0.5) * (0.10 - gal * 0.34 - go * 0.12 + cmb * -0.10 + M.tail * 0.6) + Math.sin(ph * 2 - i * 0.7) * go * 0.05; y = Math.sin(t * 1.1 - i * 0.55) * 0.09 * (still * 0.8 + 0.3) - this.spin * 0.10 + Math.sin(ph - i * 0.6) * go * 0.07; }
        else if (nm.startsWith('scap')) { const L = legs.find((o) => o.g === b)!; x = clamp((L.foot.z - L.home.z) * -0.45, -0.3, 0.3) * (1 - M.air) - M.air * M.reach * 0.35; }
      } else if (nm === 'abdomen') { x = M.abdomen * 0.9 + Math.sin(t * 1.9) * 0.025 + Math.cos(ph * 2 + 0.6) * go * 0.03 - bp * 0.35; y = Math.sin(ph) * go * 0.05 - this.spin * 0.04; } else if (nm === 'head') { y = this.lookYaw * 0.35; x = this.lookPitch * 0.3; }
      else if (nm.startsWith('fang')) x = M.fangs * 0.6 + Math.sin(t * 3 + (nm.endsWith('l') ? 0 : 1.4)) * 0.05; else if (nm.startsWith('palp_')) { const l = nm.endsWith('l') ? 1 : -1; x = Math.sin(t * 5.2 + l) * 0.13 * (0.4 + 0.6 * smooth(-0.2, 0.6, Math.sin(t * 0.9 + l))) + M.fangs * 0.4; y = l * Math.sin(t * 2.7 + l) * 0.08; } else if (nm.startsWith('palpb')) x = Math.sin(t * 5.2 + 1) * 0.12;
      loc(b, x, y, z);
    }
    for (const [i, L] of legs.entries()) this.leg(L, i, body, quad);
    const out = this.skel.boneMatrices as Float32Array; for (let b = 0; b < n; b++) compose(out, b * 16, P[b * 3], P[b * 3 + 1], P[b * 3 + 2], W, b * 4, R[b * 3], R[b * 3 + 1], R[b * 3 + 2]); this.skel.dirty = true; this.hackle.value = Math.max(M.hackle, cmb * 0.55);
    const h = B.head, put = (o: Object3D, x: number, y: number, z: number, b: number) => { qRot(t3, 0, W, b * 4, x - R[b * 3], y - R[b * 3 + 1], z - R[b * 3 + 2]); o.position.set(P[b * 3] + t3[0], P[b * 3 + 1] + t3[1], P[b * 3 + 2] + t3[2]); o.quaternion.set(W[b * 4], W[b * 4 + 1], W[b * 4 + 2], W[b * 4 + 3]); }, m = info.mouth;
    put(this.sockets.handR, m[0], m[1], m[2], h); put(this.sockets.handL, m[0], m[1], m[2], h); put(this.sockets.head, 0, R[h * 3 + 1] + 0.05, R[h * 3 + 2] + 0.04, h); const ch = quad ? B.chest : body; put(this.sockets.chest, 0, R[ch * 3 + 1], R[ch * 3 + 2], ch); put(this.sockets.back, 0, R[ch * 3 + 1] + 0.1, R[ch * 3 + 2], ch); put(this.sockets.hip, 0, R[body * 3 + 1], R[body * 3 + 2], body);
    this.root.updateMatrixWorld();      // the game does not refresh the whole scene every frame
  }

  private leg(L: Leg, i: number, body: number, quad: boolean): void {
    const { M, W, P, rest: R, info } = this, r = (b: number, v: Vector3) => v.set(R[b * 3], R[b * 3 + 1], R[b * 3 + 2]), p = info.parents[L.a], bq = body * 4; const front = quad ? L.front : i % 4 === 0;
    qRot(P, L.a * 3, W, p * 4, R[L.a * 3] - R[p * 3], R[L.a * 3 + 1] - R[p * 3 + 1], R[L.a * 3 + 2] - R[p * 3 + 2]); for (let k = 0; k < 3; k++) P[L.a * 3 + k] += P[p * 3 + k]; const hip = v0.set(P[L.a * 3], P[L.a * 3 + 1], P[L.a * 3 + 2]);
    // where the foot goes: on the ground, or carried along by the body (in the air, lying down)
    const foot = v1.set(L.foot.x, L.foot.y + (quad ? R[L.d * 3 + 1] : L.home.y), L.foot.z); let lift = L.foot.y;
    if (M.pawY || M.pawZ || M.pawX) { const on = quad ? (front && L.side < 0 ? 1 : 0) : i % 4 === 0 ? 1 : i % 4 === 1 ? 0.35 : 0; foot.x += M.pawX * on; foot.y += M.pawY * on; foot.z += M.pawZ * on; lift += M.pawY * on; }
    const free = Math.max(M.air, M.limp); if (free > 0) {
      const f = v2.copy(L.home); f.y += quad ? R[L.d * 3 + 1] : 0;
      if (quad) { if (M.air > M.limp) { f.y += 0.14; f.z += front ? 0.10 + 0.24 * M.reach : -0.06 - 0.22 * M.reach; } else { f.y += front ? 0.10 : 0.12; f.z += front ? 0.07 : -0.02; } }
      else { const cu = M.curl; f.x *= 1 - 0.80 * cu; f.z = f.z * (1 - 0.80 * cu) + 0.03 * cu; f.y += 0.12 * M.air + 0.04 * cu * (i % 3) - 0.02 * cu; }
      r(body, v3); f.sub(v3); turn(W, bq, f); f.x += P[body * 3]; f.y += P[body * 3 + 1]; f.z += P[body * 3 + 2]; if (quad && M.limp > 0.5) f.y = Math.max(0.03, 0.035 + (f.y - 0.05) * 0.35); else f.y = Math.max(f.y, 0.02); foot.lerp(f, free); lift = lift * (1 - free) + free * 0.1;
    }
    // last segment keeps roughly its resting lean; it folds back while the foot is carried
    const seg = v2; if (quad) { r(L.d, seg).sub(r(L.c, v3)); const fold = clamp(lift * 4.2, 0, 1) * (front ? 1.05 : 0.75) + (L.t < 0 ? clamp((L.home.z - L.foot.z) * 1.1, -0.15, 0.55) : 0) * (1 - free); const cs = Math.cos(fold), sn = Math.sin(fold), y = seg.y, z = seg.z; seg.y = y * cs - z * sn; seg.z = y * sn + z * cs; }
    else { seg.copy(L.home).sub(r(L.c, v3)); const a = Math.atan2(foot.x - hip.x, foot.z - hip.z) - Math.atan2(L.home.x - R[L.a * 3], L.home.z - R[L.a * 3 + 2]), cs = Math.cos(a), sn = Math.sin(a), x = seg.x, z = seg.z; seg.x = x * cs + z * sn; seg.z = -x * sn + z * cs; }
    if (free > 0) { v3.copy(seg); turn(W, bq, v3); seg.lerp(v3, free).setLength(quad ? r(L.d, v3).distanceTo(r(L.c, v4)) : L.home.distanceTo(r(L.c, v4))); }
    const end = v3.copy(foot).sub(seg), to = end.sub(hip); let D = to.length(); const max = (L.l1 + L.l2) * 0.995, min = Math.abs(L.l1 - L.l2) * 1.05 + 0.01; const Dc = clamp(D, min, max); to.multiplyScalar(1 / (D || 1)); D = Dc;
    // knee: law of cosines in the plane of the resting bend
    const hint = v4.set(R[L.b * 3] - (R[L.a * 3] + R[L.c * 3]) / 2, R[L.b * 3 + 1] - (R[L.a * 3 + 1] + R[L.c * 3 + 1]) / 2, R[L.b * 3 + 2] - (R[L.a * 3 + 2] + R[L.c * 3 + 2]) / 2); turn(W, bq, hint); hint.addScaledVector(to, -hint.dot(to)).normalize();
    const ca = clamp((L.l1 * L.l1 + D * D - L.l2 * L.l2) / (2 * L.l1 * D), -1, 1), sa = Math.sqrt(1 - ca * ca), kx = hip.x + (to.x * ca + hint.x * sa) * L.l1, ky = hip.y + (to.y * ca + hint.y * sa) * L.l1, kz = hip.z + (to.z * ca + hint.z * sa) * L.l1, ax = hip.x + to.x * D, ay = hip.y + to.y * D, az = hip.z + to.z * D;
    P.set([kx, ky, kz], L.b * 3); P.set([ax, ay, az], L.c * 3);
    const aim = (b: number, e: number, dx: number, dy: number, dz: number, home?: Vector3) => { qRot(t3, 0, W, bq, (home ? home.x : R[e * 3]) - R[b * 3], (home ? home.y : R[e * 3 + 1]) - R[b * 3 + 1], (home ? home.z : R[e * 3 + 2]) - R[b * 3 + 2]); qBetween(t4, 0, t3[0], t3[1], t3[2], dx, dy, dz); qMul(W, b * 4, t4, 0, W, bq); };
    aim(L.a, L.b, kx - hip.x, ky - hip.y, kz - hip.z); aim(L.b, L.c, ax - kx, ay - ky, az - kz); if (L.d >= 0) aim(L.c, L.d, seg.x, seg.y, seg.z); else aim(L.c, L.c, seg.x, seg.y, seg.z, L.home);
    if (L.d >= 0) { P.set([ax + seg.x, ay + seg.y, az + seg.z], L.d * 3); const tip = clamp(lift * 6, 0, 1) * 0.7; qAxis(t4, 0, 1, 0, 0, tip); W.set(t4.subarray(0, 4), L.d * 4); if (free > 0) { qMul(t4, 4, W, bq, t4, 0); const k = free, a = L.d * 4; for (let j = 0; j < 4; j++) W[a + j] += (t4[4 + j] - W[a + j]) * k; const l = 1 / Math.hypot(W[a], W[a + 1], W[a + 2], W[a + 3]); for (let j = 0; j < 4; j++) W[a + j] *= l; } }
  }
}
/** Footfall offsets per gait: front left, front right, hind left, hind right */
const QUADRUPED = [[0.25, 0.75, 0, 0.5], [0, 0.5, 0.5, 0], [0.50, 0.40, 0.92, 0]] as const;
/** The same vertices, drawn n times by one call */
function shelled(g: BufferGeometry, n: number): BufferGeometry { const i = new InstancedBufferGeometry(); for (const [name, a] of Object.entries(g.attributes)) i.setAttribute(name, a as never); i.setIndex(g.index); i.instanceCount = n; return i; }
