import { test, expect } from 'vitest';
import { World } from '../src/sim/world';
import { makeContext, spawnCreature, SimContext } from '../src/sim/context';
import { Rng } from '../src/sim/rng';
import { Action } from '../src/sim/actions';
import { SPECIES, HUMAN, LION, RABBIT, DEER } from '../src/sim/species';
import { EventKind } from '../src/sim/events';
import { spawnHuman, decideHuman, actHuman, conceive, stepHumanGestation, areKin, campTick, foundCamp, groupDefended } from '../src/sim/humans';
import { Sim } from '../src/sim/sim';
import { serialize, deserialize } from '../src/persist/save';
import { TICKS_PER_YEAR as Y } from '../src/sim/plants';

function arena(size = 160): SimContext {
  const w = new World(size, size);
  w.fertility.fill(0.6); w.soil.fill(0.6); w.moisture.fill(0.7); w.temperature.fill(0.6); w.plant.fill(0.5);
  w.forage.fill(0.8); w.forageCap.fill(1);
  for (let y = 0; y < size; y++) for (let x = 0; x < 3; x++) w.water[y * size + x] = 1;
  const ctx = makeContext(w, 2000, new Rng(4)); ctx.tick = 12; // daytime
  return ctx;
}
function person(ctx: SimContext, camp: number, age: number, sex: number, x = 30, y = 30) {
  const i = spawnHuman(ctx, x, y, age * Y, sex, camp); ctx.c.energy[i] = 0.9; ctx.c.water[i] = 0.95; ctx.hash.rebuild(ctx.c); return i;
}

test('a hungry person with an empty pack eats from the shared camp store', () => {
  const ctx = arena(); const k = foundCamp(ctx, 30, 30); ctx.camps.store[k] = 5;
  const p = person(ctx, k, 30, 1); ctx.c.energy[p] = 0.2;
  expect(decideHuman(ctx, p)).toBe(Action.Graze);
  actHuman(ctx, p);
  expect(ctx.c.energy[p]).toBeGreaterThan(0.2); expect(ctx.camps.store[k]).toBeLessThan(5);
});
test('gathering takes food out of the forage field and into the pack', () => {
  const ctx = arena(); const k = foundCamp(ctx, 30, 30); const p = person(ctx, k, 30, 0);
  expect(decideHuman(ctx, p)).toBe(Action.Gather);
  const before = ctx.world.forage.reduce((a, b) => a + b, 0);
  for (let t = 0; t < 12; t++) actHuman(ctx, p);
  expect(ctx.humans.carry[p]).toBeGreaterThan(0); expect(ctx.world.forage.reduce((a, b) => a + b, 0)).toBeLessThan(before);
});
test('a full pack is carried home and put in the shared store', () => {
  const ctx = arena(); const k = foundCamp(ctx, 30, 30); const p = person(ctx, k, 30, 0, 45, 30);
  ctx.humans.carry[p] = 0.6;
  expect(decideHuman(ctx, p)).toBe(Action.Haul);
  for (let t = 0; t < 40 && ctx.humans.carry[p] > 0; t++) actHuman(ctx, p);
  expect(ctx.humans.carry[p]).toBe(0); expect(ctx.camps.store[k]).toBeGreaterThan(0.5);
});
test('a small child stays with its mother instead of foraging', () => {
  const ctx = arena(); const k = foundCamp(ctx, 30, 30);
  const mum = person(ctx, k, 28, 0, 50, 50), kid = person(ctx, k, 4, 1, 42, 42);
  ctx.humans.kin[kid * 6] = ctx.c.id[mum];
  ctx.humans.carerSlot[kid] = mum; ctx.humans.carerId[kid] = ctx.c.id[mum];
  expect(decideHuman(ctx, kid)).toBe(Action.Wander);
  expect(ctx.c.tx[kid]).toBeCloseTo(50, 0);
});
test('siblings and parent-child are kin; unrelated people are not', () => {
  const ctx = arena(); const k = foundCamp(ctx, 30, 30);
  const m = person(ctx, k, 40, 0), f = person(ctx, k, 40, 1), a = person(ctx, k, 18, 0), b = person(ctx, k, 19, 1), s = person(ctx, k, 20, 1);
  for (const child of [a, b]) { ctx.humans.kin[child * 6] = ctx.c.id[m]; ctx.humans.kin[child * 6 + 1] = ctx.c.id[f]; }
  expect(areKin(ctx, a, b)).toBe(true); expect(areKin(ctx, a, m)).toBe(true); expect(areKin(ctx, a, s)).toBe(false);
  expect(conceive(ctx, a, b)).toBe(false);
});
test('a birth gives one child who knows its parents, and nursing blocks the next pregnancy for years', () => {
  const ctx = arena(); const k = foundCamp(ctx, 30, 30); ctx.camps.store[k] = 100;
  const f = person(ctx, k, 25, 0), m = person(ctx, k, 30, 1);
  let ok = false; for (let n = 0; n < 200 && !ok; n++) ok = conceive(ctx, f, m);
  expect(ok).toBe(true);
  ctx.c.gest[f] = 1; const before = ctx.c.count; stepHumanGestation(ctx, f);
  expect(ctx.c.count).toBe(before + 1);
  let kid = -1; ctx.c.forEachAlive(i => { if (ctx.humans.kin[i * 6] === ctx.c.id[f]) kid = i; });
  expect(kid).toBeGreaterThanOrEqual(0); expect(ctx.humans.kin[kid * 6 + 1]).toBe(ctx.c.id[m]);
  ctx.tick += Y; ctx.c.gest[f] = 0;
  for (let n = 0; n < 200; n++) expect(conceive(ctx, f, m)).toBe(false); // still nursing
  ctx.c.kill(kid, 0); // the infant dies: fertility returns
  ok = false; for (let n = 0; n < 300 && !ok; n++) ok = conceive(ctx, f, m);
  expect(ok).toBe(true);
});
test('no conceptions after 45', () => {
  const ctx = arena(); const k = foundCamp(ctx, 30, 30);
  const f = person(ctx, k, 48, 0), m = person(ctx, k, 40, 1);
  for (let n = 0; n < 300; n++) expect(conceive(ctx, f, m)).toBe(false);
});
test('a group of adults is defended against lions; a lone person is not', () => {
  const ctx = arena(); const k = foundCamp(ctx, 30, 30);
  const lone = person(ctx, k, 30, 1, 100, 100);
  expect(groupDefended(ctx, lone)).toBe(false);
  const a = person(ctx, k, 30, 1, 60, 60); person(ctx, k, 28, 0, 61, 60); person(ctx, k, 35, 1, 60, 61);
  expect(groupDefended(ctx, a)).toBe(true);
});
test('a camp on exhausted ground moves to richer ground and takes its people', () => {
  const ctx = arena(256); ctx.world.forage.fill(0.01);
  for (let y = 0; y < 256; y++) for (let x = 3; x < 30; x++) if (y > 150) ctx.world.forage[y * 256 + x] = 1;
  const k = foundCamp(ctx, 15, 30); for (let n = 0; n < 8; n++) person(ctx, k, 30, n & 1, 15, 30);
  for (let n = 0; n < 40 && ctx.camps.y[k] < 100; n++) { ctx.tick += 800; campTick(ctx); }
  expect(ctx.camps.y[k]).toBeGreaterThan(100);
  expect(ctx.events.toArray().some(e => e.kind === EventKind.CampMoved)).toBe(true);
});
test('a human death is its own event with the person id (never merged into a count)', () => {
  const ctx = arena(); const k = foundCamp(ctx, 30, 30);
  const a = person(ctx, k, 30, 1), b = person(ctx, k, 30, 1);
  return import('../src/sim/lifecycle').then(({ die }) => {
    die(ctx, a, 1); die(ctx, b, 1);
    expect(ctx.events.toArray().filter(e => e.kind === EventKind.HumanDeath).length).toBe(2);
  });
});
test('rabbits cannot take the slots reserved for other species', () => {
  const ctx = arena(); let n = 0;
  while (spawnCreature(ctx, RABBIT, 50, 50) >= 0) n++;
  expect(n).toBeLessThan(2000);
  expect(spawnCreature(ctx, DEER, 50, 50)).toBeGreaterThanOrEqual(0);
  expect(spawnHuman(ctx, 50, 50, 25 * Y, 0, foundCamp(ctx, 50, 50))).toBeGreaterThanOrEqual(0);
});
test('prey flee from people and lions can hunt them', () => {
  expect(SPECIES[DEER].flees).toContain(HUMAN); expect(SPECIES[RABBIT].flees).toContain(HUMAN); expect(SPECIES[LION].hunts).toContain(HUMAN);
});
test('a world with people is deterministic and survives save/load exactly', () => {
  const o = { w: 128, h: 128, capacity: 6000, humans: true };
  const a = new Sim(8, o), b = new Sim(8, o);
  expect(a.populations()[HUMAN]).toBeGreaterThanOrEqual(18);
  a.step(700); b.step(700);
  expect(a.stateHash()).toBe(b.stateHash());
  const c = deserialize(serialize(a)); expect(c.stateHash()).toBe(a.stateHash());
  a.step(400); c.step(400);
  expect(c.stateHash()).toBe(a.stateHash());
}, 120000);

test('a thirsty person heads for the camp waterhole even when no water is in sight', () => {
  const ctx = arena(); const k = foundCamp(ctx, 12, 30); const p = person(ctx, k, 30, 1, 140, 30);
  ctx.c.water[p] = 0.3;
  expect(decideHuman(ctx, p)).toBe(Action.Drink);
  expect(ctx.c.tx[p]).toBeLessThan(6);
});
test('a nursing infant gets water from milk even when it is not hungry', async () => {
  const { stepHuman } = await import('../src/sim/humans');
  const ctx = arena(); const k = foundCamp(ctx, 60, 60);
  const mum = person(ctx, k, 25, 0, 60, 60), baby = person(ctx, k, 0.5, 0, 60, 60);
  ctx.humans.kin[baby * 6] = ctx.c.id[mum]; ctx.c.energy[baby] = 0.95; ctx.c.water[baby] = 0.3; ctx.rng.next = () => 0.999999;
  for (let t = 0; t < 40; t++) { ctx.tick++; ctx.hash.rebuild(ctx.c); ctx.c.nextDecide[baby] = 1e9; ctx.c.action[baby] = Action.Rest; stepHuman(ctx, baby); }
  expect(ctx.c.water[baby]).toBeGreaterThan(0.5);
});

test('a camp split that would move nobody founds nothing and records nothing', () => {
  const ctx = arena(256); const k = foundCamp(ctx, 15, 30);
  const mum = person(ctx, -1, 60, 0, 200, 200); ctx.c.kill(mum, 0);
  for (let n = 0; n < 45; n++) { const p = person(ctx, k, 30, n & 1, 15, 30); ctx.humans.kin[p * 6] = 2; } // all one family: same key
  ctx.camps.store[k] = 500;
  for (let n = 0; n < 6; n++) { ctx.tick += 800; campTick(ctx); }
  const founded = ctx.events.toArray().filter(e => e.kind === EventKind.CampFounded);
  expect(founded.every(e => e.b > 0)).toBe(true);
  expect(founded.length).toBeLessThanOrEqual(1);
});

test('checking whether a group is defended does not overwrite the caller\'s neighbour list', () => {
  const ctx = arena(); const k = foundCamp(ctx, 30, 30);
  const a = person(ctx, k, 30, 1, 60, 60); person(ctx, k, 28, 0, 61, 60); person(ctx, k, 35, 1, 60, 61);
  ctx.scratch.fill(-7);
  groupDefended(ctx, a);
  expect(Array.from(ctx.scratch.subarray(0, 8))).toEqual(new Array(8).fill(-7));
});
test('when a camp splits, partners and their young children stay together', () => {
  const ctx = arena(256); const k = foundCamp(ctx, 15, 30);
  const families: number[][] = [];
  for (let n = 0; n < 16; n++) {
    const f = person(ctx, k, 28, 0, 15, 30), m = person(ctx, k, 30, 1, 15, 30), kid = person(ctx, k, 2, n & 1, 15, 30);
    ctx.humans.kin[f * 6] = 90000 + n; // she has a (dead) mother of her own
    ctx.humans.partnerSlot[f] = m; ctx.humans.partnerId[f] = ctx.c.id[m]; ctx.humans.partnerSlot[m] = f; ctx.humans.partnerId[m] = ctx.c.id[f];
    ctx.humans.kin[kid * 6] = ctx.c.id[f]; ctx.humans.kin[kid * 6 + 1] = ctx.c.id[m];
    families.push([f, m, kid]);
  }
  ctx.camps.store[k] = 500; ctx.tick += 800; campTick(ctx);
  expect(ctx.events.toArray().some(e => e.kind === EventKind.CampFounded)).toBe(true);
  for (const fam of families) expect(new Set(fam.map(i => ctx.humans.campId[i])).size).toBe(1);
});
test('a moving camp leaves no ruin when camp slots are nearly used up', () => {
  const ctx = arena(256); ctx.world.forage.fill(0.01);
  for (let y = 151; y < 256; y++) for (let x = 3; x < 30; x++) ctx.world.forage[y * 256 + x] = 1;
  const k = foundCamp(ctx, 15, 30); ctx.camps.hut[k] = 2;
  for (let n = 0; n < 8; n++) person(ctx, k, 30, n & 1, 15, 30);
  for (let s = 1; s < 150; s++) { ctx.camps.id[s] = 1000 + s; ctx.camps.hut[s] = 3; }
  const used = () => ctx.camps.id.filter(v => v !== 0).length, before = used();
  for (let n = 0; n < 40 && ctx.camps.y[k] < 100; n++) { ctx.tick += 800; campTick(ctx); ctx.camps.hut.fill(3, 1, 150); }
  expect(ctx.camps.y[k]).toBeGreaterThan(100);
  expect(used()).toBeLessThanOrEqual(before);
});
function huntRabbit(carry: number) {
  const ctx = arena(); const k = foundCamp(ctx, 30, 30); const p = person(ctx, k, 30, 1);
  const r = spawnCreature(ctx, RABBIT, 32, 30); ctx.c.age[r] = 2 * Y; ctx.hash.rebuild(ctx.c);
  ctx.humans.carry[p] = carry; ctx.humans.skill[p] = 1;
  ctx.c.action[p] = Action.Hunt; ctx.c.targetSlot[p] = r; ctx.c.targetId[p] = ctx.c.id[r];
  for (let t = 0; t < 4000 && ctx.c.alive[r]; t++) { actHuman(ctx, p); ctx.tick++; }
  expect(ctx.c.alive[r]).toBeFalsy();
  let lying = 0; for (let b = 0; b < ctx.bodies.meta[1]; b++) if (ctx.bodies.id[b] && ctx.bodies.species[b] === RABBIT) lying++;
  return { gained: ctx.humans.carry[p] - carry, lying };
}
test('a rabbit a person kills goes into their pack as about half a day of food', () => {
  const { gained, lying } = huntRabbit(0);
  expect(gained).toBeGreaterThan(0.02); expect(gained).toBeLessThan(0.04); expect(lying).toBe(0);
});
test('a person whose pack is full leaves the rabbit lying', () => {
  const { gained, lying } = huntRabbit(0.6);
  expect(gained).toBeCloseTo(0); expect(lying).toBe(1);
});
