import { test, expect } from 'vitest';
import { Sim } from '../src/sim/sim';
import { cyclePeriod, traitVariance, actionEntropy } from '../src/sim/metrics';
import { Gene } from '../src/sim/genetics';
import { RABBIT } from '../src/sim/species';
import { EventKind } from '../src/sim/events';

const opts = { w: 64, h: 64, capacity: 6000 };
const finite = (a: Float32Array) => { for (let i = 0; i < a.length; i++) if (!Number.isFinite(a[i])) return false; return true; };

test('metrics: cyclePeriod finds a sine period and ignores flat series', () => {
  const sine = Array.from({ length: 200 }, (_, k) => 100 + 50 * Math.sin((2 * Math.PI * k) / 25));
  expect(Math.abs(cyclePeriod(sine) - 25)).toBeLessThanOrEqual(1);
  expect(cyclePeriod(Array(100).fill(5))).toBe(0);
});

// Extinction is an allowed outcome (the vision lists it); these tests check the world is alive, finite and sensitive, not that species survive.
test('4 simulated years on 3 seeds: finite fields, dynamic populations, real events, evolving traits', () => {
  for (const seed of [1, 2, 3]) {
    const sim = new Sim(seed, opts); const rabbits: number[] = [];
    for (let q = 0; q < 16; q++) { sim.step(720); rabbits.push(sim.populations()[RABBIT]); }
    const w = sim.world;
    for (const f of ['plant', 'nutrients', 'fertility', 'elevation', 'danger', 'carcass'] as const) expect(finite(w[f]), `${f} finite (seed ${seed})`).toBe(true);
    for (let i = 0; i < w.w * w.h; i++) { expect(w.plant[i]).toBeGreaterThanOrEqual(0); expect(w.nutrients[i]).toBeGreaterThanOrEqual(0); }
    expect(Math.max(...rabbits) / Math.max(1, Math.min(...rabbits)), `population moves (seed ${seed})`).toBeGreaterThan(1.3);
    const kinds = new Set(sim.events.toArray().map(e => e.kind)); expect(kinds.has(EventKind.Birth) && kinds.has(EventKind.Death)).toBe(true);
    if (sim.populations()[RABBIT] > 20) { expect(traitVariance(sim, RABBIT, Gene.Speed)).toBeGreaterThan(0.0005); let variety = 0; for (let hour = 0; hour < 24 && sim.populations()[RABBIT] > 20; hour++) { variety = Math.max(variety, actionEntropy(sim, RABBIT)); sim.step(1); } // over a day: at any one hour they may all be asleep
      expect(variety).toBeGreaterThan(0.5); }
  }
}, 180000);

test('sensitivity: nudging one creature changes the outcome (the world is not frozen)', () => {
  const a = new Sim(4, opts), b = new Sim(4, opts); a.step(300); b.step(300);
  expect(a.stateHash()).toBe(b.stateHash());
  const c = b.creatures; let i = 0; while (!c.alive[i]) i++; c.x[i] = Math.min(63, c.x[i] + 0.5);
  a.step(2500); b.step(2500);
  expect(b.stateHash()).not.toBe(a.stateHash());
}, 120000);

test('ablation: switching disease off changes the history', () => {
  const run = (on: boolean) => { const s = new Sim(5, opts); s.ctx.params.diseaseOn = on; let peak = 0; for (let q = 0; q < 12; q++) { s.step(720); peak = Math.max(peak, s.populations()[RABBIT]); } return { peak, hash: s.stateHash() }; };
  const withD = run(true), without = run(false);
  expect(without.hash).not.toBe(withD.hash);
  expect(withD.peak).toBeGreaterThan(0); expect(without.peak).toBeGreaterThan(0); // runs diverge; a single seed does not prove disease lowers peaks (chaotic), so only divergence is asserted
}, 180000);
