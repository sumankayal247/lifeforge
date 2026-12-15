import { Sim } from '../src/sim/sim';
import { EventKind } from '../src/sim/events';
const s = new Sim(1, { w: 96, h: 96, capacity: 20000 }); const A = ['W','G','D','F','H','R','M'];
for (let q = 0; q < 8; q++) {
  s.step(120); const c = s.creatures; const act = [0,0,0,0,0,0,0]; let n = 0, e = 0, w = 0, att = 0;
  for (let i = 0; i < c.high; i++) if (c.alive[i] && c.species[i] === 3) { n++; act[c.action[i]]++; e += c.energy[i]; w += c.water[i]; }
  const dc: Record<string, number> = {}; for (const ev of s.events.toArray()) if (ev.kind === EventKind.Death && ev.species === 3) dc[['old','starve','thirst','pred','dis','oth'][ev.b]] = (dc[['old','starve','thirst','pred','dis','oth'][ev.b]] ?? 0) + ev.count;
  console.log('t', s.tick, 'foxes', n, 'E', (e / Math.max(1, n)).toFixed(2), 'W', (w / Math.max(1, n)).toFixed(2), act.map((v, i) => A[i] + v).join(' '), JSON.stringify(dc), 'rabbits', s.populations()[0]);
}
