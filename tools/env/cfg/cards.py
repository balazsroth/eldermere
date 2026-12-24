# bakes ground cover side-view cards
import sys,os,json,numpy as np
sys.path.insert(0,'/tmp/claude-0/s/076306337769/scratchpad/envassets/py')
import bake; from insp import load
B='/tmp/claude-0/s/076306337769/scratchpad/envassets/'; M=B+'raw/m/'
_c={}
def nodes(m):
    if m not in _c:
        _c[m]={}
        for p in load(m): _c[m].setdefault(p['node'].replace('_LOD0','').replace(m+'_',''),[]).append(p)
    return _c[m]
def tex(m,mat,dry=False):
    d=M+f'{m}/textures/'; 
    for n in (mat,m):
        if os.path.exists(d+n+'_diff_2k.jpg'): 
            if dry:
                a=B+f'drytex/{n}'; os.makedirs(B+'drytex',exist_ok=True)
                if not os.path.exists(a+'_diff_2k.jpg'):
                    os.symlink(d+n+'_dry_diff_2k.jpg',a+'_diff_2k.jpg'); os.symlink(d+n+'_nor_gl_2k.jpg',a+'_nor_gl_2k.jpg'); os.symlink(d+n+'_alpha_2k.png',a+'_alpha_2k.png')
                return a
            return d+n
    raise Exception((m,mat))
def inst(rng,m,names,n,w,scale,depth=.16,tilt=.18,dry=False,x=None):
    out=[]
    for i in range(n):
        nm=names[rng.integers(len(names))]; s=scale*rng.uniform(.75,1.2); a=rng.uniform(0,6.283); c,ss=np.cos(a),np.sin(a); Ry=np.array([[c,0,ss],[0,1,0],[-ss,0,c]]); t=rng.normal(0,tilt); c,ss=np.cos(t),np.sin(t); Rz=np.array([[c,-ss,0],[ss,c,0],[0,0,1]]); t=rng.normal(0,tilt); c,ss=np.cos(t),np.sin(t); Rx=np.array([[1,0,0],[0,c,-ss],[0,ss,c]])
        R=(Rz@Rx@Ry).astype(np.float32); px=(rng.uniform(-.5,.5)*w if x is None else rng.normal(0,x)); at=np.array([px,-.01,rng.uniform(-depth,depth)],np.float32)
        for p in nodes(m)[nm]:
            q=p['pos']; f=q[q[:,1]<np.percentile(q[:,1],8)].mean(0); f[1]=q[:,1].min(); out.append(((q-f)@R.T*s+at,p['nor']@R.T,p['uv'],p['idx'].reshape(-1,3),tex(m,p['mat'],dry)))
    return out
def merge(ls):
    g={}
    for p in ls: g.setdefault(p[4],[]).append(p)
    r=[]
    for t,q in g.items():
        o=np.cumsum([0]+[len(p[0]) for p in q]); r.append((np.concatenate([p[0] for p in q]),np.concatenate([p[1] for p in q]),np.concatenate([p[2] for p in q]),np.concatenate([p[3]+o[i] for i,p in enumerate(q)]),t))
    return r
def reeds(rng,n,w,h):
    # long blades that borrow the uv of one scanned grass blade
    out=[]; g=nodes('grass_medium_01')['tall_a'][0]
    from insp import comps
    nc,vl,tl=comps(g); k=np.argmax([np.ptp(g['pos'][vl==c][:,1]) for c in range(nc)]); v=vl==k; uv=g['uv'][v]; y=g['pos'][v][:,1]
    a,b=uv[np.argmin(y)],uv[np.argmax(y)]; ax=b-a; L=np.linalg.norm(ax); ax/=L; pr=(uv-a)@np.array([-ax[1],ax[0]]); hw=max(np.abs(np.percentile(pr,[10,90])))*.9; per=np.array([-ax[1],ax[0]])
    T=tex('grass_medium_01','x')
    for i in range(n):
        H=h*rng.uniform(.55,1.0); x0=rng.normal(0,w*.2); z0=rng.uniform(-.12,.12); lean=rng.normal(0,.16); curl=rng.normal(0,.22); wd=rng.uniform(.008,.015); s=np.linspace(0,1,12); cx=x0+lean*H*s+curl*H*s**3; cy=H*(s-.12*abs(curl)*s**3); 
        prof=wd*np.minimum(1,(1-s)*3.2+.04); face=rng.uniform(.45,1); P=np.concatenate([np.stack([cx-prof*face,cy,z0+prof*.4],-1),np.stack([cx+prof*face,cy,z0-prof*.4],-1)]).astype(np.float32); N=np.tile([0,0,1.],(24,1)).astype(np.float32)
        U=np.concatenate([a+ax*L*(s*.9+.03)[:,None]-per*hw*.7,a+ax*L*(s*.9+.03)[:,None]+per*hw*.7]).astype(np.float32); I=np.array([[j,j+12,j+13,j,j+13,j+1] for j in range(11)]).reshape(-1,3).copy(); out.append((P,N,U,I,T))
    # cat tails
    BR=M+'island_tree_01/textures/island_tree_01_branches'
    BR2=M+'jacaranda_tree/textures/jacaranda_tree_branches'
    for i in range(7):
        H=h*rng.uniform(.72,.97); x0=rng.normal(0,w*.2); lean=rng.normal(0,.08); 
        for r0,r1,y0,y1,t in((.0035,.003,0,H,BR),(.013,.013,H*.84,H*.95,BR2)):
            a_=np.linspace(0,6.283,9); s=np.linspace(0,1,8); R=(r0+(r1-r0)*s) if t is BR else r0*np.minimum(1,np.minimum(s,1-s)*9+.35)
            yy=y0+(y1-y0)*s; P=np.stack([x0+lean*yy[:,None]+R[:,None]*np.cos(a_),np.repeat(yy[:,None],9,1),R[:,None]*np.sin(a_)],-1).reshape(-1,3).astype(np.float32); N=np.stack([np.tile(np.cos(a_),8),0*np.zeros(72),np.tile(np.sin(a_),8)],-1).astype(np.float32); U=np.stack([np.tile(a_/6.283*.15,8),np.repeat(s*.6,9)],-1).astype(np.float32)
            I=np.array([[j*9+k,j*9+k+1,j*9+k+10,j*9+k,j*9+k+10,j*9+k+9] for j in range(7) for k in range(8)]).reshape(-1,3); out.append((P,N,U,I,t))
    return out
r=np.random.default_rng
G='grass_medium_01'; G2='grass_medium_02'
S={
 'lush_a':(1.0,.42,lambda:inst(r(1),G,['mid_a','mid_b','mid_c','large_a','large_b','small_a'],30,.86,1.75)),
 'lush_b':(1.0,.42,lambda:inst(r(2),G2,['a','b','c','d'],34,.86,1.45)+inst(r(3),G,['mid_a','tall_b'],8,.8,1.5)),
 'tall_a':(1.0,.66,lambda:inst(r(4),G,['tall_a','tall_b','tall_c'],60,.84,1.95)+inst(r(5),G,['mid_a','mid_b'],14,.8,1.5)),
 'tall_b':(1.0,.66,lambda:inst(r(6),G2,['e','d','c'],26,.82,1.45)+inst(r(7),G,['tall_a','tall_c'],20,.8,1.9)),
 'dry_a':(1.0,.66,lambda:inst(r(8),G,['tall_a','tall_b','tall_c'],46,.84,2.0,dry=True)+inst(r(9),G2,['e','d'],10,.8,1.4,dry=True)),
 'dry_b':(1.0,.5,lambda:inst(r(10),G2,['b','c','d'],26,.84,1.6,dry=True)+inst(r(11),G,['mid_a','tall_b'],16,.82,1.6)),
 'flower_blue':(1.0,.6,lambda:inst(r(12),'flower_heliophila',['small','medium'],5,.7,1.35,tilt=.08)+inst(r(13),G,['mid_a','mid_b','tall_b'],22,.86,1.6)),
 'flower_white':(1.0,.5,lambda:inst(r(14),'periwinkle_plant',['01','02','03','04','06'],9,.8,1.2,tilt=.1)+inst(r(15),G,['mid_a','mid_b','small_a'],20,.86,1.6)),
 'flower_yellow':(1.0,.42,lambda:inst(r(16),'celandine_01',['a','b','c','d','e'],12,.8,1.7,tilt=.1)+inst(r(17),'dandelion_01',['a','b'],2,.6,1.7,tilt=.05)+inst(r(18),G,['mid_a','small_a','small_b'],18,.86,1.5)),
 'nettle':(.9,.8,lambda:inst(r(19),'nettle_plant',['tall_a','tall_b','medium_a','medium_b'],22,.66,3.1,tilt=.1)),
 'reeds':(1.2,2.1,lambda:reeds(r(20),64,1.1,2.05)),
 'weeds':(.8,.6,lambda:inst(r(21),'shrub_03',['a','b','c','d'],16,.6,1.4,tilt=.12)+inst(r(22),G,['mid_a','small_a'],10,.7,1.6)),
}
if __name__=='__main__':
    ppm,spp=float(sys.argv[1]),int(sys.argv[2]); only=sys.argv[3:]; out=B+'cards/'; os.makedirs(out,exist_ok=True)
    for k,(w,h,f) in S.items():
        if only and k not in only: continue
        parts=merge(f()); 
        for mode in 'an':
            bake.reset(); bake.build(parts,mode,.75,.12); bake.shoot(0,h/2,w,h,int(ppm*max(w,h)),out+f'{k}_{mode}.png',spp)
        print('CARD',k,sum(len(p[3]) for p in parts),flush=True)
