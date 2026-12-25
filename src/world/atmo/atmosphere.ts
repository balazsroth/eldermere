/** Time of day and weather: drives sky, sun, moon, fog, clouds, image-based light and the terrain shadow map. */
import {
  Color, DataTexture, FogExp2, HalfFloatType, LinearFilter, NoBlending, PCFShadowMap, RGBAFormat, ShaderMaterial, Vector3, Vector4, WebGLRenderTarget, FloatType, RedFormat, type PerspectiveCamera, type Scene, type WebGLRenderer,
} from 'three';
import type { QualityConfig, Weather } from '../../core/contracts';
import { FS_VERT, runPass } from '../core/gpu';
import { clamp, lerp, sat, smooth } from '../core/noise';
import { tileNoise } from '../core/tilenoise';
import { WFX } from './hooks';
import { Sky, type SkyState } from './sky';
import { WorldSun } from './sun';

/** Art-directed key times. fog = density x 1e-3 per metre, mist = low layer x 1e-3, gain = exposure of all natural light. */
interface Key { h: number; gain: number; sun: number; sat: number; tint: [number, number, number]; fog: number; fall: number; mist: number; mistFall: number; fogSky: number; fogSun: number; sunTint: [number, number, number]; haze: number; glow: [number, number, number]; glow2: [number, number, number] }
const K = (h: number, gain: number, sun: number, sat: number, tint: [number, number, number], fog: [number, number], mist: [number, number], fogSky: number, fogSun: number, sunTint: [number, number, number], haze: number, glow: [number, number, number] = [0, 0, 0], glow2: [number, number, number] = [0, 0, 0]): Key =>
  ({ h, gain, sun, sat, tint, fog: fog[0], fall: fog[1], mist: mist[0], mistFall: mist[1], fogSky, fogSun, sunTint, haze, glow, glow2 });
const KEYS: Key[] = [
  //  hour  gain  sun  sat   sky tint            fog            mist         fogSky fogSun sun tint          haze  horizon on the sun side   belt opposite
  K(0,    1.00, 1.0,  0.95, [0.92, 1.0, 1.1],   [0.75, 0.012], [3.0, 0.20], 0.95, 0.5,  [1, 1, 1],          1.6),
  K(4.4,  1.05, 1.0,  1.0,  [0.95, 1.0, 1.08],  [0.95, 0.012], [6.5, 0.17], 1.0,  0.5,  [1, 1, 1],          2.0,  [0.03, 0.02, 0.03],   [0.01, 0.01, 0.02]),
  K(5.5,  1.35, 1.2,  1.05, [1.0, 0.86, 1.02],  [1.05, 0.011], [8.0, 0.15], 1.0,  0.7,  [1.04, 0.92, 0.88], 2.0,  [0.52, 0.20, 0.13],   [0.10, 0.055, 0.12]),
  K(6.4,  1.30, 1.25, 1.02, [1.0, 0.83, 0.88],  [1.00, 0.011], [7.5, 0.15], 0.95, 0.75, [1.08, 0.90, 0.76], 2.0,  [0.74, 0.34, 0.15],   [0.20, 0.105, 0.135]),
  K(7.4,  1.30, 1.2,  0.95, [1.0, 0.90, 0.90],  [0.85, 0.011], [5.0, 0.16], 0.95, 0.6,  [1.08, 0.95, 0.82], 1.8,  [0.48, 0.27, 0.13],   [0.13, 0.085, 0.09]),
  K(9.2,  1.05, 1.08, 0.92, [1.0, 0.98, 0.98],  [0.58, 0.010], [1.6, 0.22], 0.88, 0.45, [1.05, 1, 0.94],    1.5,  [0.10, 0.08, 0.06],   [0.03, 0.03, 0.03]),
  K(12.5, 0.95, 1.0,  0.90, [1, 1, 1],          [0.48, 0.009], [0.0, 0.25], 0.84, 0.28, [1.03, 1, 0.95],    1.5,  [0.03, 0.035, 0.04],  [0.03, 0.035, 0.04]),
  K(16,   1.08, 1.12, 0.92, [1.01, 0.98, 0.95], [0.58, 0.009], [0.4, 0.25], 0.90, 0.55, [1.07, 0.99, 0.88], 1.7,  [0.16, 0.11, 0.06],   [0.05, 0.045, 0.045]),
  K(17.7, 1.32, 1.3,  0.98, [1.02, 0.90, 0.84], [0.78, 0.010], [1.6, 0.20], 1.0,  1.1,  [1.12, 0.93, 0.70], 2.0,  [0.60, 0.33, 0.12],   [0.16, 0.10, 0.09]),
  K(18.7, 1.50, 1.35, 1.05, [1.0, 0.87, 0.90], [0.88, 0.011], [1.5, 0.20], 0.95,  1.1,  [1.12, 0.84, 0.62], 2.0,  [0.80, 0.40, 0.17],   [0.13, 0.10, 0.15]),
  K(19.6, 1.55, 1.2,  1.0, [0.92, 0.94, 1.08],  [0.88, 0.011], [1.7, 0.20], 0.92, 0.8,  [1.05, 0.84, 0.76], 1.8,  [0.44, 0.215, 0.14],   [0.050, 0.060, 0.125]),
  K(20.7, 1.55, 1.0,  1.05, [0.95, 0.98, 1.1],  [0.82, 0.012], [3.0, 0.20], 1.0,  0.5,  [1, 1, 1],          1.7,  [0.08, 0.035, 0.045], [0.02, 0.015, 0.035]),
  K(24,   1.00, 1.0,  0.95, [0.92, 1.0, 1.1],   [0.75, 0.012], [3.0, 0.20], 0.95, 0.5,  [1, 1, 1],          1.6),
];
interface WeatherState { cov: number; dens: number; over: number; dark: number; sun: number; fog: number; mist: number; wind: number; rain: number; wet: number; storm: number }
const WEATHER: Record<Weather, WeatherState> = {
  clear:  { cov: 0.47, dens: 0.8, over: 0.0,  dark: 1.0,  sun: 1.0,  fog: 1.55, mist: 1.0, wind: 0.35, rain: 0,    wet: 0,   storm: 0 },
  cloudy: { cov: 0.62, dens: 1.0, over: 0.35, dark: 0.95, sun: 0.7,  fog: 2.0, mist: 1.0, wind: 0.5,  rain: 0,    wet: 0,   storm: 0 },
  fog:    { cov: 0.55, dens: 0.8, over: 0.85, dark: 0.9,  sun: 0.22, fog: 14,  mist: 2.4, wind: 0.15, rain: 0,    wet: 0.35, storm: 0 },
  rain:   { cov: 0.92, dens: 1.3, over: 0.9,  dark: 0.62, sun: 0.12, fog: 4.2, mist: 1.4, wind: 0.7,  rain: 0.65, wet: 1,   storm: 0 },
  storm:  { cov: 1.0,  dens: 1.6, over: 0.95, dark: 0.36, sun: 0.04, fog: 5.0, mist: 1.0, wind: 1.0,  rain: 1,    wet: 1,   storm: 1 },
};

const SHADOW_PASS = /* glsl */ `varying vec2 vUv; uniform sampler2D tH, tStatic; uniform vec3 uDir;
void main() {
	vec2 p = vUv * 1024.0;
	float tn = uDir.y / max( length( uDir.xz ), 1e-3 ), m = -999.0; vec2 q = normalize( uDir.xz + vec2( 1e-5 ) );
	float t = 7.0;
	for ( int i = 0; i < 72; i ++ ) {
		vec2 s = ( p + q * t + 0.5 ) / 1025.0;
		if ( s.x < 0.0 || s.y < 0.0 || s.x > 1.0 || s.y > 1.0 ) break;
		m = max( m, texture2D( tH, s ).r - t * tn ); t *= 1.066;
	}
	vec4 st = texture2D( tStatic, vUv );
	gl_FragColor = vec4( m, st.g, st.b * 255.0 * 1.6 - 40.0, st.a );
}`;

/** Published every frame in scene.userData.atmosphere for post-processing and effects. */
export interface AtmosphereInfo { sunDir: Vector3; sunColor: Color; sunVisible: number; ambient: Color; fogDensity: number; night: number; rain: number; interior: boolean; hour: number; wind: number }

export class Atmosphere {
  readonly sun: WorldSun; readonly sky: Sky;
  hour = 9; night = 0; rain = 0; wind = 0.35; wet = 0; flash = 0; lampOn = 0;
  readonly info: AtmosphereInfo;
  readonly lightDir = new Vector3(0, 1, 0); readonly sunDir = new Vector3(0, 1, 0); readonly moonDir = new Vector3(0, 1, 0);
  readonly heightTex: DataTexture;
  private worldMap: WebGLRenderTarget; private mShadow: ShaderMaterial;
  private w: WeatherState = { ...WEATHER.clear }; private from: WeatherState = { ...WEATHER.clear }; private to: WeatherState = WEATHER.clear; private wt = 1; private wd = 1;
  private crypt = 0; private dirty = true; private envDue = 0; private lastSun = new Vector3(); private lutDue = 0; private first = true; private boltIn = 4; private boltT = 9;
  private st: SkyState;

  constructor(private r: WebGLRenderer, private scene: Scene, private q: QualityConfig, heights: Float32Array, n: number) {
    WFX.uWfxNoise.value = tileNoise();
    r.shadowMap.enabled = q.shadows; r.shadowMap.type = PCFShadowMap;
    this.sun = new WorldSun(clamp(q.shadowCascades, 1, 4), q.shadowMapSize);
    this.sun.shadow.distance = q.shadowDistance; this.sun.castShadow = q.shadows;
    scene.add(this.sun);
    const lv = q.level;
    this.sky = new Sky(r, lv === 'low' ? { cloudSize: 512, steps: 16, light: 2, fine: true, tiles: 64 } : q.volumetricClouds ? { cloudSize: 1280, steps: 72, light: 5, fine: true, tiles: 64 } : { cloudSize: lv === 'medium' ? 512 : 768, steps: lv === 'medium' ? 26 : 44, light: 3, fine: true, tiles: 64 });
    scene.add(this.sky.dome);
    scene.fog = new FogExp2(0x8899aa, 0.0006);
    scene.background = null;
    this.heightTex = new DataTexture(heights, n, n, RedFormat, FloatType);
    this.heightTex.minFilter = this.heightTex.magFilter = LinearFilter; this.heightTex.needsUpdate = true;
    this.worldMap = new WebGLRenderTarget(512, 512, { type: HalfFloatType, format: RGBAFormat, depthBuffer: false, minFilter: LinearFilter, magFilter: LinearFilter });
    const blank = new DataTexture(new Uint8Array([0, 255, 0, 255]), 1, 1); blank.needsUpdate = true;
    this.mShadow = new ShaderMaterial({ vertexShader: FS_VERT, fragmentShader: SHADOW_PASS, uniforms: { tH: { value: this.heightTex }, tStatic: { value: blank }, uDir: { value: new Vector3(0, 1, 0) } }, depthTest: false, depthWrite: false, blending: NoBlending });
    WFX.uWfxWorldMap.value = this.worldMap.texture;
    const c = () => new Color(0, 0, 0);
    this.st = { sunDir: this.sunDir, moonDir: this.moonDir, sunE: c(), moonE: c(), night: c(), tint: c(), sat: 1, haze: 1, overcast: new Vector4(), coverage: 0.4, cloudDensity: 1, stars: 0, sunDisk: c(), moonDisk: c(), ground: c(), glow: c(), glow2: c(), flash: 0, cloudSun: c(), cloudDir: new Vector3() };
    this.info = { sunDir: this.lightDir, sunColor: new Color(), sunVisible: 1, ambient: new Color(), fogDensity: 0, night: 0, rain: 0, interior: false, hour: 9, wind: 0 };
    scene.userData.atmosphere = this.info;
    // world effects only act while this scene is drawn
    const before = scene.onBeforeRender, after = scene.onAfterRender;
    scene.onBeforeRender = function (...a) { WFX.uWfx.value.x = 1; before.apply(this, a); };
    scene.onAfterRender = function (...a) { WFX.uWfx.value.x = 0; after.apply(this, a); };
  }

  /** Static channels of the world map: g = sky visibility under trees, b = canopy top, a = ambient occlusion. 512 x 512 RGBA8. */
  setStatic(tex: DataTexture): void { this.mShadow.uniforms.tStatic.value = tex; this.dirty = true; }

  setTime(h: number): void { h = ((h % 24) + 24) % 24; if (Math.abs(h - this.hour) > 0.4) this.dirty = true; this.hour = h; }
  setWeather(w: Weather, seconds = 20): void {
    if (WEATHER[w] === this.to && this.wt >= this.wd) return;
    this.from = { ...this.w }; this.to = WEATHER[w]; this.wt = 0; this.wd = Math.max(0.001, seconds);
    if (seconds < 0.1) { this.w = { ...this.to }; this.wt = this.wd; this.wet = this.to.wet; this.rain = this.to.rain; this.dirty = true; }
  }
  setInterior(kind: 'none' | 'crypt'): void { this.crypt = kind === 'crypt' ? 1 : 0; this.dirty = true; this.info.interior = kind === 'crypt'; }

  /** Sun or moon elevation and azimuth from the hour. */
  private aim(): void {
    const h = this.hour, rise = 5.4, set = 19.7;
    const arc = (t: number, top: number, a0: number, a1: number, out: Vector3) => {
      // t 0..1 above the horizon, outside of it below
      const w = Math.sin(Math.PI * clamp(t, -0.35, 1.35)), el = Math.sign(w) * Math.pow(Math.abs(w), 1.45) * top, az = lerp(a0, a1, t);
      out.set(Math.cos(az) * Math.cos(el), Math.sin(el), Math.sin(az) * Math.cos(el)).normalize();
    };
    arc((h - rise) / (set - rise), 0.93, 0.08, Math.PI - 0.02, this.sunDir);
    const m = h < 12 ? h + 24 : h;
    arc((m - 18.9) / (30.4 - 18.9), 0.80, 0.35, Math.PI - 0.25, this.moonDir);
  }

  update(dt: number, cam: PerspectiveCamera): void {
    if (this.wt < this.wd) {
      this.wt = Math.min(this.wd, this.wt + dt); const t = smooth(0, 1, this.wt / this.wd);
      for (const k in this.w) { const q = k as keyof WeatherState; this.w[q] = lerp(this.from[q], this.to[q], t); }
      this.lutDue = Math.min(this.lutDue, 0.25);
    }
    const w = this.w;
    this.rain = w.rain; this.wind = w.wind; this.wet = this.first ? w.wet : clamp(this.wet + clamp(w.wet - this.wet, -dt / 70, dt / 14), 0, 1);
    this.aim();
    this.envDue -= dt; this.lutDue -= dt;
    const moved = this.lastSun.angleTo(this.sunDir) > 0.004;
    if (this.first || this.dirty || (moved && this.lutDue <= 0) || (this.wt < this.wd && this.lutDue <= 0)) { this.relight(this.first || this.dirty); this.lutDue = 0.5; }
    this.dive(cam);
    this.storm(dt);

    const s = this.sun;
    s.aim(this.lightDir);
    if (s.castShadow) { s.shadow.fit(cam); s.shadow.autoUpdate = this.crypt < 0.5 && s.intensity > 0.001; }
    this.sky.dome.visible = this.crypt < 0.5;
    if (this.crypt < 0.5) this.sky.updateClouds(this.first || this.dirty);
    this.first = false; this.dirty = false;
    this.info.hour = this.hour; this.info.night = this.night; this.info.rain = this.crypt ? 0 : this.rain; this.info.wind = this.wind;
  }

  private wetEye = false;
  /** Below the surface of the mere the view closes in: green light from above, black water below. */
  private dive(cam: PerspectiveCamera): void {
    const under = !this.crypt && cam.position.y < -0.06; if (under !== this.wetEye) { this.wetEye = under; if (!under) { this.relight(false); return; } } if (!under) return;
    const a = this.sky.ambient, k = Math.exp(cam.position.y * 0.16); WFX.uWfxFogA.value.set(0.085, 0, 0, 0.4); WFX.uWfxFogB.value.x = 0; WFX.uWfxFogSky.value.w = 0; WFX.uWfxFogSun.value.setRGB(0, 0, 0); WFX.uWfxFogAdd.value.setRGB((0.10 * a.r + 0.001) * k, (0.42 * a.g + 0.004) * k, (0.40 * a.b + 0.005) * k);
  }

  private storm(dt: number): void {
    this.boltT += dt;
    if (this.w.storm > 0.5 && !this.crypt) { this.boltIn -= dt; if (this.boltIn < 0) { this.boltIn = 5 + 9 * Math.abs(Math.sin(this.boltT * 77)); this.boltT = 0; } }
    const t = this.boltT;
    this.flash = t < 0.7 ? (t < 0.09 ? 1 : t < 0.16 ? 0.25 : t < 0.27 ? 0.85 : 0.85 * Math.exp(-(t - 0.27) * 9)) : 0;
    this.sky.flash = this.flash;
    this.scene.environmentIntensity = this.crypt ? 0 : this.fill + this.flash * 5;
  }

  private fill = 1;
  private relight(now: boolean): void {
    const h = this.hour, w = this.w; let i = 0; while (i < KEYS.length - 2 && KEYS[i + 1].h <= h) i++;
    const A = KEYS[i], B = KEYS[i + 1], t = sat((h - A.h) / (B.h - A.h)), tt = t * t * (3 - 2 * t);
    const k = (f: 'gain' | 'sun' | 'sat' | 'fog' | 'fall' | 'mist' | 'mistFall' | 'fogSky' | 'fogSun' | 'haze') => lerp(A[f], B[f], tt);
    const k3 = (f: 'tint' | 'sunTint' | 'glow' | 'glow2', out: Color) => out.setRGB(lerp(A[f][0], B[f][0], tt), lerp(A[f][1], B[f][1], tt), lerp(A[f][2], B[f][2], tt));
    this.lastSun.copy(this.sunDir);
    const el = Math.asin(this.sunDir.y), mel = Math.asin(this.moonDir.y), day = smooth(-0.16, 0.05, el), gain = k('gain');
    this.night = 1 - smooth(-0.13, 0.06, el); this.fill = 1.30 + 0.50 * (1 - smooth(0.08, 0.55, el)) * day + 1.0 * this.night; // low sun: the open sky fills the shadows
    const s = this.st, E = 7.4 * gain;
    k3('tint', s.tint); k3('glow', s.glow).multiplyScalar(1 - w.over); k3('glow2', s.glow2).multiplyScalar(1 - w.over); s.sat = k('sat') * (1 - 0.35 * w.over); s.haze = k('haze') * (1 + w.over);
    s.sunE.setRGB(E, E, E); s.moonE.setRGB(0.045, 0.06, 0.095).multiplyScalar(gain * smooth(-0.05, 0.2, mel) * this.night);
    const n = smooth(0.02, -0.22, el) * gain;
    s.night.setRGB(0.012, 0.020, 0.044).multiplyScalar(n);
    // light on the ground: extinction by elevation, warm near the horizon
    const air = 1 / (Math.max(0, Math.sin(el)) + 0.15 * Math.pow(Math.max(3.9 + (el * 180) / Math.PI, 0.3), -1.253) + 0.012);
    const sunC = new Color(Math.exp(-0.062 * air), Math.exp(-0.118 * air), Math.exp(-0.245 * air)).multiplyScalar(E * k('sun') * smooth(-0.045, 0.06, el));
    const tint = k3('sunTint', new Color()); sunC.multiply(tint);
    const moonC = new Color(0.50, 0.66, 1.0).multiplyScalar(1.45 * gain * smooth(0.02, 0.25, mel) * smooth(0.0, -0.14, el));
    const useMoon = el < -0.03;
    const L = (useMoon ? moonC : sunC).clone().multiplyScalar(useMoon ? lerp(w.sun, 1, 0.45) : w.sun);
    this.lightDir.copy(useMoon ? this.moonDir : this.sunDir);
    if (this.lightDir.y < 0.035) { this.lightDir.y = 0.035; this.lightDir.normalize(); }
    const over = w.over, od = day * 0.40 * w.dark * gain + 0.045 * w.dark * (1 - day);
    s.overcast.set(od * 0.86, od * 0.95, od * 1.08, over);
    s.coverage = w.cov; s.cloudDensity = w.dens; s.stars = this.night * this.night * (1 - over) * 1.2;
    s.sunDisk.copy(sunC).multiplyScalar(9 * (1 - over)); s.moonDisk.setRGB(1.1, 1.12, 1.18).multiplyScalar(this.night * (1 - over) * 1.4);
    s.cloudDir.copy(this.lightDir); s.cloudSun.copy(useMoon ? moonC.multiplyScalar(0.5) : sunC).multiplyScalar(lerp(1, 0.25, over) * lerp(1, 0.58, smooth(0.1, 0.45, el)));
    if (!useMoon && el < 0.05) s.cloudSun.add(new Color(1.0, 0.46, 0.26).multiplyScalar(0.55 * gain * smooth(-0.05, 0.03, el)));
    this.sun.color.copy(L); const mx = Math.max(L.r, L.g, L.b, 1e-5); this.sun.color.multiplyScalar(1 / mx); this.sun.intensity = this.crypt ? 0 : mx;
    WFX.uWfxCloud.value.z = w.cov; WFX.uWfxCloud.value.w = (useMoon ? 0.45 : 0.72) * (1 - over);
    // ground bounce seen by the environment map
    if (now) this.sky.set(s);
    const amb = this.sky.ambient;
    const Ey = Math.max(0, this.lightDir.y);
    s.ground.setRGB((amb.r * 3.0 + L.r * Ey) * 0.115 / 3.14 * 1.1, (amb.g * 3.0 + L.g * Ey) * 0.125 / 3.14 * 1.1, (amb.b * 3.0 + L.b * Ey) * 0.075 / 3.14 * 1.1);
    this.sky.set(s, now);
    this.info.sunColor.copy(L); this.info.sunVisible = smooth(0.0, 0.05, this.lightDir.y) * (1 - over) * (useMoon ? 0.6 : 1); this.info.ambient.copy(this.sky.ambient);

    const f = WFX.uWfxFogA.value, m = WFX.uWfxFogB.value, dens = k('fog') * 1e-3 * w.fog;
    if (this.crypt) {
      f.set(0.0075, 0.0, -300, 2); m.set(0.005, 0.35, -319, 0.8);
      WFX.uWfxFogSky.value.set(0, 0, 0, 0); WFX.uWfxFogAdd.value.setRGB(0.010, 0.026, 0.030); WFX.uWfxFogSun.value.setRGB(0, 0, 0);
      WFX.uWfxAmbient.value.set(0.225, 0.320, 0.340, 1);
    } else {
      f.set(dens, k('fall') * (1 - 0.55 * smooth(1, 14, w.fog)), 0, 18);
      const du = smooth(0.42, 0.12, el) * day * (1 - 0.6 * over); const nu = this.night * lerp(0.55, 1, w.dark); WFX.uWfxAmbient.value.set(0.30 * du + 0.135 * nu, 0.44 * du + 0.215 * nu, 0.74 * du + 0.340 * nu, 1);
      m.set(k('mist') * 1e-3 * w.mist, k('mistFall'), 0.4, 0.75);
      WFX.uWfxFogSky.value.set(1, 1, 1, k('fogSky')); WFX.uWfxFogAdd.value.setRGB(0.0060 * nu, 0.0115 * nu, 0.0210 * nu);
      WFX.uWfxFogSun.value.copy(L).multiplyScalar(k('fogSun') * 0.55);
    }
    WFX.uWfxSunDir.value.copy(this.lightDir);
    WFX.uWfx.value.y = this.crypt; WFX.uWfx.value.z = this.night; WFX.uWfx.value.w = this.wet;
    this.info.fogDensity = f.x;
    (this.scene.fog as FogExp2).color.copy(this.sky.horizon);
    this.lampOn = Math.max(smooth(0.34, 0.12, el), 0.75 * smooth(0.6, 0.95, over) * smooth(0.6, 0.4, w.dark + 0.1));
    if (this.crypt) this.lampOn = 1;
    this.mShadow.uniforms.uDir.value.copy(this.lightDir); runPass(this.r, this.mShadow, this.worldMap);
    if (now || this.envDue <= 0) {
      if (now) this.sky.updateClouds(true);
      this.scene.environment = this.sky.environment(); this.envDue = this.q.level === 'low' ? 6 : 2.5;
    }
  }
}
