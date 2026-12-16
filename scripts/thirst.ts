import { Sim } from '../src/sim/sim';
import { HUMAN } from '../src/sim/species';
import { campOf, REASONS } from '../src/sim/humans';
const s = new Sim(7, { w: 256, h: 256, capacity: 6000 });
s.applyCommand({ type: 'cull', species: 0 });
const ctx = s.ctx, c = ctx.c, last = new Map<number, string>(); let shown = 0, n = 0;
const k = ctx.camps; for (let j = 0; j < 160; j++) if (k.id[j]) console.log('camp', k.x[j].toFixed(0), k.y[j].toFixed(0), 'waterhole', k.wx[j], k.wy[j]);
while (s.tick < 8 * 2880 && shown < 9) {
  const before = new Map<number, string>();
  for (let i = 0; i < c.high; i++) if (c.alive[i] && c.species[i] === HUMAN && c.water[i] < 0.02) {
    const cp = campOf(ctx, i);
    before.set(i, `age ${(c.age[i] / 2880).toFixed(1)} ${REASONS[ctx.humans.reason[i]]} act${c.action[i]} pos ${c.x[i].toFixed(1)},${c.y[i].toFixed(1)} tgt ${c.tx[i].toFixed(1)},${c.ty[i].toFixed(1)} v${Math.hypot(c.vx[i], c.vy[i]).toFixed(2)} hole ${cp >= 0 ? k.wx[cp] + ',' + k.wy[cp] : 'none'} E${c.energy[i].toFixed(2)}`);
  }
  s.step(1);
  for (const [i, d] of before) if (!c.alive[i] && c.cause[i] === 2) { n++; if (n % 3 === 1) { console.log('t' + s.tick, d); shown++; } }
}
