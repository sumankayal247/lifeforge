import { Creatures } from './creatures';
import { Rng } from './rng';
import { GENE_COUNT } from './species';

export enum Gene { Speed, Sense, Endurance, Metabolism, Fertility, Lifespan, DiseaseResist, Boldness, Social, Vigilance, Patience, Habitat }
export const GENE_N = GENE_COUNT;
export { GENE_COUNT };

const base = (i: number) => i * GENE_COUNT * 2;

export function randomGenome(c: Creatures, i: number, rng: Rng): void {
  const o = base(i);
  for (let j = 0; j < GENE_COUNT * 2; j++) c.genes[o + j] = clamp8(127 + rng.gauss() * 32);
}
function clamp8(v: number): number { return v < 0 ? 0 : v > 255 ? 255 : Math.round(v); }

/** One allele from each parent (random of its two), then Gaussian mutation with probability mutationRate. */
export function inheritFrom(c: Creatures, child: number, ga: Uint8Array, oa: number, gb: Uint8Array, ob: number, rng: Rng, mutationRate: number): void {
  const oc = base(child);
  for (let g = 0; g < GENE_COUNT; g++) {
    let x = ga[oa + g * 2 + (rng.next() < 0.5 ? 0 : 1)];
    let y = gb[ob + g * 2 + (rng.next() < 0.5 ? 0 : 1)];
    if (rng.next() < mutationRate) x = clamp8(x + rng.gauss() * 14);
    if (rng.next() < mutationRate) y = clamp8(y + rng.gauss() * 14);
    c.genes[oc + g * 2] = x; c.genes[oc + g * 2 + 1] = y;
  }
}
export function inherit(c: Creatures, child: number, a: number, b: number, rng: Rng, mutationRate: number): void {
  inheritFrom(c, child, c.genes, base(a), c.genes, base(b), rng, mutationRate);
  c.parentIdA[child] = c.id[a]; c.parentIdB[child] = c.id[b];
}
/** 0..1, mean of the two alleles */
export function trait(c: Creatures, i: number, g: Gene): number { const o = base(i) + g * 2; return (c.genes[o] + c.genes[o + 1]) / 510; }

export function geneticDistance(c: Creatures, a: number, b: number): number {
  let s = 0; for (let g = 0; g < GENE_COUNT; g++) s += Math.abs(trait(c, a, g) - trait(c, b, g));
  return s / GENE_COUNT;
}

/** Ring of (id → parents) so dead ancestors stay resolvable and recycled slots never confuse lineage. */
export class AncestryLog {
  private ids: Uint32Array; private pa: Uint32Array; private pb: Uint32Array; private mask: number;
  constructor(size = 1 << 16) { this.ids = new Uint32Array(size); this.pa = new Uint32Array(size); this.pb = new Uint32Array(size); this.mask = size - 1; }
  record(id: number, a: number, b: number): void { const k = id & this.mask; this.ids[k] = id; this.pa[k] = a; this.pb[k] = b; }
  parents(id: number): [number, number] { const k = id & this.mask; return this.ids[k] === id ? [this.pa[k], this.pb[k]] : [0, 0]; }
  toJSON() { return { ids: this.ids, pa: this.pa, pb: this.pb }; }
  exportBuffers(): Uint32Array[] { return [this.ids, this.pa, this.pb]; }
  importBuffers(b: Uint32Array[]): void { this.ids.set(b[0]); this.pa.set(b[1]); this.pb.set(b[2]); }
}
function ancestors(id: number, log: AncestryLog): number[][] {
  const out: number[][] = [[id, 1]];
  let frontier: number[][] = [[id, 1]];
  for (let d = 1; d <= 3; d++) {
    const next: number[][] = [];
    for (const [fid, w] of frontier) { const [p, q] = log.parents(fid); for (const par of [p, q]) if (par) { next.push([par, w * 0.5]); out.push([par, w * 0.5]); } }
    frontier = next;
  }
  return out;
}
/** Relatedness 0..1 within 3 generations (parent-child 0.5, siblings 0.5, first cousins 0.125). */
export function kinship(c: Creatures, a: number, b: number, log: AncestryLog): number {
  const ia = c.id[a], ib = c.id[b]; if (ia === ib) return 1;
  const A = ancestors(ia, log), B = ancestors(ib, log);
  let k = 0; for (const [xa, wa] of A) for (const [xb, wb] of B) if (xa === xb) k += wa * wb;
  return Math.min(1, k);
}

// ---- derived traits with real trade-offs (no free upgrades) ----
export function speedMult(c: Creatures, i: number): number { return 0.7 + 0.6 * trait(c, i, Gene.Speed); }
export function senseMult(c: Creatures, i: number): number { return 0.7 + 0.6 * trait(c, i, Gene.Sense); }
/** Energy burn multiplier: speed, senses, metabolism and fertility all cost energy. */
export function metabolicCost(c: Creatures, i: number): number {
  return 0.5 + 0.55 * trait(c, i, Gene.Metabolism) + 0.45 * trait(c, i, Gene.Speed) + 0.3 * trait(c, i, Gene.Sense) + 0.25 * trait(c, i, Gene.Fertility) + 0.2 * trait(c, i, Gene.Endurance);
}
/** Lifespan multiplier; fertility shortens it. */
export function lifespanMult(c: Creatures, i: number): number { return Math.max(0.5, 0.8 + 0.5 * trait(c, i, Gene.Lifespan) - 0.3 * trait(c, i, Gene.Fertility)); }
export function fertilityMult(c: Creatures, i: number): number { return 0.6 + 0.8 * trait(c, i, Gene.Fertility); }
