#!/usr/bin/env python3
"""Original procedural PBR surface layers (1024 px, tileable). Albedo+cavity AO (RGBA) and normal.xy+roughness+AO packed as WebP.
Run: python3 tools/assets/make_textures.py   (numpy, scipy, Pillow)"""
import numpy as np, os, sys, json
from PIL import Image
from scipy.spatial import cKDTree
from scipy.ndimage import gaussian_filter
N = 1024; OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'public', 'assets', 'textures', 'surf'); os.makedirs(OUT, exist_ok=True)
X, Y = np.meshgrid(np.arange(N) / N, np.arange(N) / N)
q5 = lambda t: t * t * t * (t * (t * 6 - 15) + 10)
def vn(fx, fy, seed):
    g = np.random.default_rng(seed).random((fy, fx)); x = np.arange(N) / N * fx; xi = x.astype(int); u = q5(x - xi); y = np.arange(N) / N * fy; yi = y.astype(int); v = q5(y - yi)[:, None]
    A = g[:, xi] * (1 - u) + g[:, (xi + 1) % fx] * u; return A[yi] * (1 - v) + A[(yi + 1) % fy] * v
def fbm(fx, fy, seed, o=5, gain=.5):
    s = 0; a = 1; n = 0
    for i in range(o): s = s + a * vn(min(N, fx << i), min(N, fy << i), seed + i * 101); n += a; a *= gain
    return s / n
def st(a, b, x): t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)
def norm01(a): return (a - a.min()) / (a.max() - a.min() + 1e-9)
def cont(a, c=1.6): return np.clip((a - .5) * c + .5, 0, 1)
def worley(f, seed, jit=.9, fy=None):
    fy = fy or f; r = np.random.default_rng(seed); gx, gy = np.meshgrid(np.arange(f), np.arange(fy)); px = (gx + .5 + (r.random((fy, f)) - .5) * jit) / f; py = (gy + .5 + (r.random((fy, f)) - .5) * jit) / fy
    P = np.stack([px.ravel(), py.ravel()], 1); al = np.concatenate([P + [i, j] for i in (-1, 0, 1) for j in (-1, 0, 1)]); ids = np.tile(np.arange(f * fy), 9); keep = (al > -.35).all(1) & (al < 1.35).all(1); al = al[keep]; ids = ids[keep]
    sc = np.array([f, fy]); d, i = cKDTree(al * sc).query(np.stack([X.ravel(), Y.ravel()], 1) * sc, k=2, workers=2); return d[:, 0].reshape(N, N), d[:, 1].reshape(N, N), ids[i[:, 0]].reshape(N, N)
def rnd_id(ids, seed): return np.random.default_rng(seed).random(ids.max() + 1)[ids]
def warp(a, dx, dy): xi = ((np.arange(N)[None, :] + dx * N) % N).astype(int); yi = ((np.arange(N)[:, None] + dy * N) % N).astype(int); return a[yi, xi]
def col(h): return np.array([int(h[i:i + 2], 16) / 255 for i in (1, 3, 5)])
def mix(a, b, t): t = np.asarray(t)[..., None] if np.ndim(t) == 2 else t; return a * (1 - t) + b * t
def solid(h): return np.ones((N, N, 3)) * col(h)
def grade(t, stops):
    t = np.clip(t, 0, 1); ks = [s[0] for s in stops]; cs = np.array([col(s[1]) for s in stops]); return np.stack([np.interp(t, ks, cs[:, c]) for c in range(3)], -1)
LAYERS = []
ONLY = set(filter(None, (sys.argv[sys.argv.index('--only') + 1] if '--only' in sys.argv else '').split(',')))  # e.g. --only weave,tatami
# Thread and rush counts are powers of two: 96 threads on 1024 pixels fall between the pixels of the smaller mip levels and beat.
def save(name, tile, alb, h, rough, ao=None, nscale=1.0):
    if ONLY and name not in ONLY: LAYERS.append(dict(name=name, tile=tile)); return
    d = tile / N; dx = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) / (2 * d) * nscale; dy = (np.roll(h, -1, 0) - np.roll(h, 1, 0)) / (2 * d) * nscale; l = np.sqrt(dx * dx + dy * dy + 1); nx, ny = -dx / l, -dy / l
    if ao is None: b = gaussian_filter(h, 6, mode='wrap'); s = np.std(h - b) + 1e-9; ao = np.clip(1 + (h - b) / s * .11, .45, 1)
    a = np.clip(np.dstack([alb, ao]), 0, 1); n = np.clip(np.dstack([nx * .5 + .5, ny * .5 + .5, np.clip(rough, .03, 1), ao]), 0, 1); i = len(LAYERS)
    Image.fromarray((a * 255 + .5).astype(np.uint8), 'RGBA').save(f'{OUT}/{i:02d}_a.webp', quality=88, method=4, exact=True); Image.fromarray((n * 255 + .5).astype(np.uint8), 'RGBA').save(f'{OUT}/{i:02d}_n.webp', quality=92, method=4, exact=True)
    LAYERS.append(dict(name=name, tile=tile)); print(i, name, flush=True)
def lines(p, w): p = p % 1; return np.minimum(p, 1 - p) < w

# 0 plain
n = fbm(8, 8, 1, 6); f = vn(512, 512, 2); save('plain', 1.0, mix(solid('#f4f3f0'), solid('#ffffff'), cont(n)), (n * .4 + f * .15) * .0006, .62 + .12 * (n - .5) + .05 * (f - .5))
# 1 asphalt
d1, d2, ids = worley(190, 5); r = rnd_id(ids, 6); big = fbm(3, 3, 7, 5); fine = vn(700, 700, 8); stone = st(.62, .2, d1); wear = cont(fbm(5, 5, 9, 4), 2)
a = grade(.32 + .30 * (r - .5) + .28 * (big - .5) + .16 * (fine - .5), [(0, '#2b2b2c'), (.35, '#4a4a49'), (.7, '#62615e'), (1, '#8a8883')]); c1 = np.abs(fbm(4, 4, 31, 5) - .5); crack = st(.006, .0015, c1) * st(.55, .7, fbm(3, 3, 33, 3)); a = a * (1 - .45 * crack[..., None])
save('asphalt', 3.0, a, stone * .0032 * (.5 + r * .6) + big * .004 - crack * .004, .86 - .1 * wear + .06 * (fine - .5), np.clip(.72 + .28 * stone - crack * .3, 0, 1))
# 2 concrete
b = fbm(4, 4, 11, 6); s = fbm(20, 2, 12, 5); pin = vn(300, 300, 13); pits = st(.86, .93, pin) * st(.4, .6, vn(60, 60, 14)); streak = st(.52, .78, s) * st(.2, .9, vn(3, 3, 15))
a = grade(.55 + .5 * (b - .5) + .1 * (vn(600, 600, 16) - .5) - .22 * streak, [(0, '#6f6d67'), (.4, '#8f8d86'), (.7, '#a9a69d'), (1, '#bdb9ae')]); a = mix(a, a * .62, pits)
save('concrete', 3.0, a, b * .004 + vn(400, 400, 17) * .0008 - pits * .003, .86 - .08 * (b - .5))
# 3 concrete block wall 4x8 blocks
u = X * 4; v = Y * 8; row = np.floor(v).astype(int); uo = u + (row % 2) * .5; g = np.maximum(st(.035, .012, np.minimum(uo % 1, 1 - uo % 1)), st(.07, .025, np.minimum(v % 1, 1 - v % 1))); idb = (np.floor(uo).astype(int) % 4 + row * 4); r = np.random.default_rng(3).random(64)[idb]; b = fbm(6, 6, 21, 6); s = fbm(14, 2, 22, 5)
a = grade(.55 + .16 * (r - .5) + .4 * (b - .5) - .2 * st(.55, .8, s), [(0, '#66645e'), (.5, '#94928a'), (1, '#b7b4aa')]); a = mix(a, a * .72, g); m = st(.6, .85, fbm(5, 5, 24, 5)) * .35; a = mix(a, solid('#5d6a45'), m)
save('cblock', 1.6, a, b * .003 + vn(330, 330, 23) * .0016 - g * .006, .9 - .05 * b, np.clip(1 - g * .45, 0, 1))
# 4 plaster
b = fbm(5, 5, 41, 6); f = vn(420, 420, 42) * .6 + vn(210, 210, 43) * .4; s = fbm(18, 1, 44, 5); save('plaster', 2.4, grade(.62 + .45 * (b - .5) - .16 * st(.55, .85, s) + .06 * (f - .5), [(0, '#cfc9bb'), (.5, '#e6e1d5'), (1, '#f3efe6')]), b * .002 + f * .0011, .9 + .05 * (f - .5), .94 + .06 * f)
# wood helpers: grain along V
def grain(seed, fx=26, stretch=2, rings=9.0):
    w = fbm(3, 1, seed, 4); base = fbm(fx, stretch, seed + 1, 5); p = (X * 3 + w * 1.1 + base * .16) * rings; ring = .5 + .5 * np.sin(p * 2 * np.pi); fib = vn(420, 6, seed + 2) * .6 + vn(900 if 900 < N else N, 12, seed + 3) * .4; return ring, fib, base
# 5 board and batten, weathered, 8 boards
k = 8; bi = np.floor(X * k).astype(int); ring, fib, base = grain(51, 40, 2, 5); off = np.random.default_rng(52).random(k); yy = ((np.arange(N)[:, None] + (off[bi] * N)) % N).astype(int); ring = np.take_along_axis(ring, yy, 0); fib = np.take_along_axis(fib, yy, 0); e = X * k % 1; gap = st(.045, .015, np.minimum(e, 1 - e)); t = off[bi]
a = grade(.45 + .22 * (t - .5) + .26 * (ring - .5) + .34 * (fib - .5) + .3 * (fbm(5, 3, 55, 5) - .5), [(0, '#4b3a2c'), (.4, '#7a6250'), (.7, '#977f6a'), (1, '#b7a48f')]); a = a * (1 - .8 * gap[..., None]); save('board', 1.2, a, fib * .0016 + ring * .0009 - gap * .009, .83 + .1 * (fib - .5), np.clip(1 - gap * .6, 0, 1))
# 6 smooth timber
ring, fib, base = grain(61, 22, 1, 7); save('timber', 1.2, grade(.5 + .30 * (ring - .5) + .3 * (fib - .5) + .3 * (base - .5), [(0, '#6b4a30'), (.4, '#94694590'[:7]), (.7, '#b08558'), (1, '#c9a274')]), fib * .0005 + ring * .0003, .58 + .14 * (fib - .5) - .06 * (ring - .5))
# 7 floor planks: 12 columns, staggered joints
k = 12; bi = np.floor(X * k).astype(int); rs = np.random.default_rng(71); off = rs.random(k); t = rs.random((k, 2)); ring, fib, base = grain(72, 30, 1, 4); yy = ((np.arange(N)[:, None] + (off[bi] * N)) % N).astype(int); ring = np.take_along_axis(ring, yy, 0); fib = np.take_along_axis(fib, yy, 0); e = X * k % 1; yj = (Y + off[bi]) % 1; joint = st(.0022, .0008, np.minimum(yj, 1 - yj)); half = (yj > .5).astype(int); gap = np.maximum(st(.03, .008, np.minimum(e, 1 - e)), joint); tt = t[bi, half]
a = grade(.5 + .26 * (tt - .5) + .24 * (ring - .5) + .26 * (fib - .5), [(0, '#5c3d27'), (.4, '#855c3c'), (.7, '#a3754e'), (1, '#bd9067')]); a = a * (1 - .7 * gap[..., None]); save('floorwood', 1.8, a, fib * .0004 - gap * .0025, .42 + .16 * (fib - .5) + .12 * (fbm(6, 6, 75, 4) - .5) + gap * .3, np.clip(1 - gap * .5, 0, 1))
# 8 kawara courses 4x4 (waves come from geometry)
v = Y * 4; u = X * 4; e = v % 1; ids = (np.floor(v).astype(int) * 4 + np.floor(u).astype(int)); r = np.random.default_rng(81).random(16)[ids]; b = fbm(6, 6, 82, 6); lip = st(.0, .1, e) * st(1.0, .985, e); side = st(.02, .006, np.minimum(u % 1, 1 - u % 1)); hh = (1 - e) * 0 + e * .016; a = grade(.5 + .34 * (r - .5) + .5 * (b - .5), [(0, '#3d4247'), (.5, '#5b6166'), (1, '#7f858a')]); a = mix(a, a * .42, st(.07, .0, e)); a = mix(a, solid('#6e7455'), st(.66, .85, fbm(7, 7, 84, 5)) * .3); save('kawara', 1.06, a, hh + b * .001 - side * .003, .5 + .2 * (b - .5) + .1 * (r - .5), np.clip(1 - .5 * st(.12, 0, e) - .2 * side, 0, 1))
# 9 corrugated iron, waves along V
w = .5 + .5 * np.cos(X * 16 * 2 * np.pi); b = fbm(6, 4, 91, 6); s = fbm(48, 1, 92, 5); ru = st(.56, .8, b * .5 + s * .5); a = mix(solid('#dfe2e2') * (.92 + .1 * (b[..., None] - .5)), grade(vn(200, 60, 93), [(0, '#6f3f22'), (.6, '#93562c'), (1, '#a9764c')]), ru * .85); save('corrugated', 1.2, a, w * .009, .42 + .45 * ru + .1 * (b - .5), .72 + .28 * w)
# 10 painted metal
b = fbm(7, 7, 101, 6); chips = st(.80, .84, fbm(24, 24, 102, 4)) * st(.58, .78, b) * .55; a = mix(solid('#f2f2f0') * (.95 + .09 * (b[..., None] - .5)), solid('#70452b'), chips); save('metal', 1.0, a, -chips * .0008 + vn(260, 260, 103) * .0001, .36 + .12 * (b - .5) + chips * .5)
# 11 rust
b = fbm(9, 9, 111, 6); f = vn(330, 330, 112); save('rust', 1.0, grade(.5 + .8 * (b - .5) + .2 * (f - .5), [(0, '#3f2417'), (.35, '#6b3a20'), (.65, '#8d5230'), (1, '#b27a4c')]), b * .003 + f * .0012, .86 + .1 * (f - .5))
# 12 gravel
d1, d2, ids = worley(34, 121, .95); r = rnd_id(ids, 122); r2 = rnd_id(ids, 123); p = st(.0, .34, d2 - d1); d3, d4, id2 = worley(90, 124); p2 = st(0, .3, d4 - d3); top = (r > .25); hgt = np.where(top, p * (.55 + .5 * r), p2 * .22); a = grade(np.where(top, r2, rnd_id(id2, 125)), [(0, '#6d6a63'), (.35, '#8b877d'), (.7, '#a7a294'), (1, '#c2bcae')]) * (.86 + .2 * (fbm(60, 60, 126, 3)[..., None] - .5)); a = a * (.42 + .58 * st(0, .5, hgt)[..., None]); save('gravel', 1.5, a, hgt * .016, .9 - .1 * r, np.clip(.35 + .8 * hgt, 0, 1))
# 13 dirt
b = fbm(4, 4, 131, 7); d1, d2, ids = worley(46, 132); peb = (rnd_id(ids, 133) > .82) * st(.0, .3, .34 - d1); a = grade(.5 + .7 * (b - .5) + .16 * (vn(500, 500, 134) - .5), [(0, '#59483700'[:7]), (.4, '#7d6850'), (.7, '#978167'), (1, '#b3a084')]); a = mix(a, solid('#a39c8d') * (.75 + .4 * rnd_id(ids, 135)[..., None]), np.clip(peb * 2, 0, 1)); save('dirt', 2.5, a, b * .02 + vn(300, 300, 136) * .003 + peb * .02, .94 - .1 * peb)
# 14 grass ground: many short strokes
def strokes(n, seed, ln, wd, cols, ang=None, bg=None, spread=9.0):
    import cairocffi as cairo
    S = N; sf = cairo.ImageSurface(cairo.FORMAT_ARGB32, S, S); c = cairo.Context(sf); r = np.random.default_rng(seed); bgc = bg; c.set_source_rgb(*bgc); c.paint(); c.set_line_cap(cairo.LINE_CAP_ROUND)
    P = r.random((n, 2)) * S; A = r.random(n) * 6.283 if ang is None else ang + (r.random(n) - .5) * spread; L = ln * (.5 + r.random(n)); K = r.integers(0, len(cols), n); W = wd * (.6 + .8 * r.random(n)); br = .82 + .36 * r.random(n)
    hs = cairo.ImageSurface(cairo.FORMAT_A8, S, S)
    for i in range(n):
        x, y = P[i]; dx, dy = np.cos(A[i]) * L[i], np.sin(A[i]) * L[i]; cc = np.clip(cols[K[i]] * br[i], 0, 1) * (.72 + .4 * i / n)
        c.set_line_width(W[i]); c.set_source_rgb(*np.clip(cc, 0, 1))
        for ox in ((0, -S) if x + abs(dx) > S - 4 else (0, S) if x - abs(dx) < 4 else (0,)):
            for oy in ((0, -S) if y + abs(dy) > S - 4 else (0, S) if y - abs(dy) < 4 else (0,)):
                c.move_to(x + ox, y + oy); c.curve_to(x + ox + dx * .3 - dy * .12, y + oy + dy * .3 + dx * .12, x + ox + dx * .7 - dy * .1, y + oy + dy * .7 + dx * .1, x + ox + dx, y + oy + dy); c.stroke()
    a = np.frombuffer(sf.get_data(), np.uint8).reshape(S, S, 4)[..., [2, 1, 0]].astype(np.float32) / 255; return a
gc = [col(h) for h in ('#4f6a2c', '#5f7a34', '#6f8a3e', '#7f9649', '#8f9a55', '#58702f', '#a29f63')]
a = strokes(26000, 141, 30, 2.6, gc, bg=col('#3c4a24')); lum = a.mean(-1); m = fbm(3, 3, 142, 5); a = np.clip(a * (.8 + .45 * m[..., None]), 0, 1); save('grass', 2.6, a, norm01(gaussian_filter(lum, 1, mode='wrap')) * .03, .93 - .08 * lum)
# 15 forest litter
a = strokes(20000, 151, 26, 2.2, [col(h) for h in ('#5a4128', '#6f5132', '#7f6040', '#8c7048', '#4a3622', '#66603a')], bg=col('#33261a')); d1, d2, ids = worley(16, 152); lum = a.mean(-1); m = fbm(4, 4, 153, 5); a = mix(a * (.7 + .5 * m[..., None]), solid('#4e5c30') * (.7 + .6 * lum[..., None]), st(.62, .78, fbm(5, 5, 154, 5)) * .7); save('litter', 2.6, a, norm01(gaussian_filter(lum, 1, mode='wrap')) * .03 + m * .02, .95 - .05 * lum)
# 16 mossy stone
b = fbm(6, 6, 161, 7); f = vn(380, 380, 162); mo = st(.42, .62, fbm(5, 5, 163, 6)); a = mix(grade(b, [(0, '#5c5b55'), (.5, '#85837a'), (1, '#a8a598')]), grade(.5 + .5 * (f - .5) + .5 * (b - .5), [(0, '#39461f'), (.5, '#5c6d2f'), (1, '#87964c')]), mo); save('moss', 1.8, a, b * .02 + mo * .01 + f * .003 * mo, .92 - .05 * b)
# 17 cliff rock
wx = fbm(3, 3, 171, 5) * .12; b = fbm(4, 4, 172, 7); strat = fbm(2, 14, 173, 6); strat = warp(strat, wx, wx * .6); cr = st(.03, .004, np.abs(warp(fbm(5, 5, 174, 5), wx, -wx) - .5)); a = grade(.5 + .55 * (strat - .5) + .5 * (b - .5) - .25 * cr, [(0, '#4c4842'), (.4, '#736d63'), (.7, '#928b7e'), (1, '#b1a998')]); a = mix(a, solid('#66703f'), st(.6, .8, fbm(4, 4, 176, 6)) * .45); save('rock', 5.0, a, strat * .16 + b * .2 - cr * .07, .9 - .08 * strat, np.clip(1 - cr * .5, 0, 1))
# 18 flagstones
d1, d2, ids = worley(5, 181, .72); e = d2 - d1; wob = (fbm(30, 30, 182, 3) - .5) * .05; g = st(.085, .03, e + wob); r = rnd_id(ids, 183); b = fbm(9, 9, 184, 6); a = grade(.5 + .4 * (r - .5) + .5 * (b - .5), [(0, '#75726a'), (.5, '#98948a'), (1, '#b9b4a7')]); a = mix(a, grade(fbm(20, 20, 185, 4), [(0, '#4a4a35'), (1, '#6c6e4a')]), g); save('flagstone', 2.4, a, b * .006 + (1 - g) * .014 * (.7 + r * .5), .84 - .1 * b + g * .1, np.clip(1 - g * .55, 0, 1))
# 19 ishigaki dry stone wall
d1, d2, ids = worley(6, 191, .8, 7); e = d2 - d1 + (fbm(24, 24, 192, 4) - .5) * .06; g = st(.12, .02, e); r = rnd_id(ids, 193); b = fbm(7, 7, 194, 7); dome = np.sqrt(np.clip(e, 0, .5) / .5); a = grade(.5 + .55 * (r - .5) + .55 * (b - .5), [(0, '#5e5b54'), (.5, '#858177'), (1, '#aca798')]); a = mix(a, a * .28, g); a = mix(a, solid('#5b6839'), st(.6, .8, fbm(6, 6, 195, 6)) * .5 * (1 - g)); save('ishigaki', 2.6, a, dome * .07 + b * .02, .92 - .06 * b, np.clip(1 - g * .7, 0, 1))
# 20 sand
b = fbm(5, 5, 201, 7); rip = .5 + .5 * np.sin((Y * 22 + fbm(3, 3, 202, 4) * 3.0) * 2 * np.pi); f = vn(1024, 1024, 203); save('sand', 3.0, grade(.55 + .4 * (b - .5) + .18 * (f - .5) + .06 * (rip - .5), [(0, '#a8977a'), (.5, '#c6b796'), (1, '#dfd3b8')]), b * .02 + rip * .004, .95 + .05 * (f - .5))
# 21 tatami rush weave
u = X * 128; v = Y * 64; w = .5 + .5 * np.sin(v * 2 * np.pi); c = np.abs((u % 1) - .5) * 2; ph = (np.floor(u) % 2) * np.pi; w = .5 + .5 * np.sin(v * 2 * np.pi + ph); b = fbm(3, 30, 211, 4); a = grade(.5 + .34 * (w - .5) + .5 * (b - .5) + .14 * (vn(200, 1000, 212) - .5), [(0, '#8b8453'), (.4, '#b0a76f'), (.75, '#c8bf88'), (1, '#ddd4a3')]); save('tatami', .96, a, w * (1 - c * .6) * .0016, .72 + .1 * (b - .5), .8 + .2 * w)
# 22 washi paper
f = strokes(5200, 221, 90, 1.0, [col('#fffdf4'), col('#f1ead8'), col('#e8dfc9')], bg=col('#f6f0e2')); b = fbm(4, 4, 222, 5); save('washi', .8, np.clip(f * (.95 + .08 * b[..., None]), 0, 1), f.mean(-1) * .0008, np.full((N, N), .9))
# 23 woven cloth
u = X * 64; v = Y * 64; pu = np.abs(np.sin(u * np.pi)); pv = np.abs(np.sin(v * np.pi)); over = ((np.floor(u) + np.floor(v)) % 2) == 0; hh = np.where(over, pu * (.6 + .4 * pv), pv * (.6 + .4 * pu)); b = fbm(6, 6, 231, 5); save('weave', .16, np.ones((N, N, 3)) * (.78 + .2 * hh + .1 * (b - .5))[..., None], hh * .0007, .92 - .06 * hh, .7 + .3 * hh)
# 24 glazed wall tile 8x8
k = 8; eu = X * k % 1; ev = Y * k % 1; m = np.minimum(np.minimum(eu, 1 - eu), np.minimum(ev, 1 - ev)); g = st(.035, .018, m); r = np.random.default_rng(241).random(64)[(np.floor(Y * k) * k + np.floor(X * k)).astype(int)]; b = fbm(5, 5, 242, 4); a = solid('#f1f5f4') * (.93 + .1 * (r[..., None] - .5)); a = mix(a, solid('#9c9d98'), g); save('walltile', .8, a, st(.02, .09, m) * .0022 + b * .0004, .12 + .06 * r + g * .7, np.clip(1 - .4 * g, 0, 1))
# 25 round mosaic floor
d1, d2, ids = worley(40, 251, .12); r = rnd_id(ids, 252); g = st(.36, .44, d1); a = grade(r, [(0, '#8fa7a6'), (.4, '#b9c9c6'), (.8, '#dbe4e0'), (1, '#6f8f95')]); a = mix(a, solid('#8b8a84'), g); save('mosaic', 1.2, a, (1 - g) * .0018, .2 + .1 * r + g * .6, np.clip(1 - .35 * g, 0, 1))
# 26 paddy mud
b = fbm(5, 5, 261, 7); save('mud', 3.5, grade(b, [(0, '#3a3125'), (.5, '#5a4c39'), (1, '#7a6a50')]), b * .03, .5 + .3 * b)
# 27 cedar bark
s = fbm(26, 2, 271, 6); s2 = fbm(60, 3, 272, 4); r = np.abs(s - .5) * 2; f = st(.0, .28, r); a = grade(.45 + .5 * (f - .5) + .4 * (s2 - .5), [(0, '#3a241a'), (.4, '#6a4532'), (.7, '#8d6650'), (1, '#ae8a72')]); save('cedarbark', 1.0, a, f * .014 + s2 * .006, .94 - .04 * f, np.clip(.45 + .55 * f, 0, 1))
# 28 cherry bark
b = fbm(5, 7, 281, 6); l = fbm(7, 60, 282, 3); len_ = st(.62, .72, l) * st(.4, .6, vn(9, 30, 283)); a = grade(.4 + .5 * (b - .5), [(0, '#2e2622'), (.5, '#54474100'[:7]), (1, '#7c6d64')]); a = mix(a, solid('#a08b7a'), len_ * .8); save('cherrybark', .9, a, b * .012 + len_ * .005, .8 - .1 * b)
# 29 soft-touch dash grain
d1, d2, ids = worley(120, 291, .8); g = st(.0, .22, d2 - d1); save('dashgrain', .22, np.ones((N, N, 3)) * (.88 + .1 * g)[..., None], g * .00022, .66 + .08 * (1 - g), .85 + .15 * g)
# 30 straw rope / thatch
a = strokes(24000, 301, 120, 2.0, [col(h) for h in ('#a98f5b', '#c1a76d', '#8d7443', '#d4bd87', '#7b6438')], ang=1.5708, bg=col('#5e4a2a'), spread=.35); lum = a.mean(-1); save('straw', 1.0, a, norm01(lum) * .008, .92 - .05 * lum)
# 31 fallen petals on grass
def petals(seed, n):
    import cairocffi as cairo
    S = N; sf = cairo.ImageSurface(cairo.FORMAT_ARGB32, S, S); c = cairo.Context(sf); r = np.random.default_rng(seed)
    for i in range(n):
        x, y = r.random(2) * S; a = r.random() * 6.283; s = 9 * (.7 + .6 * r.random()); t = r.random(); cc = col('#f7d9df') * (1 - t) + col('#ecb3c0') * t
        for ox in (-S, 0, S):
            for oy in (-S, 0, S):
                if -20 < x + ox < S + 20 and -20 < y + oy < S + 20:
                    c.save(); c.translate(x + ox, y + oy); c.rotate(a); c.scale(s, s * (.55 + .35 * t)); c.move_to(0, 1); c.curve_to(-1.1, .3, -.8, -.9, -.12, -1); c.line_to(0, -.78); c.line_to(.12, -1); c.curve_to(.8, -.9, 1.1, .3, 0, 1); c.set_source_rgba(*cc, 1); c.fill(); c.restore()
    return np.frombuffer(sf.get_data(), np.uint8).reshape(S, S, 4)[..., [2, 1, 0, 3]].astype(np.float32) / 255
g = np.array(Image.open(f'{OUT}/14_a.webp').convert('RGB')).astype(np.float32) / 255; p = petals(311, 2300); a = mix(g * .92, p[..., :3] / np.maximum(p[..., 3:], 1e-3), p[..., 3]); lum = g.mean(-1); save('petalgrass', 2.6, a, norm01(gaussian_filter(lum, 1, mode='wrap')) * .026 * (1 - p[..., 3]) + p[..., 3] * .02, .9 - .15 * p[..., 3])
# 32 dense clipped leaves for tea rows and hedges
def leaves(seed, n, cols):
    import cairocffi as cairo
    S = N; sf = cairo.ImageSurface(cairo.FORMAT_ARGB32, S, S); c = cairo.Context(sf); r = np.random.default_rng(seed); c.set_source_rgb(*col('#1c2a12')); c.paint(); hsf = np.zeros((S, S), np.float32)
    for i in range(n):
        x, y = r.random(2) * S; a = r.random() * 6.283; L = 27 * (.7 + .6 * r.random()); w = L * .3; cc = np.clip(col(cols[r.integers(len(cols))]) * (.42 + .72 * i / n) * (.85 + .3 * r.random()), 0, 1)
        for ox in (-S, 0, S):
            for oy in (-S, 0, S):
                if -40 < x + ox < S + 40 and -40 < y + oy < S + 40:
                    c.save(); c.translate(x + ox, y + oy); c.rotate(a); c.move_to(0, 0); c.curve_to(L * .3, -w, L * .7, -w * .8, L, 0); c.curve_to(L * .7, w * .8, L * .3, w, 0, 0); g = cairo.LinearGradient(0, -w, 0, w); g.add_color_stop_rgb(0, *np.clip(cc * 1.2, 0, 1)); g.add_color_stop_rgb(.48, *cc); g.add_color_stop_rgb(.52, *(cc * .8)); g.add_color_stop_rgb(1, *(cc * .9)); c.set_source(g); c.fill(); c.restore()
    return np.frombuffer(sf.get_data(), np.uint8).reshape(S, S, 4)[..., [2, 1, 0]].astype(np.float32) / 255
a = leaves(321, 9000, ['#4f7a2c', '#628f36', '#7aa544', '#93b957', '#466f2a']); lum = a.mean(-1); m = fbm(4, 4, 322, 4); save('hedge', 1.2, np.clip(a * (.86 + .3 * m[..., None]), 0, 1), norm01(gaussian_filter(lum, 1.2, mode='wrap')) * .03, .7 - .12 * lum, np.clip(.4 + 1.5 * lum, 0, 1))
# 33 old brick
k1, k2 = 6, 14; v = Y * k2; row = np.floor(v).astype(int); uo = X * k1 + (row % 2) * .5; g = np.maximum(st(.05, .02, np.minimum(uo % 1, 1 - uo % 1)), st(.11, .05, np.minimum(v % 1, 1 - v % 1))); idb = (np.floor(uo).astype(int) % k1 + row * k1); r = np.random.default_rng(331).random(k1 * k2)[idb]; b = fbm(8, 8, 332, 6); a = grade(.5 + .6 * (r - .5) + .4 * (b - .5), [(0, '#5e2f22'), (.4, '#8a4a35'), (.7, '#a4614a'), (1, '#bb8068')]); a = mix(a, solid('#8f887a') * (.8 + .4 * b[..., None]), g); save('brick', 1.3, a, b * .003 + vn(300, 300, 333) * .001 - g * .008, .88 - .05 * b, np.clip(1 - g * .4, 0, 1))
json.dump(LAYERS, open(os.path.join(OUT, 'layers.json'), 'w')); print('total', sum(os.path.getsize(os.path.join(OUT, f)) for f in os.listdir(OUT)) / 1e6, 'MB')
