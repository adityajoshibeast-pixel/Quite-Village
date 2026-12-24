/**
 * Verification suite runner. Usage:
 *   node tests/run-all.mjs               run everything
 *   node tests/run-all.mjs --only=T05    run selected ids (comma separated)
 * Builds the game if dist/ is missing, serves dist/ on a local port, launches headless
 * Chromium with software GL and writes artefacts to tests/out/.
 */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { launchBrowser, openGame, waitReady } from './helpers/browser.mjs';
import { startServer } from './helpers/server.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');
const outDir = path.join(here, 'out');
const dist = path.join(root, 'dist');

const args = process.argv.slice(2);
const only = (args.find((a) => a.startsWith('--only=')) || '').replace('--only=', '').split(',').filter(Boolean);
const noBuild = args.includes('--no-build');

/** Collects named checks; a test passes when every check passes. */
class Checker {
  constructor() {
    this.checks = [];
  }

  check(name, ok, value) {
    this.checks.push({ name, ok: !!ok, value: value === undefined ? '' : value });
    return !!ok;
  }

  get pass() {
    return this.checks.length > 0 && this.checks.every((c) => c.ok);
  }
}

function fmt(v) {
  if (typeof v === 'number') return Number.isInteger(v) ? String(v) : v.toFixed(3);
  if (typeof v === 'object') return JSON.stringify(v);
  return String(v);
}

async function main() {
  fs.mkdirSync(outDir, { recursive: true });
  if (!noBuild || !fs.existsSync(path.join(dist, 'index.html'))) {
    console.log('> building (vite build)…');
    const r = spawnSync(process.execPath, [path.join(root, 'node_modules', 'vite', 'bin', 'vite.js'), 'build'], { cwd: root, encoding: 'utf8' });
    fs.writeFileSync(path.join(outDir, 'build.log'), (r.stdout || '') + '\n' + (r.stderr || ''));
    if (r.status !== 0) {
      console.error(r.stdout, r.stderr);
      throw new Error('build failed');
    }
  }
  const files = fs
    .readdirSync(here)
    .filter((f) => /^\d+.*\.test\.mjs$/.test(f))
    .sort();
  const server = await startServer(dist);
  const browser = await launchBrowser();
  const results = [];
  const startAll = Date.now();
  for (const file of files) {
    const mod = (await import(pathToFileURL(path.join(here, file)).href)).default;
    if (only.length && !only.includes(mod.id)) continue;
    const opened = [];
    const checker = new Checker();
    const ctx = {
      root,
      outDir,
      dist,
      baseUrl: server.url,
      server,
      browser,
      check: (name, ok, value) => checker.check(name, ok, value),
      file: (name) => path.join(outDir, name),
      async open(opts = {}) {
        const g = await openGame(browser, server.url, opts);
        opened.push(g);
        if (opts.wait !== false) {
          await waitReady(g.page, opts.readyTimeout || 90000);
          g.readyMs = Date.now() - g.t0;
          if (opts.freeze !== false) await g.page.evaluate(() => window.__game.freeze(true));
        }
        return g;
      }
    };
    const t0 = Date.now();
    let error = null;
    let metrics = {};
    process.stdout.write(`> ${mod.id} ${mod.name} … `);
    try {
      metrics = (await mod.run(ctx)) || {};
    } catch (e) {
      error = e && e.stack ? e.stack : String(e);
    }
    for (const g of opened) await g.context.close().catch(() => {});
    const pass = !error && checker.pass;
    const ms = Date.now() - t0;
    console.log(`${pass ? 'PASS' : 'FAIL'} (${(ms / 1000).toFixed(1)} s)`);
    for (const c of checker.checks) if (!c.ok) console.log(`    ✗ ${c.name}: ${fmt(c.value)}`);
    if (error) console.log('    ' + error.split('\n').slice(0, 6).join('\n    '));
    results.push({ id: mod.id, name: mod.name, pass, ms, checks: checker.checks, metrics, error });
  }
  await browser.close();
  await server.close();

  // merge with previous partial runs so --only keeps the full table up to date
  const resultsFile = path.join(outDir, 'results.json');
  let merged = [];
  if (only.length && fs.existsSync(resultsFile)) {
    try {
      merged = JSON.parse(fs.readFileSync(resultsFile, 'utf8')).results || [];
    } catch {
      merged = [];
    }
  }
  for (const r of results) {
    const i = merged.findIndex((m) => m.id === r.id);
    if (i >= 0) merged[i] = r;
    else merged.push(r);
  }
  merged.sort((a, b) => a.id.localeCompare(b.id));
  fs.writeFileSync(resultsFile, JSON.stringify({ date: new Date().toISOString(), totalMs: Date.now() - startAll, results: merged }, null, 2));

  const lines = ['| ID | Test | Result | Time | Checks (value) |', '|----|------|--------|------|----------------|'];
  for (const r of merged) {
    const detail = r.error ? `error: ${r.error.split('\n')[0]}` : r.checks.map((c) => `${c.ok ? '✓' : '✗'} ${c.name}${c.value !== '' ? ` (${fmt(c.value)})` : ''}`).join('<br>');
    lines.push(`| ${r.id} | ${r.name} | ${r.pass ? 'PASS' : '**FAIL**'} | ${(r.ms / 1000).toFixed(1)} s | ${detail} |`);
  }
  fs.writeFileSync(path.join(outDir, 'results.md'), lines.join('\n') + '\n');
  const failed = results.filter((r) => !r.pass);
  console.log(`\n${results.length - failed.length}/${results.length} passed${failed.length ? ' — failed: ' + failed.map((f) => f.id).join(', ') : ''}`);
  process.exit(failed.length ? 1 : 0);
}

main().catch((e) => {
  console.error(e);
  process.exit(2);
});
