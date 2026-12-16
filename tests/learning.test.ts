import { test, expect } from 'vitest';
import { World } from '../src/sim/world';
import { makeContext, spawnCreature, SimContext } from '../src/sim/context';
import { Rng } from '../src/sim/rng';
import { Action } from '../src/sim/actions';
import { DEER, LION } from '../src/sim/species';
import { decide } from '../src/sim/ai';
import { survivedAttack, witnessKill, inheritLessons, forgetting, falseAlarm } from '../src/sim/learning';
import { stepGestation } from '../src/sim/lifecycle';
import { Sim } from '../src/sim/sim';
import { serialize, deserialize } from '../src/persist/save';

function arena(): SimContext {
  const w = new World(96, 96); w.fertility.fill(0.6); w.soil.fill(0.6); w.moisture.fill(0.6); w.temperature.fill(0.6); w.plant.fill(0.3);
  const ctx = makeContext(w, 500, new Rng(41)); ctx.tick = 1236; return ctx;
}
function put(ctx: SimContext, sp: number, x: number, y: number) {
  const i = spawnCreature(ctx, sp, x, y); ctx.c.genes.fill(127, i * 24, i * 24 + 24); ctx.c.flags[i] |= 32;
  ctx.c.energy[i] = 0.9; ctx.c.water[i] = 0.95; ctx.c.nextDecide[i] = 1e9; ctx.hash.rebuild(ctx.c); return i;
}

test('a deer that survives being attacked in the open becomes warier and likes cover more', () => {
  const ctx = arena(); const d = put(ctx, DEER, 40, 40);
  survivedAttack(ctx, d);
  expect(ctx.c.wary[d]).toBeGreaterThan(0.05); expect(ctx.c.coverLove[d]).toBeGreaterThan(0.05);
});
test('deer that see another deer killed learn from it; deer far away do not', () => {
  const ctx = arena(); const victim = put(ctx, DEER, 40, 40), near = put(ctx, DEER, 45, 40), far = put(ctx, DEER, 85, 85);
  witnessKill(ctx, victim);
  expect(ctx.c.wary[near]).toBeGreaterThan(0); expect(ctx.c.wary[far]).toBe(0);
});
test('the lesson changes behaviour: a wary deer bolts from a lion that a naive deer only watches', () => {
  const choice = (wary: number) => { const ctx = arena(); const d = put(ctx, DEER, 40, 40); put(ctx, LION, 48.3, 40); ctx.c.wary[d] = wary; return decide(d, ctx); };
  expect(choice(0)).toBe(Action.Watch);
  expect(choice(0.9)).toBe(Action.Flee);
});
test('running for nothing while hungry teaches the opposite', () => {
  const ctx = arena(); const d = put(ctx, DEER, 40, 40); ctx.c.wary[d] = 0.5;
  falseAlarm(ctx, d);
  expect(ctx.c.wary[d]).toBeLessThan(0.5);
});
test('lessons stay within bounds however many times they are repeated, and fade with time', () => {
  const ctx = arena(); const d = put(ctx, DEER, 40, 40);
  for (let n = 0; n < 1000; n++) survivedAttack(ctx, d);
  expect(ctx.c.wary[d]).toBeLessThanOrEqual(1);
  const peak = ctx.c.wary[d];
  for (let day = 0; day < 30; day++) forgetting(ctx, d);
  expect(ctx.c.wary[d]).toBeLessThan(peak * 0.9); expect(ctx.c.wary[d]).toBeGreaterThan(peak * 0.4);
});
test('a fawn starts life with much of what its mother learned, and is one generation on', () => {
  const ctx = arena(); const mum = put(ctx, DEER, 40, 40);
  ctx.c.wary[mum] = 0.8; ctx.c.coverLove[mum] = -0.5; ctx.c.gen[mum] = 3;
  ctx.c.gest[mum] = 1; ctx.c.energy[mum] = 1; ctx.hash.rebuild(ctx.c);
  stepGestation(ctx, mum);
  let kid = -1; ctx.c.forEachAlive(i => { if (ctx.c.parentIdA[i] === ctx.c.id[mum]) kid = i; });
  expect(kid).toBeGreaterThanOrEqual(0);
  expect(ctx.c.wary[kid]).toBeGreaterThan(0.35); expect(ctx.c.wary[kid]).toBeLessThan(0.8);
  expect(ctx.c.coverLove[kid]).toBeLessThan(-0.2); expect(ctx.c.gen[kid]).toBe(4);
  void inheritLessons;
});
test('with learning switched off nobody learns anything', () => {
  const ctx = arena(); ctx.params.learning = false; const d = put(ctx, DEER, 40, 40), near = put(ctx, DEER, 42, 40);
  survivedAttack(ctx, d); witnessKill(ctx, d);
  expect(ctx.c.wary[d]).toBe(0); expect(ctx.c.wary[near]).toBe(0);
});
test('a slot reused by a new animal starts with a blank mind', () => {
  const ctx = arena(); const d = put(ctx, DEER, 40, 40); ctx.c.wary[d] = 1; ctx.c.gen[d] = 9;
  ctx.c.kill(d, 0); const e = ctx.c.spawn(DEER, 5, 5);
  expect(e).toBe(d); expect(ctx.c.wary[e]).toBe(0); expect(ctx.c.gen[e]).toBe(0);
});
test('what animals have learned survives save and load exactly', () => {
  const a = new Sim(4, { w: 64, h: 64, capacity: 3000 }); a.step(500); a.creatures.wary[0] = 0.4;
  const b = deserialize(serialize(a));
  expect(Array.from(b.creatures.wary)).toEqual(Array.from(a.creatures.wary));
  a.step(300); b.step(300); expect(b.stateHash()).toBe(a.stateHash());
}, 60000);
