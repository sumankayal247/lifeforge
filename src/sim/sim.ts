import { generateTerrain } from './terrain';
import { Rng } from './rng';
import { makeContext, spawnCreature, SimContext } from './context';
import { growPlants, weather, decayFields, PLANT_STRIDE, rainfall, seasonPhase, TICKS_PER_DAY } from './plants';
import { SPECIES, RABBIT, DEER, LION, FOX, HUMAN } from './species';
import { syncCarried, newcomerTick } from './humans';
import { initForage, growForage, foundBand, stepHuman, campTick, campOf, partnerOf, MAX_CAMPS, REASONS } from './humans';
import { nameOf } from './names';
import { ageBodies } from './bodies';
import { wetness } from './environment';
import { visitTick } from './visitors';
import { initFlora, floraTick } from './flora';
import { woodTick } from './wood';
import { stepCreature } from './ai';
import { outbreakCheck, immigrationCheck, die, CAUSE_OTHER } from './lifecycle';
import { History } from './stats';
import { Command, Snapshot, SNAP_STRIDE, CreatureInfo } from './protocol';
import { Gene, GENE_N } from './genetics';
import { World } from './world';

export interface SimOptions { w?: number; h?: number; capacity?: number; humans?: boolean }

export class Sim {
  readonly seed: number; ctx: SimContext; history = new History();
  constructor(seed: number, opts: SimOptions = {}, world?: World) {
    this.seed = seed;
    const w = opts.w ?? 256, h = opts.h ?? 256;
    const wd = world ?? generateTerrain(seed, w, h);
    this.ctx = makeContext(wd, opts.capacity ?? 20000, new Rng(seed).fork(2));
    this.ctx.seed = seed;
    if (!world) {
      initForage(wd, seed);
      initFlora(this.ctx.flora, wd, seed);
      this.populate();
      if (opts.humans ?? w >= 128) { this.ctx.hash.rebuild(this.ctx.c); foundBand(this.ctx, new Rng(seed).fork(77)); }
    }
  }
  get tick(): number { return this.ctx.tick; }
  get world(): World { return this.ctx.world; }
  get creatures() { return this.ctx.c; }
  get events() { return this.ctx.events; }

  /** Seed animals by habitat: herds on fertile grass, lions near herds. */
  populate(): void {
    const ctx = this.ctx, w = ctx.world, rng = ctx.rng.fork(9);
    const land: number[] = [];
    for (let i = 0; i < w.w * w.h; i++) if (!w.isWater(i) && w.fertility[i] > 0.15 && w.moisture[i] > 0.4 && w.freshDist[i] < 65535) land.push(i);
    if (!land.length) return;
    const place = (sp: number, n: number, herd: number) => {
      let placed = 0;
      while (placed < n) {
        const cell = land[rng.int(land.length)], cx = (cell % w.w) + 0.5, cy = Math.floor(cell / w.w) + 0.5;
        for (let k = 0; k < herd && placed < n; k++) {
          const x = cx + rng.gauss() * 2.5, y = cy + rng.gauss() * 2.5;
          if (x < 0 || y < 0 || x >= w.w || y >= w.h || w.isWater(w.idx(Math.floor(x), Math.floor(y))) || w.freshDist[w.idx(Math.floor(x), Math.floor(y))] === 65535) continue;
          if (spawnCreature(ctx, sp, x, y) >= 0) placed++; else return;
        }
      }
    };
    // starting densities follow real food-pyramid ratios: many small herbivores, fewer big ones,
    // about 1 fox per 90 rabbits (a fox eats ~150 rabbits a year) and 1 lion per 80 deer-sized prey (real predators need that much prey)
    const rabbits = Math.max(60, Math.floor(land.length / 14)), deer = Math.max(20, Math.floor(land.length / 60));
    place(RABBIT, rabbits, 6); place(DEER, deer, 5);
    place(FOX, Math.max(2, Math.floor(rabbits / 90)), 2);
    // no resident lions: they walk in from outside (see visitors.ts)
  }

  step(n = 1): void {
    const ctx = this.ctx, c = ctx.c;
    for (let s = 0; s < n; s++) {
      ctx.tick++;
      ctx.warm = 0.5 - 0.5 * Math.cos(2 * Math.PI * seasonPhase(ctx.tick));
      ctx.hash.rebuild(c);
      ctx.predGrid.fill(0);
      for (let i = 0; i < c.high; i++) if (c.alive[i] && SPECIES[c.species[i]].hunts.length > 0) ctx.predGrid[(Math.floor(c.y[i] / 8)) * ctx.predW + Math.floor(c.x[i] / 8)]++;
      if (ctx.tick % PLANT_STRIDE === 0) { growPlants(ctx.world, ctx.tick, PLANT_STRIDE, wetness(ctx.seed, ctx.tick)); weather(ctx.world, ctx.tick); decayFields(ctx.world, PLANT_STRIDE); }
      if (ctx.tick % (PLANT_STRIDE * 3) === 0) growForage(ctx.world, ctx.tick, PLANT_STRIDE * 3, wetness(ctx.seed, ctx.tick));
      if (ctx.tick % 120 === 0) campTick(ctx);
      if (ctx.tick % 24 === 0) { ageBodies(ctx, 24); floraTick(ctx); woodTick(ctx); }
      for (let i = 0; i < c.high; i++) if (c.alive[i]) { if (c.species[i] === HUMAN) stepHuman(ctx, i); else stepCreature(ctx, i); }
      syncCarried(ctx);
      visitTick(ctx);
      if (ctx.tick % 240 === 0) newcomerTick(ctx);
      if (ctx.tick % 96 === 0) outbreakCheck(ctx);
      if (ctx.tick % 48 === 0) { immigrationCheck(ctx); this.history.record(ctx.tick, ctx.pop); }
    }
  }
  populations(): number[] { return Array.from(ctx_pop(this.ctx)); }

  stateHash(): number {
    const ctx = this.ctx, c = ctx.c; let h = 2166136261 >>> 0;
    const mix = (v: number) => { h = Math.imul(h ^ (v | 0), 16777619) >>> 0; };
    mix(ctx.tick); mix(c.count); mix(ctx.nextVisit);
    for (let i = 0; i < c.high; i++) if (c.alive[i]) {
      mix(c.id[i]); mix(Math.round(c.x[i] * 1000)); mix(Math.round(c.y[i] * 1000)); mix(Math.round(c.energy[i] * 1000)); mix(c.action[i]); mix(Math.round(c.stamina[i] * 1000)); mix(c.pause[i]); mix(c.alarmDue[i]); mix(c.bodyId[i]); mix(c.anchorAt[i]); mix(c.leaveAt[i]); mix(Math.round(c.wary[i] * 1000)); mix(Math.round(c.coverLove[i] * 1000)); mix(Math.round(c.fat[i] * 1000)); mix(Math.round(c.homeX[i] * 10));
    }
    const p = ctx.world.plant; for (let i = 0; i < p.length; i += 7) mix(Math.round(p[i] * 10000));
    const hu = ctx.humans;
    for (let i = 0; i < c.high; i++) if (c.alive[i] && c.species[i] === HUMAN) { mix(hu.partnerId[i]); mix(hu.campId[i]); mix(Math.round(hu.carry[i] * 1000)); for (let q = 0; q < 6; q++) mix(hu.kin[i * 6 + q]); for (let q = 0; q < 5; q++) mix(hu.traits[i * 5 + q]); }
    for (let s = 0; s < MAX_CAMPS; s++) if (ctx.camps.id[s]) { mix(ctx.camps.id[s]); mix(Math.round(ctx.camps.x[s] * 100)); mix(Math.round(ctx.camps.store[s] * 1000)); mix(Math.round(ctx.camps.hut[s] * 1000)); mix(Math.round(ctx.camps.wood[s] * 1000)); mix(Math.round(ctx.camps.poles[s] * 1000)); }
    const fl = ctx.flora; mix(fl.meta[0]); mix(fl.meta[2]);
    for (let s = 0; s < fl.meta[1]; s++) if (fl.id[s]) { mix(fl.id[s]); mix(fl.cell[s]); mix(fl.kind[s] + 4 * fl.dead[s] + 8 * fl.sick[s]); mix(Math.round(fl.size[s] * 1000)); mix(Math.round(fl.fruit[s] * 1000)); }
    const f = ctx.world.forage; for (let i = 0; i < f.length; i += 11) mix(Math.round(f[i] * 10000));
    return h >>> 0;
  }

  /** every tree and shrub, packed for drawing: x, y, kind (+4 if dead, +8 if sick), size, fruit */
  floraView(): Float32Array {
    const f = this.ctx.flora, w = this.ctx.world.w, out = new Float32Array(f.meta[1] * 5);
    let k = 0;
    for (let s = 0; s < f.meta[1]; s++) if (f.id[s]) { out[k++] = f.cell[s] % w; out[k++] = (f.cell[s] / w) | 0; out[k++] = f.kind[s] + 4 * f.dead[s] + (f.sick[s] ? 8 : 0); out[k++] = f.size[s]; out[k++] = f.fruit[s]; }
    return out.subarray(0, k);
  }
  snapshot(reuse?: Float32Array): Snapshot {
    const ctx = this.ctx, c = ctx.c; const need = c.count * SNAP_STRIDE;
    const data = reuse && reuse.length >= need ? reuse : new Float32Array(Math.max(need, 16384 * SNAP_STRIDE / 4));
    let k = 0;
    for (let i = 0; i < c.high; i++) if (c.alive[i]) {
      const sp = SPECIES[c.species[i]];
      data[k++] = c.id[i]; data[k++] = c.x[i]; data[k++] = c.y[i]; data[k++] = c.heading[i]; data[k++] = c.species[i]; data[k++] = c.action[i]; data[k++] = c.flags[i] | (c.sex[i] << 6) | (c.species[i] === HUMAN ? (ctx.humans.carry[i] > 0.05 ? 128 : 0) + (ctx.humans.wood[i] + ctx.humans.poles[i] > 0.3 ? 256 : 0) : 0);
      data[k++] = Math.min(1, c.age[i] / sp.maxAge);
    }
    const camps: number[] = [], kc = ctx.camps;
    for (let s = 0; s < MAX_CAMPS; s++) if (kc.id[s]) camps.push(kc.x[s], kc.y[s], kc.hut[s], kc.residents[s], kc.garden[s], kc.wood[s]);
    const bodies: number[] = [], bs = ctx.bodies;
    for (let s = 0; s < bs.meta[1]; s++) if (bs.id[s]) bodies.push(bs.x[s], bs.y[s], bs.species[s], bs.full[s] > 0 ? bs.meat[s] / bs.full[s] : 0, bs.age[s], bs.buried[s]);
    return { tick: ctx.tick, achievedSpeed: 0, data, camps, bodies, count: k / SNAP_STRIDE, populations: this.populations(), season: seasonPhase(ctx.tick), rain: Math.max(0, (wetness(ctx.seed, ctx.tick) - 0.45) * 1.9), dayFraction: (ctx.tick % TICKS_PER_DAY) / TICKS_PER_DAY };
  }

  inspect(id: number): CreatureInfo | null {
    const c = this.ctx.c; let i = -1;
    for (let k = 0; k < c.high; k++) if (c.alive[k] && c.id[k] === id) { i = k; break; }
    if (i < 0) return null;
    const genes: number[] = []; for (let g = 0; g < GENE_N; g++) genes.push((c.genes[i * GENE_N * 2 + g * 2] + c.genes[i * GENE_N * 2 + g * 2 + 1]) / 510);
    const sp = SPECIES[c.species[i]];
    let person: CreatureInfo['person'];
    if (c.species[i] === HUMAN) {
      const hu = this.ctx.humans, camp = campOf(this.ctx, i), pt = partnerOf(this.ctx, i);
      let children = 0;
      for (let j = 0; j < c.high; j++) if (c.alive[j] && c.species[j] === HUMAN && (hu.kin[j * 6] === id || hu.kin[j * 6 + 1] === id)) children++;
      person = { name: nameOf(id, c.sex[i]), partner: pt >= 0 ? nameOf(c.id[pt], c.sex[pt]) : null, children, why: REASONS[hu.reason[i]],
        traits: Array.from(hu.traits.subarray(i * 5, i * 5 + 5), v => v / 255),
        camp: camp >= 0 ? { people: this.ctx.camps.residents[camp], food: this.ctx.camps.store[camp], wood: this.ctx.camps.wood[camp] } : null };
    }
    return { id, person, wary: c.wary[i], cover: c.coverLove[i], generation: c.gen[i], species: c.species[i], sex: c.sex[i], age: c.age[i], adult: c.age[i] >= sp.adultAge, energy: c.energy[i], water: c.water[i], health: c.health[i], action: c.action[i], genes, parentIds: [c.parentIdA[i], c.parentIdB[i]], memory: this.ctx.mem.export(i), x: c.x[i], y: c.y[i], pregnant: c.gest[i] > 0, infected: (c.flags[i] & 8) !== 0 };
  }
  pick(x: number, y: number, r: number): number {
    const c = this.ctx.c; let best = -1, bd = r * r;
    for (let i = 0; i < c.high; i++) if (c.alive[i]) { const d = (c.x[i] - x) ** 2 + (c.y[i] - y) ** 2; if (d < bd) { bd = d; best = c.id[i]; } }
    return best;
  }
  applyCommand(cmd: Command): void {
    const ctx = this.ctx;
    if (cmd.type === 'band') { ctx.hash.rebuild(ctx.c); foundBand(ctx, ctx.rng.fork(ctx.tick)); return; }
    if ((cmd.type === 'spawn' || cmd.type === 'cull') && !(Number.isInteger(cmd.species) && cmd.species >= 0 && cmd.species < SPECIES.length)) return; // ignore bad species ids
    if (cmd.type === 'spawn') cmd = { ...cmd, n: Math.max(0, Math.min(2000, Math.floor(Number.isFinite(cmd.n) ? cmd.n : 0))) };
    if (cmd.type === 'spawn' && cmd.species === HUMAN) return; // people arrive as a band, with their families and camp
    if (cmd.type === 'spawn') for (let k = 0; k < cmd.n; k++) { const i = spawnCreature(ctx, cmd.species, cmd.x + ctx.rng.gauss() * 1.5, cmd.y + ctx.rng.gauss() * 1.5); if (i >= 0 && cmd.species === LION) ctx.c.leaveAt[i] = ctx.tick + 24 * 20; }
    else if (cmd.type === 'cull') { const c = ctx.c; for (let i = 0; i < c.high; i++) if (c.alive[i] && c.species[i] === cmd.species) die(ctx, i, CAUSE_OTHER); }
  }
}
function ctx_pop(ctx: SimContext): Int32Array { return ctx.pop; }
void Gene;
