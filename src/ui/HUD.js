import { el, bi, ICON } from './Prompts.js';
import { TASK_IDS } from '../gameplay/TaskManager.js';
import { PHASE_LABEL } from '../gameplay/TimeOfDay.js';
/** The quiet layer over the picture: centre dot, contextual prompt, phase card, task strip, tiny status icons. */
export class HUD {
  constructor(root) {
    this.root = el('div', 'hud', root); this.dot = el('div', 'dot', this.root); this.prompt = el('div', 'prompt', this.root, '<div class="key"><span></span><svg viewBox="0 0 36 36"><circle cx="18" cy="18" r="16" stroke-dasharray="100.5" stroke-dashoffset="100.5"/></svg></div><div class="lab"></div>'); this.keyE = this.prompt.querySelector('.key span'); this.ring = this.prompt.querySelector('circle'); this.lab = this.prompt.querySelector('.lab'); this.phaseE = el('div', 'phase', this.root); this.tasksE = el('div', 'tasks', this.root); this.icons = {}; for (const id of TASK_IDS) { const t = el('div', 't', this.tasksE, `${ICON[id]}<div class="bar"><i></i></div>`); t.dataset.id = id; this.icons[id] = t; }
    this.driveE = el('div', 'drive', this.root, '<div class="g"></div><div><b>0</b> <span class="u">km/h</span></div><div class="k"></div><div class="hb">(P)</div>'); this.inset = el('canvas', 'inset', this.root); this.inset.width = this.inset.height = 220; this.toastE = el('div', 'toast', this.root); this.savedE = el('div', 'saved', this.root, ICON.saved); this.fpsE = el('div', 'fps', this.root); this.inviteE = el('div', 'invite', this.root); this.hintE = el('div', 'hint', this.root); this.reticle = el('div', 'reticle', this.root); this.timers = {}; this.last = {};
  }
  after(k, ms, fn) { clearTimeout(this.timers[k]); this.timers[k] = setTimeout(fn, ms); }
  /** @param t {jp,en}|null current interaction @param key key cap text or the name of an icon @param k hold progress */
  setPrompt(t, key, k = 0, hold = false) { const on = !!t, L = this.last; if (L.on !== on) { this.prompt.classList.toggle('show', on); this.dot.classList.toggle('hot', on); L.on = on; } if (!on) return; const s = t.jp + '|' + t.en + key; if (L.s !== s) { L.s = s; if (ICON[key]) this.keyE.innerHTML = ICON[key]; else this.keyE.textContent = key; this.keyE.parentNode.classList.toggle('wide', !ICON[key] && key.length > 2); this.lab.innerHTML = bi(t.jp, t.en); } const o = Math.round(100.5 * (1 - k)); if (L.o !== o) { L.o = o; this.ring.setAttribute('stroke-dashoffset', o); } if (L.h !== hold) { L.h = hold; this.ring.style.opacity = hold ? 1 : 0; } }
  showDot(v) { if (this.last.dot !== v) { this.last.dot = v; this.dot.style.opacity = v ? 1 : 0; } }
  phase(id) { const [jp, en] = PHASE_LABEL[id]; this.phaseE.innerHTML = bi(jp, en); this.phaseE.classList.add('show'); this.after('phase', 4200, () => this.phaseE.classList.remove('show')); }
  tasks(state, newId) { for (const id of TASK_IDS) { const e = this.icons[id], s = state[id]; e.className = `t ${s.state}${id === newId ? ' new' : ''}`; e.querySelector('i').style.width = Math.round(s.progress * 100) + '%'; } }
  showTasks(state, ms = 3000, newId) { this.tasks(state, newId); this.tasksE.classList.add('show'); this.after('tasks', ms, () => this.tasksE.classList.remove('show')); }
  toast(jp, en, icon, ms = 2300) { this.toastE.innerHTML = (icon ? ICON[icon] : '') + `<div>${bi(jp, en)}</div>`; this.toastE.classList.add('show'); this.after('toast', ms, () => this.toastE.classList.remove('show')); }
  saved() { this.savedE.classList.add('show'); this.after('saved', 1500, () => this.savedE.classList.remove('show')); }
  /** The sports car has its display where the prompt usually stands: move the prompt out of its way. */
  clear(on) { if (this.last.clear !== on) { this.last.clear = on; this.root.classList.toggle('clear', on); } }
  /** Gear, speed and handbrake. The sports car shows miles per hour first, with km/h beside it. */
  drive(on, v, miles = false) { const L = this.last; if (L.drv !== on) { L.drv = on; this.driveE.classList.toggle('show', on); } if (!on) return; const k = Math.round(Math.abs(v.v) * 3.6), m = Math.round(Math.abs(v.v) / 0.44704), s = v.gear + k + v.handbrake + miles; if (L.ds === s) return; L.ds = s; if (L.miles !== miles) { L.miles = miles; this.driveE.classList.toggle('miles', miles); this.driveE.querySelector('.u').textContent = miles ? 'mph' : 'km/h'; } this.driveE.querySelector('b').textContent = miles ? m : k; this.driveE.querySelector('.k').textContent = miles ? `${k} km/h` : ''; this.driveE.querySelector('.g').textContent = v.gear; this.driveE.querySelector('.hb').classList.toggle('on', v.handbrake); }
  fps(on, text) { if (this.last.fps !== on) { this.last.fps = on; this.fpsE.classList.toggle('show', on); } if (on && this.last.ft !== text) { this.last.ft = text; this.fpsE.textContent = text; } }
  invite(on, reason, onDefer) { this.inviteE.classList.toggle('show', on); if (!on) { clearTimeout(this.timers.invite); return; } this.inviteE.innerHTML = `<div class="big">${bi('夕映えの丘で、陽が沈む', 'The sun is going down over the ridge')}</div><div class="en">${reason === 'time' ? 'The lookout lodge is marked on your map.' : 'Everything is done. The lookout lodge is marked on your map.'}</div><button class="on">${bi('あとで', 'Later')}</button>`; this.inviteE.querySelector('button').onclick = onDefer; this.after('invite', 14000, onDefer); }
  hint(html) { if (this.last.hint === html) return; this.last.hint = html; if (html) this.hintE.innerHTML = html; this.hintE.classList.toggle('show', !!html); }
  setReticle(svg) { if (this.last.ret === svg) return; this.last.ret = svg; if (svg) this.reticle.innerHTML = svg; this.reticle.classList.toggle('show', !!svg); }
  setVisible(v) { this.root.style.display = v ? '' : 'none'; this.visible = v; }
  dispose() { for (const k in this.timers) clearTimeout(this.timers[k]); this.root.remove(); }
}
