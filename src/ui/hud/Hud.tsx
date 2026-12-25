import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { computed } from '@preact/signals';
import { act, chatLines, chatOpen, moments, pushToast, self, sound, st, subtitleLine, toasts, type ToastItem } from '../store';
import { L, fmt, fmtHour, fmtShortTime, t } from '../../core/i18n';
import type { LText } from '../../core/contracts';
import type { UiAbility, UiMapPin } from '../../core/ui-contracts';
import { S } from '../strings';
import { KeyCap, Meter, cx } from '../components/controls';
import { RarityTicks } from '../components/bits';
import { Icon } from '../icons/Icon';
import { Arrow, Bell, Check, Drop, WaveRule } from '../icons/marks';
import { bound } from '../keys';
import { inputKind } from '../focus';
import { pushBack } from '../focus';
void pushToast;

// ------------------------------------------------------------------ the rim: health, resource, stamina, level
const RW = 800, CX = RW / 2, lipY = (x: number) => 10 + 50 * (1 - ((x - CX) / CX) ** 2);
/** Points along the mouth of the bell from the middle outward. */
const arc = (side: -1 | 1, from: number, to: number, dy: number) => { let d = ''; for (let i = 0; i <= 28; i++) { const x = CX + side * (from + ((to - from) * i) / 28); d += `${i ? 'L' : 'M'}${x.toFixed(1)} ${(lipY(x) + dy).toFixed(2)}`; } return d; };
const HP = arc(-1, 40, 392, 0), RES = arc(1, 40, 392, 0), ST_L = arc(-1, 40, 300, 14.5), ST_R = arc(1, 40, 300, 14.5);
const EDGE = [arc(-1, 36, 398, -9.5), arc(-1, 36, 398, 9.5), arc(1, 36, 398, -9.5), arc(1, 36, 398, 9.5)].join('');
const TICKS = [0.25, 0.5, 0.75].flatMap(f => ([-1, 1] as const).map(s => { const x = CX + s * (40 + 352 * f), y = lipY(x), k = (-100 * (x - CX)) / CX ** 2, n = Math.hypot(1, k); return `M${(x - (k / n) * -7).toFixed(1)} ${(y - 7 / n).toFixed(1)}L${(x + (k / n) * -7).toFixed(1)} ${(y + 7 / n).toFixed(1)}`; })).join('');
const RES_NAME: Record<string, LText> = { mana: S.resMana, energy: S.resEnergy, rage: S.resRage, focus: S.resFocus, faith: S.resFaith, souls: S.resSouls };

function Rim() {
  const h = st.hud, hp = h.hp.value, max = h.hpMax.value, f = Math.max(0, Math.min(1, hp / Math.max(1, max))), r = h.mana.value, rm = h.manaMax.value, rf = Math.max(0, Math.min(1, r / Math.max(1, rm))), sf = Math.max(0, Math.min(1, h.stamina.value / Math.max(1, h.staminaMax.value))), xf = Math.max(0, Math.min(1, h.xp.value / Math.max(1, h.xpMax.value))), low = f < 0.3 && f > 0;
  const lag = useRef<SVGPathElement>(null), prev = useRef(f), kick = useRef<HTMLDivElement>(null);
  useEffect(() => { if (f < prev.current - 0.004 && kick.current && !st.settings.reducedMotion.peek()) kick.current.animate([{ transform: 'translateY(3px)' }, { transform: 'none' }], { duration: 220, easing: 'ease-out' }); prev.current = f; }, [f]);
  const kind = h.resource.value;
  return (
    <div ref={kick} class={cx('rim', low && 'is-low')} style={{ '--res': `var(--res-${kind}, var(--res-mana))` }}>
      <svg viewBox={`0 0 ${RW} 112`} aria-hidden="true" fill="none">
        <defs><pattern id="rim-hatch" width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(58)"><rect width="5" height="1.6" fill="#040a0b" fill-opacity=".34" /></pattern></defs>
        <path d={HP + RES} stroke="#050c0e" stroke-opacity=".82" stroke-width="17" />
        <path ref={lag} class="rim-lag" d={HP} pathLength={100} stroke="#f4dccb" stroke-width="13" stroke-dasharray={`${f * 100} 300`} />
        <path class="rim-hp" d={HP} pathLength={100} stroke-width="13" stroke-dasharray={`${f * 100} 300`} /><path d={HP} pathLength={100} stroke="url(#rim-hatch)" stroke-width="13" stroke-dasharray={`${f * 100} 300`} />
        <path class="rim-res" d={RES} pathLength={100} stroke-width="13" stroke-dasharray={`${rf * 100} 300`} />
        <path d={EDGE} stroke="#c6cfc6" stroke-opacity=".78" stroke-width="1.3" /><path d={TICKS} stroke="#050c0e" stroke-opacity=".7" stroke-width="1.6" />
        <g class={cx('rim-stamina', sf > 0.995 && 'is-full')}><path d={ST_L + ST_R} stroke="#050c0e" stroke-opacity=".75" stroke-width="6" />{[ST_L, ST_R].map(d => <path key={d} d={d} pathLength={100} stroke={sf < 0.2 ? '#f0c36a' : '#d9e6dc'} stroke-width="3.4" stroke-dasharray={`${sf * 100} 300`} />)}</g>
        <circle cx={CX} cy="76" r="29" fill="#081214" stroke="#c6cfc6" stroke-width="1.4" /><circle cx={CX} cy="76" r="24.5" stroke="#3a4d4a" stroke-width="3" /><circle cx={CX} cy="76" r="24.5" pathLength={100} stroke="#efe9d6" stroke-width="3" stroke-dasharray={`${xf * 100} 200`} transform={`rotate(-90 ${CX} 76)`} />
      </svg>
      <span class="rim-level num" aria-label={t(S.level, { n: h.level.value })}>{h.level.value}</span>
      <span class="rim-num is-hp num" role="meter" aria-label={t(S.hudHealth)} aria-valuemin={0} aria-valuemax={max} aria-valuenow={Math.ceil(hp)}><b>{fmt(Math.ceil(hp))}</b><i>{fmt(max)}</i></span>
      <span class="rim-num is-res num" role="meter" aria-label={t(RES_NAME[kind] ?? S.resMana)} aria-valuemin={0} aria-valuemax={rm} aria-valuenow={Math.floor(r)}><b>{fmt(Math.floor(r))}</b><i>{t(RES_NAME[kind] ?? S.resMana)}</i></span>
    </div>
  );
}

// ------------------------------------------------------------------ abilities
/** The cooldown is water: the slot is flooded, then the level falls until the icon is dry. */
export function AbilitySlot({ a, code, dy = 0, ult }: { a: UiAbility; code: string; dy?: number; ult?: boolean }) {
  const cd = a.cooldown > 0.04, f = cd ? Math.min(1, a.cooldown / Math.max(0.1, a.cooldownMax)) : 0, was = useRef(cd), el = useRef<HTMLDivElement>(null);
  useEffect(() => { if (was.current && !cd && a.unlocked) { el.current?.classList.remove('is-back'); void el.current?.offsetWidth; el.current?.classList.add('is-back'); } was.current = cd; }, [cd]);
  return (
    <div ref={el} class={cx('hud-slot', ult && 'is-ult', cd && 'is-cd', !a.affordable && a.unlocked && 'is-poor', !a.unlocked && 'is-locked')} style={{ transform: `translateY(${dy}rem)` }} role="img" aria-label={`${t(a.name)}${cd ? `, ${fmtShortTime(a.cooldown)}` : ''}`}>
      <span class="hud-slot-face">{a.unlocked ? <Icon id={a.icon} size={2.35} tone="silver" /> : <Icon id="ui/lock" size={1.7} />}
        {cd && <i class="flood" style={{ height: `${f * 100}%` }} />}
      </span>
      {cd && <b class="hud-cd num">{fmtShortTime(a.cooldown)}</b>}
      {!a.unlocked ? <span class="hud-slot-level num">{t(S.level, { n: a.unlockLevel })}</span> : <KeyCap code={code} />}
      {!a.affordable && a.unlocked && !cd && <span class="hud-slot-poor"><Drop open s={0.9} /></span>}
    </div>
  );
}
function Abilities() {
  const list = st.hud.abilities.value, potions = st.hud.potions.value, n = list.length + 1;
  const dy = (i: number) => { const d = (i - (n - 1) / 2) * 4.1; return -0.0053 * d * d; };
  return (
    <div class="abilities">
      <div class={cx('hud-slot is-potion', potions === 0 && 'is-poor')} style={{ transform: `translateY(${dy(0)}rem)` }} role="img" aria-label={`${t(S.potion)}: ${potions}`}><span class="hud-slot-face"><Icon id="item/potion_health" size={2.2} tone="silver" /></span><b class="hud-count num">{potions}</b><KeyCap code={bound('potion')} /></div>
      {list.map((a, i) => <AbilitySlot key={i} a={a} code={bound(`ability${i + 1}`) || a.key} dy={dy(i + 1)} ult={i === 4} />)}
    </div>
  );
}
/** One line from the game about the next useful key; the game decides when (`src/game/client/lessons.ts`). */
function Lesson() {
  const [line, set] = useState<{ id: string; keys: string[]; text: LText } | null>(null);
  useEffect(() => { const f = (e: Event) => set((e as CustomEvent).detail); addEventListener('eldermere:lesson', f); return () => removeEventListener('eldermere:lesson', f); }, []);
  return line && <p class="lesson" key={line.id} role="status"><span class="lesson-keys">{line.keys.map(k => <KeyCap key={k} code={k} />)}</span><span>{t(line.text)}</span>{inputKind.value !== 'pad' && <small><KeyCap code="KeyH" />{t(S.hideHints)}</small>}</p>;
}
function Buffs() {
  const all = st.hud.buffs.value, one = (b: (typeof all)[number]) => <li key={b.id} class={cx('buff', b.bad && 'is-bad')} aria-label={t(b.name)}><span><Icon id={b.icon} size={1.5} /></span><b class="num">{b.seconds > 0 && b.seconds < 3600 ? fmtShortTime(b.seconds) : ''}</b></li>;
  if (!all.length) return null;
  return <div class="buffs"><ul>{all.filter(b => !b.bad).slice(0, 7).map(one)}</ul><ul>{all.filter(b => b.bad).slice(0, 7).map(one)}</ul></div>;
}

// ------------------------------------------------------------------ compass and map
const deg = (r: number) => (r * 180) / Math.PI;
/** Yaw 0 looks at +Z (south); bearing 0 is north, growing eastward. */
export const bearing = (yaw: number) => (((180 - deg(yaw)) % 360) + 360) % 360;
const heading = computed(() => Math.round(bearing(st.hud.heading.value) * 4) / 4);
const ROSE: [number, LText][] = [[0, S.north], [45, L('ÉK', 'NE')], [90, S.east], [135, L('DK', 'SE')], [180, S.south], [225, L('DNy', 'SW')], [270, S.west], [315, L('ÉNy', 'NW')]];
const SPAN = 75, PIN_ICON: Partial<Record<UiMapPin['kind'], string>> = { shop: 'ui/shop', travel: 'ui/anchor', npc: 'ui/quest', enemy: 'ui/skull' };

/** Who keeps its place when marks would cover each other. */
const RANK: Record<string, number> = { quest: 0, ally: 1, enemy: 2, travel: 3, shop: 4, npc: 5, place: 6 };
/** Spreads compass marks over two rows, clear of each other and of the letters; the least important ones give way. */
function rows<T extends { p: { kind: string }; a: number; d: number }>(list: T[], x: (a: number) => number): (T & { row: 0 | 1 })[] {
  const taken: [number, number][][] = [ROSE.map(([a]) => [x(a) - 1.9, x(a) + 1.9]), []], out: (T & { row: 0 | 1 })[] = [];
  for (const o of [...list].sort((a, b) => (RANK[a.p.kind] ?? 9) - (RANK[b.p.kind] ?? 9) || a.d - b.d)) {
    const c = x(o.a), quest = o.p.kind === 'quest', half = o.p.kind === 'enemy' ? 0.8 : 2.1, span: [number, number] = [c - half, c + (quest ? 11 : half)];   // a quest carries its distance beside it
    const row = (quest ? [1] : o.p.kind === 'ally' ? [1, 0] : [0, 1]).find(r => !taken[r]!.some(([l, h]) => span[0] < h && span[1] > l)); if (row === undefined) continue;
    taken[row]!.push(span); out.push({ ...o, row: row as 0 | 1 });
  }
  return out;
}
function Compass() {
  const h = heading.value, me = self.value, wrap = (a: number) => ((a + 540) % 360) - 180, x = (a: number) => (wrap(a - h) / SPAN) * 50;
  const pins = me ? rows(st.pins.value.filter(p => p.kind !== 'self' && p.kind !== 'npc' && p.kind !== 'shop' && (p.kind !== 'place' || p.discovered !== false)).map(p => { const dx = p.x - me.x, dz = p.z - me.z; return { p, a: (deg(Math.atan2(dx, -dz)) + 360) % 360, d: Math.hypot(dx, dz) }; }).filter(o => Math.abs(x(o.a)) < 48 && (o.p.kind === 'quest' || o.p.kind === 'ally' || (o.d < (o.p.kind === 'enemy' ? 45 : 420) && o.d > 12))), x).slice(0, 10) : [];
  return (
    <div class="compass">
      <div class="compass-strip" role="img" aria-label={`${Math.round(h)}°`}>
        <svg viewBox="-50 0 100 6" preserveAspectRatio="none" aria-hidden="true"><path d={Array.from({ length: 24 }, (_, i) => i * 15).filter(a => a % 45 && Math.abs(x(a)) < 50).map(a => `M${x(a).toFixed(2)} 2.4V6`).join('')} stroke="currentColor" stroke-width="1" vector-effect="non-scaling-stroke" /></svg>
        {ROSE.filter(([a]) => Math.abs(x(a)) < 49).map(([a, n]) => <span key={a} class={cx('rose', a % 90 === 0 && 'is-main')} style={{ left: `${50 + x(a)}%` }}>{t(n)}</span>)}
        {pins.map(({ p, a, d, row }) => <span key={p.id} class={cx('cpin', `is-${p.kind}`, row === 1 && 'is-up')} style={{ left: `${50 + x(a)}%`, opacity: p.kind === 'quest' ? 1 : Math.max(0.45, 1 - d / 600) }}>
          {p.kind === 'quest' ? <Bell s={1.35} /> : p.kind === 'ally' ? <Arrow s={1} /> : p.kind === 'enemy' ? <i class="dot" /> : <Icon id={p.kind === 'place' ? `place/${p.id.replace(/^place[:_-]?/, '')}` : PIN_ICON[p.kind] ?? 'ui/compass'} size={1.35} />}
          {p.kind === 'quest' && <small class="num">{t(S.metres, { n: fmt(d) })}</small>}</span>)}
        <i class="compass-needle" />
      </div>
      <p class="compass-place">{t(st.hud.place.value)}<span class="num">{fmtHour(st.hud.time.value)}</span></p>
    </div>
  );
}

const R = 96;                                                      // metres shown from the middle to the edge
// Built once: Preact skips an element it has already seen, and the map moves every frame.
const RING = <svg class="minimap-ring" viewBox="0 0 200 200" fill="none"><circle cx="100" cy="100" r="97" stroke="#c6cfc6" stroke-width="1.6" /><circle cx="100" cy="100" r="92" stroke="#c6cfc6" stroke-opacity=".4" />{Array.from({ length: 36 }, (_, i) => <path key={i} d={`M100 ${i % 9 ? 5 : 3}V${i % 9 ? 8 : 12}`} stroke="#c6cfc6" stroke-opacity={i % 9 ? 0.5 : 1} stroke-width={i % 9 ? 1 : 2.4} transform={`rotate(${i * 10} 100 100)`} />)}</svg>;
function MiniMap() {
  const me = self.value; if (!me) return null;
  const k = 50 / R, pins: UiMapPin[] = [];
  for (const p of st.pins.value.filter(p => p.kind !== 'self' && p.kind !== 'place').sort((a, b) => RANK[a.kind]! - RANK[b.kind]!)) if ((RANK[p.kind] ?? 9) < 3 || !pins.some(q => Math.hypot(q.x - p.x, q.z - p.z) < 14)) pins.push(p);
  return (
    <div class="minimap" aria-hidden="true">
      <div class="minimap-water"><i style={{ width: `${(1024 / (R * 2)) * 100}%`, height: `${(1024 / (R * 2)) * 100}%`, left: '50%', top: '50%', transform: `translate(${(-(me.x + 512) / 10.24).toFixed(3)}%, ${(-(me.z + 512) / 10.24).toFixed(3)}%)` }} /></div>
      {pins.map(p => { let dx = (p.x - me.x) * k, dy = (p.z - me.z) * k; const d = Math.hypot(dx, dy), far = d > 43; if (far && p.kind !== 'quest' && p.kind !== 'ally') return null; if (far) { dx *= 45 / d; dy *= 45 / d; } return <span key={p.id} class={cx('mpin', `is-${p.kind}`, far && 'is-far')} style={{ left: `${50 + dx}%`, top: `${50 + dy}%` }}>{p.kind === 'quest' ? <Bell s={1.05} /> : p.kind === 'ally' ? <i style={{ transform: `rotate(${bearing(p.yaw ?? 0)}deg)` }}><Arrow s={0.85} /></i> : p.kind === 'enemy' ? <i class="dot" /> : <Icon id={PIN_ICON[p.kind] ?? 'ui/compass'} size={1.05} />}</span>; })}
      <i class="minimap-me" style={{ transform: `translate(-50%,-50%) rotate(${bearing(me.yaw ?? st.hud.heading.value)}deg)` }}><Arrow s={1.25} /></i>
      {RING}
      <span class="minimap-n">{t(S.north)}</span><KeyCap code={bound('map')} class="minimap-key" />
    </div>
  );
}

// ------------------------------------------------------------------ frames
function Target() {
  const g = st.hud.target.value, b = st.hud.boss.value;
  if (b) return (
    <div class="boss" role="group" aria-label={t(b.name)}>
      <div class="boss-name"><b>{t(b.name)}</b><span>{t(b.title)}</span></div>
      <div class="boss-bar"><Meter value={b.hp} max={b.hpMax} label={t(S.hudHealth)} />{Array.from({ length: Math.max(0, b.phases - 1) }, (_, i) => <i key={i} class="boss-notch" style={{ left: `${((i + 1) / b.phases) * 100}%` }} />)}</div>
      <div class="boss-phase" aria-label={t(S.phase, { a: b.phase, b: b.phases })}>{Array.from({ length: b.phases }, (_, i) => <Bell key={i} s={1.1} open={i >= b.phases - b.phase + 1} />)}</div>
    </div>
  );
  if (!g) return null;
  return (
    <div class={cx('target', g.elite && 'is-elite')} role="group" aria-label={t(g.name)}>
      <p>{g.elite && <Icon id="ui/skull" size={1.35} title={t(S.elite)} />}<b>{t(g.name)}</b><span class="num">{t(S.levelShort, { n: g.level })}</span></p><Meter value={g.hp} max={g.hpMax} label={t(S.hudHealth)} />
    </div>
  );
}
function Party() {
  const others = st.party.value.filter(p => !p.self); if (!others.length) return null;
  return (
    <ul class="party">{others.map(p => (
      <li key={p.id} class={cx(!p.alive && 'is-down', p.hp / p.hpMax < 0.3 && p.alive && 'is-low')}><span class="seal is-s"><Icon id={`class/${p.classId}`} size={1.5} tone="silver" /></span>
        <div><p><b>{p.name}</b><span class="num">{p.level}</span></p>{p.alive ? <Meter value={p.hp} max={p.hpMax} label={p.name} /> : <em>{t(S.dead)}</em>}</div></li>
    ))}</ul>
  );
}
function Tracker() {
  const q = st.quests.value.find(x => x.tracked && x.state === 'active'); if (!q) return null;
  return (
    <aside class="tracker" key={q.id}>
      <h2>{t(q.name)}<Bell s={1.05} /></h2>
      <ul>{q.objectives.slice(0, 5).map((o, i) => <li key={i} class={cx(o.done && 'is-done')}><span>{t(o.text)}{o.total > 1 && <b class="num"> {o.count}/{o.total}</b>}</span><i>{o.done ? <Check s={1.05} /> : <Drop s={0.9} open />}</i></li>)}</ul>
    </aside>
  );
}
function ArenaScore() {
  const a = st.arena; if (!a.active.value) return null;
  const s = Math.max(0, Math.ceil(a.seconds.value)), ph = a.phase.value;
  return (
    <div class="arena-score">
      <div class="arena-row"><span class="team-1"><b class="num">{a.scores.value[0]}</b>{t(S.team1)}</span><div><b class="num">{Math.floor(s / 60)}:{String(s % 60).padStart(2, '0')}</b><small>{t(S.arenaRound, { n: a.round.value })}</small></div><span class="team-2">{t(S.team2)}<b class="num">{a.scores.value[1]}</b></span></div>
      {ph === 'countdown' && <p key={s} class="arena-count num">{s > 0 ? s : t(S.fight)}</p>}
    </div>
  );
}

// ------------------------------------------------------------------ middle of the screen
function Crosshair() {
  const c = st.hud.crosshair.value, ch = Math.max(0, Math.min(1, st.hud.charge.value)), lock = st.hud.lockedOn.value; if (c === 'none' && !lock) return null;
  const g = 26 - ch * 14;
  return (
    <svg class={cx('cross', ch >= 0.995 && 'is-full')} viewBox="-50 -50 100 100" fill="none" stroke="#f4f1e4" stroke-width="2.2" aria-hidden="true">
      <g class="cross-shadow" stroke="#050c0e" stroke-opacity=".55" stroke-width="4.6">{c === 'bow' ? <path d={`M${-g - 9} 0H${-g}M${g} 0H${g + 9}M0 ${g}V${g + 13}`} /> : c === 'magic' ? <path d="M0-15 13 0 0 15-13 0Z" /> : null}<circle r="1.6" /></g>
      {c === 'dot' && <circle r="2.4" fill="#f4f1e4" stroke="none" />}
      {c === 'bow' && <><path d={`M${-g - 9} 0H${-g}M${g} 0H${g + 9}M0 ${g}V${g + 13}`} /><circle r="1.7" fill="#f4f1e4" stroke="none" />{ch > 0.02 && <path class="cross-charge" d="M-34 0A34 34 0 0 1 34 0" pathLength={100} stroke-dasharray={`${ch * 100} 200`} stroke-dashoffset="0" />}</>}
      {c === 'magic' && <><path d="M0-15 13 0 0 15-13 0Z" stroke-width="1.6" /><circle r="1.9" fill="#f4f1e4" stroke="none" />{ch > 0.02 && <path class="cross-charge" d="M0-25 22 0 0 25-22 0Z" pathLength={100} stroke-dasharray={`${ch * 100} 200`} />}</>}
      {lock && <path d="M-40-26V-40H-26M26-40H40V-26M40 26V40H26M-26 40H-40V26" stroke="#f0c36a" />}
    </svg>
  );
}
const Interact = () => { const i = st.hud.interact.value; return i ? <div class="interact" key={i.text.en} role="status"><KeyCap code={i.key === 'E' ? bound('interact') || 'E' : i.key} /><span>{t(i.text)}</span></div> : null; };

function Subtitle() {
  const s = subtitleLine.value; if (!s || !st.settings.subtitles.value) return null;
  return <p class="subtitle" key={s.key} role="status">{(s.speaker.hu || s.speaker.en) && <b>{t(s.speaker)}</b>}<span>{t(s.text)}</span></p>;
}

// ------------------------------------------------------------------ messages
function useExpire(list: typeof toasts, oneByOne = false) {
  const items = list.value, head = items[0];
  useEffect(() => {
    if (!items.length) return;
    const wait = oneByOne ? (head!.toast.kind === 'quest' ? 4600 : 5200) : Math.max(40, Math.min(...items.map(i => i.until)) - performance.now());
    const id = setTimeout(() => { list.value = oneByOne ? list.peek().slice(1) : list.peek().filter(i => i.until > performance.now()); }, wait);
    return () => clearTimeout(id);
  }, [oneByOne ? head?.key : items]);
}
/** One list for every screen, so that no message waits unseen in a menu and turns up in the middle of a game. */
export function Toasts() {
  useExpire(toasts); const game = st.screen.value === 'game', hidden = game && st.panel.value !== 'none';
  return (
    <ul class={cx('toasts', !game && 'in-menu', hidden && 'is-hidden')} role="log">{toasts.value.map(({ key, toast }) => toast.kind === 'item'
      ? <li key={key} class="toast is-item" data-r={toast.item.rarity}><span class="slot is-s"><Icon id={toast.item.icon} size={1.9} tone="silver" /></span><div><b>{t(toast.item.name)}</b><RarityTicks r={toast.item.rarity} /></div>{toast.count > 1 && <em class="num" key={toast.count}>×{toast.count}</em>}</li>
      : toast.kind === 'info' || toast.kind === 'warn' ? <li key={key} class={cx('toast is-text', toast.kind === 'warn' && 'is-warn')}>{toast.kind === 'warn' ? <b class="bang">!</b> : <Drop s={1} />}<span>{t(toast.text)}</span></li> : null)}</ul>
  );
}
function Moment({ item }: { item: ToastItem }) {
  const x = item.toast;
  if (x.kind === 'place') return <div class="moment is-place"><p>{t(S.newPlace)}</p><h2>{t(x.name)}</h2><WaveRule width={34} strands={6} amp={8} mark="drop" /></div>;
  if (x.kind === 'level') return <div class="moment is-level"><div class="level-bell"><i /><i /><i /><b class="bell-art" /></div><h2 class="num">{t(S.levelUp, { n: x.level })}</h2><p>{t(S.levelUpText, { key: '' }).replace(/[:]?\s*$/, '')} <KeyCap code={bound('skills')} /></p></div>;
  if (x.kind === 'quest') return <div class="moment is-quest"><Bell s={1.7} /><div><h2>{t(x.title)}</h2><p>{t(x.text)}</p></div></div>;
  return null;
}
function Moments() { useExpire(moments, true); const m = moments.value[0]; return m ? <Moment key={m.key} item={m} /> : null; }

function Chat() {
  const open = chatOpen.value, lines = chatLines.value, [, tick] = useState(0), input = useRef<HTMLInputElement>(null), [v, setV] = useState('');
  useEffect(() => { if (!lines.length || open) return; const id = setTimeout(() => tick(n => n + 1), 9100); return () => clearTimeout(id); }, [lines, open]);
  useLayoutEffect(() => { if (!open) return; input.current?.focus(); const off = pushBack(() => { chatOpen.value = false; }); return off; }, [open]);
  const recent = open ? lines.slice(-12) : lines.filter(l => performance.now() - l.at < 9000).slice(-5);
  if (!open && !recent.length) return null;
  const send = () => { const s = v.trim(); if (s) act.sendChat(s.slice(0, 160)); setV(''); chatOpen.value = false; };
  return (
    <div class={cx('chat', open && 'is-open')} data-layer={open || undefined}>
      <ul>{recent.map(l => <li key={l.key}><b>{l.from}</b> {l.text}</li>)}</ul>
      {open && <input ref={input} type="text" class="chat-in" value={v} maxLength={160} aria-label={t(S.chatHint)} placeholder={t(S.chatHint)} onInput={e => setV((e.target as HTMLInputElement).value)} onKeyDown={e => { if (e.key === 'Enter' && !e.isComposing) send(); }} />}
    </div>
  );
}
export function openChat() { chatOpen.value = true; sound('open'); }

const LowHealth = () => { const f = st.hud.hp.value / Math.max(1, st.hud.hpMax.value), k = f >= 0.35 ? 0 : Math.min(1, (0.35 - f) / 0.3); return k > 0 ? <div class="low" style={{ '--k': k.toFixed(2) }} aria-hidden="true" /> : null; };
const Fps = () => (st.settings.showFps.value ? <span class="fps num">{Math.round(st.hud.fps.value)} FPS</span> : null);

export function Hud() {
  const hidden = st.panel.value !== 'none';
  return (
    <div class={cx('hud', hidden && 'is-hidden')} aria-hidden={hidden || undefined}>
      <LowHealth />
      <div class="hud-top"><Compass /><ArenaScore /><Target /></div>
      <Party /><Tracker /><Fps />
      <Crosshair /><Interact />
      <div class="hud-left"><Chat /><MiniMap /></div>
      <div class="hud-bottom"><Subtitle /><Buffs /><Lesson /><Abilities /><Rim /></div>
      <Moments />
    </div>
  );
}
