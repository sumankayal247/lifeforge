import { test, expect } from 'vitest';
import { Creatures } from '../src/sim/creatures';
import { SpatialHash } from '../src/sim/spatial';
import { Rng } from '../src/sim/rng';
import { SPECIES, RABBIT, LION } from '../src/sim/species';

test('spawn assigns increasing unique ids and reuses killed slots', () => {
  const c = new Creatures(10);
  const a = c.spawn(RABBIT, 1, 1), b = c.spawn(RABBIT, 2, 2);
  expect(c.id[b]).toBeGreaterThan(c.id[a]);
  c.kill(a, 0);
  expect(c.alive[a]).toBe(0); expect(c.count).toBe(1);
  const d = c.spawn(LION, 3, 3);
  expect(d).toBe(a); expect(c.alive[d]).toBe(1); expect(c.id[d]).toBeGreaterThan(c.id[b]);
  expect(c.count).toBe(2);
});
test('spawn at capacity returns -1 without corrupting', () => {
  const c = new Creatures(3);
  for (let i = 0; i < 3; i++) expect(c.spawn(RABBIT, i, i)).toBeGreaterThanOrEqual(0);
  expect(c.spawn(RABBIT, 9, 9)).toBe(-1);
  expect(c.count).toBe(3);
});
test('forEachAlive visits live creatures in ascending slot order', () => {
  const c = new Creatures(8);
  for (let i = 0; i < 6; i++) c.spawn(RABBIT, i, 0);
  c.kill(2, 0); c.kill(4, 0);
  const seen: number[] = []; c.forEachAlive(i => seen.push(i));
  expect(seen).toEqual([0, 1, 3, 5]);
});
test('double kill is harmless', () => {
  const c = new Creatures(4); const a = c.spawn(RABBIT, 0, 0);
  c.kill(a, 0); c.kill(a, 0); expect(c.count).toBe(0);
});
test('species table is complete and consistent', () => {
  expect(SPECIES.length).toBe(3);
  for (const s of SPECIES) { expect(s.maxAge).toBeGreaterThan(s.adultAge); expect(s.litter[1]).toBeGreaterThanOrEqual(s.litter[0]); }
  expect(SPECIES[LION].hunts.length).toBeGreaterThan(0);
});
test('spatial query equals brute force, incl. world edges', () => {
  const W = 100, H = 80, c = new Creatures(600), rng = new Rng(5);
  for (let i = 0; i < 500; i++) c.spawn(i % 3, rng.range(0, W - 0.01), rng.range(0, H - 0.01));
  c.spawn(RABBIT, 0, 0); c.spawn(RABBIT, W - 0.01, H - 0.01);
  for (let i = 0; i < 40; i++) c.kill(rng.int(500), 0);
  const sh = new SpatialHash(W, H, 8); sh.rebuild(c);
  const out = new Int32Array(700);
  for (let t = 0; t < 60; t++) {
    const x = t < 4 ? [0, W, 0, W][t] : rng.range(-3, W + 3), y = t < 4 ? [0, H, H, 0][t] : rng.range(-3, H + 3), r = rng.range(1, 20);
    const n = sh.query(x, y, r, out);
    const got = Array.from(out.subarray(0, n)).sort((a, b) => a - b);
    const want: number[] = [];
    c.forEachAlive(i => { const dx = c.x[i] - x, dy = c.y[i] - y; if (dx * dx + dy * dy <= r * r) want.push(i); });
    expect(got).toEqual(want);
  }
});
