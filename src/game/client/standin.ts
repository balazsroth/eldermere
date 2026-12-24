/**
 * Bodies for creatures whose model is missing or failed to load, so that a fight never happens against nothing.
 * People borrow the outfit of a class; beasts are put together from simple parts and moved by a few sines.
 */
import { CapsuleGeometry, ConeGeometry, DodecahedronGeometry, Group, Mesh, MeshStandardMaterial, Object3D, SphereGeometry, Vector3, type BufferGeometry } from 'three';
import type { AnimName, Appearance, CharacterFactory, CharacterView, ClassId, LocomotionState, MonsterId, PlayOpts } from '../../core/contracts';

const HUMAN: Partial<Record<MonsterId, { cls: ClassId; look: Partial<Appearance>; height: number }>> = {
  bandit: { cls: 'rogue', look: { dye: 1, beard: 2, hair: 1 }, height: 1.8 }, banditArcher: { cls: 'ranger', look: { dye: 2, body: 'f', hair: 2 }, height: 1.75 },
  drowned: { cls: 'cleric', look: { dye: 2, skin: 0, hair: 0 }, height: 1.75 }, drownedKnight: { cls: 'warrior', look: { dye: 2, beard: 3 }, height: 1.95 }, drownedKing: { cls: 'warrior', look: { dye: 1, beard: 3, hair: 2 }, height: 2.9 },
};
const SIZE: Partial<Record<MonsterId, number>> = { wolf: 0.95, direwolf: 1.45, spider: 0.8, golem: 3.2, wraith: 1.9 };

class Beast implements CharacterView {
  readonly root = new Group(); readonly height: number;
  private mat: MeshStandardMaterial; private eye: MeshStandardMaterial; private body = new Group(); private legs: { g: Group; phase: number; side: number }[] = []; private head = new Group(); private t = Math.random() * 9; private loco: LocomotionState = { forward: 0, right: 0, vertical: 0, grounded: true, swimming: false, crouching: false, combat: false };
  private act: { name: AnimName; t: number; d: number; loop: boolean; done: () => void } | null = null; private geo: BufferGeometry[] = []; private low = 0;
  constructor(private kind: 'wolf' | 'spider' | 'golem' | 'wraith', height: number) {
    this.height = height; const k = height / (kind === 'wolf' ? 0.95 : kind === 'spider' ? 0.8 : kind === 'golem' ? 3.2 : 1.9);
    this.mat = new MeshStandardMaterial({ color: { wolf: 0x4a453f, spider: 0x2a2420, golem: 0x6b6a64, wraith: 0x20303a }[kind], roughness: 0.92, transparent: kind === 'wraith', opacity: kind === 'wraith' ? 0.72 : 1 });
    this.eye = new MeshStandardMaterial({ color: 0x111111, emissive: { wolf: 0xffc24a, spider: 0xff3a1a, golem: 0x6fd8ff, wraith: 0x8fe8ff }[kind], emissiveIntensity: 2.5 });
    const add = (g: BufferGeometry, p: Object3D, x: number, y: number, z: number, rx = 0, rz = 0, sx = 1, sy = 1, sz = 1, m = this.mat) => { const q = new Mesh(g, m); q.position.set(x, y, z); q.rotation.set(rx, 0, rz); q.scale.set(sx, sy, sz); q.castShadow = true; q.receiveShadow = true; p.add(q); this.geo.push(g); return q; };
    const leg = (x: number, y: number, z: number, side: number, phase: number, build: (g: Group) => void) => { const g = new Group(); g.position.set(x, y, z); build(g); this.body.add(g); this.legs.push({ g, phase, side }); };
    if (kind === 'wolf') {
      add(new CapsuleGeometry(0.17, 0.5, 6, 14), this.body, 0, 0.66, -0.12, Math.PI / 2, 0, 1, 1, 1.05); add(new SphereGeometry(0.22, 14, 12), this.body, 0, 0.7, 0.2, 0, 0, 0.95, 1.12, 1.05); add(new CapsuleGeometry(0.05, 0.36, 4, 8), this.body, 0, 0.62, -0.62, 0.9);
      this.head.position.set(0, 0.84, 0.42); this.body.add(this.head); add(new SphereGeometry(0.125, 12, 10), this.head, 0, 0.02, 0.05, 0, 0, 1, 0.95, 1.1); add(new CapsuleGeometry(0.052, 0.14, 4, 10), this.head, 0, -0.03, 0.2, Math.PI / 2); add(new CapsuleGeometry(0.11, 0.18, 4, 10), this.head, 0, -0.08, -0.13, 0.9);
      for (const s of [-1, 1]) { add(new ConeGeometry(0.045, 0.12, 6), this.head, s * 0.075, 0.15, 0, -0.15, s * -0.15); add(new SphereGeometry(0.016, 8, 6), this.head, s * 0.06, 0.05, 0.15, 0, 0, 1, 1, 1, this.eye); }
      for (const [x, z, f] of [[-0.11, 0.24, 0], [0.11, 0.24, Math.PI], [-0.11, -0.4, Math.PI * 0.8], [0.11, -0.4, Math.PI * 1.8]] as const) leg(x, 0.6, z, Math.sign(x), f, (g) => { add(new CapsuleGeometry(0.052, 0.2, 4, 8), g, 0, -0.14, 0, 0.12); add(new CapsuleGeometry(0.032, 0.24, 4, 8), g, 0, -0.4, 0.015, -0.1); add(new SphereGeometry(0.045, 8, 6), g, 0, -0.56, 0.05, 0, 0, 0.9, 0.6, 1.4); });
    } else if (kind === 'spider') {
      add(new SphereGeometry(0.34, 16, 12), this.body, 0, 0.5, -0.42, 0.2, 0, 0.95, 0.85, 1.25); add(new SphereGeometry(0.2, 14, 10), this.body, 0, 0.42, 0.05, 0, 0, 1, 0.7, 1.15); this.head.position.set(0, 0.4, 0.25); this.body.add(this.head); add(new SphereGeometry(0.1, 10, 8), this.head, 0, 0, 0);
      for (const s of [-1, 1]) { add(new ConeGeometry(0.03, 0.16, 6), this.head, s * 0.05, -0.1, 0.06, Math.PI); for (const e of [0.02, 0.05]) add(new SphereGeometry(0.016, 6, 6), this.head, s * e, 0.03 + e, 0.09, 0, 0, 1, 1, 1, this.eye); for (let i = 0; i < 4; i++) leg(s * 0.14, 0.42, 0.16 - i * 0.11, s, i * 1.7 + (s > 0 ? Math.PI : 0), (g) => { g.rotation.y = s * (0.75 - i * 0.5); add(new CapsuleGeometry(0.028, 0.46, 4, 6), g, s * 0.22, 0.13, 0, 0, s * -1.0); add(new CapsuleGeometry(0.018, 0.62, 4, 6), g, s * 0.58, -0.09, 0, 0, s * 0.42); }); }
    } else if (kind === 'golem') {
      const r = (s: number) => new DodecahedronGeometry(s, 0); add(r(0.75), this.body, 0, 2.05, 0, 0.3, 0.2, 1.15, 1, 0.8); add(r(0.5), this.body, 0, 1.35, 0, 0, 0.5, 1.1, 0.8, 0.85); this.head.position.set(0, 2.85, 0.15); this.body.add(this.head); add(r(0.3), this.head, 0, 0, 0); for (const s of [-1, 1]) add(new SphereGeometry(0.045, 8, 6), this.head, s * 0.11, 0.03, 0.25, 0, 0, 1, 1, 1, this.eye); add(new SphereGeometry(0.16, 10, 8), this.body, 0, 2.1, -0.6, 0, 0, 1, 1, 0.5, this.eye);
      for (const s of [-1, 1]) { leg(s * 0.95, 2.35, 0, s, s > 0 ? 0 : Math.PI, (g) => { add(r(0.36), g, 0, -0.1, 0); add(r(0.3), g, s * 0.1, -0.75, 0.05, 0.4, 0, 0.9, 1.3, 0.9); add(r(0.38), g, s * 0.08, -1.45, 0.15); }); leg(s * 0.4, 1.05, 0, s, s > 0 ? Math.PI : 0, (g) => { add(r(0.3), g, 0, -0.25, 0, 0, 0, 1, 1.3, 1); add(r(0.32), g, 0, -0.8, 0.08, 0.5, 0, 1.05, 0.75, 1.3); }); }
    } else { add(new ConeGeometry(0.42, 1.5, 12, 1, true), this.body, 0, 0.85, 0, 0, 0, 1, 1, 0.7); add(new CapsuleGeometry(0.2, 0.3, 5, 12), this.body, 0, 1.4, 0, 0, 0, 1.3, 1, 0.8); this.head.position.set(0, 1.76, 0.04); this.body.add(this.head); add(new SphereGeometry(0.15, 14, 12), this.head, 0, 0, 0, 0, 0, 0.9, 1.15, 1); for (const s of [-1, 1]) { add(new SphereGeometry(0.022, 8, 6), this.head, s * 0.055, 0.02, 0.13, 0, 0, 1, 1, 1, this.eye); leg(s * 0.28, 1.5, 0, s, s, (g) => { add(new CapsuleGeometry(0.045, 0.62, 4, 8), g, s * 0.05, -0.3, 0.1, -0.35); }); } }
    this.body.scale.setScalar(k); this.root.add(this.body);
  }
  setLocomotion(s: LocomotionState): void { this.loco = s; }
  play(name: AnimName, o: PlayOpts = {}): Promise<void> { this.act?.done(); return new Promise((done) => { this.act = { name, t: 0, d: o.duration ?? (name === 'death' ? 1.1 : 0.7), loop: !!o.loop, done }; }); }
  stopAction(): void { this.act?.done(); this.act = null; }
  isPlaying(n?: AnimName): boolean { return !!this.act && (!n || this.act.name === n); }
  setWeapon(): void { /* beasts carry nothing */ } setWeaponDrawn(): void { /* nothing to draw */ }
  socket(): Object3D { return this.head; }
  weaponTip(out: Vector3): Vector3 { return this.head.getWorldPosition(out); }
  lookAt(): void { /* the body turns instead */ }
  setEffect(k: 'flash' | 'dissolve' | 'stealth' | 'frozen' | 'burning', a: number): void {
    const m = this.mat; if (k === 'flash') { m.emissive.setHex(0xffffff); m.emissiveIntensity = a * 0.8; } else if (k === 'frozen') { m.emissive.setHex(0x4a9fd0); m.emissiveIntensity = a * 0.5; } else if (k === 'burning') { m.emissive.setHex(0xff5a1a); m.emissiveIntensity = a * 0.35; }
    else { m.transparent = a > 0 || this.kind === 'wraith'; m.opacity = (this.kind === 'wraith' ? 0.72 : 1) * (1 - a * (k === 'stealth' ? 0.8 : 1)); }
  }
  update(dt: number): void {
    const v = Math.hypot(this.loco.forward, this.loco.right), run = Math.min(1, v / 5); this.t += dt * (v > 0.1 ? 2.2 + v * 1.5 : 1.4); const a = this.act; let k = 0;
    if (a) { a.t += dt; k = Math.min(1, a.t / a.d); if (k >= 1) { if (a.loop) a.t = 0; else if (a.name !== 'death') { this.act = null; a.done(); } } }
    const blow = a && a.name !== 'death' && a.name !== 'hit' ? (k < 0.45 ? -Math.sin((k / 0.45) * 1.57) * 0.5 : Math.sin(((k - 0.45) / 0.55) * 3.14)) : 0, hurt = a?.name === 'hit' || a?.name === 'stagger' ? Math.sin(k * 3.14) : 0;
    this.low += ((a?.name === 'death' ? 1 : 0) - this.low) * Math.min(1, dt * 5);
    for (const l of this.legs) { const w = Math.sin(this.t * 2 + l.phase) * (v > 0.1 ? 0.35 + run * 0.4 : 0.03); if (this.kind === 'spider') { l.g.rotation.z = l.side * (Math.max(0, w) * 0.5 - this.low * 0.9); } else l.g.rotation.x = w - blow * (this.kind === 'wolf' ? 0.35 : 1.1); }
    const b = this.body; b.position.y = this.kind === 'wraith' ? 0.12 + Math.sin(this.t) * 0.06 : Math.abs(Math.sin(this.t * 2)) * 0.04 * run + Math.sin(this.t * 0.8) * 0.006; b.position.z = blow * (this.kind === 'golem' ? 0.25 : 0.4); b.rotation.x = -hurt * 0.25 + (this.kind === 'wolf' ? -blow * 0.18 : blow * 0.14); b.rotation.z = this.low * (this.kind === 'spider' ? 0 : 1.45); b.position.y += this.low * (this.kind === 'wolf' ? 0.12 : this.kind === 'golem' ? 0.5 : 0) * b.scale.x; this.head.rotation.x = Math.sin(this.t * 0.7) * 0.06 - blow * 0.35;
  }
  dispose(): void { this.act?.done(); for (const g of this.geo) g.dispose(); this.mat.dispose(); this.eye.dispose(); }
}

/** The same factory, but a missing monster gets a stand-in instead of an error. Reports each one once. */
export function withStandIns(f: CharacterFactory): CharacterFactory {
  const told = new Set<string>();
  const base: Appearance = { race: 'human', body: 'm', skin: 1, face: 1, hair: 1, hairColor: 1, beard: 0, eyes: 1, dye: 0 };
  return {
    preload: (p) => f.preload(p), createPlayer: (a, c) => f.createPlayer(a, c), createNpc: (l) => f.createNpc(l),
    async createMonster(id) {
      try { return await f.createMonster(id); } catch (e) {
        if (!told.has(id)) { told.add(id); console.warn(`[characters] stand-in for ${id}:`, e instanceof Error ? e.message : e); }
        const h = HUMAN[id]; if (!h) return new Beast(id === 'spider' || id === 'golem' || id === 'wraith' ? id : 'wolf', SIZE[id] ?? 1);
        const v = await f.createPlayer({ ...base, ...h.look }, h.cls), k = h.height / v.height; if (Math.abs(k - 1) > 0.04) v.root.scale.multiplyScalar(k); return v;
      }
    },
  };
}
