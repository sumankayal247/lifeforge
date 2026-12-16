/** Simulation speeds offered in the UI, in ticks per second (1 tick = 1 simulated hour). */
export const SPEEDS = [
  { tps: 2, label: 'Watch', hint: 'a day every 12 s' },
  { tps: 24, label: 'Day', hint: 'a day every second' },
  { tps: 120, label: 'Week', hint: 'about a week every second' },
  { tps: 720, label: 'Season', hint: 'about a month every second' },
  { tps: 6144, label: 'Max', hint: 'as fast as your computer can' },
];
/** Measures the real time between simulation ticks so drawing can move smoothly from one tick to the next. */
export class TickClock {
  private tick = -1; private at = 0; private gap = 0;
  /** returns true when this snapshot belongs to a new tick */
  onSnapshot(tick: number, now: number): boolean {
    if (tick === this.tick) return false;
    if (this.tick >= 0 && tick > this.tick) {
      const g = Math.min(2000, now - this.at);
      this.gap = this.gap ? this.gap * 0.6 + g * 0.4 : g;
    }
    this.tick = tick; this.at = now; return true;
  }
  alpha(now: number): number { return this.gap > 0 ? Math.max(0, Math.min(1, (now - this.at) / this.gap)) : 1; }
  reset(): void { this.tick = -1; this.gap = 0; this.at = 0; }
}
