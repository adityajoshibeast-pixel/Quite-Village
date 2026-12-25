import * as THREE from 'three';
import { itemMesh } from '../player/HeldItems.js';
import { Geo } from '../world/Kit.js';
import { Steam } from './Steam.js';
import { BENCH, SITE_META } from '../world/sites/meta.js';
import { BLOCK } from '../world/Colliders.js';
const L = (jp, en) => ({ jp, en });
/** Turns the authored interaction points of each streamed interior into live, bilingual interactions. */
export class SiteActions {
  constructor(game) { this.g = game; this.anim = []; this.stamps = 0; this.coins = 0; this.tapOn = false; this.wheelV = 0; this.wheelA = 0; this.offs = [game.bus.on('site:ready', (s) => this.bind(s)), game.bus.on('site:drop', (s) => this.unbind(s))]; }
  unbind(s) { this.g.interactor.unregisterPrefix(`site:${s.id}:`); if (s.id === 'cafe') this.g.pour.detach(); if (s.id === 'bathhouse') { this.tapSteam?.dispose(); this.tapSteam = null; this.bathSteam?.forEach(b => b.dispose()); this.bathSteam = null; } this.anim = this.anim.filter(a => a.site !== s.id); }
  bind(s) {
    const { g } = this, I = g.interactor; for (const a of s.S.inter) { const base = s.world(a.x, a.y, a.z, {}); const t = { id: `site:${s.id}:${a.id}`, pos: () => base, r: a.r, label: L(a.jp, a.label), holdTime: a.hold || 0 }; if (a.door) this.door(s, a, t); else this.custom(s, a, t, base); if (t.onInteract) I.register(t); }
    if (s.id === 'cafe') { g.pour.attach(s); if (g.pour.state === 'served' || g.tasks.get('cafePourOver').state === 'done') { g.pour.cupN.visible = false; } this.cupAt(s); } if (s.id === 'station') this.card(s); if (s.id === 'bathhouse') { this.bathSteam = [[-1.1, -5.9], [3.3, -5.9]].map(([x, z]) => { const b = new Steam(g.lib, { size: 0.8, height: 1.5, spread: 0.5, amount: 0.55 }); b.mesh.position.set(x, 0.95, z); s.fine.add(b.mesh); return b; }); this.tapSteam = new Steam(g.lib, { size: 0.22, height: 0.5, spread: 0.05, amount: 0 }); this.tapSteam.mesh.position.set(-5.74, 0.55, -3.83); s.fine.add(this.tapSteam.mesh); this.tap(s, this.tapOn, true); } g.delivery.attach(); if (s.id === 'cafe') g.delivery.showReceipt(); g.lanterns.show();
  }
  /** Doors, shutters and shoji: the target follows the leaf, the label follows the state. */
  door(s, a, t) { const d = s.doors.get(a.door); t.pos = () => { const e = d.t; if (d.kind === 'hinge') { const y = d.node.rotation.y, k = d.w / 2 * (d.flip ? -1 : 1), hx = d.x + Math.cos(y) * k, hz = d.z - Math.sin(y) * k; return s.world(e < 0.05 ? a.x : hx, a.y, e < 0.05 ? a.z : hz, t._p || (t._p = {})); } return s.world(a.x + (d.dx || 0) * e * 0.55, a.y, a.z + (d.dz || 0) * e * 0.55, t._p || (t._p = {})); }; const open = L(a.jp, a.label), close = L(a.jpOpen || '閉める', a.labelOpen || 'Close'); t.label = () => (d.target > 0.5 ? close : open); t.ignore = a.door; t.onInteract = () => { s.toggleDoor(a.door); this.g.bus.emit('door', { id: a.door, open: d.target > 0.5 }); this.g.autosaveSoon(); }; }
  custom(s, a, t, base) {
    const g = this.g, free = () => !g.held.active; const P = (id) => s.items.get(id)?.parts || {};
    switch (a.id) {
      case 'home.garageSwitch': case 'home.garageOutside': t.label = () => (g.garage.target > 0.5 ? L('車庫を閉める', 'Close garage') : L('車庫を開ける', 'Open garage')); t.onInteract = () => { g.garage.toggle(); g.sfx('button', base); g.autosaveSoon(); }; break;
      case 'cafe.kettle': t.canInteract = () => free() && g.pour.state !== 'served'; t.label = () => (g.pour.state === 'retry' ? L('もう一度淹れる', 'Try again') : g.pour.state === 'ready' ? L('カップを取る', 'Take the cup') : L(a.jp, a.label)); t.holdTime = () => (g.pour.state === 'ready' ? 0 : a.hold || 0); t.onInteract = () => (g.pour.state === 'ready' ? g.takeCup() : g.startPour()); break;
      case 'cafe.windowSeat': t.canInteract = () => g.held.kind === 'cup'; t.onInteract = () => g.placeCup(s); break;
      case 'cafe.shelf': t.canInteract = () => g.delivery.where === 'hand'; t.label = () => (g.delivery.stamped ? L(a.jp, a.label) : L('消印がまだです', 'Needs a postmark')); t.onInteract = () => { if (!g.delivery.deliver()) g.sfx('blocked', base); }; break;
      case 'station.stamp': t.onInteract = () => { const arm = P('station.stamp').arm; g.sfx('stamp', base); this.stamps++; this.push(s, 0.55, (k) => { if (arm) arm.position.y = -0.055 * Math.sin(Math.PI * Math.min(1, k * 1.15)); if (k > 0.45) this.card(s); }); g.discover('station.stamp'); }; break;
      case 'shop.box': t.label = L('百円を入れる', 'Leave a coin'); t.canInteract = () => !this.coinBusy; t.onInteract = () => this.coin(s, base); break;
      case 'post.parcel': t.canInteract = () => g.delivery.where === 'shelf' ? free() : g.delivery.where === 'hand'; t.label = () => (g.delivery.where === 'hand' ? L('棚に戻す', 'Put it back') : L(a.jp, a.label)); t.onInteract = () => { if (g.delivery.where === 'shelf') g.delivery.pickUp(); else g.delivery.returnToShelf(); g.autosaveSoon(); }; break;
      case 'post.stamp': t.canInteract = () => g.delivery.where === 'hand' && !g.delivery.stamped; t.onInteract = () => { const tool = s.items.get('post.stampTool'), n = tool?.node; if (n) { const p0 = n.position.clone(); this.push(s, 0.8, (k) => { const q = Math.sin(Math.PI * k); n.position.set(p0.x - 0.24 * q, p0.y + 0.16 * Math.sin(2 * Math.PI * Math.min(1, k * 1.2)) ** 2, p0.z + 0.05 * q); if (k >= 1) n.position.copy(p0); }); } g.delivery.stamp(); g.autosaveSoon(); }; break;
      case 'shrine.rope': t.canInteract = free; t.onInteract = () => g.startBell(); break;
      case 'tea.bowl': t.canInteract = free; t.onInteract = () => g.startBowl(s); break;
      case 'bath.tap': t.label = () => (this.tapOn ? L('蛇口を閉める', 'Close the tap') : L(a.jp, a.label)); t.onInteract = () => this.tap(s, !this.tapOn); break;
      case 'pottery.wheel': t.onInteract = () => { this.wheelV = Math.min(11, this.wheelV + 3.4); g.sfx('wheel', base); g.discover('pottery.wheel'); }; break;
      case 'lookout.bench': t.onInteract = () => g.sit(s); break;
      default: if (a.id.startsWith('shrine.lantern')) { const i = +a.id.slice(-1); t.canInteract = () => !g.lanterns.lit[i]; t.onInteract = () => { g.lanterns.light(i); g.autosaveSoon(); }; t.ignore = 'lantern'; }
    }
  }
  push(s, time, fn) { this.anim.push({ site: s.id, t: 0, time, fn }); }
  /** Stamp card beside the station stamp: blank until used. */
  card(s) { const ok = this.stamps > 0; if (this.cardM?.parent === s.group && this.cardM.userData.ok === ok) return; this.cardM?.removeFromParent(); this.cardM?.geometry.dispose(); const g = new Geo({ cap: 64 }); g.push().rotX(-Math.PI / 2); g.sign(ok ? 'stampcard_ok' : 'stampcard', 0, 0, 0, 0.105, 0.15); g.pop(); const m = new THREE.Mesh(g.build(), this.g.lib.get('indoor')); m.position.set(1.75, 1.343, -0.665); m.name = 'stampcard'; m.userData.ok = ok; m.rotation.y = 0.04; m.receiveShadow = true; s.group.add(m); this.cardM = m; }
  coin(s, at) { const c = itemMesh(this.g.lib, 'coin'); s.group.add(c); this.coinBusy = true; const [px, pz] = s.local(this.g.player.pos.x, this.g.player.pos.z); this.push(s, 0.75, (k) => { const e = Math.min(1, k * 1.15), y = 1.06 + 0.22 * Math.sin(Math.PI * Math.min(1, e)) + 0.045 * e; c.position.set(px + (2.65 - px) * (0.45 + 0.55 * e), y, pz + (-1.95 - pz) * (0.45 + 0.55 * e)); c.rotation.set(Math.PI / 2, 0, e * 9); if (k >= 1) { c.removeFromParent(); c.traverse(o => o.geometry?.dispose()); this.coins++; this.coinBusy = false; this.g.sfx('coin', at); this.g.discover('shop.box'); } }); }
  tap(s, on, silent) { this.tapOn = on; const it = s.items.get('bath.tap'); if (!it) return; if (it.parts.water) { it.parts.water.position.set(0.19, -0.08, 0); it.parts.water.scale.y = 0.52; } if (it.parts.handle) it.parts.handle.position.set(0.10, 0.018, 0); this.push(s, silent ? 0.01 : 0.5, (k) => { if (it.parts.handle) it.parts.handle.rotation.y = (on ? k : 1 - k) * 2.4; if (it.parts.water) it.parts.water.visible = on ? k > 0.25 : k < 0.6; }); if (this.tapSteam) this.tapSteam.amount = on ? 0.9 : 0; if (!silent) { this.g.sfx('valve', s.world(-5.75, 0.98, -3.83, {})); this.g.discover('bath.tap'); } this.g.bus.emit('tap', on); }
  /** Finished cup resting by the window. */
  cupAt(s) { const t = this.g.tasks.get('cafePourOver'); if (t.state !== 'done') return; if (this.cupN?.parent === s.group) return; this.cupN?.removeFromParent(); const n = this.g.makeCup(t.data.tier || 'good'); n.position.set(-3.42, 0.862, 1.62); n.rotation.y = 0.8; n.name = 'cup at window'; const st = new Steam(this.g.lib, { size: 0.05, height: 0.15, amount: t.data.tier === 'best' ? 1 : t.data.tier === 'good' ? 0.75 : 0.45 }); st.mesh.position.y = 0.06; n.add(st.mesh); s.group.add(n); this.cupN = n; }
  clearCup() { this.cupN?.removeFromParent(); this.cupN = null; }
  update(dt) {
    for (const a of [...this.anim]) { a.t += dt; a.fn(Math.min(1, a.t / a.time)); if (a.t >= a.time) this.anim.splice(this.anim.indexOf(a), 1); }
    if (this.wheelV > 0.01) { this.wheelV = Math.max(0, this.wheelV - (0.35 + this.wheelV * 0.22) * dt); this.wheelA += this.wheelV * dt; const n = this.g.interiors.item('pottery.wheel')?.node; if (n) n.rotation.y = this.wheelA; }
  }
  state() { return { stamps: this.stamps, coins: this.coins, tap: this.tapOn, wheel: +this.wheelV.toFixed(2), wheelAngle: +this.wheelA.toFixed(2) }; }
  save() { return { stamps: this.stamps, coins: this.coins, tap: this.tapOn }; }
  load(o) { this.stamps = Math.max(0, o?.stamps | 0); this.coins = Math.max(0, o?.coins | 0); this.tapOn = !!o?.tap; }
  dispose() { for (const f of this.offs) f(); }
}
export const benchPose = (site) => { const p = site.world(BENCH.x, BENCH.y, BENCH.z, {}); return { ...p, yaw: site.site.yaw + BENCH.h }; };
void SITE_META; void BLOCK;
