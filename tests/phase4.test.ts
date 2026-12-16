import { test, expect } from 'vitest';
import { World } from '../src/sim/world';
import { makeContext, spawnCreature, SimContext } from '../src/sim/context';
import { Rng } from '../src/sim/rng';
import { Action } from '../src/sim/actions';
import { RABBIT, DEER, LION, FOX } from '../src/sim/species';
import { decide, stepCreature } from '../src/sim/ai';
import { act, attackChance } from '../src/sim/behaviors';
import { tryMate, metabolize } from '../src/sim/lifecycle';
import { Sim } from '../src/sim/sim';
import { serialize, deserialize } from '../src/persist/save';
import { TICKS_PER_YEAR as Y } from '../src/sim/plants';

function arena(hour = 20): SimContext {
  const w = new World(256, 256); w.fertility.fill(0.6); w.soil.fill(0.6); w.moisture.fill(0.6); w.temperature.fill(0.6); w.plant.fill(0.6); w.freshDist.fill(5);
  const ctx = makeContext(w, 500, new Rng(81)); ctx.tick = 2400 + hour; ctx.nextVisit = 1e9; return ctx;
}
function put(ctx: SimContext, sp: number, x: number, y: number, adult = true) {
  const i = spawnCreature(ctx, sp, x, y, adult); ctx.c.genes.fill(127, i * 24, i * 24 + 24); ctx.c.flags[i] |= 32;
  ctx.c.energy[i] = 0.7; ctx.c.water[i] = 0.95; ctx.c.nextDecide[i] = 1e9; ctx.hash.rebuild(ctx.c); return i;
}
function aim(ctx: SimContext, i: number, a: Action, t: number) {
  ctx.c.action[i] = a; ctx.c.targetSlot[i] = t; ctx.c.targetId[i] = ctx.c.id[t];
}
const calm = (ctx: SimContext) => { ctx.rng.next = () => 0.999999; };

// ---- warrens
test('a chased rabbit whose hole is close dives into it', () => {
  const ctx = arena(); const r = put(ctx, RABBIT, 103, 100), f = put(ctx, FOX, 110, 100);
  ctx.c.homeX[r] = 100; ctx.c.homeY[r] = 100; aim(ctx, r, Action.Flee, f);
  for (let t = 0; t < 6 && ctx.c.action[r] !== Action.Underground; t++) { ctx.tick++; act(ctx, r); }
  expect(ctx.c.action[r]).toBe(Action.Underground);
  expect(Math.hypot(ctx.c.x[r] - 100, ctx.c.y[r] - 100)).toBeLessThan(2);
});
test('a rabbit far from any hole has to run for it', () => {
  const ctx = arena(); const r = put(ctx, RABBIT, 150, 100), f = put(ctx, FOX, 157, 100);
  ctx.c.homeX[r] = 100; ctx.c.homeY[r] = 100; aim(ctx, r, Action.Flee, f);
  for (let t = 0; t < 4; t++) { ctx.tick++; act(ctx, r); expect(ctx.c.action[r]).toBe(Action.Flee); }
});
test('a fox cannot catch or even target a rabbit that is underground', () => {
  const ctx = arena(); const r = put(ctx, RABBIT, 100, 100), f = put(ctx, FOX, 100.5, 100);
  ctx.c.action[r] = Action.Underground; aim(ctx, f, Action.Hunt, r);
  for (let t = 0; t < 30 && ctx.c.action[f] === Action.Hunt; t++) { ctx.tick++; act(ctx, f); }
  expect(ctx.c.alive[r]).toBe(1); expect(ctx.stats.attacks).toBe(0); expect(ctx.c.action[f]).not.toBe(Action.Hunt);
  ctx.c.energy[f] = 0.1; decide(f, ctx);
  expect(ctx.c.targetId[f]).not.toBe(ctx.c.id[r]);
});
test('it stays down while the fox is there and comes back up once it has gone', () => {
  const ctx = arena(18); calm(ctx); const r = put(ctx, RABBIT, 100, 100), f = put(ctx, FOX, 102, 100);
  ctx.c.action[r] = Action.Underground; ctx.c.pause[r] = 0;
  for (let t = 0; t < 3; t++) { ctx.tick++; ctx.hash.rebuild(ctx.c); stepCreature(ctx, r); expect(ctx.c.action[r]).toBe(Action.Underground); }
  ctx.c.kill(f, 5); ctx.hash.rebuild(ctx.c);
  ctx.tick++; stepCreature(ctx, r);
  expect(ctx.c.action[r]).not.toBe(Action.Underground);
});
test('hunger brings it up even with the fox still waiting', () => {
  const ctx = arena(); calm(ctx); const r = put(ctx, RABBIT, 100, 100); put(ctx, FOX, 102, 100);
  ctx.c.action[r] = Action.Underground; ctx.c.pause[r] = 1; ctx.c.energy[r] = 0.1; ctx.tick++; ctx.hash.rebuild(ctx.c); stepCreature(ctx, r);
  expect(ctx.c.action[r]).not.toBe(Action.Underground);
});
// ---- fox dens
test('newborn fox kits are down in the den, out of sight', () => {
  const ctx = arena(); calm(ctx); const k = put(ctx, FOX, 100, 100, false); ctx.c.parentIdA[k] = 4242; ctx.c.age[k] = 20;
  ctx.tick++; stepCreature(ctx, k);
  expect(ctx.c.action[k]).toBe(Action.Underground);
});
test('young foxes leave home in their first autumn, the males nearly all and a long way', () => {
  let males = 0, females = 0, far = 0;
  for (let n = 0; n < 120; n++) for (const sex of [0, 1]) {
    const ctx = arena(); ctx.rng = new Rng(1000 + n * 2 + sex); ctx.tick = Math.floor(0.7 * Y) + 2 * Y;
    const k = put(ctx, FOX, 128, 128, false); ctx.c.flags[k] = 0; ctx.c.parentIdA[k] = 4242; ctx.c.sex[k] = sex; ctx.c.age[k] = 0.6 * Y; ctx.c.homeX[k] = 128; ctx.c.homeY[k] = 128;
    decide(k, ctx);
    const d = Math.hypot(ctx.c.homeX[k] - 128, ctx.c.homeY[k] - 128);
    if (d > 20) { if (sex) { males++; if (d > 40) far++; } else females++; }
  }
  expect(males).toBeGreaterThan(75); expect(females).toBeLessThan(75); expect(females).toBeGreaterThan(15); expect(far).toBeGreaterThan(males * 0.5);
});
test('they do not leave in spring', () => {
  const ctx = arena(); ctx.tick = Math.floor(0.3 * Y) + 2 * Y;
  const k = put(ctx, FOX, 128, 128, false); ctx.c.flags[k] = 0; ctx.c.parentIdA[k] = 4242; ctx.c.sex[k] = 1; ctx.c.age[k] = 0.6 * Y; ctx.c.homeX[k] = 128; ctx.c.homeY[k] = 128;
  decide(k, ctx);
  expect(ctx.c.homeX[k]).toBe(128);
});
// ---- lions as a team
test('a lion joins the stalk its companion has started, on the same deer', () => {
  const ctx = arena(); const a = put(ctx, LION, 100, 100), b = put(ctx, LION, 100, 108);
  const near = put(ctx, DEER, 95, 111), chosen = put(ctx, DEER, 110, 100);
  aim(ctx, a, Action.Stalk, chosen); ctx.c.energy[b] = 0.5; ctx.hash.rebuild(ctx.c);
  expect([Action.Stalk, Action.Hunt]).toContain(decide(b, ctx));
  expect(ctx.c.targetId[b]).toBe(ctx.c.id[chosen]);
  void near;
});
test('when one of them rushes, the others rush too instead of giving up', () => {
  const ctx = arena(); const a = put(ctx, LION, 107, 100), b = put(ctx, LION, 101, 100), d = put(ctx, DEER, 110, 100);
  aim(ctx, a, Action.Hunt, d); aim(ctx, b, Action.Stalk, d); ctx.c.action[d] = Action.Flee;
  ctx.tick++; ctx.hash.rebuild(ctx.c); act(ctx, b);
  expect(ctx.c.action[b]).toBe(Action.Hunt);
});
test('two lions on one deer are more likely to kill it than one', () => {
  const ctx = arena(); ctx.world.plant.fill(0.3);
  const a = put(ctx, LION, 109, 100), d = put(ctx, DEER, 110, 100);
  aim(ctx, a, Action.Hunt, d); const alone = attackChance(ctx, a, d);
  const b = put(ctx, LION, 112, 100); aim(ctx, b, Action.Hunt, d);
  expect(attackChance(ctx, a, d)).toBeGreaterThan(alone * 1.2);
});
test('a lion that has drifted off goes back to the others', () => {
  const ctx = arena(14); const a = put(ctx, LION, 100, 100); put(ctx, LION, 128, 100);
  ctx.c.energy[a] = 0.95; ctx.c.health[a] = 1;
  expect(decide(a, ctx)).toBe(Action.Wander);
  expect(ctx.c.tx[a]).toBeGreaterThan(115);
});
test('a world with all of this in it still saves and resumes exactly', () => {
  const a = new Sim(7, { w: 128, h: 128, capacity: 4000 }); a.ctx.nextVisit = 48; a.step(700);
  const b = deserialize(serialize(a)); expect(b.stateHash()).toBe(a.stateHash());
  a.step(400); b.step(400); expect(b.stateHash()).toBe(a.stateHash());
}, 120000);
// ---- rabbits spend the day in the warren
function offDuty(hour: number, home: number) {
  const ctx = arena(hour); calm(ctx); const r = put(ctx, RABBIT, 100, 100);
  ctx.c.id[r] = 3 * Math.floor(ctx.c.id[r] / 3) + 1; // no early or late riser offset
  ctx.c.homeX[r] = home; ctx.c.homeY[r] = home < 0 ? -1 : 100;
  ctx.c.action[r] = Action.Rest; ctx.c.nextDecide[r] = 1e9; ctx.c.health[r] = 1; return { ctx, r };
}
const run = (ctx: SimContext, r: number, n: number) => { for (let t = 0; t < n; t++) { ctx.hash.rebuild(ctx.c); stepCreature(ctx, r); } };
test('a rabbit resting by its hole at midday goes down it', () => {
  const { ctx, r } = offDuty(12, 100.5); run(ctx, r, 2);
  expect(ctx.c.action[r]).toBe(Action.Underground);
});
test('a rabbit resting a short way off at midday hops home first', () => {
  const { ctx, r } = offDuty(12, 109); run(ctx, r, 1);
  expect(ctx.c.x[r]).toBeGreaterThan(100);
});
test('it stays down all afternoon when fed and watered, with nothing threatening it', () => {
  const { ctx, r } = offDuty(12, 100.5); ctx.c.action[r] = Action.Underground; run(ctx, r, 20);
  expect(ctx.c.action[r]).toBe(Action.Underground);
});
test('it comes up at dusk', () => {
  const { ctx, r } = offDuty(19, 100.5); ctx.c.action[r] = Action.Underground; ctx.c.pause[r] = 8; run(ctx, r, 1);
  expect(ctx.c.action[r]).not.toBe(Action.Underground);
});
test('hunger brings it up in daylight', () => {
  const { ctx, r } = offDuty(12, 100.5); ctx.c.action[r] = Action.Underground; ctx.c.energy[r] = 0.3; run(ctx, r, 1);
  expect(ctx.c.action[r]).not.toBe(Action.Underground);
});
test('a rabbit with no warren rests in the open', () => {
  const { ctx, r } = offDuty(12, -1); run(ctx, r, 2);
  expect(ctx.c.action[r]).toBe(Action.Rest);
});
test('a well-fed rabbit does not spend midday trailing after the others', () => {
  const { ctx, r } = offDuty(12, 100.5); ctx.c.action[r] = Action.Wander; ctx.c.tx[r] = 130; ctx.c.ty[r] = 100; ctx.c.energy[r] = 0.8; run(ctx, r, 1);
  expect(ctx.c.action[r]).toBe(Action.Underground);
});
test('a rabbit at midday still goes to drink', () => {
  const { ctx, r } = offDuty(12, 100.5); ctx.c.action[r] = Action.Drink; ctx.c.tx[r] = 130; ctx.c.ty[r] = 100; ctx.c.water[r] = 0.6; run(ctx, r, 1);
  expect(ctx.c.action[r]).not.toBe(Action.Underground);
});
// ---- foxes are territorial, and fall back on small food
function couple(ctx: SimContext, x: number) {
  ctx.tick = Math.floor(0.05 * Y) + Y; // late winter: fox breeding season
  const f = put(ctx, FOX, x, 100), m = put(ctx, FOX, x + 1, 100);
  ctx.c.sex[f] = 0; ctx.c.sex[m] = 1; ctx.c.energy[f] = ctx.c.energy[m] = 0.9; return { f, m };
}
const breeds = (ctx: SimContext, f: number, m: number) => { ctx.rng.next = () => 0.000001; tryMate(ctx, f, m); return ctx.c.gest[f] > 0; };
test('a vixen with no other litter near has one', () => {
  const ctx = arena(); const a = couple(ctx, 100);
  expect(breeds(ctx, a.f, a.m)).toBe(true);
});
test('a second vixen inside an occupied territory does not breed', () => {
  const ctx = arena(); const a = couple(ctx, 100), b = couple(ctx, 112);
  expect(breeds(ctx, a.f, a.m)).toBe(true);
  expect(breeds(ctx, b.f, b.m)).toBe(false);
});
test('a vixen a territory away does', () => {
  const ctx = arena(); const a = couple(ctx, 100), b = couple(ctx, 160);
  expect(breeds(ctx, a.f, a.m)).toBe(true);
  expect(breeds(ctx, b.f, b.m)).toBe(true);
});
test('territories are a fox thing: rabbits breed side by side', () => {
  const ctx = arena(); const out: boolean[] = [];
  for (const x of [100, 102]) { const f = put(ctx, RABBIT, x, 100), m = put(ctx, RABBIT, x + 1, 100); ctx.c.sex[f] = 0; ctx.c.sex[m] = 1; ctx.c.energy[f] = ctx.c.energy[m] = 0.9; ctx.tick = Math.floor(0.4 * Y) + Y; out.push(breeds(ctx, f, m)); }
  expect(out).toEqual([true, true]);
});
test('a hungry fox turns to mice, beetles and fruit and gets most of a living from them', () => {
  const ctx = arena(); calm(ctx); const f = put(ctx, FOX, 100, 100); ctx.c.energy[f] = 0.25;
  const before = ctx.c.energy[f]; metabolize(ctx, f);
  expect(ctx.c.energy[f]).toBeGreaterThan(before - 0.001);
});
test('a fed fox does not get fat on them', () => {
  const ctx = arena(); calm(ctx); const f = put(ctx, FOX, 100, 100); ctx.c.energy[f] = 0.8;
  metabolize(ctx, f);
  expect(ctx.c.energy[f]).toBeLessThan(0.8);
});
test('territory goes by the den, not by where the vixen happens to be standing', () => {
  const ctx = arena(); const a = couple(ctx, 100), b = couple(ctx, 200);
  ctx.c.homeX[b.f] = 110; ctx.c.homeY[b.f] = 100;
  expect(breeds(ctx, a.f, a.m)).toBe(true);
  expect(breeds(ctx, b.f, b.m)).toBe(false);
});
function huntRate(rabbits: number) {
  let hunted = 0;
  for (let n = 0; n < 40; n++) {
    const ctx = arena(20); ctx.world.plant.fill(0.05); const f = put(ctx, FOX, 100, 100); ctx.c.id[f] = 3 * (n + 5) + 1; ctx.c.energy[f] = 0.55; ctx.c.homeX[f] = -1;
    for (let k = 0; k < rabbits; k++) put(ctx, RABBIT, 102, 99 + 0.4 * k);
    ctx.hash.rebuild(ctx.c);
    const a = decide(f, ctx); if (a === Action.Hunt || a === Action.Stalk) hunted++;
  }
  return hunted / 40;
}
test('a fox hunts rabbits where there are plenty', () => {
  expect(huntRate(6)).toBeGreaterThan(0.9);
});
test('where only the odd rabbit is left it mostly leaves them and hunts voles instead', () => {
  expect(huntRate(1)).toBeLessThan(0.45);
});
test('in the mating season a dog fox finds a vixen two kilometres off', () => {
  const ctx = arena(); ctx.tick = Math.floor(0.05 * Y) + Y + 20;
  const m = put(ctx, FOX, 40, 100), f = put(ctx, FOX, 140, 100);
  ctx.c.sex[f] = 0; ctx.c.sex[m] = 1; ctx.c.energy[f] = ctx.c.energy[m] = 0.95; ctx.c.homeX[m] = -1;
  expect(decide(m, ctx)).toBe(Action.Mate);
  expect(ctx.c.targetId[m]).toBe(ctx.c.id[f]);
});
