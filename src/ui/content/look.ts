/** Appearance choices of the creator, read from the character manifest once it is there. */
import { signal } from '@preact/signals';
import type { BodyType, ClassId, RaceId } from '../../core/contracts';
import { DEFAULT_LOOK, type LookOptions } from './identity';

type Lists = Partial<LookOptions>;
export const lookOptions = signal<{ all: Lists; race: Record<string, Lists>; dyes: Record<string, string[]> }>({ all: {}, race: {}, dyes: {} });

/** Dyes belong to the outfit, so to the class; everything else to the race and body. */
export function raceLook(race: RaceId, body: BodyType, cls?: ClassId): LookOptions {
  const o = lookOptions.value;
  return { ...DEFAULT_LOOK, ...o.all, ...(o.race[race] ?? {}), ...(o.race[`${race}_${body}`] ?? {}), ...(cls && o.dyes[cls]?.length ? { dyes: o.dyes[cls] } : {}) };
}

const BASE = import.meta.env.BASE_URL;
const hex = (v: unknown): string | null => (typeof v === 'string' && /^#/.test(v) ? v : typeof v === 'number' ? `#${v.toString(16).padStart(6, '0')}` : v && typeof v === 'object' ? hex((v as { color?: unknown; hex?: unknown; swatch?: unknown }).color ?? (v as { hex?: unknown }).hex ?? (v as { swatch?: unknown }).swatch) : null);
/** Accepts `{ options: { skins: [...] } }`, a flat object, and per race overrides under `races`. */
function read(src: Record<string, unknown>): Lists {
  const out: Lists = {}, colors: [keyof LookOptions, string[]][] = [['skins', ['skins', 'skin']], ['hairColors', ['hairColors', 'hairColor']], ['eyes', ['eyes', 'eyeColors']], ['dyes', ['dyes', 'dye']]], counts: [keyof LookOptions, string[]][] = [['faces', ['faces', 'face']], ['hairs', ['hairs', 'hair']], ['beards', ['beards', 'beard']]];
  for (const [k, names] of colors) for (const n of names) { const v = src[n]; if (Array.isArray(v) && v.length) { const c = v.map(hex); if (c.every(Boolean)) (out as Record<string, unknown>)[k] = c; break; } }
  for (const [k, names] of counts) for (const n of names) { const v = src[n], c = Array.isArray(v) ? v.length : typeof v === 'number' ? v : 0; if (c > 0) { (out as Record<string, unknown>)[k] = c; break; } }
  return out;
}
export async function loadLook(): Promise<void> {
  try {
    const r = await fetch(`${BASE}assets/characters/manifest.json`); if (!r.ok || !/json/.test(r.headers.get('content-type') ?? '')) return;
    const m = (await r.json()) as Record<string, unknown>, top = ((m.appearance ?? m.options ?? m) as Record<string, unknown>), race: Record<string, Lists> = {};
    const per = (top.races ?? m.races) as Record<string, Record<string, unknown>> | undefined;
    if (per && !Array.isArray(per)) for (const [id, v] of Object.entries(per)) if (v && typeof v === 'object') { race[id] = read((v.appearance ?? v.options ?? v) as Record<string, unknown>); for (const b of ['m', 'f']) if (v[b] && typeof v[b] === 'object') race[`${id}_${b}`] = read(v[b] as Record<string, unknown>); }
    const dyes: Record<string, string[]> = {};
    for (const [id, v] of Object.entries((top.classDyes ?? {}) as Record<string, unknown>)) if (Array.isArray(v)) { const c = v.map(d => hex(Array.isArray(d) ? d[0] : d)); if (c.every(Boolean)) dyes[id] = c as string[]; }
    lookOptions.value = { all: read(top), race, dyes };
  } catch { /* the defaults stay */ }
}
