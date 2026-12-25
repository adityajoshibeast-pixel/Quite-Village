// Judging of raw luminance strips from __game.test.edgeProbe(). See TESTING.md for the definitions.
//
// Sampling      48 strips per edge, one pixel wide, 19 pixels long, straight across the edge; relative (linear) luminance.
// Reference     a straight line. The world edge is projected through the locked camera (that takes out the known sag of the
//               cable) and the least-squares straight line through what is left is the reference; the variance is measured
//               across the edge from that line. A straight edge in the world stays straight on screen, so jaggies are all
//               that remains.
// Crossing      ridge: length of sky in the strip, by area, between local sky and local tile level.
//               cable: centre of missing light.
// Intermediates samples strictly between 6 % and 94 % of the local contrast inside the transition.
const mean = (a) => a.reduce((x, y) => x + y, 0) / a.length, med = (a) => { const b = [...a].sort((x, y) => x - y); return b[b.length >> 1]; };
export const LIMITS = { samples: 20, levels: 3, width: 2, reduction: 0.60, low: 0.06, high: 0.94, levelStep: 1 / 64 };
export function judge(e) {
  const R = (e.strips[0].values.length - 1) / 2, off = [], widths = [], counts = [], levels = new Set(), contrast = []; let used = 0;
  const depth = (v) => { const a = mean(v.slice(0, 3)), b = mean(v.slice(-3)); return v.map((q, i) => a + (b - a) * i / (v.length - 1) - q); }, peak = med(e.strips.map(s => Math.max(...depth(s.values))));
  for (const s of e.strips) {
    const v = s.values; if (v.some(Number.isNaN)) continue; let at, lo, hi, u;
    if (e.kind === 'step') { let k = 1, g = 0; for (let i = 1; i < v.length; i++) if (v[i - 1] - v[i] > g) { g = v[i - 1] - v[i]; k = i; } if (k < 4 || k > v.length - 5) continue; const far = med(v.slice(k - 4, k - 1)), dark = med(v.slice(k + 2, k + 5)); let e0 = k; while (e0 > k - 3 && v[e0 - 1] < dark + (far - dark) * LIMITS.high) e0--; const sky = v[e0 - 1]; /* clouds move the sky level, so take it from the last untouched pixel */ if (sky - dark < 0.12) continue; contrast.push(sky - dark); u = v.map(q => (q - dark) / (sky - dark)); let a = e0; for (let i = e0; i <= k + 2; i++) a += Math.min(1, Math.max(0, u[i])); at = s.base - R + a; lo = k; while (lo > k - 3 && u[lo - 1] < LIMITS.high) lo--; hi = k; while (hi < k + 3 && u[hi] > LIMITS.low) hi++; }
    else { const d = depth(v); let k = 0; d.forEach((q, i) => { if (q > d[k]) k = i; }); if (d[k] < 0.02 || k < 3 || k > v.length - 4) continue; contrast.push(d[k]); u = d.map(q => q / peak); let w = 0, c = 0; for (let i = k - 3; i <= k + 3; i++) { const q = u[i] < LIMITS.low / 2 ? 0 : u[i]; w += q; c += q * i; } at = s.base - R + c / w + 0.5; lo = k; while (lo > k - 3 && u[lo - 1] > LIMITS.low) lo--; hi = k; while (hi < k + 3 && u[hi + 1] > LIMITS.low) hi++; hi++; }
    off.push([s.along, at - s.expect]); let n = 0; for (let i = lo; i < hi; i++) if (u[i] > LIMITS.low && u[i] < LIMITS.high) { n++; levels.add(Math.round(v[i] / LIMITS.levelStep)); } widths.push(e.kind === 'step' ? hi - lo + 1 : hi - lo); counts.push(n); used++;
  }
  const mx = mean(off.map(q => q[0])), m = mean(off.map(q => q[1])), sl = off.reduce((t, q) => t + (q[0] - mx) * (q[1] - m), 0) / off.reduce((t, q) => t + (q[0] - mx) ** 2, 0), c2 = 1 / (1 + e.slope * e.slope), r = off.map(q => q[1] - m - sl * (q[0] - mx)); return { samples: used, contrast: +med(contrast).toFixed(3), levels: levels.size, medianWidthPx: med(widths), medianIntermediates: med(counts), bias: +m.toFixed(3), offsetVariance: +(mean(r.map(q => q * q)) * c2).toFixed(5), offsetMax: +(Math.max(...r.map(Math.abs)) * Math.sqrt(c2)).toFixed(3) };
}
