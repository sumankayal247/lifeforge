import { test, expect } from 'vitest';
import { World } from '../src/sim/world';
import { makeContext, spawnCreature, SimContext } from '../src/sim/context';
import { Rng } from '../src/sim/rng';
import { Action } from '../src/sim/actions';
import { decide, detectionRange, stepCreature } from '../src/sim/ai';
import { Gene } from '../src/sim/genetics';
import { RABBIT, LION, DEER } from '../src/sim/species';
import { MEM_WATER } from '../src/sim/memory';

function arena(opts: { plant?: number; waterBelowX?: number } = {}): SimContext {
  const w = new World(48, 48);
  w.fertility.fill(0.6); w.soil.fill(0.6); w.moisture.fill(0.6); w.temperature.fill(0.6); w.plant.fill(opts.plant ?? 0.5); w.nutrients.fill(0.3);
  if (opts.waterBelowX) for (let y = 0; y < 48; y++) for (let x = 0; x < opts.waterBelowX; x++) { w.water[y * 48 + x] = 1; w.plant[y * 48 + x] = 0; }
  const ctx = makeContext(w, 500, new Rng(1)); ctx.tick = 108;
  return ctx;
}
function put(ctx: SimContext, sp: number, x: number, y: number, o: { energy?: number; water?: number; genes?: Partial<Record<Gene, number>> } = {}) {
  const i = spawnCreature(ctx, sp, x, y);
  ctx.c.energy[i] = o.energy ?? 0.9; ctx.c.water[i] = o.water ?? 0.9;
  for (const [g, v] of Object.entries(o.genes ?? {})) { const k = i * 24 + Number(g) * 2; ctx.c.genes[k] = v!; ctx.c.genes[k + 1] = v!; }
  ctx.hash.rebuild(ctx.c); return i;
}
const rebuild = (ctx: SimContext) => ctx.hash.rebuild(ctx.c);

test('starving herbivore with plants nearby grazes', () => {
  const ctx = arena(); const r = put(ctx, RABBIT, 24, 24, { energy: 0.15 });
  expect(decide(r, ctx)).toBe(Action.Graze);
});
test('thirsty herbivore drinks when water is in range', () => {
  const ctx = arena({ waterBelowX: 4 }); const r = put(ctx, RABBIT, 8, 24, { energy: 0.9, water: 0.1 });
  expect(decide(r, ctx)).toBe(Action.Drink);
});
test('a lion in sense range makes a fed rabbit flee instead of graze', () => {
  const ctx = arena(); const r = put(ctx, RABBIT, 24, 24, { energy: 0.6 }); put(ctx, LION, 28, 24, { energy: 0.9 });
  rebuild(ctx); expect(decide(r, ctx)).toBe(Action.Flee);
});
test('a bold lion hunts at lower hunger than a timid one (same inputs)', () => {
  const mk = (bold: number) => { const ctx = arena(); ctx.tick = 96; /* midnight: lions are night hunters */ const l = put(ctx, LION, 24, 24, { energy: 0.55, genes: { [Gene.Boldness]: bold } }); put(ctx, DEER, 29, 24); rebuild(ctx); return decide(l, ctx); };
  expect([Action.Hunt, Action.Stalk]).toContain(mk(255));
  expect([Action.Hunt, Action.Stalk]).not.toContain(mk(0));
});
test('a full lion ignores prey in range', () => {
  const ctx = arena(); const l = put(ctx, LION, 24, 24, { energy: 0.97 }); put(ctx, DEER, 28, 24); rebuild(ctx);
  expect(decide(l, ctx)).not.toBe(Action.Hunt);
});
test('plant cover shortens the range at which a predator detects prey', () => {
  const ctx = arena({ plant: 0 }); const l = put(ctx, LION, 10, 10);
  ctx.world.plant[ctx.world.idx(30, 10)] = 0.9;
  const open = put(ctx, RABBIT, 20, 20), hidden = put(ctx, RABBIT, 30, 10);
  expect(detectionRange(ctx, l, hidden)).toBeLessThan(detectionRange(ctx, l, open));
});
test('creature walks to a remembered water site when none is visible', () => {
  const ctx = arena({ waterBelowX: 2 }); for (let y = 0; y < 48; y++) for (let x = 0; x < 48; x++) ctx.world.moisture[y * 48 + x] = 1 - x / 48; // wetter toward the water
  const r = put(ctx, RABBIT, 40, 24, { energy: 0.9, water: 0.1 });
  // no memory and no sight: it follows the moisture gradient (toward the wet side) rather than standing still
  decide(r, ctx); expect(ctx.c.tx[r]).toBeLessThan(38);
  ctx.mem.remember(r, MEM_WATER, 2, 24, 1);
  expect(decide(r, ctx)).toBe(Action.Drink);
  expect(ctx.c.tx[r]).toBeLessThan(10);
});
test('social learning: a herd-mate learns a water site by sharing', () => {
  const ctx = arena(); const a = put(ctx, RABBIT, 10, 10), b = put(ctx, RABBIT, 11, 10);
  ctx.mem.remember(a, MEM_WATER, 3, 3, 1); ctx.mem.share(a, b, 0.8);
  const m = ctx.mem.recall(b, MEM_WATER); expect(m).not.toBeNull(); expect(m!.w).toBeCloseTo(0.8, 5);
});
test('memory evicts its weakest entry and decays away', () => {
  const ctx = arena(); const a = put(ctx, RABBIT, 10, 10);
  for (let k = 0; k < 6; k++) ctx.mem.remember(a, 0, k * 8, 1, 0.2 + k * 0.1);
  expect(ctx.mem.count(a)).toBe(4);
  for (let k = 0; k < 200; k++) ctx.mem.decay(a);
  expect(ctx.mem.count(a)).toBe(0);
});
test('decisions are event-driven: under 25% of creature-ticks call decide()', () => {
  const ctx = arena(); const rng = new Rng(9);
  for (let k = 0; k < 100; k++) put(ctx, RABBIT, rng.range(5, 43), rng.range(5, 43));
  ctx.stats.decisions = 0;
  for (let t = 0; t < 160; t++) { ctx.tick++; rebuild(ctx); ctx.c.forEachAlive(i => { ctx.c.energy[i] = 0.7; ctx.c.water[i] = 0.7; stepCreature(ctx, i); }); }
  expect(ctx.stats.decisions).toBeLessThan(0.25 * 160 * 100);
});

import { attackChance } from '../src/sim/behaviors';
test('predators catch juveniles far more easily than adults', () => {
  const ctx = arena(); const l = put(ctx, LION, 20, 20), adult = put(ctx, DEER, 24, 24), young = put(ctx, DEER, 24.5, 24); ctx.c.age[young] = 0;
  expect(attackChance(ctx, l, young)).toBeGreaterThan(attackChance(ctx, l, adult) * 1.8);
});
test('young animals notice a predator much later than adults (naive, small senses)', () => {
  const ctx = arena(); const adult = put(ctx, RABBIT, 24, 24, { energy: 0.6 }), young = put(ctx, RABBIT, 24, 30, { energy: 0.6 }); ctx.c.age[young] = 0;
  const lion = put(ctx, LION, 30.5, 27, { energy: 0.9 }); ctx.c.action[lion] = Action.Hunt; rebuild(ctx);
  expect(decide(adult, ctx)).toBe(Action.Flee); // lion ~6.7 cells away: inside an adult's alert range
  expect(decide(young, ctx)).not.toBe(Action.Flee);
});

import { waterNear } from '../src/sim/behaviors';
test('an animal on the bank of a one-cell-wide river can drink from it', () => {
  const ctx = arena();
  for (let y = 0; y < 48; y++) ctx.world.water[y * 48 + 20] = 1;
  for (const x of [21.05, 21.1, 21.5, 19.95, 19.4]) expect(waterNear(ctx, x, 24.5, 1.6), `x=${x}`).toBe(true);
  expect(waterNear(ctx, 26, 24.5, 1.6)).toBe(false);
});
