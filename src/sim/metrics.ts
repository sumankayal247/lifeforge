import { Sim } from './sim';
import { trait, Gene } from './genetics';

/** Dominant cycle length (in samples) from the autocorrelation peak; 0 if the series is flat or has no cycle. */
export function cyclePeriod(series: number[]): number {
  const n = series.length; if (n < 8) return 0;
  const mean = series.reduce((a, b) => a + b, 0) / n; const x = series.map(v => v - mean);
  const v0 = x.reduce((a, b) => a + b * b, 0); if (v0 < 1e-9) return 0;
  const ac = (lag: number) => { let s = 0; for (let i = 0; i + lag < n; i++) s += x[i] * x[i + lag]; return s / v0; };
  let k = 1; while (k < n / 2 && ac(k) > 0) k++; // skip the initial positive lobe
  let best = 0, bl = 0; for (let lag = k; lag < n / 2; lag++) { const a = ac(lag); if (a > best) { best = a; bl = lag; } }
  return best > 0.15 ? bl : 0;
}
/** Variance of an inherited trait among living members of a species. */
export function traitVariance(sim: Sim, species: number, g: Gene): number {
  const c = sim.creatures; const v: number[] = [];
  for (let i = 0; i < c.high; i++) if (c.alive[i] && c.species[i] === species) v.push(trait(c, i, g));
  if (v.length < 2) return 0; const m = v.reduce((a, b) => a + b, 0) / v.length; return v.reduce((a, b) => a + (b - m) ** 2, 0) / v.length;
}
/** Shannon entropy (bits) of what members of a species are doing right now. */
export function actionEntropy(sim: Sim, species: number): number {
  const c = sim.creatures; const n = new Array<number>(16).fill(0); let t = 0;
  for (let i = 0; i < c.high; i++) if (c.alive[i] && c.species[i] === species) { n[c.action[i]]++; t++; }
  if (!t) return 0; return -n.filter(v => v > 0).reduce((a, v) => a + (v / t) * Math.log2(v / t), 0);
}
