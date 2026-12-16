import { fbm } from './noise';
import { Rng } from './rng';
import { World } from './world';
import { markSalt } from './environment';

/** Island-ish terrain, rivers traced downhill from high ground, moisture from water proximity. */
export function generateTerrain(seed: number, w: number, h: number): World {
  const world = new World(w, h);
  const n = w * h;
  const rng = new Rng(seed).fork(1);
  const sc = 3.2 / Math.max(w, h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x;
    const dx = (x / w - 0.5) * 2, dy = (y / h - 0.5) * 2;
    const fall = Math.min(1, Math.sqrt(dx * dx + dy * dy) / 1.15);
    const e = fbm(seed, x * sc * 1.6, y * sc * 1.6, 5) * 0.9 + 0.1 * fbm(seed + 77, x * sc * 6, y * sc * 6, 2);
    world.elevation[i] = Math.max(0, Math.min(1, e - fall * fall * 0.42 + 0.06));
  }
  // sea level chosen so that ~24% of cells are below it (deterministic quantile)
  const sorted = Float32Array.from(world.elevation).sort();
  const sea = sorted[Math.floor(n * 0.24)];
  for (let i = 0; i < n; i++) world.water[i] = world.elevation[i] <= sea ? 1 : 0;
  // rivers: from high land cells, walk to the lowest neighbour until water is reached
  const sources = Math.max(3, Math.floor((w * h) / 12000));
  for (let s = 0, tries = 0; s < sources && tries < sources * 40; tries++) {
    const x0 = rng.int(w), y0 = rng.int(h), i0 = y0 * w + x0;
    if (world.water[i0] > 0.5 || world.elevation[i0] < sea + 0.28) continue;
    s++;
    let x = x0, y = y0;
    for (let step = 0; step < w + h; step++) {
      const i = y * w + x; if (world.water[i] > 0.5 && step > 0) break;
      world.water[i] = 1;
      let bx = x, by = y, be = world.elevation[i];
      for (const [ox, oy] of [[1,0],[-1,0],[0,1],[0,-1],[1,1],[-1,-1],[1,-1],[-1,1]]) {
        const nx = x + ox, ny = y + oy; if (!world.inBounds(nx, ny)) continue;
        const e = world.elevation[ny * w + nx] - rng.next() * 0.002;
        if (e < be) { be = e; bx = nx; by = ny; }
      }
      if (bx === x && by === y) { // pit: flood it into a lake
        for (const [ox, oy] of [[1,0],[-1,0],[0,1],[0,-1],[1,1],[-1,-1],[1,-1],[-1,1]]) { const nx = x + ox, ny = y + oy; if (world.inBounds(nx, ny)) world.water[ny * w + nx] = 1; }
        break;
      }
      x = bx; y = by;
    }
  }
  // moisture: distance-to-water falloff via multi-pass blur-ish BFS (Manhattan distance, capped)
  const dist = new Float32Array(n).fill(1e9); const q: number[] = [];
  for (let i = 0; i < n; i++) if (world.water[i] > 0.5) { dist[i] = 0; q.push(i); }
  for (let head = 0; head < q.length; head++) {
    const i = q[head], x = i % w, y = (i / w) | 0;
    for (const [ox, oy] of [[1,0],[-1,0],[0,1],[0,-1]]) { const nx = x + ox, ny = y + oy; if (!world.inBounds(nx, ny)) continue; const j = ny * w + nx; if (dist[j] > dist[i] + 1) { dist[j] = dist[i] + 1; q.push(j); } }
  }
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x;
    const near = Math.exp(-Math.min(dist[i], 1e3) / 18);
    world.moisture[i] = Math.max(0, Math.min(1, 0.55 * near + 0.45 * fbm(seed + 5, x * sc * 2.2, y * sc * 2.2, 3)));
    world.temperature[i] = Math.max(0, Math.min(1, 0.75 - world.elevation[i] * 0.6 + (fbm(seed + 9, x * sc, y * sc, 2) - 0.5) * 0.2));
    const slope = Math.abs(world.elevation[i] - world.elevation[y * w + Math.min(w - 1, x + 1)]) + Math.abs(world.elevation[i] - world.elevation[Math.min(h - 1, y + 1) * w + x]);
    const fert = world.moisture[i] * (1 - Math.min(1, slope * 14)) * (1 - Math.max(0, world.elevation[i] - 0.7) * 2);
    world.fertility[i] = world.water[i] > 0.5 ? 0 : Math.max(0, Math.min(1, fert));
    world.soil[i] = world.fertility[i];
    world.nutrients[i] = world.fertility[i] * 1.4;
    world.plant[i] = world.water[i] > 0.5 ? 0 : world.fertility[i] * (0.4 + 0.6 * world.moisture[i]) * 1.8 * 0.6;
  }
  markSalt(world, sea);
  return world;
}
