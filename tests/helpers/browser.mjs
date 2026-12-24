/**
 * Browser launch + page helpers for the verification suite.
 * Automated tests use software rendering (SwiftShader); see TESTING.md.
 */
import { chromium } from 'playwright';

/** Chromium flags that give a working software WebGL2 context in headless mode. */
export const SWIFTSHADER_FLAGS = [
  '--use-angle=swiftshader',
  '--use-gl=angle',
  '--enable-unsafe-swiftshader',
  '--ignore-gpu-blocklist',
  '--disable-gpu-vsync',
  '--autoplay-policy=no-user-gesture-required',
  '--enable-precise-memory-info',
  '--js-flags=--expose-gc'
];

/**
 * @param {{headless?: boolean, gpu?: boolean, channel?: string}} [opts]
 * @returns {Promise<import('playwright').Browser>}
 */
export async function launchBrowser(opts = {}) {
  const args = opts.gpu
    ? ['--ignore-gpu-blocklist', '--enable-precise-memory-info', '--autoplay-policy=no-user-gesture-required', '--js-flags=--expose-gc']
    : SWIFTSHADER_FLAGS;
  return chromium.launch({ headless: opts.headless !== false, channel: opts.channel, args });
}

/**
 * Open the game in a fresh context and collect console output, page errors and request results.
 * @param {import('playwright').Browser} browser
 * @param {string} url
 * @param {{width?: number, height?: number, storage?: object, query?: string}} [opts]
 */
export async function openGame(browser, url, opts = {}) {
  const context = await browser.newContext({
    viewport: { width: opts.width || 960, height: opts.height || 540 },
    deviceScaleFactor: 1,
    acceptDownloads: true
  });
  const page = await context.newPage();
  const log = { console: [], pageErrors: [], failedRequests: [], responses: [] };
  page.on('console', (m) => log.console.push({ type: m.type(), text: m.text() }));
  page.on('pageerror', (e) => log.pageErrors.push(String(e && e.message ? e.message : e)));
  page.on('requestfailed', (r) => log.failedRequests.push({ url: r.url(), error: r.failure() ? r.failure().errorText : 'failed' }));
  page.on('response', (r) => {
    log.responses.push({ url: r.url(), status: r.status() });
    if (r.status() >= 400) log.failedRequests.push({ url: r.url(), error: `HTTP ${r.status()}` });
  });
  if (opts.storage) {
    await page.addInitScript((data) => {
      for (const [k, v] of Object.entries(data)) localStorage.setItem(k, v);
    }, opts.storage);
  }
  const t0 = Date.now();
  await page.goto(url + (opts.query || ''), { waitUntil: 'load' });
  return { page, context, log, t0 };
}

/**
 * Wait until window.__game.ready is true.
 * @param {import('playwright').Page} page
 * @param {number} [timeoutMs]
 * @returns {Promise<number>} milliseconds waited
 */
export async function waitReady(page, timeoutMs = 60000) {
  const t0 = Date.now();
  await page.waitForFunction(() => window.__game && window.__game.ready === true, null, { timeout: timeoutMs, polling: 100 });
  return Date.now() - t0;
}
