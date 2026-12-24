import { BufferGeometry, Color, DynamicDrawUsage, Float32BufferAttribute, Mesh, Sphere, Uint32BufferAttribute, Vector3, type IUniform, type Scene } from 'three';
import { COMMON } from './glsl';
import { material } from './particles';
import { RAMP, type RampId, type VfxTextures } from './textures';

/** glow: hot core with a soft skirt. fire: torn by scrolling noise. bolt: thin arc of lightning. blade: swept edge of a weapon. thread: energy stream. */
const KIND = { glow: 0, fire: 1, bolt: 2, blade: 3, thread: 4, air: 5 } as const;
export type RibbonKind = keyof typeof KIND;

const VERT = /* glsl */ `
precision highp float; precision highp int; precision highp sampler2D;
uniform mat4 viewMatrix, projectionMatrix; uniform vec2 uVfxResolution;
in vec4 aPos; in vec4 aTan; in vec4 aUv; in vec4 aCol;
out vec4 vUv; out vec4 vCol; out float vW;
void main() {
  vec4 mv = viewMatrix * vec4(aPos.xyz, 1.0);
  vec3 t = mat3(viewMatrix) * aTan.xyz;
  if (aPos.w != 0.0) {
    vec3 s = cross(t, normalize(mv.xyz)); float l = length(s);
    // Keep thin arcs a few pixels wide at a distance, whatever the resolution of the effect buffer.
    float w = aPos.w; mv.xyz += (l > 1e-4 ? s / l : vec3(1.0, 0.0, 0.0)) * sign(w) * max(abs(w), -mv.z * 3.0 / (projectionMatrix[1][1] * uVfxResolution.y));
  }
  vUv = aUv; vCol = aCol; vW = aTan.w; gl_Position = projectionMatrix * mv;
}`;

const FRAG = /* glsl */ `
precision highp float; precision highp int; precision highp sampler2D;
uniform sampler2D tRamps, tNoise;
in vec4 vUv; in vec4 vCol; in float vW; out vec4 o;
${COMMON}
void main() {
  // u: 0 at the head, 1 at the tail. v: -1..1 across. vUv.z: length in metres from a fixed origin. vUv.w: kind + ramp * 8.
  float u = vUv.x, v = vUv.y, kind = mod(vUv.w, 8.0), row = floor(vUv.w / 8.0 + 0.01);
  float a = vCol.a, h = 0.0, body = 0.0, e = 1.0 - abs(v), px = max(fwidth(v), 1e-4);  // px: one pixel in units of v; no line gets thinner
  if (kind < 0.5) { h = pow(e, 1.6) * 0.75 + pow(e, 7.0) * 0.3; h *= 1.0 - u * 0.45; }
  else if (kind < 1.5) {
    float n = texture(tNoise, vec2(vUv.z * 0.22 - uClock * 0.9, v * 0.22 + vW)).r * 0.6 + texture(tNoise, vec2(vUv.z * 0.55 - uClock * 1.7, v * 0.5 - vW)).g * 0.4;
    float shape = smoothstep(0.0, 0.75, e + (n - 0.62) * (0.7 + u * 1.3) - u * 0.25);
    h = shape * (0.42 + 0.55 * n) * (1.0 - u * 0.55) + pow(e, 5.0) * (1.0 - u) * 0.3; body = shape * 0.35;
  } else if (kind < 2.5) { float k = min(13.8, 1.1 / px); h = exp(-v * v * k * k) * (0.55 + 0.5 * k / 13.8) + exp(-abs(v) * 8.5) * 0.36; h *= smoothstep(1.0, 0.75, abs(v)); }
  else if (kind < 3.5) {
    // v = 1 at the cutting edge
    float k = v * 0.5 + 0.5, n = texture(tNoise, vec2(u * 0.55, k * 1.6 + vW)).g;
    float sweep = pow(1.0 - u, 1.5);
    h = (pow(k, 7.0) * 0.62 + pow(k, 2.0) * 0.3 * (0.45 + 0.8 * n)) * sweep * smoothstep(1.0, 0.965, k); body = pow(k, 1.6) * sweep * 0.12;
  } else if (kind < 4.5) {
    float n = texture(tNoise, vec2(vUv.z * 0.35 - uClock * 1.4, vW)).r - 0.5, m = texture(tNoise, vec2(vUv.z * 0.3 + uClock * 0.9, vW + 0.37)).r - 0.5;
    h = exp(-pow((v - n * 1.1) * min(7.0, 1.1 / px), 2.0)) * 0.72 + exp(-pow((v + m * 1.2) * min(9.0, 1.1 / px), 2.0)) * 0.6 + exp(-v * v * 5.0) * 0.26; h *= smoothstep(1.0, 0.7, abs(v));
  } else { h = 0.0; body = pow(e, 1.5) * 0.5; }
  float z = fragZ(), soft = softDepth(z, 0.12), f = a * soft;
  if (f < 0.003) discard;
  vec3 light = textureLod(tRamps, vec2(clamp(h * (0.35 + 0.65 * min(a, 1.0)), 0.0, 1.0) * 0.996 + 0.002, (row + 0.5) / 16.0), 0.0).rgb * vCol.rgb * min(f, 1.0);
  if (kind > 4.5) { light = vec3(0.0); }
  float cover = body * f;
  o = applyFog(light, vCol.rgb * (uAmbient * 0.5 + uSunColor * 0.15) * cover * (kind > 4.5 ? 1.0 : 0.0), cover * (kind > 4.5 ? 1.0 : 0.55), z);
}`;

const MAX_VERTS = 12000;

export interface RibbonStyle { kind: RibbonKind; ramp: RampId; width: number; tint?: Color; glow?: number; /** Width profile from head to tail. */ taper?: number }

/** All ribbons of a frame go into one buffer and one draw call. Effects push strips every frame. */
export class Ribbons {
  readonly mesh: Mesh;
  private pos = new Float32BufferAttribute(new Float32Array(MAX_VERTS * 4), 4);
  private tan = new Float32BufferAttribute(new Float32Array(MAX_VERTS * 4), 4);
  private uv = new Float32BufferAttribute(new Float32Array(MAX_VERTS * 4), 4);
  private col = new Float32BufferAttribute(new Float32Array(MAX_VERTS * 4), 4);
  private idx = new Uint32BufferAttribute(new Uint32Array(MAX_VERTS * 3), 1);
  private nv = 0; private ni = 0;
  private g = new BufferGeometry();
  private white = new Color(1, 1, 1);

  constructor(scene: Scene, shared: Record<string, IUniform>, tex: VfxTextures) {
    const g = this.g;
    g.setAttribute('aPos', this.pos); g.setAttribute('aTan', this.tan); g.setAttribute('aUv', this.uv); g.setAttribute('aCol', this.col); g.setIndex(this.idx);
    for (const a of [this.pos, this.tan, this.uv, this.col, this.idx]) a.setUsage(DynamicDrawUsage);
    g.boundingSphere = new Sphere(new Vector3(), Infinity);
    this.mesh = new Mesh(g, material('VfxRibbons', VERT, FRAG, { ...shared, tRamps: { value: tex.ramps }, tNoise: { value: tex.noise } }));
    this.mesh.frustumCulled = false; this.mesh.renderOrder = 25; this.mesh.visible = false; (this.mesh.material as { side: number }).side = 2;
    scene.add(this.mesh);
  }

  begin(): void { this.nv = this.ni = 0; }

  private vert(x: number, y: number, z: number, w: number, tx: number, ty: number, tz: number, seed: number, u: number, v: number, len: number, code: number, c: Color, k: number, a: number): void {
    const o = this.nv * 4;
    this.pos.array[o] = x; this.pos.array[o + 1] = y; this.pos.array[o + 2] = z; this.pos.array[o + 3] = w;
    this.tan.array[o] = tx; this.tan.array[o + 1] = ty; this.tan.array[o + 2] = tz; this.tan.array[o + 3] = seed;
    this.uv.array[o] = u; this.uv.array[o + 1] = v; this.uv.array[o + 2] = len; this.uv.array[o + 3] = code;
    this.col.array[o] = c.r * k; this.col.array[o + 1] = c.g * k; this.col.array[o + 2] = c.b * k; this.col.array[o + 3] = a;
    this.nv++;
  }
  private quads(first: number, n: number): void {
    for (let i = 0; i < n - 1; i++) {
      const a = first + i * 2, k = this.ni; const x = this.idx.array;
      x[k] = a; x[k + 1] = a + 1; x[k + 2] = a + 2; x[k + 3] = a + 1; x[k + 4] = a + 3; x[k + 5] = a + 2; this.ni += 6;
    }
  }

  /**
   * A camera-facing strip. `pts` is x, y, z, ... from head to tail; `alpha(u)` fades along it.
   * `len0` anchors the noise in space so that it does not swim with a moving head.
   */
  strip(pts: ArrayLike<number>, n: number, s: RibbonStyle, alpha: number, fadeTail = 1, seed = 0, len0 = 0, fadeHead = 0): void {
    if (n < 2 || this.nv + n * 2 > MAX_VERTS || alpha <= 0.002) return;
    const first = this.nv, code = KIND[s.kind] + RAMP[s.ramp] * 8, c = s.tint ?? this.white, k = s.glow ?? 1, taper = s.taper ?? 1;
    let len = len0;
    for (let i = 0; i < n; i++) {
      const a = Math.max(0, i - 1) * 3, b = Math.min(n - 1, i + 1) * 3, o = i * 3, u = i / (n - 1);
      const tx = pts[b] - pts[a], ty = pts[b + 1] - pts[a + 1], tz = pts[b + 2] - pts[a + 2], l = Math.hypot(tx, ty, tz) || 1;
      if (i > 0) len -= Math.hypot(pts[o] - pts[o - 3], pts[o + 1] - pts[o - 2], pts[o + 2] - pts[o - 1]);
      const w = s.width * (1 - u * taper) * (fadeHead > 0 ? Math.min(1, u / fadeHead) : 1);
      const al = alpha * (fadeTail > 0 ? Math.min(1, (1 - u) / fadeTail) : 1);
      for (const side of [-1, 1]) this.vert(pts[o], pts[o + 1], pts[o + 2], side * Math.max(w, 1e-4), tx / l, ty / l, tz / l, seed, u, side, len, code, c, k, al);
    }
    this.quads(first, n);
  }

  /** A strip between two edges, e.g. hilt and tip of a blade; `edges` is hilt xyz, tip xyz, ... from newest to oldest. */
  sweep(edges: ArrayLike<number>, n: number, s: RibbonStyle, alpha: number, seed = 0): void {
    if (n < 2 || this.nv + n * 2 > MAX_VERTS || alpha <= 0.002) return;
    const first = this.nv, code = KIND[s.kind] + RAMP[s.ramp] * 8, c = s.tint ?? this.white, k = s.glow ?? 1;
    for (let i = 0; i < n; i++) {
      const o = i * 6, u = i / (n - 1);
      this.vert(edges[o], edges[o + 1], edges[o + 2], 0, 0, 0, 0, seed, u, -1, 0, code, c, k, alpha);
      this.vert(edges[o + 3], edges[o + 4], edges[o + 5], 0, 0, 0, 0, seed, u, 1, 0, code, c, k, alpha);
    }
    this.quads(first, n);
  }

  end(): boolean {
    this.mesh.visible = this.ni > 0;
    if (!this.ni) return false;
    this.g.setDrawRange(0, this.ni);
    for (const a of [this.pos, this.tan, this.uv, this.col]) { a.clearUpdateRanges(); a.addUpdateRange(0, this.nv * 4); a.needsUpdate = true; }
    this.idx.clearUpdateRanges(); this.idx.addUpdateRange(0, this.ni); this.idx.needsUpdate = true;
    return true;
  }
}

/** Remembers where something has been and draws it as a ribbon. */
export class Trail {
  private pts: number[] = []; private born: number[] = []; private len = 0;
  private scratch: number[] = [];
  constructor(readonly style: RibbonStyle, readonly life: number, readonly seed = 0, private step = 0.05) {}
  push(p: Vector3, now: number): void {
    const n = this.born.length;
    if (n > 1) {
      const dx = p.x - this.pts[3], dy = p.y - this.pts[4], dz = p.z - this.pts[5];
      if (dx * dx + dy * dy + dz * dz < this.step * this.step) { this.pts[0] = p.x; this.pts[1] = p.y; this.pts[2] = p.z; return; }
      this.len += Math.hypot(dx, dy, dz);
    }
    this.pts.unshift(p.x, p.y, p.z); this.born.unshift(now);
    if (n > 90) { this.pts.length = 90 * 3; this.born.length = 90; }
  }
  draw(r: Ribbons, now: number, alpha: number): boolean {
    while (this.born.length && now - this.born[this.born.length - 1] > this.life) { this.born.pop(); this.pts.length -= 3; }
    let n = this.born.length; if (n < 2) return n > 0;
    let pts = this.pts;
    if (n < 24) {
      // Catmull-Rom: fast movement at a low frame rate still gives a round trail.
      const s = this.scratch, sub = 4, P = (i: number, c: number) => pts[Math.max(0, Math.min(n - 1, i)) * 3 + c]; s.length = 0;
      for (let i = 0; i < n - 1; i++) for (let k = 0; k < sub; k++) {
        const t = k / sub, t2 = t * t, t3 = t2 * t;
        for (let c = 0; c < 3; c++) s.push(0.5 * (2 * P(i, c) + (P(i + 1, c) - P(i - 1, c)) * t + (2 * P(i - 1, c) - 5 * P(i, c) + 4 * P(i + 1, c) - P(i + 2, c)) * t2 + (3 * P(i, c) - P(i - 1, c) - 3 * P(i + 1, c) + P(i + 2, c)) * t3));
      }
      s.push(P(n - 1, 0), P(n - 1, 1), P(n - 1, 2)); pts = s; n = s.length / 3;
    }
    r.strip(pts, n, this.style, alpha, 1, this.seed, this.len, this.style.kind === 'fire' ? 0.12 : this.style.kind === 'thread' ? 0.05 : 0);
    return true;
  }
}

/** Two-edged trail of a blade. */
export class BladeTrail {
  private e: number[] = []; private born: number[] = []; private out: number[] = [];
  constructor(readonly style: RibbonStyle, readonly life: number, readonly seed = 0) {}
  push(hilt: Vector3, tip: Vector3, now: number): void {
    this.e.unshift(hilt.x, hilt.y, hilt.z, tip.x, tip.y, tip.z); this.born.unshift(now);
    if (this.born.length > 40) { this.born.length = 40; this.e.length = 240; }
  }
  draw(r: Ribbons, now: number, alpha: number): boolean {
    while (this.born.length && now - this.born[this.born.length - 1] > this.life) { this.born.pop(); this.e.length -= 6; }
    const n = this.born.length; if (n < 2) return n > 0;
    const o = this.out, sub = 5, P = (i: number, c: number) => this.e[Math.max(0, Math.min(n - 1, i)) * 6 + c]; o.length = 0;
    for (let i = 0; i < n - 1; i++) for (let k = 0; k < sub; k++) {
      const t = k / sub, t2 = t * t, t3 = t2 * t;
      for (let c = 0; c < 6; c++) o.push(0.5 * (2 * P(i, c) + (P(i + 1, c) - P(i - 1, c)) * t + (2 * P(i - 1, c) - 5 * P(i, c) + 4 * P(i + 1, c) - P(i + 2, c)) * t2 + (3 * P(i, c) - P(i - 1, c) - 3 * P(i + 1, c) + P(i + 2, c)) * t3));
    }
    for (let c = 0; c < 6; c++) o.push(P(n - 1, c));
    r.sweep(o, o.length / 6, this.style, alpha, this.seed);
    return true;
  }
}

/** Jagged path between two points; fills `out` and returns the number of points. */
export function arcPath(a: Vector3, b: Vector3, jag: number, rand: () => number, out: number[], levels = 5): number {
  let pts: number[] = [a.x, a.y, a.z, b.x, b.y, b.z]; let amp = a.distanceTo(b) * jag;
  for (let l = 0; l < levels; l++) {
    const n: number[] = [];
    for (let i = 0; i < pts.length - 3; i += 3) n.push(pts[i], pts[i + 1], pts[i + 2], (pts[i] + pts[i + 3]) / 2 + (rand() - 0.5) * amp, (pts[i + 1] + pts[i + 4]) / 2 + (rand() - 0.5) * amp, (pts[i + 2] + pts[i + 5]) / 2 + (rand() - 0.5) * amp);
    n.push(pts[pts.length - 3], pts[pts.length - 2], pts[pts.length - 1]); pts = n; amp *= 0.52;
  }
  out.length = 0; for (const v of pts) out.push(v);
  return pts.length / 3;
}
