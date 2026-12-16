import { Creatures } from './creatures';
import { World } from './world';
import { SpatialHash } from './spatial';
import { Rng } from './rng';
import { Memory } from './memory';
import { AncestryLog, randomGenome } from './genetics';
import { EventLog } from './events';
import { SPECIES, RABBIT } from './species';
import { Humans, Camps } from './humans';
import { Bodies } from './bodies';
import { Flora } from './flora';

export interface SimContext {
  world: World; c: Creatures; hash: SpatialHash; rng: Rng; tick: number;
  mem: Memory; anc: AncestryLog; events: EventLog; humans: Humans; camps: Camps; bodies: Bodies; flora: Flora;
  scratch: Int32Array;
  /** second query buffer, for checks made while a caller is still reading `scratch` */ scratch2: Int32Array;
  /** 0 winter .. 1 midsummer, updated once per tick */ warm: number;
  /** world seed, for weather */ seed: number;
  /** tick the next lions walk in; 0 while some are here or none is scheduled yet */ nextVisit: number;
  /** coarse grid (8-cell blocks) counting predators, rebuilt every tick: cheap 'is any predator near?' test */ predGrid: Uint16Array; predW: number;
  /** live population per species */ pop: Int32Array;
  everLived: Uint8Array;
  /** tick of last extinction per species, -1 if alive */ extinctAt: Int32Array;
  starveCount: Int32Array; starveWindow: Int32Array;
  stats: { decisions: number; births: number; deaths: number; attacks: number; kills: number };
  params: { mutation: number; transmissibility: number; diseaseOn: boolean; immigrationDelay: number; /** off by default: extinction is final unless the user intervenes (God mode) */ autoImmigration: boolean; learning: boolean };
}
export function makeContext(world: World, capacity: number, rng: Rng): SimContext {
  return {
    world, c: new Creatures(capacity), hash: new SpatialHash(world.w, world.h, 8), rng, tick: 0,
    mem: new Memory(capacity, 4), anc: new AncestryLog(1 << 16), events: new EventLog(50000), humans: new Humans(capacity), camps: new Camps(), bodies: new Bodies(), flora: new Flora(world.w * world.h),
    scratch: new Int32Array(4096), scratch2: new Int32Array(512), warm: 0.5, seed: 0, nextVisit: 24 * 5, predGrid: new Uint16Array(Math.ceil(world.w / 8) * Math.ceil(world.h / 8)), predW: Math.ceil(world.w / 8), pop: new Int32Array(SPECIES.length), everLived: new Uint8Array(SPECIES.length), extinctAt: new Int32Array(SPECIES.length).fill(-1), starveCount: new Int32Array(SPECIES.length), starveWindow: new Int32Array(SPECIES.length),
    stats: { decisions: 0, births: 0, deaths: 0, attacks: 0, kills: 0 }, params: { mutation: 0.06, transmissibility: 0.012, diseaseOn: true, immigrationDelay: 4320, autoImmigration: false, learning: true },
  };
}
/** Spawn with a random genome and a fresh memory; keeps population counters honest. */
export function spawnCreature(ctx: SimContext, species: number, x: number, y: number, adult = true): number {
  const c = ctx.c;
  // a rabbit boom must not use up every slot and silently block other species' births
  if (species === RABBIT && ctx.pop[RABBIT] >= c.capacity - Math.min(2500, Math.floor(c.capacity * 0.12))) return -1;
  const i = c.spawn(species, ctx.world.clampX(x), ctx.world.clampY(y));
  if (i < 0) return -1;
  randomGenome(c, i, ctx.rng); ctx.mem.clear(i);
  c.sex[i] = ctx.rng.next() < 0.5 ? 0 : 1;
  c.heading[i] = ctx.rng.next() * Math.PI * 2;
  c.nextDecide[i] = ctx.tick + (c.id[i] % 8);
  if (adult) c.age[i] = SPECIES[species].adultAge * (1 + ctx.rng.next());
  ctx.pop[species]++; ctx.everLived[species] = 1; ctx.extinctAt[species] = -1;
  return i;
}
