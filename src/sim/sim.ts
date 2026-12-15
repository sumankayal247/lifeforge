import { generateTerrain } from './terrain';
import { Rng } from './rng';
import { makeContext, spawnCreature, SimContext } from './context';
import { growPlants, weather, decayFields, PLANT_STRIDE, rainfall, seasonPhase, TICKS_PER_DAY } from './plants';
import { SPECIES, RABBIT, DEER, LION, FOX } from './species';
import { stepCreature } from './ai';
import { outbreakCheck, immigrationCheck, die, CAUSE_OTHER } from './lifecycle';
import { History } from './stats';
import { Command, Snapshot, SNAP_STRIDE, CreatureInfo } from './protocol';
import { Gene, GENE_N } from './genetics';
import { World } from './world';

export interface SimOptions { w?: number; h?: number; capacity?: number }

export class Sim {
  readonly seed: number; ctx: SimContext; history = new History();
  constructor(seed: number, opts: SimOptions = {}, world?: World) {
    this.seed = seed;
    const w = opts.w ?? 256, h = opts.h ?? 256;
    const wd = world ?? generateTerrain(seed, w, h);
    this.ctx = makeContext(wd, opts.capacity ?? 20000, new Rng(seed).fork(2));
    if (!world) this.populate();
  }
  get tick(): number { return this.ctx.tick; }
  get world(): World { return this.ctx.world; }
  get creatures() { return this.ctx.c; }
  get events() { return this.ctx.events; }

  /** Seed animals by habitat: herds on fertile grass, lions near herds. */
  private populate(): void {
    const ctx = this.ctx, w = ctx.world, rng = ctx.rng.fork(9);
    const land: number[] = [];
    for (let i = 0; i < w.w * w.h; i++) if (!w.isWater(i) && w.fertility[i] > 0.15 && w.moisture[i] > 0.4) land.push(i);
    if (!land.length) return;
    const place = (sp: number, n: number, herd: number) => {
      let placed = 0;
      while (placed < n) {
        const cell = land[rng.int(land.length)], cx = (cell % w.w) + 0.5, cy = Math.floor(cell / w.w) + 0.5;
        for (let k = 0; k < herd && placed < n; k++) {
          const x = cx + rng.gauss() * 2.5, y = cy + rng.gauss() * 2.5;
          if (x < 0 || y < 0 || x >= w.w || y >= w.h || w.isWater(w.idx(Math.floor(x), Math.floor(y)))) continue;
          if (spawnCreature(ctx, sp, x, y) >= 0) placed++; else return;
        }
      }
    };
    // starting densities follow real food-pyramid ratios: many small herbivores, fewer big ones,
    // about 1 fox per 90 rabbits (a fox eats ~150 rabbits a year) and 1 lion per 80 deer-sized prey (real predators need that much prey)
    const rabbits = Math.max(60, Math.floor(land.length / 14)), deer = Math.max(20, Math.floor(land.length / 60));
    place(RABBIT, rabbits, 6); place(DEER, deer, 5);
    place(FOX, Math.max(2, Math.floor(rabbits / 90)), 2);
    place(LION, Math.max(2, Math.floor(deer / 80)), 2);
  }

  step(n = 1): void {
    const ctx = this.ctx, c = ctx.c;
    for (let s = 0; s < n; s++) {
      ctx.tick++;
      ctx.warm = 0.5 - 0.5 * Math.cos(2 * Math.PI * seasonPhase(ctx.tick));
      ctx.hash.rebuild(c);
      ctx.predGrid.fill(0);
      for (let i = 0; i < c.high; i++) if (c.alive[i] && SPECIES[c.species[i]].diet === 'carnivore') ctx.predGrid[(Math.floor(c.y[i] / 8)) * ctx.predW + Math.floor(c.x[i] / 8)]++;
      if (ctx.tick % PLANT_STRIDE === 0) { growPlants(ctx.world, ctx.tick); weather(ctx.world, ctx.tick); decayFields(ctx.world, PLANT_STRIDE); }
      for (let i = 0; i < c.high; i++) if (c.alive[i]) stepCreature(ctx, i);
      if (ctx.tick % 96 === 0) outbreakCheck(ctx);
      if (ctx.tick % 48 === 0) { immigrationCheck(ctx); this.history.record(ctx.tick, ctx.pop); }
    }
  }
  populations(): number[] { return Array.from(ctx_pop(this.ctx)); }

  stateHash(): number {
    const ctx = this.ctx, c = ctx.c; let h = 2166136261 >>> 0;
    const mix = (v: number) => { h = Math.imul(h ^ (v | 0), 16777619) >>> 0; };
    mix(ctx.tick); mix(c.count);
    for (let i = 0; i < c.high; i++) if (c.alive[i]) {
      mix(c.id[i]); mix(Math.round(c.x[i] * 1000)); mix(Math.round(c.y[i] * 1000)); mix(Math.round(c.energy[i] * 1000)); mix(c.action[i]);
    }
    const p = ctx.world.plant; for (let i = 0; i < p.length; i += 7) mix(Math.round(p[i] * 10000));
    return h >>> 0;
  }

  snapshot(reuse?: Float32Array): Snapshot {
    const ctx = this.ctx, c = ctx.c; const need = c.count * SNAP_STRIDE;
    const data = reuse && reuse.length >= need ? reuse : new Float32Array(Math.max(need, 16384 * SNAP_STRIDE / 4));
    let k = 0;
    for (let i = 0; i < c.high; i++) if (c.alive[i]) {
      const sp = SPECIES[c.species[i]];
      data[k++] = c.id[i]; data[k++] = c.x[i]; data[k++] = c.y[i]; data[k++] = c.heading[i]; data[k++] = c.species[i]; data[k++] = c.action[i]; data[k++] = c.flags[i] | (c.sex[i] << 6);
      data[k++] = Math.min(1, c.age[i] / sp.maxAge);
    }
    return { tick: ctx.tick, achievedSpeed: 0, data, count: k / SNAP_STRIDE, populations: this.populations(), season: seasonPhase(ctx.tick), rain: rainfall(ctx.tick), dayFraction: (ctx.tick % TICKS_PER_DAY) / TICKS_PER_DAY };
  }

  inspect(id: number): CreatureInfo | null {
    const c = this.ctx.c; let i = -1;
    for (let k = 0; k < c.high; k++) if (c.alive[k] && c.id[k] === id) { i = k; break; }
    if (i < 0) return null;
    const genes: number[] = []; for (let g = 0; g < GENE_N; g++) genes.push((c.genes[i * GENE_N * 2 + g * 2] + c.genes[i * GENE_N * 2 + g * 2 + 1]) / 510);
    const sp = SPECIES[c.species[i]];
    return { id, species: c.species[i], sex: c.sex[i], age: c.age[i], adult: c.age[i] >= sp.adultAge, energy: c.energy[i], water: c.water[i], health: c.health[i], action: c.action[i], genes, parentIds: [c.parentIdA[i], c.parentIdB[i]], memory: this.ctx.mem.export(i), x: c.x[i], y: c.y[i], pregnant: c.gest[i] > 0, infected: (c.flags[i] & 8) !== 0 };
  }
  pick(x: number, y: number, r: number): number {
    const c = this.ctx.c; let best = -1, bd = r * r;
    for (let i = 0; i < c.high; i++) if (c.alive[i]) { const d = (c.x[i] - x) ** 2 + (c.y[i] - y) ** 2; if (d < bd) { bd = d; best = c.id[i]; } }
    return best;
  }
  applyCommand(cmd: Command): void {
    const ctx = this.ctx;
    if ((cmd.type === 'spawn' || cmd.type === 'cull') && !(Number.isInteger(cmd.species) && cmd.species >= 0 && cmd.species < SPECIES.length)) return; // ignore bad species ids
    if (cmd.type === 'spawn') cmd = { ...cmd, n: Math.max(0, Math.min(2000, Math.floor(Number.isFinite(cmd.n) ? cmd.n : 0))) };
    if (cmd.type === 'spawn') for (let k = 0; k < cmd.n; k++) spawnCreature(ctx, cmd.species, cmd.x + ctx.rng.gauss() * 1.5, cmd.y + ctx.rng.gauss() * 1.5);
    else if (cmd.type === 'cull') { const c = ctx.c; for (let i = 0; i < c.high; i++) if (c.alive[i] && c.species[i] === cmd.species) die(ctx, i, CAUSE_OTHER); }
  }
}
function ctx_pop(ctx: SimContext): Int32Array { return ctx.pop; }
void Gene;
