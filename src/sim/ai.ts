import { SimContext } from './context';
import { SPECIES, HUMAN, inBreedingWindow } from './species';
import { groupDefended } from './humans';
import { raiseAlarm, takeAlarm, herdPull, isHidden, FLIGHT_DISTANCE } from './social';
import { nearestBody } from './bodies';
import { unstick } from './pathing';
import { isActiveHour } from './rhythm';
import { leaving } from './visitors';
import { forgetting, falseAlarm } from './learning';
import { vision } from './environment';

/** How close (in cells) a hunter must creep before it rushes: lions charge from a few tens of metres (Schaller 1972), foxes pounce from closer. */
export const RUSH = [0, 0, 3.2, 2.2, 0];
import { Action } from './actions';
import { trait, Gene, senseMult, kinship } from './genetics';
import { MEM_FOOD, MEM_WATER, MEM_DANGER } from './memory';
import { act, move, separate } from './behaviors';
import { seasonPhase, TICKS_PER_YEAR as Y } from './plants';
import { metabolize, stepGestation, juvenileFeed, diseaseStep, cellOf } from './lifecycle';
import { FLAG_INFECTED, FLAG_DISPERSED } from './creatures';

const RING_ANGLES = 8;
const COS = Array.from({ length: RING_ANGLES }, (_, k) => Math.cos((k * 2 * Math.PI) / RING_ANGLES));
const SIN = Array.from({ length: RING_ANGLES }, (_, k) => Math.sin((k * 2 * Math.PI) / RING_ANGLES));

/** How far a predator can spot a given prey: plant cover around the prey hides it (prey refuge). */
export function detectionRange(ctx: SimContext, pred: number, prey: number): number {
  const c = ctx.c, w = ctx.world;
  const base = SPECIES[c.species[pred]].baseSense * senseMult(c, pred);
  const at = w.idx(Math.floor(w.clampX(c.x[prey])), Math.floor(w.clampY(c.y[prey])));
  const cover = Math.min(1, Math.max(w.plant[at] / 0.6, ctx.flora.cover[at] / 3));
  return base * (1 - 0.5 * cover) * vision(c.species[pred], ctx.tick);
}
function nearestOf(ctx: SimContext, i: number, kinds: number[], range: number, pred = false): number {
  const c = ctx.c; const n = ctx.hash.query(c.x[i], c.y[i], range, ctx.scratch);
  let best = -1, bd = Infinity;
  for (let k = 0; k < n; k++) {
    const j = ctx.scratch[k]; if (j === i || !c.alive[j] || kinds.indexOf(c.species[j]) < 0) continue;
    const dx = c.x[j] - c.x[i], dy = c.y[j] - c.y[i]; const d = Math.hypot(dx, dy);
    if (pred && (c.action[j] === Action.Carried || c.action[j] === Action.Underground || d > detectionRange(ctx, i, j) * (isHidden(ctx, j) ? 0.2 : 1))) continue;
    if (pred && c.species[j] === HUMAN && groupDefended(ctx, j)) continue; // lions avoid groups of people
    // juveniles and hurt prey are easier targets
    const eff = d * (c.getFlag(j, 2) ? 0.8 : 1) * (c.age[j] < SPECIES[c.species[j]].adultAge ? 0.65 : 1) * (c.species[j] === HUMAN ? 1.6 : 1); // people are not a lion's first choice // predators prefer the young and the weak
    if (eff < bd) { bd = eff; best = j; }
  }
  return best;
}
function bestPatch(ctx: SimContext, i: number, sense: number): { x: number; y: number; score: number } {
  const c = ctx.c, w = ctx.world; let bx = c.x[i], by = c.y[i];
  let best = -1e9; const own = w.idx(Math.floor(c.x[i]), Math.floor(c.y[i]));
  best = w.plant[own] - 0.9 * w.danger[own];
  const rot = (c.id[i] % RING_ANGLES) * 0.19;
  const reach = sense * (1 + 1.6 * Math.max(0, 1 - best * 8)); // poor local pasture: range further
  for (let r = 1.5; r <= reach; r += r < sense ? 1.5 : 3) for (let k = 0; k < RING_ANGLES; k++) {
    const x = c.x[i] + (COS[k] * Math.cos(rot) - SIN[k] * Math.sin(rot)) * r, y = c.y[i] + (SIN[k] * Math.cos(rot) + COS[k] * Math.sin(rot)) * r;
    if (x < 0 || y < 0 || x >= w.w || y >= w.h) continue;
    const j = w.idx(Math.floor(x), Math.floor(y)); if (w.water[j] > 0.5) continue;
    const s = w.plant[j] - 0.9 * w.danger[j] - 0.006 * r + (ctx.flora.cover[j] ? 0.12 * c.coverLove[i] : 0);
    if (s > best) { best = s; bx = x; by = y; }
  }
  return { x: bx, y: by, score: best };
}
export function findWater(ctx: SimContext, i: number, sense: number): { x: number; y: number } | null {
  const c = ctx.c, w = ctx.world;
  for (let r = 1.5; r <= sense; r += 1.5) for (let k = 0; k < RING_ANGLES; k++) {
    const x = c.x[i] + COS[k] * r, y = c.y[i] + SIN[k] * r;
    if (x < 0 || y < 0 || x >= w.w || y >= w.h) continue;
    const cell = w.idx(Math.floor(x), Math.floor(y));
    if (w.water[cell] > 0.5 && !w.salt[cell]) return { x, y };
  }
  return null;
}
/** Without sight or memory of water, follow the moisture gradient (humid air and soil) at long range. */
export function moistureScent(ctx: SimContext, i: number, sense: number): { x: number; y: number } {
  const c = ctx.c, w = ctx.world; let bx = c.x[i] + Math.cos(c.heading[i]) * 5, by = c.y[i] + Math.sin(c.heading[i]) * 5, best = -1;
  // animals can smell fresh water from a long way off: follow it, a stretch at a time (damp air alone leads to the sea)
  let at = w.idx(Math.floor(c.x[i]), Math.floor(c.y[i]));
  if (w.freshDist[at] < 160) {
    for (let n = 0; n < 12 && w.freshDist[at] > 0; n++) {
      const x = at % w.w, y = (at / w.w) | 0;
      let next = at;
      if (x > 0 && w.freshDist[at - 1] < w.freshDist[next]) next = at - 1;
      if (x < w.w - 1 && w.freshDist[at + 1] < w.freshDist[next]) next = at + 1;
      if (y > 0 && w.freshDist[at - w.w] < w.freshDist[next]) next = at - w.w;
      if (y < w.h - 1 && w.freshDist[at + w.w] < w.freshDist[next]) next = at + w.w;
      if (next === at) break;
      at = next;
    }
    return { x: (at % w.w) + 0.5, y: ((at / w.w) | 0) + 0.5 };
  }
  const rot = (c.id[i] % RING_ANGLES) * 0.31;
  for (let r = 5; r <= sense * 3; r += 5) for (let k = 0; k < RING_ANGLES; k++) {
    const x = c.x[i] + Math.cos(k * 0.785 + rot) * r, y = c.y[i] + Math.sin(k * 0.785 + rot) * r;
    if (x < 0 || y < 0 || x >= w.w || y >= w.h) continue;
    const j = w.idx(Math.floor(x), Math.floor(y)); const v = (w.water[j] > 0.5 ? (w.salt[j] ? 0 : 1.2) : w.moisture[j]) - 0.004 * r;
    if (v > best) { best = v; bx = x; by = y; }
  }
  return { x: bx, y: by };
}
/** Utility AI: score each drive from needs, personality genes, memory and perception; pick the strongest. */
export function decide(i: number, ctx: SimContext): Action {
  ctx.stats.decisions++;
  const c = ctx.c, sp = SPECIES[c.species[i]], w = ctx.world;
  const hunger = 1 - c.energy[i], thirst = 1 - c.water[i];
  const bold = trait(c, i, Gene.Boldness), vig = trait(c, i, Gene.Vigilance), patience = trait(c, i, Gene.Patience), social = trait(c, i, Gene.Social);
  const adult = c.age[i] >= sp.adultAge;
  // Young animals have small senses and no experience of predators: they notice danger late and react weakly.
  const naive = 0.5 + 0.5 * Math.min(1, c.age[i] / sp.adultAge);
  const sense = sp.baseSense * senseMult(c, i) * (0.6 + 0.4 * naive);
  const active = isActiveHour(c.species[i], ctx.tick % 24, c.id[i]);
  let best = Action.Wander as Action, bestU = 0.14;
  let tx = c.x[i] + Math.cos(c.heading[i]) * 6, ty = c.y[i] + Math.sin(c.heading[i]) * 6, tSlot = -1;
  c.targetSlot[i] = -1; c.targetId[i] = 0;
  const consider = (a: Action, u: number, x: number, y: number, slot = -1) => { if (u > bestU) { bestU = u; best = a; tx = x; ty = y; tSlot = slot; } };

  // Flee: predators in perception range. Boldness blunts fear; vigilance extends detection.
  if (sp.flees.length) {
    const range = sense * (1 + 0.4 * vig) * naive * vision(c.species[i], ctx.tick);
    const t = nearestOf(ctx, i, sp.flees, range);
    if (t >= 0) {
      const d = Math.hypot(c.x[t] - c.x[i], c.y[t] - c.y[i]);
      const fear = 1 - d / range;
      // a predator that is only walking about is watched; one that is rushing, or too close, is fled from
      // a creeping stalker is much harder to notice
      // close enough that an average rabbit or deer notices only after the hunter is within rushing range
      const creeping = c.action[t] === Action.Stalk ? 0.36 : 1;

      if (c.action[t] === Action.Hunt || d < FLIGHT_DISTANCE[c.species[i]] * creeping * (1.25 - 0.5 * bold) * (1 + 0.6 * c.wary[i])) {
        if (c.action[t] !== Action.Hunt && c.action[t] !== Action.Stalk && c.action[i] !== Action.Flee && hunger > 0.5) falseAlarm(ctx, i);
        consider(Action.Flee, (1.3 + fear) * (1.15 - 0.6 * bold) * (0.55 + 0.45 * naive), c.x[t], c.y[t], t);
        if (ctx.tick >= c.alarmCool[i]) raiseAlarm(ctx, i, c.x[t], c.y[t], 2);
      } else if (creeping === 1) consider(Action.Watch, 1.0 + 0.5 * fear, c.x[t], c.y[t], t); // nobody dozes with a lion in view
      ctx.mem.remember(i, MEM_DANGER, c.x[t], c.y[t], 0.8);
    }
  }
  // a doe with young nearby stands up to something as small as a fox
  if (c.species[i] === 1 && adult && c.sex[i] === 0) {
    const fox = nearestOf(ctx, i, [3], 8);
    if (fox >= 0) {
      const ny = ctx.hash.query(c.x[i], c.y[i], 10, ctx.scratch2);
      for (let k = 0; k < ny; k++) { const j = ctx.scratch2[k]; if (c.alive[j] && c.parentIdA[j] === c.id[i] && c.age[j] < sp.adultAge) { consider(Action.Defend, 4, c.x[fox], c.y[fox], fox); break; } }
    }
  }
  // Drink
  if (thirst > 0.25) {
    const wt = findWater(ctx, i, sense); const mem = ctx.mem.recall(i, MEM_WATER);
    const u = 1.9 * Math.pow(thirst, 1.2) + (thirst > 0.75 ? 4 : 0); // badly parched: water comes before any meal
    if (wt) consider(Action.Drink, u, wt.x, wt.y);
    else if (mem) consider(Action.Drink, u * 0.9, mem.x, mem.y);
    else { const sc = moistureScent(ctx, i, sense); consider(Action.Drink, u * 0.8, sc.x, sc.y); }
  }
  if (sp.diet === 'herbivore') {
    const own = w.idx(Math.floor(c.x[i]), Math.floor(c.y[i]));
    const patch = bestPatch(ctx, i, sense);
    let u = 1.6 * Math.pow(hunger, 1.2) + (active && hunger > 0.15 ? 0.3 : 0); // feeding hours
    if (patch.score < 0.02) { const m = ctx.mem.recall(i, MEM_FOOD); if (m) consider(Action.Graze, u * 0.7, m.x, m.y); else consider(Action.Graze, u * 0.45, tx, ty); }
    else { consider(Action.Graze, u, patch.x, patch.y); if (w.plant[own] > 0.1) ctx.mem.remember(i, MEM_FOOD, c.x[i], c.y[i], Math.min(1, w.plant[own] * 1.5)); }
    // Juveniles stay near their mother
    if (!adult && c.parentIdA[i]) {
      const n = ctx.hash.query(c.x[i], c.y[i], sense, ctx.scratch);
      for (let k = 0; k < n; k++) { const m = ctx.scratch[k]; if (c.alive[m] && c.id[m] === c.parentIdA[i]) { consider(Action.Wander, 0.5, c.x[m], c.y[m]); break; } }
    }
  } else {
    // armed people closing in: even a lion gives ground
    const na = ctx.hash.query(c.x[i], c.y[i], 6, ctx.scratch2);
    let armed = 0, ax = 0, ay = 0;
    for (let k = 0; k < na; k++) { const j = ctx.scratch2[k]; if (c.alive[j] && c.species[j] === HUMAN && c.action[j] === Action.Defend) { armed++; ax += c.x[j]; ay += c.y[j]; } }
    if (armed >= (c.species[i] === 2 ? 3 : 1)) consider(Action.Flee, 3, ax / armed, ay / armed);
    if (c.species[i] === 3) for (let k = 0; k < na; k++) { const j = ctx.scratch2[k]; if (c.alive[j] && c.species[j] === 1 && c.action[j] === Action.Defend) { consider(Action.Flee, 3, c.x[j], c.y[j]); break; } }
    // cubs and kits out of the den keep to their mother
    if (!adult && c.parentIdA[i]) {
      const nm = ctx.hash.query(c.x[i], c.y[i], sense * 1.5, ctx.scratch2);
      for (let k = 0; k < nm; k++) { const m = ctx.scratch2[k]; if (c.alive[m] && c.id[m] === c.parentIdA[i]) { consider(Action.Wander, 0.5, c.x[m], c.y[m]); break; } }
    }
    // Carnivore: hunger shifted by boldness, satiation stops hunting, patience extends the chase.
    // lions and foxes are night hunters: by day only real hunger gets them up
    const shift = active ? 0.12 : c.energy[i] > 0.35 ? -0.4 : 0;
    const eff = hunger + 0.5 * (bold - 0.5) - 0.35 + 0.1 * (patience - 0.5) + shift;
    if (((eff > 0 && c.energy[i] < 0.8) || (c.energy[i] < 0.92 && (active || c.energy[i] <= 0.35))) && c.stamina[i] > 0.2) { // a winded predator lies up until it has its breath back
      const kinds = hunger > 0.65 ? sp.hunts : sp.hunts.filter(k => SPECIES[k].mass >= 0.12 * sp.mass); // prey much smaller than the hunter is not worth a chase unless starving (lions skip rabbits, foxes take them)
      // meat already on the ground beats a hunt: both lions and foxes scavenge
      const meal = nearestBody(ctx, c.x[i], c.y[i], sense * 1.5, b => ctx.bodies.meat[b] > 0.03 && ctx.bodies.species[b] !== c.species[i] && ctx.bodies.species[b] !== HUMAN);
      if (meal >= 0) {
        const before = best;
        consider(Action.Feed, 0.9 + hunger * 2.5, ctx.bodies.x[meal], ctx.bodies.y[meal]);
        if (best === Action.Feed && before !== Action.Feed) { c.bodySlot[i] = meal; c.bodyId[i] = ctx.bodies.id[meal]; }
      }
      // lions hunt together: if a companion is already working an animal, work the same one
      if (c.species[i] === 2 && adult) {
        const nl = ctx.hash.query(c.x[i], c.y[i], 16, ctx.scratch2);
        for (let k = 0; k < nl; k++) {
          const m = ctx.scratch2[k];
          if (m === i || !c.alive[m] || c.species[m] !== 2 || (c.action[m] !== Action.Stalk && c.action[m] !== Action.Hunt)) continue;
          const p = c.resolve(c.targetSlot[m], c.targetId[m]);
          if (p < 0 || c.action[p] === Action.Underground) continue;
          const how = c.action[m] === Action.Hunt || Math.hypot(c.x[p] - c.x[i], c.y[p] - c.y[i]) <= RUSH[2] ? Action.Hunt : Action.Stalk;
          consider(how, 2.4, c.x[p], c.y[p], p); break;
        }
      }
      let prey = kinds.length ? nearestOf(ctx, i, kinds, sense, true) : -1;
      // prey switching: once rabbits are rare a fox works voles and beetles and takes few of them, which is what lets the last ones recover (Murdoch 1969)
      if (prey >= 0 && c.species[i] === 3 && hunger < 0.75 && (c.id[i] + Math.floor(ctx.tick / 24)) % 4 !== 0 && fewRabbits(ctx, i, sense)) prey = -1;
      if (prey >= 0) {
        const dist = Math.hypot(c.x[prey] - c.x[i], c.y[prey] - c.y[i]);
        const how = dist > RUSH[c.species[i]] ? Action.Stalk : Action.Hunt;
        consider(how, eff * 3 + 0.2, c.x[prey], c.y[prey], prey);
        // opportunistic hunting: predators take easy prey that is right in front of them even when not starving
        if (eff <= 0 && dist < sense * 0.35 && c.energy[i] < 0.92) consider(how, 0.5, c.x[prey], c.y[prey], prey);
      }
      else if (meal < 0) {
        const m = ctx.mem.recall(i, MEM_FOOD); if (m) consider(Action.Hunt, eff * 1.2, m.x, m.y); else consider(Action.Wander, 0.3 + eff, tx, ty);
      }
    }
  }
  // outside its hours an animal beds down unless a need is pressing (the young would rather stay with their mother)
  if (hunger < (active ? 0.3 : 0.6) && thirst < (active ? 0.4 : 0.6)) consider(Action.Rest, active ? 0.16 : adult ? 0.95 : 0.45, c.x[i], c.y[i]);
  // home: warren and earth are slept at and returned to, a lion's range pulls more loosely; deer have no den
  if ((best === Action.Wander || best === Action.Rest) && c.species[i] !== 1 && c.homeX[i] >= 0 && ctx.tick >= c.dispUntil[i]) {
    const far = Math.hypot(c.homeX[i] - c.x[i], c.homeY[i] - c.y[i]), leash = c.species[i] === 2 ? 45 : c.species[i] === 3 ? 25 : 12;
    if (far > leash) consider(Action.Wander, bestU + 0.06, c.homeX[i], c.homeY[i]);
  }
  if (c.species[i] === 2 && (best === Action.Wander || best === Action.Rest)) {
    const nl = ctx.hash.query(c.x[i], c.y[i], 45, ctx.scratch2);
    let friend = -1, fd = Infinity;
    for (let k = 0; k < nl; k++) {
      const m = ctx.scratch2[k]; if (m === i || !c.alive[m] || c.species[m] !== 2 || c.action[m] === Action.Leave) continue;
      const d = (c.x[m] - c.x[i]) ** 2 + (c.y[m] - c.y[i]) ** 2; if (d < fd) { fd = d; friend = m; }
    }
    if (friend >= 0 && fd > 100) consider(Action.Wander, Math.max(bestU + 0.05, 1), c.x[friend], c.y[friend]);
  }
  // the pull of the group: drift back to the others when there is nothing more pressing
  if (best === Action.Wander || best === Action.Rest) {
    const herd = herdPull(ctx, i);
    if (herd) consider(Action.Wander, bestU + 0.05, herd.x, herd.y);
  }
  // Mate
  const inSeason = inBreedingWindow(sp.breeding, seasonPhase(ctx.tick));
  if (inSeason && c.species[i] !== 2 && adult && c.health[i] > 0.7 && c.energy[i] > 0.45 && c.water[i] > 0.4 && c.gest[i] === 0 && c.age[i] < sp.maxAge * 0.85) {
    // mates are found by calls and scent over long range; dog foxes travel several km in the rut and a vixen's scream carries over 1 km
    const fox = c.species[i] === 3, reach = fox ? 150 : sense * 3.5;
    const n = fox ? c.high : ctx.hash.query(c.x[i], c.y[i], reach, ctx.scratch); let bj = -1, bd = reach;
    for (let k = 0; k < n; k++) {
      const j = fox ? k : ctx.scratch[k]; if (j === i || !c.alive[j] || c.species[j] !== c.species[i] || c.sex[j] === c.sex[i] || c.age[j] < sp.adultAge || c.gest[j] !== 0) continue;
      const d = Math.hypot(c.x[j] - c.x[i], c.y[j] - c.y[i]); if (d < bd && kinship(c, i, j, ctx.anc) < 0.25) { bd = d; bj = j; }
    }
    if (bj >= 0) consider(Action.Mate, 1.15 * (0.35 + 0.65 * c.energy[i]) * (0.7 + 0.5 * trait(c, i, Gene.Fertility)), c.x[bj], c.y[bj], bj);
  }
  // Young foxes leave in their first autumn: about four in five males and one in three females, the males twice as far.
  if (c.species[i] === 3 && !adult && c.parentIdA[i] && !c.getFlag(i, FLAG_DISPERSED) && c.age[i] > 0.45 * Y) {
    const ph = seasonPhase(ctx.tick);
    if (ph > 0.6 && ph < 0.88) {
      c.setFlag(i, FLAG_DISPERSED, true);
      const male = c.sex[i] === 1;
      if (ctx.rng.next() < (male ? 0.8 : 0.35)) {
        for (let tries = 0; tries < 16; tries++) {
          const ang = ctx.rng.next() * Math.PI * 2, r = male ? 45 + ctx.rng.next() * 60 : 25 + ctx.rng.next() * 30, x = c.x[i] + Math.cos(ang) * r, y = c.y[i] + Math.sin(ang) * r;
          if (x < 3 || y < 3 || x >= w.w - 3 || y >= w.h - 3) continue;
          const cell = w.idx(Math.floor(x), Math.floor(y));
          if (w.water[cell] > 0.5 || w.freshDist[cell] === 65535) continue;
          c.homeX[i] = x; c.homeY[i] = y; c.parentIdA[i] = c.parentIdA[i]; c.dispUntil[i] = ctx.tick + 480; break;
        }
      }
    }
  }
  // Natal dispersal: at maturity young males (and some females) leave their birth area for less crowded ground,
  // which is how empty country gets recolonised from surviving pockets and how inbreeding is avoided.
  if (adult && !c.getFlag(i, FLAG_DISPERSED)) {
    c.setFlag(i, FLAG_DISPERSED, true);
    if (c.sex[i] === 1 || ctx.rng.next() < 0.25) {
      let bx = c.x[i], by = c.y[i], bs = -1e9;
      for (let k = 0; k < 8; k++) {
        const ang = ctx.rng.next() * Math.PI * 2, r = 12 + ctx.rng.next() * 18, x = c.x[i] + Math.cos(ang) * r, y = c.y[i] + Math.sin(ang) * r;
        if (x < 1 || y < 1 || x >= w.w - 1 || y >= w.h - 1 || w.isWater(w.idx(Math.floor(x), Math.floor(y)))) continue;
        const crowd = ctx.hash.query(x, y, 8, ctx.scratch);
        const sc = w.fertility[w.idx(Math.floor(x), Math.floor(y))] - 0.08 * crowd;
        if (sc > bs) { bs = sc; bx = x; by = y; }
      }
      c.tx[i] = bx; c.ty[i] = by; c.dispUntil[i] = ctx.tick + 400; c.homeX[i] = bx; c.homeY[i] = by; // a new life needs a new home
    }
  }
  if (ctx.tick < c.dispUntil[i] && c.homeX[i] >= 0 && c.energy[i] > 0.3 && c.water[i] > 0.3 && Math.hypot(c.homeX[i] - c.x[i], c.homeY[i] - c.y[i]) > 3) consider(Action.Wander, 0.97, c.homeX[i], c.homeY[i]);
  // Rest when comfortable (and at night)
  if ((best === Action.Stalk || best === Action.Watch) && c.action[i] !== best) c.pause[i] = 0; // a new stalk or stare starts its clock
  c.action[i] = best; c.tx[i] = tx; c.ty[i] = ty;
  if (tSlot >= 0) { c.targetSlot[i] = tSlot; c.targetId[i] = c.id[tSlot]; }
  const fast = best === Action.Flee || best === Action.Hunt || best === Action.Stalk;
  c.nextDecide[i] = ctx.tick + (fast ? 4 : 8 + (c.id[i] % 9));
  return best;
}

/** European rabbits lie up in the warren through most of the day and feed from dusk to dawn (Lockley 1961, Cowan 1987). */
function offDutyRabbit(ctx: SimContext, i: number): boolean {
  const c = ctx.c;
  return c.species[i] === 0 && c.homeX[i] >= 0 && ctx.tick >= c.dispUntil[i] && !isActiveHour(0, ctx.tick % 24, c.id[i]);
}
/** A comfortable rabbit whose rest hours have come goes home and down the hole. True if that used up its turn. */
function toWarren(ctx: SimContext, i: number): boolean {
  const c = ctx.c;
  const a = c.action[i], idle = a === Action.Rest, pottering = a === Action.Wander || a === Action.Graze || a === Action.Mate; // never cuts short a drink, a stare or a run
  if (!(idle || pottering) || !offDutyRabbit(ctx, i) || c.energy[i] <= (idle ? 0.45 : 0.6) || c.water[i] <= 0.45) return false;
  const d = Math.hypot(c.homeX[i] - c.x[i], c.homeY[i] - c.y[i]);
  if (d < 1.6) { c.action[i] = Action.Underground; c.targetSlot[i] = -1; c.targetId[i] = 0; c.pause[i] = 0; c.vx[i] = 0; c.vy[i] = 0; return true; }
  if (d < 30) { move(ctx, i, c.homeX[i], c.homeY[i], 0.6); return true; }
  return false;
}
function fewRabbits(ctx: SimContext, i: number, sense: number): boolean {
  const c = ctx.c, n = ctx.hash.query(c.x[i], c.y[i], sense * 1.5, ctx.scratch2); let seen = 0;
  for (let k = 0; k < n; k++) { const j = ctx.scratch2[k]; if (c.alive[j] && c.species[j] === 0 && c.action[j] !== Action.Underground && ++seen >= 3) return false; }
  return true;
}
/** True if any predator occupies a coarse block within `range` of creature i (conservative; exact test follows). */
function predatorBlockNear(ctx: SimContext, i: number, range: number): boolean {
  const c = ctx.c, W = ctx.predW, H = Math.ceil(ctx.world.h / 8);
  const x0 = Math.max(0, Math.floor((c.x[i] - range) / 8)), x1 = Math.min(W - 1, Math.floor((c.x[i] + range) / 8));
  const y0 = Math.max(0, Math.floor((c.y[i] - range) / 8)), y1 = Math.min(H - 1, Math.floor((c.y[i] + range) / 8));
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) if (ctx.predGrid[y * W + x] > 0) return true;
  return false;
}
/** One tick for one creature: decide when needed (event-driven), act, metabolise, reproduce. */
export function stepCreature(ctx: SimContext, i: number): void {
  const c = ctx.c; if (!c.alive[i]) return;
  let need = ctx.tick >= c.nextDecide[i];
  const a = c.action[i];
  if (!need && (a === Action.Hunt || a === Action.Stalk || a === Action.Mate || a === Action.Flee) && c.targetSlot[i] >= 0 && c.resolve(c.targetSlot[i], c.targetId[i]) < 0) need = true;
  // cheap threat scan for prey every 4 ticks (event: predator appeared)
  if (!need && SPECIES[c.species[i]].flees.length && a !== Action.Flee && ((ctx.tick + c.id[i]) & 3) === 0) {
    const sp = SPECIES[c.species[i]];
    const rg = sp.baseSense * senseMult(c, i) * 0.8 * vision(c.species[i], ctx.tick) * (0.5 + 0.5 * Math.min(1, c.age[i] / sp.adultAge)) * (0.6 + 0.4 * (0.5 + 0.5 * Math.min(1, c.age[i] / sp.adultAge)));
    if (predatorBlockNear(ctx, i, rg) && nearestOf(ctx, i, sp.flees, rg) >= 0) need = true;
  }
  if (leaving(ctx, i)) return;
  if (c.action[i] === Action.Underground && !isHidden(ctx, i)) {
    // down the hole: wait until the danger has moved off, or until hunger or thirst forces the issue
    c.vx[i] = 0; c.vy[i] = 0; c.alarmDue[i] = 0;
    if (c.pause[i] < 255) c.pause[i]++;
    const danger = nearestOf(ctx, i, SPECIES[c.species[i]].flees, 5) >= 0;
    const daySleep = offDutyRabbit(ctx, i), comfy = c.energy[i] > 0.45 && c.water[i] > 0.45;
    if ((daySleep && comfy) || (c.pause[i] < 7 && c.energy[i] > 0.2 && c.water[i] > 0.2 && (danger || (c.pause[i] < 2 && c.species[i] === 0 && (!daySleep || comfy))))) {
      metabolize(ctx, i); if (!c.alive[i]) return;
      if (c.getFlag(i, FLAG_INFECTED) && ((ctx.tick + c.id[i]) & 3) === 0) diseaseStep(ctx, i);
      stepGestation(ctx, i); return;
    }
    c.action[i] = Action.Rest; c.pause[i] = 0; c.alarmCool[i] = ctx.tick + 6; c.nextDecide[i] = ctx.tick;
  }
  if (isHidden(ctx, i) && c.species[i] !== 2) { // newborns lie still; freezing is their whole defence
    c.action[i] = c.species[i] === 0 || c.species[i] === 3 ? Action.Underground : Action.Rest; // kits are down in the nest or the den; fawns lie in the grass
    c.vx[i] = 0; c.vy[i] = 0; c.alarmDue[i] = 0; c.pause[i] = 0;
    c.water[i] = Math.max(c.water[i], 0.6); // milk
    metabolize(ctx, i);
    if (c.alive[i]) juvenileFeed(ctx, i);
    return;
  }
  if (takeAlarm(ctx, i) && c.action[i] !== Action.Flee) {
    c.action[i] = Action.Flee; c.targetSlot[i] = -1; c.targetId[i] = 0;
    c.tx[i] = c.alarmX[i]; c.ty[i] = c.alarmY[i]; c.nextDecide[i] = ctx.tick + 5; c.pause[i] = 0;
  } else if (need) decide(i, ctx);
  unstick(ctx, i);
  if (!toWarren(ctx, i)) act(ctx, i);
  if (((ctx.tick + c.id[i]) & 3) === 0) separate(ctx, i);
  metabolize(ctx, i);
  if (!c.alive[i]) return;
  if (c.getFlag(i, FLAG_INFECTED) && ((ctx.tick + c.id[i]) & 3) === 0) diseaseStep(ctx, i);
  stepGestation(ctx, i);
  if (((ctx.tick + c.id[i]) & 7) === 0) juvenileFeed(ctx, i);
  if (((ctx.tick + c.id[i]) & 63) === 0) ctx.mem.decay(i);
  if ((ctx.tick + c.id[i]) % 24 === 0) forgetting(ctx, i);
  void cellOf;
}
