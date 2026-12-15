import { Sim } from '../src/sim/sim';
import { EventKind } from '../src/sim/events';
const s = new Sim(1, { w: 96, h: 96, capacity: 20000 });
for (let q = 0; q < 22; q++) {
  s.step(720); const w = s.world; let f = 0, so = 0, pl = 0, land = 0;
  for (let i = 0; i < w.w * w.h; i++) if (!w.isWater(i)) { f += w.fertility[i]; so += w.soil[i]; pl += w.plant[i]; land++; }
  const c: Record<string, number> = {}; for (const e of s.events.toArray()) if (e.kind === EventKind.Death && e.tick > s.tick - 720) { const k = `${e.species}:${['old','starve','thirst','pred','dis','oth'][e.b]}`; c[k] = (c[k] ?? 0) + e.count; }
  console.log('t', s.tick, s.populations().join('/'), 'fert/soil', (f / so).toFixed(2), 'plant/land', (pl / land).toFixed(3), JSON.stringify(c));
}
