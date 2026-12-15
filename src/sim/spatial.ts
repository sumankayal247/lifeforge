import { Creatures } from './creatures';

/** Uniform grid, rebuilt by counting sort into flat typed arrays (no per-call allocation). */
export class SpatialHash {
  private cx: number; private cy: number; private cell: number;
  private start: Int32Array; private items: Int32Array; private w: number; private h: number;
  constructor(w: number, h: number, cell: number) {
    this.w = w; this.h = h; this.cell = cell;
    this.cx = Math.ceil(w / cell); this.cy = Math.ceil(h / cell);
    this.start = new Int32Array(this.cx * this.cy + 1); this.items = new Int32Array(0);
  }
  private cellOf(x: number, y: number): number {
    let gx = Math.floor(x / this.cell), gy = Math.floor(y / this.cell);
    gx = gx < 0 ? 0 : gx >= this.cx ? this.cx - 1 : gx; gy = gy < 0 ? 0 : gy >= this.cy ? this.cy - 1 : gy;
    return gy * this.cx + gx;
  }
  rebuild(c: Creatures): void {
    if (this.items.length < c.capacity) this.items = new Int32Array(c.capacity);
    const s = this.start; s.fill(0);
    for (let i = 0; i < c.high; i++) if (c.alive[i]) s[this.cellOf(c.x[i], c.y[i]) + 1]++;
    for (let k = 1; k < s.length; k++) s[k] += s[k - 1];
    const fill = new Int32Array(s.length - 1);
    for (let i = 0; i < c.high; i++) if (c.alive[i]) { const k = this.cellOf(c.x[i], c.y[i]); this.items[s[k] + fill[k]++] = i; }
    this.c = c;
  }
  private c!: Creatures;
  /** fills `out` with slots within r of (x,y); returns count (truncated to out.length) */
  query(x: number, y: number, r: number, out: Int32Array): number {
    const c = this.c; let n = 0; const r2 = r * r;
    const g0x = Math.max(0, Math.floor((x - r) / this.cell)), g1x = Math.min(this.cx - 1, Math.floor((x + r) / this.cell));
    const g0y = Math.max(0, Math.floor((y - r) / this.cell)), g1y = Math.min(this.cy - 1, Math.floor((y + r) / this.cell));
    for (let gy = g0y; gy <= g1y; gy++) for (let gx = g0x; gx <= g1x; gx++) {
      const k = gy * this.cx + gx;
      for (let p = this.start[k]; p < this.start[k + 1]; p++) {
        const i = this.items[p]; const dx = c.x[i] - x, dy = c.y[i] - y;
        if (dx * dx + dy * dy <= r2) { if (n >= out.length) return n; out[n++] = i; }
      }
    }
    return n;
  }
}
