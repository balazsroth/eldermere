# finds branch tubes and assigns foliage comps; saves candidate sprays
import sys,numpy as np
sys.path.insert(0,'/tmp/claude-0/s/076306337769/scratchpad/envassets/py')
from insp import load,comps
from scipy.spatial import cKDTree
i,node,bmat,tmat,out=sys.argv[1:6]
ps={p['mat']:p for p in load(i) if p['node']==node}
b,t=ps[bmat],ps[tmat]
nb,bv,bt=comps(b); nt,tv,tt=comps(t)
print('branch comps',nb,'twig comps',nt)
cnt=np.bincount(bt); trunk=np.argmax([np.ptp(b['pos'][bv==c][:,1]) for c in range(nb)])
c=np.zeros((nt,3)); np.add.at(c,tv,t['pos']); c/=np.bincount(tv)[:,None]
ok=bv!=trunk; kd=cKDTree(b['pos'][ok]); lab=bv[ok]
_,j=kd.query(c); own=lab[j]
trk=b['pos'][bv==trunk]
info=[]
for k in range(nb):
    if k==trunk: continue
    v=b['pos'][bv==k]; r=np.hypot(v[:,0],v[:,2]) ; L=np.ptp(v,0); n=(own==k).sum()
    info.append((n,k,np.linalg.norm(L),v[:,1].min(),v[:,1].max()))
info.sort(reverse=True)
for x in info[:24]: print(x)
np.savez(out,own=own,tv=tv,tt=tt,bv=bv,bt=bt,trunk=trunk,info=np.array(info))
