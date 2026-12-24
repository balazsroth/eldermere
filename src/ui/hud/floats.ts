/** Floating combat text. A fixed pool of nodes and compositor-only animation: nothing here causes layout after the first frame. */
import { st } from '../store';
type Kind = 'damage' | 'crit' | 'heal' | 'taken' | 'xp' | 'miss';
const POOL = 36, LIFE: Record<Kind, number> = { damage: 850, crit: 1150, heal: 1100, taken: 1000, xp: 1500, miss: 800 };
let nodes: HTMLElement[] = [], at = 0, lane = 0;

export function installFloats(root: HTMLElement): void {
  const box = document.createElement('div'); box.className = 'floats'; box.setAttribute('aria-hidden', 'true');
  nodes = Array.from({ length: POOL }, () => { const n = document.createElement('b'); n.className = 'float num'; box.append(n); return n; });
  root.append(box); at = 0;
}
export function floatText(x: number, y: number, text: string, kind: Kind): void {
  const n = nodes[at]; if (!n || !Number.isFinite(x + y)) return; at = (at + 1) % nodes.length;
  for (const a of n.getAnimations()) a.cancel();
  n.textContent = text; n.className = `float num is-${kind}`;
  lane = (lane + 1) % 5; const side = (lane - 2) * 15, still = st.settings.reducedMotion.peek(), up = kind === 'taken' ? -38 : 58;
  const p = (dx: number, dy: number, s: number) => `translate(${(x + dx).toFixed(1)}px,${(y - dy).toFixed(1)}px) translate(-50%,-50%) scale(${s})`;
  const frames: Keyframe[] = still ? [{ transform: p(side, 0, 1), opacity: 1 }, { transform: p(side, 0, 1), opacity: 1, offset: 0.75 }, { transform: p(side, 0, 1), opacity: 0 }]
    : kind === 'crit' ? [{ transform: p(side, 0, 1.7), opacity: 0 }, { transform: p(side, 6, 0.94), opacity: 1, offset: 0.1 }, { transform: p(side, 9, 1), opacity: 1, offset: 0.16 }, { transform: p(side * 1.3, up * 0.7, 1), opacity: 1, offset: 0.72 }, { transform: p(side * 1.4, up, 1), opacity: 0 }]
      : [{ transform: p(side, 0, 0.8), opacity: 0 }, { transform: p(side, up * 0.22, 1.05), opacity: 1, offset: 0.12 }, { transform: p(side * 1.3, up * 0.75, 1), opacity: 1, offset: 0.65 }, { transform: p(side * 1.4, up, 0.96), opacity: 0 }];
  n.animate(frames, { duration: LIFE[kind], easing: 'cubic-bezier(.2,.7,.3,1)', fill: 'forwards' });
}
