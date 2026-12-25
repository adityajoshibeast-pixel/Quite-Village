// Shared set-up for the acceptance suite: a plain static server for dist/, one browser, and one page per test.
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url'; import { chromium } from 'playwright';
export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..'), OUT = path.join(ROOT, 'tests/out');
export const FLAGS = ['--use-angle=swiftshader', '--use-gl=angle', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required', '--js-flags=--expose-gc', '--enable-precise-memory-info'];
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.glb': 'model/gltf-binary', '.mp3': 'audio/mpeg', '.wasm': 'application/wasm', '.bin': 'application/octet-stream' };
/** Serves files and nothing else, so the build is proven to need no build tool at run time. */
export function serve(dir, port = 0) { return new Promise((ok) => { const s = http.createServer((q, r) => { let p = decodeURIComponent(new URL(q.url, 'http://x').pathname); if (p.endsWith('/')) p += 'index.html'; const f = path.join(dir, path.normalize(p)); if (!f.startsWith(dir) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.writeHead(404); r.end('not found'); return; } r.writeHead(200, { 'content-type': MIME[path.extname(f)] || 'application/octet-stream', 'content-length': fs.statSync(f).size, 'cache-control': 'no-store' }); fs.createReadStream(f).pipe(r); }); s.listen(port, '127.0.0.1', () => ok({ url: `http://127.0.0.1:${s.address().port}/`, close: () => s.close() })); }); }
export const launch = (o = {}) => chromium.launch({ args: FLAGS, ...(process.env.BROWSER_PATH ? { executablePath: process.env.BROWSER_PATH } : {}), ...o });
const HELP = ['driver', 'places', 'image'].map(f => fs.readFileSync(path.join(ROOT, 'tests/helpers', f + '.js'), 'utf8'));
/** Console lines that describe the software renderer itself and not the game. Everything else counts. */
const KNOWN = [/GL Driver Message/, /GPU stall due to ReadPixels/, /Automatic fallback to software WebGL/, /DevTools/];
export class Ctx {
  constructor({ browser, url, id }) { this.browser = browser; this.url = url; this.id = id; this.pages = []; this.data = {}; this.fails = []; this.checks = []; this.files = []; }
  /** Open the game. @param o {settings, storage, width, height, begin, freeze, touch, phone, throttle} */
  async open(o = {}) {
    const c = await this.browser.newContext({ viewport: { width: o.width || 960, height: o.height || 540 }, hasTouch: !!(o.touch || o.phone), isMobile: !!o.phone, deviceScaleFactor: o.phone ? 2.6 : 1, acceptDownloads: true }); const p = await c.newPage(); this.pages.push(c); p.errors = []; p.consoles = []; p.failedRequests = []; p.requests = [];
    p.on('pageerror', e => p.errors.push(e.message + '\n' + (e.stack || '').split('\n').slice(1, 4).join('\n'))); p.on('console', m => { const t = m.text(); if (KNOWN.some(k => k.test(t))) return; p.consoles.push({ type: m.type(), text: t.slice(0, 600) }); }); p.on('requestfailed', r => p.failedRequests.push(r.url())); p.on('response', r => { p.requests.push({ url: r.url(), status: r.status() }); if (r.status() >= 400) p.failedRequests.push(`${r.status()} ${r.url()}`); });
    await p.addInitScript(([s, st]) => { if (sessionStorage.getItem('seeded')) return; sessionStorage.setItem('seeded', '1'); if (s) localStorage.setItem('quietvillage.settings', JSON.stringify(s)); for (const k in st || {}) localStorage.setItem(k, st[k]); }, [o.settings === undefined ? { quality: 'high' } : o.settings, o.storage]);
    // Headless Chromium has no real cursor. While a page holds the pointer lock its browser process keeps re-centring one and
    // queues about a hundred thousand synthetic mouse moves a second, which filled the memory and took a CPU core from every test.
    // The request is therefore only counted here. One test (T08) opts out and uses the real lock with real mouse events.
    if (!o.pointerLock) await p.addInitScript(() => { Element.prototype.requestPointerLock = function () { window.__lockRequests = (window.__lockRequests || 0) + 1; return Promise.resolve(); }; });
    if (o.throttle) { const cd = await c.newCDPSession(p); await cd.send('Network.enable'); await cd.send('Network.emulateNetworkConditions', { offline: false, latency: o.throttle.latency, downloadThroughput: o.throttle.down * 1e6 / 8, uploadThroughput: o.throttle.up * 1e6 / 8 }); }
    const t0 = Date.now(); await p.goto(this.url, { waitUntil: 'commit' }); await this.ready(p); p.bootMs = Date.now() - t0; if (o.freeze !== false) await p.evaluate(() => { __game.freeze(true); }); if (o.begin !== false) await p.evaluate(async () => { await __game.begin(false); __game.step(2); }); return (this.page = p);
  }
  /** Wait for the first rendered frame, then add the input helpers. */
  async ready(p = this.page, timeout = 240000) { await p.waitForFunction('window.__game && window.__game.ready', null, { timeout }); for (const h of HELP) await p.evaluate(h); }
  async reload(p = this.page) { await p.reload({ waitUntil: 'commit' }); await this.ready(p); await p.evaluate(() => { __game.freeze(true); }); }
  ev(f, a) { return this.page.evaluate(f, a); }
  /** Real pixels from the composed canvas. */
  async shot(name, o = {}) { const d = await this.page.evaluate(([t, q, r]) => { if (r) __game.renderFrame(); return __game.screenshot(t, q); }, [o.png ? 'image/png' : 'image/jpeg', o.q || 0.9, o.twice]); return this.save(`${this.id}-${name}.${o.png ? 'png' : 'jpg'}`, Buffer.from(d.split(',')[1], 'base64')); }
  /** The whole page, with menus and HUD. */
  async pageShot(name) { return this.save(`${this.id}-${name}.jpg`, await this.page.screenshot({ type: 'jpeg', quality: 88 })); }
  save(name, buf) { fs.mkdirSync(OUT, { recursive: true }); fs.writeFileSync(path.join(OUT, name), buf); this.files.push(name); return name; }
  dataUrl(name, url) { return this.save(name, Buffer.from(url.split(',')[1], 'base64')); }
  /** Record one named check with the measured value next to its limit. */
  check(name, ok, measured, limit) { this.checks.push({ name, ok: !!ok, measured, limit }); if (!ok) this.fails.push(`${name}: measured ${JSON.stringify(measured)}${limit !== undefined ? `, limit ${JSON.stringify(limit)}` : ''}`); return !!ok; }
  /** Uncaught errors, unexplained console warnings and failed requests fail any test that opened a page. */
  clean(p = this.page) { const bad = p.consoles.filter(c => c.type === 'error' || c.type === 'warning'); this.check('no uncaught exceptions', !p.errors.length, p.errors.slice(0, 3)); this.check('no unexplained console warnings or errors', !bad.length, bad.slice(0, 4)); this.check('no failed requests', !p.failedRequests.length, p.failedRequests.slice(0, 5)); }
  async close() { for (const c of this.pages) await c.close().catch(() => {}); this.pages = []; }
}
export const r2 = (v, n = 2) => (typeof v === 'number' && Number.isFinite(v) ? +v.toFixed(n) : v);
