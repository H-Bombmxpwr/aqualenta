// The ground a block stands on: its paved top and the quay walls down into the water.
import { SLAB_TOP } from '../layout.js';
import { shade, mix } from '../meshbuilder.js';
import { STONE, PAVE, BRICK, ALGAE, DARK } from './palette.js';

export function buildGround(plain, { x0, x1, z0, z1 }) {
  const n = 6; // (cut up, to follow the bend of the canals)
  for (let a = 0; a < n; a++)
    for (let b = 0; b < n; b++) {
      const ax = x0 + ((x1 - x0) * a) / n, bx = x0 + ((x1 - x0) * (a + 1)) / n;
      const az = z0 + ((z1 - z0) * b) / n, bz = z0 + ((z1 - z0) * (b + 1)) / n;
      plain.quad([ax, SLAB_TOP, az], [bx, SLAB_TOP, az], [bx, SLAB_TOP, bz], [ax, SLAB_TOP, bz], PAVE, [0, 1, 0]);
    }
  const quay = (ax, az, bx, bz, nx, nz) => {
    // white Istrian stone kerb, brick courses, a green algae line at the water
    plain.wall(ax, az, bx, bz, SLAB_TOP - 0.2, SLAB_TOP, STONE, [nx, nz], 6);
    plain.wall(ax, az, bx, bz, 0.48, SLAB_TOP - 0.2, shade(BRICK, 1.06), [nx, nz], 6, shade(BRICK, 0.96));
    plain.wall(ax, az, bx, bz, 0.25, 0.48, shade(BRICK, 0.9), [nx, nz], 6, mix(BRICK, ALGAE, 0.45));
    plain.wall(ax, az, bx, bz, -0.05, 0.25, mix(BRICK, ALGAE, 0.55), [nx, nz], 6, ALGAE);
    plain.wall(ax, az, bx, bz, -2.5, -0.05, ALGAE, [nx, nz], 6, DARK);
  };
  quay(x0, z0, x0, z1, -1, 0);
  quay(x1, z0, x1, z1, 1, 0);
  quay(x0, z0, x1, z0, 0, -1);
  quay(x0, z1, x1, z1, 0, 1);
}
