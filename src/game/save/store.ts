/** Saved characters. IndexedDB when the browser allows it, localStorage otherwise. One record per character. */
import type { CharacterProfile, Weather } from '../../core/contracts';
import type { Progress, SimState } from '../sim/types';

export const SAVE_VERSION = 1;
export interface SaveFile {
  v: number; id: string; profile: CharacterProfile; prog: Progress;
  pos: { x: number; y: number; z: number; yaw: number; inside: boolean } | null;
  hours: number; weather: Weather; props: SimState['props']; played: number; updated: number;
}
interface Backend { all(): Promise<unknown[]>; put(s: SaveFile): Promise<void>; del(id: string): Promise<void> }

const KEY = 'eldermere.save.';
const local: Backend = {
  async all() { const out: unknown[] = []; for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i)!; if (k.startsWith(KEY)) try { out.push(JSON.parse(localStorage.getItem(k)!)); } catch { /* a broken record is skipped */ } } return out; },
  async put(s) { localStorage.setItem(KEY + s.id, JSON.stringify(s)); },
  async del(id) { localStorage.removeItem(KEY + id); },
};
function indexed(): Promise<Backend> {
  return new Promise((ok, no) => {
    const r = indexedDB.open('eldermere', 1), t = setTimeout(() => no(new Error('timeout')), 3000);
    r.onupgradeneeded = () => { r.result.createObjectStore('characters', { keyPath: 'id' }); };
    r.onerror = () => { clearTimeout(t); no(r.error); };
    r.onsuccess = () => {
      clearTimeout(t); const db = r.result;
      const run = <T>(mode: IDBTransactionMode, f: (s: IDBObjectStore) => IDBRequest<T>) => new Promise<T>((a, b) => { const tx = db.transaction('characters', mode), q = f(tx.objectStore('characters')); tx.oncomplete = () => a(q.result); tx.onerror = tx.onabort = () => b(tx.error); });
      ok({ all: () => run('readonly', (s) => s.getAll()), put: async (x) => { await run('readwrite', (s) => s.put(x)); }, del: async (id) => { await run('readwrite', (s) => s.delete(id)); } });
    };
  });
}

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
/** Checks a record and lifts older versions to the current one. Null when it cannot be used. */
export function migrate(raw: unknown): SaveFile | null {
  if (!isObj(raw) || typeof raw.v !== 'number' || raw.v > SAVE_VERSION || typeof raw.id !== 'string' || !isObj(raw.profile) || !isObj(raw.prog)) return null;
  const s = structuredClone(raw) as unknown as SaveFile, g = s.prog;
  if (typeof g.level !== 'number' || !Array.isArray(g.items) || !isObj(g.equipped) || !isObj(g.quests)) return null;
  // Fields added later get their defaults, so that small additions never need a new version.
  g.talents ??= {}; g.flags ??= {}; g.places ??= []; g.tracked ??= null; g.staff ??= 'ember'; g.uid ??= 1000; g.kills ??= 0; g.deaths ??= 0; g.points ??= 0;
  s.props ??= {}; s.pos ??= null; s.hours ??= 21; s.weather ??= 'clear'; s.played ??= 0; s.updated ??= 0; s.v = SAVE_VERSION;
  return s;
}

export class SaveStore {
  private back: Promise<Backend>; private queue: Promise<unknown> = Promise.resolve();
  constructor() { this.back = typeof indexedDB === 'undefined' ? Promise.resolve(local) : indexed().catch(() => local); }
  async list(): Promise<SaveFile[]> { const all = await (await this.back).all().catch(() => []); return all.map(migrate).filter((s): s is SaveFile => !!s).sort((a, b) => b.updated - a.updated); }
  /** Writes one after another; a slower older write can never overwrite a newer one. */
  save(s: SaveFile): Promise<void> { const copy = structuredClone(s); const p = this.queue.then(async () => (await this.back).put(copy)); this.queue = p.catch((e) => console.warn('[save]', e)); return p; }
  async remove(id: string): Promise<void> { await this.queue; await (await this.back).del(id); }
}

/** File format of export and import: one or more characters. */
export const exportText = (list: SaveFile[]): string => JSON.stringify({ game: 'eldermere', v: SAVE_VERSION, characters: list });
export function importText(text: string): SaveFile[] {
  if (text.length > 5_000_000) throw new Error('too big');
  const d: unknown = JSON.parse(text);
  if (!isObj(d) || d.game !== 'eldermere' || !Array.isArray(d.characters)) throw new Error('not a save file');
  return d.characters.map(migrate).filter((s): s is SaveFile => !!s);
}

const SETTINGS = 'eldermere.settings';
export function loadSettings<T extends object>(base: T): T {
  try { const raw: unknown = JSON.parse(localStorage.getItem(SETTINGS) ?? 'null'); if (!isObj(raw)) return base; const out = { ...base } as Record<string, unknown>; for (const k in base) if (typeof raw[k] === typeof (base as Record<string, unknown>)[k]) out[k] = isObj(raw[k]) ? { ...(base as Record<string, object>)[k], ...(raw[k] as object) } : raw[k]; return out as T; } catch { return base; }
}
export function storeSettings(s: object): void { try { localStorage.setItem(SETTINGS, JSON.stringify(s)); } catch { /* private window */ } }
