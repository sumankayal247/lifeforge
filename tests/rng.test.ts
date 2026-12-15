import { test, expect } from 'vitest';
import { Rng } from '../src/sim/rng';
import { fbm, valueNoise2D } from '../src/sim/noise';

test('same seed same sequence, different seeds differ', () => {
  const a = new Rng(42), b = new Rng(42), c = new Rng(43);
  const sa = Array.from({ length: 100 }, () => a.next());
  const sb = Array.from({ length: 100 }, () => b.next());
  const sc = Array.from({ length: 100 }, () => c.next());
  expect(sa).toEqual(sb);
  expect(sa).not.toEqual(sc);
});
test('odd seeds stay finite and in [0,1)', () => {
  for (const s of [0, -1, 2 ** 53, 1e15, NaN]) {
    const r = new Rng(s);
    for (let i = 0; i < 200; i++) { const v = r.next(); expect(Number.isFinite(v)).toBe(true); expect(v).toBeGreaterThanOrEqual(0); expect(v).toBeLessThan(1); }
  }
});
test('fork is independent and does not advance parent', () => {
  const p = new Rng(7), q = new Rng(7);
  const f1 = p.fork(1), f2 = p.fork(2);
  expect(f1.next()).not.toBe(f2.next());
  expect(p.next()).toBe(q.next());
});
test('state round trip', () => {
  const r = new Rng(9); r.next(); r.next();
  const s = r.getState();
  const x = [r.next(), r.next()];
  r.setState(s);
  expect([r.next(), r.next()]).toEqual(x);
});
test('int and gauss behave', () => {
  const r = new Rng(3);
  for (let i = 0; i < 500; i++) { const n = r.int(5); expect(n).toBeGreaterThanOrEqual(0); expect(n).toBeLessThan(5); }
  let sum = 0; for (let i = 0; i < 5000; i++) sum += r.gauss();
  expect(Math.abs(sum / 5000)).toBeLessThan(0.1);
});
test('noise stays in [0,1]', () => {
  for (let y = 0; y < 64; y++) for (let x = 0; x < 64; x++) {
    const v = fbm(5, x * 0.07, y * 0.07, 4); expect(v).toBeGreaterThanOrEqual(0); expect(v).toBeLessThanOrEqual(1);
    const w = valueNoise2D(5, x * 0.3, y * 0.3); expect(w).toBeGreaterThanOrEqual(0); expect(w).toBeLessThanOrEqual(1);
  }
});
