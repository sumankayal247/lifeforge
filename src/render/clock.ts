/** Simulation speeds offered in the UI, in ticks per second (1 tick = 1 simulated hour). */
/** WorldBox pacing: at 1x a year takes about 50 real seconds. A year here is 2880 ticks. */
const YEAR_AT_1X = 2880 / 50;
export const SPEEDS = [
  { tps: 24 / 300, label: 'Slow', hint: 'a day every 5 min' },
  { tps: 2, label: 'Watch', hint: 'a day every 12 s' },
  { tps: YEAR_AT_1X, label: '1×', hint: 'a year every 50 s' },
  { tps: YEAR_AT_1X * 2, label: '2×', hint: 'a year every 25 s' },
  { tps: YEAR_AT_1X * 3, label: '3×', hint: 'a year every 17 s' },
  { tps: YEAR_AT_1X * 4, label: '4×', hint: 'a year every 12 s' },
  { tps: YEAR_AT_1X * 5, label: '5×', hint: 'a year every 10 s' },
  { tps: YEAR_AT_1X * 40, label: 'Sonic', hint: '40×, or as fast as your computer can' },
];
export const DEFAULT_SPEED = 2;
/** Measures the real time between simulation ticks so drawing can move smoothly from one tick to the next. */
export class TickClock {
  private tick = -1; private at = 0; private gap = 0; private expected = 0;
  /** tell the clock the requested speed, so the first gap after a speed change is already about right */
  setRate(tps: number): void { this.expected = 1000 / tps; this.gap = this.expected; }
  /** returns true when this snapshot belongs to a new tick */
  onSnapshot(tick: number, now: number): boolean {
    if (tick === this.tick) return false;
    if (this.tick >= 0 && tick > this.tick) {
      // the gap before a speed change says nothing about the new speed
      const g = Math.min(Math.max(2000, this.expected * 2), now - this.at);
      if (!this.expected || (g > this.expected * 0.5 && g < this.expected * 2)) this.gap = this.gap ? this.gap * 0.6 + g * 0.4 : g;
    }
    this.tick = tick; this.at = now; return true;
  }
  alpha(now: number): number { return this.gap > 0 ? Math.max(0, Math.min(1, (now - this.at) / this.gap)) : 1; }
  reset(): void { this.tick = -1; this.gap = this.expected; this.at = 0; }
}
