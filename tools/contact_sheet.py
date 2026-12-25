"""Two contact sheets from the pictures of the last test run: landmarks at noon and in golden light, cabin and interiors.
usage: python3 tools/contact_sheet.py   -> evidence/contact/landmarks.jpg, evidence/contact/cabin-interiors.jpg"""
import os
import cv2
import numpy as np
from PIL import Image, ImageDraw, ImageFont

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
OUT = os.path.join(ROOT, 'tests/out')
DST = os.path.join(ROOT, 'evidence/contact')
W, H, PAD, LABEL = 480, 270, 10, 30
FONT = next((p for p in ('/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf', '/usr/share/fonts/truetype/liberation/LiberationSans-Regular.ttf') if os.path.exists(p)), None)

VIEWS = [('plaza', 'Plaza'), ('garden', 'Garden'), ('stairs', 'Stone stair street'), ('homelane', 'Home lane'), ('mainStreet', 'Main street'),
         ('crossing', 'Level crossing'), ('footbridge', 'Red footbridge'), ('river', 'Boardwalk by the river'), ('torii', 'Shrine approach'), ('overlook', 'Overlook'),
         ('region-hillside', 'Hillside village'), ('region-riverside', 'River plain'), ('region-terraces', 'Rice terraces'), ('region-cedar', 'Cedar pass'),
         ('region-reservoir', 'Reservoir'), ('region-coast', 'Coast'), ('region-tea', 'Tea hills'), ('region-ridge', 'Ridge road')]
CABIN = [('T03-noon-cockpit-eye', 'Driver'), ('T03-noon-cockpit-dash', 'Dashboard camera'), ('T03-noon-cockpit-chase', 'Chase camera'), ('T03-noon-cockpit-bumper', 'Bumper camera'),
         ('T27-left-lock', 'Full left lock'), ('T27-centre', 'Straight ahead'), ('T27-right-lock', 'Full right lock'), ('T27-mirrors', 'Mirrors'),
         ('T03-noon-garage', 'Garage'), ('T03-noon-home-in', 'Home'), ('T03-noon-cafe-in', 'Coffee house'), ('T03-noon-station-in', 'Station'),
         ('T03-noon-shop-in', 'Farm shop'), ('T03-noon-postOffice-in', 'Post office'), ('T03-noon-shrineHall-in', 'Shrine hall'), ('T03-noon-teaHouse-in', 'Tea house'),
         ('T03-noon-bathhouse-in', 'Bathhouse'), ('T03-noon-workshop-in', 'Pottery'), ('T03-noon-lookout-in', 'Lookout lodge'), ('T26-looking-back', 'Looking back while reversing')]


def tile(name):
    im = cv2.imread(os.path.join(OUT, name + '.jpg'))
    if im is None:
        raise SystemExit(f'missing picture: {name}')
    h, w = im.shape[:2]
    k = max(W / w, H / h)
    im = cv2.resize(im, (round(w * k), round(h * k)), interpolation=cv2.INTER_AREA)
    y, x = (im.shape[0] - H) // 2, (im.shape[1] - W) // 2
    return im[y:y + H, x:x + W]


def sheet(cells, cols, title, path):
    rows = -(-len(cells) // cols)
    big = np.full((70 + rows * (H + LABEL + PAD) + PAD, PAD + cols * (W + PAD), 3), 244, np.uint8)
    text = []
    for i, (name, label) in enumerate(cells):
        x, y = PAD + (i % cols) * (W + PAD), 70 + (i // cols) * (H + LABEL + PAD)
        big[y:y + H, x:x + W] = tile(name)
        text.append((x + 2, y + H + 4, label))
    im = Image.fromarray(big[:, :, ::-1])
    d = ImageDraw.Draw(im)
    f, t = (ImageFont.truetype(FONT, 18), ImageFont.truetype(FONT, 28)) if FONT else (None, None)
    d.text((PAD + 2, 18), title, font=t, fill=(40, 40, 44))
    for x, y, s in text:
        d.text((x, y), s, font=f, fill=(60, 60, 66))
    os.makedirs(DST, exist_ok=True)
    im.save(os.path.join(DST, path), quality=88)
    print(path, im.size)


if __name__ == '__main__':
    pairs = [c for v, l in VIEWS for c in ((f'T03-noon-{v}', f'{l}, noon'), (f'T03-golden-{v}', f'{l}, golden hour'))]
    sheet(pairs, 4, 'Quiet Village: landmarks and regions at noon and in golden light', 'landmarks.jpg')
    sheet(CABIN, 4, 'Quiet Village: cabin and interiors', 'cabin-interiors.jpg')
