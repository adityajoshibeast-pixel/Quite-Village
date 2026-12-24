/**
 * T07 Shadows — the ground next to a tree at 16:30.
 * Pass: shadow edges are soft (penumbra >= 2 px on both flanks), no acne stripes (the shadow map
 * adds no high-frequency noise to a sun-lit patch compared with shadows switched off), and a
 * shadow is present far from the camera inside the 60 m shadow box.
 */
import { highFrequency, lumBilinear, patchRect, saveDataUrl, stats } from './helpers/image.mjs';
import { analyseShadowProfile } from './helpers/edge.mjs';

export default {
  id: 'T07',
  name: 'Shadows',
  async run(ctx) {
    const g = await ctx.open();
    const on = await g.page.evaluate(() => window.__game.test.shadowProbe());
    const off = await g.page.evaluate(() => window.__game.test.shadowProbe({ shadows: false }));
    const far = await g.page.evaluate(() => window.__game.test.farShadowProbe());
    const imgOn = saveDataUrl(on.dataURL, ctx.file('t07_shadow_on.png'));
    const imgOff = saveDataUrl(off.dataURL, ctx.file('t07_shadow_off.png'));
    const imgFar = saveDataUrl(far.dataURL, ctx.file('t07_shadow_far.png'));

    const [ax, ay] = on.cross.a;
    const [bx, by] = on.cross.b;
    const len = Math.hypot(bx - ax, by - ay);
    const ux = (bx - ax) / len;
    const uy = (by - ay) / len;
    // Dividing the shadowed image by the shadows-off image cancels the ground texture, leaving
    // the pure shadow factor (scaled to 0..255 so the thresholds read like luminance levels).
    const factor = (d) => (255 * lumBilinear(imgOn, ax + ux * d, ay + uy * d)) / Math.max(lumBilinear(imgOff, ax + ux * d, ay + uy * d), 1);
    const profile = analyseShadowProfile(factor, len);
    const raw = analyseShadowProfile((d) => lumBilinear(imgOn, ax + ux * d, ay + uy * d), len);

    const rect = patchRect(on.litPatch, on.patch);
    const hfOn = highFrequency(imgOn, rect);
    const hfOff = highFrequency(imgOff, rect);
    const litOn = stats(imgOn, rect);
    const litOff = stats(imgOff, rect);

    const farShadow = stats(imgFar, patchRect(far.inShadow, far.patch));
    const farLit = stats(imgFar, patchRect(far.lit, far.patch));

    ctx.check('trunk shadow is present (darkens the ground by >= 15 %)', profile.contrast >= 0.15 * 255, `${((profile.contrast / 255) * 100).toFixed(1)} %`);
    ctx.check('penumbra >= 2 px (left flank)', profile.penumbraLeftPx >= 2, profile.penumbraLeftPx);
    ctx.check('penumbra >= 2 px (right flank)', profile.penumbraRightPx >= 2, profile.penumbraRightPx);
    ctx.check('no acne: shadow map adds < 0.6 high-frequency noise to a sun-lit patch', hfOn - hfOff < 0.6, `on ${hfOn.toFixed(3)}, off ${hfOff.toFixed(3)}`);
    ctx.check('no acne: sun-lit patch keeps its brightness (within 4 %)', Math.abs(litOn.meanLum - litOff.meanLum) / litOff.meanLum < 0.04, `on ${litOn.meanLum.toFixed(2)}, off ${litOff.meanLum.toFixed(2)}`);
    ctx.check('distant shadow present inside the 60 m box', farShadow.meanLum < farLit.meanLum * 0.88, `shadow ${farShadow.meanLum.toFixed(1)}, lit ${farLit.meanLum.toFixed(1)}, ${far.distance.toFixed(1)} m away`);
    return { profile, rawContrast: raw.contrast, hfOn, hfOff, litOn: litOn.meanLum, litOff: litOff.meanLum, farShadow: farShadow.meanLum, farLit: farLit.meanLum, farDistance: far.distance };
  }
};
