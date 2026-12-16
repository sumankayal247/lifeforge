/** Wood: fallen branches and deadwood for the fire, poles for shelters, spears and digging sticks. */
import { SimContext } from './context';
import { Flora, fell } from './flora';
import { seasonPhase, TICKS_PER_YEAR as Y } from './plants';
import { HUMAN } from './species';

export const WOOD_LOAD = 2.5; // one person's armful, in days of campfire: about 15-20 kg
const POLE_LOAD = 3;

function campIndex(ctx: SimContext, i: number): number {
  const s = ctx.humans.campSlot[i];
  return s >= 0 && ctx.camps.id[s] !== 0 && ctx.camps.id[s] === ctx.humans.campId[i] ? s : -1;
}
/** A cooking and night fire for a band uses 10-20 kg a day, more when it is cold. Run once a day. */
export function woodTick(ctx: SimContext): void {
  const k = ctx.camps, ph = seasonPhase(ctx.tick), cold = ph < 0.15 || ph > 0.9;
  for (let s = 0; s < k.id.length; s++) {
    if (!k.id[s] || !k.residents[s]) continue;
    k.wood[s] = Math.max(0, k.wood[s] - (cold ? 1.6 : 1));
    k.hut[s] *= 0.992; // brush and grass shelters last about a season or two
    k.tools[s] *= 0.985; // spear points split, digging sticks wear down in weeks to months (Marlowe 2010)
    if (k.tools[s] < 0.75 && k.poles[s] >= 1) { k.poles[s] -= 1; k.tools[s] = Math.min(1, k.tools[s] + 0.34); }
  }
}
export function huntBonus(ctx: SimContext, i: number): number {
  const s = campIndex(ctx, i); return 0.8 + 0.35 * (s >= 0 ? ctx.camps.tools[s] : 0);
}
export function gatherBonus(ctx: SimContext, i: number): number {
  const s = campIndex(ctx, i); return 0.9 + 0.2 * (s >= 0 ? ctx.camps.tools[s] : 0);
}
/** Is there a burning fire within a stone's throw of this point? */
export function fireNear(ctx: SimContext, x: number, y: number): boolean {
  const k = ctx.camps;
  for (let s = 0; s < k.id.length; s++) if (k.id[s] && k.residents[s] && k.wood[s] > 0 && (k.x[s] - x) ** 2 + (k.y[s] - y) ** 2 < 100) return true;
  return false;
}

const REACH = 40;
/** Nearest tree worth walking to: for firewood, deadwood or fallen branches first and a young live tree only as a last resort; for poles, a young straight tree. -1 if none. */
export function findWood(f: Flora, w: { w: number; h: number; idx(x: number, y: number): number }, x0: number, y0: number, poles: boolean): number {
  let young = -1;
  const cx = Math.floor(x0), cy = Math.floor(y0);
  for (let r = 0; r <= REACH; r++) {
    for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx += (Math.abs(dy) === r ? 1 : 2 * r) || 1) {
      const x = cx + dx, y = cy + dy;
      if (x < 0 || y < 0 || x >= w.w || y >= w.h) continue;
      const cell = w.idx(x, y), s = f.at[cell] - 1;
      if (s < 0) continue;
      if (!poles && f.wood[s] >= 0.3) return cell;
      if (young < 0 && f.kind[s] !== 0 && !f.dead[s] && !f.sick[s] && f.size[s] >= 0.35 && f.size[s] <= 0.75) { if (poles) return cell; young = cell; }
    }
  }
  return young;
}
/** One hour of wood work at the person's feet. Returns false when there is nothing more to do here. */
export function chop(ctx: SimContext, i: number, cell: number, poles: boolean): boolean {
  const f = ctx.flora, h = ctx.humans, s = f.at[cell] - 1;
  if (s < 0) return false;
  if (!poles && f.wood[s] > 0.05) {
    const got = Math.min(f.wood[s], 0.6, WOOD_LOAD - h.wood[i]);
    f.wood[s] -= got; h.wood[i] += got;
    return h.wood[i] < WOOD_LOAD - 0.01;
  }
  if (f.kind[s] === 0 || f.dead[s] || f.size[s] < 0.35 || f.size[s] > 0.8) return false;
  if (ctx.rng.next() > 0.22) return true; // a stone axe takes hours
  const size = f.size[s];
  fell(f, ctx.world, s);
  if (poles) h.poles[i] = Math.min(POLE_LOAD, h.poles[i] + 1 + 3 * size);
  h.wood[i] = Math.min(WOOD_LOAD, h.wood[i] + 1.5 * size);
  return false;
}
/** Winter without a fire costs body heat. */
export function coldWithoutFire(ctx: SimContext, i: number): void {
  if (ctx.c.species[i] !== HUMAN) return;
  const ph = ((ctx.tick % Y) / Y);
  if (ph > 0.15 && ph < 0.9) return;
  const s = campIndex(ctx, i);
  if (s < 0 || ctx.camps.wood[s] <= 0) ctx.c.energy[i] = Math.max(0, ctx.c.energy[i] - 0.0002);
}
