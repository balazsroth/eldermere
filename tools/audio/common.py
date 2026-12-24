"""Output folder, manifest and credits handling shared by the build scripts."""
import glob, json, os
from sources import PACKS

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
OUT = os.path.join(ROOT, 'public', 'assets', 'audio')
RAW = os.environ.get('AUDIO_RAW', '/tmp/claude-0/s/076306337769/scratchpad/audio/raw')
CREDITS = os.path.join(HERE, 'credits')

def read_manifest():
    p = os.path.join(OUT, 'manifest.json')
    if os.path.exists(p): return json.load(open(p))
    return {'version': 1, 'groups': {}, 'sounds': {}, 'music': {}, 'beds': {}}

def write_manifest(m):
    os.makedirs(OUT, exist_ok=True)
    tmp = os.path.join(OUT, 'manifest.json.tmp')
    json.dump(m, open(tmp, 'w'), separators=(',', ':'), sort_keys=True)
    os.replace(tmp, os.path.join(OUT, 'manifest.json'))

def write_credits(part, used, extra=()):
    """used: source key -> set of ids. Merges every part into docs/credits/audio.json."""
    os.makedirs(CREDITS, exist_ok=True)
    idx_path = os.path.join(RAW, 'fs', 'index.json')
    idx = json.load(open(idx_path)) if os.path.exists(idx_path) else {}
    entries = []
    for key, ids in sorted(used.items()):
        kind, ref = key.split(':', 1)
        if kind == 'fs':
            e = idx[ref]
            name, author, source, lic = e['title'], e['author'], e['page'], e['license']
        else:
            name, author, source, lic = PACKS[ref]
        entries.append(dict(name=name, author=author, source=source, license=lic, usedFor=sorted(ids)))
    entries.extend(extra)
    json.dump(entries, open(os.path.join(CREDITS, part + '.json'), 'w'), indent=1, ensure_ascii=False)
    merged = {}
    for f in sorted(glob.glob(os.path.join(CREDITS, '*.json'))):
        for e in json.load(open(f)):
            have = merged.get(e['source'])
            if have: have['usedFor'] = sorted(set(have['usedFor']) | set(e['usedFor']))
            else: merged[e['source']] = dict(e)
    out = sorted(merged.values(), key=lambda e: (e['license'], e['author'].lower(), e['name']))
    for e in out:
        e['usedFor'] = ', '.join(e['usedFor']) if isinstance(e['usedFor'], list) else e['usedFor']
    os.makedirs(os.path.join(ROOT, 'docs', 'credits'), exist_ok=True)
    json.dump(out, open(os.path.join(ROOT, 'docs', 'credits', 'audio.json'), 'w'), indent=1, ensure_ascii=False)
