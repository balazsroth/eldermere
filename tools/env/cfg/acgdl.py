import urllib.request,os,sys,zipfile,io
UA={'User-Agent':'Mozilla/5.0 asset-tool'}
B='/tmp/claude-0/s/076306337769/scratchpad/envassets/raw/a/'
for i in sys.argv[1:]:
    d=B+i+'/'
    if os.path.exists(d+'ok'): continue
    os.makedirs(d,exist_ok=True)
    try: z=zipfile.ZipFile(io.BytesIO(urllib.request.urlopen(urllib.request.Request(f'https://ambientcg.com/get?file={i}_2K-JPG.zip',headers=UA),timeout=300).read()))
    except Exception as e: print('ERR',i,e); continue
    m={'Color':'alb','NormalGL':'nor','Roughness':'rough','AmbientOcclusion':'ao','Displacement':'disp','Metalness':'metal','Opacity':'alpha'}
    for n in z.namelist():
        for k,o in m.items():
            if n.endswith('_'+k+'.jpg'): open(d+o+'.jpg','wb').write(z.read(n))
    open(d+'ok','w').write('1'); print('ok',i,os.listdir(d),flush=True)
