declare module 'n8ao' {
  import type { Camera, Scene, WebGLRenderer, WebGLRenderTarget, Texture, Color } from 'three';
  export class N8AOPostPass {
    constructor(scene: Scene, camera: Camera, width?: number, height?: number);
    scene: Scene; camera: Camera; autoDetectTransparency: boolean; renderToScreen: boolean;
    configuration: {
      aoSamples: number; aoRadius: number; denoiseSamples: number; denoiseRadius: number; distanceFalloff: number;
      intensity: number; denoiseIterations: number; renderMode: number; color: Color; gammaCorrection: boolean;
      screenSpaceRadius: boolean; halfRes: boolean; colorMultiply: boolean; transparencyAware: boolean;
    };
    setSize(w: number, h: number): void;
    setDepthTexture(t: Texture): void;
    render(r: WebGLRenderer, input: WebGLRenderTarget, output: WebGLRenderTarget): void;
    dispose(): void;
  }
}
