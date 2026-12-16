import { test, expect } from 'vitest';
import { World } from '../src/sim/world';
import { makeContext, spawnCreature, SimContext } from '../src/sim/context';
import { Rng } from '../src/sim/rng';
import { Action } from '../src/sim/actions';
import { RABBIT, DEER, LION, FOX, HUMAN } from '../src/sim/species';
import { decide } from '../src/sim/ai';
import { act } from '../src/sim/behaviors';
import { die, CAUSE_PREDATION } from '../src/sim/lifecycle';
import { ageBodies, nearestBody } from '../src/sim/bodies';
import { spawnHuman, decideHuman, actHuman, foundCamp } from '../src/sim/humans';
import { Sim } from '../src/sim/sim';
import { serialize, deserialize } from '../src/persist/save';
import { TICKS_PER_YEAR as Y } from '../src/sim/plants';

function arena(): SimContext {
  const w = new World(160, 160); w.fertility.fill(0.6); w.soil.fill(0.6); w.moisture.fill(0.6); w.temperature.fill(0.6); w.plant.fill(0.3);
  w.forage.fill(0.8); w.forageCap.fill(1);
  const ctx = makeContext(w, 500, new Rng(9)); ctx.tick = 1236; return ctx;
}
function put(ctx: SimContext, sp: number, x: number, y: number) {
  const i = spawnCreature(ctx, sp, x, y); ctx.c.genes.fill(127, i * 24, i * 24 + 24);
  ctx.c.energy[i] = 0.9; ctx.c.water[i] = 0.95; ctx.c.nextDecide[i] = 1e9; ctx.hash.rebuild(ctx.c); return i;
}
function person(ctx: SimContext, camp: number, age: number, x: number, y: number, sex = 1) {
  const i = spawnHuman(ctx, x, y, age * Y, sex, camp); ctx.c.energy[i] = 0.9; ctx.c.water[i] = 0.95;
  ctx.c.genes.fill(127, i * 24, i * 24 + 24); ctx.humans.traits.fill(128, i * 5, i * 5 + 5); ctx.hash.rebuild(ctx.c); return i;
}
const kill = (ctx: SimContext, i: number) => { die(ctx, i, CAUSE_PREDATION); ctx.hash.rebuild(ctx.c); };

test('a death leaves a body with meat on it, where the animal fell', () => {
  const ctx = arena(); const d = put(ctx, DEER, 50, 50);
  kill(ctx, d);
  const b = nearestBody(ctx, 50, 50, 5, () => true);
  expect(b).toBeGreaterThanOrEqual(0);
  expect(ctx.bodies.species[b]).toBe(DEER); expect(ctx.bodies.meat[b]).toBeGreaterThan(2);
});
test('a hungry lion goes to a carcass and takes many hours to eat it', () => {
  const ctx = arena(); kill(ctx, put(ctx, DEER, 50, 50));
  const l = put(ctx, LION, 50.5, 50); ctx.c.energy[l] = 0.2;
  expect(decide(l, ctx)).toBe(Action.Feed);
  act(ctx, l);
  expect(ctx.c.energy[l]).toBeGreaterThan(0.2); expect(ctx.c.energy[l]).toBeLessThan(0.32);
  for (let t = 0; t < 14; t++) act(ctx, l);
  expect(ctx.c.energy[l]).toBeGreaterThan(0.7);
});
test('a fox finishes a rabbit in a couple of hours', () => {
  const ctx = arena(); kill(ctx, put(ctx, RABBIT, 50, 50));
  const f = put(ctx, FOX, 50.2, 50); ctx.c.energy[f] = 0.3; decide(f, ctx);
  for (let t = 0; t < 3; t++) act(ctx, f);
  expect(nearestBody(ctx, 50, 50, 5, b => ctx.bodies.meat[b] > 0.03)).toBe(-1);
});
test('a body rots to bones and in the end is gone', () => {
  const ctx = arena(); kill(ctx, put(ctx, DEER, 50, 50));
  const b = nearestBody(ctx, 50, 50, 5, () => true);
  for (let d = 0; d < 60; d++) ageBodies(ctx, 24);
  expect(ctx.bodies.id[b]).toBeGreaterThan(0); expect(ctx.bodies.meat[b]).toBeLessThan(0.1);
  for (let d = 0; d < 300; d++) ageBodies(ctx, 24);
  expect(ctx.bodies.id[b]).toBe(0);
});
test('a lion stalks prey that is some way off and only rushes when close', () => {
  const ctx = arena(); const l = put(ctx, LION, 50, 50), d = put(ctx, DEER, 57.5, 50);
  ctx.c.energy[l] = 0.2; ctx.hash.rebuild(ctx.c);
  expect(decide(l, ctx)).toBe(Action.Stalk);
  const x0 = ctx.c.x[l]; act(ctx, l);
  expect(ctx.c.x[l] - x0).toBeGreaterThan(0.1); expect(ctx.c.x[l] - x0).toBeLessThan(1.8);
  ctx.c.x[l] = ctx.c.x[d] - 2.5; ctx.hash.rebuild(ctx.c); act(ctx, l);
  expect(ctx.c.action[l]).toBe(Action.Hunt);
});
test('a stalking lion freezes while its prey is looking', () => {
  const ctx = arena(); const l = put(ctx, LION, 50, 50), d = put(ctx, DEER, 57.5, 50);
  ctx.c.energy[l] = 0.2; ctx.hash.rebuild(ctx.c); decide(l, ctx);
  ctx.c.action[d] = Action.Watch; act(ctx, l);
  expect(ctx.c.x[l]).toBe(50);
});
test('a creeping lion can get much closer before a deer reacts', () => {
  const ctx = arena(); const d = put(ctx, DEER, 50, 50), l = put(ctx, LION, 55.5, 50);
  ctx.c.action[l] = Action.Stalk;
  expect(decide(d, ctx)).not.toBe(Action.Flee);
  ctx.c.action[l] = Action.Hunt;
  expect(decide(d, ctx)).toBe(Action.Flee);
});
test('meat does not appear in the camp store by itself: someone has to butcher it and carry it home', () => {
  const ctx = arena(); const k = foundCamp(ctx, 50, 50);
  const p = person(ctx, k, 30, 62, 50);
  kill(ctx, put(ctx, DEER, 63, 50));
  expect(ctx.camps.store[k]).toBe(0);
  expect(decideHuman(ctx, p)).toBe(Action.Butcher);
  for (let t = 0; t < 120 && ctx.camps.store[k] === 0; t++) {
    ctx.tick++; actHuman(ctx, p);
    if (ctx.c.nextDecide[p] <= ctx.tick) decideHuman(ctx, p);
  }
  expect(ctx.camps.store[k]).toBeGreaterThan(0.3);
});
test('a partner goes to the body and sits with it; a stranger carries on', () => {
  const ctx = arena(); const k = foundCamp(ctx, 50, 50); ctx.camps.store[k] = 500;
  const she = person(ctx, k, 30, 50, 50, 0), he = person(ctx, k, 32, 70, 50), other = person(ctx, k, 40, 52, 52);
  ctx.humans.partnerSlot[he] = she; ctx.humans.partnerId[he] = ctx.c.id[she]; ctx.humans.partnerSlot[she] = he; ctx.humans.partnerId[she] = ctx.c.id[he];
  kill(ctx, she);
  expect(decideHuman(ctx, he)).toBe(Action.Mourn);
  expect(ctx.c.tx[he]).toBeCloseTo(50, 0);
  expect(decideHuman(ctx, other)).not.toBe(Action.Mourn);
});
test('mourners bury their dead the same day, and the grave stays', () => {
  const ctx = arena(); const k = foundCamp(ctx, 50, 50); ctx.camps.store[k] = 500;
  const she = person(ctx, k, 30, 50, 50, 0), he = person(ctx, k, 32, 51, 50);
  ctx.humans.partnerSlot[he] = she; ctx.humans.partnerId[he] = ctx.c.id[she]; ctx.humans.partnerSlot[she] = he; ctx.humans.partnerId[she] = ctx.c.id[he];
  kill(ctx, she);
  decideHuman(ctx, he);
  for (let t = 0; t < 14; t++) { ctx.tick++; actHuman(ctx, he); }
  const b = nearestBody(ctx, 50, 50, 5, j => ctx.bodies.species[j] === HUMAN);
  expect(ctx.bodies.buried[b]).toBe(1);
  for (let d = 0; d < 100; d++) ageBodies(ctx, 24);
  expect(ctx.bodies.id[b]).toBeGreaterThan(0);
});
test('bodies and grief survive save and load exactly', () => {
  const a = new Sim(8, { w: 128, h: 128, capacity: 6000 }); a.step(900);
  expect(a.ctx.bodies.id.some(v => v > 0)).toBe(true);
  const b = deserialize(serialize(a));
  expect(Array.from(b.ctx.bodies.meat)).toEqual(Array.from(a.ctx.bodies.meat));
  a.step(300); b.step(300); expect(b.stateHash()).toBe(a.stateHash());
}, 120000);

test('nobody sets off for a carcass on the far side of a river', () => {
  const ctx = arena(); const k = foundCamp(ctx, 50, 50);
  for (let y = 0; y < 160; y++) for (let x = 60; x < 63; x++) ctx.world.water[y * 160 + x] = 1;
  const p = person(ctx, k, 30, 55, 50);
  kill(ctx, put(ctx, DEER, 68, 50));
  expect(decideHuman(ctx, p)).not.toBe(Action.Butcher);
});
test('walking to a body does not stop a person from re-thinking when they get thirsty', () => {
  const ctx = arena(); const k = foundCamp(ctx, 50, 50);
  const p = person(ctx, k, 30, 50, 50);
  kill(ctx, put(ctx, DEER, 90, 50));
  expect(decideHuman(ctx, p)).toBe(Action.Butcher);
  const due = ctx.c.nextDecide[p];
  for (let t = 0; t < 6; t++) { ctx.tick++; actHuman(ctx, p); }
  expect(ctx.c.nextDecide[p]).toBeLessThanOrEqual(due);
});
