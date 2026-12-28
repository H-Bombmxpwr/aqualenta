// Builds the city's cells off the page's thread. One takes 5 to 40 ms: in the page that was a dropped frame each time a
// plane crossed into the next row of them. The page asks for a cell (world.js) and gets its finished arrays back.
import { setSeed, getSeed } from '../core/rng.js';
import { resetLayoutCache } from './layout.js';
import { cellParts } from './cell.js';

onmessage = ({ data: { seed, gen, a, b, detail, coat, paint } }) => {
  if (seed !== getSeed()) { setSeed(seed); resetLayoutCache(); }
  const cell = cellParts(a, b, detail, paint);
  // (the arrays are handed over, not copied)
  postMessage({ gen, a, b, detail, coat, cell }, cell.parts.flatMap((p) => [p.index.buffer, ...Object.values(p.attrs).map(([array]) => array.buffer)]));
};
