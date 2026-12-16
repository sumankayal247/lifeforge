/** Do deer actually learn? Lions are held at a constant number for 4 years, then removed for 2. */
import { Sim } from '../src/sim/sim';
import { spawnCreature } from '../src/sim/context';
import { DEER, LION } from '../src/sim/species';
import { lessons } from '../src/sim/learning';
function run(seed: number, lions: number, learning: boolean) {
  const s = new Sim(seed, { w: 96, h: 96, capacity: 2500, humans: false });
  for (let sp = 0; sp < 5; sp++) s.applyCommand({ type: 'cull', species: sp });
  const ctx = s.ctx, c = ctx.c, w = ctx.world; ctx.params.learning = learning; ctx.params.diseaseOn = false;
  const place = (sp: number) => { for (let t = 0; t < 400; t++) { const x = ctx.rng.range(5, 91), y = ctx.rng.range(5, 91); if (!w.isWater(w.idx(Math.floor(x), Math.floor(y)))) return spawnCreature(ctx, sp, x, y); } return -1; };
  for (let n = 0; n < 260; n++) place(DEER);
  for (let n = 0; n < lions; n++) place(LION);
  let after6 = 0, born6 = 0;
  for (let t = 1; t <= 2880 * 6; t++) {
    const danger = t <= 2880 * 4;
    ctx.bodies.meat.fill(0); // nothing to scavenge: these lions have to hunt
    s.step(1);
    let deer = 0, have = 0;
    for (let i = 0; i < c.high; i++) if (c.alive[i]) {
      if (c.species[i] === LION) {
        if (!danger) { c.kill(i, 5); ctx.pop[LION]--; continue; }
        have++; c.age[i] = 4 * 2880; c.health[i] = 1; c.water[i] = 1; if (c.energy[i] < 0.25) c.energy[i] = 0.25; if (c.energy[i] > 0.5) c.energy[i] = 0.5;
      } else if (c.species[i] === DEER) { deer++; c.water[i] = Math.max(c.water[i], 0.6); if (deer > 400) { c.kill(i, 5); ctx.pop[DEER]--; } }
    }
    if (danger && t % 240 === 0) for (let n = have; n < lions; n++) place(LION);
    if (t === 2880 * 4) { const l = lessons(ctx, 5)[DEER]; after6 = l.wary; born6 = l.generation; }
  }
  const end = lessons(ctx, 5)[DEER];
  if (seed === 1) console.log(`   (seed 1: ${ctx.stats.attacks} strikes at deer, ${ctx.stats.kills} kills)`);
  return { after6, born6, end: end.wary, deer: end.animals };
}
const arms: [string, number, boolean][] = [['lions, learning on ', 5, true], ['lions, learning off', 5, false], ['no lions           ', 0, true]];
for (const [name, lions, on] of arms) {
  const rs = [1, 2].map(seed => run(seed, lions, on));
  const f = (k: 'after6' | 'born6' | 'end' | 'deer') => (rs.reduce((a, r) => a + r[k], 0) / rs.length);
  console.log(`${name}  wariness after 4 years with them: ${(100 * f('after6')).toFixed(0).padStart(3)}   (generation ${f('born6').toFixed(1)})   then 2 years with no lions: ${(100 * f('end')).toFixed(0).padStart(3)}   deer alive ${f('deer').toFixed(0)}`);
}
