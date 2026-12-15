import { SimContext } from './context';
import { SPECIES } from './species';
import { Action } from './actions';
import { trait, Gene, senseMult, kinship } from './genetics';
import { MEM_FOOD, MEM_WATER, MEM_DANGER } from './memory';
import { act } from './behaviors';
import { metabolize, stepGestation, juvenileFeed, diseaseStep, cellOf } from './lifecycle';
import { FLAG_INFECTED } from './creatures';

const RING_ANGLES = 8;
const COS = Array.from({ length: RING_ANGLES }, (_, k) => Math.cos((k * 2 * Math.PI) / RING_ANGLES));
const SIN = Array.from({ length: RING_ANGLES }, (_, k) => Math.sin((k * 2 * Math.PI) / RING_ANGLES));

/** How far a predator can spot a given prey: plant cover around the prey hides it (prey refuge). */
export function detectionRange(ctx: SimContext, pred: number, prey: number): number {
  const c = ctx.c, w = ctx.world;
  const base = SPECIES[c.species[pred]].baseSense * senseMult(c, pred);
  const cover = Math.min(1, w.plant[w.idx(Math.floor(w.clampX(c.x[prey])), Math.floor(w.clampY(c.y[prey])))] / 0.6);
  return base * (1 - 0.5 * cover);
}
function nearestOf(ctx: SimContext, i: number, kinds: number[], range: number, pred = false): number {
  const c = ctx.c; const n = ctx.hash.query(c.x[i], c.y[i], range, ctx.scratch);
  let best = -1, bd = Infinity;
  for (let k = 0; k < n; k++) {
    const j = ctx.scratch[k]; if (j === i || !c.alive[j] || kinds.indexOf(c.species[j]) < 0) continue;
    const dx = c.x[j] - c.x[i], dy = c.y[j] - c.y[i]; const d = Math.hypot(dx, dy);
    if (pred && d > detectionRange(ctx, i, j)) continue;
    // juveniles and hurt prey are easier targets
    const eff = d * (c.getFlag(j, 2) ? 0.8 : 1) * (c.age[j] < SPECIES[c.species[j]].adultAge ? 0.85 : 1);
    if (eff < bd) { bd = eff; best = j; }
  }
  return best;
}
function bestPatch(ctx: SimContext, i: number, sense: number): { x: number; y: number; score: number } {
  const c = ctx.c, w = ctx.world; let bx = c.x[i], by = c.y[i];
  let best = -1e9; const own = w.idx(Math.floor(c.x[i]), Math.floor(c.y[i]));
  best = w.plant[own] - 0.9 * w.danger[own];
  const rot = (c.id[i] % RING_ANGLES) * 0.19;
  for (let r = 1.5; r <= sense; r += 1.5) for (let k = 0; k < RING_ANGLES; k++) {
    const x = c.x[i] + (COS[k] * Math.cos(rot) - SIN[k] * Math.sin(rot)) * r, y = c.y[i] + (SIN[k] * Math.cos(rot) + COS[k] * Math.sin(rot)) * r;
    if (x < 0 || y < 0 || x >= w.w || y >= w.h) continue;
    const j = w.idx(Math.floor(x), Math.floor(y)); if (w.water[j] > 0.5) continue;
    const s = w.plant[j] - 0.9 * w.danger[j] - 0.012 * r;
    if (s > best) { best = s; bx = x; by = y; }
  }
  return { x: bx, y: by, score: best };
}
function findWater(ctx: SimContext, i: number, sense: number): { x: number; y: number } | null {
  const c = ctx.c, w = ctx.world;
  for (let r = 1.5; r <= sense; r += 1.5) for (let k = 0; k < RING_ANGLES; k++) {
    const x = c.x[i] + COS[k] * r, y = c.y[i] + SIN[k] * r;
    if (x < 0 || y < 0 || x >= w.w || y >= w.h) continue;
    if (w.water[w.idx(Math.floor(x), Math.floor(y))] > 0.5) return { x, y };
  }
  return null;
}
function findCarcass(ctx: SimContext, i: number, sense: number): { x: number; y: number } | null {
  const c = ctx.c, w = ctx.world; let best: { x: number; y: number } | null = null, bv = 0.04;
  for (let r = 0; r <= sense; r += 2) for (let k = 0; k < (r === 0 ? 1 : RING_ANGLES); k++) {
    const x = c.x[i] + COS[k] * r, y = c.y[i] + SIN[k] * r;
    if (x < 0 || y < 0 || x >= w.w || y >= w.h) continue;
    const v = w.carcass[w.idx(Math.floor(x), Math.floor(y))] / (1 + 0.1 * r); if (v > bv) { bv = v; best = { x, y }; }
  }
  return best;
}

/** Utility AI: score each drive from needs, personality genes, memory and perception; pick the strongest. */
export function decide(i: number, ctx: SimContext): Action {
  ctx.stats.decisions++;
  const c = ctx.c, sp = SPECIES[c.species[i]], w = ctx.world;
  const hunger = 1 - c.energy[i], thirst = 1 - c.water[i];
  const bold = trait(c, i, Gene.Boldness), vig = trait(c, i, Gene.Vigilance), patience = trait(c, i, Gene.Patience), social = trait(c, i, Gene.Social);
  const sense = sp.baseSense * senseMult(c, i);
  const adult = c.age[i] >= sp.adultAge;
  const night = (ctx.tick % 24) / 24; const isNight = night < 0.22 || night > 0.88;
  let best = Action.Wander as Action, bestU = 0.14;
  let tx = c.x[i] + Math.cos(c.heading[i]) * 6, ty = c.y[i] + Math.sin(c.heading[i]) * 6, tSlot = -1;
  c.targetSlot[i] = -1; c.targetId[i] = 0;
  const consider = (a: Action, u: number, x: number, y: number, slot = -1) => { if (u > bestU) { bestU = u; best = a; tx = x; ty = y; tSlot = slot; } };

  // Flee: predators in perception range. Boldness blunts fear; vigilance extends detection.
  if (sp.flees.length) {
    const t = nearestOf(ctx, i, sp.flees, sense * (1 + 0.4 * vig));
    if (t >= 0) {
      const d = Math.hypot(c.x[t] - c.x[i], c.y[t] - c.y[i]), range = sense * (1 + 0.4 * vig);
      const fear = 1 - d / range;
      consider(Action.Flee, (1.3 + fear) * (1.15 - 0.6 * bold), c.x[t], c.y[t], t);
      ctx.mem.remember(i, MEM_DANGER, c.x[t], c.y[t], 0.8);
    }
  }
  // Drink
  if (thirst > 0.25) {
    const wt = findWater(ctx, i, sense); const mem = ctx.mem.recall(i, MEM_WATER);
    const u = 1.9 * Math.pow(thirst, 1.2);
    if (wt) consider(Action.Drink, u, wt.x, wt.y);
    else if (mem) consider(Action.Drink, u * 0.9, mem.x, mem.y);
  }
  if (sp.diet === 'herbivore') {
    const own = w.idx(Math.floor(c.x[i]), Math.floor(c.y[i]));
    const patch = bestPatch(ctx, i, sense);
    let u = 1.6 * Math.pow(hunger, 1.2);
    if (patch.score < 0.03) { const m = ctx.mem.recall(i, MEM_FOOD); if (m) consider(Action.Graze, u * 0.7, m.x, m.y); else consider(Action.Graze, u * 0.45, tx, ty); }
    else { consider(Action.Graze, u, patch.x, patch.y); if (w.plant[own] > 0.1) ctx.mem.remember(i, MEM_FOOD, c.x[i], c.y[i], Math.min(1, w.plant[own] * 1.5)); }
    // Juveniles stay near their mother
    if (!adult && c.parentIdA[i]) {
      const n = ctx.hash.query(c.x[i], c.y[i], sense, ctx.scratch);
      for (let k = 0; k < n; k++) { const m = ctx.scratch[k]; if (c.id[m] === c.parentIdA[i]) { consider(Action.Wander, 0.5, c.x[m], c.y[m]); break; } }
    }
  } else {
    // Carnivore: hunger shifted by boldness, satiation stops hunting, patience extends the chase.
    const eff = hunger + 0.5 * (bold - 0.5) - 0.35 + 0.1 * (patience - 0.5);
    if (eff > 0 && c.energy[i] < 0.8) {
      const prey = nearestOf(ctx, i, sp.hunts, sense, true);
      if (prey >= 0) consider(Action.Hunt, eff * 3 + 0.2, c.x[prey], c.y[prey], prey);
      else {
        const car = findCarcass(ctx, i, sense);
        if (car) consider(Action.Hunt, eff * 2.6 + 0.2, car.x, car.y);
        else { const m = ctx.mem.recall(i, MEM_FOOD); if (m) consider(Action.Hunt, eff * 1.2, m.x, m.y); else consider(Action.Wander, 0.3 + eff, tx, ty); }
      }
    }
  }
  // Mate
  if (adult && c.health[i] > 0.7 && c.energy[i] > 0.55 && c.water[i] > 0.4 && c.gest[i] === 0 && c.age[i] < sp.maxAge * 0.85) {
    const n = ctx.hash.query(c.x[i], c.y[i], sense, ctx.scratch); let bj = -1, bd = Infinity;
    for (let k = 0; k < n; k++) {
      const j = ctx.scratch[k]; if (j === i || !c.alive[j] || c.species[j] !== c.species[i] || c.sex[j] === c.sex[i] || c.age[j] < sp.adultAge || c.gest[j] !== 0) continue;
      const d = Math.hypot(c.x[j] - c.x[i], c.y[j] - c.y[i]); if (d < bd && kinship(c, i, j, ctx.anc) < 0.25) { bd = d; bj = j; }
    }
    if (bj >= 0) consider(Action.Mate, 0.9 * (1 - hunger) * (0.7 + 0.5 * trait(c, i, Gene.Fertility)), c.x[bj], c.y[bj], bj);
  }
  // Rest when comfortable (and at night)
  if (hunger < 0.4 && thirst < 0.4) consider(Action.Rest, isNight ? 0.42 : 0.16 + 0.1 * (1 - social) * 0, c.x[i], c.y[i]);
  c.action[i] = best; c.tx[i] = tx; c.ty[i] = ty;
  if (tSlot >= 0) { c.targetSlot[i] = tSlot; c.targetId[i] = c.id[tSlot]; }
  const fast = best === Action.Flee || best === Action.Hunt;
  c.nextDecide[i] = ctx.tick + (fast ? 4 : 8 + (c.id[i] % 9));
  return best;
}

/** One tick for one creature: decide when needed (event-driven), act, metabolise, reproduce. */
export function stepCreature(ctx: SimContext, i: number): void {
  const c = ctx.c; if (!c.alive[i]) return;
  let need = ctx.tick >= c.nextDecide[i];
  const a = c.action[i];
  if (!need && (a === Action.Hunt || a === Action.Mate || a === Action.Flee) && c.targetSlot[i] >= 0 && c.resolve(c.targetSlot[i], c.targetId[i]) < 0) need = true;
  if (!need && (a === Action.Wander || a === Action.Graze || a === Action.Drink) && Math.hypot(c.tx[i] - c.x[i], c.ty[i] - c.y[i]) < 0.7 && a === Action.Wander) need = true;
  // cheap threat scan for prey every 4 ticks (event: predator appeared)
  if (!need && SPECIES[c.species[i]].flees.length && a !== Action.Flee && ((ctx.tick + c.id[i]) & 3) === 0) {
    const sp = SPECIES[c.species[i]];
    if (nearestOf(ctx, i, sp.flees, sp.baseSense * senseMult(c, i) * 0.8) >= 0) need = true;
  }
  if (need) decide(i, ctx);
  act(ctx, i);
  metabolize(ctx, i);
  if (!c.alive[i]) return;
  if (c.getFlag(i, FLAG_INFECTED) && ((ctx.tick + c.id[i]) & 3) === 0) diseaseStep(ctx, i);
  stepGestation(ctx, i);
  if (((ctx.tick + c.id[i]) & 7) === 0) juvenileFeed(ctx, i);
  if (((ctx.tick + c.id[i]) & 63) === 0) ctx.mem.decay(i);
  void cellOf;
}
