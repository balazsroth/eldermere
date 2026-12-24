import json,sys,urllib.request,os,concurrent.futures as cf,time
B='/tmp/claude-0/s/076306337769/scratchpad/envassets/'
UA={'User-Agent':'Mozilla/5.0 asset-tool'}
def fetch(u,p,size=None):
    if os.path.exists(p) and (size is None or os.path.getsize(p)==size): return
    os.makedirs(os.path.dirname(p),exist_ok=True)
    for t in range(4):
        try:
            with urllib.request.urlopen(urllib.request.Request(u,headers=UA),timeout=120) as r, open(p+'.part','wb') as f:
                while True:
                    b=r.read(1<<20)
                    if not b: break
                    f.write(b)
            os.rename(p+'.part',p); return
        except Exception as e:
            print('retry',u,e,flush=True); time.sleep(2)
    print('FAIL',u,flush=True)
def info(i):
    p=B+'files/'+i+'.json'
    if not os.path.exists(p): fetch('https://api.polyhaven.com/files/'+i,p)
    return json.load(open(p))
def model(i,res):
    g=info(i)['gltf'][res]['gltf']; d=B+'raw/m/'+i+'/'
    jobs=[(g['url'],d+i+'.gltf',g['size'])]
    for n,x in g['include'].items():
        assert '..' not in n
        jobs.append((x['url'],d+n,x['size']))
    return jobs
mode=sys.argv[1]
if mode=='models':
    for a in sys.argv[2:]:
        i,_,res=a.partition(':'); res=res or '2k'
        try: jobs=model(i,res)
        except Exception as e: print('ERR',i,e,flush=True); continue
        with cf.ThreadPoolExecutor(5) as ex: list(ex.map(lambda j:fetch(*j),jobs))
        print('ok',i,flush=True)
