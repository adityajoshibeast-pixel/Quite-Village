#!/usr/bin/env python3
"""Original skinned right hand for the driver and for carried objects. A signed-distance hand (palm, metacarpals, five
fingers) is polygonised with marching cubes, weighted to 17 joints and written as public/assets/models/hand.glb.
Hand frame: wrist at the origin, fingers +Y, back of the hand +Z, thumb towards -X.   run: python3 -I tools/assets/make_hand.py"""
import json, os, struct, sys
import numpy as np
from skimage import measure
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'public', 'assets', 'models', 'hand.glb')
F = {  # base joint, direction, phalanx lengths, radii at the four joints
    'index':  ((-.0300, .0940, .0010), (-.055, 1, 0), (.0440, .0265, .0215), (.0102, .0088, .0080, .0069)),
    'middle': ((-.0085, .0985, .0025), (-.012, 1, 0), (.0480, .0300, .0225), (.0104, .0090, .0082, .0071)),
    'ring':   (( .0125, .0945, .0015), ( .035, 1, 0), (.0440, .0285, .0220), (.0099, .0086, .0078, .0068)),
    'pinky':  (( .0315, .0850, -.0015), ( .100, 1, 0), (.0345, .0205, .0195), (.0088, .0074, .0067, .0058)),
    'thumb':  ((-.0265, .0270, -.0080), (-.700, .72, -.22), (.0430, .0330, .0275), (.0145, .0118, .0104, .0084)),
}
names = ['wrist']; parents = [-1]; pos = [np.zeros(3)]; seg = [(np.array([0, -.05, 0.]), np.array([0, .075, 0.]))]; chains = {}
for f, (b, d, L, R) in F.items():
    d = np.array(d, float); d /= np.linalg.norm(d); p = np.array(b, float); chain = [p]; par = 0
    for i, l in enumerate(L):
        names.append(f'{f}{i + 1}'); parents.append(par); par = len(names) - 1; pos.append(p.copy()); q = p + d * l; seg.append((p.copy(), q.copy())); p = q; chain.append(p)
    chains[f] = (chain, R)
h = 0.0043; lo = np.array([-.088, -.062, -.052]); hi = np.array([.060, .206, .036]); n = np.ceil((hi - lo) / h).astype(int)
X, Y, Z = np.meshgrid(*[lo[i] + h * np.arange(n[i]) for i in range(3)], indexing='ij'); P = np.stack([X, Y, Z], -1)
def smin(a, b, k): t = np.clip(.5 + .5 * (b - a) / k, 0, 1); return b * (1 - t) + a * t - k * t * (1 - t)
def cone(P, a, b, ra, rb, flat=1.0):
    ab = b - a; t = np.clip(((P - a) @ ab) / (ab @ ab), 0, 1); q = P - a - t[..., None] * ab
    if flat != 1.0: q = q * np.array([1, 1, flat])
    return np.linalg.norm(q, axis=-1) - (ra + (rb - ra) * t)
def ell(P, c, r): q = (P - np.array(c)) / np.array(r); l = np.linalg.norm(q, axis=-1); return (l - 1) * min(r) * .9
def field(P):
    palm = None
    for f, rr in (('index', .0125), ('middle', .0130), ('ring', .0123), ('pinky', .0112)):
        b = np.array(F[f][0]); c = cone(P, np.array([b[0] * .52, .014, 0]), b * np.array([1, .985, 1]), .0145, rr); palm = c if palm is None else smin(palm, c, .012)
    palm = smin(palm, ell(P, (-.0225, .040, -.0125), (.0165, .031, .0145)), .012); palm = smin(palm, ell(P, (.0240, .040, -.0110), (.0135, .034, .0120)), .012); palm = np.maximum(palm, -(ell(P, (.001, .056, -.0275), (.016, .026, .0120)) ) - .0005)
    wrist = cone(P, np.array([0, -.010, .0]), np.array([0, .016, 0.]), .0262, .0245, 1.25); palm = smin(palm, wrist, .016)
    d = palm
    for f, (ch, R) in chains.items():
        c = None
        for i in range(3):
            q = cone(P, ch[i], ch[i + 1] if i < 2 else ch[3] - (ch[3] - ch[2]) / np.linalg.norm(ch[3] - ch[2]) * R[3] * .55, R[i], R[i + 1]); c = q if c is None else smin(c, q, .0028)
        for i, k in ((1, .0010), (2, .0007)): c = smin(c, np.linalg.norm(P - (ch[i] + np.array([0, 0, .0012])), axis=-1) - (R[i] + k * .6), .004)
        d = smin(d, c, .011 if f == 'thumb' else .0062)
    return d
D = field(P); v, t, _, _ = measure.marching_cubes(D, 0.0, spacing=(h, h, h)); v += lo; t = t[:, ::-1] if True else t
e = 6e-4; N = np.stack([field(v + np.eye(3)[i] * e) - field(v - np.eye(3)[i] * e) for i in range(3)], -1); N /= np.linalg.norm(N, axis=1, keepdims=True)
for _ in range(3):  # Newton steps back onto the true surface recover the detail lost to the coarse grid
    v = v - N * np.clip(field(v), -.002, .002)[:, None]; N = np.stack([field(v + np.eye(3)[i] * e) - field(v - np.eye(3)[i] * e) for i in range(3)], -1); N /= np.linalg.norm(N, axis=1, keepdims=True)
fn = np.cross(v[t[:, 1]] - v[t[:, 0]], v[t[:, 2]] - v[t[:, 0]]); flip = np.einsum('ij,ij->i', fn, N[t[:, 0]]) < 0; t[flip] = t[flip][:, ::-1]
# weights: softened distance to bone segments, kept inside one finger plus the palm
J = len(names); dist = np.stack([np.linalg.norm(v - (a + np.clip(((v - a) @ (b - a)) / ((b - a) @ (b - a)), 0, 1)[:, None] * (b - a)), axis=1) for a, b in seg], 1); dist[:, 0] = np.maximum(0, D.min() * 0 + np.linalg.norm((v - np.array([0, np.clip(.05, 0, .1), 0])) * np.array([.55, 0, .6]), axis=1) * .9 + np.clip(v[:, 1] - .083, 0, 1) * 1.15)
near = np.argmin(dist[:, 1:], axis=1) // 3; W = np.exp(-(dist - dist.min(1, keepdims=True)) / .0042)
for f in range(5):
    m = near != f; W[np.ix_(m, range(1 + 3 * f, 4 + 3 * f))] = 0
low = v[:, 1] < np.where(near == 4, .012, .066); W[low] = 0; W[low, 0] = 1; k = np.argsort(-W, 1)[:, :4]; w = np.take_along_axis(W, k, 1); w /= w.sum(1, keepdims=True)
# colour: warm skin, redder knuckles and tips, pale nails
col = np.tile(np.array([.735, .490, .355]), (len(v), 1))
for f, (ch, R) in chains.items():
    ax = (ch[3] - ch[2]) / np.linalg.norm(ch[3] - ch[2]); up = np.array([0, 0, 1.]) if f != 'thumb' else np.array([-.45, -.1, .88]); up = up - ax * (up @ ax); up /= np.linalg.norm(up); s = np.cross(ax, up)
    for j, a in ((1, .30), (2, .22)): g = np.exp(-(np.linalg.norm(v - (ch[j] + up * R[j] * .8), axis=1) / .007) ** 2)[:, None] * a; col = col * (1 - g) + np.array([.70, .37, .27]) * g
    g = np.exp(-(np.linalg.norm(v - ch[3], axis=1) / .010) ** 2)[:, None] * .45; col = col * (1 - g) + np.array([.80, .45, .36]) * g
    q = v - (ch[2] + (ch[3] - ch[2]) * .62); a, b, c = q @ ax, q @ s, q @ up; nail = (np.abs(a) < .0072) & (np.abs(b) < R[3] * .74) & (c > R[3] * .42) & ((N @ up) > .35); col[nail] = (.86, .62, .55)
crease = np.exp(-((v[:, 1] - .001) / .003) ** 2)[:, None] * .12 * (N[:, 2:3] < 0); col = col * (1 - crease)
print('vertices', len(v), 'triangles', len(t), 'joints', J)
bin_ = bytearray(); views = []; acc = []
def add(a, comp, typ, target=None, norm=False, mm=False):
    global bin_
    while len(bin_) % 4: bin_ += b'\0'
    views.append({'buffer': 0, 'byteOffset': len(bin_), 'byteLength': a.nbytes, **({'target': target} if target else {})}); bin_ += a.tobytes(); acc.append({'bufferView': len(views) - 1, 'componentType': comp, 'count': len(a), 'type': typ, **({'normalized': True} if norm else {}), **({'min': a.min(0).tolist(), 'max': a.max(0).tolist()} if mm else {})}); return len(acc) - 1
attr = {'POSITION': add(v.astype('<f4'), 5126, 'VEC3', 34962, mm=True), 'NORMAL': add(N.astype('<f4'), 5126, 'VEC3', 34962)}; attr['COLOR_0'] = add(np.concatenate([col, np.ones((len(v), 1))], 1).astype('<f4'), 5126, 'VEC4', 34962); attr['JOINTS_0'] = add(k.astype('<u1'), 5121, 'VEC4', 34962); attr['WEIGHTS_0'] = add(w.astype('<f4'), 5126, 'VEC4', 34962)
idx = add(t.astype('<u2').reshape(-1), 5123, 'SCALAR', 34963) if len(v) < 65535 else add(t.astype('<u4').reshape(-1), 5125, 'SCALAR', 34963)
ibm = np.stack([np.array([[1, 0, 0, 0], [0, 1, 0, 0], [0, 0, 1, 0], [*(-p), 1]], '<f4').reshape(16) for p in pos]); ib = add(ibm.astype('<f4'), 5126, 'MAT4')
nodes = [{'name': names[i], 'translation': (pos[i] - (pos[parents[i]] if parents[i] >= 0 else 0)).tolist(), **({'children': [c for c in range(J) if parents[c] == i]} if i in parents else {})} for i in range(J)]
nodes += [{'name': 'handMesh', 'mesh': 0, 'skin': 0}, {'name': 'hand', 'children': [0, J]}]
g = {'asset': {'version': '2.0', 'generator': 'Quiet Village make_hand.py', 'copyright': 'Original work, CC0'}, 'scene': 0, 'scenes': [{'nodes': [J + 1]}], 'nodes': nodes, 'meshes': [{'name': 'hand', 'primitives': [{'attributes': attr, 'indices': idx, 'material': 0}]}], 'materials': [{'name': 'skin', 'pbrMetallicRoughness': {'metallicFactor': 0, 'roughnessFactor': .56}}], 'skins': [{'joints': list(range(J)), 'skeleton': 0, 'inverseBindMatrices': ib}], 'accessors': acc, 'bufferViews': views, 'buffers': [{'byteLength': len(bin_)}]}
js = json.dumps(g, separators=(',', ':')).encode(); js += b' ' * (-len(js) % 4); bin_ += b'\0' * (-len(bin_) % 4)
with open(OUT, 'wb') as fh: fh.write(struct.pack('<4sII', b'glTF', 2, 12 + 8 + len(js) + 8 + len(bin_)) + struct.pack('<I4s', len(js), b'JSON') + js + struct.pack('<I4s', len(bin_), b'BIN\0') + bytes(bin_))
print('wrote', os.path.getsize(OUT) // 1024, 'KB')
