# packs baked cards into atlases: python atlas.py ; writes png albedo(alpha) and normal, plus json rects (u0,v0,u1,v1 in glTF convention, v down) and metre sizes
import numpy as np,json,os
from PIL import Image
from scipy import ndimage as nd
B='/tmp/claude-0/s/076306337769/scratchpad/envassets/'
def prep(p,grade,nstr=.55):
    a=np.asarray(Image.open(p+'_a.png').convert('RGBA')).astype(np.float32)/255; n=np.asarray(Image.open(p+'_n.png').convert('RGBA')).astype(np.float32)/255
    return a,n
def bleed(rgb,al):
    # push edge colours outward so mips do not pick up black
    out=rgb.copy(); w=(al>.35).astype(np.float32); acc=rgb*w[...,None]; 
    fin=np.zeros_like(rgb); done=w.copy(); fin[w>0]=rgb[w>0]
    for s in (1.5,4,12,40):
        b=np.stack([nd.gaussian_filter(acc[...,i],s) for i in range(3)],-1); bw=nd.gaussian_filter(w,s); c=b/np.maximum(bw,1e-5)[...,None]
        m=(done<.5)&(bw>.01); fin[m]=c[m]; done[m]=1
    m=done<.5; fin[m]=(acc.sum((0,1))/w.sum()); return fin
def make(name,items,W,H,grade,dil=1):
    A=np.zeros((H,W,4),np.float32); N=np.zeros((H,W,3),np.float32); N[...,2]=1; N[...,:2]=.5; rects={}
    for key,path,x,y,w,h,m in items:
        a=Image.open(path+'_a.png').convert('RGBA'); n=Image.open(path+'_n.png').convert('RGBA')
        a=np.asarray(a).astype(np.float32)/255; n=np.asarray(n).astype(np.float32)/255
        al=a[...,3]; rgb=np.where(al[...,None]>.02,a[...,:3],0)
        n[(n[...,:3].sum(-1)<.9)|(n[...,2]<.5),:3]=(.5,.5,1.); rgb=bleed(rgb,al); nn=bleed(n[...,:3],al)
        rs=lambda c:np.asarray(Image.fromarray(c.astype(np.float32)).resize((w,h),Image.LANCZOS if c.shape[0]>h else Image.BICUBIC))
        A[y:y+h,x:x+w,:3]=np.stack([rs(rgb[...,i]) for i in range(3)],-1); q=np.clip(rs(al),0,1)
        if dil: q=np.maximum(q,nd.grey_dilation(q,(3,3))*dil)
        q[:2]=0;q[-2:]=0;q[:,-2:]=0
        if x>0 or True: q[:,:1]=0
        A[y:y+h,x:x+w,3]=q; N[y:y+h,x:x+w]=np.stack([rs(nn[...,i]) for i in range(3)],-1); rects[key]=dict(uv=[x/W,y/H,(x+w)/W,(y+h)/H],size=m)
    c=A[...,:3]; sat,mean,gain=grade; l=(c@np.array([.2126,.7152,.0722]))[...,None]; c=l+(c-l)*sat; ms=A[...,3]>.5; mu=c[ms].mean(0); c=c*(np.array(mean)/255/mu); mu=np.array(mean)/255; c=mu+(c-mu)*gain; A[...,:3]=np.clip(c,0,1)
    v=N*2-1; v[...,:2]*=.6; v/=np.linalg.norm(v,axis=-1,keepdims=True)+1e-6
    os.makedirs(B+'atlas',exist_ok=True)
    Image.fromarray((np.clip(A,0,1)*255+.5).astype(np.uint8)).save(B+f'atlas/{name}_albedo.png'); Image.fromarray(((v*.5+.5)*255+.5).astype(np.uint8)).save(B+f'atlas/{name}_normal.png'); json.dump(rects,open(B+f'atlas/{name}.json','w')); print(name,mu*255)
def conifer(k,grade):
    m=json.load(open(B+f'atl_{k}/meta.json')); d=B+f'atl_{k}/'
    it=[]; H=2048; y=0
    for n in('big_a','big_b'): h=700; it.append((n,d+n,0,y,2048 if False else int(round(700*m[n][0]/m[n][1])) if 700*m[n][0]/m[n][1]<2048 else 2048,h,m[n][:2])); y+=h
    x=0
    for n in('mid_a','mid_b','tip'):
        h=640; w=int(round(h*m[n][0]/m[n][1])); w=min(w,2048-x); it.append((n,d+n,x,y,w,h,m[n][:2])); x+=w
    make(k,it,2048,2048,grade)
import sys
G=dict(fir=(.95,(70,84,52),1.12),pine=(1.,(78,88,60),1.12),elm=(.85,(86,104,56),1.1),oak=(.8,(94,102,48),1.1),ash=(.9,(82,96,52),1.15))
for k in (sys.argv[1:] if __name__=='__main__' else []):
    if k in('fir','pine'): conifer(k,G[k])
    else:
        fs=sorted(f[:-6] for f in os.listdir(B+f'clu_{k}') if f.endswith('_a.png')); it=[(str(j),B+f'clu_{k}/{f}',(j%2)*1024,(j//2)*1024,1024,1024,[1,1]) for j,f in enumerate(fs)]
        make(k,it,2048,2048,G[k])
