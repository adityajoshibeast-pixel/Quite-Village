import { Config, DEFAULT_SETTINGS } from './Config.js';
const KEY = 'quietvillage.save', SKEY = 'quietvillage.settings', VERSION = Config.version;
const num = (v, a, b) => typeof v === 'number' && Number.isFinite(v) && v >= a && v <= b;
const pose = (p) => p && num(p.x, -7000, 7000) && num(p.z, -6000, 6000) && (p.y === undefined || num(p.y, -50, 900));
/** Versioned localStorage with validation, migration and an in-memory fallback when storage is unavailable. */
export class SaveManager {
  constructor() { this.mem = {}; this.lastError = null; this.recovered = null; try { const k = '__qv'; localStorage.setItem(k, '1'); localStorage.removeItem(k); this.ok = true; } catch { this.ok = false; } }
  _get(k) { try { return this.ok ? localStorage.getItem(k) : this.mem[k] ?? null; } catch { return null; } }
  _set(k, v) { try { if (this.ok) localStorage.setItem(k, v); else this.mem[k] = v; return true; } catch (e) { this.lastError = e.message; this.mem[k] = v; return false; } }
  _del(k) { try { localStorage.removeItem(k); } catch { /* storage blocked */ } delete this.mem[k]; }
  /** Returns a valid save or null. Corrupt or foreign data is set aside, never thrown. */
  load() { const raw = this._get(KEY); if (!raw) return null; let d; try { d = JSON.parse(raw); } catch { return this._bad(raw, 'unreadable'); } d = SaveManager.migrate(d); if (!SaveManager.valid(d)) return this._bad(raw, 'invalid'); return d; }
  _bad(raw, why) { this.recovered = why; this._set(KEY + '.damaged', raw.slice(0, 20000)); this._del(KEY); return null; }
  static migrate(d) {
    if (!d || typeof d !== 'object') return null; d = { ...d }; if (!d.version) d.version = 1;
    if (d.version === 1) { d = { version: 2, hours: d.time ?? d.hours, player: d.player || { x: d.x, z: d.z, yaw: d.yaw || 0 }, vehicle: d.car, tasks: d.tasks, photos: d.photos || 0, garage: !!d.garageOpen, parcel: d.parcel }; }
    if (d.version === 2) { const t = {}; for (const k in d.tasks || {}) { const v = d.tasks[k]; t[k] = typeof v === 'object' && v ? { state: v.state || (v.done ? 'done' : 'idle'), progress: v.progress ?? (v.done ? 1 : 0), data: v.data || {} } : { state: v ? 'done' : 'idle', progress: v ? 1 : 0, data: {} }; } const where = typeof d.parcel === 'string' ? d.parcel : d.parcel?.where; d = { ...d, version: 3, mode: 'walk', tasks: t, parcel: { where: ['shelf', 'hand', 'car', 'cafe'].includes(where) ? where : 'shelf', stamped: !!d.parcel?.stamped }, interiors: {}, ending: { state: 'none' } }; }
    return d.version === VERSION ? d : null;
  }
  static valid(d) { return !!(d && d.version === VERSION && num(d.hours, 5, 20) && pose(d.player) && num(d.player.yaw ?? 0, -1e3, 1e3) && [d.vehicle, d.superCar].every(c => !c || (pose(c) && num(c.h, -1e3, 1e3))) && (d.car === undefined || ['mini', 'super'].includes(d.car)) && ['walk', 'drive'].includes(d.mode) && typeof (d.tasks || {}) === 'object' && (!d.parcel || ['shelf', 'hand', 'car', 'cafe'].includes(d.parcel.where))); }
  save(d) { d.version = VERSION; d.savedAt = new Date().toISOString(); if (!SaveManager.valid(d)) { this.lastError = 'refused to write an invalid save'; return false; } return this._set(KEY, JSON.stringify(d)); }
  reset() { this._del(KEY); }
  loadSettings() { const s = { ...DEFAULT_SETTINGS, bindings: {} }; const raw = this._get(SKEY); if (!raw) return s; let d; try { d = JSON.parse(raw); } catch { this.recovered = 'settings'; return s; } const en = { quality: ['auto', 'low', 'medium', 'high'], aa: ['auto', 'off', 'smaa', 'msaa'], shadows: ['auto', 'off', 'low', 'high'], toneMapping: ['aces', 'agx'], language: ['jp', 'en', 'both'], vehicleCamera: ['eye', 'dash', 'chase', 'bumper'], mirrorQuality: ['auto', 'off', 'low', 'medium', 'high'] }; const rg = { resolution: [50, 100], fov: [60, 100], sensitivity: [0.2, 4], headMovement: [0, 1], master: [0, 1], music: [0, 1], ambience: [0, 1], sfx: [0, 1], timescale: [0.5, 3] }; for (const k in s) { const v = d?.[k]; if (v === undefined) continue; if (en[k]) { if (en[k].includes(v)) s[k] = v; } else if (rg[k]) { if (num(v, rg[k][0], rg[k][1])) s[k] = v; } else if (typeof s[k] === 'boolean') { if (typeof v === 'boolean') s[k] = v; } else if (k === 'bindings' && v && typeof v === 'object') s.bindings = v; } return s; }
  saveSettings(s) { return this._set(SKEY, JSON.stringify({ v: 1, ...s })); }
}
export const SAVE_KEYS = { save: KEY, settings: SKEY };
