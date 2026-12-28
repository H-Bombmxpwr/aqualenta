// The city's colours and storey heights, shared by everything that builds a block.
import { col, shades } from '../meshbuilder.js';

export const WALL_COLORS = shades([
  '#d9a55b', '#c8603f', '#e08f6a', '#e3a6a0', '#efdcb5', '#b5523b',
  '#e9c97a', '#ece3d3', '#d98c5f', '#c97b63', '#f0c9a0', '#bf6a4a',
  '#dcb48a', '#e6b8a2', '#a8442f', '#f2e2c4',
]); // (15 close shades of each: see shades)
export const GOTHIC_COLORS = shades(['#f1ebe0', '#ead2c4', '#e8dcc8', '#f0d9cf']);
export const RENAISSANCE_COLORS = shades(['#e6dccb', '#d9cbb5', '#efe6d6', '#e2d2bf']);
export const ROOF_COLORS = ['#a9543a', '#b8613f', '#9c4a34', '#c06c48', '#8f4631'].map(col);
export const STONE = col('#e9e3d6'), PAVE = col('#cbbfa8'), BRICK = col('#a5634a'), CORNICE = col('#ece6da');
export const ALGAE = col('#4a5a40'), DARK = col('#2a3226');
export const WOOD = col('#6b4a30'), WOOD_DARK = col('#4a3322');
export const GLOW = col('#ffcf7a'), IRON = col('#2b2b2b');
export const POLE_STRIPES = [['#f1ede4', '#2f5d8c'], ['#f1ede4', '#b33a32'], ['#e8c040', '#1f3f6e'], ['#f1ede4', '#2a7a4a']].map((p) => p.map(col));
export const CLOTH = ['#f4f1ea', '#f4f1ea', '#d8463a', '#3b6fb0', '#e8c547', '#7fb3d5', '#e78fae', '#6fa86a', '#ffffff'].map(col);

export const LEAVES = ['#5d7f3e', '#6e8f45', '#4f7438', '#7d9a4c', '#5f8a4a', '#6b7f3a'].map(col);
export const PLANTER = col('#cfc6b4'), LAWN = col('#6f9a4a'), HEDGE = col('#4a6e36');
export const BLOOMS = ['#d8344f', '#f08fb0', '#e9e27a', '#f2f0e8', '#b07ad8'].map(col);

export const FLOOR_H = 3.3, GROUND_H = 3.6; // m: a storey, and the ground floor
