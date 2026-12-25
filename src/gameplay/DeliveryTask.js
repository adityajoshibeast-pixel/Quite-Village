import * as THREE from 'three';
import { itemMesh } from '../player/HeldItems.js';
import { Geo } from '../world/Kit.js';
export const PARCEL_PLACES = ['shelf', 'hand', 'car', 'cafe'];
/** Exactly one parcel exists. It is always in one of four places, and every place shows the same single record. */
export class DeliveryTask {
  constructor({ tasks, bus, interiors, held, lib, cars }) { this.tasks = tasks; this.bus = bus; this.interiors = interiors; this.held = held; this.lib = lib; this.cars = cars; this.car = cars[0]; this.where = 'shelf'; this.stamped = false; this.node = null; this.anim = 0; this.receiptT = 0; tasks.register('deliverParcel', { label: 'Deliver a parcel', jp: '小包を届ける', reset: () => { this.set('shelf', false); this.receiptT = 0; this.showReceipt(); }, restore: () => this.showReceipt() }); this.make(); }
  make() { this.node?.removeFromParent(); this.node?.traverse(o => o.geometry?.dispose()); this.node = itemMesh(this.lib, 'parcel', this.stamped); this.node.name = 'parcel'; }
  /** Move the parcel record and its only mesh together. */
  set(where, stamped = this.stamped) { if (!PARCEL_PLACES.includes(where)) return; const re = stamped !== this.stamped; if (this.where === 'hand' && this.held.kind === 'parcel') this.held.hold(null); this.where = where; this.stamped = stamped; if (re) this.make(); this.node.removeFromParent(); this.attach(); this.bus.emit('parcel', this.state()); }
  /** Parent the mesh to whatever currently carries it. Safe to call whenever a site streams in. */
  attach() { const n = this.node; if (this.where === 'hand') { if (this.held.item !== n) this.held.hold('parcel', n); return; } if (this.where === 'car') { const P = this.car.cockpit.parts; n.position.set(...P.car.parcel); n.rotation.set(0.06, 0.12, 0); P.chassis.add(n); return; } const s = this.interiors.site(this.where === 'cafe' ? 'cafe' : 'postOffice'); if (!s) { n.removeFromParent(); return; } if (this.where === 'cafe') { n.position.set(4.18, 1.05, 2.72); n.rotation.set(0, -Math.PI / 2 + 0.1, 0); } else { n.position.set(-4.08, 1.02, 0.42); n.rotation.set(0, Math.PI / 2 - 0.08, 0); } if (n.parent !== s.group) s.group.add(n); }
  pickUp() { if (this.where === 'shelf') { this.set('hand'); this.tasks.progress('deliverParcel', 0.2); this.sfx('parcel_up'); return true; } if (this.where === 'car') { this.set('hand'); this.sfx('parcel_up'); return true; } return false; }
  returnToShelf() { if (this.where !== 'hand') return false; this.set('shelf'); this.sfx('parcel_down'); return true; }
  stamp() { if (this.where !== 'hand' || this.stamped) return false; this.set('hand', true); this.tasks.progress('deliverParcel', 0.45); this.anim = 1; this.sfx('stamp'); return true; }
  stow(car = this.car) { if (this.where !== 'hand') return false; this.car = car; this.set('car'); this.tasks.progress('deliverParcel', 0.6); this.sfx('parcel_down'); return true; }
  deliver() { if (this.where !== 'hand' || !this.stamped) return false; this.set('cafe'); this.receiptT = 0.0001; this.sfx('parcel_down'); return true; }
  sfx(id) { this.bus.emit('sfx', { id, vol: 0.9 }); }
  /** Receipt slip on the cafe shelf; the seal appears when the stamp comes down. */
  showReceipt() { const s = this.interiors.site('cafe'); if (!s) return; const done = this.tasks.get('deliverParcel').state === 'done'; if (this.receipt?.userData.done === done && this.receipt.parent === s.group) return; this.receipt?.removeFromParent(); this.receipt?.geometry.dispose(); const g = new Geo({ cap: 64 }); g.push().rotX(-Math.PI / 2); g.sign(done ? 'receipt_ok' : 'receipt', 0, 0, 0, 0.15, 0.10); g.pop(); const m = new THREE.Mesh(g.build(), this.lib.get('held')); m.position.set(4.12, 1.0515, 2.30); m.rotation.y = -Math.PI / 2 + 0.06; m.name = 'receipt'; m.userData.done = done; m.receiveShadow = true; s.group.add(m); this.receipt = m; }
  update(dt) { if (this.receiptT > 0 && this.receiptT < 1) { this.receiptT += dt / 1.1; if (this.receiptT >= 1) { this.receiptT = 1; this.sfx('stamp'); this.tasks.complete('deliverParcel', { where: 'cafe' }); this.showReceipt(); } } }
  state() { return { where: this.where, stamped: this.stamped, car: this.car.id, receipt: this.tasks.get('deliverParcel').state === 'done' }; }
  save() { return { where: this.where, stamped: this.stamped, car: this.car.id }; }
  load(o) { this.receiptT = 0; const w = o && PARCEL_PLACES.includes(o.where) ? o.where : 'shelf'; this.car = this.cars.find(c => c.id === o?.car) || this.cars[0]; this.set(w, !!o?.stamped); this.showReceipt(); }
}
