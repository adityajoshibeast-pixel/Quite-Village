/** Registry and persistence of the five quiet tasks. Order never matters and intermediate progress is kept. */
export const TASK_IDS = ['cafePourOver', 'lightLanterns', 'ringBell', 'sweepLeaves', 'deliverParcel'];
export class TaskManager {
  constructor(bus) { this.bus = bus; this.tasks = new Map(); this.announced = false; }
  register(id, def = {}) { this.tasks.set(id, { id, label: def.label, jp: def.jp, state: 'idle', progress: 0, data: {}, reset: def.reset, restore: def.restore }); return this.tasks.get(id); }
  get(id) { return this.tasks.get(id); }
  start(id) { const t = this.tasks.get(id); if (t && t.state === 'idle') { t.state = 'active'; this.bus.emit('task:start', id); } }
  progress(id, k, data) { const t = this.tasks.get(id); if (!t || t.state === 'done') return; if (t.state === 'idle') this.start(id); t.progress = Math.max(t.progress, Math.min(1, k)); if (data) Object.assign(t.data, data); this.bus.emit('task:progress', { id, progress: t.progress }); }
  complete(id, data) { const t = this.tasks.get(id); if (!t) return false; if (data) Object.assign(t.data, data); if (t.state === 'done') return false; t.state = 'done'; t.progress = 1; this.bus.emit('task:done', id); if (this.allDone() && !this.announced) { this.announced = true; this.bus.emit('tasks:all'); } return true; }
  allDone() { return this.tasks.size > 0 && [...this.tasks.values()].every(t => t.state === 'done'); }
  getState() { const o = {}; for (const t of this.tasks.values()) o[t.id] = { state: t.state, progress: t.progress, ...t.data }; return o; }
  save() { return Object.fromEntries([...this.tasks.values()].map(t => [t.id, { state: t.state, progress: t.progress, data: t.data }])); }
  load(o) { for (const t of this.tasks.values()) { const s = o?.[t.id]; if (s && ['idle', 'active', 'done'].includes(s.state)) { t.state = s.state; t.progress = Math.max(0, Math.min(1, +s.progress || 0)); t.data = typeof s.data === 'object' && s.data ? { ...s.data } : {}; } } this.announced = this.allDone(); for (const t of this.tasks.values()) t.restore?.(t); }
  reset() { for (const t of this.tasks.values()) { t.state = 'idle'; t.progress = 0; t.data = {}; t.reset?.(t); } this.announced = false; }
}
