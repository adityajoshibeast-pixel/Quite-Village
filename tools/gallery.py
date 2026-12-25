#!/usr/bin/env python3
"""Comparison gallery: every archived, working and test picture exactly once, grouped by view, oldest first.
Reads evidence/history, evidence/raw, evidence/weakest and tests/out; writes evidence/gallery/index.html and evidence/gallery/img/*.webp."""
import glob, html, json, os, shutil, sys
from datetime import datetime, timedelta
import cv2
ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'); sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from gallery_text import F, H, JAALI, PAIR, RAW, S
os.chdir(ROOT); OUT = 'evidence/gallery'; shutil.rmtree(OUT, ignore_errors=True); os.makedirs(OUT + '/img')
VIEWS = {v: n for _, _, vs in S for v, n in vs}; items = {v: [] for v in VIEWS}; thumbs = []
TAG = {'draft': ('bad', 'Galti'), 'bad': ('bad', 'Galti'), 'better': ('mid', 'Behtar'), 'good': ('good', 'Sahi'), 'raw': ('raw', 'Kaam ke beech'), 'final': ('fin', 'Final')}


def thumb(im): return cv2.resize(im, (64, 36), interpolation=cv2.INTER_AREA)


def add(view, src, kind, key, t, text='', fix=''):
    im = cv2.imread(src)
    if im is None: raise SystemExit('unreadable ' + src)
    s = thumb(im)
    if kind == 'raw' or key.startswith('weakest'):  # the same frame was often archived a second time with a note
        for v, o in thumbs:
            if v == view and cv2.absdiff(o, s).mean() < 0.9: return False
    thumbs.append((view, s)); h, w = im.shape[:2]; k = min(1.0, 1280 / w, 1600 / h)
    if k < 1: im = cv2.resize(im, (round(w * k), round(h * k)), interpolation=cv2.INTER_AREA)
    n = f'{view}-{len(items[view]) + 1:02d}.webp'; crop = 'T05' in src and 'full' not in src; cv2.imwrite(f'{OUT}/img/{n}', im, [cv2.IMWRITE_WEBP_QUALITY, 92 if crop else 80])
    items[view].append(dict(key=key, img=n, w=im.shape[1], h=im.shape[0], kind=kind, t=t, text=text, fix=fix)); return True


for e in json.load(open('evidence/history/index.json')):
    k = e['file'][:-4]; add(e['view'], 'evidence/history/' + e['file'], e['verdict'], k, datetime.strptime(e['time'], '%Y-%m-%d %H:%M:%S'), *H[k])
for f in sorted(glob.glob('evidence/weakest/*-before-*.jpg')):
    p, _, h = os.path.basename(f)[:-4].split('-'); add({'torii': 'shrine-gate', 'garden': 'garden-view', 'overlook': 'overlook'}[p], f, 'bad', 'weakest/' + os.path.basename(f)[:-4], datetime.fromtimestamp(os.path.getmtime(f)), 'Sudhaar se pehle, ' + ('dopahar' if h == 'noon' else 'shaam') + '.')
dropped = 0
for f in sorted(glob.glob('evidence/raw/*.jpg')):
    stamp, name = os.path.basename(f)[:-4].split('_', 1); t = datetime.strptime(stamp[:19], '%Y-%m-%dT%H-%M-%S') + timedelta(hours=5, minutes=30); lattice = name.startswith('r-') or (name.startswith('e-') and name.endswith('-out') and stamp[11:16] == '22-03')
    ok = add(RAW[name], f, 'bad' if lattice else 'raw', 'raw/' + os.path.basename(f)[:-4], t, JAALI if lattice else t.strftime('%d Dec, %H:%M baje.')); dropped += not ok
left = []
for f in sorted(glob.glob('tests/out/*.jpg') + glob.glob('tests/out/*.png')):
    k = os.path.basename(f)[:-4]
    if k in F: add(F[k][0], f, 'final', k, datetime(2027, 1, 1), F[k][1] + ('' if F[k][1][-1] in '.!' else '.'))
    else: left.append(k)
if left: print('test pictures without a place:', left)
gone = [k for k in F if not any(i['key'] == k for v in items.values() for i in v)]
if gone: print('expected but not there:', gone)
esc = html.escape; count = sum(map(len, items.values())); find = {i['key']: i for v in items.values() for i in v}
fixed = sum(1 for v in items.values() for i in v if i['kind'] in ('draft', 'bad', 'better') and i['fix'])


def pic(i, alt, lazy=True, cls=''): return f'<img{cls} src="img/{i["img"]}" width="{i["w"]}" height="{i["h"]}" alt="{esc(alt, True)}"' + (' loading="lazy" decoding="async"' if lazy else '') + '>'


def compare(view, lazy=True):
    if view not in PAIR or any(k not in find for k in PAIR[view]): return ''
    a, b = (find[k] for k in PAIR[view]); name = VIEWS[view]
    return f'<div class="cmp" style="aspect-ratio:{b["w"]}/{b["h"]}">{pic(b, name + ", sudhaar ke baad", lazy)}{pic(a, name + ", pehle", lazy, " class=top")}<i></i><b>Pehle</b><b>Baad me</b><input type="range" min="0" max="100" value="50" aria-label="{esc(name, True)}: pehle aur baad me ke beech khiskao"></div>'


def figure(i, view):
    c, tag = TAG[i['kind']]; fix = f'<span><b>Sudhara:</b> {esc(i["fix"])}</span>' if i['fix'] else ''
    return f'<figure class="{c}"><button type="button" aria-label="Badi photo kholo">{pic(i, VIEWS[view] + ", " + tag)}</button><figcaption><b>{tag}</b> {esc(i["text"])}{fix}</figcaption></figure>'


body = []
for sid, title, vs in S:
    part = []
    for v, name in vs:
        hist = [i for i in items[v] if i['kind'] not in ('raw', 'final') and not i['key'].startswith(('raw/', 'weakest/'))]; first = max([n for n, i in enumerate(hist) if i['kind'] in ('draft', 'bad')], default=-1) + 1
        its = hist[:first] + [i for i in items[v] if i['key'].startswith('weakest/')] + hist[first:] + sorted((i for i in items[v] if i['key'].startswith('raw/')), key=lambda i: i['t']) + [i for i in items[v] if i['kind'] == 'final']  # notes first, in order; then working pictures; the finished build last
        if not its: continue
        had = any(i['kind'] in ('draft', 'bad') or (i['kind'] == 'better' and i['fix']) for i in its); n = len(its)
        part.append(f'<article id="{v}"{" class=had" if had else ""}><h3>{esc(name)} <small>{n} photo{"s" if n > 1 else ""}</small></h3>{compare(v)}<div class="row" tabindex="0" role="group" aria-label="{esc(name, True)}, purani se nayi">{"".join(figure(i, v) for i in its)}</div></article>')
    body.append(f'<section id="{sid}"><h2>{esc(title)}</h2>{"".join(part)}</section>')
page = open('tools/gallery_page.html', encoding='utf-8').read()
for k, v in {'{{HERO}}': compare('shrine-gate', False), '{{COUNT}}': str(count), '{{PLACES}}': str(sum(1 for v in items.values() if v)), '{{FIXED}}': str(fixed), '{{NAV}}': ''.join(f'<a href="#{s}">{esc(t)}</a>' for s, t, _ in S), '{{BODY}}': ''.join(body)}.items(): page = page.replace(k, v)
open(OUT + '/index.html', 'w', encoding='utf-8').write(page)
size = sum(os.path.getsize(f) for f in glob.glob(OUT + '/img/*')); print(f'{count} pictures in {sum(1 for v in items.values() if v)} views, {fixed} corrections, {dropped} working pictures were already archived; {size / 1e6:.1f} MB')
