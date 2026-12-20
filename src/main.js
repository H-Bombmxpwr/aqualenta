import './ui/style.css';
import { Game } from './core/game.js';

const game = new Game(document.getElementById('app'));
if (import.meta.env.DEV) window.__game = game; // for poking at it from the dev console
