import { test, expect } from 'vitest';
import { World } from '../src/sim/world';
import { makeContext, spawnCreature, SimContext } from '../src/sim/context';
import { Rng } from '../src/sim/rng';
import { Action } from '../src/sim/actions';
import { SPECIES, RABBIT, DEER, LION, HUMAN, inBreedingWindow } from '../src/sim/species';
import { decide } from '../src/sim/ai';
import { move, waterNear } from '../src/sim/behaviors';
import { metabolize } from '../src/sim/lifecycle';
import { markSalt, wetness, vision } from '../src/sim/environment';
import { growPlants } from '../src/sim/plants';
import { Sim } from '../src/sim/sim';
import { serialize, deserialize } from '../src/persist/save';

function arena(tick = 1236): SimContext {
  const w = new World(96, 96); w.fertility.fill(0.6); w.soil.fill(0.6); w.moisture.fill(0.6); w.temperature.fill(0.6); w.plant.fill(0.3); w.nutrients.fill(1); w.elevation.fill(0.6);
  const ctx = makeContext(w, 500, new Rng(15)); ctx.tick = tick; return ctx;
}
function put(ctx: SimContext, sp: number, x: number, y: number) {
  const i = spawnCreature(ctx, sp, x, y); ctx.c.genes.fill(127, i * 24, i * 24 + 24); ctx.c.flags[i] |= 32;
  ctx.c.energy[i] = 0.9; ctx.c.water[i] = 0.95; ctx.c.nextDecide[i] = 1e9; ctx.hash.rebuild(ctx.c); return i;
}

test('deer rut in late autumn, so fawns arrive in late spring', () => {
  const win = SPECIES[DEER].breeding!;
  expect(inBreedingWindow(win, 0.86)).toBe(true);
  expect(inBreedingWindow(win, 0.65)).toBe(false);
  const birth = (0.86 + SPECIES[DEER].gestation / 2880) % 1;
  expect(birth).toBeGreaterThan(0.3); expect(birth).toBeLessThan(0.5);
});
test('the sea is salt; a river running into it and a lake inland are fresh', () => {
  const w = new World(64, 64); w.elevation.fill(0.6);
  for (let y = 0; y < 64; y++) for (let x = 0; x < 16; x++) { w.water[y * 64 + x] = 1; w.elevation[y * 64 + x] = 0.1; }
  for (let x = 16; x < 50; x++) w.water[30 * 64 + x] = 1;
  w.water[50 * 64 + 50] = 1;
  markSalt(w, 0.25);
  expect(w.salt[10 * 64 + 5]).toBe(1); expect(w.salt[30 * 64 + 35]).toBe(0); expect(w.salt[50 * 64 + 50]).toBe(0);
});
test('an animal at the seashore cannot drink there', () => {
  const ctx = arena();
  for (let y = 0; y < 96; y++) for (let x = 0; x < 20; x++) { ctx.world.water[y * 96 + x] = 1; ctx.world.salt[y * 96 + x] = 1; }
  expect(waterNear(ctx, 20.5, 40, 1.6)).toBe(false);
  ctx.world.water[40 * 96 + 22] = 1;
  expect(waterNear(ctx, 20.5, 40, 1.6)).toBe(true);
});
test('people are nearly blind on a dark night, deer less so, lions not at all', () => {
  const noon = 12, dark = 0; // tick 0 is midnight at new moon
  expect(vision(HUMAN, dark)).toBeLessThan(vision(HUMAN, noon) * 0.35);
  expect(vision(DEER, dark)).toBeGreaterThan(vision(HUMAN, dark));
  expect(vision(DEER, dark)).toBeLessThan(1);
  expect(vision(LION, dark)).toBe(1);
  expect(vision(HUMAN, 5 * 24)).toBeGreaterThan(vision(HUMAN, dark)); // full moon helps
});
test('the same rush is seen at noon and missed in the dark', () => {
  const flees = (tick: number) => { const ctx = arena(tick); const r = put(ctx, RABBIT, 40, 40), l = put(ctx, LION, 46.3, 40); ctx.c.action[l] = Action.Hunt; return decide(r, ctx) === Action.Flee; };
  expect(flees(1236)).toBe(true); expect(flees(10 * 240)).toBe(false);
});
test('a peckish lion sleeps through the afternoon and hunts after dark', () => {
  const choice = (tick: number) => { const ctx = arena(tick); const l = put(ctx, LION, 40, 40); put(ctx, DEER, 46, 40); ctx.c.energy[l] = 0.5; ctx.hash.rebuild(ctx.c); return decide(l, ctx); };
  expect([Action.Hunt, Action.Stalk]).not.toContain(choice(1238));
  expect([Action.Hunt, Action.Stalk]).toContain(choice(1247));
});
test('weather comes in wet and dry spells, the same every time for the same seed', () => {
  const series = Array.from({ length: 600 }, (_, d) => wetness(7, d * 24));
  expect(series).toEqual(Array.from({ length: 600 }, (_, d) => wetness(7, d * 24)));
  expect(Math.min(...series)).toBeLessThan(0.25); expect(Math.max(...series)).toBeGreaterThan(0.75);
  expect(Math.abs(wetness(7, 2400) - wetness(7, 2424))).toBeLessThan(0.25);
});
test('grass grows far less in a drought', () => {
  const grown = (wet: number) => { const w = arena().world; w.plant.fill(0.1); growPlants(w, 1440, 8, wet); return w.plant[500] - 0.1; };
  expect(grown(0.05)).toBeLessThan(grown(0.9) * 0.5);
});
test('a deer wades a narrow river; a rabbit will not; nobody walks into a lake', () => {
  const cross = (sp: number, width: number) => {
    const ctx = arena();
    for (let y = 0; y < 96; y++) for (let x = 40; x < 40 + width; x++) ctx.world.water[y * 96 + x] = 1;
    const i = put(ctx, sp, 39.5, 48);
    for (let t = 0; t < 40; t++) move(ctx, i, 75, 48, 1);
    return ctx.c.x[i];
  };
  expect(cross(DEER, 1)).toBeGreaterThan(42);
  expect(cross(RABBIT, 1)).toBeLessThan(40);
  expect(cross(DEER, 12)).toBeLessThan(42.5);
});
test('a deer puts on fat in autumn', () => {
  const ctx = arena(Math.floor(0.72 * 2880)); const d = put(ctx, DEER, 40, 40); ctx.rng.next = () => 0.999999;
  for (let t = 0; t < 200; t++) { ctx.c.energy[d] = 0.9; ctx.c.water[d] = 1; metabolize(ctx, d); }
  expect(ctx.c.fat[d]).toBeGreaterThan(0.1);
});
test('in a hard winter the deer with fat on it outlives the one without', () => {
  const hours = (fat: number) => {
    const ctx = arena(60); const d = put(ctx, DEER, 40, 40); ctx.rng.next = () => 0.999999; ctx.c.fat[d] = fat; ctx.c.energy[d] = 0.3;
    let t = 0; while (ctx.c.alive[d] && t < 5000) { ctx.c.water[d] = 1; metabolize(ctx, d); t++; }
    return t;
  };
  expect(hours(1)).toBeGreaterThan(hours(0) + 60);
});
test('fat survives save and load exactly', () => {
  const a = new Sim(4, { w: 64, h: 64, capacity: 3000 }); a.step(500); a.creatures.fat[0] = 0.5;
  const b = deserialize(serialize(a));
  expect(Array.from(b.creatures.fat)).toEqual(Array.from(a.creatures.fat));
  expect(Array.from(b.world.salt)).toEqual(Array.from(a.world.salt));
  a.step(300); b.step(300); expect(b.stateHash()).toBe(a.stateHash());
}, 60000);
