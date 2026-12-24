/**
 * main.js — bootstraps the game.
 */
import { installDebugApi, installErrorCapture } from './core/Debug.js';
import { Game } from './core/Game.js';

installErrorCapture();

const canvas = document.getElementById('game');
const uiRoot = document.getElementById('ui');
const game = new Game(canvas, uiRoot);
installDebugApi(game);

game
  .init()
  .then(() => game.start())
  .catch((err) => {
    console.error('Quiet Village failed to start:', err);
  });
