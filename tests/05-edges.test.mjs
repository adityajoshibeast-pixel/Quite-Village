// T05 Soft edges. Stage gate. A fixed roof ridge and a fixed power cable in silhouette at 16.2 h, 48 perpendicular strips each;
// exposure, focus, grade, wind and grain locked. Limits live in helpers/edges.mjs and were fixed before the first run.
import { judge, LIMITS } from './helpers/edges.mjs';
export const id = 'T05', name = 'Soft edges, stage gate';
export async function run(t) {
  const p = await t.open({ settings: { quality: 'high' } }); await p.evaluate(async () => { __game.setTime(16.2); __game.teleport('homelane'); await __game.settle(); __game.step(30); for (let i = 0; i < 4; i++) __game.renderFrame(0.5); }); /* outdoors, so that the exposure is the one of the street and not of a room */ t.data.hour = 16.2; t.data.limits = LIMITS; t.data.presets = {};
  for (const preset of ['high', 'medium', 'low']) {
    const r = await p.evaluate(async (q) => { __game.setQuality(q); for (let i = 0; i < 80 && __game.game.texBusy; i++) await new Promise(f => setTimeout(f, 100)); __game.game.flush(); for (let i = 0; i < 3; i++) __game.renderFrame(0.5); return __game.test.edgeProbe({ modes: q === 'low' ? ['off', 'smaa'] : ['off', 'smaa', 'msaa'], images: true, full: true }); }, preset);
    const def = preset === 'low' ? 'smaa' : 'msaa', row = t.data.presets[preset] = { internal: `${r.width}x${r.height}`, default: def === 'msaa' ? `MSAA ${preset === 'high' ? 4 : 2}x + SMAA` : 'SMAA', edges: {} };
    for (const e of ['roof-ridge', 'power-cable']) { const m = {}; for (const k in r.modes) { m[k] = judge(r.modes[k][e]); t.dataUrl(`T05-${preset}-${e}-${k}.png`, r.modes[k][e].crop); if (preset === 'high') t.dataUrl(`T05-full-${e}-${k}.jpg`, r.modes[k][e].full); } row.edges[e] = m; const a = m.off, b = m[def], cut = 1 - b.offsetVariance / a.offsetVariance; m.reduction = +cut.toFixed(4); if (m.smaa && a) m.reductionSmaa = +(1 - m.smaa.offsetVariance / a.offsetVariance).toFixed(4);
      t.check(`${preset} ${e}: strips`, b.samples >= LIMITS.samples && a.samples >= LIMITS.samples, b.samples, `>=${LIMITS.samples}`); t.check(`${preset} ${e}: intermediate luminances`, b.levels >= LIMITS.levels, b.levels, `>=${LIMITS.levels}`); t.check(`${preset} ${e}: transition width px`, b.medianWidthPx >= LIMITS.width, b.medianWidthPx, `>=${LIMITS.width}`); t.check(`${preset} ${e}: offset variance cut against Off`, cut >= LIMITS.reduction, +cut.toFixed(3), `>=${LIMITS.reduction}`); }
    t.save(`T05-strips-${preset}.json`, Buffer.from(JSON.stringify(Object.fromEntries(Object.entries(r.modes).map(([k, v]) => [k, Object.fromEntries(Object.entries(v).map(([e, q]) => [e, { kind: q.kind, horizontal: q.horizontal, slope: q.slope, from: q.from, to: q.to, strips: q.strips }]))])))));
  }
  t.clean();
}
