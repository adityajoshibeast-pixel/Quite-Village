import { el, bi, ICON } from './Prompts.js';
/** Keep a finger on its control while it slides off. Fails when the finger is already up again, which happens on a slow phone. */
const capture = (e) => { try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* the finger has left */ } };
/** What stands on each button. Names of drawings are replaced by the drawing. */
const SIGN = { use: 'E', ignition: 'KEY', gear: 'PRND', handbrake: '(P)', throttle: '▲', brake: '■', indL: '◀', indR: '▶', camera: 'C', garage: 'shutter', confirm: 'camera', evUp: '▲', evDown: '▼', pause: 'menu', map: 'map', photo: 'camera' };
/** One set of buttons per kind of mode, filled from the thumb's corner outwards; the pedals are lowest. */
const SETS = { hand: [['use', 'big']], drive: [['use'], ['ignition'], ['camera'], ['indR'], ['indL'], ['handbrake'], ['throttle', 'act pedal'], ['brake', 'big pedal'], ['gear']], photo: [['confirm', 'big'], ['evUp'], ['evDown']] };
const SET = { walk: 'hand', activity: 'hand', ending: 'hand', drive: 'drive', photo: 'photo' };
/** On-screen stick, look area and buttons for phones and tablets. Everything feeds the shared action layer. */
export class TouchControls {
  constructor(root, game) {
    this.g = game; this.root = root; this.e = el('div', 'touch', root); this.zl = el('div', 'zone zl', this.e); this.zr = el('div', 'zone zr', this.e); this.stick = el('div', 'stick', this.e, '<i></i>'); this.knob = this.stick.firstChild; this.on = false; this.mode = ''; this.id = null; this.look = null; this.off = []; this.last = '';
    // Every button exists from the start and is only shown or hidden. One that vanished under a finger would never hear that the finger left, and its key would stay down.
    this.fingers = new Map(); this.all = {}; this.sets = {}; for (const s in SETS) { this.sets[s] = el('div', 'btns', this.e); for (const [a, c] of SETS[s]) this.button(this.sets[s], a, c); } this.tops = el('div', 'tops', this.e); for (const a of ['garage', 'pause', 'map', 'photo']) this.button(this.tops, a); this.all.garage[0].append(el('span', '', null, bi('シャッター', 'Shutter'))); this.all.garage[0].classList.add('wide'); this.all.gear[0].innerHTML = '<span class="gears"><i>P</i><i>R</i><i>N</i><i>D</i></span>'; this.all.garage[0].hidden = true;
    const li = (t, k, f) => { t.addEventListener(k, f, { passive: false }); this.off.push(() => t.removeEventListener(k, f)); };
    li(window, 'touchstart', () => this.enable()); li(window, 'pointerdown', (e) => { if (e.pointerType === 'mouse') this.disable(); }); const lift = (e) => { const c = this.fingers.get(e.pointerId); if (c) { this.fingers.delete(e.pointerId); this.g.input.keyUp(c); } }; li(window, 'pointerup', lift); li(window, 'pointercancel', lift); const none = (e) => { if (!e.touches.length) this.letGo(); }; li(window, 'touchend', none); li(window, 'touchcancel', none);
    const P = this.g.input.pad; li(this.zl, 'pointerdown', (e) => { e.preventDefault(); this.id = e.pointerId; capture(e); this.x0 = e.clientX; this.y0 = e.clientY; this.stick.classList.remove('rest'); Object.assign(this.stick.style, { left: this.x0 + 'px', top: this.y0 + 'px' }); }); li(this.zl, 'pointermove', (e) => { if (e.pointerId !== this.id) return; let x = (e.clientX - this.x0) / 50, y = (e.clientY - this.y0) / 50; const l = Math.hypot(x, y); if (l > 1) { x /= l; y /= l; } this.knob.style.transform = `translate(${x * 38}px,${y * 38}px)`; P.on = true; P.lx = Math.abs(x) < 0.12 ? 0 : x; P.ly = this.g.mode === 'drive' ? 0 : Math.abs(y) < 0.12 ? 0 : y; l > 1.25 && this.g.mode === 'walk' ? P.down.add('run') : P.down.delete('run'); }); const end = (e) => { if (e.pointerId === this.id) this.dropStick(); }; li(this.zl, 'pointerup', end); li(this.zl, 'pointercancel', end);
    li(this.zr, 'pointerdown', (e) => { e.preventDefault(); this.look = [e.pointerId, e.clientX, e.clientY]; capture(e); if (this.g.mode === 'activity' || this.g.held.kind === 'broom') this.g.input.keyDown('Mouse0'); }); li(this.zr, 'pointermove', (e) => { if (!this.look || e.pointerId !== this.look[0]) return; const k = this.g.mode === 'activity' ? 1.5 : 2.1; this.g.input.mouse((e.clientX - this.look[1]) * k, (e.clientY - this.look[2]) * k); this.look[1] = e.clientX; this.look[2] = e.clientY; }); const le = (e) => { if (this.look && e.pointerId === this.look[0]) this.dropLook(); }; li(this.zr, 'pointerup', le); li(this.zr, 'pointercancel', le);
    if (matchMedia('(pointer: coarse)').matches && !matchMedia('(pointer: fine)').matches) this.enable();
  }
  dropStick() { const P = this.g.input.pad; this.id = null; P.lx = P.ly = 0; P.down.delete('run'); this.rest(); }
  dropLook() { this.look = null; this.g.input.keyUp('Mouse0'); }
  /** No finger is left on the glass: nothing may stay pressed. */
  letGo() { for (const c of this.fingers.values()) this.g.input.keyUp(c); this.fingers.clear(); if (this.id !== null) this.dropStick(); if (this.look) this.dropLook(); }
  /** Between touches the stick waits faintly in its corner, so that one can see where to begin. */
  rest() { this.stick.classList.add('rest'); this.stick.style.left = this.stick.style.top = this.knob.style.transform = ''; }
  enable() { if (this.on) return; this.on = true; this.root.classList.add('is-touch'); this.g.input.touch = true; this.sync(true); }
  /** A real mouse was used: back to cursor and keys. */
  disable() { if (!this.on) return; this.letGo(); this.on = false; this.root.classList.remove('is-touch'); const I = this.g.input, P = I.pad; I.touch = false; P.on = false; P.down.clear(); this.mode = ''; }
  sign(action) { return SIGN[action]; }
  button(parent, action, cls = '') { const s = SIGN[action], b = el('button', cls, parent, ICON[s] || s), I = this.g.input; b.onpointerdown = (e) => { e.preventDefault(); e.stopPropagation(); capture(e); const c = I.bindings[action][0]; this.fingers.set(e.pointerId, c); I.keyDown(c); }; b.dataset.action = action; (this.all[action] || (this.all[action] = [])).push(b); return b; }
  sync(force) {
    const m = this.g.mode; if (!this.on || (!force && m === this.mode)) return; this.mode = m; this.last = ''; const set = SET[m]; this.e.style.display = set ? '' : 'none'; if (this.id === null) this.rest(); if (!set) return; for (const s in this.sets) this.sets[s].hidden = s !== set; this.stick.style.display = this.zl.style.display = m === 'activity' ? 'none' : ''; this.zr.style.width = m === 'activity' ? '100%' : ''; for (const a of ['map', 'photo']) this.all[a][0].hidden = m !== 'walk' && m !== 'drive'; if (m !== 'drive') this.all.garage[0].hidden = true;
  }
  /** The buttons show the state of the car, and the one that is needed next is lit. */
  car(v, next, near, open) {
    if (!this.on) return; const s = `${v.engine}${v.gear}${v.handbrake}${next}${near}${open}`; if (s === this.last) return; this.last = s; const A = this.all; A.ignition[0].classList.toggle('on', v.engine !== 'off'); A.handbrake[0].classList.toggle('set', v.handbrake); for (const i of A.gear[0].querySelectorAll('i')) i.classList.toggle('sel', i.textContent === v.gear); A.garage[0].hidden = !near; A.garage[0].classList.toggle('on', open); for (const b of [...this.sets.drive.children, A.garage[0]]) b.classList.toggle('next', b.dataset.action === next);
  }
  dispose() { for (const f of this.off) f(); this.e.remove(); }
}
