import { Sim } from '../src/sim/sim';
const s = new Sim(1, { w: 64, h: 64, capacity: 8000 });
s.step(500);
const c = s.creatures, w = s.world;
for (const sp of [0, 1]) {
  const act = [0,0,0,0,0,0,0]; let n = 0, plant = 0, mv = 0, hungry = 0, noPatch = 0;
  for (let i = 0; i < c.high; i++) if (c.alive[i] && c.species[i] === sp) { n++; act[c.action[i]]++; plant += w.plant[w.idx(Math.floor(c.x[i]), Math.floor(c.y[i]))]; mv += Math.hypot(c.vx[i], c.vy[i]); if (c.energy[i] < 0.4) hungry++; }
  console.log('species', sp, 'n', n, 'actions W/G/D/F/H/R/M', act.join('/'), 'plant@cell', (plant / n).toFixed(3), 'speed', (mv / n).toFixed(3), 'hungry', hungry);
}
let land = 0, rich = 0; for (let i = 0; i < w.w * w.h; i++) if (!w.isWater(i)) { land++; if (w.plant[i] > 0.1) rich++; }
console.log('land', land, 'cells plant>0.1:', rich, 'mean plant', (w.plant.reduce((a,b)=>a+b,0)/land).toFixed(3), 'mean K', (() => { let k=0; for (let i=0;i<w.w*w.h;i++) if(!w.isWater(i)) k+= w.fertility[i]*(0.4+0.6*w.moisture[i]); return (k/land).toFixed(3); })());
