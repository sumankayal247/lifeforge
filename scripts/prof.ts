import { Sim } from '../src/sim/sim';
import { growPlants, weather, decayFields } from '../src/sim/plants';
import { stepCreature } from '../src/sim/ai';
const s = new Sim(7, { w: 256, h: 256, capacity: 20000 }); s.step(3000);
const ctx = s.ctx, c = ctx.c; console.log('creatures', c.count);
let tH = 0, tP = 0, tC = 0; const N = 400;
for (let k = 0; k < N; k++) {
  ctx.tick++; ctx.warm = 0.5; let t = performance.now(); ctx.hash.rebuild(c); tH += performance.now() - t;
  if (ctx.tick % 8 === 0) { t = performance.now(); growPlants(ctx.world, ctx.tick); weather(ctx.world, ctx.tick); decayFields(ctx.world, 8); tP += performance.now() - t; }
  t = performance.now(); for (let i = 0; i < c.high; i++) if (c.alive[i]) stepCreature(ctx, i); tC += performance.now() - t;
}
console.log('per tick ms: hash', (tH / N).toFixed(3), 'plants(amortised)', (tP / N).toFixed(3), 'creatures', (tC / N).toFixed(3), 'total', ((tH + tP + tC) / N).toFixed(3), '=> ticks/s', Math.round(1000 / ((tH + tP + tC) / N)));
