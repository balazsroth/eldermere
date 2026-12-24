import type { QualityConfig, QualityLevel } from '../core/contracts';

export const QUALITY: Record<QualityLevel, QualityConfig> = {
  // Integrated GPUs: one scene pass, half-resolution effects, one tone-map pass, one FXAA pass.
  low: {
    level: 'low', pixelRatio: 0.8,
    shadows: true, shadowMapSize: 1024, shadowCascades: 1, shadowDistance: 45,
    ao: false, bloom: true, godrays: false, dof: false, motionBlur: false, smaa: false,
    volumetricClouds: false, reflections: 'sky',
    viewDistance: 900, grassDistance: 28, grassDensity: 0.3, treeDensity: 0.55,
    textureSize: 1024, particles: 2500,
  },
  medium: {
    level: 'medium', pixelRatio: 1,
    shadows: true, shadowMapSize: 1536, shadowCascades: 2, shadowDistance: 90,
    ao: true, bloom: true, godrays: true, dof: false, motionBlur: false, smaa: true,
    volumetricClouds: false, reflections: 'sky',
    viewDistance: 1300, grassDistance: 50, grassDensity: 0.6, treeDensity: 0.8,
    textureSize: 1024, particles: 6000,
  },
  high: {
    level: 'high', pixelRatio: 1.25,
    shadows: true, shadowMapSize: 2048, shadowCascades: 3, shadowDistance: 150,
    ao: true, bloom: true, godrays: true, dof: true, motionBlur: false, smaa: true,
    volumetricClouds: true, reflections: 'planar',
    viewDistance: 1800, grassDistance: 80, grassDensity: 0.85, treeDensity: 1,
    textureSize: 2048, particles: 12000,
  },
  ultra: {
    level: 'ultra', pixelRatio: 1.75,
    shadows: true, shadowMapSize: 3072, shadowCascades: 4, shadowDistance: 220,
    ao: true, bloom: true, godrays: true, dof: true, motionBlur: true, smaa: true,
    volumetricClouds: true, reflections: 'planar',
    viewDistance: 2400, grassDistance: 120, grassDensity: 1, treeDensity: 1,
    textureSize: 2048, particles: 20000,
  },
};

const ORDER: QualityLevel[] = ['low', 'medium', 'high', 'ultra'];

export interface GpuReport {
  level: QualityLevel;
  gpu: string;
  /** Milliseconds for a fixed fill-rate test (1024x1024, 64 noise evaluations per pixel), or -1 if not measured. */
  benchMs: number;
  memoryGb: number;
  software: boolean;
}

const SOFTWARE = /swiftshader|llvmpipe|software|basic render|softpipe/i;

/** -1 unknown, otherwise 0..3 on the scale of ORDER. */
function levelFromName(gpu: string): number {
  const g = gpu.toLowerCase();
  if (SOFTWARE.test(g)) return 0;
  const nv = g.match(/(?:rtx|gtx)\s*(\d{3,4})/);
  if (nv) {
    const n = Number(nv[1]), tier = n % 100, gen = Math.floor(n / 100);
    if (gen >= 40) return tier >= 70 ? 3 : 2;
    if (gen >= 20) return tier >= 80 ? 3 : 2;
    if (n >= 1660 || n === 1070 || n === 1080) return 2;
    return 1;
  }
  const rx = g.match(/rx\s*(\d{3,4})/);
  if (rx) {
    const n = Number(rx[1]);
    if (n >= 9000) return 3;
    if (n >= 6000) return n % 1000 >= 800 ? 3 : 2;
    return n >= 5600 ? 2 : 1;
  }
  const apple = g.match(/apple m(\d+)\s*(pro|max|ultra)?/);
  if (apple) return apple[2] === 'max' || apple[2] === 'ultra' ? 3 : apple[2] === 'pro' || Number(apple[1]) >= 3 ? 2 : 1;
  if (/apple gpu/.test(g)) return 1;
  const arc = g.match(/arc.*?\b([ab])(\d{3})/);
  if (arc) return Number(arc[2]) >= 570 ? 2 : 1;
  if (/iris.*xe|radeon.*(680m|780m|880m|890m)|vega (8|11)/.test(g)) return 0.6;
  if (/intel|uhd|hd graphics|mali|adreno|powervr/.test(g)) return 0;
  return -1;
}

function bench(gl: WebGL2RenderingContext): number {
  const compile = (type: number, src: string) => {
    const s = gl.createShader(type)!; gl.shaderSource(s, src); gl.compileShader(s); return s;
  };
  const program = gl.createProgram()!;
  gl.attachShader(program, compile(gl.VERTEX_SHADER, `#version 300 es
    void main(){ vec2 p = vec2(gl_VertexID == 1 ? 3. : -1., gl_VertexID == 2 ? 3. : -1.); gl_Position = vec4(p, 0., 1.); }`));
  gl.attachShader(program, compile(gl.FRAGMENT_SHADER, `#version 300 es
    precision highp float; out vec4 o; uniform float s;
    float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
    void main(){ float a = 0.; vec2 p = gl_FragCoord.xy * .01 + s;
      for (int i = 0; i < 64; i++) { a += h(floor(p)) * h(p + a); p = p * 1.07 + a * .001; } o = vec4(a / 64.); }`));
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return -1;
  gl.useProgram(program);
  const loc = gl.getUniformLocation(program, 's');
  const px = new Uint8Array(4);
  const draw = (seed: number) => {
    gl.uniform1f(loc, seed); gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); // waits for the GPU
  };
  draw(0);
  let best = Infinity;
  for (let i = 1; i <= 4; i++) {
    const t = performance.now(); draw(i); best = Math.min(best, performance.now() - t);
    if (best > 60) break;
  }
  gl.deleteProgram(program);
  return best;
}

let cached: GpuReport | null = null;

/** Full report behind `detectQuality`. Cached: the measurement runs once per page. */
export function inspectGpu(): GpuReport {
  if (cached) return cached;
  const memoryGb = (navigator as { deviceMemory?: number }).deviceMemory ?? 8;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 1024;
  const gl = canvas.getContext('webgl2', { antialias: false, powerPreference: 'high-performance' });
  if (!gl) return (cached = { level: 'low', gpu: 'no WebGL2', benchMs: -1, memoryGb, software: true });
  const ext = gl.getExtension('WEBGL_debug_renderer_info');
  const gpu = String(gl.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
  const named = levelFromName(gpu);
  const software = SOFTWARE.test(gpu);
  const benchMs = software ? -1 : bench(gl);
  // The name decides and the measurement nudges it; an unknown GPU is judged by the measurement alone.
  const measured = benchMs < 0 ? 1 : benchMs < 1.2 ? 3 : benchMs < 2.6 ? 2 : benchMs < 7 ? 1 : 0;
  let index = named < 0 ? Math.min(measured, 2) : named * 0.7 + measured * 0.3;
  if (software) index = 0;
  if (memoryGb <= 4) index = Math.min(index, 1);
  if (/android|iphone|ipad|mobile/i.test(navigator.userAgent)) index = 0;
  gl.getExtension('WEBGL_lose_context')?.loseContext();
  return (cached = { level: ORDER[Math.max(0, Math.min(3, Math.round(index)))], gpu, benchMs, memoryGb, software });
}

/** Picks a starting level from the GPU name, a short fill-rate measurement and device memory. */
export function detectQuality(): QualityLevel { return inspectGpu().level; }
