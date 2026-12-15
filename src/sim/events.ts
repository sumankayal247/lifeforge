export enum EventKind { Birth, Death, Extinction, Migration, Famine, Drought, Outbreak }
export interface SimEvent { tick: number; kind: EventKind; species: number; a: number; b: number; x: number; y: number; importance: number; count: number }

/** Ring buffer of world events. Bursts of births/deaths in one area and season-week merge into one event with a count. */
export class EventLog {
  readonly capacity: number; total = 0;
  private buf: SimEvent[] = [];
  private open = new Map<number, number>(); // aggregation key -> absolute index (lookup only, never iterated)
  constructor(capacity = 50000) { this.capacity = capacity; }
  push(tick: number, kind: EventKind, species: number, a: number, b: number, x: number, y: number, importance?: number): void {
    const imp = importance ?? (kind === EventKind.Extinction ? 10 : kind === EventKind.Outbreak ? 6 : kind === EventKind.Migration ? 5 : kind === EventKind.Famine || kind === EventKind.Drought ? 6 : 1);
    if (kind === EventKind.Birth || kind === EventKind.Death) {
      const key = ((kind * 8 + species) * 64 + (b & 63)) * 1000000 + Math.floor(x / 16) * 1000 + Math.floor(y / 16);
      const idx = this.open.get(key);
      if (idx !== undefined && idx >= this.total - this.capacity) {
        const e = this.buf[idx % this.capacity];
        if (e && tick - e.tick < 480) { e.count++; e.importance = Math.min(5, 1 + Math.log2(e.count)); return; }
      }
      this.open.set(key, this.total);
    }
    const ev: SimEvent = { tick, kind, species, a, b, x, y, importance: imp, count: 1 };
    this.buf[this.total % this.capacity] = ev; this.total++;
    if (this.open.size > 4096) this.open.clear();
  }
  toArray(): SimEvent[] {
    const n = Math.min(this.total, this.capacity); const out: SimEvent[] = [];
    for (let k = this.total - n; k < this.total; k++) out.push(this.buf[k % this.capacity]);
    return out;
  }
  clear(): void { this.buf = []; this.total = 0; this.open.clear(); }
  restore(events: SimEvent[]): void { this.clear(); for (const e of events) { this.buf[this.total % this.capacity] = e; this.total++; } }
}
