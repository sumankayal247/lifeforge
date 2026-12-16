import { test, expect } from 'vitest';
import { Sim } from '../src/sim/sim';
import { RABBIT, DEER, LION, FOX } from '../src/sim/species';

const small = { w: 64, h: 64, capacity: 4000 };
test('same seed gives same state hash after 2000 ticks; different seeds differ', () => {
  const a = new Sim(5, small), b = new Sim(5, small), c = new Sim(6, small);
  a.step(2000); b.step(2000); c.step(2000);
  expect(a.stateHash()).toBe(b.stateHash()); expect(a.stateHash()).not.toBe(c.stateHash());
}, 60000);
test('step works with zero creatures of any species', () => {
  const s = new Sim(1, small); [RABBIT, DEER, LION, FOX].forEach(sp => s.applyCommand({ type: 'cull', species: sp }));
  expect(s.creatures.count).toBe(0);
  s.ctx.nextVisit = 1e9; // no lions due to walk in during this test
  s.step(300); const snap = s.snapshot(); expect(snap.count).toBe(0);
  expect(s.populations()).toEqual([0, 0, 0, 0, 0]);
});
test('snapshot carries id, position, heading, species, action, flags, age', () => {
  const s = new Sim(2, small); s.step(50); const sn = s.snapshot();
  expect(sn.count).toBe(s.creatures.count); expect(sn.data[0]).toBeGreaterThan(0);
  for (let k = 0; k < sn.count; k++) { expect(Number.isFinite(sn.data[k * 8 + 1])).toBe(true); expect(sn.data[k * 8 + 7]).toBeLessThanOrEqual(1); }
});
