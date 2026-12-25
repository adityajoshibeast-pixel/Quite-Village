#!/usr/bin/env python3
"""Archive every inspected frame, grouped by view.  usage: shotlog.py add <view> <image> <verdict: draft|bad|better|good> "<problem seen>" ["<fix applied>"]"""
import sys, json, os, time
from PIL import Image
root = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'evidence', 'history'); idx = os.path.join(root, 'index.json')
db = json.load(open(idx)) if os.path.exists(idx) else []
if sys.argv[1] == 'add':
    view, img, verdict, problem = sys.argv[2:6]; fix = sys.argv[6] if len(sys.argv) > 6 else ''
    n = sum(1 for e in db if e['view'] == view) + 1; d = os.path.join(root, view); os.makedirs(d, exist_ok=True)
    im = Image.open(img).convert('RGB'); im.thumbnail((1280, 1280)); f = f'{view}/{n:02d}_{verdict}.jpg'; im.save(os.path.join(root, f), quality=86)
    db.append(dict(view=view, n=n, file=f, verdict=verdict, problem=problem, fix=fix, time=time.strftime('%Y-%m-%d %H:%M:%S'))); json.dump(db, open(idx, 'w'), indent=1, ensure_ascii=False); print(f)
elif sys.argv[1] == 'fix':
    view, fix = sys.argv[2:4]; e = [e for e in db if e['view'] == view][-1]; e['fix'] = fix; json.dump(db, open(idx, 'w'), indent=1, ensure_ascii=False); print(e['file'], 'updated')
