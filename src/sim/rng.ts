/** Seeded deterministic RNG (mulberry32 over a hashed seed). No Math.random anywhere in sim code. */
export function hashSeed(seed: number): number {
  let h = 2166136261 >>> 0;
  const n = Number.isFinite(seed) ? seed : 0;
  const lo = Math.floor(n % 4294967296) >>> 0;
  const hi = Math.floor(n / 4294967296) >>> 0;
  for (const w of [lo, hi, 0x9e3779b9]) {
    h ^= w; h = Math.imul(h, 16777619); h ^= h >>> 15; h = Math.imul(h, 2246822507); h ^= h >>> 13;
  }
  return h >>> 0;
}
export class Rng {
  private s: number;
  private spare: number | null = null;
  constructor(seed: number) { this.s = hashSeed(seed); }
  next(): number {
    this.s = (this.s + 0x6d2b79f5) >>> 0;
    let t = this.s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  int(n: number): number { return Math.floor(this.next() * n); }
  range(a: number, b: number): number { return a + (b - a) * this.next(); }
  gauss(): number {
    if (this.spare !== null) { const v = this.spare; this.spare = null; return v; }
    let u = 0; while (u === 0) u = this.next();
    const v = this.next();
    const m = Math.sqrt(-2 * Math.log(u));
    this.spare = m * Math.sin(2 * Math.PI * v);
    return m * Math.cos(2 * Math.PI * v);
  }
  fork(label: number): Rng { return new Rng(this.s * 31 + label * 7919 + 1); }
  getState(): number { return this.s; }
  setState(s: number): void { this.s = s >>> 0; this.spare = null; }
  getSpare(): number | null { return this.spare; }
  setSpare(v: number | null): void { this.spare = v; }
}
