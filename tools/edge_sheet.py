"""Soft-edge crops of test T05 side by side: anti-aliasing off, MSAA alone, the default of the preset. Roof ridge above, power cable below.
usage: python3 tools/edge_sheet.py   -> tests/out/T05-compare-{high,medium,low}.png"""
import os
import cv2
import numpy as np

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'tests/out')
for q, modes in (('high', ('off', 'msaa', 'smaa')), ('medium', ('off', 'msaa', 'smaa')), ('low', ('off', 'smaa'))):
    rows = []
    for edge in ('roof-ridge', 'power-cable'):
        cells = [cv2.imread(os.path.join(OUT, f'T05-{q}-{edge}-{m}.png')) for m in modes]
        k = 484 // cells[0].shape[1] or 1
        cells = [cv2.resize(c, None, fx=k, fy=k, interpolation=cv2.INTER_NEAREST) for c in cells]
        gap = np.full((cells[0].shape[0], 4, 3), 255, np.uint8)
        rows.append(np.hstack([x for c in cells for x in (c, gap)][:-1]))
    w = min(r.shape[1] for r in rows)
    sheet = np.vstack([rows[0][:, :w], np.full((4, w, 3), 255, np.uint8), rows[1][:, :w]])
    cv2.imwrite(os.path.join(OUT, f'T05-compare-{q}.png'), sheet)
    print(q, sheet.shape)
