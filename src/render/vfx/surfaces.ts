import {
  BufferGeometry, Color, CylinderGeometry, DoubleSide, Float32BufferAttribute, Group, IcosahedronGeometry, Mesh, PlaneGeometry, RawShaderMaterial, Vector4,
  type IUniform, type Scene,
} from 'three';
import { COMMON } from './glsl';
import { material } from './particles';
import { RAMP, type RampId, type VfxTextures } from './textures';

/**
 * shell: magic barrier around a body. dome: large sanctuary. beam: column of light. wall: rising ring of force.
 * arc: swept crescent of a weapon. rift: hole in space. gate: standing portal disc. sheet: ice or energy cone.
 */
const KIND = { shell: 0, dome: 1, beam: 2, wall: 3, arc: 4, rift: 5, orb: 6 } as const;
export type SurfaceKind = keyof typeof KIND;

const VERT = /* glsl */ `
precision highp float; precision highp int; precision highp sampler2D;
uniform mat4 modelMatrix, viewMatrix, projectionMatrix;
in vec3 position, normal; in vec2 uv;
out vec3 vWorld, vNormal, vLocal; out vec2 vUv;
void main() {
  vec4 w = modelMatrix * vec4(position, 1.0); vWorld = w.xyz; vLocal = position; vUv = uv;
  mat3 m = mat3(modelMatrix); vNormal = normalize(m * (normal / vec3(dot(m[0], m[0]), dot(m[1], m[1]), dot(m[2], m[2]))));
  gl_Position = projectionMatrix * viewMatrix * w;
}`;

const FRAG = /* glsl */ `
precision highp float; precision highp int; precision highp sampler2D;
uniform sampler2D tRamps, tNoise; uniform vec4 uP, uQ; uniform vec3 uTint; uniform float uRow;   // P: progress, opacity, glow, seed; Q: free
in vec3 vWorld, vNormal, vLocal; in vec2 vUv; out vec4 o;
${COMMON}
#define PI 3.14159265
vec3 ramp(float h) { return textureLod(tRamps, vec2(clamp(h, 0.0, 1.0) * 0.996 + 0.002, (uRow + 0.5) / 16.0), 0.0).rgb; }
float band(float d, float w) { return exp(-d * d / (w * w)); }
/** Distance to the border of a hexagon grid, 0 at the border. */
vec3 hex(vec2 p) { vec2 s = vec2(1.0, 1.7320508); vec4 c = floor(vec4(p, p - vec2(0.5, 1.0)) / s.xyxy) + 0.5; vec4 h = vec4(p - c.xy * s, p - (c.zw + 0.5) * s);
  vec4 g = dot(h.xy, h.xy) < dot(h.zw, h.zw) ? vec4(h.xy, c.xy) : vec4(h.zw, c.zw + 0.5); vec2 a = abs(g.xy); return vec3(0.5 - max(dot(a, s * 0.5), a.x), g.zw); }
void main() {
  float t = uP.x, a = uP.y, glow = uP.z, seed = uP.w;
  vec3 V = normalize(uCamPos - vWorld), N = normalize(vNormal); if (dot(N, V) < 0.0) N = -N;
  float fr = 1.0 - dot(N, V), z = fragZ(), gap = sceneZ() - z; if (gap < 0.0) discard;
  float heat = 0.0, cover = 0.0; vec3 body = vec3(0.0);
#if KIND == 0
  vec3 n = normalize(vLocal); vec2 p = vec2(atan(n.x, n.z) / PI * 7.0, n.y * 6.4);
  vec3 h = hex(p * 1.0); float nz = texture(tNoise, vec2(h.y * 0.137, h.z * 0.311) + seed).r;
  float flow = texture(tNoise, n.xy * 0.35 + uClock * 0.06).r;
  float cell = smoothstep(0.07, 0.0, h.x), lit = smoothstep(0.55, 0.95, nz + 0.25 * sin(uClock * 1.7 + nz * 30.0));
  float hit = band(acos(clamp(dot(n, uQ.xyz), -1.0, 1.0)) - uQ.w * 2.4, 0.22) * step(0.001, uQ.w) * (1.0 - uQ.w);
  float grow = smoothstep(0.0, 0.18, t * 1.25 - (0.5 + n.y * 0.5)), front = band(t * 1.25 - (0.5 + n.y * 0.5) - 0.06, 0.07);
  heat = (pow(fr, 3.2) * 0.62 + cell * (0.10 + 0.34 * pow(fr, 1.5) + hit * 0.7) + lit * 0.10 * (0.4 + flow) + hit * 0.45) * grow + front * 0.7 * step(t, 0.99);
  heat += band(gap, 0.09) * 0.32 * grow; cover = (0.05 + 0.18 * pow(fr, 2.0)) * grow; body = ramp(0.3) * 0.5;
#elif KIND == 1
  vec3 n = normalize(vLocal); float flow = texture(tNoise, vec2(atan(n.x, n.z) / PI * 1.5, n.y * 0.7 - uClock * 0.045)).r, fine = texture(tNoise, vec2(atan(n.x, n.z) / PI * 4.0 + uClock * 0.02, n.y * 1.9)).g;
  float grow = smoothstep(0.0, 0.12, t * 1.1 - n.y);
  float rim = pow(fr, 2.6); float ribs = band(abs(fract(atan(n.x, n.z) / PI * 6.0) - 0.5) - 0.5, 0.035) * (1.0 - n.y);
  heat = (rim * 0.52 + fine * 0.13 * (0.3 + flow) + ribs * 0.34 * (0.4 + flow) + band(gap, 0.2) * 0.5 + pow(1.0 - n.y, 6.0) * 0.28) * grow + band(t * 1.1 - n.y, 0.05) * 0.6 * step(t, 0.99);
#elif KIND == 2
  float face = 1.0 - fr; float y = vUv.y;
  float n1 = texture(tNoise, vec2(vUv.x * 3.0 + seed, y * uQ.x - uClock * uQ.y)).r, n2 = texture(tNoise, vec2(vUv.x * 5.0 - seed, y * uQ.x * 0.35 - uClock * uQ.y * 0.45)).g;
  heat = pow(face, 1.6) * (0.28 + 0.5 * n1 * n1 + 0.25 * n2) * smoothstep(0.0, uQ.z + 1e-3, 1.0 - y) * smoothstep(0.0, 0.02, y + 0.02) * smoothstep(0.0, 0.35, gap);
  heat += band(gap, 0.18) * 0.3 * (1.0 - y); cover = heat * 0.25;
#elif KIND == 3
  float y = vUv.y; float n1 = texture(tNoise, vec2(vUv.x * 6.0 + seed, y * 0.35 - uClock * 0.7)).r, n2 = texture(tNoise, vec2(vUv.x * 14.0, y * 0.8 - uClock * 1.3)).g;
  float k = 1.0 - y; heat = pow(k, 2.2) * smoothstep(0.15, 0.85, n1 * 0.6 + n2 * 0.4 + k * 0.45 - y * 0.3) * 0.95 + pow(k, 14.0) * 0.35; heat *= smoothstep(0.0, 0.25, gap + 0.12);
  cover = heat * 0.3; body = ramp(0.35) * 0.4;
#elif KIND == 4
  // uv.x along the swing (0 start, 1 end), uv.y from the inside to the cutting edge
  float x = vUv.x, y = vUv.y; float head = t * 1.45, tail = head - x; float w = smoothstep(0.0, 0.05, tail) * exp(-max(tail, 0.0) * uQ.x) * smoothstep(1.45, 1.0, t);
  float n1 = texture(tNoise, vec2(x * 0.45 + seed, y * 0.75)).g, n2 = texture(tNoise, vec2(x * 0.9 - t * 0.7, y * 1.8 + seed)).r;
  float ends = smoothstep(0.0, 0.16, x) * smoothstep(1.0, 0.84, x); float thin = mix(0.72, 0.1, ends);
  float e = smoothstep(thin, 1.0, y); float edge = band(y - 0.955, 0.022) * 0.85 + band(y - 0.93, 0.07) * 0.4;
  heat = (edge + pow(e, 1.5) * (0.3 + 0.55 * n1 * n2) ) * w * ends + band(tail, 0.035) * e * 0.4 * ends * smoothstep(1.4, 1.0, t);
  cover = e * w * ends * uQ.y; body = vec3(0.7, 0.78, 0.86) * (uAmbient * 0.4 + uSunColor * 0.15);
#elif KIND == 5
  // hole: black inside, a bright grazing rim, matter spiralling in
  float n1 = texture(tNoise, vec2(atan(vLocal.x, vLocal.z) / PI + uClock * 0.25, vLocal.y * 0.4 + seed)).r;
  float rim = pow(fr, clamp(uVfxResolution.y / 200.0, 1.8, 5.0)); heat = rim * (0.7 + 0.5 * n1) + pow(fr, 2.0) * 0.18 * n1; cover = smoothstep(1.0, 0.72, fr) * 0.985 + rim * 0.5; 
#else
  // orb: dense energy
  vec3 n = normalize(vLocal); float n1 = texture(tNoise, n.xy * 0.42 + uClock * vec2(0.22, 0.13) + seed).r, n2 = texture(tNoise, n.zy * 0.7 - uClock * vec2(0.17, 0.29)).g;
  heat = pow(1.0 - fr, 1.4) * 0.62 + (n1 * n2) * 0.7 * smoothstep(0.0, 0.4, 1.0 - fr) + 0.05; heat *= smoothstep(1.0, 0.7, fr); cover = (1.0 - fr) * 0.5;
#endif
  float f = a; vec3 light = ramp(heat) * uTint * glow * f; cover *= f;
  if (max(light.r, max(light.g, light.b)) + cover < 0.002) discard;
  o = applyFog(light, body * uTint * cover, cover, length(uCamPos - vWorld));
}`;

/** Crescent in the XZ plane, swinging around Y from +angle/2 to -angle/2, facing +Z; the radius is 1. */
function arcGeometry(angle: number, inner: number, segments = 48): BufferGeometry {
  const p: number[] = [], n: number[] = [], u: number[] = [], ix: number[] = [];
  for (let i = 0; i <= segments; i++) {
    const x = i / segments, a = (0.5 - x) * angle, lift = Math.sin(x * Math.PI) * 0.04;
    for (const y of [0, 1]) { const r = inner + (1 - inner) * y; p.push(Math.sin(a) * r, lift * y, Math.cos(a) * r); n.push(0, 1, 0); u.push(x, y); }
    if (i < segments) { const k = i * 2; ix.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); }
  }
  const g = new BufferGeometry(); g.setAttribute('position', new Float32BufferAttribute(p, 3)); g.setAttribute('normal', new Float32BufferAttribute(n, 3)); g.setAttribute('uv', new Float32BufferAttribute(u, 2)); g.setIndex(ix); return g;
}

function sphere(): BufferGeometry {
  const g = new IcosahedronGeometry(1, 5); g.setAttribute('normal', new Float32BufferAttribute(new Float32Array(g.getAttribute('position').array), 3)); return g;
}

export class Surface {
  readonly mesh: Mesh<BufferGeometry, RawShaderMaterial>;
  readonly p: Vector4; readonly q: Vector4; readonly tint: Color;
  live = false;
  constructor(readonly kind: SurfaceKind, geometry: BufferGeometry, mat: RawShaderMaterial) {
    this.p = mat.uniforms.uP.value; this.q = mat.uniforms.uQ.value; this.tint = mat.uniforms.uTint.value;
    this.mesh = new Mesh(geometry, mat); this.mesh.frustumCulled = false; this.mesh.visible = false;
  }
  set ramp(r: RampId) { this.mesh.material.uniforms.uRow.value = RAMP[r]; }
  set progress(v: number) { this.p.x = v; }
  set opacity(v: number) { this.p.y = v; }
  set glow(v: number) { this.p.z = v; }
}

/** Barriers, beams, waves and swings. Meshes are pooled per kind; materials of one kind share a program. */
export class Surfaces {
  readonly group = new Group();
  private pools: Record<string, Surface[]> = {};
  private geo: Record<SurfaceKind, BufferGeometry>;
  constructor(scene: Scene, private shared: Record<string, IUniform>, private tex: VfxTextures, private rand: () => number) {
    const s = sphere(), tube = new CylinderGeometry(1, 1, 1, 48, 1, true).translate(0, 0.5, 0);
    this.geo = { shell: s, dome: s, rift: s, orb: s, beam: tube, wall: tube, arc: arcGeometry(3.6, 0.42) };
    scene.add(this.group);
    for (const k of Object.keys(KIND) as SurfaceKind[]) { const a = this.take(k, 'mono'); a.live = false; a.mesh.visible = false; }
  }
  take(kind: SurfaceKind, ramp: RampId, tint: Color | number = 0xffffff): Surface {
    const pool = (this.pools[kind] ??= []); let s = pool.find((x) => !x.live);
    if (!s) {
      const m = material(`VfxSurface.${kind}`, VERT, FRAG, {
        ...this.shared, tRamps: { value: this.tex.ramps }, tNoise: { value: this.tex.noise },
        uP: { value: new Vector4() }, uQ: { value: new Vector4() }, uTint: { value: new Color() }, uRow: { value: 0 },
      });
      m.defines = { KIND: KIND[kind] }; m.side = kind === 'rift' || kind === 'orb' ? 0 : DoubleSide;
      s = new Surface(kind, this.geo[kind], m); s.mesh.renderOrder = kind === 'rift' ? 12 : 20; pool.push(s); this.group.add(s.mesh);
    }
    s.live = true; s.mesh.visible = true; s.ramp = ramp; s.tint.set(tint as Color); s.p.set(0, 1, 1, this.rand()); s.q.set(0, 0, 0, 0);
    s.mesh.rotation.set(0, 0, 0); s.mesh.scale.setScalar(1); s.mesh.quaternion.identity();
    return s;
  }
  release(s: Surface): void { s.live = false; s.mesh.visible = false; }
  update(): boolean { let any = false; for (const k in this.pools) for (const s of this.pools[k]) if (s.live) any = true; return any; }
}

/** Screen-space bending: shock rings and heat shimmer. Only on high and ultra. */
export class Distortion {
  private pool: { mesh: Mesh<BufferGeometry, RawShaderMaterial>; live: boolean }[] = [];
  constructor(private scene: Scene, private shared: Record<string, IUniform>, private tex: VfxTextures) {
    this.take(0); this.pool[0].live = false; this.pool[0].mesh.visible = false;
  }
  /** kind 0: expanding ring, 1: heat shimmer, 2: lens (pulls inwards). */
  take(kind: 0 | 1 | 2): { mesh: Mesh<BufferGeometry, RawShaderMaterial>; live: boolean; p: Vector4 } {
    let d = this.pool.find((x) => !x.live);
    if (!d) {
      const m = material('VfxDistort', /* glsl */ `
        precision highp float; precision highp sampler2D; uniform mat4 modelMatrix, viewMatrix, projectionMatrix; in vec3 position; in vec2 uv; out vec2 vUv;
        void main() { vec4 mv = viewMatrix * vec4(modelMatrix[3].xyz, 1.0); mv.xy += position.xy * length(modelMatrix[0].xyz) * 2.0; vUv = position.xy * 2.0; gl_Position = projectionMatrix * mv; }`, /* glsl */ `
        precision highp float; precision highp int; precision highp sampler2D; uniform sampler2D tNoise; uniform vec4 uP; in vec2 vUv; out vec4 o;
        ${COMMON.replace('uVfxResolution).r', 'uVfxResolution * uHalf).r').replace('uniform float uClock;', 'uniform float uClock, uHalf;')}
        void main() { float r = length(vUv); if (r > 1.0) discard; float z = fragZ(), s = softDepth(z, 0.4), t = uP.x; vec2 d;
          if (uP.z < 0.5) { float x = (r - t * 0.92) / 0.09; d = (vUv / max(r, 1e-3)) * x * exp(-x * x) * 0.055 * (1.0 - t); }
          else if (uP.z < 1.5) { vec2 q = vUv * 0.35 + vec2(0.0, -uClock * 0.35); d = (vec2(texture(tNoise, q).r, texture(tNoise, q + 0.37).r) - 0.5) * 0.022 * (1.0 - r * r); }
          else d = -vUv * pow(max(1.0 - r, 0.0), 1.5) * 0.16;
          o = vec4(d * uP.y * s * min(1.0, 14.0 / z), 0.0, 0.0); }`, { ...this.shared, tNoise: { value: this.tex.noise }, uP: { value: new Vector4() }, uHalf: { value: 2 } });
      m.blending = 2; // additive offsets
      d = { mesh: new Mesh(new PlaneGeometry(1, 1), m), live: true }; d.mesh.frustumCulled = false; this.scene.add(d.mesh); this.pool.push(d);
    }
    d.live = true; d.mesh.visible = true; const p = d.mesh.material.uniforms.uP.value as Vector4; p.set(0, 1, kind, 0);
    return Object.assign(d, { p });
  }
  release(d: { mesh: Mesh; live: boolean }): void { d.live = false; d.mesh.visible = false; }
  get active(): boolean { return this.pool.some((d) => d.live); }
}
