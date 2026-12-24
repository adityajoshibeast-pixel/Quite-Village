/**
 * T02 No missing assets — crawl every request the page makes and look for missing-texture pink.
 * Pass: 0 failed (404/500) requests; no magenta-dominant regions in any landmark screenshot.
 */
import { saveDataUrl, stats } from './helpers/image.mjs';

export default {
  id: 'T02',
  name: 'No missing assets',
  async run(ctx) {
    const g = await ctx.open();
    const page = g.page;
    // visit every landmark (and the probe stage) so lazily requested assets are fetched too
    const names = await page.evaluate(() => (window.__game.landmarks ? window.__game.landmarks() : []));
    const shots = [];
    for (const name of names) {
      const url = await page.evaluate((n) => {
        window.__game.teleport(n);
        window.__game.setTime(12);
        return window.__game.screenshot();
      }, name);
      shots.push({ name, img: saveDataUrl(url, ctx.file(`t02_${name}.png`)) });
    }
    const probe = await page.evaluate(() => window.__game.test.lightingProbe().dataURL);
    shots.push({ name: 'probe', img: saveDataUrl(probe, ctx.file('t02_probe.png')) });
    await page.waitForTimeout(300);

    let worstMagenta = 0;
    let worstName = '';
    for (const s of shots) {
      const st = stats(s.img);
      if (st.magentaFrac > worstMagenta) {
        worstMagenta = st.magentaFrac;
        worstName = s.name;
      }
    }
    const bad = g.log.responses.filter((r) => r.status >= 400);
    ctx.check('requests made', g.log.responses.length > 0, g.log.responses.length);
    ctx.check('0 failed requests (4xx/5xx/network)', g.log.failedRequests.length === 0 && bad.length === 0, g.log.failedRequests.slice(0, 5));
    ctx.check('no magenta missing-texture regions (< 0.5 % of any screenshot)', worstMagenta < 0.005, `${(worstMagenta * 100).toFixed(3)} % ${worstName}`);
    ctx.check('landmark screenshots checked', shots.length >= 1, shots.length);
    return { requests: g.log.responses.length, screenshots: shots.length, worstMagentaPct: worstMagenta * 100 };
  }
};
