"""Writes public/assets/characters/manifest.json: option lists, looks, weapons, NPCs. Reads the per-asset JSON notes left by the other builders."""
import os, json, glob, colorsys
OUT = os.path.join(os.path.dirname(__file__), '../../public/assets/characters')
RACES = ['human', 'elf', 'dwarf', 'halfling', 'orc']


def srgb(h): c = [int(h[i:i + 2], 16) / 255 for i in (1, 3, 5)]; return [x / 12.92 if x <= .04045 else ((x + .055) / 1.055) ** 2.4 for x in c]


def tone(h, g=1.): return dict(color=h, tone=[round(x, 4) for x in srgb(h)], gamma=g)


SKINS = {
    'human': [tone('#e3b797', 1.0), tone('#d6a27e', 1.0), tone('#c68e67', 1.05), tone('#a97350', 1.1), tone('#84553a', 1.15), tone('#5e3b29', 1.2), tone('#3f281d', 1.2), tone('#ecc8b2', .95)],
    'elf': [tone('#ecd0bb', .9), tone('#e0bca0', .95), tone('#d2b49c', .95), tone('#b48a68', 1.05), tone('#cdbfc4', .85), tone('#7b5a48', 1.1), tone('#a9a5bb', .85)],
    'dwarf': [tone('#d99f7e', 1.1), tone('#c98a66', 1.15), tone('#b97a58', 1.15), tone('#e2b190', 1.05), tone('#8f5d41', 1.2), tone('#64412f', 1.2)],
    'halfling': [tone('#dcab87', 1.05), tone('#cb9670', 1.1), tone('#e6bd9d', 1.0), tone('#ab7852', 1.1), tone('#7f5439', 1.15), tone('#573828', 1.2)],
    'orc': [tone('#7f8c62', 1.1), tone('#6d7a5e', 1.1), tone('#5c6b57', 1.15), tone('#8a8d74', 1.05), tone('#78766a', 1.1), tone('#4f5a4a', 1.2)],
}
HAIR = ['#120e0c', '#2a1a12', '#45291a', '#6b3f22', '#8f5a2c', '#b98645', '#d8b777', '#8c3b1c', '#b3522a', '#77716b', '#c9c4bb', '#ece7dc', '#5d6e86', '#2f4238']
EYES = ['#5b3a20', '#7a5a2c', '#4c7a50', '#5d86a8', '#8ba3ad', '#3c5f94', '#8a7a3a', '#a8762c', '#7d5aa0', '#a33a2a']
SETS = {'m': ['m_young', 'm_mid', 'm_old'], 'f': ['f_young', 'f_mid', 'f_old']}


def main():
    notes = lambda k: {j['id']: j for j in (json.load(open(f)) for f in sorted(glob.glob(f'{OUT}/{k}/*.json')))}
    hair = json.load(open(OUT + '/hair/index.json')) if os.path.exists(OUT + '/hair/index.json') else dict(hair=dict(m=['none'], f=['none']), beards=dict(m=['none', 'stubble'], f=['none']))
    outfits = notes('outfit'); npcs = json.load(open(os.path.join(os.path.dirname(__file__), 'npcs.json'))) if os.path.exists(os.path.join(os.path.dirname(__file__), 'npcs.json')) else {}
    weapons = {k: v for k, v in notes('weapons').items()}; npcs = {k: v for k, v in npcs.items() if v['outfit'] in outfits}
    skinset = {}
    for r in RACES:
        for b in 'mf': s = SETS[b]; skinset[f'{r}_{b}'] = {'human': s, 'elf': [s[0]], 'dwarf': [s[1], s[2]], 'halfling': [s[1], s[2]], 'orc': ['orc']}[r]
    cls = {k: [d[0] for d in o['dyes']] for k, o in outfits.items()}
    ap = dict(faces=4, hairColors=[dict(color=c) for c in HAIR], eyes=[dict(color=c) for c in EYES], dyes=cls.get('wizard', ['#223a7a']), races={r: dict(skins=SKINS[r], m=dict(hairs=len(hair['hair']['m']), beards=len(hair['beards']['m'])), f=dict(hairs=len(hair['hair']['f']), beards=1)) for r in RACES}, classDyes=cls)
    m = dict(version=1, appearance=ap, skins=SKINS, skinSet=skinset, hairColors=ap['hairColors'], eyes=ap['eyes'], hair=hair['hair'], beards=hair['beards'], outfits=outfits, weapons=weapons, npcs=npcs)
    if os.path.exists(OUT + '/monsters/index.json'): m['monsters'] = json.load(open(OUT + '/monsters/index.json'))
    json.dump(m, open(OUT + '/manifest.json', 'w'), separators=(',', ':')); print('manifest', os.path.getsize(OUT + '/manifest.json') // 1024, 'KB', list(outfits), list(weapons), len(npcs), 'npcs')


if __name__ == '__main__': main()
