import {
  ClampToEdgeWrapping, DataArrayTexture, DataTexture, DataUtils, HalfFloatType, LinearFilter, LinearMipmapLinearFilter,
  RGBAFormat, RepeatWrapping, UnsignedByteType,
} from 'three';

/** Rows of the colour ramp. Heat (0..1) from a sheet goes in, HDR light comes out. */
export const RAMP = {
  ember: 0, frost: 1, storm: 2, holy: 3, shadow: 4, nature: 5, steel: 6, poison: 7, red: 8, water: 9, mono: 10, arcane: 11,
} as const;
export type RampId = keyof typeof RAMP;

type Stop = [number, number, number, number];
const STOPS: Record<RampId, Stop[]> = {
  ember: [[0, 0, 0, 0], [0.18, 0.1, 0.006, 0.0006], [0.36, 0.95, 0.1, 0.008], [0.55, 2.7, 0.52, 0.04], [0.78, 5.8, 1.9, 0.2], [1, 12, 6.6, 1.7]],
  frost: [[0, 0, 0, 0], [0.2, 0.008, 0.045, 0.11], [0.4, 0.1, 0.42, 0.95], [0.6, 0.55, 1.6, 2.9], [0.8, 2.6, 4.6, 6.4], [1, 9, 12, 14]],
  storm: [[0, 0, 0, 0], [0.2, 0.05, 0.018, 0.2], [0.4, 0.5, 0.22, 1.9], [0.6, 1.7, 1.05, 4.8], [0.8, 5, 4.3, 9.5], [1, 13, 12.5, 17]],
  holy: [[0, 0, 0, 0], [0.2, 0.13, 0.058, 0.006], [0.4, 0.95, 0.5, 0.08], [0.6, 2.7, 1.65, 0.42], [0.8, 6, 4.5, 1.9], [1, 13, 11, 6.8]],
  shadow: [[0, 0, 0, 0], [0.18, 0.045, 0.003, 0.11], [0.38, 0.42, 0.04, 1.0], [0.6, 1.1, 0.16, 2.6], [0.8, 0.9, 1.5, 1.9], [1, 1.9, 7.5, 2.4]],
  nature: [[0, 0, 0, 0], [0.2, 0.012, 0.06, 0.006], [0.4, 0.16, 0.62, 0.05], [0.6, 0.85, 2.1, 0.22], [0.8, 3.2, 5.2, 0.9], [1, 9, 12, 4.5]],
  steel: [[0, 0, 0, 0], [0.2, 0.06, 0.045, 0.035], [0.4, 0.6, 0.42, 0.28], [0.6, 2.4, 1.7, 1.0], [0.8, 6.5, 5, 3.4], [1, 14, 12.5, 10]],
  poison: [[0, 0, 0, 0], [0.2, 0.025, 0.05, 0.003], [0.4, 0.28, 0.52, 0.02], [0.6, 0.95, 1.6, 0.09], [0.8, 2.6, 4, 0.5], [1, 7, 10, 2.4]],
  red: [[0, 0, 0, 0], [0.2, 0.12, 0.004, 0.002], [0.4, 0.95, 0.045, 0.02], [0.6, 3.2, 0.3, 0.12], [0.8, 7, 1.6, 0.7], [1, 13, 6.5, 4]],
  water: [[0, 0, 0, 0], [0.2, 0.01, 0.03, 0.05], [0.4, 0.12, 0.26, 0.36], [0.6, 0.5, 0.85, 1.05], [0.8, 1.7, 2.3, 2.6], [1, 5, 6, 6.6]],
  mono: [[0, 0, 0, 0], [0.2, 0.06, 0.06, 0.06], [0.4, 0.55, 0.55, 0.55], [0.6, 2, 2, 2], [0.8, 5, 5, 5], [1, 12, 12, 12]],
  arcane: [[0, 0, 0, 0], [0.2, 0.012, 0.03, 0.16], [0.4, 0.16, 0.3, 1.5], [0.6, 0.7, 1.35, 4], [0.8, 3, 4.6, 8.6], [1, 11, 12.5, 16]],
};

function buildRamps(): DataTexture {
  const w = 256, h = 16, d = new Uint16Array(w * h * 4);
  for (const [name, row] of Object.entries(RAMP) as [RampId, number][]) {
    const s = STOPS[name];
    for (let x = 0; x < w; x++) {
      const v = x / (w - 1); let i = 0;
      while (i < s.length - 2 && v > s[i + 1][0]) i++;
      const a = s[i], b = s[i + 1], t = (v - a[0]) / (b[0] - a[0]);
      for (let c = 0; c < 3; c++) {
        // Interpolate in a perceptual space so that the ramps have no kinks.
        const p = Math.pow(a[c + 1], 0.45), q = Math.pow(b[c + 1], 0.45);
        d[(row * w + x) * 4 + c] = DataUtils.toHalfFloat(Math.pow(p + (q - p) * t, 1 / 0.45));
      }
      d[(row * w + x) * 4 + 3] = DataUtils.toHalfFloat(1);
    }
  }
  const t = new DataTexture(d, w, h, RGBAFormat, HalfFloatType);
  t.minFilter = t.magFilter = LinearFilter; t.wrapS = t.wrapT = ClampToEdgeWrapping; t.generateMipmaps = false; t.needsUpdate = true;
  t.name = 'vfx.ramps';
  return t;
}

/** Splits a grey image of three stacked planes into RGB (the last plane is also written to alpha). */
async function planes(url: string, size: number, out: Uint8Array, offset: number): Promise<void> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`vfx texture ${url}: ${res.status}`);
  const bmp = await createImageBitmap(await res.blob());
  const c = document.createElement('canvas'); c.width = c.height = size;
  const g = c.getContext('2d', { willReadFrequently: true })!;
  g.imageSmoothingQuality = 'high';
  for (let p = 0; p < 3; p++) {
    g.drawImage(bmp, 0, p * bmp.width, bmp.width, bmp.width, 0, 0, size, size);
    const d = g.getImageData(0, 0, size, size).data;
    for (let i = 0, j = offset + p; i < d.length; i += 4, j += 4) out[j] = d[i];
    if (p === 2) for (let i = 0, j = offset + 3; i < d.length; i += 4, j += 4) out[j] = d[i];
    await new Promise((r) => setTimeout(r)); // keeps the loading screen responsive
  }
  bmp.close();
}

export interface VfxTextures {
  /** Layers: 0 explosion, 1 fire, 2 smoke, 3 sprites. R heat, G shade, A opacity. */
  sheets: DataArrayTexture;
  /** R magic circles, G cracks, B crack glow. */ ground: DataTexture;
  /** R fbm, G ridged, B cells. Tiles. */ noise: DataTexture;
  ramps: DataTexture;
  ready: Promise<void>;
}

const FILES = ['flip_explosion', 'flip_fire', 'flip_smoke', 'sprites'];

export function loadVfxTextures(base: string, size: 1024 | 2048, anisotropy: number): VfxTextures {
  const data = new Uint8Array(size * size * 4 * 4);
  const sheets = new DataArrayTexture(data, size, size, 4);
  sheets.format = RGBAFormat; sheets.type = UnsignedByteType;
  const gData = new Uint8Array(size * size * 4), nData = new Uint8Array(512 * 512 * 4);
  const ground = new DataTexture(gData, size, size), noise = new DataTexture(nData, 512, 512);
  for (const t of [sheets, ground, noise]) {
    t.minFilter = LinearMipmapLinearFilter; t.magFilter = LinearFilter; t.generateMipmaps = true; t.wrapS = t.wrapT = ClampToEdgeWrapping;
  }
  noise.wrapS = noise.wrapT = RepeatWrapping;
  ground.anisotropy = noise.anisotropy = Math.min(4, anisotropy);
  sheets.name = 'vfx.sheets'; ground.name = 'vfx.ground'; noise.name = 'vfx.noise';
  const ready = (async () => {
    await Promise.all([
      ...FILES.map((f, i) => planes(`${base}${f}.webp`, size, data, i * size * size * 4)),
      planes(`${base}ground.webp`, size, gData, 0), planes(`${base}noise.webp`, 512, nData, 0),
    ]);
    sheets.needsUpdate = ground.needsUpdate = noise.needsUpdate = true;
  })();
  return { sheets, ground, noise, ramps: buildRamps(), ready };
}
