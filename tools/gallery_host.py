#!/usr/bin/env python3
"""Copy of evidence/gallery for an artifact page on claude.ai, which holds at most 512 files: numbered pictures, the last ones packed by eight
into JSON files that are fetched when they come near the screen.   python3 tools/gallery_host.py <new folder>"""
import base64, json, os, re, shutil, sys
SRC = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'evidence/gallery'); DST = sys.argv[1]; LIMIT, EACH = 508, 8
html = open(SRC + '/index.html', encoding='utf-8').read(); names = list(dict.fromkeys(re.findall(r'src="img/([^"]+)"', html))); no = {n: i + 1 for i, n in enumerate(names)}
packed = 0
while 1 + len(names) - packed + -(-packed // EACH) > LIMIT: packed += EACH
first = len(names) - packed + 1; shutil.rmtree(DST, ignore_errors=True); os.makedirs(DST + '/i'); os.makedirs(DST + '/p')
for n, k in no.items():
    if k < first: shutil.copy(f'{SRC}/img/{n}', f'{DST}/i/{k:03d}.webp')
for p in range(-(-packed // EACH)):
    json.dump({str(k): base64.b64encode(open(f'{SRC}/img/{names[k - 1]}', 'rb').read()).decode() for k in range(first + p * EACH, min(first + (p + 1) * EACH, len(names) + 1))}, open(f'{DST}/p/{p}.json', 'w'))


def picture(m):
    k = no[m[1]]
    if k < first: return f'src="i/{k:03d}.webp" width="{m[2]}" height="{m[3]}"'
    return f'src="data:image/svg+xml,%3Csvg xmlns=\'http://www.w3.org/2000/svg\' width=\'{m[2]}\' height=\'{m[3]}\'/%3E" data-p="{(k - first) // EACH}/{k}" width="{m[2]}" height="{m[3]}"'


html = re.sub(r'src="img/([^"]+)" width="(\d+)" height="(\d+)"', picture, html); assert 'src="img/' not in html
loader = '''<script>
{
  // pictures from number %d on lie in packs of %d, because a page may hold 512 files at most
  const packs = {}; self.unpack = i => { const [p, k] = i.dataset.p.split('/'); (packs[p] ??= fetch(`p/${p}.json`).then(r => r.json())).then(d => { i.src = 'data:image/webp;base64,' + d[k]; }, () => { delete packs[p]; }); };
  const near = new IntersectionObserver(list => { for (const e of list) if (e.isIntersecting) { near.unobserve(e.target); self.unpack(e.target); } }, { rootMargin: '900px' }); for (const i of document.querySelectorAll('img[data-p]')) near.observe(i);
}
</script>
''' % (first, EACH)
i = html.rindex('<script>'); html = html[:i] + loader + html[i:]; open(DST + '/index.html', 'w', encoding='utf-8').write(html)
print(len(names), 'pictures;', first - 1, 'single,', packed, 'in', -(-packed // EACH), 'packs;', sum(len(f) for _, _, f in os.walk(DST)), 'files')
