/**
 * Lions are visitors. A pride's range (50-200 km2) is far bigger than this map (~26 km2), so groups walk in from
 * outside, hunt for a while and walk out again, and there are spells with none at all.
 */
import { SimContext, spawnCreature } from './context';
import { LION } from './species';
import { Action } from './actions';
import { EventKind } from './events';
import { wetness } from './environment';
import { FLAG_DISPERSED } from './creatures';
import { travel } from './behaviors';
import { metabolize } from './lifecycle';
import { TICKS_PER_YEAR as Y } from './plants';

interface Kind { share: number; adults: [number, number]; male: boolean; cubs: [number, number]; days: [number, number] }
/** Who turns up, how many, and how many days they stay. */
const GROUPS: Kind[] = [
  { share: 0.30, adults: [1, 1], male: true, cubs: [0, 0], days: [6, 12] },   // a lone male
  { share: 0.25, adults: [2, 3], male: true, cubs: [0, 0], days: [10, 20] },  // a coalition of brothers
  { share: 0.28, adults: [2, 5], male: false, cubs: [0, 0], days: [15, 30] }, // lionesses
  { share: 0.12, adults: [2, 3], male: false, cubs: [2, 4], days: [12, 25] }, // lionesses with cubs old enough to walk
  { share: 0.05, adults: [1, 1], male: false, cubs: [0, 0], days: [6, 12] },  // a lone female
];

/** A group walks in from a random stretch of the map's edge. Returns how many came. */
export function lionsArrive(ctx: SimContext): number {
  const rng = ctx.rng, w = ctx.world, c = ctx.c;
  let roll = rng.next(), g = GROUPS[GROUPS.length - 1];
  for (const k of GROUPS) { if (roll < k.share) { g = k; break; } roll -= k.share; }
  let ex = -1, ey = -1;
  for (let tries = 0; tries < 400 && ex < 0; tries++) {
    const side = rng.int(4), t = rng.next(), inset = 3 + rng.next() * (tries < 250 ? 8 : 20);
    const x = side === 0 ? inset : side === 1 ? w.w - 1 - inset : t * (w.w - 1), y = side === 2 ? inset : side === 3 ? w.h - 1 - inset : t * (w.h - 1);
    const cell = w.idx(Math.floor(x), Math.floor(y));
    if (w.water[cell] < 0.5) { ex = x; ey = y; }
  }
  if (ex < 0) return 0;
  const leave = ctx.tick + 24 * (g.days[0] + rng.int(g.days[1] - g.days[0] + 1));
  let n = 0, mother = 0;
  const bring = (male: boolean, age: number) => {
    let x = ex, y = ey;
    for (let t = 0; t < 8; t++) { const px = w.clampX(ex + rng.gauss() * 2), py = w.clampY(ey + rng.gauss() * 2); if (w.water[w.idx(Math.floor(px), Math.floor(py))] < 0.5) { x = px; y = py; break; } }
    const i = spawnCreature(ctx, LION, x, y);
    if (i < 0) return -1;
    c.sex[i] = male ? 1 : 0; c.age[i] = age; c.leaveAt[i] = leave; c.flags[i] |= FLAG_DISPERSED; c.homeX[i] = -1; c.homeY[i] = -1; c.energy[i] = 0.55; c.water[i] = 0.9;
    n++; return i;
  };
  const adults = g.adults[0] + rng.int(g.adults[1] - g.adults[0] + 1);
  for (let k = 0; k < adults; k++) { const i = bring(g.male, (3.5 + rng.next() * 6) * Y); if (i >= 0 && !g.male && !mother) mother = c.id[i]; }
  const cubs = g.cubs[1] ? g.cubs[0] + rng.int(g.cubs[1] - g.cubs[0] + 1) : 0;
  for (let k = 0; k < cubs; k++) { const i = bring(rng.next() < 0.5, (0.5 + rng.next()) * Y); if (i >= 0) c.parentIdA[i] = mother; }
  if (n) ctx.events.push(ctx.tick, EventKind.Migration, LION, n, 0, ex, ey);
  return n;
}

/** Days until the next group turns up: sooner when it is dry and the game gathers at water, now and then much longer. */
function scheduleNext(ctx: SimContext): void {
  const median = wetness(ctx.seed, ctx.tick) < 0.45 ? 20 : 38;
  const days = Math.min(95, Math.max(6, median * Math.exp(ctx.rng.gauss() * 0.55)));
  ctx.nextVisit = ctx.tick + Math.round(days * 24);
}

/** Call once per tick, after everyone has moved. */
export function visitTick(ctx: SimContext): void {
  if (ctx.pop[LION] > 0) { ctx.nextVisit = 0; return; }
  if (!ctx.nextVisit) { scheduleNext(ctx); return; }
  if (ctx.tick >= ctx.nextVisit) { if (lionsArrive(ctx)) ctx.nextVisit = 0; else scheduleNext(ctx); }
}

/**
 * Handles a lion whose visit is over (or who is going hungry here). Returns true if it took care of this lion's hour:
 * it walks for the nearest edge of the map and, once there, is simply gone.
 */
export function leaving(ctx: SimContext, i: number): boolean {
  const c = ctx.c, w = ctx.world;
  if (c.species[i] !== LION || !c.leaveAt[i]) return false;
  if (c.energy[i] < 0.1 && c.leaveAt[i] > ctx.tick) c.leaveAt[i] = ctx.tick; // nothing to eat here: move on early
  if (ctx.tick < c.leaveAt[i]) return false;
  c.action[i] = Action.Leave; c.targetSlot[i] = -1; c.targetId[i] = 0; c.pause[i] = 0;
  const x = c.x[i], y = c.y[i], d = [x, w.w - 1 - x, y, w.h - 1 - y], side = d.indexOf(Math.min(...d));
  c.tx[i] = side === 0 ? 0 : side === 1 ? w.w - 1 : x; c.ty[i] = side === 2 ? 0 : side === 3 ? w.h - 1 : y;
  if (d[side] < 4 || ctx.tick > c.leaveAt[i] + 24 * 10) {
    ctx.pop[LION]--; c.kill(i, 5);
    if (ctx.pop[LION] === 0) ctx.events.push(ctx.tick, EventKind.Migration, LION, 0, 1, x, y);
    return true;
  }
  travel(ctx, i, c.tx[i], c.ty[i], 0.6);
  c.energy[i] = Math.max(c.energy[i], 0.15); c.water[i] = Math.max(c.water[i], 0.3); // they are walking home, not starving on the way out
  metabolize(ctx, i);
  return true;
}
