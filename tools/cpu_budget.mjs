// Per-system CPU time of the shipped build: node tools/cpu_budget.mjs   (after npm run build)
// 1500 fixed steps walking, driving through a region border at up to 40 km/h, and inside the cafe. Drawing is timed apart from updating.
// Writes tests/out/cpu.json. Milliseconds of this machine's CPU; no statement about frame rates.
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { serve, launch, Ctx, OUT, ROOT } from '../tests/helpers/harness.mjs';
const s = await serve(path.join(ROOT, 'dist')), b = await launch(), t = new Ctx({ browser: b, url: s.url, id: 'cpu' }); const p = await t.open({ settings: { quality: 'medium' }, width: 640, height: 360 });
const out = await p.evaluate(async () => {
  const g = __game.game, o = {}; const stat = (P) => { const r = {}; for (const k in P) { const a = P[k].slice().sort((x, y) => x - y); r[k] = { avg: a.reduce((x, y) => x + y, 0) / a.length, p95: a[Math.floor(a.length * 0.95)], max: a[a.length - 1], n: a.length }; } return r; };
  const run = (name, each, frames = 20) => { g.prof = {}; for (let i = 0; i < 1500; i++) { each(i); g.update(g.clock.h, true); } const step = g.prof; g.prof = {}; for (let i = 0; i < frames; i++) { __game.renderFrame(1 / 60); } const draw = g.prof; g.prof = null; __game.input.releaseAll(); o[name] = { step: stat(step), draw: stat(draw) }; };
  __game.setTime(10); __game.teleport('plaza'); await __game.settle(); run('walking', (i) => { __game.input.hold('KeyW'); if (i % 200 === 0) __game.input.mouse(500, 0); });
  const l = __game.Layout.landmarks.find(q => q.id === 'mainStreet'); __game.placeCar(l.x, l.z, l.heading, { seat: true }); await __game.settle(); g.vehicle.engine = 'on'; g.vehicle.gear = 'D'; g.vehicle.handbrake = false; run('driving', (i) => __game.autopilot(i ? {} : { reset: true }));
  __game.teleport('cafe'); const w = T.world('cafe', 0, 0.12, 1.5); __game.player.set(w.x, w.z, w.yaw, w.y); await __game.settle(); run('indoors', (i) => { if (i % 90 === 0) __game.input.mouse(300, 0); }); return o; });
await t.close(); await b.close(); s.close(); const res = { cpu: os.cpus()[0].model, cores: os.cpus().length, at: new Date().toISOString(), ...out }; fs.writeFileSync(path.join(OUT, 'cpu.json'), JSON.stringify(res, null, 1));
for (const k of ['walking', 'driving', 'indoors']) { console.log(`\n${k}`); for (const [n, v] of Object.entries(out[k].step)) console.log(`  ${n.padEnd(14)} ${v.avg.toFixed(3)}  p95 ${v.p95.toFixed(3)}  max ${v.max.toFixed(1)}  (${v.n})`); }
