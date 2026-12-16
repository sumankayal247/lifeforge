/** The event log on the right: which events belong under which tab. */
import { EventKind as K, SimEvent } from '../sim/events';

export const TABS = ['All', 'People', 'Deaths', 'Births', 'Major'];
const KINDS: Record<string, K[]> = {
  People: [K.HumanBirth, K.HumanDeath, K.Couple, K.CampFounded, K.CampMoved, K.Garden, K.Newcomer],
  Deaths: [K.Death, K.HumanDeath],
  Births: [K.Birth, K.HumanBirth],
  Major: [K.Extinction, K.Famine, K.Drought, K.Outbreak, K.Migration, K.CampFounded, K.CampMoved, K.Garden, K.Newcomer],
};
export function inTab(tab: string, e: SimEvent): boolean {
  return !KINDS[tab] || KINDS[tab].includes(e.kind);
}
/** The newest events for every tab, oldest first, so a flood of one kind cannot empty the other tabs. */
export function recentForFeed(events: SimEvent[], perTab = 60): SimEvent[] {
  const left = TABS.map(() => perTab), out: SimEvent[] = [];
  for (let k = events.length - 1; k >= 0; k--) {
    let wanted = false;
    TABS.forEach((t, n) => { if (left[n] > 0 && inTab(t, events[k])) { left[n]--; wanted = true; } });
    if (wanted) out.push(events[k]);
  }
  return out.reverse();
}

const MAX_ROWS = 400;
const keyOf = (e: SimEvent) => `${e.tick}|${e.kind}|${e.species}|${e.a}|${e.b}|${e.x}|${e.y}`;
/** What the open tab has seen since it was opened or cleared, newest first. Nothing is kept from before that. */
export class FeedLog {
  tab = 'All'; items: SimEvent[] = []; private since = 0;
  open(tab: string, now: number): void { this.tab = tab; this.clear(now); }
  clear(now: number): void { this.since = now; this.items = []; }
  add(events: SimEvent[]): void {
    const at = new Map(this.items.map((e, k) => [keyOf(e), k])), fresh: SimEvent[] = [];
    for (const e of events) {
      if (e.tick <= this.since || !inTab(this.tab, e)) continue;
      const k = at.get(keyOf(e));
      if (k !== undefined) this.items[k] = e; else fresh.push(e);
    }
    if (fresh.length) this.items = [...fresh.sort((a, b) => b.tick - a.tick), ...this.items].slice(0, MAX_ROWS);
  }
}
