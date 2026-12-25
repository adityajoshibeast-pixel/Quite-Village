/** What a step is called, and which action solves it. The prompt shows the key, or on a phone the button. */
export const STEPS = {
  ignition: ['ignition', 'エンジンをかける', 'Start the engine'], garage: ['garage', 'シャッターを開ける', 'Open the shutter'], reverse: ['gear', 'R に入れる', 'Shift to R'], drive: ['gear', 'D に入れる', 'Shift to D'],
  handbrake: ['handbrake', '駐車ブレーキを解除', 'Release the handbrake'], throttle: ['throttle', 'アクセル', 'Accelerate'], stop: ['brake', '止まってからシフト', 'Stop, then shift'], slow: ['brake', 'ブレーキ、まもなくカーブ', 'Brake, the straight is ending'],
};
const NEW = 0.025, REACH = 16; // km on the clock until the car is familiar; metres that the shutter opener reaches
/**
 * Names the one thing that keeps the car from moving, as a small prompt. On the first drive it leads from sitting down to rolling.
 * After that it stays silent until the accelerator is pressed and nothing happens, or until the selector is refused.
 */
export class DriveHelp {
  constructor(game) { this.g = game; this.home = { inside: false, out: false, metres: 1e9 }; this.clear(); game.bus.on('gear:refused', () => { this.refused = 2.4; }); }
  clear() { this.step = this.turn = null; this.door = false; this.push = this.linger = this.refused = this.hit = 0; }
  /** The car seen from its garage: inside or not, nose towards the shutter or not, metres to the shutter. */
  place() { const g = this.g, v = g.vehicle, C = g.garage.C, H = this.home, [x, z] = C.toLocal(v.pos.x, v.pos.z), dx = x + 6, dz = z - 4.33; H.inside = Math.abs(dx) < 2 && dz > -5.5 && dz < 0.4; H.out = C.toLocal(v.pos.x - Math.sin(v.h), v.pos.z - Math.cos(v.h))[1] > z; H.metres = Math.hypot(dx, dz); H.front = Math.abs(dx) < 2.6 && dz > -6; }
  /** True while the opener on the sun visor can reach the shutter. The sports car lives outside and needs it only in front of the garage. */
  get near() { return this.g.mode === 'drive' && this.home.metres < REACH && (this.g.car.id === 'mini' || this.home.front); }
  get fresh() { return this.g.vehicle.odo - this.g.car.spec.odo < NEW; }
  /** On a straight made for speed: is the bend at its end closer than the car needs to slow down? */
  ending() { const g = this.g, v = g.vehicle; if (!v.C.power || v.v < 24 || v.brake > 0.5) return false; const o = g.world.terrain.surface(v.pos.x, v.pos.z, 'car', this._s || (this._s = {})), F = o?.kind === 'road' && o.edge.fast; if (!F) return false; const left = -Math.sin(v.h) * o.tx - Math.cos(v.h) * o.tz > 0 ? F[1] - o.s : o.s - F[0]; return left < (v.v * v.v - 400) / (2 * v.C.brake * 0.92) + v.v * 1.4 + 15; }
  /** The next thing to do before the car can roll, in the order in which a driver does it. */
  missing() {
    const g = this.g, v = g.vehicle, H = this.home, T = this.turn; if (v.engine === 'off') return 'ignition'; if (g.garage.target < 0.5 && (H.inside || T === 'door')) return 'garage';
    const want = T === 'R' || T === 'D' ? T : H.inside ? (H.out ? 'D' : 'R') : v.gear === 'R' && !(this.fresh && H.metres > 7) ? 'R' : 'D'; if (v.gear !== want) return want === 'R' ? 'reverse' : 'drive'; return v.handbrake ? 'handbrake' : 'throttle';
  }
  update(dt) {
    const g = this.g, v = g.vehicle, still = v.groundSpeed < 0.08; this.place(); if (v.contact) { this.hit = 0.4; this.door = v.contact.tag === 'garage'; } else this.hit = Math.max(0, this.hit - dt);
    this.push = still && g.input.isDown('throttle') ? this.push + dt : 0; if (this.push > 0.35) this.linger = 5; else this.linger = v.groundSpeed > 0.4 ? 0 : Math.max(0, this.linger - dt); this.refused = still ? 0 : Math.max(0, this.refused - dt);
    // pushed against something: the shutter opens, everything else means the other way. A shutter on its way up is only waited for.
    if (this.push > 0.6 && this.hit && !(this.door && g.garage.target > 0.5)) this.turn = this.door ? 'door' : v.gear === 'D' ? 'R' : 'D'; else if (!this.linger) this.turn = null;
    let s = null; if (this.ending()) s = 'slow'; else if (this.refused) s = 'stop'; else if (this.fresh || this.linger) { s = this.missing(); if (s === 'throttle' && !(this.fresh && v.groundSpeed < 0.25)) s = null; } this.step = s;
  }
}
