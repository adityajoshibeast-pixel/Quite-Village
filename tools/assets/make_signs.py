#!/usr/bin/env python3
"""Original signage, labels and instrument faces. Invented shop and place names only. Fonts: Noto CJK (SIL OFL), rasterised."""
from PIL import Image, ImageDraw, ImageFont, ImageFilter
import numpy as np, json, os, math, glob
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'public', 'assets', 'textures'); W, H = 2048, 2304
F = lambda k, s: ImageFont.truetype(glob.glob(f'/usr/share/fonts/opentype/noto/Noto{k}.ttc')[0], s, index=0)
sans = lambda s: F('SansCJK-Medium', s); bold = lambda s: F('SansCJK-Bold', s); serif = lambda s: F('SerifCJK-Bold', s); light = lambda s: F('SansCJK-Regular', s)
IM = {}; R = {}; rnd = np.random.default_rng(5); cur = [0, 0, 0]
def cell(name, w, h, bg=None, noise=6):
    im = Image.new('RGBA', (w, h), (0, 0, 0, 0) if bg is None else tuple(int(bg[i:i + 2], 16) for i in (1, 3, 5)) + (255,)); im.info['name'] = name; im.info['noise'] = noise; return im, ImageDraw.Draw(im)
def put(im):
    a = np.array(im).astype(np.float32); n = im.info.get('noise', 0)
    if n: k = Image.fromarray((rnd.random((im.size[1] // 6 + 2, im.size[0] // 6 + 2)) * 255).astype(np.uint8)).resize(im.size, Image.BICUBIC); a[..., :3] += (np.array(k).astype(np.float32)[..., None] / 255 - .5) * n * 2 + (rnd.random(a.shape[:2])[..., None] - .5) * n
    IM[im.info['name']] = Image.fromarray(np.clip(a, 0, 255).astype(np.uint8), 'RGBA')
def ctext(d, box, t, f, fill, sp=0):
    x0, y0, x1, y1 = box; bb = d.textbbox((0, 0), t, font=f); w, h = bb[2] - bb[0] + sp * (len(t) - 1), bb[3] - bb[1]; x, y = (x0 + x1 - w) / 2 - bb[0], (y0 + y1 - h) / 2 - bb[1]
    if sp: 
        for ch in t: d.text((x, y), ch, font=f, fill=fill); x += d.textlength(ch, font=f) + sp
    else: d.text((x, y), t, font=f, fill=fill)
def vtext(d, cx, y, t, f, fill, step):
    for ch in t: bb = d.textbbox((0, 0), ch, font=f); d.text((cx - (bb[2] + bb[0]) / 2, y), ch, font=f, fill=fill); y += step
def woodbg(im, c0=(92, 62, 40), amp=22):
    w, h = im.size; y = np.arange(h)[:, None]; x = np.arange(w)[None]; g = np.sin((y + 6 * np.sin(x / 90)) / 3.3 + 2 * np.sin(x / 260)) * .5 + .5 * np.sin(y / 9 + x / 400); a = np.array(im).astype(np.float32); a[..., :3] = np.array(c0) + g[..., None] * amp * np.array([1, .8, .6]); a[..., 3] = 255; r = Image.fromarray(np.clip(a, 0, 255).astype(np.uint8), 'RGBA'); r.info.update(im.info); return r, ImageDraw.Draw(r)
def sign(name, w, h, t, f, fg, bg=None, wood=None, sub=None, sp=8, border=None):
    im, d = cell(name, w, h, bg)
    if wood: im, d = woodbg(im, wood)
    if border: d.rounded_rectangle([8, 8, w - 9, h - 9], 10, outline=border, width=4)
    ctext(d, (0, 0, w, h * (.72 if sub else 1)), t, f, fg, sp)
    if sub: ctext(d, (0, h * .66, w, h * .96), sub, light(int(h * .17)), fg, 2)
    put(im)
# shopping street
sign('cafe', 640, 150, '喫茶 ひだまり', serif(84), '#f1e3c4', wood=(70, 46, 30), sub='KISSATEN HIDAMARI'); sign('maruyama', 512, 120, '丸山商店', bold(76), '#fbf7ec', '#28527a'); sign('yaoharu', 512, 120, '青果 八百春', bold(70), '#f7f3e6', '#3d7a45'); sign('books', 512, 120, 'ことり書房', serif(72), '#3a2a20', '#e8dcc0')
sign('barber', 512, 120, '理容 さくら', bold(70), '#b02f3a', '#f3f1ea', border='#2d5a94'); sign('tofu', 512, 120, 'とうふ 豆よし', serif(66), '#26364a', '#dfe4e2'); sign('tokei', 512, 120, '時計 北川堂', serif(70), '#efe2b8', '#4a2f2a'); sign('minatoya', 512, 120, '乾物 みなと屋', serif(66), '#f0e6cf', wood=(84, 60, 42)); sign('aoi', 512, 120, '洋品 あおい', bold(66), '#f6f3ee', '#7a4a6b'); sign('kasa', 512, 120, '傘と下駄 すずき', serif(56), '#2c2a26', '#d9cba6'); sign('tatami', 512, 120, '畳 いのうえ', serif(70), '#f3ecd8', '#5a6a3a')
# places
sign('pottery', 448, 150, '川辺の窯', serif(84), '#eadbb8', wood=(66, 48, 36), sub='RIVERSIDE POTTERY'); sign('lookout', 512, 150, '夕映え展望荘', serif(72), '#efe0ba', wood=(88, 58, 36), sub='SUNSET LOOKOUT'); sign('shrine', 256, 128, '春日社', serif(72), '#d8b45a', '#1f2a24', border='#c49a3e'); sign('teafactory', 512, 120, '春日製茶', bold(82), '#f4f2e6', '#3b6b3f', sp=18); sign('postname', 560, 120, '〒 浜の郵便局', bold(68), '#c7222a', '#f7f4ee'); sign('postsign', 128, 128, '〒', bold(104), '#ffffff', '#c7222a'); sign('kiln', 320, 110, '炭焼き小屋', serif(52), '#e8d9b4', wood=(72, 50, 36)); sign('mill', 320, 110, '水車小屋', serif(60), '#e8d9b4', wood=(72, 50, 36)); sign('cedar', 128, 320, '', serif(50), '#efe3c6', wood=(96, 70, 48))
im = IM['cedar']; im.info.update(name='cedar', noise=0); d = ImageDraw.Draw(im); vtext(d, 64, 22, '御神木', serif(74), '#f0e4c8', 92); put(im)
# station boards
im, d = cell('station', 720, 260, '#f8f7f2', 3); ctext(d, (0, 14, 720, 120), 'かすが', bold(88), '#1c1c1c', 24); ctext(d, (0, 116, 720, 160), '春日', sans(36), '#1c1c1c', 10); d.rectangle([0, 168, 720, 192], fill='#3f7d4e'); d.rectangle([340, 168, 380, 192], fill='#f8f7f2'); ctext(d, (30, 198, 250, 252), 'かわばた', sans(32), '#1c1c1c'); ctext(d, (470, 198, 690, 252), 'たなだ', sans(32), '#1c1c1c'); ctext(d, (260, 198, 460, 252), 'KASUGA', sans(34), '#1c1c1c'); put(im)
sign('stationname', 512, 120, '春 日 駅', serif(84), '#f1ead8', wood=(58, 42, 32)); im, d = cell('timetable', 256, 340, '#f6f4ec', 3); ctext(d, (0, 8, 256, 52), '時刻表', bold(34), '#22513a'); 
for i in range(12): y = 62 + i * 22; d.line([14, y + 20, 242, y + 20], fill='#c9c6ba'); d.text((20, y - 2), str(7 + i), font=bold(17), fill='#22513a'); d.text((62, y - 1), '  '.join(str(v).zfill(2) for v in ([4, 19, 34, 49][: 2 + (i % 3)])), font=light(16), fill='#333')
put(im); sign('platform', 192, 64, '改札口', bold(40), '#ffffff', '#2b5d8a')
# bath, noren (cloth)
def noren(name, w, h, txt, bg, fg, n, f, slit=.62):
    im, d = cell(name, w, h, bg, 8); 
    for i in range(1, n): x = w * i / n; d.rectangle([x - 2, h * (1 - slit), x + 2, h], fill=(0, 0, 0, 0))
    for i, ch in enumerate(txt): ctext(d, (w * i / len(txt), h * .16, w * (i + 1) / len(txt), h * .95), ch, f, fg)
    put(im)
noren('noren_yu', 512, 250, 'ゆ', '#20406f', '#f4f1e6', 3, serif(200)); noren('noren_shop', 512, 220, '直売所', '#2d3f66', '#f1ecdc', 3, serif(116)); noren('noren_cafe', 384, 160, '珈琲', '#6d4330', '#f0e2c6', 2, serif(100)); noren('noren_plain', 384, 160, '茶', '#5d6f3f', '#f0ead2', 3, serif(96)); sign('sento', 128, 384, '', bold(60), '#fff', '#f3f1ea', border='#2a4c80')
im = IM['sento']; im.info.update(name='sento', noise=0); d = ImageDraw.Draw(im); vtext(d, 64, 18, '湯屋せせらぎ', serif(54), '#23436f', 59); put(im)
sign('otoko', 160, 90, '男 湯', serif(52), '#f4f1e6', '#20406f'); sign('onna', 160, 90, '女 湯', serif(52), '#f8efe8', '#9a3a44')
# café menu, price cards, notices
im, d = cell('menu', 256, 380, '#23322b', 6); d.rectangle([6, 6, 249, 373], outline='#a98a5a', width=5); ctext(d, (0, 18, 256, 66), '本日の珈琲', serif(38), '#f0ead6'); [d.text((26, 84 + i * 50), t, font=serif(26), fill='#e9e2cc') for i, t in enumerate(['ひだまりブレンド', '深煎り', 'カフェオレ', 'ホットケーキ', 'プリン'])]; d.line([24, 340, 232, 340], fill='#a98a5a', width=2); put(im)
im, d = cell('receipt', 128, 192, '#fbf9f2', 2); ctext(d, (0, 6, 128, 34), '受領書', serif(24), '#333'); [d.line([12, y, 116, y], fill='#cfcabd') for y in range(48, 180, 20)]; put(im); im, d = cell('receipt_ok', 128, 192, '#fbf9f2', 2); ctext(d, (0, 6, 128, 34), '受領書', serif(24), '#333'); [d.line([12, y, 116, y], fill='#cfcabd') for y in range(48, 180, 20)]; d.ellipse([34, 92, 98, 156], outline='#c1272d', width=5); ctext(d, (34, 92, 98, 156), '済', serif(36), '#c1272d'); put(im)
im, d = cell('tag', 128, 80, '#e9d9b0', 3); d.text((10, 6), '喫茶 ひだまり様', font=serif(14), fill='#333'); [d.line([10, y, 118, y], fill='#b7a67c') for y in (32, 48, 64)]; put(im); im, d = cell('tag_ok', 128, 80, '#e9d9b0', 3); d.text((10, 6), '喫茶 ひだまり様', font=serif(14), fill='#333'); [d.line([10, y, 118, y], fill='#b7a67c') for y in (32, 48, 64)]; d.ellipse([70, 26, 118, 74], outline='#b3262c', width=4); ctext(d, (70, 26, 118, 74), '浜', serif(26), '#b3262c'); put(im)
sign('honesty', 192, 110, '料金箱', bold(50), '#7a2a20', '#f2ead2', sub='一袋 百円'); sign('price', 128, 64, '百円', bold(40), '#b0302a', '#fbf6e4'); im, d = cell('stampcard', 192, 128, '#f6f0df', 3); d.rectangle([5, 5, 186, 122], outline='#5a7a5a', width=3); ctext(d, (0, 8, 192, 36), '記念乗車票', serif(20), '#33513c'); d.rectangle([116, 48, 176, 108], outline='#b9b19a', width=2); put(im)
im, d = cell('stampcard_ok', 192, 128, '#f6f0df', 3); d.rectangle([5, 5, 186, 122], outline='#5a7a5a', width=3); ctext(d, (0, 8, 192, 36), '記念乗車票', serif(20), '#33513c'); d.ellipse([112, 44, 180, 112], outline='#7a2f8a', width=4); ctext(d, (112, 44, 180, 84), '春日駅', serif(17), '#7a2f8a'); ctext(d, (112, 74, 180, 104), '8.12.24', bold(14), '#7a2f8a'); put(im)
# road signs and tour markers
im, d = cell('stop', 200, 176); d.polygon([(4, 4), (196, 4), (100, 172)], fill='#ffffff'); d.polygon([(14, 10), (186, 10), (100, 160)], fill='#c4202b'); ctext(d, (20, 22, 180, 74), '止まれ', bold(42), '#ffffff'); put(im)
im, d = cell('speed30', 160, 160); d.ellipse([2, 2, 157, 157], fill='#c4202b'); d.ellipse([20, 20, 139, 139], fill='#f8f8f4'); ctext(d, (20, 20, 139, 139), '30', bold(84), '#25408c'); put(im); im, d = cell('curve', 176, 176); d.polygon([(88, 2), (174, 88), (88, 174), (2, 88)], fill='#1c1c1c'); d.polygon([(88, 10), (166, 88), (88, 166), (10, 88)], fill='#f2c21b'); d.line([(74, 132), (74, 96), (104, 74), (104, 44)], fill='#1c1c1c', width=13, joint='curve'); d.polygon([(104, 28), (84, 56), (124, 56)], fill='#1c1c1c'); put(im)
im, d = cell('rail', 176, 176); d.polygon([(88, 2), (174, 88), (88, 174), (2, 88)], fill='#1c1c1c'); d.polygon([(88, 10), (166, 88), (88, 166), (10, 88)], fill='#f2c21b'); d.rounded_rectangle([58, 54, 118, 108], 8, fill='#1c1c1c'); d.rectangle([66, 62, 86, 82], fill='#f2c21b'); d.rectangle([92, 62, 112, 82], fill='#f2c21b'); d.line([56, 122, 120, 122], fill='#1c1c1c', width=6); put(im)
sign('tour', 384, 150, '帰り道', serif(72), '#f4ecd6', wood=(80, 54, 38), sub='THE LONG WAY HOME'); im, d = cell('arrow', 128, 96); im, d = woodbg(im, (80, 54, 38)); d.line([20, 48, 96, 48], fill='#f4ecd6', width=11); d.polygon([(118, 48), (82, 22), (82, 74)], fill='#f4ecd6'); put(im); sign('footpath', 256, 96, '歩行者専用', bold(42), '#ffffff', '#2f5f97'); sign('parking', 128, 128, 'P', bold(108), '#ffffff', '#2a56a0'); sign('mapboard', 512, 90, '春日町 案内図', serif(56), '#f0e5cb', wood=(74, 52, 38)); sign('busstop', 192, 192, '春日', bold(60), '#1d3a5f', '#f5f3ea', sub='バスのりば', border='#d8742a')
# vending machines
for v, (c1, c2) in enumerate([('#c9d6e2', '#2d6ca8'), ('#efe7da', '#b8322f'), ('#dfe9df', '#2f7d55')]):
    im, d = cell(f'vend{v}', 224, 420, c1, 2); d.rectangle([0, 0, 224, 34], fill=c2); ctext(d, (0, 0, 224, 34), 'のみもの', bold(22), '#ffffff', 6); d.rounded_rectangle([12, 44, 212, 250], 6, fill='#f7fbff')
    for r in range(3):
        for i in range(7):
            x, y = 20 + i * 27, 54 + r * 66; col = tuple(int(q) for q in rnd.integers(50, 230, 3)); d.rounded_rectangle([x, y + (6 if (i + r) % 3 else 0), x + 20, y + 44], 4, fill=col); d.rectangle([x + 3, y + 18, x + 17, y + 30], fill=(250, 250, 245)); d.rounded_rectangle([x + 3, y + 49, x + 17, y + 56], 2, fill='#3b6fc4' if r < 2 else '#d0483a')
    d.text((18, 238), 'つめたい', font=bold(12), fill='#2d5fae'); d.text((150, 238), 'あたたかい', font=bold(11), fill='#c23a2c'); d.rounded_rectangle([150, 266, 208, 330], 5, fill='#8f979d'); d.rectangle([172, 276, 188, 281], fill='#20242a'); d.rectangle([160, 292, 200, 312], fill='#1c2a1f'); ctext(d, (160, 292, 200, 312), '130', bold(15), '#7dffa0'); d.rounded_rectangle([22, 350, 202, 402], 8, fill='#2a2e33'); d.rounded_rectangle([30, 357, 194, 394], 6, fill='#454b52'); put(im)
# posters, scroll, calendar, clock, plate
im, d = cell('poster_haru', 192, 270, '#f3cfd6', 4); [d.ellipse([x, y, x + s, y + s], fill=(255, 240, 243)) for x, y, s in rnd.integers([0, 0, 8], [192, 200, 40], (46, 3)).tolist()]; ctext(d, (0, 50, 192, 130), '春まつり', serif(44), '#8a2a48'); ctext(d, (0, 214, 192, 262), '春日町', serif(28), '#8a2a48'); put(im)
im, d = cell('poster_fire', 192, 270, '#f8f3e6', 4); d.rectangle([0, 0, 192, 66], fill='#c62f2a'); ctext(d, (0, 0, 192, 66), '火の用心', bold(40), '#fff'); d.polygon([(96, 92), (142, 190), (96, 232), (50, 190)], fill='#e8762c'); d.polygon([(96, 140), (120, 194), (96, 220), (72, 194)], fill='#f8d24a'); put(im)
im, d = cell('poster_sea', 192, 270, '#cfe3ea', 4); [d.arc([x - 60, y - 24, x + 60, y + 36], 180, 360, fill='#2f6a8f', width=5) for y in range(150, 280, 22) for x in range(0, 240, 60)]; d.ellipse([120, 30, 170, 80], fill='#e2553d'); ctext(d, (0, 90, 192, 140), '浜の朝市', serif(34), '#24506e'); put(im)
im, d = cell('calendar', 192, 240, '#fbfaf5', 2); ctext(d, (0, 6, 192, 60), '四月', serif(42), '#9c2d3a'); 
for i in range(30): d.text((14 + (i + 2) % 7 * 24, 78 + (i + 2) // 7 * 30), str(i + 1), font=sans(16), fill='#c0392b' if (i + 2) % 7 == 0 else '#333')
put(im); im, d = cell('clock', 192, 192); d.ellipse([2, 2, 189, 189], fill='#3a2b22'); d.ellipse([12, 12, 179, 179], fill='#f8f5ea'); [ctext(d, (96 + 66 * math.sin(k * math.pi / 6) - 20, 96 - 66 * math.cos(k * math.pi / 6) - 20, 96 + 66 * math.sin(k * math.pi / 6) + 20, 96 - 66 * math.cos(k * math.pi / 6) + 20), str(k), serif(20), '#2a2a2a') for k in range(1, 13)]; put(im)
im, d = cell('plate', 256, 128, '#f2cf33', 1); ctext(d, (0, 6, 256, 48), '春日 580', bold(30), '#151515'); ctext(d, (0, 40, 256, 126), 'あ 12-34', bold(58), '#151515'); d.rounded_rectangle([2, 2, 253, 125], 8, outline='#b8982a', width=2); put(im)
im, d = cell('scroll', 128, 384, '#f3ecd9', 3); d.rectangle([0, 0, 128, 40], fill='#7c8a72'); d.rectangle([0, 344, 128, 384], fill='#7c8a72'); vtext(d, 64, 62, '一期一会', serif(64), '#1d1a18', 68); put(im)
im, d = cell('manhole', 256, 256); d.ellipse([2, 2, 253, 253], fill='#55585a'); d.ellipse([12, 12, 243, 243], outline='#3b3d3f', width=6); 
for ring in (100, 62): [d.ellipse([128 + ring * math.cos(q) - 11, 128 + ring * math.sin(q) - 11, 128 + ring * math.cos(q) + 11, 128 + ring * math.sin(q) + 11], fill='#6f7274', outline='#3a3c3e', width=3) for q in np.arange(0, 6.28, 6.2832 / (14 if ring > 80 else 8))]
[d.ellipse([128 + 24 * math.cos(q) - 17, 128 + 24 * math.sin(q) - 17, 128 + 24 * math.cos(q) + 17, 128 + 24 * math.sin(q) + 17], fill='#7d8082', outline='#3a3c3e', width=3) for q in np.arange(0, 6.28, 1.2566)]; put(im)
im, d = cell('pole', 96, 256, '#f6f4ee', 1); [d.polygon([(0, y), (96, y - 60), (96, y - 40), (0, y + 20)], fill='#c02a35') for y in range(0, 340, 80)]; [d.polygon([(0, y + 40), (96, y - 20), (96, y), (0, y + 60)], fill='#27508f') for y in range(0, 340, 80)]; put(im)
im, d = cell('books_spines', 512, 128, '#2a2018', 0); x = 2
while x < 508: w = int(rnd.integers(8, 22)); h = int(rnd.integers(84, 124)); c = tuple(int(v) for v in rnd.integers(60, 215, 3)); d.rectangle([x, 128 - h, x + w, 128], fill=c); d.rectangle([x + 2, 128 - h + 10, x + w - 2, 128 - h + 16], fill=(235, 225, 200)); x += w + 1
put(im)
# bath mural: an invented bay with a snow-capped mountain and pines
im, d = cell('mural', 1024, 380, '#a9cfe2', 0); a = np.zeros((380, 1024, 3), np.float32); y = np.linspace(0, 1, 380)[:, None]; a[:] = (np.array([92, 160, 205]) * (1 - y)[..., None] + np.array([214, 234, 238]) * y[..., None]); x = np.arange(1024)
m = 70 + np.abs(x - 610) ** 1.07 * .52; yy = np.arange(380)[:, None]; mt = yy > m; snow = mt & (yy < m + 46 + 16 * np.sin(x / 11.0) + 10 * np.sin(x / 5.3)); a[mt] = (72, 112, 158); a[snow] = (246, 248, 250); sea = np.broadcast_to(yy > 262, mt.shape); a[sea] = np.broadcast_to(np.array([46, 120, 156]) + (np.sin(yy / 3.0 + np.sin(x / 37.0) * 2) * 9)[..., None], a.shape)[sea]; h2 = 236 + 22 * np.sin(x / 120.0 + 1) - np.clip(300 - x, 0, 300) * .22; hill = (yy > h2) & (yy < 270); a[hill] = (74, 128, 92)
mi = Image.fromarray(a.astype(np.uint8)).convert('RGBA'); dd = ImageDraw.Draw(mi)
for px, py, s in ((90, 330, 1.5), (180, 350, 1.1), (930, 340, 1.4), (850, 356, 1.0)): dd.line([(px, py), (px + 14 * s, py - 90 * s), (px + 40 * s, py - 150 * s)], fill='#5d3f2c', width=int(11 * s)); [dd.ellipse([px + ox * s - 58 * s, py - oy * s - 17 * s, px + ox * s + 58 * s, py - oy * s + 17 * s], fill='#2f6a45') for ox, oy in ((40, 156), (-8, 118), (66, 112), (20, 178))]
mi.info.update(im.info); mi.info['noise'] = 5; put(mi)
# the straight and the plate of the second car
sign('straight', 512, 120, '春日直線', bold(62), '#ffffff', '#1d5a9e', sub='KASUGA STRAIGHT', border='#ffffff'); im, d = cell('plate2', 256, 128, '#f4f4ef', 1); ctext(d, (0, 6, 256, 48), '春日 331', bold(30), '#1c6a44'); ctext(d, (0, 40, 256, 126), 'す 20-00', bold(58), '#1c6a44'); d.rounded_rectangle([2, 2, 253, 125], 8, outline='#1c6a44', width=3); put(im)
def pack():
    global A
    A = Image.new('RGBA', (W, H), (0, 0, 0, 0)); order = sorted(IM, key=lambda k: (-IM[k].size[1], -IM[k].size[0])); shelves = []; yy = 0
    for k in order:
        w, h = IM[k].size; s = next((s for s in shelves if s[2] + w <= W and s[1] >= h), None)
        if s is None: s = [yy, h, 0]; shelves.append(s); yy += h + 6; assert yy <= H + 6, (k, yy)
        x, y = s[2], s[0]; s[2] += w + 6; A.paste(IM[k], (x, y)); R[k] = [round((x + .5) / W, 6), round((y + .5) / H, 6), round((w - 1) / W, 6), round((h - 1) / H, 6)]
    cur[1] = yy
pack()
A.save(f'{OUT}/signs.webp', quality=92, method=5, exact=True); json.dump(R, open(f'{OUT}/signs.json', 'w')); print('used height', cur[1] + cur[2], 'cells', len(R), os.path.getsize(f'{OUT}/signs.webp') / 1e6, 'MB')
# instrument faces, 2x supersampled
S = 2; G = Image.new('RGB', (1024 * S, 512 * S), '#101214'); d = ImageDraw.Draw(G)
def dial(cx, cy, r, v0, v1, step, minor, lab, unit, a0=-120, a1=120, red=None):
    d.ellipse([S * (cx - r), S * (cy - r), S * (cx + r), S * (cy + r)], fill='#17191c', outline='#8d9296', width=5 * S); n = int((v1 - v0) / minor + .5)
    for i in range(n + 1):
        v = v0 + i * minor; q = math.radians(a0 + (a1 - a0) * i / n); big = abs((v - v0) / step - round((v - v0) / step)) < 1e-6; s, c = math.sin(q), -math.cos(q); r1 = r - 14; r2 = r1 - (24 if big else 12); d.line([S * (cx + s * r1), S * (cy + c * r1), S * (cx + s * r2), S * (cy + c * r2)], fill='#d8452f' if red and v >= red else '#f4f2e6', width=(5 if big else 2) * S)
        if big: t = lab(v); f = bold(int(r * .17) * S); bb = d.textbbox((0, 0), t, font=f); d.text((S * (cx + s * (r2 - r * .13)) - (bb[0] + bb[2]) / 2, S * (cy + c * (r2 - r * .13)) - (bb[1] + bb[3]) / 2), t, font=f, fill='#f7f4e8')
    f = sans(int(r * .11) * S); bb = d.textbbox((0, 0), unit, font=f); d.text((S * cx - (bb[0] + bb[2]) / 2, S * (cy + r * .30)), unit, font=f, fill='#c9c6b8')
dial(360, 256, 244, 0, 80, 10, 5, lambda v: str(int(v)), 'km/h'); dial(800, 190, 170, 0, 6, 1, .5, lambda v: str(int(v)), 'x1000 r/min', red=5)
def mini(cx, cy, r, a, b, icon): d.arc([S * (cx - r), S * (cy - r), S * (cx + r), S * (cy + r)], 200, 340, fill='#f4f2e6', width=3 * S); d.text((S * (cx - r - 6), S * (cy - 14)), a, font=bold(17 * S), fill='#d8452f' if a == 'E' else '#f4f2e6'); d.text((S * (cx + r - 6), S * (cy - 14)), b, font=bold(17 * S), fill='#d8452f' if b == 'H' else '#f4f2e6'); f = sans(15 * S); bb = d.textbbox((0, 0), icon, font=f); d.text((S * cx - bb[2] / 2, S * (cy + 6)), icon, font=f, fill='#c9c6b8')
mini(712, 452, 52, 'E', 'F', 'FUEL'); mini(890, 452, 52, 'C', 'H', 'TEMP'); G.resize((1024, 512), Image.LANCZOS).save(f'{OUT}/cluster.webp', quality=95, method=5)
bg = Image.new('RGB', (W, H), (120, 130, 140)); bg.paste(A, (0, 0), A); bg.resize((1280, 1280), Image.LANCZOS).save('/tmp/signs.jpg', quality=90); Image.open(f'{OUT}/cluster.webp').save('/tmp/cluster.jpg')
