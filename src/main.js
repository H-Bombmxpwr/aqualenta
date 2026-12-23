import './ui/style.css';
import './ui/menus.css';
import { Game } from './core/game.js';

const game = new Game(document.getElementById('app'));
if (import.meta.env.DEV) window.__game = game; // for poking at it from the dev console
// dev: ?thumbs installs the teleport-menu photographer (dev/thumbnails.js)
if (import.meta.env.DEV && new URLSearchParams(location.search).has('thumbs')) import('./dev/thumbnails.js').then((m) => m.installThumbnails(game));
