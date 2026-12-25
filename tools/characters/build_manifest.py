"""Writes public/assets/characters/manifest.json: option lists, looks, weapons, NPCs. Reads the per-asset JSON notes left by the other builders."""
import os, json, glob, colorsys
OUT = os.path.join(os.path.dirname(__file__), '../../public/assets/characters')
RACES = ['human', 'elf', 'dwarf', 'halfling', 'orc']


def srgb(h): c = [int(h[i:i + 2], 16) / 255 for i in (1, 3, 5)]; return [x / 12.92 if x <= .04045 else ((x + .055) / 1.055) ** 2.4 for x in c]


def tone(h, g=1., hu='', en=''): return dict(color=h, name=dict(hu=hu, en=en), tone=[round(x, 4) for x in srgb(h)], gamma=g)


T = lambda hu, en: dict(hu=hu, en=en)
SKINS = {
    'human': [tone('#c39372', 1.08, 'Világos', 'Fair'), tone('#c08e6b', 1.05, 'Napbarnított', 'Sun-browned'), tone('#ab7a56', 1.1, 'Olíva', 'Olive'), tone('#8d6143', 1.15, 'Bronz', 'Bronze'), tone('#6e4831', 1.2, 'Barna', 'Brown'), tone('#4c3223', 1.2, 'Sötétbarna', 'Dark brown'), tone('#33221a', 1.2, 'Ébenfa', 'Ebony'), tone('#cda389', 1.05, 'Sápadt', 'Pale')],
    'elf': [tone('#bb9074', 1.05, 'Hajnalfény', 'Dawnlight'), tone('#b78d6b', 1.05, 'Mézszín', 'Honey'), tone('#b7977c', 1., 'Homok', 'Sand'), tone('#946f52', 1.05, 'Őszi levél', 'Autumn leaf'), tone('#b7a7ab', .9, 'Holdfény', 'Moonlight'), tone('#634738', 1.1, 'Tölgykéreg', 'Oak bark'), tone('#8f8b9f', .9, 'Alkonyat', 'Twilight')],
    'dwarf': [tone('#c08a6a', 1.1, 'Kohófény', 'Forge-lit'), tone('#ad7455', 1.15, 'Agyag', 'Clay'), tone('#9c644a', 1.15, 'Vörösréz', 'Copper'), tone('#cc9d7e', 1.1, 'Homokkő', 'Sandstone'), tone('#774c36', 1.2, 'Barnaföld', 'Umber'), tone('#523629', 1.2, 'Bazalt', 'Basalt')],
    'halfling': [tone('#c59674', 1.05, 'Zsemle', 'Bread crust'), tone('#b3815e', 1.1, 'Mogyoró', 'Hazelnut'), tone('#d0a688', 1.05, 'Búza', 'Wheat'), tone('#946646', 1.1, 'Gesztenye', 'Chestnut'), tone('#6b4631', 1.15, 'Dió', 'Walnut'), tone('#493022', 1.2, 'Barna föld', 'Dark soil')],
    'orc': [tone('#5e6147', 1.1, 'Mohazöld', 'Moss green'), tone('#4f5342', 1.1, 'Hágózöld', 'Pass green'), tone('#414a3c', 1.15, 'Fenyőzöld', 'Pine green'), tone('#696956', 1.1, 'Zuzmó', 'Lichen'), tone('#5a5750', 1.1, 'Szürke kő', 'Grey stone'), tone('#363c32', 1.2, 'Mély erdő', 'Deep forest')],
}
for t in SKINS['orc']: t['tone'] = [round(x / (m / r) ** t['gamma'], 4) for x, m, r in zip(t['tone'], (.122, .141, .072), (.62, .37, .25))]      # the orc skin is painted green already
C = lambda h, hu, en: dict(color=h, name=T(hu, en))
HAIR = [C('#120e0c', 'Hollófekete', 'Raven black'), C('#2a1a12', 'Sötétbarna', 'Dark brown'), C('#45291a', 'Barna', 'Brown'), C('#6b3f22', 'Gesztenye', 'Chestnut'), C('#8f5a2c', 'Világosbarna', 'Light brown'), C('#b98645', 'Mézszőke', 'Honey blond'), C('#d8b777', 'Szőke', 'Blond'), C('#8c3b1c', 'Rezes', 'Copper'), C('#b3522a', 'Vörös', 'Red'), C('#77716b', 'Deres', 'Grizzled'), C('#c9c4bb', 'Ősz', 'Silver'), C('#ece7dc', 'Hófehér', 'Snow white'), C('#5d6e86', 'Tókék', 'Mere blue'), C('#2f4238', 'Hínárzöld', 'Weed green')]
EYES = [C('#5b3a20', 'Barna', 'Brown'), C('#7a5a2c', 'Mogyoró', 'Hazel'), C('#4c7a50', 'Zöld', 'Green'), C('#5d86a8', 'Kék', 'Blue'), C('#8ba3ad', 'Szürke', 'Grey'), C('#3c5f94', 'Mélykék', 'Deep blue'), C('#8a7a3a', 'Olajzöld', 'Olive'), C('#a8762c', 'Borostyán', 'Amber'), C('#7d5aa0', 'Ibolya', 'Violet'), C('#a33a2a', 'Parázs', 'Ember')]
FACES = dict(m=[T('Nyílt arc', 'Open face'), T('Viharvert', 'Weathered'), T('Szögletes', 'Square-jawed'), T('Keskeny', 'Narrow')], f=[T('Nyílt arc', 'Open face'), T('Viharvert', 'Weathered'), T('Magas arccsont', 'High cheekbones'), T('Kerek', 'Round')])
HAIRS = dict(none=T('Kopasz', 'Bald'), crop=T('Rövidre nyírt', 'Cropped'), parted=T('Elválasztott', 'Side parting'), swept=T('Hátrafésült', 'Swept back'), shoulder=T('Vállig érő', 'Shoulder length'), long=T('Hosszú', 'Long'), topknot=T('Hátrakötött', 'Tied back'), ponytail=T('Lófarok', 'Ponytail'), bun=T('Konty', 'Bun'), braid=T('Varkocs', 'Braid'), bob=T('Bubi', 'Bob'), curly=T('Göndör', 'Curly'), crest=T('Taréj', 'Crest'))
BEARDS = dict(none=T('Nincs', 'None'), stubble=T('Borosta', 'Stubble'), short=T('Rövid szakáll', 'Short beard'), full=T('Teli szakáll', 'Full beard'), long=T('Hosszú szakáll', 'Long beard'), goatee=T('Kecskeszakáll', 'Goatee'), moustache=T('Bajusz', 'Moustache'), braided=T('Fonott szakáll', 'Braided beard'))
SETS = {'m': ['m_young', 'm_mid', 'm_old'], 'f': ['f_young', 'f_mid', 'f_old']}


def halve():
    """Roughness and dye masks are never shown above half size, so they are not stored larger"""
    from PIL import Image
    for f in glob.glob(OUT + '/*/*_arm.webp') + glob.glob(OUT + '/*/*_mask.webp'):
        im = Image.open(f); n = max(im.size)
        if n > 1024: im.load(); im.resize((im.width * 1024 // n, im.height * 1024 // n), Image.LANCZOS).save(f, quality=86, method=6)
    for f in glob.glob(OUT + '/*/*_normal.webp'):
        im = Image.open(f)
        if 'rock' not in f and os.path.getsize(f) > .150 * im.width * im.height: im.load(); im.save(f, quality=80, method=6)          # once: the result is below the limit


def main():
    halve()
    notes = lambda k: {j['id']: j for j in (json.load(open(f)) for f in sorted(glob.glob(f'{OUT}/{k}/*.json')))}
    hair = json.load(open(OUT + '/hair/index.json')) if os.path.exists(OUT + '/hair/index.json') else dict(hair=dict(m=['none'], f=['none']), beards=dict(m=['none', 'stubble'], f=['none']))
    outfits = notes('outfit'); npcs = json.load(open(os.path.join(os.path.dirname(__file__), 'npcs.json'))) if os.path.exists(os.path.join(os.path.dirname(__file__), 'npcs.json')) else {}
    weapons = {k: v for k, v in notes('weapons').items()}; npcs = {k: v for k, v in npcs.items() if v['outfit'] in outfits}
    skinset = {}
    for r in RACES:
        for b in 'mf': s = SETS[b]; skinset[f'{r}_{b}'] = {'human': s, 'elf': [s[0]], 'dwarf': [s[1], s[2]], 'halfling': [s[1], s[2]], 'orc': ['orc']}[r]
    cls = {k: [d[0] for d in o['dyes']] for k, o in outfits.items()}
    named = lambda ids, names: [dict(id=i, name=names[i]) for i in ids]
    look = lambda b: dict(faces=[dict(id=i, name=n) for i, n in enumerate(FACES[b])], hairs=named(hair['hair'][b], HAIRS), beards=named(hair['beards'][b], BEARDS))
    ap = dict(faces=4, hairColors=HAIR, eyes=EYES, dyes=cls.get('wizard', ['#223a7a']), races={r: dict(skins=SKINS[r], m=look('m'), f=look('f')) for r in RACES}, classDyes={k: [dict(color=d[0], name=dict(hu=d[2], en=d[3]) if len(d) > 3 else None) for d in outfits[k]['dyes']] for k in cls})
    # what is really on disk: the game falls back to the nearest finished look for anything else
    stem = lambda f: os.path.basename(f)[:-4]; bodies = [k for k in skinset if os.path.exists(f'{OUT}/body/body_{k}.glb')]; wears = {k: [b for b in bodies if os.path.exists(f'{OUT}/outfit/{k}_{b}.glb') and b in outfits[k].get('chains', {})] for k in outfits}
    bearded = [b for b in bodies if b.endswith('_m') and all(os.path.exists(f'{OUT}/hair/beard_{x}_{b}.glb') for x in hair['beards']['m'] if x not in ('none', 'stubble'))]; m = dict(version=1, bodies=bodies, bearded=bearded, wears=wears, appearance=ap, skins=SKINS, skinSet=skinset, hairColors=ap['hairColors'], eyes=ap['eyes'], hair=hair['hair'], beards=hair['beards'], outfits=outfits, weapons=weapons, npcs=npcs)
    if os.path.exists(OUT + '/monsters/index.json'): m['monsters'] = json.load(open(OUT + '/monsters/index.json'))
    json.dump(m, open(OUT + '/manifest.json', 'w'), separators=(',', ':')); print('manifest', os.path.getsize(OUT + '/manifest.json') // 1024, 'KB', list(outfits), list(weapons), len(npcs), 'npcs')


if __name__ == '__main__': main()
