/** Fragment shaders of the screen pipeline. */

const LUMA = /* glsl */ `float luma(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }`;
const DEPTH = /* glsl */ `
uniform sampler2D tDepth; uniform vec2 uNearFar;
float viewZ(float d) { return uNearFar.x * uNearFar.y / (uNearFar.y - d * (uNearFar.y - uNearFar.x)); }`;

/** First bloom level: scene above a high threshold plus effects above a low one, with a Karis average against fireflies. */
export const BLOOM_PREFILTER = /* glsl */ `
uniform sampler2D tScene, tVfx; uniform vec2 uTexel; uniform float uExposure, uSceneThreshold, uVfxThreshold, uVfxGain;
${LUMA}
vec3 soft(vec3 c, float t) { float l = max(max(c.r, c.g), c.b); float k = max(l - t, 0.0); return c * (k * k / (k + t * 0.5)) / max(l, 1e-4); }
vec3 tap(vec2 uv) {
  vec3 s = min(texture(tScene, uv).rgb, vec3(60.0)) * uExposure;
  vec4 v = texture(tVfx, uv); v.rgb *= 11.0 / (11.0 + max(v.r, max(v.g, v.b)));
  return soft(s, uSceneThreshold) * (1.0 - v.a) * 0.5 + soft(min(v.rgb, vec3(60.0)) * uExposure, uVfxThreshold) * uVfxGain;
}
void add(inout vec4 acc, vec3 c, float w) { float k = w / (1.0 + luma(c)); acc += vec4(c * k, k); }
void main() {
  vec4 a = vec4(0.0);
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    vec2 d = vec2(x, y);
    add(a, tap(vUv + d * uTexel * 1.5), (2.0 - abs(d.x)) * (2.0 - abs(d.y)));
  }
  o = vec4(max(a.rgb / max(a.a, 1e-4), 0.0), 1.0);
}`;

export const BLOOM_DOWN = /* glsl */ `
uniform sampler2D tSrc; uniform vec2 uTexel;
void main() {
  vec2 t = uTexel;
  vec3 c = texture(tSrc, vUv).rgb * 0.125;
  c += (texture(tSrc, vUv + t * vec2(-1, -1)).rgb + texture(tSrc, vUv + t * vec2(1, -1)).rgb
      + texture(tSrc, vUv + t * vec2(-1, 1)).rgb + texture(tSrc, vUv + t * vec2(1, 1)).rgb) * 0.125;
  c += (texture(tSrc, vUv + t * vec2(-2, 0)).rgb + texture(tSrc, vUv + t * vec2(2, 0)).rgb
      + texture(tSrc, vUv + t * vec2(0, -2)).rgb + texture(tSrc, vUv + t * vec2(0, 2)).rgb) * 0.0625;
  c += (texture(tSrc, vUv + t * vec2(-2, -2)).rgb + texture(tSrc, vUv + t * vec2(2, -2)).rgb
      + texture(tSrc, vUv + t * vec2(-2, 2)).rgb + texture(tSrc, vUv + t * vec2(2, 2)).rgb) * 0.03125;
  o = vec4(c, 1.0);
}`;

export const BLOOM_UP = /* glsl */ `
uniform sampler2D tSrc, tBase; uniform vec2 uTexel; uniform float uScatter;
void main() {
  vec3 c = texture(tSrc, vUv).rgb * 4.0;
  c += (texture(tSrc, vUv + uTexel * vec2(-1, 0)).rgb + texture(tSrc, vUv + uTexel * vec2(1, 0)).rgb
      + texture(tSrc, vUv + uTexel * vec2(0, -1)).rgb + texture(tSrc, vUv + uTexel * vec2(0, 1)).rgb) * 2.0;
  c += texture(tSrc, vUv + uTexel * vec2(-1, -1)).rgb + texture(tSrc, vUv + uTexel * vec2(1, -1)).rgb
     + texture(tSrc, vUv + uTexel * vec2(-1, 1)).rgb + texture(tSrc, vUv + uTexel * vec2(1, 1)).rgb;
  o = vec4(mix(texture(tBase, vUv).rgb, c / 16.0, uScatter), 1.0);
}`;

/** Bright sky around the sun; everything in front of the sky is black. */
export const RAYS_MASK = /* glsl */ `
uniform sampler2D tScene; uniform vec2 uSun, uTexel; uniform float uAspect; uniform vec3 uColor;
${LUMA}${DEPTH}
float sky(vec2 uv) { return smoothstep(0.75, 0.97, viewZ(texture(tDepth, uv).r) / uNearFar.y); }
void main() {
  float s = (sky(vUv + uTexel * vec2(-0.5, -0.5)) + sky(vUv + uTexel * vec2(0.5, -0.5))
           + sky(vUv + uTexel * vec2(-0.5, 0.5)) + sky(vUv + uTexel * vec2(0.5, 0.5))) * 0.25;
  vec2 d = (vUv - uSun) * vec2(uAspect, 1.0);
  float r2 = dot(d, d);
  float halo = exp(-r2 * 22.0) + 0.2 * exp(-r2 * 5.5) * smoothstep(1.6, 0.4, sqrt(r2));
  float l = luma(min(texture(tScene, vUv).rgb, vec3(8.0)));
  o = vec4(uColor * (s * halo * smoothstep(0.12, 1.1, l)), 1.0);
}`;

export const RAYS_BLUR = /* glsl */ `
uniform sampler2D tSrc; uniform vec2 uSun; uniform float uStep;
void main() {
  vec2 d = (uSun - vUv) * uStep;
  vec3 c = vec3(0.0); float w = 0.0;
  for (int i = 0; i < 8; i++) { float k = 1.0 - float(i) * 0.075; c += texture(tSrc, vUv + d * float(i)).rgb * k; w += k; }
  o = vec4(c / w, 1.0);
}`;

/** Average log luminance on a coarse, centre-weighted grid, blended over time. Runs in a 1x1 target. */
export const EXPOSURE = /* glsl */ `
uniform sampler2D tScene, tPrev; uniform float uBlend;
${LUMA}
void main() {
  float a = 0.0, w = 0.0;
  for (int y = 0; y < 12; y++) for (int x = 0; x < 16; x++) {
    vec2 p = (vec2(x, y) + 0.5) / vec2(16.0, 12.0);
    vec2 q = p - vec2(0.5, 0.46);
    float k = exp(-dot(q, q) * 3.5);
    a += log(clamp(luma(texture(tScene, p).rgb), 0.004, 12.0)) * k; w += k;
  }
  float l = exp(a / w);
  o = vec4(mix(texture(tPrev, vec2(0.5)).r, l, uBlend), 0.0, 0.0, 1.0);
}`;

export const DOF_DOWN = /* glsl */ `
uniform sampler2D tScene; uniform vec2 uTexel; uniform vec3 uFocus; // distance, range, strength
${DEPTH}
float coc(vec2 uv) { float z = viewZ(texture(tDepth, uv).r); float c = (z - uFocus.x) / z; float a = max(abs(z - uFocus.x) - uFocus.y, 0.0) / max(z, 0.1); return clamp(sign(c) * a * uFocus.z, -1.0, 1.0); }
void main() {
  vec4 s = vec4(0.0); float w = 0.0;
  for (int i = 0; i < 4; i++) {
    vec2 uv = vUv + uTexel * (vec2(i & 1, i >> 1) - 0.5);
    vec3 c = min(texture(tScene, uv).rgb, vec3(24.0)); float k = coc(uv);
    float q = 1.0 / (1.0 + max(c.r, max(c.g, c.b)) * 0.25);
    s += vec4(c * q, k * q); w += q;
  }
  o = s / w;
}`;

export const DOF_GATHER = /* glsl */ `
uniform sampler2D tSrc; uniform vec2 uTexel; uniform float uRadius;
void main() {
  vec4 c0 = texture(tSrc, vUv);
  vec4 bg = vec4(c0.rgb, 1.0) * 0.6; vec4 fg = vec4(0.0);
  for (int i = 0; i < 44; i++) {
    float r = sqrt((float(i) + 0.5) / 44.0), a = float(i) * 2.39996323;
    vec4 s = texture(tSrc, vUv + vec2(cos(a), sin(a)) * r * uRadius * uTexel);
    float reach = smoothstep(r - 0.12, r + 0.04, abs(s.a));
    float hl = 1.0 + 0.6 * min(max(s.r, max(s.g, s.b)), 8.0);
    if (s.a < 0.0) fg += vec4(s.rgb, 1.0) * reach * hl;
    float k = smoothstep(r - 0.12, r + 0.04, max(min(s.a, max(c0.a, 0.0) * 2.0), 0.0));
    bg += vec4(s.rgb, 1.0) * k * hl;
  }
  float f = clamp(fg.a / 22.0, 0.0, 1.0);
  vec3 b = bg.rgb / bg.a;
  o = vec4(mix(b, fg.a > 0.0 ? fg.rgb / fg.a : b, f), max(clamp(c0.a, 0.0, 1.0), f));
}`;

export const DOF_COMPOSE = /* glsl */ `
uniform sampler2D tScene, tDof;
void main() { vec4 d = texture(tDof, vUv); vec4 s = texture(tScene, vUv); o = vec4(mix(s.rgb, d.rgb, smoothstep(0.04, 0.32, d.a)), s.a); }`;

/** Blur along the camera's own motion. The character in front of the camera (nearer than uNear) stays sharp. */
export const MOTION = /* glsl */ `
uniform sampler2D tScene; uniform mat4 uReproject; uniform float uAmount, uNear;
${DEPTH}
void main() {
  float d = texture(tDepth, vUv).r;
  vec4 p = uReproject * vec4(vec3(vUv, d) * 2.0 - 1.0, 1.0);
  vec2 v = (vUv - (p.xy / p.w * 0.5 + 0.5)) * uAmount;
  v *= min(1.0, 0.035 / max(length(v), 1e-5)) * smoothstep(uNear, uNear * 2.0, viewZ(d));
  if (dot(v, v) < 4e-7) { o = texture(tScene, vUv); return; }
  float j = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) - 0.5;
  vec4 c = vec4(0.0); float w = 0.0;
  for (int i = 0; i < 9; i++) {
    vec2 uv = vUv + v * ((float(i) + j) / 8.0 - 0.5);
    float k = viewZ(texture(tDepth, uv).r) > uNear * 1.4 ? 1.0 : 0.02;
    c += texture(tScene, uv) * k; w += k;
  }
  o = c / w;
}`;

/** Everything that turns scene-linear light into a display picture. */
export const COMPOSITE = /* glsl */ `
uniform sampler2D tScene, tVfx, tBloom, tRays, tExposure, tDistort;
uniform vec2 uVfxTexel; uniform vec2 uResolution;
uniform float uExposure, uAdapt, uBloom, uRays, uContrast, uSaturation, uVignette, uHealth, uTime, uAspect, uFade;
uniform vec3 uBalance, uShadows, uHighlights, uFadeColor; uniform vec4 uFlash;
${LUMA}${DEPTH}
// ACES filmic by Stephen Hill, numerically the same as three.js ACESFilmicToneMapping.
vec3 fit(vec3 v) { vec3 a = v * (v + 0.0245786) - 0.000090537; vec3 b = v * (0.983729 * v + 0.4329510) + 0.238081; return a / b; }
vec3 aces(vec3 c) {
  const mat3 A = mat3(0.59719, 0.07600, 0.02840, 0.35458, 0.90834, 0.13383, 0.04823, 0.01566, 0.83777);
  const mat3 B = mat3(1.60475, -0.10208, -0.00327, -0.53108, 1.10813, -0.07276, -0.07367, -0.00605, 1.07602);
  return clamp(B * fit(A * (c / 0.6)), 0.0, 1.0);
}
vec3 srgb(vec3 c) { return mix(c * 12.92, 1.055 * pow(max(c, vec3(1e-6)), vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c)); }
vec4 vfx(vec2 uv) {
#ifdef VFX_HALF
  // Effects are drawn at half size: next to an edge in the scene take the sample whose depth fits.
  float z = viewZ(texture(tDepth, uv).r);
  vec2 g = (floor(uv / uVfxTexel - 0.5) + 0.5) * uVfxTexel;
  float best = 1e9, lo = 1e9, hi = 0.0; vec2 pick = uv;
  for (int i = 0; i < 4; i++) {
    vec2 q = g + vec2(i & 1, i >> 1) * uVfxTexel; float s = viewZ(texture(tDepth, q).r);
    float e = abs(s - z); if (e < best) { best = e; pick = q; } lo = min(lo, s); hi = max(hi, s);
  }
  return texture(tVfx, hi - lo > lo * 0.12 ? pick : uv);
#else
  return texture(tVfx, uv);
#endif
}
void main() {
  vec2 uv = vUv;
#ifdef DISTORT
  vec4 bend = texture(tDistort, uv);
  uv = clamp(uv + bend.xy, vec2(0.001), vec2(0.999));
#endif
  vec3 c = texture(tScene, uv).rgb;
#ifdef DISTORT
  float ca = length(bend.xy);
  if (ca > 0.0008) { c.r = texture(tScene, clamp(uv + bend.xy * 0.22, 0.001, 0.999)).r; c.b = texture(tScene, clamp(uv - bend.xy * 0.22, 0.001, 0.999)).b; }
#endif
#ifdef VFX
  vec4 v = vfx(uv); v.rgb *= 11.0 / (11.0 + max(v.r, max(v.g, v.b))); // overlapping flames keep their hue
  c = c * (1.0 - v.a) + v.rgb;
#endif
#ifdef RAYS
  c += texture(tRays, vUv).rgb * uRays;
#endif
  float ev = uExposure;
#ifdef ADAPT
  float key = texture(tExposure, vec2(0.5)).r;
  ev *= clamp(pow(0.16 / max(key, 1e-3), uAdapt), 0.72, 1.5);
#endif
  c *= ev;
#ifdef BLOOM
  c += texture(tBloom, vUv).rgb * uBloom;
#endif
  vec2 q = (vUv - 0.5) * vec2(mix(1.0, uAspect, 0.5), 1.0);
  float r2 = dot(q, q);
  c *= mix(1.0, 1.0 / ((1.0 + r2 * 1.6) * (1.0 + r2 * 1.6)), uVignette * 1.4);
  c = max(c * uBalance, 0.0);
  c = 0.18 * pow(c / 0.18 + 1e-6, vec3(uContrast));
  float l = luma(c);
  c = max(mix(vec3(l), c, uSaturation), 0.0);
  // Loss of blood: colour drains, the edges close in with the pulse.
  float beat = pow(0.5 + 0.5 * sin(uTime * 6.2), 3.0) * 0.35 + 0.65;
  float edge = smoothstep(0.08, 0.62, r2) * uHealth * beat;
  c = mix(c, vec3(luma(c)) * vec3(1.02, 0.94, 0.92), uHealth * 0.5);
  c = mix(c, vec3(luma(c)) * vec3(0.55, 0.05, 0.035) + vec3(0.035, 0.0015, 0.001), edge);
  c = aces(c);
  c *= mix(vec3(1.0), uHighlights, smoothstep(0.15, 0.85, luma(c)));
  c = srgb(clamp(c, 0.0, 1.0));
  c += uShadows * (1.0 - smoothstep(0.0, 0.55, luma(c)));
  c = 1.0 - (1.0 - clamp(c, 0.0, 1.0)) * (1.0 - uFlash.rgb * uFlash.a);
  c = mix(c, uFadeColor, uFade);
  // Triangular dither before the 8-bit buffer keeps night skies free of banding.
  float n = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
  o = vec4(c + (n - 0.5) / 255.0, 1.0);
}`;

/** Upscale to the canvas with contrast-adaptive sharpening, film grain, and FXAA when no SMAA ran. */
export const FINAL = /* glsl */ `
uniform sampler2D tSrc; uniform vec2 uTexel; uniform float uSharpen, uGrain, uTime;
float lum(vec3 c) { return dot(c, vec3(0.299, 0.587, 0.114)); }
vec3 at(vec2 d) { return texture(tSrc, vUv + d * uTexel).rgb; }
float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
void main() {
  vec3 c = at(vec2(0.0));
  vec3 n = at(vec2(0, 1)), s = at(vec2(0, -1)), e = at(vec2(1, 0)), w = at(vec2(-1, 0));
#ifdef FXAA
  float lm = lum(c), ln = lum(n), ls = lum(s), le = lum(e), lw = lum(w);
  float hi = max(lm, max(max(ln, ls), max(le, lw))), lo = min(lm, min(min(ln, ls), min(le, lw)));
  if (hi - lo > max(0.05, hi * 0.11)) {
    float nw = lum(at(vec2(-1, 1))), ne = lum(at(vec2(1, 1))), sw = lum(at(vec2(-1, -1))), se = lum(at(vec2(1, -1)));
    vec2 dir = vec2(-((nw + ne) - (sw + se)), (nw + sw) - (ne + se));
    float k = 1.0 / (min(abs(dir.x), abs(dir.y)) + max((nw + ne + sw + se) * 0.03125, 0.0078));
    dir = clamp(dir * k, -8.0, 8.0);
    vec3 a = 0.5 * (at(dir * (1.0 / 3.0 - 0.5)) + at(dir * (2.0 / 3.0 - 0.5)));
    vec3 b = a * 0.5 + 0.25 * (at(dir * -0.5) + at(dir * 0.5));
    float lb = lum(b); c = lb < lo || lb > hi ? a : b;
  } else
#endif
  {
    vec3 mn = min(c, min(min(n, s), min(e, w))), mx = max(c, max(max(n, s), max(e, w)));
    vec3 k = sqrt(clamp(min(mn, 1.0 - mx) / max(mx, 1e-3), 0.0, 1.0)) * (-uSharpen);
    c = clamp((c + (n + s + e + w) * k) / (1.0 + 4.0 * k), 0.0, 1.0);
  }
  float g = hash(gl_FragCoord.xy + fract(uTime * 7.13) * 911.0) + hash(gl_FragCoord.xy + 47.0 + fract(uTime * 5.77) * 613.0) - 1.0;
  c += g * uGrain * (1.0 - 0.65 * lum(c));
  o = vec4(c, 1.0);
}`;
