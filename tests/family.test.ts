import { test, expect } from 'vitest';
import { World } from '../src/sim/world';
import { makeContext, spawnCreature, SimContext } from '../src/sim/context';
import { Rng } from '../src/sim/rng';
import { Action } from '../src/sim/actions';
import { RABBIT, DEER, LION, FOX } from '../src/sim/species';
import { decide, stepCreature } from '../src/sim/ai';
import { spawnHuman, decideHuman, foundCamp, stepHuman, conceive, syncCarried, partnerOf } from '../src/sim/humans';
import { Sim } from '../src/sim/sim';
import { serialize, deserialize } from '../src/persist/save';
import { TICKS_PER_YEAR as Y } from '../src/sim/plants';

function arena(): SimContext {
  const w = new World(160, 160); w.fertility.fill(0.6); w.soil.fill(0.6); w.moisture.fill(0.6); w.temperature.fill(0.6); w.plant.fill(0.3);
  w.forage.fill(0.8); w.forageCap.fill(1);
  const ctx = makeContext(w, 500, new Rng(12)); ctx.tick = 1236; return ctx;
}
function put(ctx: SimContext, sp: number, x: number, y: number, adult = true) {
  const i = spawnCreature(ctx, sp, x, y, adult); ctx.c.genes.fill(127, i * 24, i * 24 + 24);
  ctx.c.energy[i] = 0.9; ctx.c.water[i] = 0.95; ctx.c.nextDecide[i] = 1e9; ctx.hash.rebuild(ctx.c); return i;
}
function person(ctx: SimContext, camp: number, age: number, x: number, y: number, sex = 1) {
  const i = spawnHuman(ctx, x, y, age * Y, sex, camp); ctx.c.energy[i] = 0.9; ctx.c.water[i] = 0.95;
  ctx.c.genes.fill(127, i * 24, i * 24 + 24); ctx.humans.traits.fill(128, i * 5, i * 5 + 5); ctx.c.nextDecide[i] = 1e9; ctx.hash.rebuild(ctx.c); return i;
}
const calm = (ctx: SimContext) => { ctx.rng.next = () => 0.999999; };

test('a baby travels on its mother, wherever she goes', () => {
  const ctx = arena(); const k = foundCamp(ctx, 50, 50);
  const mum = person(ctx, k, 25, 50, 50, 0), baby = person(ctx, k, 0.5, 50, 50);
  ctx.humans.kin[baby * 6] = ctx.c.id[mum]; calm(ctx);
  stepHuman(ctx, baby);
  expect(ctx.c.action[baby]).toBe(Action.Carried);
  ctx.c.x[mum] = 90; ctx.c.y[mum] = 77; syncCarried(ctx);
  expect(ctx.c.x[baby]).toBe(90); expect(ctx.c.y[baby]).toBe(77);
});
test('a lion does not pick out a baby that is being carried', () => {
  const ctx = arena(); const k = foundCamp(ctx, 50, 50);
  const baby = person(ctx, k, 0.5, 52, 50); ctx.c.action[baby] = Action.Carried;
  const l = put(ctx, LION, 50, 50); ctx.c.energy[l] = 0.05; ctx.hash.rebuild(ctx.c);
  decide(l, ctx);
  expect(ctx.c.targetId[l]).not.toBe(ctx.c.id[baby]);
});
test('an unweaned orphan is nursed by another nursing woman in the camp', () => {
  const ctx = arena(); const k = foundCamp(ctx, 50, 50);
  const aunt = person(ctx, k, 27, 50, 50, 0), own = person(ctx, k, 0.8, 50, 50), orphan = person(ctx, k, 0.5, 51, 50);
  ctx.humans.kin[own * 6] = ctx.c.id[aunt]; ctx.humans.nurseSlot[aunt] = own; ctx.humans.nurseId[aunt] = ctx.c.id[own]; ctx.humans.nurseUntil[aunt] = 1e7;
  ctx.humans.kin[orphan * 6] = 99999; ctx.c.energy[orphan] = 0.3; calm(ctx);
  for (let t = 0; t < 40; t++) { ctx.tick++; ctx.hash.rebuild(ctx.c); stepHuman(ctx, orphan); }
  expect(ctx.humans.carerId[orphan]).toBe(ctx.c.id[aunt]); expect(ctx.c.energy[orphan]).toBeGreaterThan(0.35);
});
test('with no nursing woman, a full food store cannot save an unweaned orphan', () => {
  const ctx = arena(); const k = foundCamp(ctx, 50, 50); ctx.camps.store[k] = 500;
  person(ctx, k, 40, 50, 50, 1); const orphan = person(ctx, k, 0.5, 51, 50);
  ctx.humans.kin[orphan * 6] = 99999; ctx.c.energy[orphan] = 0.3; calm(ctx);
  for (let t = 0; t < 40; t++) { ctx.tick++; ctx.hash.rebuild(ctx.c); stepHuman(ctx, orphan); }
  expect(ctx.c.energy[orphan]).toBeLessThan(0.3);
});
test('if the mother dies, the father feeds their five-year-old from his own pack', () => {
  const ctx = arena(); const k = foundCamp(ctx, 50, 50);
  const dad = person(ctx, k, 33, 50, 50), kid = person(ctx, k, 5, 51, 50);
  ctx.humans.kin[kid * 6] = 99999; ctx.humans.kin[kid * 6 + 1] = ctx.c.id[dad];
  ctx.humans.carry[dad] = 0.5; ctx.c.energy[kid] = 0.3; calm(ctx);
  for (let t = 0; t < 30; t++) { ctx.tick++; ctx.hash.rebuild(ctx.c); ctx.c.action[kid] = Action.Rest; ctx.c.nextDecide[kid] = 1e9; stepHuman(ctx, kid); }
  expect(ctx.humans.carerId[kid]).toBe(ctx.c.id[dad]);
  expect(ctx.humans.carry[dad]).toBeLessThan(0.5); expect(ctx.c.energy[kid]).toBeGreaterThan(0.3);
});
test('with both parents gone, a grandmother takes the child in', () => {
  const ctx = arena(); const k = foundCamp(ctx, 50, 50);
  const nan = person(ctx, k, 58, 50, 50, 0); person(ctx, k, 30, 50, 51); const kid = person(ctx, k, 4, 51, 50);
  ctx.humans.kin.set([99991, 99992, ctx.c.id[nan], 0, 0, 0], kid * 6);
  stepHuman(ctx, kid);
  expect(ctx.humans.carerId[kid]).toBe(ctx.c.id[nan]);
});
test('when two people from different camps pair up, they end up living together', () => {
  const ctx = arena(); const a = foundCamp(ctx, 30, 30), b = foundCamp(ctx, 60, 60);
  const f = person(ctx, a, 25, 45, 45, 0), m = person(ctx, b, 28, 45, 45, 1);
  conceive(ctx, f, m);
  expect(partnerOf(ctx, f)).toBe(m);
  expect(ctx.humans.campId[f]).toBe(ctx.humans.campId[m]);
});
test('a man does not court a woman who is nursing', () => {
  const ctx = arena(); const k = foundCamp(ctx, 50, 50); ctx.camps.store[k] = 500;
  const f = person(ctx, k, 25, 50, 50, 0), m = person(ctx, k, 28, 56, 50, 1), baby = person(ctx, k, 1, 50, 50);
  ctx.humans.nurseSlot[f] = baby; ctx.humans.nurseId[f] = ctx.c.id[baby]; ctx.humans.nurseUntil[f] = 1e7;
  for (let n = 0; n < 300; n++) expect(decideHuman(ctx, m)).not.toBe(Action.Mate);
  ctx.humans.nurseId[f] = 0;
  let courted = false; for (let n = 0; n < 300 && !courted; n++) courted = decideHuman(ctx, m) === Action.Mate;
  expect(courted).toBe(true);
});
test('a ten-year-old goes out with an adult who is gathering, and learns faster for it', () => {
  const ctx = arena(); const k = foundCamp(ctx, 50, 50);
  const adult = person(ctx, k, 40, 60, 50, 0), kid = person(ctx, k, 10, 51, 50);
  ctx.c.action[adult] = Action.Gather; ctx.c.tx[adult] = 60; ctx.c.ty[adult] = 50; ctx.humans.skill[adult] = 0.9; ctx.humans.skill[kid] = 0.05;
  expect(decideHuman(ctx, kid)).toBe(Action.Gather);
  expect(Math.abs(ctx.c.tx[kid] - 60)).toBeLessThan(3);
  ctx.c.x[kid] = 59.5; ctx.c.tx[kid] = 59.5; ctx.c.ty[kid] = 50; calm(ctx); ctx.hash.rebuild(ctx.c);
  for (let t = 0; t < 24; t++) { ctx.tick++; ctx.c.nextDecide[kid] = 1e9; ctx.humans.carry[kid] = 0; ctx.world.forage.fill(0.8); ctx.c.energy[kid] = 0.9; stepHuman(ctx, kid); }
  expect(ctx.humans.skill[kid]).toBeGreaterThan(0.06);
});
test('a newborn fawn lies still where it was born, even with a lion walking past', () => {
  const ctx = arena(); const f = put(ctx, DEER, 50, 50, false); ctx.c.parentIdA[f] = 4242;
  put(ctx, LION, 54, 50); calm(ctx);
  for (let t = 0; t < 40; t++) { ctx.tick++; ctx.hash.rebuild(ctx.c); ctx.c.nextDecide[f] = 0; ctx.c.energy[f] = 0.7; ctx.c.water[f] = 0.8; stepCreature(ctx, f); }
  expect(ctx.c.x[f]).toBe(50); expect(ctx.c.y[f]).toBe(50); expect(ctx.c.action[f]).toBe(Action.Rest);
});
test('a hidden fawn is not found by a lion a few strides away', () => {
  const ctx = arena(); const f = put(ctx, DEER, 55, 50, false); ctx.c.parentIdA[f] = 4242;
  const l = put(ctx, LION, 50, 50); ctx.c.energy[l] = 0.05; ctx.hash.rebuild(ctx.c);
  decide(l, ctx);
  expect(ctx.c.targetId[l]).not.toBe(ctx.c.id[f]);
});
test('a rabbit with nothing pressing heads back to its warren', () => {
  const ctx = arena(); const r = put(ctx, RABBIT, 90, 50); ctx.c.homeX[r] = 50; ctx.c.homeY[r] = 50; ctx.c.flags[r] |= 32; // already past natal dispersal
  expect(decide(r, ctx)).toBe(Action.Wander);
  expect(ctx.c.tx[r]).toBeLessThan(60);
});
test('a fox kit old enough to leave the earth trails its mother', () => {
  const ctx = arena(); const mum = put(ctx, FOX, 60, 50); ctx.c.sex[mum] = 0;
  const kit = put(ctx, FOX, 50, 50, false); ctx.c.parentIdA[kit] = ctx.c.id[mum]; ctx.c.age[kit] = 400; ctx.c.homeX[kit] = 50; ctx.c.homeY[kit] = 50;
  expect(decide(kit, ctx)).toBe(Action.Wander);
  expect(ctx.c.tx[kit]).toBeCloseTo(60, 0);
});
test('a doe with a fawn stands up to a fox', () => {
  const ctx = arena(); const doe = put(ctx, DEER, 50, 50); ctx.c.sex[doe] = 0;
  const fawn = put(ctx, DEER, 51, 50, false); ctx.c.parentIdA[fawn] = ctx.c.id[doe];
  put(ctx, FOX, 55, 50); ctx.hash.rebuild(ctx.c);
  expect(decide(doe, ctx)).toBe(Action.Defend);
});
test('homes and carers survive save and load exactly', () => {
  const a = new Sim(8, { w: 128, h: 128, capacity: 6000 }); a.step(700);
  const b = deserialize(serialize(a));
  expect(Array.from(b.creatures.homeX)).toEqual(Array.from(a.creatures.homeX));
  expect(Array.from(b.ctx.humans.carerId)).toEqual(Array.from(a.ctx.humans.carerId));
  a.step(300); b.step(300); expect(b.stateHash()).toBe(a.stateHash());
}, 120000);
