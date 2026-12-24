# ortho bake of triangle soups: parts=[(pos,nor,uv,tri,texprefix)], frame already applied: view from +Z, X right, Y up
import bpy,numpy as np,math,os
def reset(threads=3):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    s=bpy.context.scene; s.render.engine='CYCLES'; s.cycles.device='CPU'; s.render.threads_mode='FIXED'; s.render.threads=threads
    s.render.film_transparent=True; s.view_settings.view_transform='Raw'; s.cycles.use_denoising=False
    s.cycles.max_bounces=0; s.cycles.transparent_max_bounces=16; s.world=bpy.data.worlds.new('w'); s.cycles.pixel_filter_type='BOX' if False else 'BLACKMAN_HARRIS'; s.cycles.filter_width=1.2
    s.render.image_settings.file_format='PNG'; s.render.image_settings.color_mode='RGBA'; s.render.image_settings.color_depth='8'
    return s
def img(p,nc=True):
    im=bpy.data.images.load(p,check_existing=True); im.colorspace_settings.name='Non-Color'; return im
def mat(name,tex,mode,ao=.5,aod=.12,tint=None,backdark=1):
    m=bpy.data.materials.new(name+mode); m.use_nodes=True; n=m.node_tree.nodes; l=m.node_tree.links; n.clear()
    o=n.new('ShaderNodeOutputMaterial'); e=n.new('ShaderNodeEmission'); l.new(e.outputs[0],o.inputs[0])
    if mode=='a':
        t=n.new('ShaderNodeTexImage'); t.image=img(tex+'_diff_2k.jpg'); c=t.outputs[0]
        a=n.new('ShaderNodeAmbientOcclusion'); a.inputs['Distance'].default_value=aod; a.samples=4
        r=n.new('ShaderNodeMapRange'); r.inputs['To Min'].default_value=1-ao; l.new(a.outputs['AO'],r.inputs[0])
        x=n.new('ShaderNodeVectorMath'); x.operation='SCALE'; l.new(c,x.inputs[0]); l.new(r.outputs[0],x.inputs['Scale']); l.new(x.outputs[0],e.inputs[0])
    else:
        g=n.new('ShaderNodeNormalMap'); g.space='TANGENT'; t=n.new('ShaderNodeTexImage'); t.image=img(tex+'_nor_gl_2k.jpg'); l.new(t.outputs[0],g.inputs['Color'])
        x=n.new('ShaderNodeVectorMath'); x.operation='MULTIPLY_ADD'; x.inputs[1].default_value=(.5,.5,.5); x.inputs[2].default_value=(.5,.5,.5)
        l.new(g.outputs[0],x.inputs[0]); l.new(x.outputs[0],e.inputs[0])
    if os.path.exists(tex+'_alpha_2k.png'):
        q=n.new('ShaderNodeTexImage'); q.image=img(tex+'_alpha_2k.png'); th=n.new('ShaderNodeMath'); th.operation='GREATER_THAN'; th.inputs[1].default_value=.5; l.new(q.outputs[0],th.inputs[0])
        tr=n.new('ShaderNodeBsdfTransparent'); mx=n.new('ShaderNodeMixShader'); l.new(th.outputs[0],mx.inputs[0]); l.new(tr.outputs[0],mx.inputs[1]); l.new(e.outputs[0],mx.inputs[2]); l.new(mx.outputs[0],o.inputs[0])
    return m
def build(parts,mode,ao=.5,aod=.12):
    obs=[]
    for k,(pos,nor,uv,tri,tex) in enumerate(parts):
        u,inv=np.unique(tri,return_inverse=True); tri2=inv.reshape(-1,3); pos=pos[u]; uvv=uv[u]; nn=nor[u]
        me=bpy.data.meshes.new(f'm{k}'); me.from_pydata(pos.tolist(),[],tri2.tolist())
        lay=me.uv_layers.new(name='UVMap'); v=uvv[tri2.ravel()].copy(); v[:,1]=1-v[:,1]; lay.data.foreach_set('uv',v.ravel())
        me.normals_split_custom_set_from_vertices(nn.tolist())
        me.materials.append(mat(f'm{k}',tex,mode,ao,aod)); ob=bpy.data.objects.new(f'o{k}',me); bpy.context.scene.collection.objects.link(ob); obs.append(ob)
    return obs
def shoot(cx,cy,w,h,px,path,spp=48):
    s=bpy.context.scene; cam=s.camera
    if not cam:
        cd=bpy.data.cameras.new('c'); cam=bpy.data.objects.new('c',cd); s.collection.objects.link(cam); s.camera=cam; cd.type='ORTHO'; cd.clip_end=100
    cam.location=(cx,cy,20); cam.data.ortho_scale=max(w,h); s.render.resolution_x=int(round(px*w/max(w,h))); s.render.resolution_y=int(round(px*h/max(w,h)))
    s.cycles.samples=spp; s.render.filepath=path; bpy.ops.render.render(write_still=True)
