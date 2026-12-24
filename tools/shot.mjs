/**
 * Developer utility: boot the built game headless (software GL), optionally run a snippet,
 * and save a screenshot to tests/out/.
 *   node tools/shot.mjs --out=name.png [--w=960 --h=540] [--eval="js returning a value"] [--file=snippet.js] [--gpu]
 * The snippet runs after __game.ready and __game.freeze(true); if it returns a string that
 * starts with "data:image" that image is saved instead of a fresh screenshot.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launchBrowser, openGame, waitReady } from '../tests/helpers/browser.mjs';
import { dataUrlToBuffer } from '../tests/helpers/image.mjs';
import { startServer } from '../tests/helpers/server.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const arg = (name, def) => {
  const a = process.argv.find((x) => x.startsWith(`--${name}=`));
  return a ? a.slice(name.length + 3) : def;
};
const out = path.join(root, 'tests', 'out', arg('out', 'shot.png'));
fs.mkdirSync(path.dirname(out), { recursive: true });

const server = await startServer(path.join(root, 'dist'));
const browser = await launchBrowser({ gpu: process.argv.includes('--gpu'), headless: !process.argv.includes('--headed') });
const g = await openGame(browser, server.url, { width: +arg('w', 960), height: +arg('h', 540) });
try {
  const waited = await waitReady(g.page, 120000);
  await g.page.evaluate(() => window.__game.freeze(true));
  const code = arg('file', '') ? fs.readFileSync(arg('file', ''), 'utf8') : arg('eval', '');
  let result = null;
  if (code) result = await g.page.evaluate(`(async () => { ${code} })()`);
  const url = typeof result === 'string' && result.startsWith('data:image') ? result : await g.page.evaluate(() => window.__game.screenshot());
  fs.writeFileSync(out, dataUrlToBuffer(url));
  const info = await g.page.evaluate(() => ({ stats: window.__game.stats(), errors: window.__game.errors() }));
  console.log(JSON.stringify({ readyMs: waited, out, result: typeof result === 'string' && result.startsWith('data:image') ? '(image)' : result, ...info }, null, 1));
} catch (e) {
  console.error('FAILED:', e.message);
  console.error('console:', JSON.stringify(g.log.console.slice(-12), null, 1));
  console.error('pageErrors:', JSON.stringify(g.log.pageErrors, null, 1));
} finally {
  if (g.log.pageErrors.length) console.error('pageErrors:', g.log.pageErrors);
  await browser.close();
  await server.close();
}
