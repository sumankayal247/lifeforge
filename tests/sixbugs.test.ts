import { test, expect } from 'vitest';
import { World } from '../src/sim/world';
import { makeContext, spawnCreature, SimContext } from '../src/sim/context';
import { Rng } from '../src/sim/rng';
import { Action } from '../src/sim/actions';
import { RABBIT, DEER, LION, FOX, HUMAN, SPECIES } from '../src/sim/species';
import { decide } from '../src/sim/ai';
import { act } from '../src/sim/behaviors';
import { die, metabolize, CAUSE_WILD, CAUSE_PREDATION } from '../src/sim/lifecycle';
import { spawnHuman, conceive, stepHumanGestation, actHuman, foundCamp } from '../src/sim/humans';
import { describe as tell } from '../src/ui/narrative';
import { EventKind } from '../src/sim/events';
import { markSalt } from '../src/sim/environment';
import { Sim } from '../src/sim/sim';
import { TICKS_PER_YEAR as Y } from '../src/sim/plants';

function arena(): SimContext {
  const w = new World(96, 96); w.fertility.fill(0.6); w.soil.fill(0.6); w.moisture.fill(0.6); w.temperature.fill(0.6); w.plant.fill(0.3); w.forage.fill(0.8);
  const ctx = makeContext(w, 500, new Rng(51)); ctx.tick = 1223; return ctx;
}
function put(ctx: SimContext, sp: number, x: number, y: number, adult = true) {
  const i = spawnCreature(ctx, sp, x, y, adult); ctx.c.genes.fill(127, i * 24, i * 24 + 24); ctx.c.flags[i] |= 32;
  ctx.c.energy[i] = 0.9; ctx.c.water[i] = 0.95; ctx.c.nextDecide[i] = 1e9; ctx.hash.rebuild(ctx.c); return i;
}

test('1. a death with no predator present is not reported as a predator kill, and leaves no free meal', () => {
  const ctx = arena(); const r = put(ctx, RABBIT, 40, 40, false); ctx.c.age[r] = 5;
  ctx.rng.next = () => 0; metabolize(ctx, r);
  expect(ctx.c.alive[r]).toBe(0); expect(ctx.c.cause[r]).toBe(CAUSE_WILD); expect(CAUSE_WILD).not.toBe(CAUSE_PREDATION);
  expect(ctx.bodies.id.some(v => v > 0)).toBe(false);
  const e = ctx.events.toArray().find(x => x.kind === EventKind.Death)!;
  expect(tell(e, 96, 96)).not.toMatch(/predator/);
});
test('1b. a real kill still leaves a body', () => {
  const ctx = arena(); die(ctx, put(ctx, DEER, 40, 40), CAUSE_PREDATION);
  expect(ctx.bodies.id.some(v => v > 0)).toBe(true);
});
test('2. a baby inherits real genes from its father', () => {
  const ctx = arena(); const k = foundCamp(ctx, 40, 40);
  const f = spawnHuman(ctx, 40, 40, 25 * Y, 0, k), m = spawnHuman(ctx, 40, 40, 28 * Y, 1, k);
  ctx.c.genes.fill(200, f * 24, f * 24 + 24); ctx.c.genes.fill(100, m * 24, m * 24 + 24);
  ctx.c.energy[f] = 1; ctx.params.mutation = 0; ctx.hash.rebuild(ctx.c);
  let ok = false; for (let n = 0; n < 300 && !ok; n++) ok = conceive(ctx, f, m);
  expect(ok).toBe(true);
  expect(Array.from(ctx.c.sire.subarray(f * 24, f * 24 + 24))).toEqual(new Array(24).fill(100));
  ctx.c.gest[f] = 1; stepHumanGestation(ctx, f);
  let kid = -1; ctx.c.forEachAlive(i => { if (ctx.c.parentIdA[i] === ctx.c.id[f]) kid = i; });
  const g = Array.from(ctx.c.genes.subarray(kid * 24, kid * 24 + 24));
  expect(g.filter((_, n) => n % 2 === 0)).toEqual(new Array(12).fill(200)); expect(g.filter((_, n) => n % 2 === 1)).toEqual(new Array(12).fill(100));
});
test('2b. founding pregnancies carry the father\'s genes too', () => {
  const s = new Sim(7, { w: 128, h: 128, capacity: 4000 }); const c = s.creatures; let pregnant = 0;
  c.forEachAlive(i => { if (c.species[i] === HUMAN && c.gest[i] > 0) { pregnant++; expect(c.sire.subarray(i * 24, i * 24 + 24).some(v => v > 0)).toBe(true); } });
  expect(pregnant).toBeGreaterThan(0);
}, 60000);
test('3. a fox dying of thirst goes to water, not to the carcass beside it', () => {
  const ctx = arena();
  for (let y = 0; y < 96; y++) ctx.world.water[y * 96 + 34] = 1;
  die(ctx, put(ctx, DEER, 41, 40), CAUSE_PREDATION);
  const f = put(ctx, FOX, 40, 40); ctx.c.energy[f] = 0.1; ctx.c.water[f] = 0.05; ctx.hash.rebuild(ctx.c);
  expect(decide(f, ctx)).toBe(Action.Drink);
  ctx.c.water[f] = 0.9;
  expect(decide(f, ctx)).toBe(Action.Feed);
});
test('4. an animal stops drinking as soon as it is full', () => {
  const ctx = arena();
  for (let y = 0; y < 96; y++) ctx.world.water[y * 96 + 39] = 1;
  const d = put(ctx, DEER, 40.5, 40); ctx.c.action[d] = Action.Drink; ctx.c.water[d] = 0.95; ctx.c.tx[d] = 39.5;
  act(ctx, d);
  expect(ctx.c.water[d]).toBe(1); expect(ctx.c.nextDecide[d]).toBeLessThanOrEqual(ctx.tick);
});
test('4b. and so does a person', () => {
  const ctx = arena();
  for (let y = 0; y < 96; y++) ctx.world.water[y * 96 + 39] = 1;
  const k = foundCamp(ctx, 50, 40); const p = spawnHuman(ctx, 40.5, 40, 30 * Y, 1, k);
  ctx.c.action[p] = Action.Drink; ctx.c.water[p] = 0.95; ctx.c.nextDecide[p] = 1e9; ctx.hash.rebuild(ctx.c);
  actHuman(ctx, p);
  expect(ctx.c.nextDecide[p]).toBeLessThanOrEqual(ctx.tick);
});
test('5. nobody starts life on land with no way to fresh water', () => {
  const w = new World(128, 128);
  w.fertility.fill(0.6); w.soil.fill(0.6); w.moisture.fill(0.7); w.elevation.fill(0.6);
  for (let y = 0; y < 128; y++) for (let x = 60; x < 68; x++) { w.water[y * 128 + x] = 1; w.elevation[y * 128 + x] = 0.1; }
  for (let y = 0; y < 128; y++) for (let x = 0; x < 128; x++) if (y === 0 && x >= 60 && x < 68) w.elevation[x] = 0.1;
  for (let y = 60; y < 66; y++) for (let x = 20; x < 26; x++) w.water[y * 128 + x] = 1;
  markSalt(w, 0.2);
  const s = new Sim(3, { w: 128, h: 128, capacity: 4000, humans: false }, w);
  s.populate();
  let n = 0; s.creatures.forEachAlive(i => { n++; expect(w.freshDist[w.idx(Math.floor(s.creatures.x[i]), Math.floor(s.creatures.y[i]))]).toBeLessThan(65535); });
  expect(n).toBeGreaterThan(20);
}, 60000);
test('6. a fox does not stare at a lion for ever', () => {
  const ctx = arena(); const f = put(ctx, FOX, 40, 40), l = put(ctx, LION, 49, 40);
  ctx.c.action[f] = Action.Watch; ctx.c.targetSlot[f] = l; ctx.c.targetId[f] = ctx.c.id[l]; ctx.c.pause[f] = 0;
  let t = 0; for (; t < 100 && ctx.c.action[f] === Action.Watch; t++) { ctx.tick++; act(ctx, f); }
  expect(t).toBeLessThanOrEqual(8);
  expect(ctx.c.action[f]).toBe(Action.Wander); expect(ctx.c.tx[f]).toBeLessThan(40);
  void SPECIES;
});
