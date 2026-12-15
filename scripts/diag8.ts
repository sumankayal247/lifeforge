import { Sim } from '../src/sim/sim';
import { EventKind } from '../src/sim/events';
import { SPECIES, FOX } from '../src/sim/species';
const s = new Sim(7, { w: 256, h: 256, capacity: 20000 }); const A = ['Wander','Graze','Drink','Flee','Hunt','Rest','Mate'];
for (let q = 0; q < 14; q++) {
  s.step(720); const c = s.creatures; const act = [0,0,0,0,0,0,0]; let n = 0, e = 0, w = 0, adult = 0, F = 0, M = 0, preg = 0, older = 0, minD = 1e9;
  const foxes: number[] = []; for (let i = 0; i < c.high; i++) if (c.alive[i] && c.species[i] === FOX) { foxes.push(i); n++; act[c.action[i]]++; e += c.energy[i]; w += c.water[i]; if (c.age[i] >= SPECIES[FOX].adultAge) { adult++; if (c.sex[i] === 0) F++; else M++; } if (c.gest[i] > 0) preg++; }
  const kills = s.events.toArray().filter(ev => ev.kind === EventKind.Death && ev.species === 0 && ev.b === 3 && ev.tick > s.tick - 720).reduce((a, ev) => a + ev.count, 0);
  const births = s.events.toArray().filter(ev => ev.kind === EventKind.Birth && ev.species === FOX && ev.tick > s.tick - 720).reduce((a, ev) => a + ev.count, 0);
  console.log('t', s.tick, 'phase', ((s.tick % 2880) / 2880).toFixed(2), 'foxes', n, 'adultF/M', F + '/' + M, 'preg', preg, 'E', (e / Math.max(1, n)).toFixed(2), 'W', (w / Math.max(1, n)).toFixed(2), act.map((v, i) => A[i][0] + v).join(' '), 'rabbits', s.populations()[0], 'rabbitPredKills', kills, 'foxBirths', births);
}
