import sys; sys.path.insert(0,'/tmp/claude-0/s/076306337769/scratchpad/envassets/py')
import dl_common as C, concurrent.futures as cf
want={'Diffuse':'alb','nor_gl':'nor','Rough':'rough','AO':'ao','Displacement':'disp'}
def one(i):
    f=C.info(i); d=C.B+'raw/t/'+i+'/'
    for k,o in want.items():
        kk=[x for x in f if x.lower()==k.lower()]
        if not kk and k=='Diffuse': kk=[x for x in f if x.lower() in('diff','col','col1','col_1','color','diffuse')or x.lower().startswith('col')]
        if not kk: print('missing',i,k,list(f)); continue
        e=f[kk[0]]['2k']; 
        fmt='png' if (o in('disp',) and 'png' in e) else 'jpg'
        if fmt not in e: fmt=list(e)[0]
        C.fetch(e[fmt]['url'],d+o+'.'+fmt,e[fmt]['size'])
    print('ok',i,flush=True)
with cf.ThreadPoolExecutor(4) as ex:
    for i in sys.argv[1:]: ex.submit(one,i)
