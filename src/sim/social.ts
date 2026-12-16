/** How creatures react to each other: alarm calls, herding and escape routes. */
import { SimContext } from './context';
import { SPECIES, RABBIT, DEER, HUMAN } from './species';
import { trait, Gene } from './genetics';
import { seasonPhase } from './plants';
import { inBreedingWindow } from './species';

/** How far a warning carries, in cells of ~20 m: a rabbit's foot-thump is heard close by, a deer's snort across a meadow, a human shout further. */
const EARSHOT = [3, 10, 0, 0, 15];
/** Flight-initiation distance in cells: prey tolerate a predator that is only walking until it is this close (see Stankowich 2008 for deer). */
export const FLIGHT_DISTANCE = [5, 6.5, 0, 6, 0];

/** Warn conspecifics in earshot. They act on it next tick at the earliest, so a panic ripples outward instead of depending on slot order. */
export function raiseAlarm(ctx: SimContext, i: number, x: number, y: number, hops: number): void {
  const c = ctx.c, sp = c.species[i], r = EARSHOT[sp];
  if (!r) return;
  const n = ctx.hash.query(c.x[i], c.y[i], r, ctx.scratch2);
  for (let k = 0; k < n; k++) {
    const j = ctx.scratch2[k];
    if (j === i || !c.alive[j] || c.species[j] !== sp || c.alarmDue[j] || ctx.tick < c.alarmCool[j]) continue;
    c.alarmDue[j] = ctx.tick + 1; c.alarmX[j] = x; c.alarmY[j] = y; c.alarmHops[j] = hops;
  }
  c.alarmCool[i] = ctx.tick + 10;
}

/** True if a warning has arrived for this creature; passes it on while it still has hops left. */
export function takeAlarm(ctx: SimContext, i: number): boolean {
  const c = ctx.c;
  if (!c.alarmDue[i] || ctx.tick < c.alarmDue[i]) return false;
  c.alarmDue[i] = 0;
  if (c.alarmHops[i] > 0) raiseAlarm(ctx, i, c.alarmX[i], c.alarmY[i], c.alarmHops[i] - 1);
  else c.alarmCool[i] = ctx.tick + 10;
  return true;
}

/**
 * Where this animal's group is. Deer live in groups of related does with their young, and stags keep apart
 * except in the rut; rabbits form loose colonies. Returns null for loners and for animals already in the middle.
 */
export function herdPull(ctx: SimContext, i: number): { x: number; y: number } | null {
  const c = ctx.c, sp = c.species[i];
  if (sp !== DEER && sp !== RABBIT) return null;
  const def = SPECIES[sp], rut = inBreedingWindow(def.breeding, seasonPhase(ctx.tick));
  const stag = (j: number) => sp === DEER && c.sex[j] === 1 && c.age[j] >= def.adultAge;
  if (stag(i) && !rut) return null;
  const n = ctx.hash.query(c.x[i], c.y[i], sp === DEER ? 16 : 7, ctx.scratch2);
  let x = 0, y = 0, m = 0;
  for (let k = 0; k < n && m < 15; k++) {
    const j = ctx.scratch2[k];
    if (j === i || !c.alive[j] || c.species[j] !== sp || (stag(j) && !rut)) continue;
    x += c.x[j]; y += c.y[j]; m++;
  }
  if (m < 2) return null;
  x /= m; y /= m;
  const slack = (sp === DEER ? 5 : 3) * (1.5 - trait(c, i, Gene.Social));
  return Math.hypot(x - c.x[i], y - c.y[i]) > slack ? { x, y } : null;
}

/** Still in the hiding stage of life: lying up in grass, nest or den. Only creatures actually born in the world hide. */
export function isHidden(ctx: SimContext, i: number): boolean {
  const c = ctx.c;
  return c.parentIdA[i] !== 0 && c.age[i] < SPECIES[c.species[i]].hideFor;
}

/** A point to run for when fleeing from (fx,fy): away from the danger, bent toward thick cover. Rabbits jink. */
export function escapePoint(ctx: SimContext, i: number, fx: number, fy: number): { x: number; y: number } {
  const c = ctx.c, w = ctx.world, sp = c.species[i];
  const base = Math.atan2(c.y[i] - fy, c.x[i] - fx);
  const jink = sp === RABBIT ? ((ctx.tick + c.id[i]) & 1 ? 0.75 : -0.75) : 0;
  let best = base + jink, bs = -1;
  if (sp !== HUMAN) for (let k = -2; k <= 2; k++) {
    const a = base + jink + k * 0.42, px = c.x[i] + Math.cos(a) * 6, py = c.y[i] + Math.sin(a) * 6;
    if (!w.inBounds(Math.floor(px), Math.floor(py))) continue;
    const cell = w.idx(Math.floor(px), Math.floor(py));
    if (w.water[cell] > 0.5) continue;
    const s = w.plant[cell] + 0.3 * ctx.flora.cover[cell] - 0.04 * Math.abs(k);
    if (s > bs) { bs = s; best = a; }
  }
  return { x: c.x[i] + Math.cos(best) * 8, y: c.y[i] + Math.sin(best) * 8 };
}
