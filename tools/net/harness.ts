/** Rooms without a browser: pages are played by plain objects, the road is a list in memory, and time is a number. */
import type { CharacterProfile, ClassId, LText } from '../../src/core/contracts';
import type { UiPlayer, UiState } from '../../src/core/ui-contracts';
import { LocalHost, type SimLink } from '../../src/game/client/link';
import type { NetContext } from '../../src/game/net-api';
import { newProgress } from '../../src/game/sim/progress';
import { Sim } from '../../src/game/sim/sim';
import type { Progress, SimEvent } from '../../src/game/sim/types';
import { MV } from '../../src/game/sim/types';
import { Net } from '../../src/net';
import { LocalTransport, type Bus } from '../../src/net/local';
import { FlatEnv } from '../game/flat';

export const clock = { t: 100 };
type Any = Record<string, unknown>;
/** All channels of all pages; a page that is `deaf` loses everything, as if the cable were out. */
export class Hub {
  private all: { name: string; owner: string; bus: Bus }[] = []; readonly deaf = new Set<string>(); letters = 0; tamper: ((owner: string, m: Any) => Any | null) | null = null;
  make(owner: string): (name: string) => Bus {
    return (name) => {
      const hub = this, me = { name, owner, bus: null as unknown as Bus };
      me.bus = { onmessage: null, close() { hub.all = hub.all.filter((q) => q !== me); }, postMessage(m) { if (hub.deaf.has(owner)) return; const x = hub.tamper ? hub.tamper(owner, m as Any) : (m as Any); if (!x) return; hub.letters++; for (const q of [...hub.all]) if (q !== me && q.name === name && !hub.deaf.has(q.owner)) setImmediate(() => q.bus.onmessage?.({ data: x } as MessageEvent)); } };
      this.all.push(me); return me.bus;
    };
  }
}
export class Page {
  room: Partial<UiState['room']> = {}; party: UiPlayer[] = []; screens: string[] = ['title']; toasts: string[] = []; chats: string[] = []; reasons: string[] = []; events: SimEvent[] = []; screen = 'title';
  live: { d: { link: SimLink }; frames: number; background(dt: number): void } | null = null; readonly net: Net; prog: Progress; x = 0; z = 0; loadFor = 0; still = false; saved = 0; private warp = 0;
  readonly profile: CharacterProfile;
  constructor(readonly hub: Hub, readonly name: string, readonly classId: ClassId = 'warrior') {
    this.profile = { id: 'same', name, classId, appearance: { race: 'human', body: 'm', skin: 0, face: 0, hair: 0, hairColor: 0, beard: 0, eyes: 0, dye: 0 } }; this.prog = newProgress(classId); const page = this;
    const ctx = {
      get screen() { return page.screen; },
      ui: { patch(p: Any) { if (p.room) Object.assign(page.room, p.room); if (p.party) page.party = p.party as UiPlayer[]; }, toast(t: { text: LText }) { page.toasts.push(t.text.hu); }, chat(f: string, t: string) { page.chats.push(`${f}: ${t}`); }, floatText() {}, subtitle() {}, previewRect: () => null, wantsCursor: () => false },
      self: () => ({ profile: page.profile, prog: page.prog }), session: () => page.live, navigate(s: string) { page.screen = s; page.screens.push(s); },
      async startHost(id: string) { const sim = new Sim(new FlatEnv(), 7); sim.spawning = false; const link = new LocalHost(sim, id); link.send({ t: 'join', id, profile: page.profile, prog: page.prog, host: true }); await page.enter(link); return link; },
      async startGuest(link: SimLink) { await page.enter(link); },
      async endSession(reason?: LText) { if (reason) page.reasons.push(reason.hu); if (!page.live) return; const p = page.live.d.link.state.players[page.live.d.link.id]; if (p) { page.prog = structuredClone(p.prog); page.saved++; } await tick(); page.live = null; page.screen = 'title'; page.party = []; },
    } as unknown as NetContext;
    this.net = new Net(ctx, () => new LocalTransport(null, hub.make(name)), () => clock.t);
  }
  private async enter(link: SimLink): Promise<void> { for (let i = 0; i < this.loadFor; i++) await tick(); if (this.live) { this.live = null; } const p = link.state.players[link.id]!; this.x = p.x; this.z = p.z; const page = this; this.live = { d: { link }, frames: 0, background(dt) { link.update(dt); page.read(); } }; this.screen = 'game'; }
  read(): void { const l = this.live!.d.link; for (const e of l.poll()) { this.events.push(e); if (e.t === 'teleport') { this.x = e.x; this.z = e.z; } } }
  get link(): SimLink { return this.live!.d.link; }
  get me() { return this.link.state.players[this.link.id]!; }
  get sim(): Sim { return (this.link as LocalHost).sim; }
  /** One frame, the way `Game.frame` does it. */
  frame(dt: number): void { this.net.update(dt); if (!this.live || this.screen !== 'game') return; const l = this.link; this.live.frames++; l.update(dt); this.read(); const y = l.state.players[l.id]?.y ?? 0; if (!this.still) l.send({ t: 'move', id: l.id, x: this.x, y, z: this.z, yaw: 0, pitch: 0, vx: 0, vy: 0, vz: 0, mv: MV.grounded }); }
}
export const tick = (): Promise<void> => new Promise((ok) => setImmediate(ok));
/** Lets the given pages live for some seconds. */
export async function run(pages: Page[], seconds: number, each?: (i: number) => void): Promise<void> { for (let i = 0; i < seconds * 30; i++) { clock.t += 1 / 30; for (const p of pages) p.frame(1 / 30); each?.(i); await tick(); } }
export const sleep = (ms: number): Promise<void> => new Promise((ok) => setTimeout(ok, ms));
export async function until(what: () => unknown, pages: Page[] = [], ms = 4000): Promise<void> { const t = Date.now(); while (!what()) { if (Date.now() - t > ms) throw new Error(`waited in vain for ${what}`); for (const p of pages) p.frame(1 / 30); clock.t += 1 / 30; await sleep(2); } }
