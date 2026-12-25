/** Tiny synchronous event bus. `count()` lets the leak test watch listener totals. */
export class EventBus {
  constructor() { this.map = new Map(); }
  on(type, fn) { (this.map.get(type) || this.map.set(type, new Set()).get(type)).add(fn); return () => this.off(type, fn); }
  once(type, fn) { const off = this.on(type, (p) => { off(); fn(p); }); return off; }
  off(type, fn) { this.map.get(type)?.delete(fn); }
  emit(type, payload) { const s = this.map.get(type); if (s) for (const fn of [...s]) fn(payload); }
  count() { let n = 0; for (const s of this.map.values()) n += s.size; return n; }
  dispose() { this.map.clear(); }
}
