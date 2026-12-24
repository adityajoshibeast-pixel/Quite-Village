/**
 * T01 Boot — load the page headless, wait for __game.ready.
 * Pass: ready within 60 s (software GL), zero uncaught exceptions, __game.errors() empty.
 */
export default {
  id: 'T01',
  name: 'Boot',
  async run(ctx) {
    const g = await ctx.open({ readyTimeout: 60000, freeze: false });
    // let a few real frames run so late errors would show up
    await g.page.waitForTimeout(1500);
    const info = await g.page.evaluate(() => ({ errors: window.__game.errors(), all: window.__game.allMessages(), stats: window.__game.stats() }));
    const consoleErrors = g.log.console.filter((m) => m.type === 'error');
    ctx.check('ready within 60 s', g.readyMs <= 60000, `${g.readyMs} ms`);
    ctx.check('zero uncaught exceptions', g.log.pageErrors.length === 0, g.log.pageErrors.slice(0, 3));
    ctx.check('__game.errors() empty', info.errors.length === 0, info.errors.slice(0, 5));
    ctx.check('no console errors in the browser', consoleErrors.length === 0, consoleErrors.slice(0, 3));
    ctx.check('frames are being rendered', info.stats.drawCalls > 0 && info.stats.triangles > 0, { drawCalls: info.stats.drawCalls, triangles: info.stats.triangles });
    return { readyMs: g.readyMs, allowedWarnings: info.all.length - info.errors.length, stats: info.stats };
  }
};
