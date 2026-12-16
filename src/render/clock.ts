/** Simulation speeds offered in the UI, in ticks per second (1 tick = 1 simulated hour). */
export const SPEEDS = [
  // 1x is a simulated day in five real minutes
  { tps: 24 / 300, label: '1×', hint: 'a day every 5 min' },
  { tps: 48 / 300, label: '2×', hint: 'a day every 2.5 min' },
  { tps: 96 / 300, label: '4×', hint: 'a day every 75 s' },
  { tps: 192 / 300, label: '8×', hint: 'a day every 38 s' },
  { tps: 384 / 300, label: '16×', hint: 'a day every 19 s' },
  { tps: 768 / 300, label: '32×', hint: 'a day every 9 s' },
  { tps: 24, label: 'Day', hint: 'a day every second' },
  { tps: 120, label: 'Week', hint: 'about a week every second' },
  { tps: 720, label: 'Season', hint: 'about a month every second' },
  { tps: 6144, label: 'Max', hint: 'as fast as your computer can' },
];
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
