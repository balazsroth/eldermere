import { BoxGeometry, BackSide, Color, DynamicDrawUsage, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, Sphere, Vector3, type IUniform, type Scene } from 'three';
import { COMMON } from './glsl';
import { material } from './particles';
import { RAMP, type RampId, type VfxTextures } from './textures';

const KIND = { glyph: 0, scorch: 1, frost: 2, cracks: 3, tCircle: 4, tCone: 5, tLine: 6, wave: 7, pool: 8, light: 9, ripple: 10, tRing: 11 } as const;
export type DecalKind = keyof typeof KIND;

const VERT = /* glsl */ `
precision highp float; precision highp int; precision highp sampler2D;
uniform mat4 viewMatrix, projectionMatrix;
in vec3 position; in vec4 aCenter, aSize, aLook, aTint, aExtra;
flat out vec4 vCenter, vSize, vLook, vTint, vExtra;
void main() {
  float c = cos(aCenter.w), s = sin(aCenter.w);
  vec3 p = position * 2.0 * aSize.xyz; p.xz = mat2(c, -s, s, c) * p.xz;
  vCenter = aCenter; vSize = aSize; vLook = aLook; vTint = aTint; vExtra = aExtra;
  gl_Position = projectionMatrix * viewMatrix * vec4(p + aCenter.xyz, 1.0);
}`;

const FRAG = /* glsl */ `
precision highp float; precision highp int; precision highp sampler2D;
uniform sampler2D tRamps, tNoise, tGround;
flat in vec4 vCenter, vSize, vLook, vTint, vExtra;  // look: kind, ramp, progress, opacity; extra: a, b, glow, seed
out vec4 o;
${COMMON}
#define PI 3.14159265
vec3 ramp(float h) { return textureLod(tRamps, vec2(clamp(h, 0.0, 1.0) * 0.996 + 0.002, (vLook.y + 0.5) / 16.0), 0.0).rgb; }
float fbm(vec2 p) { return texture(tNoise, p).r; }
vec3 worldAt(vec2 uv) { vec4 w = uInvViewProj * vec4(vec3(uv, texture(tDepth, uv).r) * 2.0 - 1.0, 1.0); return w.xyz / w.w; }
/** Difference to the nearer of two neighbours, so that silhouettes do not smear the ground normal. */
vec3 nearer(vec3 a, vec3 p, vec3 b) { vec3 x = p - a, y = b - p; return dot(x, x) < dot(y, y) ? x : y; }
float band(float d, float w) { return exp(-d * d / (w * w)); }
void main() {
  vec2 suv = gl_FragCoord.xy / uVfxResolution;
  float d = texture(tDepth, suv).r;
  vec4 w = uInvViewProj * vec4(vec3(suv, d) * 2.0 - 1.0, 1.0); vec3 p = w.xyz / w.w, rel = p - vCenter.xyz;
  float c = cos(vCenter.w), s = sin(vCenter.w);
  vec3 q = vec3(mat2(c, s, -s, c) * rel.xz, rel.y).xzy;           // decal space, metres
  vec2 px = 1.0 / uVfxResolution; vec3 nx = nearer(worldAt(suv - vec2(px.x, 0.0)), p, worldAt(suv + vec2(px.x, 0.0))), ny = nearer(worldAt(suv - vec2(0.0, px.y)), p, worldAt(suv + vec2(0.0, px.y)));
  float up = abs(normalize(cross(nx, ny)).y);
  vec3 u3 = q / vSize.xyz; if (abs(u3.x) > 1.0 || abs(u3.y) > 1.0 || abs(u3.z) > 1.0) discard;
  float mask = (1.0 - smoothstep(0.55, 1.0, abs(u3.y))) * smoothstep(0.42, 0.72, up);
  vec2 u = u3.xz; float r = length(u), R = vSize.x, ang = atan(u.x, u.y);
  // Paint the ground, not the people on it: only what lies near the plane, with room for slopes away from the centre.
  float tol = 0.22 + 0.34 * length(q.xz); mask *= 1.0 - smoothstep(tol, tol * 1.25, abs(q.y));
  float kind = vLook.x, t = vLook.z, a = vLook.w * mask, seed = vExtra.w, glow = vExtra.z;
  float heat = 0.0, dark = 0.0, light = 0.0; vec3 body = vec3(0.0);
  vec2 np = q.xz * 0.11 + seed;
  if (kind < 0.5) {                                               // magic circle; a = which, b = turns per second
    float th = vExtra.y * uClock; vec2 v = mat2(cos(th), -sin(th), sin(th), cos(th)) * u;
    vec2 cell = vec2(mod(vExtra.x, 2.0), floor(vExtra.x * 0.5));
    vec2 uv = (cell + clamp(v * 0.5 + 0.5, 0.004, 0.996)) * 0.5;
    vec2 gx = dFdx(v) * 0.25, gy = dFdy(v) * 0.25; if (dot(gx, gx) + dot(gy, gy) > 0.01) { gx = vec2(0.002); gy = vec2(0.002); }
    float g = textureGrad(tGround, uv, gx, gy).r, halo = textureGrad(tGround, uv, gx * 14.0 + 0.004, gy * 14.0 + 0.004).r;
    float draw = smoothstep(0.0, 0.06, t * 1.12 - (ang / (2.0 * PI) + 0.5) * 0.55 - (1.0 - r) * 0.5);
    float edge = smoothstep(0.06, 0.0, abs(t * 1.12 - (ang / (2.0 * PI) + 0.5) * 0.55 - (1.0 - r) * 0.5)) * step(t, 0.995);
    float shimmer = 0.75 + 0.5 * fbm(q.xz * 0.2 + uClock * 0.05);
    heat = (g * 0.68 + halo * 0.5) * draw * shimmer + g * edge * 0.5;
    light = (1.0 - smoothstep(0.2, 1.0, r)) * 0.17 * draw; heat += light;
  } else if (kind < 1.5) {                                        // scorch; t = age 0..1
    float m = fbm(np * 2.0), k = 1.0 - smoothstep(0.25, 0.95, r + (m - 0.5) * 0.7);
    dark = k * 0.86 * a; float cr = texture(tNoise, np * 3.0).g; float ember = pow(smoothstep(0.62, 0.95, cr), 2.0) * k * smoothstep(0.75, 0.0, t + m * 0.35);
    heat = ember * 0.75 + (1.0 - smoothstep(0.0, 0.16, t)) * k * 0.4;
  } else if (kind < 2.5) {                                        // rime
    float m = fbm(np * 2.0), cells = texture(tNoise, np * 1.7).b, fine = texture(tNoise, np * 5.3).b; float front = t;
    float k = smoothstep(0.0, 0.22, front * 1.15 - r - (m - 0.5) * 0.45);
    float edge = band(front * 1.15 - r - (m - 0.5) * 0.45, 0.07);
    float cr = cells * 0.6 + fine * 0.3; body = vec3(0.62, 0.78, 0.92) * (0.55 + cr * 0.8 + m * 0.2); dark = k * (0.42 + 0.4 * cr) * a;
    heat = (edge * 0.5 + cr * k * 0.22) * glow; 
  } else if (kind < 3.5) {                                        // broken ground; a = variant
    vec2 cell = vec2(mod(vExtra.x, 2.0), floor(vExtra.x * 0.5)); vec2 uv = (cell + clamp(u * 0.5 + 0.5, 0.004, 0.996)) * 0.5;
    vec2 gx = dFdx(u) * 0.25, gy = dFdy(u) * 0.25; if (dot(gx, gx) + dot(gy, gy) > 0.01) { gx = vec2(0.002); gy = vec2(0.002); }
    vec3 g = textureGrad(tGround, uv, gx, gy).rgb; float open = smoothstep(0.0, 0.25, t * 1.3 - r);
    float vein = g.g * g.g, breath = 0.55 + 0.75 * fbm(np * 3.0 + uClock * 0.03);
    dark = clamp(g.g * 0.95 + g.b * 0.28, 0.0, 1.0) * open * a; heat = (vein * 0.62 + g.b * 0.2) * breath * open * (1.0 - 0.8 * smoothstep(0.05, 0.9, r)) * min(glow, 1.0);
  } else if (kind < 6.5 || kind > 10.5) {                          // enemy telegraphs; t = progress, a, b = shape
    float sd, fill;                                               // sd: metres to the border, negative inside; fill: 0..1 of the danger front
    if (kind > 10.5) { float mid = (1.0 + vExtra.x) * 0.5; sd = (abs(r - mid) - (1.0 - vExtra.x) * 0.5) * R; fill = (r - vExtra.x) / (1.0 - vExtra.x); }
    else if (kind < 4.5) { sd = (r - 1.0) * R; fill = r; }
    else if (kind < 5.5) { float half_ = vExtra.x; float da = (abs(ang) - half_) * r * R; sd = max((r - 1.0) * R, da); fill = r; }
    else { sd = max(abs(q.x) - vSize.x, abs(q.z) - vSize.z); fill = u.y * 0.5 + 0.5; R = vSize.z; }
    sd += 0.06; float inside = smoothstep(0.03, -0.03, sd);
    float line = band(sd + 0.05, 0.045), skirt = exp(-abs(sd) * 2.6) * inside;
    float front = smoothstep(0.012, -0.012, (fill - t)); float lead = band(fill - t, 0.03) * inside * step(0.02, t);
    float st = (q.x + q.z) * 1.6; float hatch = smoothstep(0.42, 0.5, abs(fract(st - uClock * 0.35) - 0.5)) ;
    float urgency = smoothstep(0.72, 1.0, t); float flick = 1.0 + urgency * 0.6 * sin(uClock * 38.0);
    float n2 = 0.7 + 0.6 * fbm(np * 2.0 + uClock * 0.06);
    heat = (line * 0.72 + skirt * 0.36 + inside * 0.15 * n2 + front * inside * (0.12 + 0.05 * hatch) * n2 + lead * 0.42) * flick;
    body = vTint.rgb * vec3(0.42, 0.03, 0.02); dark = (inside * 0.3 + front * inside * 0.24) * a;
  } else if (kind < 7.5) {                                        // pressure wave; a = width
    float m = fbm(np * 2.4) - 0.5, x = r - t + m * 0.06; float k = band(x, vExtra.x) + 0.35 * smoothstep(-0.35, 0.0, x) * step(x, 0.0);
    heat = k * 0.85 * (0.75 + m) * (1.0 - smoothstep(0.8, 1.0, r)); dark = k * vExtra.y * a; body = vTint.rgb * (uAmbient * 0.3 + uSunColor * 0.15);
  } else if (kind < 8.5) {                                        // living pool: poison, void
    float an = ang + r * 2.2 - uClock * vExtra.y; vec2 sw = vec2(cos(an), sin(an)) * r;
    float m = fbm(sw * R * 0.12 + seed) * 0.55 + texture(tNoise, sw * R * 0.3 - uClock * 0.05).g * 0.45;
    float k = smoothstep(0.0, 0.3, t - r - (m - 0.5) * 0.4) * (1.0 - smoothstep(0.72, 0.98, r)), rim = band(t - r - (m - 0.5) * 0.4 - 0.06, 0.06) * (1.0 - smoothstep(0.8, 1.0, r));
    dark = k * vExtra.x * a; body = ramp(0.26) * 0.25 * (uAmbient + uSunColor * 0.4); heat = (k * smoothstep(0.45, 0.95, m) * 0.55 + rim * 0.42 + k * 0.12) * glow;
  } else if (kind < 9.5) { heat = 0.0; light = pow(max(1.0 - r, 0.0), 2.0); }
  else {                                                          // rings on water
    float k = 0.0; for (int i = 0; i < 3; i++) { float ti = t * 1.25 - float(i) * 0.16; k += band(r - ti, 0.02 + ti * 0.03) * step(0.0, ti) * (1.0 - smoothstep(0.5, 1.0, ti)); }
    heat = k * 0.42; dark = k * 0.12 * a;
  }
  vec3 e = ramp(heat) * vTint.rgb * a * max(glow, 0.0);
  if (kind > 8.5 && kind < 9.5) e = vTint.rgb * light * a;
  float dist = length(p - uCamPos);
  if (dark + max(e.r, max(e.g, e.b)) < 0.002) discard;
  o = applyFog(e, body * (kind > 1.5 && kind < 2.5 ? (uAmbient * 0.32 + uSunColor * 0.2) : vec3(1.0)) * dark, dark, dist);
}`;

export class Decal {
  kind: DecalKind = 'glyph'; readonly at = new Vector3(); yaw = 0; radius = 1; /** Half depth (lines) or same as radius. */ depth = 0; height = 1.2;
  ramp: RampId = 'mono'; progress = 0; opacity = 1; a = 0; b = 0; glow = 1; seed = 0; readonly tint = new Color(1, 1, 1);
  /** Internal: slot is in use. */ live = false;
}

const MAX = 48;

/** Ground effects projected onto whatever the depth buffer holds, so they follow terrain, steps and stones. One draw call. */
export class Decals {
  readonly mesh: Mesh;
  private list: Decal[] = [];
  private attrs: InstancedBufferAttribute[];
  private g = new InstancedBufferGeometry();
  constructor(scene: Scene, shared: Record<string, IUniform>, tex: VfxTextures, private rand: () => number) {
    const box = new BoxGeometry(1, 1, 1); this.g.setAttribute('position', box.getAttribute('position')); this.g.setIndex(box.getIndex());
    this.attrs = ['aCenter', 'aSize', 'aLook', 'aTint', 'aExtra'].map((n) => { const a = new InstancedBufferAttribute(new Float32Array(MAX * 4), 4); a.setUsage(DynamicDrawUsage); this.g.setAttribute(n, a); return a; });
    this.g.instanceCount = 0; this.g.boundingSphere = new Sphere(new Vector3(), Infinity);
    const m = material('VfxDecals', VERT, FRAG, { ...shared, tRamps: { value: tex.ramps }, tNoise: { value: tex.noise }, tGround: { value: tex.ground } });
    m.side = BackSide; // also works with the camera inside the box
    this.mesh = new Mesh(this.g, m); this.mesh.frustumCulled = false; this.mesh.renderOrder = 0; this.mesh.visible = false; scene.add(this.mesh);
  }
  add(kind: DecalKind, at: Vector3, radius: number, set: Partial<Omit<Decal, 'at' | 'tint' | 'kind' | 'live'>> & { tint?: Color | number } = {}): Decal {
    const d = new Decal(); const { tint, ...rest } = set; Object.assign(d, rest); d.kind = kind; d.at.copy(at); d.radius = radius; d.seed = this.rand() * 8; d.live = true;
    if (tint !== undefined) d.tint.set(tint as Color);
    if (this.list.length >= MAX) this.list.shift()!.live = false;
    this.list.push(d); return d;
  }
  clear(): void { this.list.length = 0; }
  remove(d: Decal): void { d.live = false; }
  update(): boolean {
    this.list = this.list.filter((d) => d.live);
    let i = 0; const [c, s, l, t, e] = this.attrs.map((a) => a.array as Float32Array);
    for (const d of this.list) {
      if (d.opacity <= 0.002) continue;
      const o = i * 4;
      c[o] = d.at.x; c[o + 1] = d.at.y; c[o + 2] = d.at.z; c[o + 3] = d.yaw;
      s[o] = d.radius; s[o + 1] = d.height; s[o + 2] = d.depth || d.radius;
      l[o] = KIND[d.kind]; l[o + 1] = RAMP[d.ramp]; l[o + 2] = d.progress; l[o + 3] = d.opacity;
      t[o] = d.tint.r; t[o + 1] = d.tint.g; t[o + 2] = d.tint.b;
      e[o] = d.a; e[o + 1] = d.b; e[o + 2] = d.glow; e[o + 3] = d.seed; i++;
    }
    this.g.instanceCount = i; this.mesh.visible = i > 0;
    if (i) for (const a of this.attrs) { a.clearUpdateRanges(); a.addUpdateRange(0, i * 4); a.needsUpdate = true; }
    return i > 0;
  }
}
