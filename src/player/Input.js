/**
 * One action layer for keyboard, mouse, gamepad and synthetic test input.
 * Every gameplay system asks for actions (`use`, `throttle`, ...) and never for raw keys. A context (walk, drive,
 * activity, photo, menu, map, ending) decides which actions are alive, so one key can never drive two systems.
 */
export const DEFAULT_BINDINGS = {
  forward: ['KeyW', 'ArrowUp'], back: ['KeyS', 'ArrowDown'], left: ['KeyA', 'ArrowLeft'], right: ['KeyD', 'ArrowRight'], run: ['ShiftLeft', 'ShiftRight'], use: ['KeyE'], confirm: ['Space'],
  throttle: ['KeyW', 'ArrowUp'], brake: ['KeyS', 'ArrowDown'], steerL: ['KeyA', 'ArrowLeft'], steerR: ['KeyD', 'ArrowRight'], gear: ['KeyG'], handbrake: ['Space'], ignition: ['KeyI'], camera: ['KeyC'], indL: ['KeyQ'], indR: ['KeyZ'], hazard: ['KeyH'], lights: ['KeyL'], glance: ['KeyV'], recenter: ['KeyX'], garage: ['KeyO'],
  photo: ['KeyP'], map: ['KeyM', 'Tab'], pause: ['Escape'], focusLock: ['KeyF'], filter1: ['Digit1'], filter2: ['Digit2'], filter3: ['Digit3'], filter4: ['Digit4'], evUp: ['BracketRight'], evDown: ['BracketLeft'], grid: ['KeyG'], freezeTime: ['KeyT'], primary: ['Mouse0'],
};
const LOOK = ['photo', 'map', 'pause'];
const MOVE = ['forward', 'back', 'left', 'right', 'run'];
export const CONTEXTS = {
  title: ['confirm', 'pause'], menu: ['pause'], loading: [],
  walk: [...MOVE, 'use', 'confirm', 'primary', ...LOOK],
  drive: ['throttle', 'brake', 'steerL', 'steerR', 'gear', 'handbrake', 'ignition', 'camera', 'indL', 'indR', 'hazard', 'lights', 'glance', 'recenter', 'garage', 'use', ...LOOK],
  activity: ['use', 'confirm', 'primary', 'pause', ...MOVE], transition: ['pause'],
  photo: [...MOVE, 'photo', 'pause', 'confirm', 'primary', 'focusLock', 'filter1', 'filter2', 'filter3', 'filter4', 'evUp', 'evDown', 'grid', 'freezeTime'],
  map: ['map', 'pause', 'primary', ...MOVE], ending: ['confirm', 'pause', 'use'],
};
const LIVE = new Map(Object.entries(CONTEXTS).map(([k, v]) => [k, new Set(v)]));

export class Input {
  /** @param {HTMLElement} el element that owns pointer lock and mouse input */
  constructor(el) {
    this.el = el; this.bindings = structuredClone(DEFAULT_BINDINGS); this.down = new Set(); this.stale = new Set(); this.pressed = new Map(); this.context = 'loading'; this.dx = this.dy = 0; this.wheel = 0; this.timers = []; this.cursor = { x: 0, y: 0 }; this.locked = false; this.capture = null; this.listeners = []; this.pad = { lx: 0, ly: 0, rx: 0, ry: 0, lt: 0, rt: 0, down: new Set(), on: false }; this.onUser = null; this.wantLock = false; this.touch = false;
    const on = (t, e, f, o) => { t.addEventListener(e, f, o); this.listeners.push([t, e, f, o]); };
    on(window, 'keydown', (e) => { if (e.target?.closest?.('input,select,textarea')) return; if (this.capture) { e.preventDefault(); const c = this.capture; this.capture = null; c(e.code); return; } if (e.code === 'Tab' || e.code === 'Space' || e.code.startsWith('Arrow')) { if (!e.target?.closest?.('.panel')) e.preventDefault(); } if (!e.repeat) this.keyDown(e.code); });
    on(window, 'keyup', (e) => this.keyUp(e.code)); on(window, 'blur', () => this.releaseAll());
    on(el, 'mousedown', (e) => { this.keyDown('Mouse' + e.button); if (this.wantLock && !this.locked) this.lock(); }); on(window, 'mouseup', (e) => this.keyUp('Mouse' + e.button)); on(el, 'contextmenu', (e) => e.preventDefault());
    on(window, 'mousemove', (e) => { this.cursor.x = e.clientX; this.cursor.y = e.clientY; if (this.locked) { this.dx += e.movementX || 0; this.dy += e.movementY || 0; } }); on(el, 'wheel', (e) => { this.wheel += Math.sign(e.deltaY); }, { passive: true });
    on(document, 'pointerlockchange', () => { const was = this.locked; this.locked = document.pointerLockElement === el; if (was && !this.locked) this.onUnlock?.(); });
  }
  /** Hides and holds the cursor for looking around. Never on a touch screen: a held pointer reports no positions, and the on-screen stick lives on them. */
  lock() { if (this.touch) return; try { const p = this.el.requestPointerLock?.(); p?.catch?.(() => {}); } catch { /* needs a gesture */ } }
  unlock() { if (document.pointerLockElement) document.exitPointerLock?.(); }
  // --- raw layer, shared by real and synthetic events
  keyDown(code) { this.onUser?.(); if (this.down.has(code)) return; this.down.add(code); for (const a in this.bindings) if (this.bindings[a].includes(code)) this.pressed.set(a, code); }
  keyUp(code) { this.down.delete(code); this.stale.delete(code); }
  releaseAll() { this.down.clear(); this.stale.clear(); this.pressed.clear(); this.timers.length = 0; this.dx = this.dy = 0; }
  // --- synthetic input: durations count simulated seconds
  press(code, ms = 60) { this.keyDown(code); this.timers.push({ code, t: ms / 1000 }); }
  hold(code) { this.keyDown(code); } release(code) { this.keyUp(code); }
  mouse(dx, dy) { this.dx += dx; this.dy += dy; } click(button = 0, ms = 60) { this.press('Mouse' + button, ms); }
  tick(dt) { for (let i = this.timers.length - 1; i >= 0; i--) { const t = this.timers[i]; t.t -= dt; if (t.t <= 0) { this.keyUp(t.code); this.timers.splice(i, 1); } } }
  /** Switch context. Keys already held stay inert until released, so no throttle or use leaks through a menu. */
  /** Let keys that are already down carry on into the new context: a rope that was grabbed with E stays grabbed. */
  carry(action) { for (const c of this.bindings[action] || []) this.stale.delete(c); }
  setContext(ctx) { if (ctx === this.context) return; this.context = ctx; for (const c of this.down) this.stale.add(c); this.pressed.clear(); this.dx = this.dy = 0; this.wheel = 0; }
  live(action) { return LIVE.get(this.context)?.has(action) ?? false; }
  isDown(action) { if (!this.live(action)) return false; if (this.pad.on && this.pad.down.has(action)) return true; const b = this.bindings[action]; if (b) for (let i = 0; i < b.length; i++) if (this.down.has(b[i]) && !this.stale.has(b[i])) return true; return false; }
  /** True once per physical press while the action belongs to the current context. */
  consumePressed(action) { if (!this.pressed.has(action)) return false; if (!this.live(action)) return false; const code = this.pressed.get(action); this.pressed.delete(action); void code; return true; }
  /** Drop presses nobody wanted during this step. */
  endStep() { if (this.pressed.size) this.pressed.clear(); }
  getAxis(out = { x: 0, y: 0 }) { out.x = (this.isDown('right') ? 1 : 0) - (this.isDown('left') ? 1 : 0) + (this.live('forward') ? this.pad.lx : 0); out.y = (this.isDown('forward') ? 1 : 0) - (this.isDown('back') ? 1 : 0) - (this.live('forward') ? this.pad.ly : 0); const l = Math.hypot(out.x, out.y); if (l > 1) { out.x /= l; out.y /= l; } return out; }
  takeMouse(out = { x: 0, y: 0 }) { out.x = this.dx + this.pad.rx * 9; out.y = this.dy + this.pad.ry * 9; this.dx = this.dy = 0; return out; }
  takeWheel() { const w = this.wheel; this.wheel = 0; return w; }
  /** Replace the primary key of an action. Returns the actions that shared the key inside the same context. */
  rebind(action, key) { if (!this.bindings[action]) return null; const clash = Object.keys(this.bindings).filter(a => a !== action && this.bindings[a].includes(key) && Object.values(CONTEXTS).some(c => c.includes(a) && c.includes(action))); if (clash.length) return clash; this.bindings[action] = [key, ...this.bindings[action].slice(1).filter(k => k !== key)]; return []; }
  resetBindings() { this.bindings = structuredClone(DEFAULT_BINDINGS); }
  exportBindings() { const o = {}; for (const a in this.bindings) if (JSON.stringify(this.bindings[a]) !== JSON.stringify(DEFAULT_BINDINGS[a])) o[a] = this.bindings[a]; return o; }
  importBindings(o) { this.resetBindings(); for (const a in o || {}) if (this.bindings[a] && Array.isArray(o[a]) && o[a].every(k => typeof k === 'string')) this.bindings[a] = o[a].slice(0, 3); }
  keyLabel(action) { const c = this.bindings[action]?.[0] || ''; return c.replace(/^Key|^Digit/, '').replace('ShiftLeft', 'Shift').replace('Escape', 'Esc').replace('Mouse0', 'Click').replace('BracketLeft', '[').replace('BracketRight', ']').replace(/^Arrow/, ''); }
  pollGamepad() { const g = navigator.getGamepads?.(); const p = g && [...g].find(q => q && q.connected && q.mapping === 'standard'); const P = this.pad; if (!p) { if (this.touch) return; /* the on-screen stick writes here */ P.on = false; P.lx = P.ly = P.rx = P.ry = P.lt = P.rt = 0; P.down.clear(); return; } P.on = true; const dz = (v) => (Math.abs(v) < 0.14 ? 0 : (v - Math.sign(v) * 0.14) / 0.86); P.lx = dz(p.axes[0]); P.ly = dz(p.axes[1]); P.rx = dz(p.axes[2]); P.ry = dz(p.axes[3]); P.rt = p.buttons[7]?.value || 0; P.lt = p.buttons[6]?.value || 0; const map = { 0: ['use', 'confirm'], 1: ['pause'], 2: ['handbrake'], 3: ['camera'], 4: ['indL'], 5: ['indR'], 8: ['map'], 9: ['pause'], 10: ['run'], 11: ['garage'], 12: ['gear'], 13: ['lights'], 14: ['ignition'], 15: ['photo'] }; for (const i in map) { const d = p.buttons[i]?.pressed; for (const a of map[i]) { if (d && !P.down.has(a)) this.pressed.set(a, 'Pad' + i); d ? P.down.add(a) : P.down.delete(a); } } d2(P, 'throttle', P.rt); d2(P, 'brake', P.lt); }
  get listenerCount() { return this.listeners.length; }
  dispose() { for (const [t, e, f, o] of this.listeners) t.removeEventListener(e, f, o); this.listeners.length = 0; this.unlock(); }
}
const d2 = (P, a, v) => (v > 0.06 ? P.down.add(a) : P.down.delete(a));
