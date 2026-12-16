import { test, expect } from 'vitest';
import { World } from '../src/sim/world';
import { makeContext, spawnCreature, SimContext } from '../src/sim/context';
import { Rng } from '../src/sim/rng';
import { Action } from '../src/sim/actions';
import { RABBIT, DEER, FOX } from '../src/sim/species';
import { act, move } from '../src/sim/behaviors';
import { stepCreature } from '../src/sim/ai';
import { unstick } from '../src/sim/pathing';
import { Sim } from '../src/sim/sim';
import { serialize, deserialize } from '../src/persist/save';

function arena(): SimContext {
  const w = new World(96, 96); w.fertility.fill(0.6); w.soil.fill(0.6); w.moisture.fill(0.6); w.temperature.fill(0.6); w.elevation.fill(0.6);
  const ctx = makeContext(w, 500, new Rng(31)); ctx.tick = 1236; return ctx;
}
function put(ctx: SimContext, sp: number, x: number, y: number) {
  const i = spawnCreature(ctx, sp, x, y); ctx.c.genes.fill(127, i * 24, i * 24 + 24); ctx.c.flags[i] |= 32;
  ctx.c.energy[i] = 0.9; ctx.c.water[i] = 0.95; ctx.c.nextDecide[i] = 1e9; ctx.hash.rebuild(ctx.c); return i;
}
function aim(ctx: SimContext, i: number, a: Action, target: number) {
  ctx.c.action[i] = a; ctx.c.targetSlot[i] = target; ctx.c.targetId[i] = ctx.c.id[target]; ctx.c.tx[i] = ctx.c.x[target]; ctx.c.ty[i] = ctx.c.y[target];
}

test('a fox gives up stalking a rabbit that will not stop watching it', () => {
  const ctx = arena(); const f = put(ctx, FOX, 40, 40), r = put(ctx, RABBIT, 47, 40);
  aim(ctx, f, Action.Stalk, r); ctx.c.pause[f] = 0;
  let t = 0;
  for (; t < 144 && ctx.c.action[f] === Action.Stalk; t++) { ctx.tick++; ctx.c.action[r] = Action.Watch; act(ctx, f); }
  expect(t).toBeLessThanOrEqual(12);
  expect(ctx.c.action[f]).toBe(Action.Wander);
  expect(Math.hypot(ctx.c.tx[f] - 40, ctx.c.ty[f] - 40)).toBeGreaterThan(5);
});
test('a stalk that keeps getting closer is not cut short', () => {
  const ctx = arena(); const f = put(ctx, FOX, 40, 40), r = put(ctx, RABBIT, 45, 40);
  aim(ctx, f, Action.Stalk, r); ctx.c.pause[f] = 0;
  let rushed = false;
  for (let t = 0; t < 12 && !rushed; t++) { ctx.tick++; ctx.c.action[r] = t < 4 ? Action.Watch : Action.Graze; act(ctx, f); rushed = ctx.c.action[f] === Action.Hunt; }
  expect(rushed).toBe(true);
});
test('a rabbit walks around a lake to reach the far side', () => {
  const ctx = arena();
  for (let y = 20; y < 70; y++) for (let x = 46; x < 52; x++) ctx.world.water[y * 96 + x] = 1;
  const r = put(ctx, RABBIT, 40, 58);
  for (let t = 0; t < 120 && ctx.c.x[r] < 55; t++) move(ctx, r, 58, 58, 1);
  expect(ctx.c.x[r]).toBeGreaterThanOrEqual(55);
});
test('it finds the way out of a U-shaped bay', () => {
  const ctx = arena();
  const wet = (x: number, y: number) => { ctx.world.water[y * 96 + x] = 1; };
  for (let y = 36; y <= 60; y++) for (let x = 56; x < 60; x++) wet(x, y);
  for (let x = 34; x < 60; x++) for (let k = 0; k < 4; k++) { wet(x, 36 + k); wet(x, 57 + k); }
  const r = put(ctx, RABBIT, 52, 48);
  for (let t = 0; t < 300 && ctx.c.x[r] < 64; t++) move(ctx, r, 70, 48, 1);
  expect(ctx.c.x[r]).toBeGreaterThanOrEqual(64);
});
test('stuck detector: an animal that has not got anywhere for a day is given something else to do', () => {
  const ctx = arena(); const d = put(ctx, DEER, 40, 40);
  ctx.c.action[d] = Action.Hunt; ctx.c.tx[d] = 80; ctx.c.ty[d] = 80;
  let freed = -1;
  for (let t = 0; t < 144 && freed < 0; t++) {
    ctx.tick++; ctx.c.x[d] = 40; ctx.c.y[d] = 40;
    unstick(ctx, d);
    if (ctx.c.action[d] === Action.Wander) freed = t;
  }
  expect(freed).toBeGreaterThanOrEqual(12); expect(freed).toBeLessThanOrEqual(60);
  expect(ctx.c.targetSlot[d]).toBe(-1); expect(ctx.c.nextDecide[d]).toBeGreaterThan(ctx.tick);
});
test('resting, sleeping or drinking on the spot is not being stuck', () => {
  for (const a of [Action.Rest, Action.Watch, Action.Feed, Action.Drink]) {
    const ctx = arena(); const d = put(ctx, DEER, 40, 40);
    ctx.c.action[d] = a; ctx.c.tx[d] = 41; ctx.c.ty[d] = 40;
    for (let t = 0; t < 200; t++) { ctx.tick++; unstick(ctx, d); }
    expect(ctx.c.action[d], String(a)).toBe(a);
  }
});
test('an animal walking normally is left alone', () => {
  const ctx = arena(); const d = put(ctx, DEER, 10, 40);
  ctx.c.action[d] = Action.Wander; ctx.c.tx[d] = 90; ctx.c.ty[d] = 40; ctx.c.nextDecide[d] = 5;
  for (let t = 0; t < 120; t++) { ctx.tick++; ctx.c.x[d] += 0.5; unstick(ctx, d); }
  expect(ctx.c.nextDecide[d]).toBe(5);
});
test('the stuck detector survives save and load exactly', () => {
  const a = new Sim(4, { w: 64, h: 64, capacity: 3000 }); a.step(500);
  const b = deserialize(serialize(a));
  expect(Array.from(b.creatures.anchorAt)).toEqual(Array.from(a.creatures.anchorAt));
  a.step(300); b.step(300); expect(b.stateHash()).toBe(a.stateHash());
  void stepCreature;
}, 60000);

import { markSalt } from '../src/sim/environment';
test('a thirsty deer on a beach walks inland to fresh water instead of dying beside the sea', () => {
  const ctx = arena(); const w = ctx.world;
  for (let y = 0; y < 96; y++) for (let x = 0; x < 96; x++) {
    w.moisture[y * 96 + x] = 1 - x / 96; // the air is dampest at the coast
    if (x < 16) { w.water[y * 96 + x] = 1; w.elevation[y * 96 + x] = 0.1; }
  }
  for (let y = 46; y < 50; y++) for (let x = 60; x < 64; x++) w.water[y * 96 + x] = 1;
  markSalt(w, 0.2);
  w.plant.fill(0.6);
  const d = put(ctx, DEER, 17.5, 48); ctx.c.water[d] = 0.55; ctx.c.nextDecide[d] = 0; ctx.rng.next = (() => { const r = new Rng(3); return () => 0.3 + 0.69 * r.next(); })();
  let drank = false;
  for (let t = 0; t < 220 && ctx.c.alive[d] && !drank; t++) {
    ctx.tick++; ctx.hash.rebuild(ctx.c); ctx.c.energy[d] = 0.9;
    const before = ctx.c.water[d];
    stepCreature(ctx, d);
    if (ctx.c.water[d] > before + 0.05) drank = true;
  }
  expect(ctx.c.alive[d]).toBe(1);
  expect(drank).toBe(true);
  expect(ctx.c.x[d]).toBeGreaterThan(50);
});
