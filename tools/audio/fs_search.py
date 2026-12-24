#!/usr/bin/env python3
"""Search Freesound (no login, no API key) restricted to CC0 or CC BY.
usage: fs_search.py [--by] [--min S] [--max S] [--n N] "query" ["query2" ...]
Prints: id  licence  seconds  downloads  rating  user  title  | description
"""
import argparse, html, re, sys, time, urllib.parse, urllib.request

UA = {'User-Agent': 'asset-fetch/1.0'}

def get(url):
    for i in range(3):
        try:
            return urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=40).read().decode('utf-8', 'replace')
        except Exception as e:
            if i == 2: raise
            time.sleep(2)

def attr(block, name):
    m = re.search(r'%s="([^"]*)"' % name, block)
    return html.unescape(m.group(1)) if m else ''

def search(q, lic, lo, hi, sort):
    f = 'license:"%s"' % lic
    if lo is not None or hi is not None:
        f += ' duration:[%s TO %s]' % (lo if lo is not None else 0, hi if hi is not None else '*')
    url = 'https://freesound.org/search/?' + urllib.parse.urlencode({'q': q, 'f': f, 's': sort})
    page = get(url)
    out = []
    # every result player carries data-sound-id; its description follows in the same card
    parts = page.split('class="bw-search__result')
    for part in parts[1:]:
        sid = attr(part, 'data-sound-id')
        if not sid: continue
        desc = ''
        m = re.search(r'line-clamp[^>]*>(.*?)</', part, re.S)
        if m: desc = ' '.join(html.unescape(re.sub('<[^>]+>', ' ', m.group(1))).split())
        rating = ''
        m = re.search(r'title="Average rating of ([0-9.]+)', part)
        if m: rating = m.group(1)
        out.append(dict(id=sid, user=attr(part, 'data-username'), title=attr(part, 'data-title'),
                        dur=float(attr(part, 'data-duration') or 0), dl=attr(part, 'data-num-downloads'),
                        rating=rating, desc=desc, ogg=attr(part, 'data-ogg')))
    return out

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('queries', nargs='+')
    ap.add_argument('--by', action='store_true', help='search CC BY instead of CC0')
    ap.add_argument('--min', type=float)
    ap.add_argument('--max', type=float)
    ap.add_argument('--n', type=int, default=10)
    ap.add_argument('--sort', default='Automatic by relevance')
    a = ap.parse_args()
    lic = 'Attribution' if a.by else 'Creative Commons 0'
    for q in a.queries:
        res = search(q, lic, a.min, a.max, a.sort)
        print('== %s [%s] %d hits' % (q, lic, len(res)))
        for r in res[:a.n]:
            print('%7s %6.1fs dl=%-6s %-4s %s | %s | %s' % (r['id'], r['dur'], r['dl'], r['rating'], r['user'], r['title'][:60], r['desc'][:110]))

if __name__ == '__main__':
    main()
