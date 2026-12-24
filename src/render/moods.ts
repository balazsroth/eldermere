/** Colour grades. Values are multipliers and tints applied around the tone mapper; `neutral` changes nothing. */
export interface Grade {
  /** Exposure multiplier. */ exposure: number;
  /** White balance, linear RGB gain before tone mapping. */ balance: [number, number, number];
  /** Contrast around mid grey, 1 = none. */ contrast: number;
  saturation: number;
  /** Additive tint of the shadows, display space, about -0.03..0.03. */ shadows: [number, number, number];
  /** Multiplicative tint of the highlights. */ highlights: [number, number, number];
  vignette: number;
  bloom: number;
}

export type MoodName =
  | 'neutral' | 'day' | 'golden' | 'night' | 'overcast' | 'village' | 'forest' | 'ruins' | 'crypt'
  | 'combat' | 'boss' | 'menu' | 'studio' | 'arena' | 'death';

export const MOODS: Record<MoodName, Grade> = {
  neutral: { exposure: 1, balance: [1, 1, 1], contrast: 1, saturation: 1, shadows: [0, 0, 0], highlights: [1, 1, 1], vignette: 0.22, bloom: 1 },
  day: { exposure: 1, balance: [1.01, 1, 0.99], contrast: 1.03, saturation: 1.05, shadows: [-0.005, 0.0, 0.01], highlights: [1.02, 1, 0.97], vignette: 0.24, bloom: 0.9 },
  golden: { exposure: 1.02, balance: [1.04, 1, 0.95], contrast: 1.04, saturation: 1.06, shadows: [-0.004, 0.002, 0.016], highlights: [1.04, 0.995, 0.92], vignette: 0.3, bloom: 1.15 },
  night: { exposure: 1.05, balance: [0.94, 0.99, 1.08], contrast: 1.03, saturation: 0.94, shadows: [-0.003, 0.003, 0.015], highlights: [1.0, 1, 0.98], vignette: 0.36, bloom: 1.2 },
  overcast: { exposure: 1.02, balance: [0.98, 1, 1.02], contrast: 1.02, saturation: 0.92, shadows: [-0.002, 0.004, 0.008], highlights: [0.99, 1, 1], vignette: 0.28, bloom: 1 },
  village: { exposure: 1.03, balance: [1.04, 1, 0.95], contrast: 1.03, saturation: 1.06, shadows: [0.002, 0.001, 0.01], highlights: [1.04, 1, 0.94], vignette: 0.28, bloom: 1.05 },
  forest: { exposure: 0.98, balance: [0.98, 1.02, 0.97], contrast: 1.05, saturation: 0.97, shadows: [-0.006, 0.005, 0.009], highlights: [1.02, 1.01, 0.93], vignette: 0.36, bloom: 1.1 },
  ruins: { exposure: 1, balance: [0.98, 1, 1.03], contrast: 1.05, saturation: 0.95, shadows: [-0.004, 0.002, 0.014], highlights: [1.02, 1, 0.95], vignette: 0.32, bloom: 1.05 },
  crypt: { exposure: 1.02, balance: [0.94, 1.02, 1.03], contrast: 1.06, saturation: 0.9, shadows: [-0.005, 0.005, 0.01], highlights: [1.03, 1.01, 0.94], vignette: 0.46, bloom: 1.25 },
  combat: { exposure: 1, balance: [1.02, 1, 0.99], contrast: 1.07, saturation: 1.04, shadows: [0.002, -0.002, 0.007], highlights: [1.03, 1, 0.96], vignette: 0.36, bloom: 1.05 },
  boss: { exposure: 0.97, balance: [0.97, 1, 1.03], contrast: 1.1, saturation: 0.96, shadows: [0.002, 0.0, 0.014], highlights: [1.04, 1, 0.95], vignette: 0.46, bloom: 1.2 },
  menu: { exposure: 1, balance: [1.02, 1, 0.98], contrast: 1.05, saturation: 1.02, shadows: [-0.004, 0.002, 0.016], highlights: [1.04, 1, 0.93], vignette: 0.42, bloom: 1.15 },
  studio: { exposure: 1, balance: [1, 1, 1], contrast: 1.03, saturation: 1.02, shadows: [-0.002, 0.001, 0.008], highlights: [1.02, 1, 0.97], vignette: 0.4, bloom: 1 },
  arena: { exposure: 1.02, balance: [1.04, 1, 0.95], contrast: 1.06, saturation: 1.05, shadows: [0, 0, 0.01], highlights: [1.04, 1, 0.94], vignette: 0.32, bloom: 1 },
  death: { exposure: 0.8, balance: [0.98, 1, 1.02], contrast: 1.1, saturation: 0.25, shadows: [0, 0, 0.01], highlights: [1, 1, 1], vignette: 0.7, bloom: 0.8 },
};

export function copyGrade(g: Grade): Grade {
  return { ...g, balance: [...g.balance], shadows: [...g.shadows], highlights: [...g.highlights] };
}

export function approachGrade(out: Grade, target: Grade, k: number): void {
  out.exposure += (target.exposure - out.exposure) * k;
  out.contrast += (target.contrast - out.contrast) * k;
  out.saturation += (target.saturation - out.saturation) * k;
  out.vignette += (target.vignette - out.vignette) * k;
  out.bloom += (target.bloom - out.bloom) * k;
  for (let i = 0; i < 3; i++) {
    out.balance[i] += (target.balance[i] - out.balance[i]) * k;
    out.shadows[i] += (target.shadows[i] - out.shadows[i]) * k;
    out.highlights[i] += (target.highlights[i] - out.highlights[i]) * k;
  }
}
