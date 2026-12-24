# bakes leaf clump cards from scanned broadleaf crowns
import sys,os,json,numpy as np
sys.path.insert(0,'/tmp/claude-0/s/076306337769/scratchpad/envassets/py')
import bake; from insp import load,comps
B='/tmp/claude-0/s/076306337769/scratchpad/envassets/'
SRC={'elm':('tree_small_02','tree_small_02_LOD0',{'tree_small_02_leaves':'tree_small_02_leaves','tree_small_02_branches':'tree_small_02_branch'},.36),
     'oak':('island_tree_01','island_tree_01_LOD0',{'island_tree_01_leaves':'island_tree_01_leaves','island_tree_01_branches':'island_tree_01_branches'},.42),
     'ash':('jacaranda_tree','jacaranda_tree_LOD0',{'jacaranda_tree_leaves':'jacaranda_tree_leaves','jacaranda_tree_branches':'jacaranda_tree_branches'},.85)}
kind,px,spp,n=sys.argv[1],int(sys.argv[2]),int(sys.argv[3]),int(sys.argv[4]); pick=[int(x) for x in sys.argv[5].split(',')] if len(sys.argv)>5 else None
i,node,texm,R=SRC[kind]; D=B+f'raw/m/{i}/textures/'
ps=[p for p in load(i) if p['node']==node and p['mat'] in texm]; leaf=[p for p in ps if 'leaves' in p['mat']][0]
nc,vl,tl=comps(leaf); c=np.zeros((nc,3)); np.add.at(c,vl,leaf['pos']); c/=np.bincount(vl)[:,None]
br=[p for p in ps if p is not leaf][0]; nb,bv,bt=comps(br); bc=np.zeros((nb,3)); np.add.at(bc,bv,br['pos']); bc/=np.bincount(bv)[:,None]; bext=np.array([0]*nb,float); 
mx=np.full((nb,3),-1e9); mn=-mx; np.maximum.at(mx,bv,br['pos']); np.minimum.at(mn,bv,br['pos']); bext=np.linalg.norm(mx-mn,axis=1)
ctr=np.median(c,0); rng=np.random.default_rng(11)
# candidate centres: leaves in the outer 25 percent of the crown with high local density
from scipy.spatial import cKDTree
kd=cKDTree(c); d=np.linalg.norm((c-ctr)/np.ptp(c,0),axis=1); cand=np.where(d>np.percentile(d,60))[0]; cand=rng.choice(cand,min(1500,len(cand)),False)
dens=np.array([len(q) for q in kd.query_ball_point(c[cand],R*.8)]); order=cand[np.argsort(-dens)]
sel=[]
for k in order:
    if all(np.linalg.norm(c[k]-c[j])>R*2.2 for j in sel): sel.append(k)
    if len(sel)>=n: break
out=B+f'clu_{kind}/'; os.makedirs(out,exist_ok=True)
for q,k in enumerate(sel):
    if pick is not None and q not in pick: continue
    o=c[kd.query_ball_point(c[k],R*.7)].mean(0); Z=o-ctr; Z[1]=abs(Z[1])*.5+.1; Z/=np.linalg.norm(Z); U=np.array([0,1.,0]); U-=Z*U.dot(Z); U/=np.linalg.norm(U); X=np.cross(U,Z); M=np.stack([X,U,Z]).astype(np.float32)
    f=lambda p:(p-o.astype(np.float32))@M.T
    lc=f(c); r=np.linalg.norm(lc*np.array([1,1,.7]),axis=1); jit=1+.22*np.sin(np.arctan2(lc[:,1],lc[:,0])*5+q)+rng.normal(0,.06,len(r)); keepp=np.clip(1.25-1.05*np.clip((r/R-.38)/.62,0,1)**1.1,.12,1); ok=(r<R*1.02*jit)&(rng.random(len(r))<keepp)
    lb=f(bc); okb=(np.linalg.norm(lb*np.array([1,1,.7]),axis=1)<R*.6)&(bext<R*1.3)
    parts=[(f(leaf['pos']),leaf['nor']@M.T,leaf['uv'],leaf['idx'].reshape(-1,3)[ok[tl]],D+texm[leaf['mat']]),(f(br['pos']),br['nor']@M.T,br['uv'],br['idx'].reshape(-1,3)[okb[bt]],D+texm[br['mat']])]
    P=parts[0][0][np.unique(parts[0][3])]; lo,hi=P.min(0),P.max(0); s=max(hi[0]-lo[0],hi[1]-lo[1])*1.02
    for mode in 'an':
        bake.reset(); bake.build(parts,mode,.7,R*.35); bake.shoot((lo[0]+hi[0])/2,(lo[1]+hi[1])/2,s,s,px,out+f'{q}_{mode}.png',spp)
    print('CLU',kind,q,'leaves',ok.sum(),'size',s,flush=True)
