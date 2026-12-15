import { Sim } from '../src/sim/sim';
import { kinship } from '../src/sim/genetics';
import { SPECIES } from '../src/sim/species';
const s = new Sim(1, { w: 64, h: 64, capacity: 8000 }); s.step(5000);
const c = s.creatures; const F: number[] = [], M: number[] = [];
for (let i = 0; i < c.high; i++) if (c.alive[i] && c.species[i] === 0 && c.age[i] >= SPECIES[0].adultAge) (c.sex[i] === 0 ? F : M).push(i);
let ok = 0, pairs = 0; for (const f of F) for (const m of M) { pairs++; if (kinship(c, f, m, s.ctx.anc) < 0.25) ok++; }
console.log('adult F', F.length, 'M', M.length, 'eligible pairs', ok, '/', pairs, 'juv', Array.from({length:c.high},(_, i)=>i).filter(i=>c.alive[i]&&c.species[i]===0&&c.age[i]<SPECIES[0].adultAge).length);
const act=[0,0,0,0,0,0,0]; for (const i of [...F,...M]) act[c.action[i]]++; console.log('adult actions', act.join('/'), 'energy', [...F,...M].map(i=>c.energy[i].toFixed(1)).join(' ').slice(0,200));
console.log('gest', F.map(i=>c.gest[i]).join(','));
