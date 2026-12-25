#!/usr/bin/env python3
"""Original foliage cut-outs drawn with cairo: 4x5 cells of 512 px, RGBA WebP with bled colour."""
import numpy as np, cairocffi as cairo, os, math
from PIL import Image
from scipy.ndimage import gaussian_filter
S = 1024; C = 512; OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'public', 'assets', 'textures'); TAU = math.tau
def hx(h): return np.array([int(h[i:i + 2], 16) / 255 for i in (1, 3, 5)])
def cell(seed): s = cairo.ImageSurface(cairo.FORMAT_ARGB32, S, S); c = cairo.Context(s); c.set_line_cap(cairo.LINE_CAP_ROUND); return s, c, np.random.default_rng(seed)
def done(s): a = np.frombuffer(s.get_data(), np.uint8).reshape(S, S, 4)[..., [2, 1, 0, 3]].astype(np.float32) / 255; return np.array(Image.fromarray((a * 255).astype(np.uint8), 'RGBa').resize((C, C), Image.LANCZOS)).astype(np.float32) / 255  # premultiplied
def leaf(c, x, y, a, L, W, col, vein=.12, tip=.0):
    c.save(); c.translate(x, y); c.rotate(a); c.move_to(0, 0); c.curve_to(L * .25, -W, L * .7, -W * .8, L, tip); c.curve_to(L * .7, W * .8, L * .25, W, 0, 0); g = cairo.LinearGradient(0, -W, 0, W); g.add_color_stop_rgb(0, *np.clip(col * 1.16, 0, 1)); g.add_color_stop_rgb(.5, *col); g.add_color_stop_rgb(1, *(col * .8)); c.set_source(g); c.fill()
    if vein: c.move_to(L * .04, 0); c.line_to(L * .92, 0); c.set_source_rgba(*np.clip(col * 1.5, 0, 1), vein * 3); c.set_line_width(max(1, W * .1)); c.stroke()
    c.restore()
def twig(c, pts, w, col): c.set_source_rgb(*col); c.set_line_width(w); c.move_to(*pts[0]); [c.line_to(*p) for p in pts[1:]]; c.stroke()
def blossom(c, x, y, r, a, t, sq, dark):
    c.save(); c.translate(x, y); c.rotate(a); c.scale(1, sq); base = (hx('#fdf1f4') * (1 - t) + hx('#f3bccb') * t) * dark
    for k in range(5):
        c.save(); c.rotate(k * TAU / 5); c.move_to(0, 0); c.curve_to(-r * .55, -r * .35, -r * .52, -r * 1.0, -r * .12, -r * 1.02); c.line_to(0, -r * .86); c.line_to(r * .12, -r * 1.02); c.curve_to(r * .52, -r * 1.0, r * .55, -r * .35, 0, 0); g = cairo.RadialGradient(0, 0, r * .05, 0, 0, r); g.add_color_stop_rgb(0, *(hx('#e58ba5') * dark)); g.add_color_stop_rgb(.35, *base); g.add_color_stop_rgb(1, *np.clip(base * 1.03, 0, 1)); c.set_source(g); c.fill_preserve(); c.set_source_rgba(.78, .5, .6, .28); c.set_line_width(1.4); c.stroke(); c.restore()
    c.set_source_rgb(*(hx('#d9a24a') * dark))
    for k in range(9): q = k * TAU / 9 + .2; c.move_to(0, 0); c.line_to(math.cos(q) * r * .34, math.sin(q) * r * .34); c.set_line_width(1.3); c.stroke(); c.arc(math.cos(q) * r * .36, math.sin(q) * r * .36, 2.1, 0, TAU); c.fill()
    c.restore()
def sakura(seed, n, spread, leaves=0):
    s, c, r = cell(seed); br = hx('#5a463e')
    for k in range(7): a = r.random() * TAU; L = 300 + 160 * r.random(); m = (512 + math.cos(a) * L * .5 + r.normal() * 30, 512 + math.sin(a) * L * .5 + r.normal() * 30); twig(c, [(512, 512), m, (512 + math.cos(a) * L, 512 + math.sin(a) * L)], 9 - k * .6, br)
    P = []
    for i in range(n): a = r.random() * TAU; q = math.sqrt(r.random()) * spread * (.78 + .3 * math.sin(a * 3 + seed)); P.append((512 + math.cos(a) * q, 512 + math.sin(a) * q))
    for i, (x, y) in enumerate(P): d = .66 + .36 * i / n; blossom(c, x, y, 34 + 13 * r.random(), r.random() * TAU, min(1, r.random() ** 1.3), .62 + .38 * r.random(), min(1, d))
    for i in range(leaves): a = r.random() * TAU; q = spread * (.4 + .65 * r.random()); leaf(c, 512 + math.cos(a) * q, 512 + math.sin(a) * q, a + r.normal() * .6, 60 + 34 * r.random(), 13, hx('#9a6a48') * (1 - r.random() * .3) + hx('#5f7a35') * .15)
    return done(s)
def broad(seed, n, cols, L0=74, W0=22, spread=430):
    s, c, r = cell(seed)
    for k in range(6): a = r.random() * TAU; L = 340 + 90 * r.random(); twig(c, [(512, 512), (512 + math.cos(a) * L * .5 + r.normal() * 20, 512 + math.sin(a) * L * .5), (512 + math.cos(a) * L, 512 + math.sin(a) * L)], 7, hx('#54402f'))
    for i in range(n): a = r.random() * TAU; q = math.sqrt(r.random()) * spread * (.8 + .22 * math.sin(a * 4 + seed)); col = hx(cols[r.integers(len(cols))]) * (.55 + .5 * i / n) * (.86 + .28 * r.random()); leaf(c, 512 + math.cos(a) * q, 512 + math.sin(a) * q, a + r.normal() * .9, L0 * (.7 + .6 * r.random()), W0 * (.7 + .6 * r.random()), np.clip(col, 0, 1))
    return done(s)
def cedar(seed):
    s, c, r = cell(seed); cols = ['#2f4a27', '#3b5a2c', '#486a34', '#587840', '#64823f']
    def frond(x, y, a, L, dep, br):
        n = int(L / 9)
        for i in range(n):
            t = i / n; px, py = x + math.cos(a) * L * t, y + math.sin(a) * L * t + t * t * L * .16
            for sd in (-1, 1): b = a + sd * (.62 + .2 * r.random()); l = (46 if dep else 38) * (1.05 - t * .6) * (.8 + .4 * r.random()); col = hx(cols[r.integers(5)]) * br * (.8 + .4 * r.random()); c.set_source_rgb(*np.clip(col, 0, 1)); c.set_line_width(5.2 - 2 * t); c.move_to(px, py); c.curve_to(px + math.cos(b) * l * .5, py + math.sin(b) * l * .5, px + math.cos(b) * l * .8, py + math.sin(b) * l * .8 + 5, px + math.cos(b * .92 + a * .08) * l, py + math.sin(b) * l + 9); c.stroke()
        twig(c, [(x, y), (x + math.cos(a) * L * .9, y + math.sin(a) * L * .9 + .13 * L)], 4, hx('#5b4330') * br)
        if dep:
            for i in range(9): t = .12 + .82 * i / 9; sd = 1 if i % 2 else -1; frond(x + math.cos(a) * L * t, y + math.sin(a) * L * t + t * t * L * .16, a + sd * (.62 + r.random() * .3), L * (.46 - .28 * t) * (.85 + .4 * r.random()), dep - 1, br * (.8 + .35 * r.random()))
    frond(60, 380 + 60 * r.random(), .08 + r.normal() * .05, 880, 1, .72); frond(110, 470, .2, 780, 1, .95); frond(70, 440, .02, 860, 1, 1.08); return done(s)
def pine(seed):
    s, c, r = cell(seed); twig(c, [(80, 760), (420, 600), (900, 380)], 16, hx('#6b4c38')); 
    for i in range(26):
        t = r.random(); x, y = 90 + 830 * t + r.normal() * 60, 750 - 390 * t + r.normal() * 80; br = .55 + .55 * i / 26
        for k in range(70): a = -1.35 + r.normal() * .75; l = 100 + 70 * r.random(); col = hx(['#38552c', '#4a6b35', '#5d7f42', '#6f8f4c'][r.integers(4)]) * br; c.set_source_rgb(*np.clip(col, 0, 1)); c.set_line_width(3.1); c.move_to(x, y); c.line_to(x + math.cos(a) * l, y + math.sin(a) * l); c.stroke()
    return done(s)
def bamboo(seed):
    s, c, r = cell(seed)
    for k in range(9): a = .1 + r.random() * 1.0; L = 500 + 330 * r.random(); y0 = 120 + 80 * k; twig(c, [(30, y0), (30 + L * .5, y0 + L * .16), (30 + L, y0 + L * .42)], 4, hx('#8a9450'))
    for i in range(230): x, y = 50 + 900 * r.random(), 90 + 830 * r.random(); col = hx(['#5f8a35', '#76a042', '#8fb454', '#a7c268', '#567d30'][r.integers(5)]) * (.6 + .5 * i / 230); leaf(c, x, y, .45 + r.normal() * .5, 120 + 60 * r.random(), 11, np.clip(col, 0, 1), .06)
    return done(s)
def blades(seed, n, cols, h, w, lean=.35, x0=.12, x1=.88, heads=None, dk=.5):
    s, c, r = cell(seed)
    for i in range(n):
        x = S * (x0 + (x1 - x0) * r.random()); H = h * (.5 + .5 * r.random()) * (1 - .35 * abs(x / S - .5) * 2); ln = r.normal() * lean * H + (x - 512) * .22; W = w * (.7 + .6 * r.random()); col = hx(cols[r.integers(len(cols))]) * (dk + (1.08 - dk) * i / n)
        c.move_to(x - W, S); c.curve_to(x - W * .8, S - H * .5, x + ln * .45 - W * .5, S - H * .85, x + ln, S - H); c.curve_to(x + ln * .45 + W * .5, S - H * .82, x + W * .9, S - H * .5, x + W, S); g = cairo.LinearGradient(0, S, 0, S - H); g.add_color_stop_rgb(0, *np.clip(col * .55, 0, 1)); g.add_color_stop_rgb(.5, *np.clip(col, 0, 1)); g.add_color_stop_rgb(1, *np.clip(col * 1.22, 0, 1)); c.set_source(g); c.fill()
        if heads and r.random() < heads[1]: heads[0](c, r, x + ln, S - H, i / n)
    return done(s)
def seedhead(c, r, x, y, t):
    for k in range(16): a = -1.57 + r.normal() * .35; c.set_source_rgb(*(hx('#b9a870') * (.75 + .3 * r.random()))); c.set_line_width(4); c.move_to(x, y + k * 5); c.line_to(x + math.cos(a) * 20, y + k * 5 + math.sin(a) * 20); c.stroke()
def plume(c, r, x, y, t):
    for k in range(60): a = -1.4 + r.normal() * .5; l = 60 + 60 * r.random(); c.set_source_rgba(*(hx('#e6dcc2') * (.8 + .2 * r.random())), .9); c.set_line_width(2.6); c.move_to(x + r.normal() * 4, y + k * 2.2); c.curve_to(x + 10, y + k * 2 - 20, x + math.cos(a) * l * .6 + 20, y + k * 2 + math.sin(a) * l * .7, x + math.cos(a) * l + 34, y + k * 2 + math.sin(a) * l * .6); c.stroke()
def rape(c, r, x, y, t):
    for k in range(26): px, py = x + r.normal() * 24, y + r.normal() * 22 + 8; c.set_source_rgb(*(hx(['#f6d418', '#ffe23c', '#e9bf12'][r.integers(3)]) * (.82 + .2 * r.random()))); [(c.arc(px + math.cos(q) * 7, py + math.sin(q) * 7, 6.6, 0, TAU), c.fill()) for q in (0, 1.57, 3.14, 4.71)]
def wild(c, r, x, y, t):
    col = hx(['#f4f1ea', '#b9a2d8', '#f1c7d6', '#e8d65c'][r.integers(4)])
    for k in range(8): q = k * TAU / 8; leaf(c, x, y, q, 20, 6, col, 0)
    c.set_source_rgb(.9, .75, .2); c.arc(x, y, 6, 0, TAU); c.fill()
def fern(seed):
    s, c, r = cell(seed)
    for f in range(9):
        a = -2.5 + 1.9 * f / 8 + r.normal() * .08; L = 640 + 200 * r.random(); col0 = hx(['#4d7a30', '#5d8c3a', '#6e9a45'][f % 3]) * (.72 + .3 * f / 8); px, py = 512, 1010; pts = []
        for i in range(44): t = i / 44; b = a + (t * t) * (1.0 if a > -1.57 else -1.0) * .9; px += math.cos(b) * L / 44; py += math.sin(b) * L / 44; pts.append((px, py, b, t))
        for (x, y, b, t) in pts[4:]:
            for sd in (-1, 1): leaf(c, x, y, b + sd * 1.25, 88 * math.sin(min(1, t * 1.6 + .15) * math.pi * .5) * (1.05 - t) + 8, 8, np.clip(col0 * (.85 + .3 * r.random()), 0, 1), .04)
    return done(s)
def tea(seed):
    s, c, r = cell(seed)
    for i in range(620): x, y = S * r.random(), 130 + (S - 130) * r.random() ** .8; yt = (y - 130) / S; col = hx(['#3f6424', '#4f772b', '#648c35', '#86aa45', '#a6c156'][min(4, int(r.random() * 3 + (1 - yt) * 2.4 * r.random() * 1.4))]) * (.5 + .55 * i / 620); leaf(c, x, y, -1.2 + r.normal() * .8, 62 * (.7 + .5 * r.random()), 15, np.clip(col, 0, 1), .16)
    return done(s)
def bark(i): a = np.array(Image.open(f'{OUT}/surf/{i:02d}_a.webp').convert('RGB').resize((C, C), Image.LANCZOS)).astype(np.float32) / 255; return np.dstack([a, np.ones((C, C))])
G = ['#4f7a2a', '#628f34', '#79a441', '#92b352', '#aabb63']; cells = [sakura(1, 215, 430), sakura(2, 135, 440, 18), broad(3, 240, ['#3f6428', '#4f7730', '#5f8a38', '#739c44']), broad(4, 210, ['#6d9a3a', '#83ad48', '#9abf58', '#5b8833'], 66, 20), cedar(5), cedar(6), pine(7), bamboo(8),
    blades(9, 78, G, 900, 10), blades(10, 54, G + ['#b9b46a', '#c7bb78'], 960, 8, .3, heads=(seedhead, .3)), blades(11, 60, ['#6e8f3e', '#86a24c', '#9fb05c', '#b9ae6a'], 990, 9, .22, .2, .8, heads=(plume, .28)), fern(12), blades(13, 26, ['#6fae3a', '#86c04a', '#9acb5c', '#5c9a34'], 760, 7, .3, .36, .64, dk=.7), blades(14, 44, ['#5f8a3a', '#74a044', '#87ad52'], 940, 7, .2, heads=(rape, .85)), tea(15), blades(16, 60, G, 640, 8, .35, heads=(wild, .32)),
    bark(28), bark(27), bark(17), None]
g = np.zeros((C, C, 4), np.float32); y = np.arange(C) / C; x = np.arange(C) / C * 2 - 1; sh = np.sqrt(np.clip(1 - x * x * .55, 0, 1)); ring = np.exp(-((y % .5 - .25) / .012) ** 2); g[..., :3] = hx('#7f9f48')[None, None] * (sh[None, :, None] * (.86 + .14 * np.sin(y * 9)[:, None, None])); g[..., :3] = g[..., :3] * (1 - .35 * ring[:, None, None]) + .35 * ring[:, None, None] * hx('#dcd9a8'); g[..., 3] = 1; cells[19] = g
A = np.zeros((5 * C, 4 * C, 4), np.float32)
for i, t in enumerate(cells):
    if i < 16 and i not in (): t[:3] = 0 if i not in (8, 9, 10, 11, 12, 13, 14, 15) else t[:3]; t[:, :3] = 0; t[:, -3:] = 0; t[:3] = 0
    A[(i // 4) * C:(i // 4 + 1) * C, (i % 4) * C:(i % 4 + 1) * C] = t
rgb, al = A[..., :3].copy(), A[..., 3]
out = np.where(al[..., None] > .02, rgb / np.maximum(al[..., None], .02), 0)
for i in range(16):  # bleed colour inside each cell
    ys, xs = slice((i // 4) * C, (i // 4 + 1) * C), slice((i % 4) * C, (i % 4 + 1) * C); p, a = rgb[ys, xs], al[ys, xs]; acc = None
    for sg in (90, 30, 10, 3): w = gaussian_filter(a, sg); q = np.stack([gaussian_filter(p[..., k], sg) for k in range(3)], -1) / np.maximum(w, 1e-4)[..., None]; k = np.clip(w * 12, 0, 1)[..., None]; acc = q if acc is None else acc * (1 - k) + q * k
    out[ys, xs] = np.where(a[..., None] > .5, out[ys, xs], acc)
Image.fromarray((np.clip(np.dstack([out, al]), 0, 1) * 255 + .5).astype(np.uint8), 'RGBA').save(f'{OUT}/foliage.webp', quality=90, method=5, exact=True); print(os.path.getsize(f'{OUT}/foliage.webp') / 1e6, 'MB')
bg = np.ones_like(out) * np.array([.55, .66, .78]); v = out * al[..., None] + bg * (1 - al[..., None]); Image.fromarray((np.clip(v, 0, 1) * 255).astype(np.uint8)).resize((1024, 1280)).save('/tmp/foliage.jpg', quality=88)
