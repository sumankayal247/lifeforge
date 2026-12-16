import { test, expect } from 'vitest';
import { generateTerrain } from '../src/sim/terrain';
import { growPlants, graze, growthSeason, TICKS_PER_DAY, DAYS_PER_YEAR, seasonPhase } from '../src/sim/plants';

const YEAR = TICKS_PER_DAY * DAYS_PER_YEAR;
function sum(a: Float32Array) { let s = 0; for (let i = 0; i < a.length; i++) s += a[i]; return s; }
function fertileCell(w: ReturnType<typeof generateTerrain>) { let b = 0; for (let i = 0; i < w.w * w.h; i++) if (w.fertility[i] > w.fertility[b]) b = i; return b; }

test('plants grow on fertile land and stay 0 on water', () => {
  const w = generateTerrain(1, 64, 64); w.plant.fill(0.01);
  const before = sum(w.plant);
  for (let t = 0; t < 400; t++) growPlants(w, YEAR / 2 + t * 8, 8);
  expect(sum(w.plant)).toBeGreaterThan(before);
  for (let i = 0; i < w.w * w.h; i++) if (w.isWater(i)) expect(w.plant[i]).toBe(0);
});
test('winter growth lower than summer growth', () => {
  expect(growthSeason(YEAR * 0.5)).toBeGreaterThan(growthSeason(0));
  expect(seasonPhase(YEAR * 3.25)).toBeCloseTo(0.25, 5);
  const grow = (tick: number) => { const w = generateTerrain(1, 64, 64); w.plant.fill(0.02); const b = sum(w.plant); growPlants(w, tick, 8); return sum(w.plant) - b; };
  expect(grow(YEAR * 0.5)).toBeGreaterThan(grow(0));
});
test('graze never over-removes or goes negative', () => {
  const w = generateTerrain(1, 64, 64); const i = fertileCell(w);
  w.plant[i] = 0.3;
  expect(graze(w, i, 0.1)).toBeCloseTo(0.1, 5);
  expect(graze(w, i, 5)).toBeCloseTo(0.2, 5);
  expect(w.plant[i]).toBe(0);
  expect(graze(w, i, 1)).toBe(0);
});
test('overgrazing lowers fertility and it recovers more slowly than it fell', () => {
  const w = generateTerrain(1, 64, 64); const i = fertileCell(w);
  const start = w.fertility[i];
  for (let k = 0; k < 40; k++) { w.plant[i] = 0.05; graze(w, i, 0.04); }
  const fell = start - w.fertility[i];
  expect(fell).toBeGreaterThan(0.02);
  const low = w.fertility[i];
  for (let t = 0; t < 40; t++) growPlants(w, YEAR / 2 + t * 8, 8);
  const rose = w.fertility[i] - low;
  expect(rose).toBeGreaterThanOrEqual(0);
  expect(rose).toBeLessThan(fell);
});
test('plant + nutrients is conserved (no creatures, no weather) within 0.1%', () => {
  const w = generateTerrain(4, 64, 64);
  const total = () => sum(w.plant) + sum(w.nutrients);
  const t0 = total();
  for (let t = 0; t < 300; t++) growPlants(w, YEAR / 2 + t * 8, 8);
  expect(Math.abs(total() - t0) / t0).toBeLessThan(0.001);
  for (let i = 0; i < w.w * w.h; i++) { expect(w.plant[i]).toBeGreaterThanOrEqual(0); expect(w.nutrients[i]).toBeGreaterThanOrEqual(0); }
});
test('ground grazed to nothing heals once it is left alone', () => {
  const w = generateTerrain(1, 64, 64); const i = fertileCell(w);
  w.fertility[i] = 0; w.plant[i] = 0; w.nutrients[i] = 2; w.temperature[i] = 0.5;
  for (let t = 0; t < 2 * YEAR / 8; t++) growPlants(w, t * 8, 8);
  expect(w.fertility[i]).toBeGreaterThan(0.15);
  expect(w.plant[i]).toBeGreaterThan(0.02);
});
