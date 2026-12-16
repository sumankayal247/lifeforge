/** Where are animals when they die of thirst? */
import { Sim } from '../src/sim/sim';
import { DEER } from '../src/sim/species';
const s = new Sim(7, { w: 256, h: 256, capacity: 8000 });
s.applyCommand({ type: 'cull', species: 0 });
const c = s.ctx.c, w = s.ctx.world;
let n = 0, sea = 0, dist = 0;
for (let t = 0; t < 2880; t++) {
  const before: [number, number, number, number][] = [];
  for (let i = 0; i < c.high; i++) if (c.alive[i] && c.species[i] === DEER && c.water[i] <= 0) before.push([i, c.id[i], c.x[i], c.y[i]]);
  s.step(1);
  for (const [i, id, x, y] of before) if ((!c.alive[i] || c.id[i] !== id) && c.cause[i] === 2) {
    n++;
    let salt = false, fresh = 1e9;
    for (let cy = 0; cy < w.h; cy++) for (let cx = 0; cx < w.w; cx++) { const j = cy * w.w + cx; if (w.water[j] < 0.5) continue; const d = Math.hypot(cx - x, cy - y); if (w.salt[j]) { if (d < 4) salt = true; } else if (d < fresh) fresh = d; }
    if (salt) sea++; dist += fresh;
  }
}
console.log(`${n} deer died of thirst in one year. ${sea} (${Math.round(100 * sea / Math.max(1, n))}%) died right next to the sea. Fresh water was on average ${Math.round(dist / Math.max(1, n))} cells away.`);
