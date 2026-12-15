import { Sim } from '../src/sim/sim';
const s = new Sim(1, { w: 96, h: 96, capacity: 20000 }); s.step(11000);
const c = s.creatures, w = s.world; const A = ['W','G','D','F','H','R','M'];
const rows: string[] = [];
for (let i = 0; i < c.high; i++) if (c.alive[i] && c.species[i] === 1) rows.push(`id${c.id[i]} ${A[c.action[i]]} E${c.energy[i].toFixed(2)} Wt${c.water[i].toFixed(2)} pos(${c.x[i].toFixed(0)},${c.y[i].toFixed(0)}) tgt(${c.tx[i].toFixed(0)},${c.ty[i].toFixed(0)}) v${Math.hypot(c.vx[i], c.vy[i]).toFixed(2)} plant${w.plant[w.idx(Math.floor(c.x[i]), Math.floor(c.y[i]))].toFixed(2)} water${w.isWater(w.idx(Math.floor(c.x[i]), Math.floor(c.y[i]))) ? 'Y' : 'n'}`);
console.log(rows.slice(0, 14).join('\n'));
