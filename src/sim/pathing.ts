/** Getting there: routes around water, and a detector for creatures that have stopped getting anywhere. */
import { SimContext } from './context';
import { World } from './world';
import { Action } from './actions';

const R = 40, SIDE = 2 * R + 1;
// scratch space reused between searches; every search overwrites what it reads
const from = new Int32Array(SIDE * SIDE), queue = new Int32Array(SIDE * SIDE), path = new Int32Array(SIDE * SIDE);
const DX = [1, -1, 0, 0, 1, 1, -1, -1], DY = [0, 0, 1, -1, 1, -1, 1, -1];

/** True if a straight walk from (x,y) toward (tx,ty) meets water within `reach` cells. */
export function waterAhead(w: World, x: number, y: number, tx: number, ty: number, reach: number): boolean {
  const d = Math.hypot(tx - x, ty - y), n = Math.ceil(Math.min(d, reach) * 2);
  for (let s = 1; s <= n; s++) {
    const px = Math.floor(x + ((tx - x) * s) / (2 * Math.max(d, 1e-6))), py = Math.floor(y + ((ty - y) * s) / (2 * Math.max(d, 1e-6)));
    if (w.inBounds(px, py) && w.water[w.idx(px, py)] > 0.5) return true;
  }
  return false;
}

/**
 * Where to be after walking `step` cells along the shortest dry route toward (tx,ty), searching up to 40 cells around.
 * If the target itself cannot be reached, heads for the reachable spot closest to it. Null if there is no better spot.
 */
export function detour(w: World, x: number, y: number, tx: number, ty: number, step: number): { x: number; y: number } | null {
  const sx = Math.floor(x), sy = Math.floor(y), gx = Math.floor(tx), gy = Math.floor(ty);
  from.fill(-1);
  const start = R * SIDE + R;
  from[start] = start; queue[0] = start;
  let head = 0, tail = 1, best = start, bd = (sx - gx) ** 2 + (sy - gy) ** 2;
  while (head < tail && bd > 0) {
    const cur = queue[head++], lx = (cur % SIDE) - R, ly = ((cur / SIDE) | 0) - R;
    for (let k = 0; k < 8; k++) {
      const nx = lx + DX[k], ny = ly + DY[k];
      if (nx < -R || nx > R || ny < -R || ny > R) continue;
      const n = (ny + R) * SIDE + nx + R;
      if (from[n] >= 0) continue;
      const wx = sx + nx, wy = sy + ny;
      if (!w.inBounds(wx, wy) || w.water[w.idx(wx, wy)] > 0.5) continue;
      if (k > 3 && (w.water[w.idx(sx + lx, wy)] > 0.5 || w.water[w.idx(wx, sy + ly)] > 0.5)) continue; // no squeezing between two water cells
      from[n] = cur; queue[tail++] = n;
      const d = (wx - gx) ** 2 + (wy - gy) ** 2;
      if (d < bd) { bd = d; best = n; }
    }
  }
  if (best === start) return null;
  let len = 0;
  for (let p = best; p !== start; p = from[p]) path[len++] = p;
  const p = path[len - Math.min(len, Math.max(1, Math.round(step)))];
  return { x: sx + (p % SIDE) - R + 0.5, y: sy + ((p / SIDE) | 0) - R + 0.5 };
}

/** Hours without getting anywhere before a creature is considered stuck. */
const PATIENCE = 24;
/** Doing these on one spot for hours is normal. */
const STATIONARY = new Set<number>([Action.Rest, Action.Watch, Action.Talk, Action.Carried, Action.Mourn, Action.Build, Action.Defend, Action.Underground]);

/** Call every tick. A creature that has been trying to go somewhere for a day without moving drops what it is doing and walks off. */
export function unstick(ctx: SimContext, i: number): void {
  const c = ctx.c;
  const arrived = Math.abs(c.tx[i] - c.x[i]) + Math.abs(c.ty[i] - c.y[i]) < 2.5;
  if (STATIONARY.has(c.action[i]) || arrived || Math.abs(c.x[i] - c.anchorX[i]) + Math.abs(c.y[i] - c.anchorY[i]) > 1.5 || c.anchorAt[i] === 0) {
    c.anchorX[i] = c.x[i]; c.anchorY[i] = c.y[i]; c.anchorAt[i] = ctx.tick;
    return;
  }
  if (ctx.tick - c.anchorAt[i] < PATIENCE) return;
  const w = ctx.world;
  let tx = c.x[i], ty = c.y[i];
  for (let tries = 0; tries < 12; tries++) {
    const a = ctx.rng.next() * Math.PI * 2, r = 8 + ctx.rng.next() * 8, x = c.x[i] + Math.cos(a) * r, y = c.y[i] + Math.sin(a) * r;
    if (x > 1 && y > 1 && x < w.w - 1 && y < w.h - 1 && w.water[w.idx(Math.floor(x), Math.floor(y))] < 0.5) { tx = x; ty = y; break; }
  }
  c.action[i] = Action.Wander; c.targetSlot[i] = -1; c.targetId[i] = 0; c.pause[i] = 0;
  c.tx[i] = tx; c.ty[i] = ty; c.nextDecide[i] = ctx.tick + 10;
  c.anchorX[i] = c.x[i]; c.anchorY[i] = c.y[i]; c.anchorAt[i] = ctx.tick;
}
