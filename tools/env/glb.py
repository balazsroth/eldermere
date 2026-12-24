"""Minimal GLB writer. Scene = list of nodes: dict(name, prims=[dict(mat, pos, nor, uv, idx, col?, uv1?)], t?, children?, extras?).
Materials: dict name -> dict(alb, nor, arm: file path or 'uri:...' | None, alpha:'OPAQUE|MASK|BLEND', cutoff, double, factor, rough, metal, emissive, emissiveTex)"""
import json,struct,numpy as np,os
def write(path,nodes,mats,extras=None):
    J=dict(asset=dict(version='2.0',generator='eldermere-env'),scene=0,scenes=[dict(nodes=[])],nodes=[],meshes=[],materials=[],accessors=[],bufferViews=[],textures=[],images=[],samplers=[dict(magFilter=9729,minFilter=9987,wrapS=10497,wrapT=10497)],extensionsUsed=['EXT_texture_webp'])
    if extras: J['asset']['extras']=extras
    B=bytearray()
    def view(a,target=None):
        while len(B)%4: B.append(0)
        o=len(B); b=a.tobytes(); B.extend(b); v=dict(buffer=0,byteOffset=o,byteLength=len(b)); 
        if target: v['target']=target
        J['bufferViews'].append(v); return len(J['bufferViews'])-1
    def acc(a,ct,ty,target,norm=False,mm=False):
        d=dict(bufferView=view(a,target),componentType=ct,count=len(a),type=ty)
        if norm: d['normalized']=True
        if mm: d['min']=[float(x) for x in a.min(0)]; d['max']=[float(x) for x in a.max(0)]
        J['accessors'].append(d); return len(J['accessors'])-1
    imgs={}
    def tex(p):
        if p in imgs: return imgs[p]
        if p.startswith('uri:'): im=dict(uri=p[4:],mimeType='image/webp',name=os.path.basename(p)[:-5])
        else:
            mt={'.webp':'image/webp','.png':'image/png','.jpg':'image/jpeg'}[os.path.splitext(p)[1]]
            im=dict(bufferView=view(np.frombuffer(open(p,'rb').read(),np.uint8)),mimeType=mt,name=os.path.splitext(os.path.basename(p))[0])
        J['images'].append(im); k=len(J['images'])-1
        t=dict(sampler=0); 
        if im['mimeType']=='image/webp': t['extensions']={'EXT_texture_webp':dict(source=k)}
        else: t['source']=k
        J['textures'].append(t); imgs[p]=len(J['textures'])-1; return imgs[p]
    mi={}
    def mat(n):
        if n in mi: return mi[n]
        m=mats[n]; pb={}
        if m.get('alb'): pb['baseColorTexture']=dict(index=tex(m['alb']))
        if m.get('factor') is not None: pb['baseColorFactor']=list(m['factor'])+([1] if len(m['factor'])==3 else [])
        if m.get('arm'): i=tex(m['arm']); pb['metallicRoughnessTexture']=dict(index=i); pb['metallicFactor']=m.get('metal',1); pb['roughnessFactor']=m.get('rough',1)
        else: pb['metallicFactor']=m.get('metal',0); pb['roughnessFactor']=m.get('rough',.9)
        d=dict(name=n,pbrMetallicRoughness=pb)
        if m.get('nor'): d['normalTexture']=dict(index=tex(m['nor'])); 
        if m.get('nscale'): d['normalTexture']['scale']=m['nscale']
        if m.get('arm') and m.get('ao',True): d['occlusionTexture']=dict(index=tex(m['arm']))
        if m.get('emissive'): d['emissiveFactor']=list(m['emissive'])
        if m.get('emissiveTex'): d['emissiveTexture']=dict(index=tex(m['emissiveTex']))
        if m.get('alpha','OPAQUE')!='OPAQUE': d['alphaMode']=m['alpha']
        if m.get('alpha')=='MASK': d['alphaCutoff']=m.get('cutoff',.4)
        if m.get('double'): d['doubleSided']=True
        if m.get('extras'): d['extras']=m['extras']
        J['materials'].append(d); mi[n]=len(J['materials'])-1; return mi[n]
    def node(n):
        d=dict(name=n['name'])
        if n.get('t') is not None: d['translation']=[float(x) for x in n['t']]
        if n.get('extras'): d['extras']=n['extras']
        ps=[]
        for p in n.get('prims',[]):
            if len(p['idx'])==0: continue
            A=dict(POSITION=acc(np.asarray(p['pos'],np.float32),5126,'VEC3',34962,mm=True),NORMAL=acc(np.asarray(p['nor'],np.float32),5126,'VEC3',34962))
            if p.get('uv') is not None: A['TEXCOORD_0']=acc(np.asarray(p['uv'],np.float32),5126,'VEC2',34962)
            if p.get('uv1') is not None: A['TEXCOORD_1']=acc(np.asarray(p['uv1'],np.float32),5126,'VEC2',34962)
            if p.get('col') is not None:
                c=np.clip(np.asarray(p['col'],np.float32),0,1); c=np.c_[c,np.ones(len(c))] if c.shape[1]==3 else c
                A['COLOR_0']=acc((c*65535+.5).astype(np.uint16),5123,'VEC4',34962,True)
            ps.append(dict(attributes=A,indices=acc(np.asarray(p['idx'],np.uint32).ravel(),5125,'SCALAR',34963),material=mat(p['mat'])))
        if ps: J['meshes'].append(dict(name=n['name'],primitives=ps)); d['mesh']=len(J['meshes'])-1
        if n.get('children'): d['children']=[node(c) for c in n['children']]
        J['nodes'].append(d); return len(J['nodes'])-1
    J['scenes'][0]['nodes']=[node(n) for n in nodes]
    while len(B)%4: B.append(0)
    J['buffers']=[dict(byteLength=len(B))]
    for k in('textures','images'):
        if not J[k]: del J[k]
    if 'textures' not in J: del J['extensionsUsed']
    js=json.dumps(J).encode(); js+=b' '*((4-len(js)%4)%4)
    os.makedirs(os.path.dirname(path),exist_ok=True)
    with open(path,'wb') as f:
        f.write(struct.pack('<III',0x46546C67,2,12+8+len(js)+8+len(B))); f.write(struct.pack('<II',len(js),0x4E4F534A)); f.write(js); f.write(struct.pack('<II',len(B),0x004E4942)); f.write(B)
