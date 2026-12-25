/** Full-screen passes that leave the renderer state exactly as they found it. */
import { Mesh, OrthographicCamera, PlaneGeometry, Scene, StaticDrawUsage, type BufferAttribute, type BufferGeometry, type Camera, type ShaderMaterial, type WebGLRenderer, type WebGLRenderTarget, type Object3D } from 'three';

const cam = new OrthographicCamera(-1, 1, 1, -1, 0, 1);
let quad: Mesh | null = null; let scene: Scene | null = null;

export function runPass(r: WebGLRenderer, mat: ShaderMaterial, target: WebGLRenderTarget | null, layer = 0, level = 0): void {
  if (!quad) { quad = new Mesh(new PlaneGeometry(2, 2)); quad.frustumCulled = false; scene = new Scene(); scene.add(quad); }
  quad.material = mat;
  renderTo(r, scene!, cam, target, layer, level, false);
}

export function renderTo(r: WebGLRenderer, s: Object3D, c: Camera, target: WebGLRenderTarget | null, layer = 0, level = 0, clear = true): void {
  const rt = r.getRenderTarget(), face = r.getActiveCubeFace(), mip = r.getActiveMipmapLevel();
  const ac = r.autoClear, sh = r.shadowMap.autoUpdate, xr = r.xr.enabled;
  r.autoClear = clear; r.shadowMap.autoUpdate = false; r.xr.enabled = false;
  r.setRenderTarget(target, layer, level);
  r.render(s, c);
  r.setRenderTarget(rt, face, mip);
  r.autoClear = ac; r.shadowMap.autoUpdate = sh; r.xr.enabled = xr;
}

/** Waits until the graphics card has done everything asked of it so far. Without this, uploads pile up in memory faster than a slow card takes them. */
export async function gpuIdle(r: WebGLRenderer): Promise<void> {
  const gl = r.getContext() as WebGL2RenderingContext, s = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0); if (!s) return; gl.flush();
  for (let i = 0; i < 2000; i++) { const k = gl.clientWaitSync(s, 0, 0); if (k !== gl.TIMEOUT_EXPIRED) break; await new Promise((f) => setTimeout(f, 4)); } gl.deleteSync(s);
}
/** Frees the arrays of a finished geometry once they are on the graphics card. Only for geometry nobody reads again. */
export function gpuOnly(g: BufferGeometry): void {
  for (const a of [g.index, ...Object.values(g.attributes)]) if (a && (a as BufferAttribute).isBufferAttribute && (a as BufferAttribute).usage === StaticDrawUsage) (a as BufferAttribute).onUpload(function (this: BufferAttribute) { this.array = new (this.array.constructor as Uint8ArrayConstructor)(0); });
}

export const FS_VERT = /* glsl */ `varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4( position.xy, 0.0, 1.0 ); }`;
