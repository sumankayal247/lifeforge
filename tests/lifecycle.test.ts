import { test, expect } from 'vitest';
import { World } from '../src/sim/world';
import { makeContext, spawnCreature, SimContext } from '../src/sim/context';
import { Rng } from '../src/sim/rng';
import { die, metabolize, tryMate, stepGestation, deathNutrients, diseaseStep, outbreakCheck, immigrationCheck, CAUSE_PREDATION } from '../src/sim/lifecycle';
import { EventKind, EventLog } from '../src/sim/events';
import { RABBIT, LION, SPECIES } from '../src/sim/species';
import { FLAG_INFECTED } from '../src/sim/creatures';

function arena(): SimContext {
  const w = new World(48, 48); w.fertility.fill(0.6); w.soil.fill(0.6); w.moisture.fill(0.6); w.temperature.fill(0.6); w.plant.fill(0.5); w.nutrients.fill(0.3);
  const ctx = makeContext(w, 2000, new Rng(2)); ctx.tick = 10; return ctx;
}
const sp = (ctx: SimContext, s: number, x: number, y: number) => { const i = spawnCreature(ctx, s, x, y); ctx.hash.rebuild(ctx.c); return i; };

test('0 energy loses health and starves to death', () => {
  const ctx = arena(); const r = sp(ctx, RABBIT, 10, 10); ctx.c.energy[r] = 0;
  for (let t = 0; t < 600 && ctx.c.alive[r]; t++) { ctx.c.water[r] = 1; metabolize(ctx, r); }
  expect(ctx.c.alive[r]).toBe(0); expect(ctx.c.cause[r]).toBe(1);
});
test('creature past max age dies of old age', () => {
  const ctx = arena(); const r = sp(ctx, RABBIT, 10, 10);
  ctx.c.age[r] = SPECIES[RABBIT].maxAge * 2; ctx.c.energy[r] = 1; ctx.c.water[r] = 1;
  for (let t = 0; t < 1000 && ctx.c.alive[r]; t++) { ctx.c.energy[r] = 1; ctx.c.water[r] = 1; metabolize(ctx, r); }
  expect(ctx.c.alive[r]).toBe(0); expect(ctx.c.cause[r]).toBe(0);
});
test('death returns mass-derived nutrients to its cell and leaves a carcass', () => {
  const ctx = arena(); const r = sp(ctx, LION, 10.5, 10.5); const cell = ctx.world.idx(10, 10);
  const before = ctx.world.nutrients[cell], want = deathNutrients(ctx, r);
  die(ctx, r, CAUSE_PREDATION);
  expect(Math.abs(ctx.world.nutrients[cell] - before - want) / want).toBeLessThan(0.01);
  expect(ctx.world.carcass[cell]).toBeGreaterThan(0); expect(ctx.world.danger[cell]).toBeGreaterThan(0);
});
test('a mating pair gives 1..litter offspring after gestation; children are juveniles; kin do not mate', () => {
  const ctx = arena(); ctx.tick = 1440; const f = sp(ctx, RABBIT, 10, 10), m = sp(ctx, RABBIT, 10.5, 10); // midsummer: inside the breeding window
  ctx.c.sex[f] = 0; ctx.c.sex[m] = 1; ctx.c.energy[f] = 1;
  let ok = false; for (let k = 0; k < 30 && !ok; k++) { ctx.c.gest[m] = 0; ok = tryMate(ctx, f, m); }
  expect(ok).toBe(true);
  const before = ctx.c.count;
  for (let t = 0; t < SPECIES[RABBIT].gestation * 1.3; t++) { ctx.c.energy[f] = 1; ctx.c.water[f] = 1; ctx.hash.rebuild(ctx.c); stepGestation(ctx, f); }
  const born = ctx.c.count - before;
  expect(born).toBeGreaterThanOrEqual(1); expect(born).toBeLessThanOrEqual(SPECIES[RABBIT].litter[1] + 1);
  let child = -1; ctx.c.forEachAlive(i => { if (ctx.c.parentIdA[i] === ctx.c.id[f]) child = i; });
  expect(child).toBeGreaterThanOrEqual(0); expect(ctx.c.age[child]).toBeLessThan(SPECIES[RABBIT].adultAge);
  // siblings (kinship 0.5) refuse
  const kids: number[] = []; ctx.c.forEachAlive(i => { if (ctx.c.parentIdA[i] === ctx.c.id[f]) kids.push(i); });
  if (kids.length >= 2) { ctx.c.sex[kids[0]] = 0; ctx.c.sex[kids[1]] = 1; ctx.c.age[kids[0]] = ctx.c.age[kids[1]] = 1e6; expect(tryMate(ctx, kids[0], kids[1])).toBe(false); }
});
test('extinction event fires exactly once when the last lion dies', () => {
  const ctx = arena(); const a = sp(ctx, LION, 5, 5), b = sp(ctx, LION, 6, 6);
  die(ctx, a, 0); expect(ctx.events.toArray().filter(e => e.kind === EventKind.Extinction).length).toBe(0);
  die(ctx, b, 0); expect(ctx.events.toArray().filter(e => e.kind === EventKind.Extinction).length).toBe(1);
});
test('EventLog keeps only the newest 50,000, ordered', () => {
  const log = new EventLog(50000);
  for (let t = 0; t < 50100; t++) log.push(t, EventKind.Extinction, 0, t, 0, 0, 0);
  const arr = log.toArray(); expect(arr.length).toBe(50000); expect(arr[0].a).toBe(100); expect(arr[49999].a).toBe(50099);
  for (let k = 1; k < arr.length; k++) expect(arr[k].tick).toBeGreaterThanOrEqual(arr[k - 1].tick);
});
test('births in one place and week aggregate into one event', () => {
  const log = new EventLog(100);
  for (let t = 0; t < 20; t++) log.push(100 + t, EventKind.Birth, 0, t, 0, 5, 5);
  expect(log.toArray().length).toBe(1); expect(log.toArray()[0].count).toBe(20);
});
test('an outbreak grows with density and dies out; a sparse population is not wiped', () => {
  const run = (spacing: number, n: number) => {
    const ctx = arena(); ctx.params.transmissibility = 0.05; const ids: number[] = [];
    for (let k = 0; k < n; k++) ids.push(spawnCreature(ctx, RABBIT, 5 + (k % 20) * spacing, 5 + Math.floor(k / 20) * spacing));
    ids.forEach(i => { ctx.c.energy[i] = 1; ctx.c.water[i] = 1; });
    for (let k = 0; k < 5; k++) ctx.c.setFlag(ids[k * 4], FLAG_INFECTED, true);
    let peak = 0;
    for (let t = 0; t < 1500; t++) { ctx.tick++; ctx.hash.rebuild(ctx.c); let inf = 0; ctx.c.forEachAlive(i => { ctx.c.energy[i] = 1; ctx.c.water[i] = 1; if (ctx.c.getFlag(i, FLAG_INFECTED)) { inf++; diseaseStep(ctx, i); } metabolize(ctx, i); }); peak = Math.max(peak, inf); }
    let inf = 0; ctx.c.forEachAlive(i => { if (ctx.c.getFlag(i, FLAG_INFECTED)) inf++; });
    return { peak, end: inf, alive: ctx.c.count, n };
  };
  const dense = run(1, 100), sparse = run(6, 100);
  expect(dense.peak).toBeGreaterThan(sparse.peak); expect(dense.peak).toBeGreaterThan(10);
  expect(sparse.alive).toBeGreaterThan(sparse.n * 0.5); // background predation and old age also kill some; disease alone must not wipe a sparse group
  expect(dense.end).toBeLessThan(dense.peak);
});
test('optional immigration (off by default) is logged as Migration and respects the delay', () => {
  const ctx = arena(); ctx.params.immigrationDelay = 100; ctx.params.autoImmigration = true; const a = sp(ctx, LION, 5, 5);
  die(ctx, a, 0);
  ctx.tick += 50; for (let k = 0; k < 400; k++) immigrationCheck(ctx);
  expect(ctx.pop[LION]).toBe(0);
  ctx.tick += 200; for (let k = 0; k < 400 && ctx.pop[LION] === 0; k++) immigrationCheck(ctx);
  expect(ctx.pop[LION]).toBeGreaterThan(0);
  expect(ctx.events.toArray().some(e => e.kind === EventKind.Migration)).toBe(true);
  void outbreakCheck;
});
test('seasonal breeders do not conceive outside their window', () => {
  const ctx = arena(); ctx.tick = 0; // midwinter: rabbits pause
  const f = sp(ctx, RABBIT, 10, 10), m = sp(ctx, RABBIT, 10.5, 10); ctx.c.sex[f] = 0; ctx.c.sex[m] = 1;
  for (let k = 0; k < 40; k++) { ctx.c.gest[m] = 0; expect(tryMate(ctx, f, m)).toBe(false); }
});

import { FLAG_PREGNANT } from '../src/sim/creatures';
test('the pregnant flag is cleared after the birth', () => {
  const ctx = arena(); ctx.tick = 1440; const f = sp(ctx, RABBIT, 10, 10), m = sp(ctx, RABBIT, 10.5, 10); ctx.c.sex[f] = 0; ctx.c.sex[m] = 1; ctx.c.energy[f] = 1;
  let ok = false; for (let k = 0; k < 40 && !ok; k++) { ctx.c.gest[m] = 0; ok = tryMate(ctx, f, m); }
  expect(ok).toBe(true); expect(ctx.c.getFlag(f, FLAG_PREGNANT)).toBe(true);
  for (let t = 0; t < SPECIES[RABBIT].gestation * 1.3; t++) { ctx.c.energy[f] = 1; ctx.c.water[f] = 1; ctx.hash.rebuild(ctx.c); stepGestation(ctx, f); }
  expect(ctx.c.gest[f]).toBeLessThanOrEqual(0); expect(ctx.c.getFlag(f, FLAG_PREGNANT)).toBe(false);
});
test('event aggregation continues identically after a save/restore', () => {
  const a = new EventLog(100); for (let t = 0; t < 5; t++) a.push(100 + t, EventKind.Birth, 0, t, 0, 5, 5);
  const b = new EventLog(100); b.restore(a.toArray());
  a.push(110, EventKind.Birth, 0, 9, 0, 5, 5); b.push(110, EventKind.Birth, 0, 9, 0, 5, 5);
  expect(b.toArray()).toEqual(a.toArray()); expect(b.toArray().length).toBe(1);
});

import { FLAG_INFECTED as INF } from '../src/sim/creatures';
import { DEER } from '../src/sim/species';
function healthLost(species: number, age: number, opts: { infected?: boolean; temp?: number }) {
  const ctx = arena(); ctx.warm = 0.5; ctx.rng.next = () => 0.999999; // no random hazard deaths in this measurement
  const i = sp(ctx, species, 10, 10);
  ctx.c.genes.fill(127, i * 24, i * 24 + 24);
  ctx.c.age[i] = age; ctx.c.energy[i] = 0.4; ctx.c.water[i] = 1;
  if (opts.temp !== undefined) ctx.world.temperature.fill(opts.temp);
  if (opts.infected) ctx.c.setFlag(i, INF, true);
  metabolize(ctx, i); return 1 - ctx.c.health[i];
}
test('cold kills young animals but not adults', () => {
  expect(healthLost(DEER, 10, { temp: 0.1 })).toBeGreaterThan(0.0005);
  expect(healthLost(DEER, 1e5 / 4, { temp: 0.1 })).toBeCloseTo(0, 4);
});
test('disease hits the young harder than adults', () => {
  expect(healthLost(DEER, 10, { infected: true })).toBeGreaterThan(healthLost(DEER, 1e5 / 4, { infected: true }) * 1.4);
});
test('rabbit disease is more lethal than deer disease', () => {
  expect(healthLost(RABBIT, 9000, { infected: true })).toBeGreaterThan(healthLost(DEER, 1e5 / 4, { infected: true }) * 1.4);
});
