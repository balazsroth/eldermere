import {
  AddEquation, Color, CustomBlending, DynamicDrawUsage, GLSL3, InstancedBufferGeometry, InstancedInterleavedBuffer, InterleavedBufferAttribute,
  Float32BufferAttribute, Mesh, OneFactor, OneMinusSrcAlphaFactor, RawShaderMaterial, Sphere, Vector3, Vector4, type IUniform, type Scene,
} from 'three';
import { COMMON, UNIFORMS, VERTEX_COMMON } from './glsl';
import { RAMP, type RampId, type VfxTextures } from './textures';

/** Sprite cells (sheet 3) and flipbooks. */
export const SPRITE = {
  glow: 0, dot: 1, star: 2, star6: 3, ring: 4, softRing: 5, streak: 6, ember: 7, shard: 8, snow: 12, leaf: 16, rune: 20, arc: 28,
  wisp: 32, drops: 36, chip: 40, swirl: 44, crescent: 46, shaft: 48, burst: 49, puff: 51, bubble: 52, glint: 53, feather: 54, disc: 55,
  explosion: 64, fireball: 65, wispFire: 66, torch: 67, flame: 68, smoke: 69, wispy: 70, thin: 71, plume: 72,
} as const;
export type SpriteId = keyof typeof SPRITE;

/** Number of variants that follow the first cell; one is picked at random. */
const VARIANTS: Partial<Record<SpriteId, number>> = { shard: 4, snow: 4, leaf: 4, rune: 8, arc: 4, wisp: 4, drops: 4, chip: 4, swirl: 2, burst: 2 };

// x, y of the first cell in the sheet, cell size (all in units of the sheet)
const BOOKS: [number, number, number, number, number, number, number, number][] = [
  // x, y, w, h, columns, frames, layer, height/width
  [0, 0, 409 / 2048, 409 / 2048, 5, 25, 0, 1],
  [0, 0, 1 / 16, 1 / 16, 8, 64, 1, 1],
  [0.5, 0, 1 / 16, 1 / 16, 8, 64, 1, 1],
  [0, 0.5, 1 / 16, 1 / 8, 8, 32, 1, 2],
  [0.5, 0.5, 1 / 16, 1 / 8, 8, 32, 1, 2],
  [0, 0, 1 / 16, 1 / 16, 8, 64, 2, 1],
  [0.5, 0, 1 / 16, 1 / 16, 8, 64, 2, 1],
  [0, 0.5, 1 / 16, 1 / 16, 8, 64, 2, 1],
  [0.5, 0.5, 204 / 2048, 204 / 2048, 5, 25, 2, 1],
];

const STRIDE = 36;
export const MAX_LIGHTS = 6;

const VERT = /* glsl */ `
precision highp float; precision highp int; precision highp sampler2D;
uniform mat4 viewMatrix, projectionMatrix;
uniform vec4 uBookA[9], uBookB[9]; uniform vec4 uLightPos[${MAX_LIGHTS}]; uniform vec3 uLightColor[${MAX_LIGHTS}]; uniform float uSizeScale;
in vec2 position;
in vec4 aPos, aVel, aSize, aPhys, aLook, aLook2, aTint, aTarget, aExtra;
out vec4 vUv; out vec4 vTint; out vec4 vParam; flat out ivec3 vIds; out vec3 vLight; out vec4 vMisc;
${UNIFORMS}${VERTEX_COMMON}
vec3 pathAt(float age, float t) {
  float d = max(aPhys.y, 1e-3), e = (1.0 - exp(-d * age)) / d;
  vec3 p = aPos.xyz + aVel.xyz * e; p.y += aPhys.x * (age - e) / d;
  float mode = floor(aTarget.w), k = fract(aTarget.w) * 10.0;
  if (mode == 1.0) p = mix(p, aTarget.xyz, pow(t, k));                    // drawn in
  else if (mode == 2.0 || mode == 3.0) {                                  // orbit around a vertical axis; 3 also spirals in
    float w = (k - 5.0) * 2.4; vec3 q = p - aTarget.xyz; float a = w * age; float c = cos(a), s = sin(a);
    q.xz = mat2(c, s, -s, c) * q.xz; if (mode == 3.0) q *= 1.0 - t * t; p = aTarget.xyz + q;
  }
  if (aPhys.z > 0.0) p += swirl(aPos.xyz * aPhys.w + aExtra.w * 6.0 + vec3(0.0, uClock * 0.25, 0.0) + (p - aPos.xyz) * aPhys.w * 0.6) * aPhys.z * age / (1.0 + 0.35 * age);
  float floorY = aExtra.x; if (p.y < floorY) { float q = floorY - p.y; p.y = floorY + q * 0.45 * exp(-q * 3.0); }
  return p;
}
void main() {
  float age = uClock - aPos.w, t = age / aVel.w;
  if (t < 0.0 || t >= 1.0 || aVel.w <= 0.0) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
  vec3 p = pathAt(age, t);
  float size = mix(aSize.x, aSize.y, pow(t, aLook2.z)) * uSizeScale;
  int id = int(aLook.x + 0.5);
  float aspect = 1.0; vec2 uv = position * 0.5 + 0.5; uv.y = 1.0 - uv.y;
  float blend = 0.0; int layer = 3;
  if (id < 64) {
    vec2 cell = vec2(float(id & 7), float(id >> 3)); vUv = vec4((cell + uv) / 8.0, (cell + uv) / 8.0);
    vMisc = vec4((cell + 0.012) / 8.0, (cell + 0.988) / 8.0);
  } else {
    vec4 a = uBookA[id - 64], b = uBookB[id - 64]; float n = b.y, loops = aExtra.y;
    float f = loops > 0.0 ? mod(aExtra.w * n + t * n * loops, n) : pow(t, 0.62) * (n - 1.001);
    float f0 = floor(f), f1 = loops > 0.0 ? mod(f0 + 1.0, n) : min(f0 + 1.0, n - 1.0); blend = f - f0;
    if (loops > 0.0 && aExtra.w > 0.5) uv.x = 1.0 - uv.x;
    vUv = vec4(a.xy + (vec2(mod(f0, b.x), floor(f0 / b.x)) + uv) * a.zw, a.xy + (vec2(mod(f1, b.x), floor(f1 / b.x)) + uv) * a.zw);
    layer = int(b.z); aspect = b.w; vMisc = vec4(0.0);
  }
  float fade = smoothstep(0.0, max(aLook2.w, 1e-3), t) * (1.0 - smoothstep(aTint.w, 1.0, t));
  vec4 mv = viewMatrix * vec4(p, 1.0);
  vec2 q = position * vec2(1.0, aspect);
  float stretch = aLook2.y;
  if (stretch != 0.0) {
    // Along the path on screen: sparks, flying shards, rising flames.
    vec3 p2 = pathAt(age + 0.016, t); vec3 dv = (viewMatrix * vec4(p2, 1.0)).xyz - mv.xyz;
    float speed = length(dv) / 0.016; vec2 ax = length(dv.xy) > 1e-5 ? normalize(dv.xy) : vec2(0.0, 1.0);
    // stretch = seconds of motion that the streak covers; the streak sprite fills a fifth of its cell
    float len = aspect * size + abs(stretch) * speed;
    vec2 r = vec2(position.x * size * (id == 6 ? 4.0 : 1.0), position.y * len) * 0.5;
    mv.xy += vec2(ax.y, -ax.x) * r.x + ax * r.y;
  } else {
    float a = aSize.z + aSize.w * age, c = cos(a), s = sin(a);
    if (aspect > 1.5) q.y += 0.8;                                         // flames stand on their point
    mv.xy += mat2(c, s, -s, c) * q * size * 0.5;
  }
  gl_Position = projectionMatrix * mv;
  float near = stretch != 0.0 ? smoothstep(0.6, 2.4, -mv.z) : smoothstep(0.25, 1.1, -mv.z);
  vTint = vec4(aTint.rgb, fade * near);
  vParam = vec4(aLook.z, aLook.w, aLook2.x, blend);
  vIds = ivec3(layer, int(aLook.y + 0.5), id == 0 ? 1 : 0);
  // Light on smoke: sky, wrapped sun, and the flashes of other spells.
  vLight = vec3(0.0);
  if (aExtra.z > 0.0) {
    vLight = max(uAmbient * 0.32 + uSunColor * 0.16, vec3(0.05, 0.056, 0.072)); // smoke stays readable at night
    vec3 flash = vec3(0.0);
    for (int i = 0; i < ${MAX_LIGHTS}; i++) {
      vec3 d = uLightPos[i].xyz - p; float r2 = dot(d, d), R = max(uLightPos[i].w, 0.01);
      float w = max(1.0 - r2 / (R * R), 0.0); flash += uLightColor[i] * (w * w / (r2 + 1.0)) * 0.16;
    }
    vLight += flash * 1.1 / (1.1 + max(flash.r, max(flash.g, flash.b)));  // a flash tints smoke, it does not bleach it
    vLight *= aExtra.z;
  }
  vMisc = id < 64 ? vMisc : vec4(0.0, 0.0, 1.0, 1.0);
}`;

const FRAG = /* glsl */ `
precision highp float; precision highp int; precision highp sampler2D; precision highp sampler2DArray;
uniform sampler2DArray tSheets; uniform sampler2D tRamps;
in vec4 vUv; in vec4 vTint; in vec4 vParam; flat in ivec3 vIds; in vec3 vLight; in vec4 vMisc;
out vec4 o;
${COMMON}
void main() {
  float layer = float(vIds.x);
  vec4 s = texture(tSheets, vec3(clamp(vUv.xy, vMisc.xy, vMisc.zw), layer));
  if (vParam.w > 0.0) s = mix(s, texture(tSheets, vec3(vUv.zw, layer)), vParam.w);
  float fade = vTint.a, z = fragZ();
  // Smoke is eaten away from its thin parts instead of turning uniformly transparent.
  float er = (1.0 - fade) * 0.55;
  float a = s.a * smoothstep(er, er + 0.32, s.a + fade * 0.25) * min(fade * 1.6, 1.0);
  float soft = softDepth(z, 0.12 + 0.5 * vParam.y);
  a *= soft;
  if (a < 0.002) discard;
  float heat = s.r * (0.5 + 0.5 * fade);
  // A plain glow keeps one hue and falls off smoothly; everything else runs through the whole ramp.
  bool halo = vIds.z == 1;
  vec3 ramp = (halo ? heat * heat : 1.0) * textureLod(tRamps, vec2((halo ? 0.62 : heat) * 0.996 + 0.002, (float(vIds.y) + 0.5) / 16.0), 0.0).rgb;
  vec3 light = ramp * vTint.rgb * (vParam.x * soft * min(fade * 1.6, 1.0));
  float cover = a * vParam.y;                      // opacity
  vec3 body = vTint.rgb * vLight * (0.25 + 1.5 * s.g * s.g + 0.35 * s.g) * cover;
  o = applyFog(light, body, cover * (1.0 - vParam.z), z);
}`;

/** Declarative burst. Pairs are random ranges. */
export interface Emit {
  sprite: SpriteId;
  at: Vector3;
  /** Emit along the segment from `from` to `at`, spread over the last `dt` seconds (gapless trails). */ from?: Vector3; dt?: number;
  /** Radius of the start volume; with `ring` only its rim (in the plane of `axis`); `flat` squashes it vertically (0..1). */
  radius?: number; ring?: boolean; flat?: number; axis?: Vector3;
  dir?: Vector3; /** Half angle, radians; Math.PI = everywhere. */ cone?: number; /** Only upwards. */ hemi?: boolean;
  /** Speed outwards from `at`, added to the direction speed. */ out?: [number, number];
  speed?: [number, number]; inherit?: Vector3;
  life: [number, number]; size: [number, number]; /** End size relative to start. */ grow?: number; growPow?: number;
  spin?: [number, number]; rot?: [number, number]; gravity?: number; drag?: number; noise?: number; noiseFreq?: number;
  ramp?: RampId; /** Emission multiplier. */ glow?: number; /** Opacity of the body, 0..1. */ opacity?: number; /** 1 = pure light, no body. */ additive?: number;
  tint?: Color | number; tintVar?: number; /** How much scene light the body takes. */ lit?: number;
  stretch?: number; fadeIn?: number; fadeOut?: number; loops?: number; floor?: number;
  target?: Vector3; /** Easing power, 0.1..9.9 (in), or turns: -2..2 (orbit, vortex). */ pull?: number; mode?: 'in' | 'orbit' | 'vortex';
  delay?: [number, number];
}

const tmp = new Vector3(), tan = new Vector3(), bit = new Vector3(), dirV = new Vector3(), col = new Color(), UP = new Vector3(0, 1, 0);

export function material(name: string, vertexShader: string, fragmentShader: string, uniforms: Record<string, IUniform>): RawShaderMaterial {
  return new RawShaderMaterial({
    name, glslVersion: GLSL3, vertexShader, fragmentShader, uniforms, transparent: true, depthTest: false, depthWrite: false,
    blending: CustomBlending, blendEquation: AddEquation, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor,
    blendSrcAlpha: OneFactor, blendDstAlpha: OneMinusSrcAlphaFactor, toneMapped: false,
  });
}

class Layer {
  readonly mesh: Mesh;
  readonly buffer: InstancedInterleavedBuffer;
  readonly data: Float32Array;
  private geometry = new InstancedBufferGeometry();
  private deaths: Float64Array;
  private cursor = 0; private high = 0; private lo = Infinity; private hi = -1;
  lastDeath = -1;

  constructor(readonly capacity: number, mat: RawShaderMaterial, order: number, scene: Scene) {
    this.data = new Float32Array(capacity * STRIDE);
    this.deaths = new Float64Array(capacity).fill(-1);
    this.buffer = new InstancedInterleavedBuffer(this.data, STRIDE, 1); this.buffer.setUsage(DynamicDrawUsage);
    // The range stays pending until the GPU really has it: updates can run without a draw in between.
    this.buffer.onUpload(() => { this.lo = Infinity; this.hi = -1; });
    const g = this.geometry;
    g.setAttribute('position', new Float32BufferAttribute([-1, -1, 1, -1, 1, 1, -1, 1], 2)); g.setIndex([0, 1, 2, 0, 2, 3]);
    ['aPos', 'aVel', 'aSize', 'aPhys', 'aLook', 'aLook2', 'aTint', 'aTarget', 'aExtra'].forEach((n, i) => g.setAttribute(n, new InterleavedBufferAttribute(this.buffer, 4, i * 4)));
    g.instanceCount = 0; g.boundingSphere = new Sphere(new Vector3(), Infinity);
    this.mesh = new Mesh(g, mat); this.mesh.frustumCulled = false; this.mesh.renderOrder = order; this.mesh.visible = false; scene.add(this.mesh);
  }
  /** Oldest-first ring; when it is full the oldest particle is replaced. */
  slot(death: number): number {
    const i = this.cursor; this.cursor = (this.cursor + 1) % this.capacity;
    this.deaths[i] = death; if (death > this.lastDeath) this.lastDeath = death;
    if (i + 1 > this.high) this.high = i + 1; if (i < this.lo) this.lo = i; if (i > this.hi) this.hi = i;
    return i * STRIDE;
  }
  flush(now: number): boolean {
    if (now > this.lastDeath && this.high > 0) { this.cursor = this.high = 0; this.lo = Infinity; this.hi = -1; }
    if (this.hi >= 0) {
      this.buffer.clearUpdateRanges(); this.buffer.addUpdateRange(this.lo * STRIDE, (this.hi - this.lo + 1) * STRIDE);
      this.buffer.needsUpdate = true;
    }
    this.geometry.instanceCount = this.high; this.mesh.visible = this.high > 0;
    return this.high > 0;
  }
  clear(): void { for (let i = 0; i < this.high; i++) { this.data[i * STRIDE + 7] = 0; this.deaths[i] = -1; } this.lastDeath = -1; this.lo = 0; this.hi = this.high - 1; }
  shift(by: number): void {
    for (let i = 0; i < this.high; i++) { this.data[i * STRIDE + 3] -= by; this.deaths[i] -= by; }
    this.lastDeath -= by; this.lo = 0; this.hi = this.high - 1;
  }
}

/** All billboards of the game in two draw calls: bodies (smoke, dust, leaves) and light (fire, sparks, glows). */
export class Particles {
  readonly body: Layer; readonly light: Layer;
  readonly uniforms: Record<string, IUniform>;
  now = 0;
  /** Particle count multiplier of the quality level. */ density = 1;

  constructor(scene: Scene, shared: Record<string, IUniform>, tex: VfxTextures, capacity: number, private rand: () => number) {
    const A = BOOKS.map((b) => new Vector4(b[0], b[1], b[2], b[3])), B = BOOKS.map((b) => new Vector4(b[4], b[5], b[6], b[7]));
    this.uniforms = { ...shared, tSheets: { value: tex.sheets }, tRamps: { value: tex.ramps }, uBookA: { value: A }, uBookB: { value: B }, uSizeScale: { value: 1 } };
    const mat = material('VfxParticles', VERT, FRAG, this.uniforms);
    this.body = new Layer(Math.max(256, Math.floor(capacity * 0.35)), mat, 10, scene);
    this.light = new Layer(Math.max(512, Math.floor(capacity * 0.65)), mat, 30, scene);
  }

  private range(r: [number, number]): number { return r[0] + (r[1] - r[0]) * this.rand(); }

  /** Emits `count` particles, scaled by the quality level (small counts are never dropped to zero). */
  emit(count: number, e: Emit): void {
    const r = this.rand;
    let n = count < 4 ? count : count * this.density;
    n = Math.floor(n) + (r() < n - Math.floor(n) ? 1 : 0);
    if (n <= 0) return;
    const additive = e.additive ?? (e.opacity ? 0 : 1);
    const layer = additive > 0.5 || (e.glow ?? 0) > 0 ? this.light : this.body;
    const id = SPRITE[e.sprite], variants = VARIANTS[e.sprite] ?? 1, d = layer.data;
    const dir = e.dir ? dirV.copy(e.dir).normalize() : dirV.copy(UP), cone = e.cone ?? 0;
    const axis = e.axis ?? UP;
    if (e.tint instanceof Color) col.copy(e.tint); else col.set(e.tint ?? 0xffffff);
    const cr = col.r, cg = col.g, cb = col.b;
    for (let i = 0; i < n; i++) {
      const life = this.range(e.life), u = r(), delay = e.delay ? this.range(e.delay) : 0;
      const birth = this.now + delay - (e.dt ?? 0) * u;
      const o = layer.slot(birth + life);
      // start point
      let x = e.at.x, y = e.at.y, z = e.at.z;
      if (e.from) { x += (e.from.x - x) * u; y += (e.from.y - y) * u; z += (e.from.z - z) * u; }
      let ox = 0, oy = 0, oz = 0;
      if (e.radius) {
        if (e.ring) {
          tan.set(1, 0, 0); if (Math.abs(axis.x) > 0.9) tan.set(0, 0, 1);
          bit.crossVectors(axis, tan).normalize(); tan.crossVectors(bit, axis).normalize();
          const a = r() * Math.PI * 2, q = e.radius; ox = tan.x * Math.cos(a) * q + bit.x * Math.sin(a) * q; oy = tan.y * Math.cos(a) * q + bit.y * Math.sin(a) * q; oz = tan.z * Math.cos(a) * q + bit.z * Math.sin(a) * q;
        } else {
          const c = r() * 2 - 1, a = r() * Math.PI * 2, s = Math.sqrt(1 - c * c), q = e.radius * Math.cbrt(r()); ox = s * Math.cos(a) * q; oy = c * q * (1 - (e.flat ?? 0)); oz = s * Math.sin(a) * q;
          if (e.flat && e.flat > 0.9) { const w = e.radius * Math.sqrt(r()); ox = Math.cos(a) * w; oz = Math.sin(a) * w; }
        }
      }
      // velocity
      let vx = e.inherit?.x ?? 0, vy = e.inherit?.y ?? 0, vz = e.inherit?.z ?? 0;
      if (e.speed) {
        const c = 1 - r() * (1 - Math.cos(cone)), s = Math.sqrt(Math.max(0, 1 - c * c)), a = r() * Math.PI * 2;
        tan.set(Math.abs(dir.y) > 0.9 ? 1 : 0, Math.abs(dir.y) > 0.9 ? 0 : 1, 0); bit.crossVectors(dir, tan).normalize(); tan.crossVectors(bit, dir);
        tmp.set(0, 0, 0).addScaledVector(dir, c).addScaledVector(tan, s * Math.cos(a)).addScaledVector(bit, s * Math.sin(a));
        if (e.hemi && tmp.y < 0) tmp.y = -tmp.y;
        const q = this.range(e.speed); vx += tmp.x * q; vy += tmp.y * q; vz += tmp.z * q;
      }
      if (e.out) { const l = Math.hypot(ox, oy, oz) || 1, q = this.range(e.out) / l; vx += ox * q; vy += oy * q; vz += oz * q; }
      const size = this.range(e.size), k = 1 + (r() - 0.5) * 2 * (e.tintVar ?? 0);
      d[o] = x + ox; d[o + 1] = y + oy; d[o + 2] = z + oz; d[o + 3] = birth;
      d[o + 4] = vx; d[o + 5] = vy; d[o + 6] = vz; d[o + 7] = life;
      d[o + 8] = size; d[o + 9] = size * (e.grow ?? 1); d[o + 10] = e.rot ? this.range(e.rot) : e.sprite === 'torch' || e.sprite === 'flame' ? (r() - 0.5) * 0.3 : r() * Math.PI * 2;
      d[o + 11] = e.spin ? this.range(e.spin) * (r() < 0.5 ? -1 : 1) : 0;
      d[o + 12] = e.gravity ?? 0; d[o + 13] = e.drag ?? 0; d[o + 14] = e.noise ?? 0; d[o + 15] = e.noiseFreq ?? 1;
      d[o + 16] = id + Math.floor(r() * variants); d[o + 17] = RAMP[e.ramp ?? 'mono']; d[o + 18] = e.glow ?? (e.opacity ? 0 : 1); d[o + 19] = e.opacity ?? 1;
      d[o + 20] = additive; d[o + 21] = e.stretch ?? 0; d[o + 22] = e.growPow ?? 0.6; d[o + 23] = e.fadeIn ?? 0.05;
      d[o + 24] = cr * k; d[o + 25] = cg * k; d[o + 26] = cb * k; d[o + 27] = e.fadeOut ?? 0.45;
      if (e.target) {
        const m = e.mode ?? 'in', p = e.pull ?? 2;
        d[o + 28] = e.target.x; d[o + 29] = e.target.y; d[o + 30] = e.target.z;
        d[o + 31] = m === 'in' ? 1 + Math.min(9.9, Math.max(0.1, p)) / 10 : (m === 'orbit' ? 2 : 3) + Math.min(9.9, Math.max(0.1, p + 5)) / 10;
      } else d[o + 31] = 0;
      d[o + 32] = e.floor ?? -1e6; d[o + 33] = e.loops ?? 0; d[o + 34] = e.lit ?? (e.glow && e.ramp !== undefined && e.tint === undefined ? 0 : 1); d[o + 35] = r();
    }
  }

  /** Returns true while anything is alive. */
  update(now: number): boolean {
    this.now = now;
    const a = this.body.flush(now), b = this.light.flush(now);
    return a || b;
  }
  shift(by: number): void { this.body.shift(by); this.light.shift(by); }
  clear(): void { this.body.clear(); this.light.clear(); }
}
