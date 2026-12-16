/** The dead. A body lies where the animal fell, can be eaten, rots, and ends as bones. People's bodies can be buried. */
import { SimContext } from './context';
import { SPECIES, HUMAN } from './species';
import { TICKS_PER_YEAR as Y } from './plants';

export const MAX_BODIES = 1500;
/** Edible meat on an adult, in units of predator energy, by species (rabbit, deer, lion, fox, human). */
const MEAT = [0.35, 4, 3, 0.5, 0]; // a 1.5 kg rabbit is about three days of food for a fox
/** Ticks until even the bones are gone. Large bones last months to years (Behrensmeyer 1978); graves stay marked longer. */
const LASTS = [0.25 * Y, 1.2 * Y, 1.2 * Y, 0.4 * Y, 0.5 * Y];
const GRAVE_LASTS = 4 * Y;

export class Bodies {
  id = new Uint32Array(MAX_BODIES);
  species = new Uint8Array(MAX_BODIES); male = new Uint8Array(MAX_BODIES); buried = new Uint8Array(MAX_BODIES);
  x = new Float32Array(MAX_BODIES); y = new Float32Array(MAX_BODIES);
  meat = new Float32Array(MAX_BODIES); full = new Float32Array(MAX_BODIES); age = new Uint32Array(MAX_BODIES);
  /** creature id of whoever this was */ who = new Uint32Array(MAX_BODIES);
  /** [0] next body id, [1] slots in use (high-water mark) */ meta = new Uint32Array([1, 0]);
}
export const BODY_FIELDS = ['id', 'species', 'male', 'buried', 'x', 'y', 'meat', 'full', 'age', 'who', 'meta'] as const;

/** Lay down the body of creature i. When every slot is taken, the oldest unburied remains make way. */
export function addBody(ctx: SimContext, i: number): number {
  const b = ctx.bodies, c = ctx.c, sp = c.species[i];
  let s = -1;
  for (let k = 0; k < b.meta[1]; k++) if (!b.id[k]) { s = k; break; }
  if (s < 0 && b.meta[1] < MAX_BODIES) s = b.meta[1]++;
  if (s < 0) { let worst = -1; for (let k = 0; k < MAX_BODIES; k++) if (!b.buried[k] && b.species[k] !== HUMAN && (worst < 0 || b.age[k] > b.age[worst])) worst = k; if (worst < 0) return -1; s = worst; }
  const grown = 0.35 + 0.65 * Math.min(1, c.age[i] / SPECIES[sp].adultAge);
  b.id[s] = b.meta[0]++; b.species[s] = sp; b.male[s] = c.sex[i]; b.buried[s] = 0;
  b.x[s] = c.x[i]; b.y[s] = c.y[i]; b.full[s] = MEAT[sp] * grown; b.meat[s] = b.full[s]; b.age[s] = 0; b.who[s] = c.id[i];
  return s;
}

/** Nearest body within r of (x,y) that passes the test, or -1. */
export function nearestBody(ctx: SimContext, x: number, y: number, r: number, ok: (slot: number) => boolean): number {
  const b = ctx.bodies; let best = -1, bd = r * r;
  for (let k = 0; k < b.meta[1]; k++) {
    if (!b.id[k]) continue;
    const d = (b.x[k] - x) ** 2 + (b.y[k] - y) ** 2;
    if (d <= bd && ok(k)) { bd = d; best = k; }
  }
  return best;
}

export function bodyOf(ctx: SimContext, slot: number, id: number): number {
  return slot >= 0 && id !== 0 && ctx.bodies.id[slot] === id ? slot : -1;
}

/** Rot and weathering, called every dt ticks. */
export function ageBodies(ctx: SimContext, dt: number): void {
  const b = ctx.bodies, rot = Math.pow(0.93, dt / 24);
  for (let k = 0; k < b.meta[1]; k++) {
    if (!b.id[k]) continue;
    b.age[k] += dt; b.meat[k] *= rot;
    if (b.age[k] > (b.buried[k] ? GRAVE_LASTS : LASTS[b.species[k]])) { b.id[k] = 0; b.meat[k] = 0; b.buried[k] = 0; }
  }
}
