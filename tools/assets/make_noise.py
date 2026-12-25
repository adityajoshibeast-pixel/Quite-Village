#!/usr/bin/env python3
"""Tileable water-ripple normals (FFT wave spectrum) and packed fbm noise. Original, generated."""
import numpy as np, os
from PIL import Image
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'public', 'assets', 'textures'); N = 512; r = np.random.default_rng(77)
k = np.fft.fftfreq(N, 1 / N); KX, KY = np.meshgrid(k, k); K = np.hypot(KX, KY); K[0, 0] = 1
def field(k0, k1, p, dirw=0): S = np.where((K >= k0) & (K <= k1), K ** -p, 0) * (1 + dirw * (KX / K) ** 2); F = S * np.exp(1j * r.random((N, N)) * 2 * np.pi); f = np.fft.ifft2(F).real; return (f - f.mean()) / f.std()
h = field(3, 90, 1.9, 1.6); dx = (np.roll(h, -1, 1) - np.roll(h, 1, 1)); dy = (np.roll(h, -1, 0) - np.roll(h, 1, 0)); s = .75 / np.std(np.hypot(dx, dy)); nx, ny = -dx * s * .5, -dy * s * .5; l = np.sqrt(nx * nx + ny * ny + 1)
Image.fromarray((np.dstack([nx / l * .5 + .5, ny / l * .5 + .5, np.clip(h * .18 + .5, 0, 1)]) * 255).astype(np.uint8)).save(f'{OUT}/water_n.webp', quality=94, method=5)
def u(f): a = np.argsort(np.argsort(f.ravel())) / f.size; return a.reshape(f.shape)
n = np.dstack([np.clip(field(2, 200, 1.75) * .16 + .5, 0, 1), np.clip(field(6, 220, 1.55) * .16 + .5, 0, 1), np.clip(field(24, 256, 1.2) * .16 + .5, 0, 1), u(field(60, 256, .2))]); Image.fromarray((n * 255).astype(np.uint8), 'RGBA').save(f'{OUT}/noise.png'); print([os.path.getsize(f'{OUT}/{f}') for f in ('water_n.webp', 'noise.png')])
