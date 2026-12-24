"""Blender (bpy) helpers: scene reset, mesh creation, materials and a quick Cycles preview."""
import bpy, math, os
import numpy as np
from mathutils import Vector, Matrix


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    s = bpy.context.scene
    s.render.engine = 'CYCLES'; s.cycles.device = 'CPU'
    s.render.threads_mode = 'FIXED'; s.render.threads = int(os.environ.get('BL_THREADS', '3'))
    return s


def yup(v):
    """Y-up, +Z front -> Blender Z-up, -Y front"""
    v = np.asarray(v, float)
    return np.stack([v[..., 0], -v[..., 2], v[..., 1]], -1)


def zup_to_y(v):
    v = np.asarray(v, float)
    return np.stack([v[..., 0], v[..., 2], -v[..., 1]], -1)


def mesh(name, v, faces, uv=None, fuv=None, smooth=True, mat=None, convert=True, mat_index=None):
    """faces: list or (n,k) array. uv + fuv (per corner index) or uv per vertex."""
    me = bpy.data.meshes.new(name)
    vv = yup(v) if convert else np.asarray(v, float)
    faces = [list(map(int, f)) for f in faces]
    me.from_pydata(vv.tolist(), [], faces)
    if uv is not None:
        l = me.uv_layers.new(name='uv')
        if fuv is not None: idx = np.concatenate([np.asarray(f) for f in fuv])
        else: idx = np.concatenate([np.asarray(f) for f in faces])
        l.data.foreach_set('uv', np.asarray(uv, float)[idx].astype(np.float32).ravel())
    if smooth: me.polygons.foreach_set('use_smooth', [True] * len(me.polygons))
    if mat_index is not None: me.polygons.foreach_set('material_index', np.asarray(mat_index, np.int32))
    ob = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(ob)
    if mat is not None:
        for m in (mat if isinstance(mat, (list, tuple)) else [mat]): me.materials.append(m)
    me.update()
    return ob


def image(path, colorspace='sRGB'):
    im = bpy.data.images.load(path, check_existing=True)
    im.colorspace_settings.name = colorspace
    return im


def material(name, color=(.8, .8, .8), rough=.5, metal=0., tex=None, normal=None, normal_strength=1., alpha_tex=False, sss=0., tint=None, emission=None):
    m = bpy.data.materials.new(name); m.use_nodes = True
    nt = m.node_tree; p = nt.nodes['Principled BSDF']
    p.inputs['Base Color'].default_value = (*color, 1); p.inputs['Roughness'].default_value = rough; p.inputs['Metallic'].default_value = metal
    if sss:
        p.inputs['Subsurface Weight'].default_value = sss; p.inputs['Subsurface Radius'].default_value = (.012, .004, .002); p.inputs['Subsurface Scale'].default_value = 1
    if emission: p.inputs['Emission Color'].default_value = (*emission, 1); p.inputs['Emission Strength'].default_value = 4
    if tex:
        t = nt.nodes.new('ShaderNodeTexImage'); t.image = image(tex) if isinstance(tex, str) else tex
        out = t.outputs['Color']
        if tint:
            mx = nt.nodes.new('ShaderNodeMix'); mx.data_type = 'RGBA'; mx.blend_type = 'MULTIPLY'; mx.inputs['Factor'].default_value = 1
            nt.links.new(out, mx.inputs[6]); mx.inputs[7].default_value = (*tint, 1); out = mx.outputs[2]
        nt.links.new(out, p.inputs['Base Color'])
        if alpha_tex: nt.links.new(t.outputs['Alpha'], p.inputs['Alpha'])
    if normal:
        t = nt.nodes.new('ShaderNodeTexImage'); t.image = image(normal, 'Non-Color') if isinstance(normal, str) else normal
        n = nt.nodes.new('ShaderNodeNormalMap'); n.inputs['Strength'].default_value = normal_strength
        nt.links.new(t.outputs['Color'], n.inputs['Color']); nt.links.new(n.outputs['Normal'], p.inputs['Normal'])
    return m


def studio(world=.35, key=60, rot=0.):
    s = bpy.context.scene
    w = bpy.data.worlds.new('w'); s.world = w; w.use_nodes = True
    w.node_tree.nodes['Background'].inputs[0].default_value = (.75, .82, .95, 1); w.node_tree.nodes['Background'].inputs[1].default_value = world
    def area(loc, power, size, col):
        l = bpy.data.lights.new('l', 'AREA'); l.energy = power; l.size = size; l.color = col
        o = bpy.data.objects.new('l', l); s.collection.objects.link(o); o.location = loc
        o.rotation_euler = (Vector((0, 0, 1.2)) - Vector(loc)).to_track_quat('-Z', 'Y').to_euler()
    area((2.2, -2.6, 3.0), key, 1.2, (1, .93, .84)); area((-3, -1.2, 1.8), key * .3, 2, (.8, .88, 1)); area((-1.2, 2.8, 2.6), key * 1.1, 1, (1, 1, 1))


def shoot(path, target=(0, 0, .9), dist=4, az=0, el=5, lens=60, size=(500, 700), samples=24, ortho=None):
    """az in degrees around Z: 0 looks at the front, 90 looks at the character's left (+X)"""
    s = bpy.context.scene
    cam = s.camera
    if cam is None:
        c = bpy.data.cameras.new('cam'); cam = bpy.data.objects.new('cam', c); s.collection.objects.link(cam); s.camera = cam
    cam.data.lens = lens; cam.data.clip_start = .01
    if ortho: cam.data.type = 'ORTHO'; cam.data.ortho_scale = ortho
    else: cam.data.type = 'PERSP'
    a, e = math.radians(az), math.radians(el)
    t = Vector(target); d = Vector((math.sin(a) * math.cos(e), -math.cos(a) * math.cos(e), math.sin(e)))
    cam.location = t + d * dist; cam.rotation_euler = (-d).to_track_quat('-Z', 'Y').to_euler()
    s.render.resolution_x, s.render.resolution_y = size; s.render.resolution_percentage = 100
    s.cycles.samples = samples; s.cycles.use_denoising = True; s.cycles.max_bounces = 4; s.cycles.transparent_max_bounces = 24
    s.view_settings.view_transform = 'AgX'
    s.render.film_transparent = False; s.render.image_settings.file_format = 'PNG'; s.render.filepath = path
    bpy.ops.render.render(write_still=True)
