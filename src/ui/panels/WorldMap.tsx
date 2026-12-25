import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import type { PlaceId } from '../../core/contracts';
import type { UiMapPin } from '../../core/ui-contracts';
import { act, self, st } from '../store';
import { t } from '../../core/i18n';
import { S } from '../strings';
import { Button, IconButton, Layer, cx } from '../components/controls';
import { Hints } from '../components/bits';
import { Icon } from '../icons/Icon';
import { Arrow, Bell, Minus, Plus, Zoom } from '../icons/marks';
import { bearing } from '../hud/Hud';

/** Share of the drawing taken by the cartographer's margin on each side; the land is the rest. See tools/ui/build-map.py. */
export const MARGIN = 0.0625;
const u = (v: number) => (MARGIN + ((v + 512) / 1024) * (1 - 2 * MARGIN)) * 100;
const PIN: Record<UiMapPin['kind'], { icon?: string; name: typeof S.pinQuest }> = { self: { name: S.here }, ally: { name: S.pinAlly }, quest: { name: S.pinQuest }, enemy: { icon: 'ui/skull', name: S.pinEnemy }, npc: { icon: 'ui/quest', name: S.pinNpc }, shop: { icon: 'ui/shop', name: S.pinShop }, travel: { icon: 'ui/anchor', name: S.pinTravel }, place: { name: S.undiscovered } };

export function WorldMap() {
  const me = self.value, box = useRef<HTMLDivElement>(null), [v, setV] = useState({ x: 0, y: 0, z: 1 }), size = useRef({ w: 1, h: 1, s: 1 }), [sel, setSel] = useState<PlaceId | null>(null), [soft, setSoft] = useState(false);
  const places = st.places.value, pins = st.pins.value.filter(p => p.kind !== 'place' && p.kind !== 'self'), cur = places.find(p => p.id === sel);
  const clamp = (o: { x: number; y: number; z: number }) => { const { w, h, s } = size.current, z = Math.min(4, Math.max(1, o.z)), mx = Math.max(0, (s * z - w) / 2 + 40), my = Math.max(0, (s * z - h) / 2 + 40); return { z, x: Math.min(mx, Math.max(-mx, o.x)), y: Math.min(my, Math.max(-my, o.y)) }; };
  useLayoutEffect(() => {
    const m = () => { const r = box.current!.getBoundingClientRect(); size.current = { w: r.width, h: r.height, s: Math.max(r.height, Math.min(r.width, r.height * 1.25)) }; box.current!.style.setProperty('--map', `${size.current.s}px`); setV(o => clamp(o)); };
    m(); const o = new ResizeObserver(m); o.observe(box.current!); return () => o.disconnect();
  }, []);
  const zoomAt = (k: number, cx0 = 0, cy0 = 0) => setV(o => { const z = Math.min(4, Math.max(1, o.z * k)), r = z / o.z; return clamp({ z, x: cx0 - (cx0 - o.x) * r, y: cy0 - (cy0 - o.y) * r }); });
  const centre = (x: number, z0: number, z = 2) => { const s = size.current.s * z; setSoft(true); setV(clamp({ z, x: -((u(x) - 50) / 100) * s, y: -((u(z0) - 50) / 100) * s })); setTimeout(() => setSoft(false), 420); };
  useEffect(() => { const q = pins.find(p => p.kind === 'quest'); if (q && me && Math.hypot(q.x - me.x, q.z - me.z) > 700) return; if (me) centre(me.x, me.z, 1.35); }, []);
  const drag = (e: PointerEvent) => {
    if ((e.target as Element).closest('button')) return; const el = e.currentTarget as HTMLElement; el.setPointerCapture(e.pointerId); let px = e.clientX, py = e.clientY; el.classList.add('is-drag');
    const mv = (m: PointerEvent) => { const dx = m.clientX - px, dy = m.clientY - py; px = m.clientX; py = m.clientY; setV(o => clamp({ ...o, x: o.x + dx, y: o.y + dy })); }, up = () => { el.removeEventListener('pointermove', mv); el.classList.remove('is-drag'); };
    el.addEventListener('pointermove', mv); el.addEventListener('pointerup', up, { once: true }); el.addEventListener('pointercancel', up, { once: true });
  };
  const wheel = (e: WheelEvent) => { e.preventDefault(); const r = box.current!.getBoundingClientRect(); zoomAt(e.deltaY < 0 ? 1.18 : 1 / 1.18, e.clientX - r.left - r.width / 2, e.clientY - r.top - r.height / 2); };
  const dist = cur && me ? Math.hypot(cur.x - me.x, cur.z - me.z) : 999, fight = st.hud.inCombat.value, kinds = [...new Set(pins.map(p => p.kind))];
  return (
    <Layer class="panel map" label={t(S.map)} onBack={() => (sel ? setSel(null) : act.openPanel('none'))}>
      <div class="veil is-dark" />
      <div ref={box} class="map-view" onPointerDown={drag} onWheel={wheel}>
        <div class={cx('map-sheet', soft && 'is-soft')} style={{ transform: `translate(-50%,-50%) translate(${v.x}px,${v.y}px) scale(${v.z})`, '--iz': 1 / v.z }}>
          <img src={`${import.meta.env.BASE_URL}assets/ui/art/map.webp`} alt="" draggable={false} />
          {places.map(p => <button key={p.id} type="button" class={cx('map-place', `at-${p.id}`, !p.discovered && 'is-unknown', sel === p.id && 'is-on')} style={{ left: `${u(p.x)}%`, top: `${u(p.z)}%` }} aria-pressed={sel === p.id} onClick={() => setSel(sel === p.id ? null : p.id)}><span>{p.discovered ? t(p.name) : '?'}</span></button>)}
          {/* People stand close together: their marks and names wait for a closer look. */}
          {pins.filter(p => p.kind !== 'npc' || v.z >= 2).map(p => <span key={p.id} class={cx('map-pin', `is-${p.kind}`)} style={{ left: `${u(p.x)}%`, top: `${u(p.z)}%` }}>{p.kind === 'quest' ? <Bell s={1.6} /> : p.kind === 'ally' ? <i style={{ transform: `rotate(${bearing(p.yaw ?? 0)}deg)` }}><Arrow s={1.4} /></i> : <Icon id={PIN[p.kind].icon!} size={1.5} />}{p.label && (p.kind === 'quest' || p.kind === 'ally' || v.z >= 2.8) && <em>{t(p.label)}</em>}</span>)}
          {me && <span class="map-pin is-self" style={{ left: `${u(me.x)}%`, top: `${u(me.z)}%` }}><i style={{ transform: `rotate(${bearing(me.yaw ?? st.hud.heading.value)}deg)` }}><Arrow s={1.9} /></i></span>}
        </div>
      </div>
      <header class="map-head"><h1 class="t-title">{t(S.map)}</h1></header>
      <aside class="map-side frame">
        {cur ? <div key={cur.id} class="map-info"><span class="seal is-l"><Icon id={cur.discovered ? `place/${cur.id}` : 'ui/compass'} size={3} tone="silver" /></span><h2 class="t-head">{t(cur.discovered ? cur.name : S.undiscovered)}</h2>
          <p>{t(!cur.discovered ? S.undiscoveredText : dist < 60 ? S.youHere : fight ? S.inCombatNoTravel : S.travelText)}</p>
          {cur.discovered && <Button kind="primary" sound="confirm" wide disabled={dist < 60 || fight} onClick={() => act.travel(cur.id)}>{t(S.travel)}</Button>}<Button kind="quiet" onClick={() => setSel(null)}>{t(S.close)}</Button></div>
          : <div class="map-legend"><h2 class="t-sub">{t(S.legend)}</h2><ul><li><i class="lg is-self"><Arrow s={1.2} /></i>{t(S.here)}</li>{kinds.map(k => <li key={k}><i class={`lg is-${k}`}>{k === 'quest' ? <Bell s={1.2} /> : k === 'ally' ? <Arrow s={1.1} /> : <Icon id={PIN[k].icon!} size={1.3} />}</i>{t(PIN[k].name)}</li>)}</ul><p class="t-soft">{t(S.mapHint)}</p></div>}
      </aside>
      <div class="map-tools"><IconButton label={t(S.zoomIn)} onClick={() => zoomAt(1.4)}><Plus /></IconButton><IconButton label={t(S.zoomOut)} onClick={() => zoomAt(1 / 1.4)}><Minus /></IconButton>{me && <IconButton label={t(S.centerMe)} onClick={() => centre(me.x, me.z, Math.max(2, v.z))}><Arrow s={1.2} /></IconButton>}</div>
      <footer class="panel-foot"><Hints /></footer>
    </Layer>
  );
}
void Zoom;
