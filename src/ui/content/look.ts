/** Appearance choices of the creator, read from the character manifest once it is there. */
import { signal } from '@preact/signals';
import type { Appearance, BodyType, ClassId, LText, RaceId } from '../../core/contracts';
import { DEFAULT_LOOK, type LookList, type LookOptions } from './identity';

type Lists = Partial<LookOptions>;
const LISTS: LookList[] = ['skins', 'hairColors', 'eyes', 'dyes', 'faces', 'hairs', 'beards'];
export const lookOptions = signal<{ all: Lists; race: Record<string, Lists>; dyes: Record<string, Lists> }>({ all: {}, race: {}, dyes: {} });

/** Dyes belong to the outfit, so to the class; everything else to the race and body. */
export function raceLook(race: RaceId, body: BodyType, cls?: ClassId): LookOptions {
  const o = lookOptions.value, out: LookOptions = { ...DEFAULT_LOOK, names: {} };
  // A list always brings its own names, so a shorter list never shows the names of the one it replaced.
  for (const l of [o.all, o.race[race], o.race[`${race}_${body}`], cls && o.dyes[cls]]) if (l) for (const k of LISTS) if (l[k] !== undefined) { (out as unknown as Record<string, unknown>)[k] = l[k]; out.names[k] = l.names?.[k]; }
  return out;
}
/** Keeps every choice inside its list: the lists differ by race, body and class, and arrive after the first frame. */
export function fitLook(a: Appearance, cls: ClassId): Appearance {
  const o = raceLook(a.race, a.body, cls), n = { ...a, skin: a.skin % o.skins.length, face: a.face % o.faces, hair: a.hair % o.hairs, hairColor: a.hairColor % o.hairColors.length, beard: a.beard % o.beards, eyes: a.eyes % o.eyes.length, dye: a.dye % o.dyes.length };
  return (Object.keys(n) as (keyof Appearance)[]).every(k => n[k] === a[k]) ? a : n;
}

const BASE = import.meta.env.BASE_URL;
const hex = (v: unknown): string | null => (typeof v === 'string' && /^#/.test(v) ? v : typeof v === 'number' ? `#${v.toString(16).padStart(6, '0')}` : v && typeof v === 'object' ? hex((v as { color?: unknown; hex?: unknown; swatch?: unknown }).color ?? (v as { hex?: unknown }).hex ?? (v as { swatch?: unknown }).swatch) : null);
const nameOf = (v: unknown): LText | null => { const n = (v as { name?: Partial<LText> } | null)?.name; return n && typeof n.hu === 'string' && typeof n.en === 'string' ? (n as LText) : null; };
/** Accepts `{ options: { skins: [...] } }`, a flat object, and per race overrides under `races`. */
function read(src: Record<string, unknown>): Lists {
  const out: Lists = {}, names: LookOptions['names'] = {}, colors: [LookList, string[]][] = [['skins', ['skins', 'skin']], ['hairColors', ['hairColors', 'hairColor']], ['eyes', ['eyes', 'eyeColors']], ['dyes', ['dyes', 'dye']]], counts: [LookList, string[]][] = [['faces', ['faces', 'face']], ['hairs', ['hairs', 'hair']], ['beards', ['beards', 'beard']]];
  for (const [k, keys] of colors) for (const n of keys) { const v = src[n]; if (Array.isArray(v) && v.length) { const c = v.map(hex); if (c.every(Boolean)) { (out as Record<string, unknown>)[k] = c; names[k] = v.map(nameOf); } break; } }
  for (const [k, keys] of counts) for (const n of keys) { const v = src[n], c = Array.isArray(v) ? v.length : typeof v === 'number' ? v : 0; if (c > 0) { (out as Record<string, unknown>)[k] = c; if (Array.isArray(v)) names[k] = v.map(nameOf); break; } }
  return { ...out, names };
}
export async function loadLook(): Promise<void> {
  try {
    const r = await fetch(`${BASE}assets/characters/manifest.json`); if (!r.ok || !/json/.test(r.headers.get('content-type') ?? '')) return;
    const m = (await r.json()) as Record<string, unknown>, top = ((m.appearance ?? m.options ?? m) as Record<string, unknown>), race: Record<string, Lists> = {};
    const per = (top.races ?? m.races) as Record<string, Record<string, unknown>> | undefined;
    if (per && !Array.isArray(per)) for (const [id, v] of Object.entries(per)) if (v && typeof v === 'object') { race[id] = read((v.appearance ?? v.options ?? v) as Record<string, unknown>); for (const b of ['m', 'f']) if (v[b] && typeof v[b] === 'object') race[`${id}_${b}`] = read(v[b] as Record<string, unknown>); }
    const dyes: Record<string, Lists> = {};
    for (const [id, v] of Object.entries((top.classDyes ?? {}) as Record<string, unknown>)) if (Array.isArray(v)) { const c = v.map(d => hex(Array.isArray(d) ? d[0] : d)); if (c.length && c.every(Boolean)) dyes[id] = { dyes: c as string[], names: { dyes: v.map(nameOf) } }; }
    lookOptions.value = { all: read(top), race, dyes };
  } catch { /* the defaults stay */ }
}
