# composes dense conifer branch sprays from scanned branches and bakes them
import sys,os,json,numpy as np
sys.path.insert(0,'/tmp/claude-0/s/076306337769/scratchpad/envassets/py')
from insp import load; import bake
from scipy.spatial import cKDTree
B='/tmp/claude-0/s/076306337769/scratchpad/envassets/'
kind=sys.argv[1]; spp=int(sys.argv[2]); scale=float(sys.argv[3])
CFG={'fir':('fir_sapling_medium','fir_sapling_medium_a_LOD0','fir_sapling_medium_branches','fir_sapling_medium_twigs','fsm.npz','fir_sapling_medium_branches','fir_sapling_medium_twigs'),
     'pine':('pine_tree_01','pine_tree_01_b_LOD0','pine_tree_01_bark','pine_tree_01_twig','pine.npz','pine_tree_01_bark','pine_tree_01_twig')}[kind]
i,node,bmat,tmat,npz,btex,ttex=CFG; D=B+f'raw/m/{i}/textures/'
ps={p['mat']:p for p in load(i) if p['node']==node}; b,t=ps[bmat],ps[tmat]; z=np.load(B+npz)
trk=cKDTree(b['pos'][z['bv']==z['trunk']])
def unit(k):
    bp=b['pos'][z['bv']==k]; d,_=trk.query(bp); base=bp[d<=np.percentile(d,6)].mean(0); tip=bp[d>=np.percentile(d,97)].mean(0)
    X=tip-base; L=np.linalg.norm(X); X/=L; U=np.array([0,1.,0]); U-=X*U.dot(X); U/=np.linalg.norm(U); S=np.cross(U,X); R=np.stack([X,S,U]).astype(np.float32)
    out=[]
    for p,sel,tex in((b,b['idx'].reshape(-1,3)[z['bt']==k],btex),(t,t['idx'].reshape(-1,3)[z['own'][z['tt']]==k],ttex)):
        u,inv=np.unique(sel,return_inverse=True); pos=((p['pos'][u]-base)@R.T)
        # drop stray twigs far from the axis or behind the base
        tri=inv.reshape(-1,3); c=pos[tri].mean(1); keep=(c[:,0]>-.05)&(np.abs(c[:,1])<.75*max(.45,L*.33))&(np.abs(c[:,2])<.45); tri=tri[keep]
        out.append([pos,p['nor'][u]@R.T,p['uv'][u],tri,D+tex])
    q=np.concatenate([o[0][np.unique(o[3])] for o in out]); LL=np.percentile(q[:,0],99.5)
    for o in out: o[0]=o[0]/LL
    return out
def place(u,ang,scale,at,flip,twist=0,tilt=0):
    c,s=np.cos(ang),np.sin(ang); Rz=np.array([[c,-s,0],[s,c,0],[0,0,1]]); c,s=np.cos(twist),np.sin(twist); Rx=np.array([[1,0,0],[0,c,-s],[0,s,c]])
    c,s=np.cos(tilt),np.sin(tilt); Ry=np.array([[c,0,s],[0,1,0],[-s,0,c]]); F=np.diag([1,-1 if flip else 1,1]); M=(Rz@Ry@Rx@F).astype(np.float32)
    r=[]
    for pos,nor,uv,tri,tex in u:
        r.append([pos@M.T*scale+np.array(at,np.float32),nor@M.T,uv,tri[:,::-1] if flip else tri,tex])
    return r
def merge(ls):
    g={}
    for l in ls:
        for p in l: g.setdefault(p[4],[]).append(p)
    out=[]
    for tex,q in g.items():
        o=0; P=[];N=[];V=[];T=[]
        for p in q: P.append(p[0]);N.append(p[1]);V.append(p[2]);T.append(p[3]+o); o+=len(p[0])
        out.append((np.concatenate(P),np.concatenate(N),np.concatenate(V),np.concatenate(T),tex))
    return out
rng=np.random.default_rng(5)
def composite(axis,lats,L,W,n,start=.1,ang=(62,40),taper=1.0,shape=None):
    ls=[place(U[axis],0,L,(0,0,0),False)]
    for j in range(n):
        q=(j+.5)/n; x=(start+(.93-start)*q); side=1 if j%2 else -1
        w=W*(shape(q) if shape else ((1-q)**.8*.93+.07)*min(1,.55+q*4))*rng.uniform(.85,1.12)
        a=np.radians(ang[0]+(ang[1]-ang[0])*q+rng.uniform(-7,7))*side
        ls.append(place(U[lats[rng.integers(len(lats))]],a,w,(x*L,0,rng.uniform(-.03,.03)),rng.random()<.5,rng.uniform(-.5,.5),rng.uniform(-.1,.22)))
    return merge(ls)
if kind=='fir':
    U={k:unit(k) for k in (7,0,11,33,52,57,63,68)}
    A={'big_a':composite(33,[52,57,7,11,0],3.2,1.35,32,.06,(64,34)),'big_b':composite(11,[52,57,7,33,0],3.0,1.2,28,.09,(58,32)),
       'mid_a':composite(52,[57,63,52],1.7,.85,16,.1,(60,34)),'mid_b':composite(57,[63,52],1.5,.72,13,.12,(56,32)),'tip':composite(63,[68,63],1.0,.42,9,.1,(50,30))}
else:
    U={k:unit(k) for k in (219,225,1,207,126,14)}
    sh=lambda q:(.5+.5*np.sin(np.pi*min(1,q*.9+.2)))*(1-.45*q**3)
    A={'big_a':composite(225,[219,1,207,126],2.6,1.25,13,.22,(62,26),shape=sh),'big_b':composite(14,[219,1,207,14],2.4,1.1,11,.25,(58,26),shape=sh),
       'mid_a':composite(207,[219,1,126],1.6,.85,7,.25,shape=sh),'mid_b':composite(219,[1,126],1.4,.7,6,.3,shape=sh),'tip':composite(1,[219,126],.95,.42,4,.3,shape=sh)}
out=B+f'atl_{kind}/'; os.makedirs(out,exist_ok=True); meta={}
for name,parts in A.items():
    q=np.concatenate([p[0][np.unique(p[3])] for p in parts]); lo=np.percentile(q,.02,0); hi=np.percentile(q,99.98,0)
    h=2*max(-lo[1],hi[1]); w=hi[0]+.03; m=.015*w
    meta[name]=[float(w+m),float(h+2*m),int(sum(len(p[3]) for p in parts))]; w,h=meta[name][:2]
    for mode in 'an':
        bake.reset(); bake.build(parts,mode,.6,.15); bake.shoot(w/2-.03,0,w,h,int(620*scale*max(w,h)),out+f'{name}_{mode}.png',spp)
    print('SPRAY',name,meta[name],flush=True)
json.dump(meta,open(out+'meta.json','w'))
