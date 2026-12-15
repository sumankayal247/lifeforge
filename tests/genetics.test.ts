import { test, expect } from 'vitest';
import { Creatures } from '../src/sim/creatures';
import { Rng } from '../src/sim/rng';
import { Gene, randomGenome, inherit, trait, kinship, geneticDistance, AncestryLog, metabolicCost, GENE_N } from '../src/sim/genetics';
import { RABBIT } from '../src/sim/species';

function setup() { const c = new Creatures(5000); const rng = new Rng(1); return { c, rng, log: new AncestryLog(1 << 12) }; }
function make(c: Creatures, rng: Rng) { const i = c.spawn(RABBIT, 1, 1); randomGenome(c, i, rng); return i; }
function birth(c: Creatures, a: number, b: number, rng: Rng, log: AncestryLog, mut = 0.05) {
  const k = c.spawn(RABBIT, 1, 1); inherit(c, k, a, b, rng, mut); log.record(c.id[k], c.id[a], c.id[b]); return k;
}

test('offspring mean trait is near mid-parent value, with sibling variance', () => {
  const { c, rng, log } = setup(); const a = make(c, rng), b = make(c, rng);
  c.genes.fill(60, a * 24, a * 24 + 24); c.genes.fill(200, b * 24, b * 24 + 24);
  const vals: number[] = [];
  for (let n = 0; n < 2000; n++) { const k = birth(c, a, b, rng, log); vals.push(trait(c, k, Gene.Speed)); c.kill(k, 0); }
  const mean = vals.reduce((s, v) => s + v, 0) / vals.length, mid = (trait(c, a, Gene.Speed) + trait(c, b, Gene.Speed)) / 2;
  expect(Math.abs(mean - mid)).toBeLessThan(0.02);
  const variance = vals.reduce((s, v) => s + (v - mean) ** 2, 0) / vals.length;
  expect(variance).toBeGreaterThan(0);
});
test('mutation 0: every allele equals one parent allele', () => {
  const { c, rng, log } = setup(); const a = make(c, rng), b = make(c, rng);
  for (let n = 0; n < 50; n++) { const k = birth(c, a, b, rng, log, 0);
    for (let g = 0; g < GENE_N; g++) { const fromA = [c.genes[a * 24 + g * 2], c.genes[a * 24 + g * 2 + 1]], fromB = [c.genes[b * 24 + g * 2], c.genes[b * 24 + g * 2 + 1]];
      expect(fromA.includes(c.genes[k * 24 + g * 2])).toBe(true); expect(fromB.includes(c.genes[k * 24 + g * 2 + 1])).toBe(true); } c.kill(k, 0); }
});
test('alleles stay in 0..255 under heavy mutation', () => {
  const { c, rng, log } = setup(); let a = make(c, rng), b = make(c, rng);
  for (let n = 0; n < 200; n++) { const k = birth(c, a, b, rng, log, 1); for (let j = 0; j < 24; j++) { expect(c.genes[k * 24 + j]).toBeGreaterThanOrEqual(0); expect(c.genes[k * 24 + j]).toBeLessThanOrEqual(255); } a = b; b = k; }
});
test('kinship: siblings > unrelated, founders 0, and survives slot recycling', () => {
  const { c, rng, log } = setup(); const a = make(c, rng), b = make(c, rng), u = make(c, rng);
  expect(kinship(c, a, b, log)).toBe(0);
  const s1 = birth(c, a, b, rng, log), s2 = birth(c, a, b, rng, log);
  expect(kinship(c, s1, s2, log)).toBeCloseTo(0.5, 5);
  expect(kinship(c, s1, u, log)).toBe(0);
  const parentSlot = a; c.kill(parentSlot, 0); const imposter = make(c, rng); expect(imposter).toBe(parentSlot);
  expect(kinship(c, s1, s2, log)).toBeCloseTo(0.5, 5);
  expect(kinship(c, s1, imposter, log)).toBe(0);
  const k1 = birth(c, s1, u, rng, log), k2 = birth(c, s2, u, rng, log);
  expect(kinship(c, k1, k2, log)).toBeCloseTo(0.375, 5); // shared parent u (0.25) + shared grandparents a,b (0.125)
});
test('geneticDistance 0 for identical genomes, grows with difference', () => {
  const { c, rng } = setup(); const a = make(c, rng), b = make(c, rng);
  c.genes.copyWithin(b * 24, a * 24, a * 24 + 24);
  expect(geneticDistance(c, a, b)).toBe(0);
  c.genes.fill(255, b * 24, b * 24 + 24); c.genes.fill(0, a * 24, a * 24 + 24);
  expect(geneticDistance(c, a, b)).toBeCloseTo(1, 5);
});
test('trade-offs: maxing every trait costs much more energy than a balanced genome', () => {
  const { c, rng } = setup(); const a = make(c, rng), b = make(c, rng);
  c.genes.fill(127, a * 24, a * 24 + 24); c.genes.fill(255, b * 24, b * 24 + 24);
  expect(metabolicCost(c, b)).toBeGreaterThan(metabolicCost(c, a) * 1.3);
});
