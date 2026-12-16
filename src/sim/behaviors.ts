import { fireNear } from './wood';
import { SimContext } from './context';
import { SPECIES } from './species';
import { Action } from './actions';
import { speedMult, trait, Gene } from './genetics';
import { graze } from './plants';
import { MEM_FOOD, MEM_WATER } from './memory';
import { die, tryMate, CAUSE_PREDATION } from './lifecycle';
import { detectionRange } from './ai';
import { FLAG_HURT } from './creatures';
import { escapePoint } from './social';
import { bodyOf } from './bodies';
import { browse } from './flora';
import { survivedAttack, witnessKill } from './learning';
import { waterAhead, detour } from './pathing';
/** hours a predator will spend on one stalk before it loses interest */
const STALK_PATIENCE = 10;
import { RUSH } from './ai';
/** energy a predator takes in per hour at a carcass: a fox bolts a rabbit, a lion feeds for much of a day */
const FEED_RATE = [0, 0, 0.055, 0.12, 0];

function waterAt(ctx: SimContext, x: number, y: number): boolean {
  const w = ctx.world; if (x < 0 || y < 0 || x >= w.w || y >= w.h) return true;
  return w.water[w.idx(Math.floor(x), Math.floor(y))] > 0.5;
}
/** Is any water cell within `r` of (x,y)? Checks every cell in range, so a one-cell river is never stepped over. */
export function waterNear(ctx: SimContext, x: number, y: number, r: number): boolean {
  const w = ctx.world;
  const x0 = Math.max(0, Math.floor(x - r)), x1 = Math.min(w.w - 1, Math.floor(x + r)), y0 = Math.max(0, Math.floor(y - r)), y1 = Math.min(w.h - 1, Math.floor(y + r));
  for (let cy = y0; cy <= y1; cy++) for (let cx = x0; cx <= x1; cx++) {
    if (w.water[w.idx(cx, cy)] <= 0.5 || w.salt[w.idx(cx, cy)]) continue;
    const dx = Math.max(cx - x, 0, x - (cx + 1)), dy = Math.max(cy - y, 0, y - (cy + 1));
    if (dx * dx + dy * dy <= r * r) return true;
  }
  return false;
}
/** Deer, lions and people will wade fresh water if there is dry ground within a couple of cells beyond it. */
function canWade(ctx: SimContext, sp: number, x: number, y: number, ux: number, uy: number): boolean {
  if (sp === 0 || sp === 3) return false;
  const w = ctx.world, px = Math.floor(x), py = Math.floor(y);
  if (!w.inBounds(px, py) || w.salt[w.idx(px, py)]) return false;
  for (let k = 1; k <= 3; k++) if (!waterAt(ctx, x + ux * k, y + uy * k)) return true;
  return false;
}
/** Step toward (or away from) a point. Water stops most animals; they slide along shores. */
export function move(ctx: SimContext, i: number, tx: number, ty: number, frac: number, away = false): void {
  const c = ctx.c, w = ctx.world, sp = SPECIES[c.species[i]];
  let dx = tx - c.x[i], dy = ty - c.y[i]; if (away) { dx = -dx; dy = -dy; }
  const d = Math.hypot(dx, dy);
  if (d < 1e-4) { c.vx[i] = 0; c.vy[i] = 0; return; }
  const adult = c.age[i] >= sp.adultAge;
  let step = sp.baseSpeed * speedMult(c, i) * frac * (adult ? 1 : 0.75) * (c.health[i] < 0.5 ? 0.7 : 1) * (0.4 + 0.6 * Math.min(1, c.stamina[i] * 2.5));
  if (!away) step = Math.min(step, d);
  const ux = dx / d, uy = dy / d;
  if (!away && d > 1.5 && !waterAt(ctx, tx, ty) && waterAhead(w, c.x[i], c.y[i], tx, ty, 40) && !canWade(ctx, c.species[i], c.x[i] + ux, c.y[i] + uy, ux, uy)) {
    const via = detour(w, c.x[i], c.y[i], tx, ty, step); // walk round it
    if (via) {
      c.vx[i] = via.x - c.x[i]; c.vy[i] = via.y - c.y[i];
      if (c.vx[i] !== 0 || c.vy[i] !== 0) c.heading[i] = Math.atan2(c.vy[i], c.vx[i]);
      c.x[i] = via.x; c.y[i] = via.y; return;
    }
  }
  // sub-steps so fast animals cannot hop over a narrow river or lake shore
  let nx = c.x[i], ny = c.y[i]; const sub = Math.max(1, Math.ceil(step / 0.8)), each = step / sub;
  for (let k = 0; k < sub; k++) {
    let px = w.clampX(nx + ux * each), py = w.clampY(ny + uy * each);
    if (waterAt(ctx, px, py) && !canWade(ctx, c.species[i], px, py, ux, uy)) {
      if (!waterAt(ctx, px, ny)) py = ny; else if (!waterAt(ctx, nx, py)) px = nx; else { c.heading[i] += 1.2 + ctx.rng.next(); break; }
    }
    nx = px; ny = py;
  }
  c.vx[i] = nx - c.x[i]; c.vy[i] = ny - c.y[i];
  if (c.vx[i] !== 0 || c.vy[i] !== 0) c.heading[i] = Math.atan2(c.vy[i], c.vx[i]);
  c.x[i] = nx; c.y[i] = ny;
  const cell = w.idx(Math.floor(nx), Math.floor(ny)); w.wear[cell] = Math.min(1, w.wear[cell] + 0.0008);
}

/** Other lions working the same animal, up to two. */
function packmates(ctx: SimContext, i: number, prey: number): number {
  const c = ctx.c, n = ctx.hash.query(c.x[prey], c.y[prey], 9, ctx.scratch2);
  let m = 0;
  for (let k = 0; k < n && m < 2; k++) {
    const j = ctx.scratch2[k];
    if (j !== i && c.alive[j] && c.species[j] === 2 && c.age[j] >= SPECIES[2].adultAge && (c.action[j] === Action.Hunt || c.action[j] === Action.Stalk) && c.targetSlot[j] === prey && c.targetId[j] === c.id[prey]) m++;
  }
  return m;
}
/** Chance that one strike kills. Juveniles are slower, weaker and naive, so they are caught far more often. */
export function attackChance(ctx: SimContext, i: number, prey: number): number {
  const c = ctx.c, ps = SPECIES[c.species[prey]];
  const n = ctx.hash.query(c.x[prey], c.y[prey], 3, ctx.scratch);
  let herd = 0; for (let k = 0; k < n; k++) if (c.species[ctx.scratch[k]] === c.species[prey]) herd++;
  const cover = Math.min(1, ctx.world.plant[ctx.world.idx(Math.floor(c.x[prey]), Math.floor(c.y[prey]))] / 0.6);
  // about one rush in four ends in a kill for lions in the field; only the nearest few herd-mates get in a hunter's way
  let p = 0.45 * (speedMult(c, i) / speedMult(c, prey)) * (0.85 + 0.5 * trait(c, i, Gene.Patience)) * (1 - 0.4 * cover) / (1 + 0.07 * Math.min(herd, 5));
  if (c.species[i] === 2) p *= 1 + 0.4 * packmates(ctx, i, prey); // two or three lions succeed far more often than one
  if (c.age[prey] < ps.adultAge) p *= 2.2 - 1.2 * (c.age[prey] / ps.adultAge); if (c.getFlag(prey, FLAG_HURT)) p *= 1.3;
  if (c.species[i] === 2 && c.species[prey] === 4 && fireNear(ctx, c.x[prey], c.y[prey])) p *= 0.6; // big cats are wary of fire
  return Math.max(0.03, Math.min(0.85, p));
}
function attack(ctx: SimContext, i: number, prey: number): void {
  const c = ctx.c, ps = SPECIES[c.species[prey]], pd = SPECIES[c.species[i]];
  const p = attackChance(ctx, i, prey);
  c.energy[i] -= 0.012; ctx.stats.attacks++;
  if (ctx.rng.next() < p) { ctx.stats.kills++;
    ctx.mem.remember(i, MEM_FOOD, c.x[prey], c.y[prey], 0.9);
    witnessKill(ctx, prey);
    die(ctx, prey, CAUSE_PREDATION);
  } else { survivedAttack(ctx, prey); c.nextDecide[prey] = ctx.tick; c.health[prey] = Math.max(0.05, c.health[prey] - 0.04 * (pd.mass / (ps.mass + 0.1))); }
}

/**
 * How much further an animal gets in an hour of unhurried travel than `baseSpeed` alone would take it (rabbit, deer, lion, fox, person).
 * Kept apart from baseSpeed on purpose: chases, stalking and flight must not speed up with it.
 */
const GEAR = [2.5, 8, 9, 10, 8];
/** Travel is only unhurried if nothing that matters is close: a predator for prey, a meal for a hungry predator. */
function calm(ctx: SimContext, i: number): boolean {
  const c = ctx.c, sp = c.species[i], def = SPECIES[sp], r = def.baseSense + 2;
  if (def.flees.length) {
    const W = ctx.predW, H = Math.ceil(ctx.world.h / 8);
    let near = false;
    for (let y = Math.max(0, Math.floor((c.y[i] - r) / 8)); y <= Math.min(H - 1, Math.floor((c.y[i] + r) / 8)) && !near; y++)
      for (let x = Math.max(0, Math.floor((c.x[i] - r) / 8)); x <= Math.min(W - 1, Math.floor((c.x[i] + r) / 8)); x++) if (ctx.predGrid[y * W + x] > 0) { near = true; break; }
    if (near) {
      const n = ctx.hash.query(c.x[i], c.y[i], r, ctx.scratch2);
      for (let k = 0; k < n; k++) { const j = ctx.scratch2[k]; if (c.alive[j] && (def.flees as number[]).includes(c.species[j])) return false; }
    }
  }
  if ((sp === 2 || sp === 3) && c.energy[i] < 0.6) {
    const n = ctx.hash.query(c.x[i], c.y[i], r, ctx.scratch2);
    for (let k = 0; k < n; k++) { const j = ctx.scratch2[k]; if (c.alive[j] && (def.hunts as number[]).includes(c.species[j])) return false; }
  }
  return true;
}
/** Walk toward a place at travelling pace: several ordinary steps in one hour, so water and shores are still respected. */
export function travel(ctx: SimContext, i: number, tx: number, ty: number, frac: number): void {
  const c = ctx.c, gear = calm(ctx, i) ? GEAR[c.species[i]] : 1, hops = Math.ceil(gear);
  const x0 = c.x[i], y0 = c.y[i];
  for (let k = 0; k < hops; k++) {
    move(ctx, i, tx, ty, (frac * gear) / hops);
    if (Math.abs(tx - c.x[i]) + Math.abs(ty - c.y[i]) < 0.6 || (c.vx[i] === 0 && c.vy[i] === 0)) break;
  }
  // metabolism reads velocity as effort: an hour's walk is not a sprint, however far it goes
  c.vx[i] = (c.x[i] - x0) / gear; c.vy[i] = (c.y[i] - y0) / gear;
}

/** Bodies take up room: an animal overlapping another steps aside a little. */
export function separate(ctx: SimContext, i: number): void {
  const c = ctx.c, gap = 0.7, n = ctx.hash.query(c.x[i], c.y[i], gap, ctx.scratch2);
  let px = 0, py = 0, seen = 0;
  for (let k = 0; k < n && seen < 6; k++) {
    const j = ctx.scratch2[k];
    if (j === i || !c.alive[j] || c.action[j] === Action.Carried || c.action[j] === Action.Underground || (c.targetSlot[i] === j && c.targetId[i] === c.id[j])) continue;
    let dx = c.x[i] - c.x[j], dy = c.y[i] - c.y[j], d = Math.hypot(dx, dy);
    if (d >= gap) continue;
    if (d < 1e-3) { const a = (c.id[i] % 16) * 0.3927; dx = Math.cos(a); dy = Math.sin(a); d = 1e-3; } else { dx /= d; dy /= d; }
    const push = (gap - d) * 0.35; px += dx * push; py += dy * push; seen++;
  }
  if (!seen) return;
  const nx = ctx.world.clampX(c.x[i] + px), ny = ctx.world.clampY(c.y[i] + py);
  if (!waterAt(ctx, nx, ny)) { c.x[i] = nx; c.y[i] = ny; }
}

/** Sprinting spends stamina; anything else wins it back, resting fastest. */
export function updateStamina(ctx: SimContext, i: number, sprinting: boolean): void {
  const c = ctx.c;
  c.stamina[i] = sprinting
    ? Math.max(0, c.stamina[i] - SPECIES[c.species[i]].sprintCost)
    : Math.min(1, c.stamina[i] + (c.action[i] === Action.Rest ? 0.16 : 0.07));
}

export function act(ctx: SimContext, i: number): void {
  const c = ctx.c, w = ctx.world, sp = SPECIES[c.species[i]], a = c.action[i] as Action;
  updateStamina(ctx, i, a === Action.Flee || (a === Action.Hunt && c.targetSlot[i] >= 0));
  const slot = c.targetSlot[i] >= 0 ? c.resolve(c.targetSlot[i], c.targetId[i]) : -1;
  switch (a) {
    case Action.Rest: c.vx[i] = 0; c.vy[i] = 0; if (c.energy[i] > 0.3) c.health[i] = Math.min(1, c.health[i] + 0.0003); break;
    case Action.Wander: {
      // foragers move in bouts: a stretch of walking, then standing to look, chew or listen
      if (c.pause[i] > 0) { c.pause[i]--; c.vx[i] = 0; c.vy[i] = 0; break; }
      if (ctx.rng.next() < 0.14) { c.pause[i] = 1 + ctx.rng.int(sp.name === 'Lion' ? 7 : 3); c.vx[i] = 0; c.vy[i] = 0; break; }
      if (Math.hypot(c.tx[i] - c.x[i], c.ty[i] - c.y[i]) < 0.7) { const ang = c.heading[i] + (ctx.rng.next() - 0.5) * 2.2, r = (4 + ctx.rng.next() * 6) * (1 + GEAR[c.species[i]] * 0.35); let gx = c.x[i] + Math.cos(ang) * r, gy = c.y[i] + Math.sin(ang) * r;
        // a destination off the map would pin the animal against the edge: turn it back in
        if (gx < 2) gx = Math.min(w.w - 2, 4 - gx); else if (gx > w.w - 2) gx = Math.max(2, 2 * (w.w - 2) - gx);
        if (gy < 2) gy = Math.min(w.h - 2, 4 - gy); else if (gy > w.h - 2) gy = Math.max(2, 2 * (w.h - 2) - gy);
        c.tx[i] = gx; c.ty[i] = gy; }
      travel(ctx, i, c.tx[i], c.ty[i], 0.45); break;
    }
    case Action.Graze: {
      const here = w.idx(Math.floor(c.x[i]), Math.floor(c.y[i]));
      const d = Math.hypot(c.tx[i] - c.x[i], c.ty[i] - c.y[i]);
      const tgtPlant = w.plant[w.idx(Math.floor(w.clampX(c.tx[i])), Math.floor(w.clampY(c.ty[i])))];
      if (d > 0.8 && (w.plant[here] < 0.06 || (w.plant[here] < 0.12 && tgtPlant > w.plant[here] * 2.5))) { travel(ctx, i, c.tx[i], c.ty[i], 0.7); break; }
      const adult = c.age[i] >= sp.adultAge;
      const got = graze(w, here, sp.bite * (adult ? 1 : 0.5));
      c.energy[i] = Math.min(1, c.energy[i] + got * sp.food + browse(ctx, c.species[i], here));
      c.water[i] = Math.min(1, c.water[i] + got * sp.forageWater * (0.5 + w.moisture[here]));
      w.nutrients[here] += got * 0.7; // dung returns most of what was eaten to the soil
      c.vx[i] = 0; c.vy[i] = 0;
      if (got < sp.bite * 0.2 && d > 0.8) travel(ctx, i, c.tx[i], c.ty[i], 0.5);
      else if ((ctx.tick + c.id[i]) % 3 === 0) { // grazers take a few bites, then a few steps
        const ang = c.heading[i] + (ctx.rng.next() - 0.5) * 1.6, r = 0.6 + ctx.rng.next() * 1.2;
        move(ctx, i, c.x[i] + Math.cos(ang) * r, c.y[i] + Math.sin(ang) * r, 0.6);
      }
      break;
    }
    case Action.Drink: {
      if (waterNear(ctx, c.x[i], c.y[i], 1.6)) { c.water[i] = Math.min(1, c.water[i] + 0.09); if (c.water[i] >= 1) c.nextDecide[i] = ctx.tick; ctx.mem.remember(i, MEM_WATER, c.x[i], c.y[i], 1); c.vx[i] = 0; c.vy[i] = 0; }
      else {
        travel(ctx, i, c.tx[i], c.ty[i], 0.7);
        if (Math.abs(c.tx[i] - c.x[i]) + Math.abs(c.ty[i] - c.y[i]) < 1.5) { ctx.mem.forget(i, MEM_WATER, c.tx[i], c.ty[i]); c.nextDecide[i] = Math.min(c.nextDecide[i], ctx.tick + 1); } // got here and there is nothing to drink
      }
      break;
    }
    case Action.Flee: {
      // a rabbit with its hole close by makes for it, and is gone once it gets there
      if (c.species[i] === 0 && c.homeX[i] >= 0 && ctx.tick >= c.alarmCool[i]) {
        const hd = Math.hypot(c.homeX[i] - c.x[i], c.homeY[i] - c.y[i]);
        if (hd < 1.6) { c.action[i] = Action.Underground; c.targetSlot[i] = -1; c.targetId[i] = 0; c.pause[i] = 0; c.vx[i] = 0; c.vy[i] = 0; break; }
        if (hd < 8) { move(ctx, i, c.homeX[i], c.homeY[i], 1.0); break; }
      }
      // (tx,ty) or the live slot is where the danger is; the animal picks its own way out
      const e = escapePoint(ctx, i, slot >= 0 ? c.x[slot] : c.tx[i], slot >= 0 ? c.y[slot] : c.ty[i]);
      move(ctx, i, e.x, e.y, 1.0);
      break;
    }
    case Action.Defend: {
      if (slot < 0) { c.nextDecide[i] = ctx.tick; c.vx[i] = 0; c.vy[i] = 0; break; }
      if (Math.hypot(c.x[slot] - c.x[i], c.y[slot] - c.y[i]) > 1.8) move(ctx, i, c.x[slot], c.y[slot], 0.85);
      else { c.vx[i] = 0; c.vy[i] = 0; c.nextDecide[slot] = Math.min(c.nextDecide[slot], ctx.tick + 1); }
      break;
    }
    case Action.Watch: {
      c.vx[i] = 0; c.vy[i] = 0;
      if (slot >= 0) c.heading[i] = Math.atan2(c.y[slot] - c.y[i], c.x[slot] - c.x[i]);
      if (slot < 0 || c.action[slot] === Action.Hunt) { c.nextDecide[i] = ctx.tick; break; }
      if (++c.pause[i] > 6) { // long enough: slip away instead of staring all week
        const away = Math.atan2(c.y[i] - c.y[slot], c.x[i] - c.x[slot]);
        c.action[i] = Action.Wander; c.targetSlot[i] = -1; c.targetId[i] = 0; c.pause[i] = 0;
        c.tx[i] = w.clampX(c.x[i] + Math.cos(away) * 14); c.ty[i] = w.clampY(c.y[i] + Math.sin(away) * 14);
        c.nextDecide[i] = ctx.tick + 12;
      }
      break;
    }
    case Action.Stalk: {
      if (slot < 0) { c.nextDecide[i] = ctx.tick; c.vx[i] = 0; c.vy[i] = 0; break; }
      const dist = Math.hypot(c.x[slot] - c.x[i], c.y[slot] - c.y[i]), prey = c.action[slot];
      if (prey === Action.Underground) { c.action[i] = Action.Wander; c.targetSlot[i] = -1; c.targetId[i] = 0; c.nextDecide[i] = ctx.tick + 4; c.vx[i] = 0; c.vy[i] = 0; break; }
      if (prey === Action.Flee && c.species[i] === 2) { // a companion has sprung the trap: go with it
        const nl = ctx.hash.query(c.x[i], c.y[i], 16, ctx.scratch2);
        let rush = false;
        for (let k = 0; k < nl && !rush; k++) { const m = ctx.scratch2[k]; if (m !== i && c.alive[m] && c.species[m] === 2 && c.action[m] === Action.Hunt && c.targetSlot[m] === slot && c.targetId[m] === c.id[slot]) rush = true; }
        if (rush) { c.action[i] = Action.Hunt; move(ctx, i, c.x[slot], c.y[slot], 1.7); break; }
      }
      if (prey === Action.Flee) { c.action[i] = Action.Rest; c.targetSlot[i] = -1; c.targetId[i] = 0; c.nextDecide[i] = ctx.tick + 6; c.vx[i] = 0; c.vy[i] = 0; break; } // blown: let it go
      if (dist <= RUSH[c.species[i]]) { c.action[i] = Action.Hunt; move(ctx, i, c.x[slot], c.y[slot], 1.0); break; }
      if (++c.pause[i] > STALK_PATIENCE) { // it is not happening: go and try somewhere else
        const away = Math.atan2(c.y[i] - c.y[slot], c.x[i] - c.x[slot]) + (ctx.rng.next() - 0.5) * 2.4;
        c.action[i] = Action.Wander; c.targetSlot[i] = -1; c.targetId[i] = 0; c.pause[i] = 0;
        c.tx[i] = w.clampX(c.x[i] + Math.cos(away) * 14); c.ty[i] = w.clampY(c.y[i] + Math.sin(away) * 14);
        c.nextDecide[i] = ctx.tick + 12; c.vx[i] = 0; c.vy[i] = 0; break;
      }
      if (prey === Action.Watch) { c.vx[i] = 0; c.vy[i] = 0; break; } // it has its head up: do not move a muscle
      move(ctx, i, c.x[slot], c.y[slot], 0.6); // creeping, but it still has to gain on an animal that grazes as it walks
      break;
    }
    case Action.Feed: {
      const b = bodyOf(ctx, c.bodySlot[i], c.bodyId[i]);
      if (b < 0 || ctx.bodies.meat[b] <= 0.01 || c.energy[i] > 0.97) { c.nextDecide[i] = ctx.tick; c.vx[i] = 0; c.vy[i] = 0; break; }
      if (Math.hypot(ctx.bodies.x[b] - c.x[i], ctx.bodies.y[b] - c.y[i]) > 1.2) { move(ctx, i, ctx.bodies.x[b], ctx.bodies.y[b], 0.7); break; }
      c.vx[i] = 0; c.vy[i] = 0;
      const take = Math.min(ctx.bodies.meat[b], FEED_RATE[c.species[i]], 1 - c.energy[i]);
      ctx.bodies.meat[b] -= take; c.energy[i] += take;
      break;
    }
    case Action.Hunt: {
      if (slot >= 0 && c.action[slot] === Action.Underground) { c.action[i] = Action.Wander; c.targetSlot[i] = -1; c.targetId[i] = 0; c.nextDecide[i] = ctx.tick + 4; c.vx[i] = 0; c.vy[i] = 0; break; }
      if (slot >= 0) {
        if (Math.hypot(c.x[slot] - c.x[i], c.y[slot] - c.y[i]) < 1.1) { attack(ctx, i, slot); c.vx[i] = 0; c.vy[i] = 0; }
        else if (Math.hypot(c.x[slot] - c.x[i], c.y[slot] - c.y[i]) > detectionRange(ctx, i, slot) * 1.5) c.nextDecide[i] = ctx.tick;
        // the rush: for a few strides a lion or a fox is much faster than what it is chasing
        else move(ctx, i, c.x[slot], c.y[slot], c.stamina[i] > 0.25 ? 1.7 : 1.0);
      } else {
        if (Math.hypot(c.tx[i] - c.x[i], c.ty[i] - c.y[i]) > 0.8) move(ctx, i, c.tx[i], c.ty[i], 0.7);
        else { ctx.mem.forget(i, MEM_FOOD, c.x[i], c.y[i]); c.nextDecide[i] = ctx.tick; } // nothing here: give up this spot and go looking elsewhere
      }
      break;
    }
    case Action.Mate: {
      if (slot < 0 || c.energy[i] < 0.3) { c.nextDecide[i] = ctx.tick; break; } // no partner, or too hungry to care
      const d = Math.hypot(c.x[slot] - c.x[i], c.y[slot] - c.y[i]);
      if (d < 1.3) { tryMate(ctx, i, slot); c.nextDecide[i] = ctx.tick + 6; c.vx[i] = 0; c.vy[i] = 0; }
      else move(ctx, i, c.x[slot], c.y[slot], 0.6);
      break;
    }
  }
}
