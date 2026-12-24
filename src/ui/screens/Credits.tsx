import { act } from '../store';
import { L, t } from '../../core/i18n';
import type { LText } from '../../core/contracts';
import { S } from '../strings';
import { Button, Layer, Scroll } from '../components/controls';
import { Hints } from '../components/bits';
import { Logo } from '../components/Logo';

interface Credit { name: string; author: string; source: string; license: string; usedFor: string | LText }
const files = import.meta.glob<unknown>('../../../docs/credits/*.json', { eager: true, import: 'default' });
const TITLES: Record<string, LText> = {
  characters: L('Szereplők és mozgás', 'Characters and motion'), env: L('Táj és építészet', 'Landscape and architecture'), world: L('Táj és építészet', 'Landscape and architecture'), envassets: L('Táj és építészet', 'Landscape and architecture'),
  audio: L('Zene és hangok', 'Music and sound'), ui: L('Felület', 'Interface'), render: L('Megjelenítés', 'Rendering'), vfx: L('Varázslatok', 'Spell effects'), textures: L('Felületek és anyagok', 'Surfaces and materials'), game: L('Játékmenet', 'Gameplay'), net: L('Hálózat', 'Networking'),
};
const isCredit = (c: unknown): c is Credit => !!c && typeof c === 'object' && 'name' in c && 'license' in c;
const areas = Object.entries(files).map(([path, data]) => {
  const id = path.split('/').pop()!.replace('.json', ''), raw = Array.isArray(data) ? data : Object.values((data ?? {}) as object).flat();
  return { id, items: (raw as unknown[]).filter(isCredit) };
}).filter(a => a.items.length);

export function Credits() {
  return (
    <Layer class="credits" label={t(S.credits)} onBack={() => act.navigate('title')}>
      <div class="mere is-dim" />
      <div class="sheet is-wide">
        <div class="credits-head"><Logo width={22} ripple={false} /><p class="t-lore">{t(S.creditsLead)}</p></div>
        <Scroll class="credits-body" label={t(S.credits)}>
          {areas.map(a => (
            <section key={a.id}><h2 class="t-head">{t(TITLES[a.id] ?? L(a.id, a.id))}</h2>
              <ul>{a.items.map((c, i) => (
                <li key={i}><b>{c.name}</b><span>{c.author}</span><small>{t(c.usedFor)}</small><em>{/^https?:/.test(c.source) ? <a href={c.source} target="_blank" rel="noreferrer noopener">{c.license}</a> : c.license}</em></li>
              ))}</ul>
            </section>
          ))}
          <p class="credits-rights t-soft">{t(S.rights)}</p>
        </Scroll>
        <footer class="sheet-foot"><Hints /><Button onClick={() => act.navigate('title')} autofocus>{t(S.back)}</Button></footer>
      </div>
    </Layer>
  );
}
