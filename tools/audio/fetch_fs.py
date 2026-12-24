#!/usr/bin/env python3
"""Download Freesound previews, checking the licence on each sound's own page. CC0 and CC BY only.
usage: fetch_fs.py <rawdir> <id> [<id> ...]
Writes <rawdir>/fs/<id>.ogg and keeps <rawdir>/fs/index.json (title, author, page, licence).
"""
import concurrent.futures as cf, html, json, os, re, sys, time, urllib.request

UA = {'User-Agent': 'asset-fetch/1.0'}

def get(url, tries=4):
    for i in range(tries):
        try:
            r = urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=60)
            return r.geturl(), r.read()
        except Exception:
            if i == tries - 1: raise
            time.sleep(2 + i * 3)

def one(out, sid):
    url, page = get('https://freesound.org/s/%s/' % sid)
    page = page.decode('utf-8', 'replace')
    lic = sorted(set(re.findall(r'creativecommons\.org/(publicdomain/zero/[0-9.]+|licenses/[a-z+-]+/[0-9.]+)', page)))
    ok = [l for l in lic if l.startswith('publicdomain/zero') or re.match(r'licenses/by/[0-9.]+$', l)]
    bad = [l for l in lic if l not in ok]
    if not ok or bad:
        return sid, None, 'licence not acceptable: %s' % lic
    name = 'CC0' if ok[0].startswith('publicdomain') else 'CC BY ' + ok[0].rsplit('/', 1)[1]
    m = re.search(r'https://cdn\.freesound\.org/previews/\d+/%s_\d+-hq\.ogg' % sid, page) \
        or re.search(r'https://cdn\.freesound\.org/previews/\d+/%s_\d+-[lh]q\.(?:ogg|mp3)' % sid, page)
    if not m: return sid, None, 'no preview'
    _, data = get(m.group(0).replace('-lq.', '-hq.'))
    open(os.path.join(out, sid + '.ogg'), 'wb').write(data)
    t = re.search(r'<meta property="og:title" content="([^"]*)"', page)
    author = re.search(r'/people/([^/]+)/sounds/', url)
    return sid, dict(title=html.unescape(t.group(1)) if t else sid, author=urllib.request.unquote(author.group(1)) if author else '?',
                     page=url, license=name), None

def main():
    out = os.path.join(sys.argv[1], 'fs')
    os.makedirs(out, exist_ok=True)
    idx_path = os.path.join(out, 'index.json')
    idx = json.load(open(idx_path)) if os.path.exists(idx_path) else {}
    want = [s for s in sys.argv[2:] if s not in idx or not os.path.exists(os.path.join(out, s + '.ogg'))]
    with cf.ThreadPoolExecutor(4) as ex:
        futs = {ex.submit(one, out, s): s for s in want}
        for f in cf.as_completed(futs):
            try:
                sid, meta, err = f.result()
            except Exception as e:
                print('FAIL', futs[f], e); continue
            if meta:
                idx[sid] = meta
                json.dump(idx, open(idx_path, 'w'), indent=1, sort_keys=True)
                print('ok', sid, meta['license'], meta['author'], '|', meta['title'][:60])
            else:
                print('SKIP', sid, err)

if __name__ == '__main__':
    main()
