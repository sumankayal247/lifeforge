import { test, expect } from 'vitest';
import { World } from '../src/sim/world';
import { makeContext, spawnCreature, SimContext } from '../src/sim/context';
import { Rng } from '../src/sim/rng';
import { Action } from '../src/sim/actions';
import { RABBIT, DEER, LION, HUMAN, SPECIES } from '../src/sim/species';
import { act, separate, move } from '../src/sim/behaviors';
import { decide } from '../src/sim/ai';
import { Sim } from '../src/sim/sim';
import { serialize, deserialize } from '../src/persist/save';
import { TickClock, SPEEDS, DEFAULT_SPEED } from '../src/render/clock';

function arena(): SimContext {
  const w = new World(96, 96); w.fertility.fill(0.6); w.soil.fill(0.6); w.moisture.fill(0.6); w.temperature.fill(0.6);
  const ctx = makeContext(w, 500, new Rng(3)); ctx.tick = 12; return ctx;
}
function put(ctx: SimContext, sp: number, x: number, y: number) {
  const i = spawnCreature(ctx, sp, x, y); ctx.c.genes.fill(127, i * 24, i * 24 + 24); ctx.c.energy[i] = 0.9; ctx.c.water[i] = 0.9; ctx.hash.rebuild(ctx.c); return i;
}
function sprint(ctx: SimContext, i: number, ticks: number) {
  for (let t = 0; t < ticks; t++) { ctx.c.action[i] = Action.Flee; ctx.c.targetSlot[i] = -1; ctx.c.x[i] = 48; ctx.c.y[i] = 48; ctx.c.tx[i] = 40; ctx.c.ty[i] = 48; act(ctx, i); }
}

test('sprinting uses up stamina and resting restores it', () => {
  const ctx = arena(); const d = put(ctx, DEER, 48, 48);
  expect(ctx.c.stamina[d]).toBe(1);
  sprint(ctx, d, 3);
  const tired = ctx.c.stamina[d]; expect(tired).toBeLessThan(0.7);
  for (let t = 0; t < 6; t++) { ctx.c.action[d] = Action.Rest; act(ctx, d); }
  expect(ctx.c.stamina[d]).toBeGreaterThan(tired + 0.3);
});
test('lions tire faster than deer, and people outlast both', () => {
  const left = (sp: number) => { const ctx = arena(); const i = put(ctx, sp, 48, 48); sprint(ctx, i, 2); return ctx.c.stamina[i]; };
  expect(left(LION)).toBeLessThan(left(DEER)); expect(left(HUMAN)).toBeGreaterThan(left(DEER) + 0.2);
});
test('an exhausted animal is much slower than a fresh one', () => {
  const ctx = arena(); const d = put(ctx, DEER, 48, 48);
  move(ctx, d, 90, 48, 1); const fresh = ctx.c.vx[d];
  ctx.c.x[d] = 48; ctx.c.stamina[d] = 0; move(ctx, d, 90, 48, 1);
  expect(ctx.c.vx[d]).toBeLessThan(fresh * 0.6);
});
test('a spent predator breaks off the hunt', () => {
  const ctx = arena(); const l = put(ctx, LION, 48, 48); put(ctx, DEER, 53, 48);
  ctx.c.energy[l] = 0.2; ctx.hash.rebuild(ctx.c);
  expect([Action.Hunt, Action.Stalk]).toContain(decide(l, ctx));
  ctx.c.stamina[l] = 0.05;
  expect([Action.Hunt, Action.Stalk]).not.toContain(decide(l, ctx));
});
test('animals standing on the same spot move apart, without their velocity changing', () => {
  const ctx = arena(); const a = put(ctx, DEER, 48, 48), b = put(ctx, DEER, 48.05, 48);
  for (let n = 0; n < 8; n++) { ctx.hash.rebuild(ctx.c); separate(ctx, a); separate(ctx, b); }
  expect(Math.hypot(ctx.c.x[a] - ctx.c.x[b], ctx.c.y[a] - ctx.c.y[b])).toBeGreaterThan(0.45);
  expect(ctx.c.vx[a]).toBe(0);
});
test('nobody is nudged into water', () => {
  const ctx = arena();
  for (let y = 0; y < 96; y++) for (let x = 0; x < 48; x++) ctx.world.water[y * 96 + x] = 1;
  const a = put(ctx, DEER, 48.02, 48); put(ctx, DEER, 48.3, 48);
  for (let n = 0; n < 20; n++) { ctx.hash.rebuild(ctx.c); separate(ctx, a); }
  expect(ctx.c.x[a]).toBeGreaterThanOrEqual(48);
});
test('grazing animals stand still between moves', () => {
  const ctx = arena(); const d = put(ctx, RABBIT, 48, 48); let still = 0;
  for (let t = 0; t < 400; t++) { ctx.tick++; ctx.c.action[d] = Action.Wander; ctx.c.energy[d] = 0.9; act(ctx, d); if (ctx.c.vx[d] === 0 && ctx.c.vy[d] === 0) still++; }
  expect(still).toBeGreaterThan(120); expect(still).toBeLessThan(360);
});
test('a reused slot starts fresh', () => {
  const ctx = arena(); const d = put(ctx, DEER, 48, 48); ctx.c.stamina[d] = 0.1; ctx.c.pause[d] = 9;
  ctx.c.kill(d, 0); const e = ctx.c.spawn(RABBIT, 5, 5);
  expect(e).toBe(d); expect(ctx.c.stamina[e]).toBe(1); expect(ctx.c.pause[e]).toBe(0);
});
test('stamina and pauses survive save and load exactly', () => {
  const a = new Sim(4, { w: 64, h: 64, capacity: 3000 }); a.step(400);
  const b = deserialize(serialize(a));
  expect(Array.from(b.creatures.stamina)).toEqual(Array.from(a.creatures.stamina));
  a.step(300); b.step(300); expect(b.stateHash()).toBe(a.stateHash());
}, 60000);

test('default pacing matches WorldBox: a year in about 50 seconds, with 2x to 5x and a 40x sonic speed', () => {
  const base = SPEEDS[DEFAULT_SPEED].tps;
  expect(2880 / base).toBeCloseTo(50, 5);
  expect(SPEEDS.slice(DEFAULT_SPEED).map(v => Math.round(v.tps / base))).toEqual([1, 2, 3, 4, 5, 40]);
});
test('a slow speed is still there for watching one person: a day in five minutes', () => {
  expect(24 / SPEEDS[0].tps).toBeCloseTo(300, 5);
});
test('at five minutes a day, movement is spread over the whole 12.5 s between ticks', () => {
  const c = new TickClock(); c.setRate(SPEEDS[0].tps);
  c.onSnapshot(1, 1000);
  expect(c.alpha(1000 + 6250)).toBeCloseTo(0.5, 1);
  c.onSnapshot(2, 13500);
  expect(c.alpha(13500 + 3125)).toBeCloseTo(0.25, 1);
});
test('switching from slow to fast does not leave animals gliding at the old pace', () => {
  const c = new TickClock(); c.setRate(SPEEDS[0].tps);
  c.onSnapshot(1, 1000); c.onSnapshot(2, 13500);
  c.setRate(2);
  c.onSnapshot(3, 14000);
  expect(c.alpha(14000 + 600)).toBe(1);
});
test('interpolation advances across the real gap between ticks, and repeated snapshots of one tick do not reset it', () => {
  const c = new TickClock();
  expect(c.onSnapshot(10, 1000)).toBe(true);
  expect(c.onSnapshot(10, 1050)).toBe(false);
  expect(c.onSnapshot(11, 1500)).toBe(true);
  expect(c.onSnapshot(12, 2000)).toBe(true);
  c.onSnapshot(12, 2100); c.onSnapshot(12, 2200);
  expect(c.alpha(2250)).toBeGreaterThan(0.35); expect(c.alpha(2250)).toBeLessThan(0.65);
  expect(c.alpha(9000)).toBe(1);
  c.reset(); expect(c.alpha(9000)).toBe(1);
});
