import './ui/style.css';
import { Game } from './core/Game.js';
import { installDebug } from './core/Debug.js';
const game = new Game(document.getElementById('view'), document.getElementById('ui'));
const note = (e) => { const m = e?.stack || e?.message || String(e); game.errors.push(m); };
addEventListener('error', (e) => note(e.error || e.message)); addEventListener('unhandledrejection', (e) => note(e.reason));
game.boot().then(() => installDebug(game)).catch((e) => { note(e); console.error(e); game.ui?.loading.fail('読み込めませんでした', 'The village could not be opened', String(e.message || e).slice(0, 200)); globalThis.__game = { ready: false, errors: () => [...game.errors] }; });
