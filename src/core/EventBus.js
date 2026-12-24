/**
 * EventBus.js — tiny synchronous publish/subscribe hub shared by all systems.
 */
export class EventBus {
  constructor() {
    /** @type {Map<string, Set<Function>>} */
    this._map = new Map();
  }

  /**
   * Subscribe to an event.
   * @param {string} type event name
   * @param {Function} fn listener
   * @returns {Function} unsubscribe function
   */
  on(type, fn) {
    let set = this._map.get(type);
    if (!set) {
      set = new Set();
      this._map.set(type, set);
    }
    set.add(fn);
    return () => this.off(type, fn);
  }

  /**
   * Remove a listener.
   * @param {string} type event name
   * @param {Function} fn listener
   */
  off(type, fn) {
    const set = this._map.get(type);
    if (set) {
      set.delete(fn);
      if (set.size === 0) this._map.delete(type);
    }
  }

  /**
   * Emit an event synchronously.
   * @param {string} type event name
   * @param {*} [payload] event data
   */
  emit(type, payload) {
    const set = this._map.get(type);
    if (!set) return;
    for (const fn of set) fn(payload);
  }

  /**
   * Total number of registered listeners (used by the leak test).
   * @returns {number}
   */
  listenerCount() {
    let n = 0;
    for (const set of this._map.values()) n += set.size;
    return n;
  }

  /** Remove every listener. */
  dispose() {
    this._map.clear();
  }
}
