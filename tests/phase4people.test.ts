import { test, expect } from 'vitest';
import { World } from '../src/sim/world';
import { makeContext, spawnCreature, SimContext } from '../src/sim/context';
import { Rng } from '../src/sim/rng';
import { Action } from '../src/sim/actions';
import { DEER, HUMAN } from '../src/sim/species';
import { EventKind as K } from '../src/sim/events';
import { spawnHuman, decideHuman, foundCamp, conceive, newcomerTick, partnerOf } from '../src/sim/humans';
import { describe as tell } from '../src/ui/narrative';
import { inTab } from '../src/ui/feed';
import { Sim } from '../src/sim/sim';
import { serialize, deserialize } from '../src/persist/save';
import { TICKS_PER_YEAR as Y } from '../src/sim/plants';

function arena(hour = 9): SimContext {
  const w = new World(160, 160); w.fertility.fill(0.6); w.soil.fill(0.6); w.moisture.fill(0.6); w.temperature.fill(0.6); w.plant.fill(0.4); w.forage.fill(0.8); w.forageCap.fill(1); w.freshDist.fill(5);
  const ctx = makeContext(w, 500, new Rng(91)); ctx.tick = 2400 + hour; return ctx;
}
function person(ctx: SimContext, camp: number, age: number, sex: number, x = 82, y = 80) {
  const i = spawnHuman(ctx, x, y, age * Y, sex, camp); ctx.c.energy[i] = 0.8; ctx.c.water[i] = 0.95;
  ctx.c.genes.fill(127, i * 24, i * 24 + 24); ctx.humans.traits.fill(128, i * 5, i * 5 + 5); ctx.c.nextDecide[i] = 1e9; ctx.hash.rebuild(ctx.c); return i;
}
function marry(ctx: SimContext, a: number, b: number) {
  const h = ctx.humans, c = ctx.c; h.partnerSlot[a] = b; h.partnerId[a] = c.id[b]; h.partnerSlot[b] = a; h.partnerId[b] = c.id[a];
}

// ---- the working day
test('a woman goes gathering where the other women are already gathering', () => {
  const ctx = arena(9); const k = foundCamp(ctx, 80, 80);
  const lead = person(ctx, k, 40, 0, 100, 100); ctx.c.action[lead] = Action.Gather; ctx.c.tx[lead] = 105; ctx.c.ty[lead] = 103;
  const w = person(ctx, k, 25, 0, 82, 80);
  expect(decideHuman(ctx, w)).toBe(Action.Gather);
  expect(Math.abs(ctx.c.tx[w] - 105)).toBeLessThanOrEqual(3); expect(Math.abs(ctx.c.ty[w] - 103)).toBeLessThanOrEqual(3);
});
test('a man joins another man who is already after a deer, on the same animal', () => {
  const ctx = arena(9); const k = foundCamp(ctx, 80, 80);
  const chosen = spawnCreature(ctx, DEER, 100, 96); spawnCreature(ctx, DEER, 86, 79);
  const first = person(ctx, k, 35, 1, 95, 92); ctx.c.action[first] = Action.Hunt; ctx.c.targetSlot[first] = chosen; ctx.c.targetId[first] = ctx.c.id[chosen];
  const second = person(ctx, k, 24, 1, 84, 80);
  expect(decideHuman(ctx, second)).toBe(Action.Hunt);
  expect(ctx.c.targetId[second]).toBe(ctx.c.id[chosen]);
});
test('in the heat of the day, with food in store, people rest at camp', () => {
  const ctx = arena(12); const k = foundCamp(ctx, 80, 80); ctx.camps.store[k] = 40; ctx.camps.residents[k] = 10;
  const p = person(ctx, k, 30, 0);
  expect(decideHuman(ctx, p)).toBe(Action.Rest);
});
test('but not if the store is empty', () => {
  const ctx = arena(12); const k = foundCamp(ctx, 80, 80); ctx.camps.residents[k] = 10;
  expect(decideHuman(ctx, person(ctx, k, 30, 0))).toBe(Action.Gather);
});
test('in the early evening whoever is still out comes home', () => {
  const ctx = arena(19); const k = foundCamp(ctx, 80, 80);
  const p = person(ctx, k, 30, 0, 130, 80);
  expect(decideHuman(ctx, p)).toBe(Action.Haul); expect(ctx.c.tx[p]).toBeCloseTo(80, 0);
});
// ---- outsiders
function lonely() {
  const ctx = arena(); const k = foundCamp(ctx, 80, 80);
  const mum = person(ctx, k, 45, 0), dad = person(ctx, k, 48, 1); marry(ctx, mum, dad);
  const son = person(ctx, k, 19, 1);
  ctx.humans.kin[son * 6] = ctx.c.id[mum]; ctx.humans.kin[son * 6 + 1] = ctx.c.id[dad];
  ctx.camps.residents[k] = 3; return { ctx, k, son };
}
const wait = (ctx: SimContext, checks: number) => { for (let n = 0; n < checks; n++) { ctx.tick += 240; newcomerTick(ctx); } };
test('when a young man has nobody he could marry, a young woman from another band eventually walks in', () => {
  const { ctx, k } = lonely(); wait(ctx, 80);
  const c = ctx.c; let who = -1; c.forEachAlive(i => { if (c.species[i] === HUMAN && ctx.humans.joinUntil[i]) who = i; });
  expect(who).toBeGreaterThanOrEqual(0);
  expect(c.sex[who]).toBe(0);
  expect(ctx.humans.campId[who]).toBe(ctx.camps.id[k]);
  expect(Math.min(c.x[who], c.y[who], 160 - c.x[who], 160 - c.y[who])).toBeLessThan(25);
  expect(Array.from(ctx.humans.kin.subarray(who * 6, who * 6 + 6))).toEqual([0, 0, 0, 0, 0, 0]);
  const e = ctx.events.toArray().find(x => x.kind === K.Newcomer)!;
  expect(tell(e, 160, 160)).toMatch(/walked in from another band/); expect(inTab('People', e)).toBe(true);
});
test('there is a settling-in time before she can pair with anyone', () => {
  const { ctx, k, son } = lonely();
  const her = person(ctx, k, 19, 0); ctx.humans.joinUntil[her] = ctx.tick + 500;
  expect(conceive(ctx, her, son)).toBe(false); expect(partnerOf(ctx, son)).toBe(-1);
  ctx.tick += 501; conceive(ctx, her, son);
  expect(partnerOf(ctx, son)).toBe(her);
});
test('nobody comes while there is already someone suitable', () => {
  const { ctx, k } = lonely(); person(ctx, k, 20, 0); const before = ctx.c.count;
  wait(ctx, 80); expect(ctx.c.count).toBe(before);
});
test('nobody comes if everyone is paired up', () => {
  const ctx = arena(); const k = foundCamp(ctx, 80, 80);
  marry(ctx, person(ctx, k, 30, 0), person(ctx, k, 32, 1));
  wait(ctx, 80); expect(ctx.c.count).toBe(2);
});
test('a band that has died out stays dead', () => {
  const ctx = arena(); foundCamp(ctx, 80, 80); wait(ctx, 80);
  expect(ctx.pop[HUMAN]).toBe(0);
});
test('arrivals are occasional: never two to the same camp within a season', () => {
  const { ctx } = lonely();
  let last = -1e9, seen = ctx.c.count;
  for (let n = 0; n < 200; n++) {
    ctx.tick += 240; newcomerTick(ctx);
    if (ctx.c.count > seen) {
      expect(ctx.tick - last).toBeGreaterThanOrEqual(120 * 24); last = ctx.tick;
      ctx.c.forEachAlive(i => { if (ctx.humans.joinUntil[i]) ctx.c.kill(i, 5); }); ctx.pop[HUMAN] = 3; seen = ctx.c.count;
    }
  }
  expect(last).toBeGreaterThan(0);
});
test('newcomers survive save and load exactly', () => {
  const a = new Sim(7, { w: 128, h: 128, capacity: 4000 }); a.step(300);
  a.ctx.humans.joinUntil[5] = 9999; a.ctx.camps.joinAt[0] = 777;
  const b = deserialize(serialize(a));
  expect(Array.from(b.ctx.humans.joinUntil)).toEqual(Array.from(a.ctx.humans.joinUntil));
  expect(Array.from(b.ctx.camps.joinAt)).toEqual(Array.from(a.ctx.camps.joinAt));
  a.step(500); b.step(500); expect(b.stateHash()).toBe(a.stateHash());
}, 120000);
