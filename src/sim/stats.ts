export interface PopSample { tick: number; pop: number[] }
/** Rolling population history sampled from live state. */
export class History {
  samples: PopSample[] = []; readonly max: number;
  constructor(max = 3000) { this.max = max; }
  record(tick: number, pop: ArrayLike<number>): void {
    this.samples.push({ tick, pop: Array.from(pop) });
    if (this.samples.length > this.max) this.samples.splice(0, this.samples.length - this.max);
  }
}
