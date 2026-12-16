import { test, expect } from 'vitest';
import { World } from '../src/sim/world';
import { makeContext, spawnCreature, SimContext } from '../src/sim/context';
import { Rng } from '../src/sim/rng';
import { Action } from '../src/sim/actions';
import { RABBIT, DEER, LION, FOX } from '../src/sim/species';
import { decide } from '../src/sim/ai';
import { isActiveHour } from '../src/sim/rhythm';
import { die, CAUSE_PREDATION } from '../src/sim/lifecycle';
import { spawnHuman, decideHuman, foundCamp } from '../src/sim/humans';
import { TICKS_PER_YEAR as Y } from '../src/sim/plants';

function arena(hour: number): SimContext {
  const w = new World(160, 160); w.fertility.fill(0.6); w.soil.fill(0.6); w.moisture.fill(0.6); w.temperature.fill(0.6); w.plant.fill(0.6); w.forage.fill(0.8); w.forageCap.fill(1);
  const ctx = makeContext(w, 500, new Rng(71)); ctx.tick = 2400 + hour; return ctx;
}
function put(ctx: SimContext, sp: number) {
  let i = spawnCreature(ctx, sp, 80, 80);
  while (ctx.c.id[i] % 3 !== 1) i = spawnCreature(ctx, sp, 80, 80); // an individual with no early-bird or night-owl offset
  for (let j = 0; j < ctx.c.high; j++) if (j !== i && ctx.c.alive[j]) ctx.c.kill(j, 5);
  ctx.c.genes.fill(127, i * 24, i * 24 + 24); ctx.c.flags[i] |= 32; ctx.c.homeX[i] = 80; ctx.c.homeY[i] = 80;
  ctx.c.energy[i] = 0.6; ctx.c.water[i] = 0.95; ctx.hash.rebuild(ctx.c); return i;
}
function person(ctx: SimContext, camp: number, x: number) {
  const i = spawnHuman(ctx, x, 80, 30 * Y, 1, camp); ctx.c.energy[i] = 0.8; ctx.c.water[i] = 0.95;
  ctx.c.genes.fill(127, i * 24, i * 24 + 24); ctx.humans.traits.fill(128, i * 5, i * 5 + 5); ctx.hash.rebuild(ctx.c); return i;
}

test('each species keeps its own hours', () => {
  const at = (sp: number) => Array.from({ length: 24 }, (_, h) => isActiveHour(sp, h, 1));
  expect(at(DEER)[7]).toBe(true); expect(at(DEER)[18]).toBe(true); expect(at(DEER)[12]).toBe(false);
  expect(at(RABBIT)[20]).toBe(true); expect(at(RABBIT)[13]).toBe(false);
  expect(at(FOX)[2]).toBe(true); expect(at(FOX)[13]).toBe(false);
  expect(at(LION)[20]).toBe(true); expect(at(LION).filter(Boolean).length).toBeLessThanOrEqual(13);
});
for (const [name, sp] of [['deer', DEER], ['rabbit', RABBIT]] as const) {
  test(`a ${name} that is not very hungry rests at midday and feeds at dusk`, () => {
    let ctx = arena(12); expect(decide(put(ctx, sp), ctx)).toBe(Action.Rest);
    ctx = arena(19); expect(decide(put(ctx, sp), ctx)).toBe(Action.Graze);
  });
}
test('a starving deer eats whatever the hour', () => {
  const ctx = arena(12); const d = put(ctx, DEER); ctx.c.energy[d] = 0.1;
  expect(decide(d, ctx)).toBe(Action.Graze);
});
test('a fed lion lies up in the afternoon', () => {
  const ctx = arena(14); const l = put(ctx, LION);
  expect(decide(l, ctx)).toBe(Action.Rest);
});
test('people sleep at night when they are at camp', () => {
  const ctx = arena(2); const k = foundCamp(ctx, 80, 80); const p = person(ctx, k, 83);
  expect(decideHuman(ctx, p)).toBe(Action.Rest);
});
test('someone still out after dark walks home first', () => {
  const ctx = arena(23); const k = foundCamp(ctx, 80, 80); const p = person(ctx, k, 130);
  expect(decideHuman(ctx, p)).toBe(Action.Haul);
});
test('but a parched person gets up to drink', () => {
  const ctx = arena(2); for (let y = 0; y < 160; y++) ctx.world.water[y * 160 + 90] = 1;
  const k = foundCamp(ctx, 80, 80); const p = person(ctx, k, 84); ctx.c.water[p] = 0.2;
  expect(decideHuman(ctx, p)).toBe(Action.Drink);
});
test('butchering is a daytime job for when the camp is actually short of food', () => {
  const choice = (hour: number, store: number) => {
    const ctx = arena(hour); const k = foundCamp(ctx, 80, 80); ctx.camps.store[k] = store; ctx.camps.residents[k] = 10;
    const d = spawnCreature(ctx, DEER, 86, 80); die(ctx, d, CAUSE_PREDATION);
    return decideHuman(ctx, person(ctx, k, 82));
  };
  expect(choice(10, 0)).toBe(Action.Butcher);
  expect(choice(10, 45)).not.toBe(Action.Butcher);
  expect(choice(1, 0)).not.toBe(Action.Butcher);
});
