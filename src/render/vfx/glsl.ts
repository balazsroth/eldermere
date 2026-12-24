/** Shader chunks shared by all effect materials. Every material outputs premultiplied colour. */
export const UNIFORMS = /* glsl */ `
uniform sampler2D tDepth; uniform vec2 uNearFar, uVfxResolution; uniform mat4 uInvViewProj; uniform vec3 uCamPos;
uniform vec3 uSunDir, uSunColor, uAmbient; uniform vec4 uFog; uniform float uClock;
`;

/** Depth, soft edges and fog; fragment shaders only. */
export const COMMON = /* glsl */ `${UNIFORMS}
float viewZ(float d) { return uNearFar.x * uNearFar.y / (uNearFar.y - d * (uNearFar.y - uNearFar.x)); }
float sceneZ() { return viewZ(texture(tDepth, gl_FragCoord.xy / uVfxResolution).r); }
float fragZ() { return viewZ(gl_FragCoord.z); }
/** 0 behind the scene, rising to 1 when 'soft' metres in front of it. */
float softDepth(float z, float soft) { return clamp((sceneZ() - z) / max(soft, 1e-3), 0.0, 1.0); }
float fogAmount(float dist) { return 1.0 - exp(-uFog.w * dist); }
vec4 applyFog(vec3 light, vec3 body, float a, float dist) { float f = fogAmount(dist); return vec4(light * (1.0 - f) + mix(body, uFog.rgb * a, f), a); }`;

export const VERTEX_COMMON = /* glsl */ `
#define PI 3.14159265
/** ABC flow in two octaves: divergence-free, so particles swirl instead of clumping. */
vec3 swirl(vec3 p) {
  vec3 a = vec3(sin(p.z) + cos(p.y), sin(p.x) + cos(p.z), sin(p.y) + cos(p.x));
  p = p.yzx * 2.13 + 1.7;
  return a + 0.55 * vec3(sin(p.z) + cos(p.y), sin(p.x) + cos(p.z), sin(p.y) + cos(p.x));
}`;
