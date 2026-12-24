/** Sun or moon light with up to four stable shadow cascades in one atlas. Uses three's built-in "sun light" path. */
import { DepthFormat, DepthTexture, Frustum, LessEqualCompare, Light, LightShadow, LinearFilter, Matrix4, OrthographicCamera, RedFormat, UnsignedByteType, UnsignedShortType, Vector3, Vector4, WebGLRenderTarget, type Camera, type PerspectiveCamera } from 'three';

const C = 4;
/** Cascade i renders only layers 0 and SHADOW_LAYER + i: instanced casters keep one culled list per cascade. */
export const SHADOW_LAYER = 20;

const _m = new Matrix4(), _dir = new Vector3(), _up = new Vector3(), _c = new Vector3(), _f = new Vector3(), _o = new Vector3();

export class WorldSunShadow extends LightShadow<OrthographicCamera> {
  readonly isSunLightShadow = true;
  readonly cascades: number;
  readonly cams: OrthographicCamera[] = [];
  readonly mats: Matrix4[] = [];
  readonly frustums: Frustum[] = [];
  /** begin, end, fade start (view depth), texel size in metres */
  readonly _cascadeData: Vector4[] = [];
  readonly spheres: { c: Vector3; r: number }[] = [];
  distance = 160;
  /** Where the light comes from; quantised so that shadow edges do not crawl. */
  readonly lightDir = new Vector3(0, 1, 0);
  frozen = false;
  private splits: number[] = [];

  constructor(cascades: number, size: number) {
    super(new OrthographicCamera(-5, 5, 5, -5, 0.5, 500));
    this.cascades = cascades;
    this.mapSize.set(size, size);
    const self = this as unknown as { _viewportCount: number; _frameExtents: { set(x: number, y: number): void }; _viewports: Vector4[] };
    self._viewportCount = cascades;
    Object.defineProperty(this, 'autoUpdate', { get: () => { this.pass = true; return true; }, set: () => undefined });
    const cols = cascades > 1 ? 2 : 1, rows = cascades > 2 ? 2 : 1;
    self._frameExtents.set(cols, rows);
    // three would add an unused RGBA colour buffer and 32-bit depth: 8 bytes per texel instead of 3
    const map = new WebGLRenderTarget(size * cols, size * rows, { format: RedFormat, type: UnsignedByteType, generateMipmaps: false }), d = (map.depthTexture = new DepthTexture(size * cols, size * rows, UnsignedShortType)); d.format = DepthFormat; d.compareFunction = LessEqualCompare; d.minFilter = d.magFilter = LinearFilter; d.name = 'sun.shadowMap'; this.map = map;
    self._viewports = [];
    for (let i = 0; i < C; i++) {
      this.cams.push(new OrthographicCamera()); this.mats.push(new Matrix4()); this.frustums.push(new Frustum());
      this._cascadeData.push(new Vector4(1, 0, 0, 1)); this.spheres.push({ c: new Vector3(), r: 0 });
      self._viewports.push(new Vector4(i % 2, Math.floor(i / 2), 1, 1));
    }
  }
  // the shader always declares four matrices; only the shadow pass (which reads autoUpdate first) sees the real count
  private pass = false;
  getViewportCount(): number { const n = this.pass ? this.cascades : C; this.pass = false; return n; }
  getCamera(i = 0): OrthographicCamera { this.camera.layers.mask = 1 | (1 << (SHADOW_LAYER + i)); return this.cams[i]; }
  getMatrix(i = 0): Matrix4 { return this.mats[i]; }
  getFrustum(i = 0): Frustum { return this.frustums[i]; }

  /** Fits the cascades to the camera. Called by the world before culling, not by the renderer. */
  fit(cam: PerspectiveCamera): void {
    const near = 0.3, far = Math.min(this.distance, cam.far), n = this.cascades;
    this.splits = [near];
    for (let i = 1; i <= n; i++) {
      const t = i / n; this.splits.push(0.78 * near * Math.pow(far / near, t) + 0.22 * (near + (far - near) * t));
    }
    if (n > 1) this.splits[1] = Math.max(this.splits[1], 9);
    _dir.copy(this.lightDir).normalize();
    _up.set(0, 1, 0); if (Math.abs(_dir.y) > 0.99) _up.set(0, 0, 1);
    _m.lookAt(_dir, _o.set(0, 0, 0), _up); // camera looks along -z, away from the light
    const inv = _m.clone().transpose();
    const tanY = Math.tan((cam.fov * Math.PI) / 360) / cam.zoom, tanX = tanY * cam.aspect, k2 = tanX * tanX + tanY * tanY;
    _f.set(0, 0, -1).transformDirection(cam.matrixWorld);
    const px = 3; // border for the filter
    const vp = (this as unknown as { _viewports: Vector4[] })._viewports;
    for (let i = 0; i < n; i++) {
      const a = i === 0 ? near : this.splits[i] - 0.12 * (this.splits[i] - this.splits[i - 1]), b = this.splits[i + 1];
      // smallest sphere around the frustum slice, independent of the view direction
      let cz = 0.5 * (a + b) * (1 + k2); if (cz > b) cz = b;
      const r = Math.ceil(Math.sqrt(Math.max((b - cz) * (b - cz) + b * b * k2, (cz - a) * (cz - a) + a * a * k2)) * 8) / 8;
      _c.copy(_f).multiplyScalar(cz).add(cam.position);
      this.spheres[i].c.copy(_c); this.spheres[i].r = r;
      const res = this.mapSize.x - 2 * px, texel = (2 * r) / res;
      _c.applyMatrix4(inv);
      _c.x = Math.floor(_c.x / texel) * texel; _c.y = Math.floor(_c.y / texel) * texel;
      const back = r + 260;
      _c.z += back; _c.applyMatrix4(_m);
      const s = this.cams[i];
      s.position.copy(_c); s.quaternion.setFromRotationMatrix(_m);
      s.left = s.bottom = -r; s.right = s.top = r; s.near = 0.1; s.far = back + r + 60;
      s.updateProjectionMatrix(); s.updateMatrixWorld();
      vp[i].set((i % 2) + px / this.mapSize.x, Math.floor(i / 2) + px / this.mapSize.y, 1 - (2 * px) / this.mapSize.x, 1 - (2 * px) / this.mapSize.y);
      (this as any)._updateMatrix(s, this.mats[i], this.frustums[i], vp[i]);
      this._cascadeData[i].set(i === 0 ? -1e10 : a, b, b - 0.12 * (b - this.splits[i]), texel);
    }
    for (let i = n; i < C; i++) this._cascadeData[i].set(1, 0, 0, 1);
  }
  updateMatrices(_l: Light, _view?: Camera): void { /* fitted once per frame by fit() */ }
}

export class WorldSun extends Light {
  readonly isSunLight = true;
  shadow: WorldSunShadow;
  constructor(cascades: number, size: number) {
    super(0xffffff, 1);
    (this as { type: string }).type = 'SunLight';
    this.shadow = new WorldSunShadow(cascades, size);
    this.shadow.radius = 1.6; this.shadow.normalBias = 1.3; this.shadow.bias = -0.00006;
  }
  aim(dir: Vector3): void {
    this.position.copy(dir).multiplyScalar(100); this.updateMatrixWorld();
    if (this.shadow.lightDir.angleTo(dir) > 0.0018) this.shadow.lightDir.copy(dir);
  }
}
