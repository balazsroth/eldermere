/** Clock, weather and the midnight bell. */
import type { Weather } from '../../core/contracts';
import { HOUR_SECONDS, isNight } from '../../data/balance';
import { MIDNIGHT } from '../../data/story/lines';
import type { Sim } from './sim';

const NEXT: Record<Weather, [Weather, number][]> = {
  clear: [['clear', 3], ['cloudy', 3], ['fog', 1]], cloudy: [['clear', 3], ['rain', 2], ['fog', 1], ['cloudy', 1]], fog: [['cloudy', 2], ['clear', 2]],
  rain: [['cloudy', 3], ['storm', 1], ['fog', 1]], storm: [['rain', 3], ['cloudy', 1]],
};
export function stepWorld(S: Sim, dt: number): void {
  const s = S.s, before = s.hours;
  if (s.clock && !s.arena.active) s.hours = (s.hours + dt / (isNight(s.hours) ? HOUR_SECONDS.night : HOUR_SECONDS.day)) % 24;
  if (before > 23 && s.hours < 1 && S.players.length) {
    // Until the king has his answer the bell rings every midnight; afterwards the lake keeps quiet.
    const freed = S.players.every((p) => p.prog.flags.ending_chosen);
    if (!freed) {
      S.emit({ t: 'bell', n: 12 });
      MIDNIGHT.forEach((l, i) => s.script.push({ at: S.now + 1.5 + i * 7, player: null, effect: { do: 'say', who: l.who, text: l.text, seconds: l.seconds } }));
    }
  }
  if (S.now >= s.weatherUntil) { s.weather = S.rng.weighted(NEXT[s.weather], (w) => w[1])![0]; s.weatherUntil = S.now + S.rng.range(180, 420); }
}
