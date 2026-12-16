import { HUMAN } from '../sim/species';
import { SNAP_STRIDE, CAMP_STRIDE } from '../sim/protocol';
import { Action } from '../sim/actions';

/** Drawing only. In the sim everyone "at camp" heads for the fire's coordinates; on screen they sit in a ring round it,
 *  as people do, with the front left open so the flame can be seen. */
const RINGS = [{ rx: 2.7, seats: 8 }, { rx: 4.0, seats: 13 }, { rx: 5.3, seats: 18 }];
const GAP = 0.75; // radians either side of straight-down kept empty
const SEATS: { x: number; y: number }[] = RINGS.flatMap(r => {
  const out = [], from = Math.PI / 2 + GAP, span = Math.PI * 2 - 2 * GAP;
  for (let n = 0; n < r.seats; n++) { const a = from + (span * (n + 0.5)) / r.seats; out.push({ x: Math.cos(a) * r.rx, y: Math.sin(a) * r.rx * 0.72 }); }
  // fill from the back of the fire outwards to the sides
  return out.sort((p, q) => p.y - q.y);
});
const SETTLED = new Set<number>([Action.Rest, Action.Talk, Action.Graze, Action.Mate, Action.Build]);
const ARRIVING = new Set<number>([Action.Haul, Action.Wander]);

export class Seating {
  /** person id -> where to draw them */
  readonly at = new Map<number, { x: number; y: number; fireX: number }>();
  private held = new Map<number, { camp: string; seat: number }>();
  update(data: Float32Array, count: number, camps: readonly number[]): void {
    this.at.clear();
    const next = new Map<number, { camp: string; seat: number }>(), taken = new Map<string, Set<number>>();
    const found: { o: number; k: number; key: string }[] = [], carried: number[] = [];
    for (let n = 0; n < count; n++) {
      const o = n * SNAP_STRIDE;
      if (data[o + 4] !== HUMAN) continue;
      const act = data[o + 5];
      if (act === Action.Carried) { carried.push(o); continue; }
      const settled = SETTLED.has(act);
      if (!settled && !ARRIVING.has(act)) continue;
      for (let k = 0; k < camps.length; k += CAMP_STRIDE) {
        if (!camps[k + 3]) continue;
        if (Math.hypot(data[o + 1] - camps[k], data[o + 2] - camps[k + 1]) < (settled ? 5 : 2.5)) { found.push({ o, k, key: camps[k] + ',' + camps[k + 1] }); break; }
      }
    }
    // whoever already has a seat keeps it; newcomers take the lowest free one
    for (const f of found) {
      const id = data[f.o], h = this.held.get(id);
      let t = taken.get(f.key); if (!t) taken.set(f.key, t = new Set());
      if (h && h.camp === f.key && !t.has(h.seat)) { t.add(h.seat); next.set(id, h); }
    }
    for (const f of found) {
      const id = data[f.o], t = taken.get(f.key)!;
      let h = next.get(id);
      if (!h) { let s = 0; while (t.has(s)) s++; t.add(s); next.set(id, h = { camp: f.key, seat: s }); }
      const p = SEATS[h.seat % SEATS.length];
      this.at.set(id, { x: camps[f.k] + p.x, y: camps[f.k + 1] + p.y, fireX: camps[f.k] });
    }
    // a baby on someone's back goes wherever that someone is drawn
    for (const o of carried) {
      let best: (typeof found)[number] | null = null, bd = 1;
      for (const f of found) { const d = Math.hypot(data[o + 1] - data[f.o + 1], data[o + 2] - data[f.o + 2]); if (d < bd) { bd = d; best = f; } }
      if (best) this.at.set(data[o], this.at.get(data[best.o])!);
    }
    this.held = next;
  }
}

/** How solid to draw a tree at (x, y): see-through where it would hide a lived-in camp, fire and all. */
export function campClearing(camps: readonly number[] | undefined, x: number, y: number): number {
  if (!camps) return 1;
  let a = 1;
  for (let k = 0; k < camps.length; k += CAMP_STRIDE) {
    if (!camps[k + 3]) continue;
    const dx = x - camps[k], dy = y - camps[k + 1];
    if (dx > -8 && dx < 8 && dy > -4 && dy < 11) a = Math.min(a, 0.22); // trees are tall: ones in front reach up over the camp
  }
  return a;
}
