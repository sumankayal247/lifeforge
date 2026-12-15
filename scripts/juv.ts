import { Sim } from '../src/sim/sim';
import { SPECIES } from '../src/sim/species';
const s = new Sim(7, { w: 128, h: 128, capacity: 20000 }); const born = [new Set<number>(), new Set<number>(), new Set<number>(), new Set<number>()], matured = [new Set<number>(), new Set<number>(), new Set<number>(), new Set<number>()];
for (let q = 0; q < 540; q++) { s.step(8); const c = s.creatures; for (let i = 0; i < c.high; i++) if (c.alive[i]) { const sp = c.species[i]; if (c.age[i] < 10 && c.parentIdA[i]) born[sp].add(c.id[i]); else if (c.age[i] >= SPECIES[sp].adultAge && born[sp].has(c.id[i])) matured[sp].add(c.id[i]); } }
const c = s.creatures; const pending = [0, 0, 0, 0]; for (let i = 0; i < c.high; i++) if (c.alive[i] && born[c.species[i]].has(c.id[i]) && c.age[i] < SPECIES[c.species[i]].adultAge) pending[c.species[i]]++;
SPECIES.forEach((sp, k) => { const resolved = born[k].size - pending[k]; console.log(sp.name.padEnd(7), 'born', born[k].size, 'reached adulthood', matured[k].size, 'still young', pending[k], 'survival', resolved > 0 ? (100 * matured[k].size / resolved).toFixed(0) + '%' : 'n/a'); });
console.log('final pops', s.populations().join('/'), 'ticks', s.tick);
