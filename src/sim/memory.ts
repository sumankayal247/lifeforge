export const MEM_FOOD = 0, MEM_WATER = 1, MEM_DANGER = 2;
/** Small fixed memory per creature in flat typed arrays: weighted places that decay and get evicted by weaker ones. */
export class Memory {
  readonly slots: number;
  private kind: Int8Array; private mx: Float32Array; private my: Float32Array; private mw: Float32Array;
  constructor(capacity: number, slots = 4) {
    this.slots = slots; const n = capacity * slots;
    this.kind = new Int8Array(n).fill(-1); this.mx = new Float32Array(n); this.my = new Float32Array(n); this.mw = new Float32Array(n);
  }
  clear(i: number): void { const o = i * this.slots; for (let s = 0; s < this.slots; s++) { this.kind[o + s] = -1; this.mw[o + s] = 0; } }
  remember(i: number, kind: number, x: number, y: number, weight: number): void {
    const o = i * this.slots; let weakest = o, ww = Infinity;
    for (let s = o; s < o + this.slots; s++) {
      if (this.kind[s] === kind && Math.abs(this.mx[s] - x) < 3 && Math.abs(this.my[s] - y) < 3) {
        this.mx[s] = x; this.my[s] = y; this.mw[s] = Math.max(this.mw[s] * 0.9, weight); return;
      }
      const w = this.kind[s] < 0 ? -1 : this.mw[s];
      if (w < ww) { ww = w; weakest = s; }
    }
    if (ww < weight || this.kind[weakest] < 0) { this.kind[weakest] = kind; this.mx[weakest] = x; this.my[weakest] = y; this.mw[weakest] = weight; }
  }
  recall(i: number, kind: number): { x: number; y: number; w: number } | null {
    const o = i * this.slots; let best = -1, bw = 0.05;
    for (let s = o; s < o + this.slots; s++) if (this.kind[s] === kind && this.mw[s] > bw) { bw = this.mw[s]; best = s; }
    return best < 0 ? null : { x: this.mx[best], y: this.my[best], w: bw };
  }
  /** social learning: `to` copies `from`'s places, weighted by trust (0..1) */
  share(from: number, to: number, trust: number): void {
    const o = from * this.slots;
    for (let s = o; s < o + this.slots; s++) if (this.kind[s] >= 0 && this.mw[s] > 0.1) this.remember(to, this.kind[s], this.mx[s], this.my[s], this.mw[s] * trust);
  }
  decay(i: number, f = 0.97): void {
    const o = i * this.slots;
    for (let s = o; s < o + this.slots; s++) { this.mw[s] *= f; if (this.mw[s] < 0.03) { this.kind[s] = -1; this.mw[s] = 0; } }
  }
  /** drop remembered places of this kind near (x,y): used when a remembered spot turns out to be empty */
  forget(i: number, kind: number, x: number, y: number, r = 4): void {
    const o = i * this.slots;
    for (let s = o; s < o + this.slots; s++) if (this.kind[s] === kind && Math.abs(this.mx[s] - x) < r && Math.abs(this.my[s] - y) < r) { this.kind[s] = -1; this.mw[s] = 0; }
  }
  count(i: number): number { let n = 0; const o = i * this.slots; for (let s = o; s < o + this.slots; s++) if (this.kind[s] >= 0) n++; return n; }
  export(i: number): { kind: number; x: number; y: number; w: number }[] {
    const o = i * this.slots; const out = [];
    for (let s = o; s < o + this.slots; s++) if (this.kind[s] >= 0) out.push({ kind: this.kind[s], x: this.mx[s], y: this.my[s], w: this.mw[s] });
    return out;
  }
  buffers(): (Int8Array | Float32Array)[] { return [this.kind, this.mx, this.my, this.mw]; }
}
