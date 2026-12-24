import {
  BufferGeometry, Camera, Float32BufferAttribute, GLSL3, Mesh, NoBlending, RawShaderMaterial, Scene,
  type IUniform, type WebGLRenderer, type WebGLRenderTarget,
} from 'three';

const VERTEX = /* glsl */ `
in vec3 position;
out vec2 vUv;
void main() { vUv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 1.0, 1.0); }`;

/** A full-screen triangle with one fragment shader. Output goes to `o` (vec4). */
export class ScreenPass {
  private static geometry: BufferGeometry | null = null;
  private static camera = new Camera();
  readonly material: RawShaderMaterial;
  private readonly scene = new Scene();

  constructor(
    name: string, fragment: string,
    readonly u: Record<string, IUniform>,
    defines: Record<string, string | number> = {},
  ) {
    if (!ScreenPass.geometry) {
      const g = (ScreenPass.geometry = new BufferGeometry());
      g.setAttribute('position', new Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
    }
    this.material = new RawShaderMaterial({
      name, glslVersion: GLSL3, uniforms: u, defines, vertexShader: VERTEX,
      fragmentShader: `precision highp float;\nprecision highp int;\nprecision highp sampler2D;\nin vec2 vUv;\nout vec4 o;\n${fragment}`,
      blending: NoBlending, depthTest: false, depthWrite: false, toneMapped: false,
    });
    const mesh = new Mesh(ScreenPass.geometry, this.material);
    mesh.frustumCulled = false;
    this.scene.add(mesh);
    this.scene.matrixWorldAutoUpdate = false;
  }

  setDefine(name: string, on: boolean, value: string | number = 1): void {
    const has = name in this.material.defines;
    if (on === has && (!on || this.material.defines[name] === value)) return;
    if (on) this.material.defines[name] = value; else delete this.material.defines[name];
    this.material.needsUpdate = true;
  }

  render(renderer: WebGLRenderer, target: WebGLRenderTarget | null): void {
    renderer.setRenderTarget(target);
    renderer.render(this.scene, ScreenPass.camera);
  }

  dispose(): void { this.material.dispose(); }
}
