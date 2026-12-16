/** Why are deer dying? Records what each deer did in the 4 days before its death. */
import { Sim } from '../src/sim/sim';
import { DEER } from '../src/sim/species';
import { ACTION_NAMES } from '../src/sim/actions';
const s = new Sim(7, { w: 256, h: 256, capacity: 8000 });
s.applyCommand({ type: 'cull', species: 0 });
const c = s.ctx.c, w = s.ctx.world, W = 96;
const hist = new Map<number, { act: number[]; plant: number; e: number[]; wt: number[]; moved: number; x: number; y: number }>();
const causes: Record<string, number> = {}; let starved = 0, grazeShare = 0, plantSum = 0, movedSum = 0, shown = 0; const acts = new Array(20).fill(0);
for (let t = 0; t < 2880 * 2; t++) {
  const before: [number, number][] = [];
  for (let i = 0; i < c.high; i++) if (c.alive[i] && c.species[i] === DEER) {
    before.push([i, c.id[i]]);
    let h = hist.get(c.id[i]);
    if (!h) { h = { act: [], plant: 0, e: [], wt: [], moved: 0, x: c.x[i], y: c.y[i] }; hist.set(c.id[i], h); }
    h.act.push(c.action[i]); h.e.push(c.energy[i]); h.wt.push(c.water[i]);
    if (h.act.length > W) { h.act.shift(); h.e.shift(); h.wt.shift(); }
    if (t % W === 0) { h.moved = Math.hypot(c.x[i] - h.x, c.y[i] - h.y); h.x = c.x[i]; h.y = c.y[i]; }
    h.plant = w.plant[w.idx(Math.floor(c.x[i]), Math.floor(c.y[i]))];
  }
  s.step(1);
  for (const [i, id] of before) if ((!c.alive[i] || c.id[i] !== id)) {
    const h = hist.get(id)!; hist.delete(id);
    const cause = ['old age', 'starved', 'thirst', 'predator', 'illness', 'other'][c.cause[i]];
    causes[cause] = (causes[cause] ?? 0) + 1;
    if (cause === 'starved') {
      starved++; plantSum += h.plant; movedSum += h.moved;
      for (const a of h.act) acts[a]++;
      grazeShare += h.act.filter(a => a === 1).length / h.act.length;
      if (shown < 4 && h.act.length === W) { shown++; console.log(`deer ${id}: ${h.act.filter((_, k) => k % 6 === 0).map(a => ACTION_NAMES[a]).join(', ')} | grass under it ${h.plant.toFixed(3)} | moved ${h.moved.toFixed(1)} cells | water ${h.wt[W - 1].toFixed(2)}`); }
    }
  }
}
console.log('causes', JSON.stringify(causes));
if (starved) console.log(`starved deer: ${(100 * grazeShare / starved).toFixed(0)}% of their last 4 days "eating"; grass under them at death ${(plantSum / starved).toFixed(3)}; average distance moved ${(movedSum / starved).toFixed(1)} cells; actions`, acts.map((n, a) => n ? `${ACTION_NAMES[a]}:${n}` : '').filter(Boolean).join(' '));
