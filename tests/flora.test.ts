import { test, expect } from 'vitest';
import { World } from '../src/sim/world';
import { makeContext, spawnCreature, SimContext } from '../src/sim/context';
import { Rng } from '../src/sim/rng';
import { Action } from '../src/sim/actions';
import { RABBIT, DEER, LION } from '../src/sim/species';
import { detectionRange } from '../src/sim/ai';
import { act } from '../src/sim/behaviors';
import { plantAt, floraTick, initFlora, browse, mastYear, SHRUB, PINE, OAK } from '../src/sim/flora';
import { spawnHuman, actHuman, foundCamp } from '../src/sim/humans';
import { Sim } from '../src/sim/sim';
import { serialize, deserialize } from '../src/persist/save';
import { TICKS_PER_YEAR as Y } from '../src/sim/plants';

function arena(): SimContext {
  const w = new World(96, 96); w.fertility.fill(0.7); w.soil.fill(0.7); w.moisture.fill(0.7); w.temperature.fill(0.6); w.nutrients.fill(2); w.elevation.fill(0.5);
  const ctx = makeContext(w, 500, new Rng(21)); ctx.tick = 1452; ctx.seed = 5; return ctx;
}
const days = (ctx: SimContext, n: number) => { for (let d = 0; d < n; d++) { ctx.tick += 24; floraTick(ctx); } };
function put(ctx: SimContext, sp: number, x: number, y: number) {
  const i = spawnCreature(ctx, sp, x, y); ctx.c.genes.fill(127, i * 24, i * 24 + 24);
  ctx.c.energy[i] = 0.5; ctx.c.water[i] = 0.95; ctx.hash.rebuild(ctx.c); return i;
}

test('a sapling grows up', () => {
  const ctx = arena(); const s = plantAt(ctx.flora, ctx.world, SHRUB, 40, 40, 0.1);
  days(ctx, 120);
  expect(ctx.flora.size[s]).toBeGreaterThan(0.2);
});
test('a grown tree seeds the ground around it', () => {
  const ctx = arena(); plantAt(ctx.flora, ctx.world, PINE, 48, 48, 1);
  days(ctx, 900);
  expect(ctx.flora.id.filter(v => v > 0).length).toBeGreaterThan(6);
});
test('nothing sprouts in water, and only one plant holds a cell', () => {
  const ctx = arena();
  ctx.world.water.fill(1); expect(plantAt(ctx.flora, ctx.world, OAK, 10, 10, 0.5)).toBe(-1);
  ctx.world.water.fill(0); expect(plantAt(ctx.flora, ctx.world, OAK, 10, 10, 0.5)).toBeGreaterThanOrEqual(0);
  expect(plantAt(ctx.flora, ctx.world, PINE, 10, 10, 0.5)).toBe(-1);
});
test('browse line: deer keep a sapling down but cannot touch a grown tree', () => {
  const ctx = arena(); const young = plantAt(ctx.flora, ctx.world, OAK, 20, 20, 0.3), tall = plantAt(ctx.flora, ctx.world, OAK, 30, 30, 0.9);
  for (let n = 0; n < 30; n++) { browse(ctx, DEER, 20 + 20 * 96); browse(ctx, DEER, 30 + 30 * 96); }
  expect(ctx.flora.size[young]).toBeLessThan(0.22); expect(ctx.flora.size[tall]).toBeCloseTo(0.9, 5);
});
test('a rabbit can eat a seedling but not a sapling', () => {
  const ctx = arena(); const seedling = plantAt(ctx.flora, ctx.world, OAK, 20, 20, 0.08), sapling = plantAt(ctx.flora, ctx.world, OAK, 30, 30, 0.3);
  for (let n = 0; n < 30; n++) { browse(ctx, RABBIT, 20 + 20 * 96); browse(ctx, RABBIT, 30 + 30 * 96); }
  expect(ctx.flora.size[seedling]).toBeLessThan(0.05); expect(ctx.flora.size[sapling]).toBeCloseTo(0.3, 5);
});
test('grazing animals browse whatever young plant is under them', () => {
  const ctx = arena(); ctx.world.plant.fill(0.6); const s = plantAt(ctx.flora, ctx.world, SHRUB, 40, 40, 0.3);
  const d = put(ctx, DEER, 40.5, 40.5);
  for (let t = 0; t < 12; t++) { ctx.c.action[d] = Action.Graze; ctx.c.tx[d] = 40.5; ctx.c.ty[d] = 40.5; ctx.c.energy[d] = 0.5; act(ctx, d); }
  expect(ctx.flora.size[s]).toBeLessThan(0.3);
});
test('bushes carry berries in late summer and are bare in winter', () => {
  const ctx = arena(); const s = plantAt(ctx.flora, ctx.world, SHRUB, 40, 40, 1);
  ctx.tick = Math.floor(0.6 * Y); days(ctx, 12);
  const summer = ctx.flora.fruit[s];
  ctx.tick = Math.floor(0.98 * Y); days(ctx, 12);
  expect(summer).toBeGreaterThan(0.2); expect(ctx.flora.fruit[s]).toBeLessThan(summer * 0.3);
});
test('oaks mast together: a few heavy years among lean ones', () => {
  const years = Array.from({ length: 120 }, (_, y) => mastYear(5, y));
  const heavy = years.filter(Boolean).length;
  expect(heavy).toBeGreaterThan(8); expect(heavy).toBeLessThan(60);
});
test('a person gathering under a fruiting bush fills their pack from it', () => {
  const ctx = arena(); const k = foundCamp(ctx, 40, 40);
  const s = plantAt(ctx.flora, ctx.world, SHRUB, 40, 40, 1); ctx.flora.fruit[s] = 0.9;
  const p = spawnHuman(ctx, 40.5, 40.5, 30 * Y, 0, k); ctx.hash.rebuild(ctx.c);
  for (let t = 0; t < 8; t++) { ctx.c.action[p] = Action.Gather; ctx.c.tx[p] = 40.5; ctx.c.ty[p] = 40.5; actHuman(ctx, p); }
  expect(ctx.humans.carry[p]).toBeGreaterThan(0.05); expect(ctx.flora.fruit[s]).toBeLessThan(0.9);
});
test('trees hide prey from predators', () => {
  const ctx = arena(); const l = put(ctx, LION, 10, 50), open = put(ctx, DEER, 70, 20), hidden = put(ctx, DEER, 50, 70);
  for (const [dx, dy] of [[0, 0], [1, 0], [0, 1], [-1, 0], [0, -1]]) plantAt(ctx.flora, ctx.world, PINE, 50 + dx, 70 + dy, 1);
  expect(detectionRange(ctx, l, hidden)).toBeLessThan(detectionRange(ctx, l, open) * 0.8);
});
test('a new world starts with woods on it, the same woods for the same seed', () => {
  const a = new Sim(7, { w: 128, h: 128, capacity: 6000 }), b = new Sim(7, { w: 128, h: 128, capacity: 6000 });
  const n = a.ctx.flora.id.filter(v => v > 0).length;
  expect(n).toBeGreaterThan(400);
  expect(Array.from(b.ctx.flora.kind)).toEqual(Array.from(a.ctx.flora.kind));
  void initFlora;
}, 60000);
test('woods survive save and load exactly', () => {
  const a = new Sim(7, { w: 128, h: 128, capacity: 6000 }); a.step(500);
  const b = deserialize(serialize(a));
  expect(b.stateHash()).toBe(a.stateHash());
  expect(Array.from(b.ctx.flora.cover)).toEqual(Array.from(a.ctx.flora.cover));
  a.step(300); b.step(300); expect(b.stateHash()).toBe(a.stateHash());
}, 120000);
