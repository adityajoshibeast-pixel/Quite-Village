/**
 * Shared T05 logic (also used by T18): run the edge probe for a set of AA configurations,
 * analyse the roof ridge and the thin cable, and build the comparison image.
 */
import fs from 'node:fs';
import { analyseEdge, analyseThinLine } from './edge.mjs';
import { cropZoom, encodePng, saveDataUrl, sideBySide, stackVertical } from './image.mjs';

/**
 * Run window.__game.test.edgeProbe for one AA mode and analyse the result.
 * @param {import('playwright').Page} page
 * @param {string|null} aa 'off' | 'smaa' | 'msaa+smaa' | null (current game configuration)
 * @param {string} file where to save the PNG
 */
export async function probeEdges(page, aa, file) {
  const r = await page.evaluate((mode) => window.__game.test.edgeProbe(mode ? { aa: mode } : {}), aa);
  const img = saveDataUrl(r.dataURL, file);
  delete r.dataURL;
  return {
    meta: r,
    img,
    // the first fifth of the ridge is skipped: near the gable the visible roof band is only a
    // few pixels tall, so a strip there would not end on the roof surface
    ridge: analyseEdge(img, r.ridge.a, r.ridge.b, { from: 0.2, to: 0.92 }),
    cable: analyseThinLine(img, r.cable.a, r.cable.b)
  };
}

/**
 * The T05 pass criteria for one configuration measured against the AA-Off baseline.
 * @returns {{ok: boolean, checks: Array<{name:string, ok:boolean, value:any}>}}
 */
export function edgeVerdict(cfg, off, label) {
  const reduction = 1 - cfg.ridge.staircase / off.ridge.staircase;
  const checks = [
    { name: `${label}: >= 20 sampled edge positions`, ok: cfg.ridge.sampled >= 20, value: cfg.ridge.sampled },
    { name: `${label}: every sampled position has >= 3 intermediate luminance levels`, ok: cfg.ridge.minLevels >= 3, value: `min ${cfg.ridge.minLevels}, median ${cfg.ridge.medianLevels}` },
    { name: `${label}: gradient >= 2 px at every sampled position (10-90 %)`, ok: cfg.ridge.minWidth >= 2, value: `min ${cfg.ridge.minWidth.toFixed(2)} px, median ${cfg.ridge.medianWidth.toFixed(2)} px` },
    { name: `${label}: ridge staircase score >= 60 % lower than AA-Off`, ok: reduction >= 0.6, value: `${(reduction * 100).toFixed(1)} % (${cfg.ridge.staircase.toFixed(4)} vs ${off.ridge.staircase.toFixed(4)} px^2)` },
    // The cable is a ribbon with an analytic feathered edge, so it is already smooth with AA off;
    // it is therefore held to absolute limits instead of a comparison with the baseline.
    { name: `${label}: thin cable is continuous (no gaps, never below 60 % of its local darkness)`, ok: cfg.cable.gaps === 0 && cfg.cable.minLocal >= 0.6, value: `gaps ${cfg.cable.gaps}, min/local ${cfg.cable.minLocal.toFixed(2)}, cv ${cfg.cable.cvLocal.toFixed(3)}` },
    { name: `${label}: thin cable is soft and straight (>= 2 px wide, position variance < 0.02 px^2)`, ok: cfg.cable.medianWidthPx >= 2 && cfg.cable.staircase < 0.02, value: `width ${cfg.cable.medianWidthPx} px, ${cfg.cable.staircase.toFixed(4)} px^2 (AA-Off ${off.cable.staircase.toFixed(4)})` }
  ];
  return { ok: checks.every((c) => c.ok), checks };
}

/**
 * Zoomed comparison image: one column per configuration, ridge on top, cable below.
 * @param {Array<{img:object, meta:object}>} results
 * @param {string} file
 */
export function saveComparison(results, file, zoom = 4) {
  const cw = 150;
  const ch = 84;
  const rows = [];
  for (const key of ['ridge', 'cable']) {
    const tiles = results.map((r) => {
      const a = r.meta[key].a;
      const b = r.meta[key].b;
      const t = key === 'ridge' ? 0.42 : 0.3;
      const cx = Math.round(a[0] + (b[0] - a[0]) * t);
      const cy = Math.round(a[1] + (b[1] - a[1]) * t);
      return cropZoom(r.img, cx - cw / 2, cy - ch / 2, cw, ch, zoom);
    });
    rows.push(sideBySide(tiles, 8));
  }
  fs.writeFileSync(file, encodePng(stackVertical(rows, 8)));
}
