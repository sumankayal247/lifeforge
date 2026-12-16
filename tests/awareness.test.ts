import { test, expect } from 'vitest';
import { World } from '../src/sim/world';
import { makeContext, spawnCreature, SimContext } from '../src/sim/context';
import { Rng } from '../src/sim/rng';
import { Action } from '../src/sim/actions';
import { RABBIT, DEER, LION } from '../src/sim/species';
import { decide, stepCreature } from '../src/sim/ai';
import { act } from '../src/sim/behaviors';
import { Gene } from '../src/sim/genetics';
import { spawnHuman, decideHuman, actHuman, foundCamp, stepHuman } from '../src/sim/humans';
import { MEM_WATER } from '../src/sim/memory';
import { TICKS_PER_YEAR as Y } from '../src/sim/plants';
import { herdPull } from '../src/sim/social';

function arena(): SimContext {
  const w = new World(160, 160); w.fertility.fill(0.6); w.soil.fill(0.6); w.moisture.fill(0.6); w.temperature.fill(0.6); w.plant.fill(0.3);
  w.forage.fill(0.8); w.forageCap.fill(1);
  const ctx = makeContext(w, 500, new Rng(6)); ctx.tick = 1236; return ctx; // midday, outside the deer rut
}
function put(ctx: SimContext, sp: number, x: number, y: number, sex = 0) {
  const i = spawnCreature(ctx, sp, x, y); ctx.c.genes.fill(127, i * 24, i * 24 + 24); ctx.c.sex[i] = sex;
  ctx.c.energy[i] = 0.9; ctx.c.water[i] = 0.95; ctx.c.nextDecide[i] = 1e9; ctx.hash.rebuild(ctx.c); return i;
}
function person(ctx: SimContext, camp: number, age: number, x: number, y: number, sex = 1) {
  const i = spawnHuman(ctx, x, y, age * Y, sex, camp); ctx.c.energy[i] = 0.9; ctx.c.water[i] = 0.95; ctx.c.genes.fill(127, i * 24, i * 24 + 24); ctx.humans.traits.fill(128, i * 5, i * 5 + 5); ctx.hash.rebuild(ctx.c); return i;
}

test('prey watch a lion that is walking about in the distance, and bolt when it rushes', () => {
  const ctx = arena(); const d = put(ctx, DEER, 60, 60), l = put(ctx, LION, 69, 60);
  expect(decide(d, ctx)).toBe(Action.Watch);
  ctx.c.action[l] = Action.Hunt;
  expect(decide(d, ctx)).toBe(Action.Flee);
});
test('prey bolt from a walking lion that comes too close', () => {
  const ctx = arena(); const d = put(ctx, DEER, 60, 60); put(ctx, LION, 64, 60);
  expect(decide(d, ctx)).toBe(Action.Flee);
});
test('a deer that has not seen the lion runs because another deer snorted, but not before the sound arrives', () => {
  const ctx = arena(); const a = put(ctx, DEER, 60, 60), b = put(ctx, DEER, 52, 60), l = put(ctx, LION, 64, 60);
  ctx.c.action[l] = Action.Hunt;
  decide(a, ctx);
  expect(ctx.c.action[b]).not.toBe(Action.Flee);
  expect(ctx.c.alarmDue[b]).toBe(ctx.tick + 1);
  ctx.c.alive[l] = 0; // it never sees the lion itself
  ctx.tick++; ctx.hash.rebuild(ctx.c); stepCreature(ctx, b);
  expect(ctx.c.action[b]).toBe(Action.Flee);
  const x0 = ctx.c.x[b]; ctx.tick++; act(ctx, b);
  expect(ctx.c.x[b]).toBeLessThan(x0);
});
test('a rabbit thump does not carry as far as a deer snort', () => {
  const ctx = arena(); const a = put(ctx, RABBIT, 60, 60), near = put(ctx, RABBIT, 58, 60), far = put(ctx, RABBIT, 50, 60), l = put(ctx, LION, 63, 60);
  ctx.c.action[l] = Action.Hunt; decide(a, ctx);
  expect(ctx.c.alarmDue[near]).toBeGreaterThan(0); expect(ctx.c.alarmDue[far]).toBe(0);
});
test('does and young are drawn to the herd; a stag outside the rut is not', () => {
  const ctx = arena(); const doe = put(ctx, DEER, 60, 60, 0), stag = put(ctx, DEER, 60, 61, 1);
  for (let k = 0; k < 6; k++) put(ctx, DEER, 70 + (k % 3), 59 + (k >> 1), 0);
  ctx.c.genes.fill(230, doe * 24 + Gene.Social * 2, doe * 24 + Gene.Social * 2 + 2);
  const p = herdPull(ctx, doe);
  expect(p).not.toBeNull(); expect(p!.x).toBeGreaterThan(66);
  expect(herdPull(ctx, stag)).toBeNull();
});
test('a fleeing deer bends its run toward thick cover', () => {
  const ctx = arena(); ctx.world.plant.fill(0.02);
  for (let y = 62; y < 90; y++) for (let x = 40; x < 58; x++) ctx.world.plant[y * 160 + x] = 1;
  const d = put(ctx, DEER, 60, 60);
  ctx.c.action[d] = Action.Flee; ctx.c.targetSlot[d] = -1; ctx.c.tx[d] = 66; ctx.c.ty[d] = 60;
  act(ctx, d);
  expect(ctx.c.x[d]).toBeLessThan(60); expect(ctx.c.y[d]).toBeGreaterThan(60.3);
});
test('adults with others beside them turn on a lion; a child runs; someone alone runs', () => {
  const ctx = arena(); const k = foundCamp(ctx, 60, 60);
  const a = person(ctx, k, 30, 60, 60); person(ctx, k, 28, 61, 60); person(ctx, k, 35, 60, 61); const kid = person(ctx, k, 9, 59, 60);
  put(ctx, LION, 65, 60);
  expect(decideHuman(ctx, a)).toBe(Action.Defend);
  expect(decideHuman(ctx, kid)).toBe(Action.Flee);
  const lone = person(ctx, k, 30, 120, 120); put(ctx, LION, 126, 120);
  expect(decideHuman(ctx, lone)).toBe(Action.Flee);
});
test('a parent goes for a lion that is after their child, even alone', () => {
  const ctx = arena(); const k = foundCamp(ctx, 60, 60);
  const mum = person(ctx, k, 30, 60, 60, 0), kid = person(ctx, k, 6, 64, 60), l = put(ctx, LION, 67, 60);
  ctx.humans.kin[kid * 6] = ctx.c.id[mum];
  ctx.c.action[l] = Action.Hunt; ctx.c.targetSlot[l] = kid; ctx.c.targetId[l] = ctx.c.id[kid];
  expect(decideHuman(ctx, mum)).toBe(Action.Defend);
});
test('a shout brings people who had not noticed the lion', () => {
  const ctx = arena(); const k = foundCamp(ctx, 60, 60);
  const a = person(ctx, k, 30, 60, 60), far = person(ctx, k, 28, 48, 60);
  put(ctx, LION, 65, 60);
  decideHuman(ctx, a);
  expect(ctx.c.alarmDue[far]).toBe(ctx.tick + 1);
});
test('a lion loses its nerve when several armed adults close on it', () => {
  const ctx = arena(); const k = foundCamp(ctx, 60, 60);
  for (let n = 0; n < 3; n++) { const p = person(ctx, k, 30, 63, 59 + n); ctx.c.action[p] = Action.Defend; }
  const l = put(ctx, LION, 60, 60); ctx.c.energy[l] = 0.2;
  expect(decide(l, ctx)).toBe(Action.Flee);
});
test('people sitting together at night talk, and pass on where water is', () => {
  const ctx = arena(); ctx.tick = 1220; // 20:00, round the fire
  const k = foundCamp(ctx, 60, 60); ctx.camps.store[k] = 500;
  const a = person(ctx, k, 30, 60, 60), b = person(ctx, k, 40, 61, 60);
  ctx.humans.traits.fill(255); ctx.mem.remember(a, MEM_WATER, 9, 9, 1);
  let talked = false;
  for (let n = 0; n < 40 && !talked; n++) if (decideHuman(ctx, a) === Action.Talk) { talked = true; for (let t = 0; t < 4; t++) { ctx.tick++; actHuman(ctx, a); } }
  expect(talked).toBe(true);
  expect(ctx.mem.recall(b, MEM_WATER)).not.toBeNull();
  void stepHuman;
});
