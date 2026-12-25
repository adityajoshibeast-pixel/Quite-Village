#!/usr/bin/env python3
"""Cycles CPU light bake for the ten interiors.
  python tools/bake/bake_lightmaps.py [--quality LOW|FINAL] [--size 1024] [--sites home,cafe] [--work tools/bake/work]
Needs the `bpy` module (pip install bpy) or run inside Blender:  blender -b -P tools/bake/bake_lightmaps.py -- --quality LOW
Each page is RGBA, square-root encoded: R sky visibility with bounces, G/B/A sunlight bounce at three hours.
Direct sun is never baked, so the live shadow-mapped sun is not counted twice."""
import argparse, json, os, sys, time
import numpy as np
import bpy
argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else sys.argv[1:]
ap = argparse.ArgumentParser(); ap.add_argument('--quality', default='LOW', choices=['LOW', 'FINAL']); ap.add_argument('--size', type=int, default=1024); ap.add_argument('--sites', default=''); ap.add_argument('--work', default='tools/bake/work'); ap.add_argument('--out', default='public/assets/textures/bake'); ap.add_argument('--samples', type=int, default=0); ap.add_argument('--threads', type=int, default=0); A = ap.parse_args(argv)
SPP = A.samples or {'LOW': 128, 'FINAL': 1024}[A.quality]; root = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..')); work = os.path.join(root, A.work); out = os.path.join(root, A.out); os.makedirs(out, exist_ok=True)
def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True); s = bpy.context.scene; s.render.engine = 'CYCLES'; c = s.cycles; c.device = 'CPU'; c.samples = SPP; c.use_adaptive_sampling = False; c.max_bounces = 5; c.diffuse_bounces = 4; c.transmission_bounces = 3; c.glossy_bounces = 0; c.caustics_reflective = c.caustics_refractive = False; c.sample_clamp_indirect = 3.0; s.render.bake.use_pass_color = False; s.render.bake.margin = 3; s.render.bake.use_clear = True
    if A.threads: s.render.threads_mode = 'FIXED'; s.render.threads = A.threads
    w = bpy.data.worlds.new('sky'); s.world = w; return s, w
def load(i):
    m = json.load(open(os.path.join(work, i + '.json'))); b = np.fromfile(os.path.join(work, i + '.bin'), '<f4'); n, k, pn, pk = m['verts'], m['indices'], m['paperVerts'], m['paperIndices']; o = 0; r = []
    for c, w in ((n, 3), (n, 2), (n, 3), (n, 1), (k, 1), (pn, 3), (pk, 1)): r.append(b[o:o + c * w].reshape(c, w) if w > 1 else b[o:o + c]); o += c * w
    return m, r
flip = lambda v: np.stack([v[:, 0], -v[:, 2], v[:, 1]], 1)  # y-up to z-up
def mesh(name, P, I, uv=None, col=None):
    me = bpy.data.meshes.new(name); I = I.astype(np.int32); nt = len(I) // 3; me.vertices.add(len(P)); me.vertices.foreach_set('co', flip(P).astype('f4').ravel()); me.loops.add(len(I)); me.loops.foreach_set('vertex_index', I); me.polygons.add(nt); me.polygons.foreach_set('loop_start', np.arange(0, nt * 3, 3, dtype=np.int32))
    if uv is not None: u = me.uv_layers.new(name='bake'); q = uv[I].copy(); q[:, 1] = 1 - q[:, 1]; u.data.foreach_set('uv', q.astype('f4').ravel())
    if col is not None: a = me.color_attributes.new('albedo', 'FLOAT_COLOR', 'POINT'); a.data.foreach_set('color', np.concatenate([col, np.ones((len(col), 1), 'f4')], 1).astype('f4').ravel())
    me.update(calc_edges=True); ob = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(ob); return ob
def material(ob, img=None, paper=False, grey=None):
    m = bpy.data.materials.new(ob.name); m.use_nodes = True; t = m.node_tree; t.nodes.clear(); o = t.nodes.new('ShaderNodeOutputMaterial'); d = t.nodes.new('ShaderNodeBsdfDiffuse')
    if grey: d.inputs[0].default_value = (*grey, 1); t.links.new(d.outputs[0], o.inputs[0])
    elif paper: x = t.nodes.new('ShaderNodeBsdfTranslucent'); q = t.nodes.new('ShaderNodeMixShader'); d.inputs[0].default_value = (.72, .68, .60, 1); x.inputs[0].default_value = (.80, .76, .66, 1); q.inputs[0].default_value = .5; t.links.new(d.outputs[0], q.inputs[1]); t.links.new(x.outputs[0], q.inputs[2]); t.links.new(q.outputs[0], o.inputs[0])
    else: a = t.nodes.new('ShaderNodeVertexColor'); a.layer_name = 'albedo'; t.links.new(a.outputs[0], d.inputs[0]); t.links.new(d.outputs[0], o.inputs[0]); n = t.nodes.new('ShaderNodeTexImage'); n.image = img; t.nodes.active = n
    ob.data.materials.append(m)
def raster(uv, I, chart, size):
    """Chart id per texel, for a denoiser that never mixes two surfaces."""
    lab = np.full((size, size), -1, np.int32); T = I.astype(np.int64).reshape(-1, 3); ids = chart[T[:, 0]].astype(np.int32); q = uv * size; mn = np.full((ids.max() + 1, 2), 1e9); mx = np.full((ids.max() + 1, 2), -1e9); c = chart.astype(np.int64); np.minimum.at(mn, c, q); np.maximum.at(mx, c, q)
    for i in range(len(mn)):
        if mn[i, 0] < 1e8: a = np.floor(mn[i] - .51).astype(int); b = np.ceil(mx[i] + .51).astype(int); lab[max(0, a[1]):b[1], max(0, a[0]):b[0]] = i
    return lab
def denoise(im, lab, rounds=2):
    """Joint bilateral filter inside each chart."""
    for r in range(rounds):
        acc = im.copy(); w = np.ones(im.shape[:2] + (1,), 'f4'); step = r + 1
        for dy in range(-2, 3):
            for dx in range(-2, 3):
                if not (dx or dy): continue
                s = np.roll(im, (dy * step, dx * step), (0, 1)); same = (np.roll(lab, (dy * step, dx * step), (0, 1)) == lab) & (lab >= 0); d = np.abs(s - im).max(-1); ref = .06 + .35 * np.abs(im).max(-1); g = np.exp(-(dx * dx + dy * dy) / 4.5 - (d / ref) ** 2) * same; acc += s * g[..., None]; w += g[..., None]
        im = acc / w
    return im
def spread(im, ok, n=4):
    for _ in range(n):
        s = np.zeros_like(im); c = np.zeros(ok.shape, 'f4')
        for d in ((0, 1), (0, -1), (1, 0), (-1, 0)): m = np.roll(ok, d, (0, 1)); s += np.roll(im, d, (0, 1)) * m[..., None]; c += m
        f = (~ok) & (c > 0); im[f] = s[f] / c[f][:, None]; ok = ok | f
    return im
from PIL import Image
ids = A.sites.split(',') if A.sites else [f[:-5] for f in sorted(os.listdir(work)) if f.endswith('.json')]
for i in ids:
    t0 = time.time(); m, (P, UV, C, CH, I, PP, PI) = load(i); s, w = reset(); img = bpy.data.images.new('page', A.size, A.size, alpha=False, float_buffer=True); img.colorspace_settings.name = 'Non-Color'; ob = mesh(i, P, I, UV, C); material(ob, img)
    if len(PI): material(mesh('paper', PP, PI), paper=True)
    gr = mesh('ground', np.array([[-60, -.35, 60], [60, -.35, 60], [60, -.35, -60], [-60, -.35, -60]], 'f4'), np.array([0, 1, 2, 0, 2, 3])); material(gr, grey=(.16, .19, .10)); L = bpy.data.lights.new('sun', 'SUN'); L.energy = float(np.pi); L.angle = .05; so = bpy.data.objects.new('sun', L); s.collection.objects.link(so); bpy.context.view_layer.objects.active = ob; ob.select_set(True); page = np.zeros((A.size, A.size, 4), 'f4')
    def bake(filt): bpy.ops.object.bake(type='DIFFUSE', pass_filter=filt, use_clear=True); a = np.empty(A.size * A.size * 4, 'f4'); img.pixels.foreach_get(a); return a.reshape(A.size, A.size, 4)[::-1, :, :3] @ np.array([.3, .59, .11], 'f4')
    w.color = (1, 1, 1)
    try: w.use_nodes = True; bg = w.node_tree.nodes.get('Background') or w.node_tree.nodes.new('ShaderNodeBackground'); bg.inputs[0].default_value = (1, 1, 1, 1); bg.inputs[1].default_value = 1; wo = w.node_tree.nodes.get('World Output') or w.node_tree.nodes.new('ShaderNodeOutputWorld'); w.node_tree.links.new(bg.outputs[0], wo.inputs[0])
    except Exception as e: print('world nodes', e); bg = None
    gr.hide_render = True; so.hide_render = True; page[..., 0] = bake({'DIRECT', 'INDIRECT'}); gr.hide_render = False; so.hide_render = False
    if bg: bg.inputs[1].default_value = 0
    from mathutils import Vector
    for k, d in enumerate(m['suns']): v = Vector((d[0], -d[2], d[1])); so.rotation_mode = 'QUATERNION'; so.rotation_quaternion = v.to_track_quat('Z', 'Y'); page[..., k + 1] = bake({'INDIRECT'})
    lab = raster(UV, I, CH, A.size); raw = page.copy(); page = denoise(page, lab); page = spread(page, lab >= 0); e = np.sqrt(np.clip(page, 0, 1)); Image.fromarray((e * 255 + .5).astype('u1'), 'RGBA').save(os.path.join(out, i + '.webp'), lossless=False, quality=92, method=5, exact=True); np.save(os.path.join(work, i + '_raw.npy'), raw.astype('f2')); ok = lab >= 0; print(f'{i}: {A.quality} {SPP} spp {A.size}px in {time.time() - t0:.0f} s; sky mean {page[ok][:, 0].mean():.3f}, bounce {page[ok][:, 1:].mean(0).round(4).tolist()}', flush=True)
mf = os.path.join(root, 'public/assets/manifest.json'); j = json.load(open(mf)); have = sorted(f[:-5] for f in os.listdir(out) if f.endswith('.webp')); j['bakes'] = have; j.setdefault('bakeKeys', {}); j['bakeKeys'].update({i: '%d:%d:%.3f' % (lambda q: (q['verts'], q['indices'], q['density']))(json.load(open(os.path.join(work, i + '.json')))) for i in ids}); j['bakeMethod'] = f'Blender {bpy.app.version_string} Cycles CPU, {A.quality} {SPP} spp, {A.size} px'; json.dump(j, open(mf, 'w')); print('manifest', j)
