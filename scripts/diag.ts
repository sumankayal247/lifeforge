import { Sim } from '../src/sim/sim';
import { EventKind } from '../src/sim/events';
const s = new Sim(1, { w: 64, h: 64, capacity: 8000 }); s.step(3600);
console.log('start pops', s.populations().join('/'), 'land', Array.from(s.world.water).filter(v => v < 0.5).length);
const causes: Record<string, number> = {};
for (let k = 0; k < 12; k++) {
  s.step(240); const b0 = s.ctx.stats.births;
  const ev = s.events.toArray().filter(e => e.kind === EventKind.Death && e.tick > s.tick - 240);
  const c: Record<string, number> = {}; for (const e of ev) c[`${e.species}:${['old','starve','thirst','pred','dis','oth'][e.b]}`] = (c[`${e.species}:${['old','starve','thirst','pred','dis','oth'][e.b]}`] ?? 0) + e.count;
  const cr = s.creatures; let en = [0,0,0], n = [0,0,0], wa = [0,0,0]; for (let i = 0; i < cr.high; i++) if (cr.alive[i]) { en[cr.species[i]] += cr.energy[i]; wa[cr.species[i]] += cr.water[i]; n[cr.species[i]]++; }
  console.log("t", s.tick, "births", s.ctx.stats.births, s.populations().join('/'), JSON.stringify(c), 'avgE', en.map((v, i) => (v / Math.max(1, n[i])).toFixed(2)).join('/'), 'avgW', wa.map((v, i) => (v / Math.max(1, n[i])).toFixed(2)).join('/'));
}
