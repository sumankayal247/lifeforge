import { describe, it, expect } from 'vitest';
import { Seating, campClearing } from '../src/render/seating';
import { SNAP_STRIDE } from '../src/sim/protocol';
import { Action } from '../src/sim/actions';
const camp = [100, 100, 1, 20, 0, 5];
const snap = (rows: [number, number, number, number, number?][]) => {
  const d = new Float32Array(rows.length * SNAP_STRIDE);
  rows.forEach(([id, x, y, act, sp], n) => d.set([id, x, y, 0, sp ?? 4, act], n * SNAP_STRIDE));
  return d;
};
const seated = (rows: [number, number, number, number, number?][], s = new Seating(), c = camp) => { s.update(snap(rows), rows.length, c); return s; };
const crowd = (n: number) => Array.from({ length: n }, (_, k) => [k + 1, 100, 100, Action.Rest] as [number, number, number, number]);
describe('seats round the campfire', () => {
  it('spreads twenty people who stand on the same spot', () => {
    const p = [...seated(crowd(20)).at.values()];
    expect(p).toHaveLength(20);
    for (let a = 0; a < p.length; a++) for (let b = a + 1; b < p.length; b++) expect(Math.hypot(p[a].x - p[b].x, p[a].y - p[b].y)).toBeGreaterThan(0.9);
  });
  it('keeps everyone off the fire and out of the view of it', () => {
    for (const p of seated(crowd(30)).at.values()) {
      expect(Math.hypot(p.x - 100, p.y - 100)).toBeGreaterThan(1.8);
      if (p.y > 101) expect(Math.abs(p.x - 100)).toBeGreaterThan(1.2);
    }
  });
  it('keeps a seat when somebody else gets up', () => {
    const s = seated(crowd(10)), before = { ...s.at.get(10)! };
    seated(crowd(10).filter(r => r[0] !== 3), s);
    expect(s.at.get(10)).toEqual(before);
  });
  it('leaves alone people who are busy, far off, at a dead camp, or not people', () => {
    expect(seated([[1, 100, 100, Action.Flee]]).at.size).toBe(0);
    expect(seated([[1, 140, 100, Action.Rest]]).at.size).toBe(0);
    expect(seated([[1, 100, 100, Action.Rest]], new Seating(), [100, 100, 1, 0, 0, 0]).at.size).toBe(0);
    expect(seated([[1, 100, 100, Action.Rest, 0]]).at.size).toBe(0);
  });
  it('lets someone walk in before sitting them down', () => {
    expect(seated([[1, 104, 100, Action.Haul]]).at.size).toBe(0);
    expect(seated([[1, 101, 100, Action.Haul]]).at.size).toBe(1);
  });
  it('moves a carried baby with the adult carrying them', () => {
    const s = seated([[1, 100, 100, Action.Rest], [2, 100, 100, Action.Carried]]);
    expect(s.at.get(2)).toEqual(s.at.get(1));
  });
});
describe('trees at camp', () => {
  it('are see-through over a lived-in camp and solid elsewhere', () => {
    expect(campClearing(camp, 101, 105)).toBeLessThan(0.3);
    expect(campClearing(camp, 130, 100)).toBe(1);
    expect(campClearing([100, 100, 1, 0, 0, 0], 101, 105)).toBe(1);
  });
});
