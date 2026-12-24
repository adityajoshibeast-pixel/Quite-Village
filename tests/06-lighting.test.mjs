/**
 * T06 Lighting sanity — a wall in the sun and a wall in the shade at noon.
 * Pass: lit/shade luminance ratio between 1.6 and 6; clipped pixels <= 1 % of the image.
 * Luminance is relative luminance (sRGB decoded to linear light).
 */
import { patchRect, saveDataUrl, stats } from './helpers/image.mjs';

export default {
  id: 'T06',
  name: 'Lighting sanity',
  async run(ctx) {
    const g = await ctx.open();
    const views = [];
    const probe = await g.page.evaluate(() => window.__game.test.lightingProbe());
    views.push({ name: 'probe', r: probe, img: saveDataUrl(probe.dataURL, ctx.file('t06_lighting_probe.png')) });
    // once the village exists the same check runs on real walls there
    const village = await g.page.evaluate(() => (window.__game.test.villageLightingProbe ? window.__game.test.villageLightingProbe() : null));
    if (village) views.push({ name: 'village', r: village, img: saveDataUrl(village.dataURL, ctx.file('t06_lighting_village.png')) });

    const metrics = {};
    for (const v of views) {
      const lit = stats(v.img, patchRect(v.r.lit, v.r.patch));
      const shade = stats(v.img, patchRect(v.r.shade, v.r.patch));
      const whole = stats(v.img);
      const ratio = lit.meanLinearLum / Math.max(shade.meanLinearLum, 1e-6);
      const clipped = whole.whiteFrac + whole.blackFrac;
      ctx.check(`${v.name}: lit/shade luminance ratio in 1.6..6`, ratio >= 1.6 && ratio <= 6, ratio);
      ctx.check(`${v.name}: clipped pixels <= 1 %`, clipped <= 0.01, `${(clipped * 100).toFixed(3)} % (white ${(whole.whiteFrac * 100).toFixed(3)}, black ${(whole.blackFrac * 100).toFixed(3)})`);
      ctx.check(`${v.name}: sun-lit wall is not blown out (mean display luminance < 245)`, lit.meanLum < 245, lit.meanLum);
      ctx.check(`${v.name}: shaded wall is not crushed (mean display luminance > 25)`, shade.meanLum > 25, shade.meanLum);
      metrics[v.name] = { ratioLinear: ratio, ratioDisplay: lit.meanLum / shade.meanLum, litDisplay: lit.meanLum, shadeDisplay: shade.meanLum, litRGB: [lit.meanR, lit.meanG, lit.meanB], shadeRGB: [shade.meanR, shade.meanG, shade.meanB], clippedPct: clipped * 100, meanLum: whole.meanLum };
    }
    return metrics;
  }
};
