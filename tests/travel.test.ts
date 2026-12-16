import { test, expect } from 'vitest';
import { World } from '../src/sim/world';
import { makeContext, spawnCreature, SimContext } from '../src/sim/context';
import { Rng } from '../src/sim/rng';
import { Action } from '../src/sim/actions';
import { RABBIT, DEER, LION, FOX } from '../src/sim/species';
import { act, move, travel } from '../src/sim/behaviors';

function arena(): SimContext {
  const w = new World(256, 256); w.fertility.fill(0.6); w.soil.fill(0.6); w.moisture.fill(0.6); w.temperature.fill(0.6); w.plant.fill(0.6);
  const ctx = makeContext(w, 500, new Rng(61)); ctx.tick = 1236; return ctx;
}
function put(ctx: SimContext, sp: number, x = 128, y = 128) {
  const i = spawnCreature(ctx, sp, x, y); ctx.c.genes.fill(127, i * 24, i * 24 + 24);
  ctx.c.energy[i] = 0.9; ctx.c.water[i] = 0.95; ctx.c.nextDecide[i] = 1e9; ctx.hash.rebuild(ctx.c); return i;
}
function km(sp: number, a: Action, days = 6): number {
  const ctx = arena(); const i = put(ctx, sp); let d = 0;
  for (let t = 0; t < 24 * days; t++) {
    ctx.tick++; const x = ctx.c.x[i], y = ctx.c.y[i];
    ctx.c.action[i] = a; ctx.c.energy[i] = 0.9; ctx.c.stamina[i] = 1; if (a === Action.Graze) { ctx.world.plant.fill(0.6); ctx.c.tx[i] = x; ctx.c.ty[i] = y; }
    act(ctx, i); d += Math.hypot(ctx.c.x[i] - x, ctx.c.y[i] - y);
  }
  return (d * 20) / 1000 / days;
}

test('a wandering deer covers well over a kilometre a day', () => { expect(km(DEER, Action.Wander)).toBeGreaterThan(1.5); });
test('foxes and lions cover kilometres a day too', () => { expect(km(FOX, Action.Wander)).toBeGreaterThan(2); expect(km(LION, Action.Wander)).toBeGreaterThan(1.5); });
test('a rabbit stays a short-range animal', () => { expect(km(RABBIT, Action.Wander)).toBeLessThan(km(DEER, Action.Wander) * 0.5); });
test('a grazing deer steps along as it eats', () => { expect(km(DEER, Action.Graze)).toBeGreaterThan(0.15); });
test('with a predator about, travel drops back to the ordinary pace', () => {
  const step = (predator: boolean) => {
    const ctx = arena(); const d = put(ctx, DEER);
    if (predator) { put(ctx, LION, 134, 128); ctx.predGrid[Math.floor(128 / 8) * ctx.predW + Math.floor(134 / 8)] = 1; }
    travel(ctx, d, 128, 220, 0.6); return ctx.c.y[d] - 128;
  };
  expect(step(true)).toBeLessThan(step(false) / 3);
});
test('chases and flight are exactly as fast as before', () => {
  const ctx = arena(); const d = put(ctx, DEER);
  ctx.c.action[d] = Action.Flee; ctx.c.targetSlot[d] = -1; ctx.c.tx[d] = 128; ctx.c.ty[d] = 100; act(ctx, d);
  expect(Math.hypot(ctx.c.x[d] - 128, ctx.c.y[d] - 128)).toBeLessThan(2.3);
});
test('walking far does not burn energy as if the animal were sprinting', () => {
  const ctx = arena(); const a = put(ctx, DEER), b = put(ctx, DEER, 60, 60);
  travel(ctx, a, 128, 240, 0.45); move(ctx, b, 60, 240, 0.45);
  const va = Math.hypot(ctx.c.vx[a], ctx.c.vy[a]), vb = Math.hypot(ctx.c.vx[b], ctx.c.vy[b]);
  expect(va).toBeLessThan(vb * 1.2);
});

import { decide } from '../src/sim/ai';
import { RUSH } from '../src/sim/ai';
import { FLIGHT_DISTANCE } from '../src/sim/social';
test('a wandering animal at the edge of the map turns back in instead of pinning itself there', () => {
  const ctx = arena(); const d = put(ctx, DEER, 1.5, 128); ctx.c.heading[d] = Math.PI; ctx.c.tx[d] = 1.5; ctx.c.ty[d] = 128;
  for (let t = 0; t < 120; t++) {
    ctx.tick++; ctx.c.action[d] = Action.Wander; ctx.c.energy[d] = 0.9; act(ctx, d);
    expect(ctx.c.tx[d]).toBeGreaterThanOrEqual(1); expect(ctx.c.tx[d]).toBeLessThanOrEqual(255);
  }
});
test('a good stalk can work: an average rabbit or deer has not noticed yet when the hunter is close enough to rush', () => {
  for (const [hunter, prey] of [[LION, DEER], [FOX, RABBIT]] as const) {
    const ctx = arena(); const p = put(ctx, prey, 128, 128), h = put(ctx, hunter, 128 + RUSH[hunter] - 0.1, 128);
    ctx.c.action[h] = Action.Stalk; ctx.hash.rebuild(ctx.c);
    expect(decide(p, ctx), String(prey)).not.toBe(Action.Flee);
    expect(FLIGHT_DISTANCE[prey]).toBeGreaterThan(RUSH[hunter]);
  }
});

test('a rush from stalking distance reaches fleeing prey before the hunter runs out of breath', () => {
  for (const [hunter, prey] of [[LION, DEER], [FOX, RABBIT]] as const) {
    const ctx = arena(); const p = put(ctx, prey, 128, 128), h = put(ctx, hunter, 128 - RUSH[hunter], 128);
    ctx.c.homeX[p] = -1; // caught out in the open, with no hole to dive into
    let reached = false;
    for (let t = 0; t < 4 && !reached; t++) {
      ctx.tick++; ctx.hash.rebuild(ctx.c);
      ctx.c.action[p] = Action.Flee; ctx.c.targetSlot[p] = h; ctx.c.targetId[p] = ctx.c.id[h]; act(ctx, p);
      const before = ctx.stats.attacks;
      ctx.c.action[h] = Action.Hunt; ctx.c.targetSlot[h] = p; ctx.c.targetId[h] = ctx.c.id[p]; act(ctx, h);
      if (!ctx.c.alive[p] || ctx.stats.attacks > before || Math.hypot(ctx.c.x[p] - ctx.c.x[h], ctx.c.y[p] - ctx.c.y[h]) < 1.1) reached = true;
    }
    expect(reached, String(hunter)).toBe(true);
  }
});
