import { test, expect } from 'vitest';
import { Sim } from '../src/sim/sim';
import { serialize, deserialize } from '../src/persist/save';
import { LION, HUMAN } from '../src/sim/species';
import { Action } from '../src/sim/actions';
import { EventKind as K } from '../src/sim/events';
import { lionsArrive } from '../src/sim/visitors';
import { die } from '../src/sim/lifecycle';
import { describe as tell } from '../src/ui/narrative';
import { TICKS_PER_YEAR as Y } from '../src/sim/plants';

const world = () => new Sim(7, { w: 128, h: 128, capacity: 4000 });
function quiet() { // no animals but whatever the test brings in
  const s = new Sim(7, { w: 128, h: 128, capacity: 4000, humans: false });
  for (let sp = 0; sp < 5; sp++) s.applyCommand({ type: 'cull', species: sp });
  s.ctx.events.clear(); return s;
}
const lions = (s: Sim) => { const out: number[] = []; s.creatures.forEachAlive(i => { if (s.creatures.species[i] === LION) out.push(i); }); return out; };

test('a new world has no resident lions', () => {
  expect(world().populations()[LION]).toBe(0);
}, 60000);
test('lions walk in from the edge of the map within the first couple of weeks', () => {
  const s = quiet(); s.ctx.nextVisit = 24 * 5;
  s.step(24 * 5 + 1);
  const l = lions(s); expect(l.length).toBeGreaterThan(0);
  const c = s.creatures, edge = Math.min(...l.map(i => Math.min(c.x[i], c.y[i], 128 - c.x[i], 128 - c.y[i])));
  expect(edge).toBeLessThan(25);
  const e = s.events.toArray().find(x => x.kind === K.Migration)!;
  expect(tell(e, 128, 128)).toMatch(/wandered in from the/);
});
test('when their time is up they walk out again, without dying', () => {
  const s = quiet(); lionsArrive(s.ctx);
  const c = s.creatures, ids = lions(s).map(i => c.id[i]);
  for (const i of lions(s)) c.leaveAt[i] = s.tick + 1;
  for (let t = 0; t < 24 * 15 && lions(s).length; t++) { for (const i of lions(s)) { c.energy[i] = 0.9; c.water[i] = 1; } s.step(1); }
  expect(lions(s)).toEqual([]);
  expect(s.ctx.bodies.id.some(v => v > 0)).toBe(false);
  const ev = s.events.toArray();
  expect(ev.some(e => e.kind === K.Death || e.kind === K.Extinction)).toBe(false);
  expect(tell(ev.filter(e => e.kind === K.Migration).pop()!, 128, 128)).toMatch(/moved on/);
  expect(s.ctx.nextVisit).toBeGreaterThan(s.tick);
  void ids;
}, 60000);
test('the last lion being killed is not an extinction', () => {
  const s = quiet(); lionsArrive(s.ctx);
  for (const i of lions(s)) die(s.ctx, i, 3);
  expect(s.events.toArray().some(e => e.kind === K.Extinction)).toBe(false);
});
test('over three years lions come and go several times, and there are spells with none', () => {
  const s = quiet(); s.ctx.nextVisit = 24 * 3;
  let visits = 0, was = 0, emptyDays = 0;
  for (let d = 0; d < 360; d++) {
    s.step(24);
    for (const i of lions(s)) { s.creatures.energy[i] = 0.9; s.creatures.water[i] = 1; s.creatures.health[i] = 1; }
    const n = s.populations()[LION];
    if (n && !was) visits++;
    if (!n) emptyDays++;
    was = n;
  }
  expect(visits).toBeGreaterThanOrEqual(3); expect(emptyDays).toBeGreaterThan(40);
}, 120000);
test('visiting lions do not breed here', () => {
  const s = quiet(); lionsArrive(s.ctx);
  const c = s.creatures;
  for (let t = 0; t < 200; t++) { for (const i of lions(s)) { c.energy[i] = 1; c.water[i] = 1; c.leaveAt[i] = s.tick + 999; } s.step(1); expect(lions(s).some(i => c.gest[i] > 0 || c.action[i] === Action.Mate)).toBe(false); }
}, 60000);
test('visits survive save and load exactly', () => {
  const a = world(); a.ctx.nextVisit = 48; a.step(400);
  const b = deserialize(serialize(a));
  expect(b.ctx.nextVisit).toBe(a.ctx.nextVisit);
  expect(Array.from(b.creatures.leaveAt)).toEqual(Array.from(a.creatures.leaveAt));
  a.step(300); b.step(300); expect(b.stateHash()).toBe(a.stateHash());
}, 120000);
test('a new world starts with a realistic band of about twenty people', () => {
  const s = world(); const c = s.creatures; let n = 0, small = 0, kids = 0, old = 0;
  c.forEachAlive(i => { if (c.species[i] !== HUMAN) return; n++; const y = c.age[i] / Y; if (y < 5) small++; else if (y < 15) kids++; else if (y >= 60) old++; });
  expect(n).toBe(20); expect(small).toBe(3); expect(kids).toBe(5); expect(old).toBe(2);
}, 60000);
