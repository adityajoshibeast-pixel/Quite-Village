/**
 * T05 Edge softness (CRITICAL) — __game.test.edgeProbe() renders a fixed view of a dark roof
 * ridge against the sky and of a thin power cable. Pixel strips perpendicular to the edge are
 * analysed for the AA configurations Off, SMAA and MSAA+SMAA (the default).
 * Pass (default config): at >= 20 sampled edge positions the dark->light transition has >= 3
 * distinct intermediate luminance levels and spans >= 2 px, and the staircase score (variance of
 * the edge position around the straight line) is >= 60 % lower than with AA off.
 */
import { edgeVerdict, probeEdges, saveComparison } from './helpers/edgecheck.mjs';

export default {
  id: 'T05',
  name: 'Edge softness (CRITICAL)',
  async run(ctx) {
    const g = await ctx.open({ width: 1280, height: 720 });
    const off = await probeEdges(g.page, 'off', ctx.file('t05_edge_off.png'));
    const smaa = await probeEdges(g.page, 'smaa', ctx.file('t05_edge_smaa.png'));
    const msaa = await probeEdges(g.page, 'msaa+smaa', ctx.file('t05_edge_msaa_smaa.png'));
    const def = await probeEdges(g.page, null, ctx.file('t05_edge_default.png'));

    ctx.check('AA-Off baseline really is hard (1-px step somewhere)', off.ridge.minWidth < 2, `min width ${off.ridge.minWidth.toFixed(2)} px, min levels ${off.ridge.minLevels}`);
    ctx.check('default config is MSAA+SMAA', def.meta.aa === 'msaa+smaa', def.meta.aa);
    for (const [label, cfg] of [['default', def], ['msaa+smaa', msaa], ['smaa', smaa]]) {
      for (const c of edgeVerdict(cfg, off, label).checks) ctx.check(c.name, c.ok, c.value);
    }
    saveComparison([off, def], ctx.file('t05_off_vs_default.png'));
    saveComparison([off, smaa, msaa], ctx.file('t05_off_smaa_msaa.png'));
    const brief = (r) => ({ aa: r.meta.aa, fx: r.meta.fx, ridge: { ...r.ridge, samples: undefined }, cable: r.cable });
    return { size: [off.meta.width, off.meta.height], off: brief(off), smaa: brief(smaa), msaaSmaa: brief(msaa), default: brief(def), ridgeSamplesDefault: def.ridge.samples };
  }
};
