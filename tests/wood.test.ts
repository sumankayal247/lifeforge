import { test, expect } from 'vitest';
import { World } from '../src/sim/world';
import { makeContext, spawnCreature, SimContext } from '../src/sim/context';
import { Rng } from '../src/sim/rng';
import { Action } from '../src/sim/actions';
import { LION } from '../src/sim/species';
import { attackChance } from '../src/sim/behaviors';
import { plantAt, floraTick, OAK, PINE } from '../src/sim/flora';
import { spawnHuman, decideHuman, actHuman, foundCamp, Reason } from '../src/sim/humans';
import { woodTick, gatherBonus, huntBonus } from '../src/sim/wood';
import { Sim } from '../src/sim/sim';
import { serialize, deserialize } from '../src/persist/save';
import { TICKS_PER_YEAR as Y } from '../src/sim/plants';

function arena(tick = 1449) {
  const w = new World(128, 128);
  w.fertility.fill(0.6); w.soil.fill(0.6); w.moisture.fill(0.7); w.temperature.fill(0.6); w.forage.fill(0.8); w.forageCap.fill(1); w.freshDist.fill(5);
  const ctx = makeContext(w, 500, new Rng(4)); ctx.tick = tick; ctx.seed = 5;
  const k = foundCamp(ctx, 60, 60); ctx.camps.store[k] = 200; ctx.camps.residents[k] = 1; ctx.camps.hut[k] = 1;
  const p = spawnHuman(ctx, 60, 60, 30 * Y, 0, k); ctx.c.energy[p] = 0.9; ctx.c.water[p] = 0.95; ctx.hash.rebuild(ctx.c);
  return { ctx, k, p, f: ctx.flora };
}
function work(ctx: SimContext, p: number, n: number) { for (let t = 0; t < n; t++) { if (ctx.c.action[p] !== Action.Chop) break; actHuman(ctx, p); } }
function send(ctx: SimContext, p: number, x: number, y: number, why: Reason) {
  ctx.c.action[p] = Action.Chop; ctx.humans.reason[p] = why; ctx.c.x[p] = ctx.c.tx[p] = x + 0.5; ctx.c.y[p] = ctx.c.ty[p] = y + 0.5;
}
test('branches build up under a living tree', () => {
  const { ctx, f } = arena(); const s = plantAt(f, ctx.world, OAK, 40, 40, 1);
  for (let d = 0; d < 120; d++) { ctx.tick += 24; floraTick(ctx); }
  expect(f.wood[s]).toBeGreaterThan(0.3);
});
test('collecting fallen wood leaves the tree standing', () => {
  const { ctx, f, p } = arena(); const s = plantAt(f, ctx.world, OAK, 40, 40, 1); f.wood[s] = 2;
  send(ctx, p, 40, 40, Reason.Firewood); work(ctx, p, 60);
  expect(ctx.humans.wood[p]).toBeGreaterThan(1); expect(f.wood[s]).toBeLessThan(1); expect(f.id[s]).not.toBe(0);
});
test('felling a young tree removes it completely, no stump', () => {
  const { ctx, f, p } = arena(); const s = plantAt(f, ctx.world, PINE, 40, 40, 0.55); const cell = f.cell[s];
  send(ctx, p, 40, 40, Reason.Poles); work(ctx, p, 400);
  expect(f.at[cell]).toBe(0); expect(f.id[s]).toBe(0); expect(f.cover[cell]).toBe(0);
  expect(ctx.humans.poles[p]).toBeGreaterThan(1);
});
test('wood carried home goes on the camp pile', () => {
  const { ctx, k, p } = arena(); ctx.humans.wood[p] = 2.5; ctx.humans.poles[p] = 3;
  ctx.c.action[p] = Action.Haul; ctx.c.tx[p] = 60; ctx.c.ty[p] = 60; actHuman(ctx, p);
  expect(ctx.camps.wood[k]).toBeCloseTo(2.5); expect(ctx.camps.poles[k]).toBeCloseTo(3); expect(ctx.humans.wood[p]).toBe(0);
});
test('a camp with no firewood sends someone out for it', () => {
  const { ctx, f, p } = arena(); const s = plantAt(f, ctx.world, OAK, 66, 60, 1); f.wood[s] = 2;
  expect(decideHuman(ctx, p)).toBe(Action.Chop); expect(ctx.humans.reason[p]).toBe(Reason.Firewood);
  expect(Math.floor(ctx.c.tx[p])).toBe(66);
});
test('deadwood is preferred to cutting a live tree', () => {
  const { ctx, f, p } = arena(); plantAt(f, ctx.world, PINE, 62, 60, 0.55); const s = plantAt(f, ctx.world, OAK, 75, 60, 1); f.dead[s] = 1; f.wood[s] = 5;
  decideHuman(ctx, p);
  expect(ctx.c.action[p]).toBe(Action.Chop); expect(Math.floor(ctx.c.tx[p])).toBe(75);
});
test('a camp with a full woodpile does not', () => {
  const { ctx, k, f, p } = arena(); const s = plantAt(f, ctx.world, OAK, 66, 60, 1); f.wood[s] = 2; ctx.camps.wood[k] = 30; ctx.camps.poles[k] = 30;
  expect(decideHuman(ctx, p)).not.toBe(Action.Chop);
});
test('the fire burns through the pile, faster in winter', () => {
  const a = arena(Math.floor(0.5 * Y)), b = arena(Y);
  a.ctx.camps.wood[a.k] = b.ctx.camps.wood[b.k] = 10; woodTick(a.ctx); woodTick(b.ctx);
  expect(a.ctx.camps.wood[a.k]).toBeLessThan(10); expect(b.ctx.camps.wood[b.k]).toBeLessThan(a.ctx.camps.wood[a.k]);
});
test('huts wear out over a year or so', () => {
  const { ctx, k } = arena(); ctx.camps.hut[k] = 2;
  for (let d = 0; d < 120; d++) woodTick(ctx);
  expect(ctx.camps.hut[k]).toBeLessThan(1.3); expect(ctx.camps.hut[k]).toBeGreaterThan(0.2);
});
test('no poles, no building', () => {
  const { ctx, k, p } = arena(); ctx.c.action[p] = Action.Build; const before = ctx.camps.hut[k];
  actHuman(ctx, p); expect(ctx.camps.hut[k]).toBe(before);
  ctx.camps.poles[k] = 5; actHuman(ctx, p);
  expect(ctx.camps.hut[k]).toBeGreaterThan(before); expect(ctx.camps.poles[k]).toBeLessThan(5);
});
test('poles become spears and digging sticks, which wear out', () => {
  const { ctx, k, p } = arena(); ctx.camps.poles[k] = 5;
  const bare = [huntBonus(ctx, p), gatherBonus(ctx, p)]; woodTick(ctx); woodTick(ctx);
  expect(huntBonus(ctx, p)).toBeGreaterThan(bare[0]); expect(gatherBonus(ctx, p)).toBeGreaterThan(bare[1]);
  ctx.camps.poles[k] = 0; const t = ctx.camps.tools[k]; woodTick(ctx);
  expect(ctx.camps.tools[k]).toBeLessThan(t);
});
test('lions are less bold near a burning fire', () => {
  const { ctx, k, p } = arena(); const l = spawnCreature(ctx, LION, 62, 60); ctx.c.genes.fill(127); ctx.hash.rebuild(ctx.c);
  const dark = attackChance(ctx, l, p); ctx.camps.wood[k] = 5;
  expect(attackChance(ctx, l, p)).toBeLessThan(dark * 0.75);
});
test('wood, poles and tools survive a save', () => {
  const sim: any = new Sim(5, { w: 128, h: 128, capacity: 3000 }), c = sim.ctx;
  c.camps.wood[0] = 7.5; c.camps.poles[0] = 2; c.camps.tools[0] = 0.5; c.flora.wood[0] = 1.25; c.humans.wood[3] = 2;
  const b: any = deserialize(serialize(sim));
  expect([b.ctx.camps.wood[0], b.ctx.camps.poles[0], b.ctx.camps.tools[0], b.ctx.flora.wood[0], b.ctx.humans.wood[3]]).toEqual([7.5, 2, 0.5, 1.25, 2]);
});
