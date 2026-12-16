import { SimContext, spawnCreature } from './context';
import { SPECIES, HUMAN, FOX, GENE_COUNT, inBreedingWindow } from './species';
import { EventKind } from './events';
import { inheritFrom, kinship, trait, Gene, metabolicCost, lifespanMult, fertilityMult } from './genetics';
import { FLAG_PREGNANT, FLAG_INFECTED, FLAG_IMMUNE, FLAG_HURT } from './creatures';
import { Action } from './actions';
import { seasonPhase } from './plants';
import { addBody } from './bodies';
import { inheritLessons } from './learning';
import { mournFor } from './humans';

export const CAUSE_OLD = 0, CAUSE_STARVE = 1, CAUSE_THIRST = 2, CAUSE_PREDATION = 3, CAUSE_DISEASE = 4, CAUSE_OTHER = 5;
/** dangers that are not simulated one by one: hawks, stoats, falls, floods. Nothing is seen to kill it and there is no body to scavenge. */
export const CAUSE_WILD = 6;
const G2 = GENE_COUNT * 2;

export function deathNutrients(ctx: SimContext, i: number): number {
  const c = ctx.c, sp = SPECIES[c.species[i]];
  return sp.mass * (0.3 + 0.7 * Math.min(1, c.age[i] / sp.adultAge));
}
export function cellOf(ctx: SimContext, i: number): number { return ctx.world.idx(Math.floor(ctx.c.x[i]), Math.floor(ctx.c.y[i])); }

/** Death returns the body to the soil, leaves a scavengeable carcass, and leaves a scent of danger if it was a kill. */
export function die(ctx: SimContext, i: number, cause: number): void {
  const c = ctx.c; if (!c.alive[i]) return;
  const sp = c.species[i], def = SPECIES[sp], cell = cellOf(ctx, i), w = ctx.world;
  const mass = deathNutrients(ctx, i);
  w.nutrients[cell] += mass;
  if (cause !== CAUSE_OTHER && cause !== CAUSE_WILD) { const body = addBody(ctx, i); if (body >= 0 && sp === HUMAN) mournFor(ctx, i, body); }
  if (cause === CAUSE_PREDATION) w.danger[cell] = Math.min(2, w.danger[cell] + 0.9);
  if (sp === HUMAN) ctx.events.push(ctx.tick, EventKind.HumanDeath, sp, c.id[i], cause + 8 * c.sex[i] + 16 * Math.floor(c.age[i] / 2880), c.x[i], c.y[i], 8);
  else ctx.events.push(ctx.tick, EventKind.Death, sp, c.id[i], cause, c.x[i], c.y[i]);
  if (cause === CAUSE_STARVE) {
    if (ctx.tick - ctx.starveWindow[sp] > 480) { ctx.starveWindow[sp] = ctx.tick; ctx.starveCount[sp] = 0; }
    if (++ctx.starveCount[sp] === 25) ctx.events.push(ctx.tick, EventKind.Famine, sp, 25, 0, c.x[i], c.y[i]);
  }
  void def; ctx.pop[sp]--; ctx.stats.deaths++;
  c.kill(i, cause);
  // lions come from outside, so none here is not extinction
  if (ctx.pop[sp] === 0 && ctx.everLived[sp] && sp !== 2) { ctx.extinctAt[sp] = ctx.tick; ctx.events.push(ctx.tick, EventKind.Extinction, sp, 0, 0, 0, 0); }
}

/** Per-tick body: energy, water, health, ageing. */
export function metabolize(ctx: SimContext, i: number): void {
  const c = ctx.c, sp = SPECIES[c.species[i]];
  const adult = c.age[i] >= sp.adultAge;
  const moving = Math.min(2, Math.hypot(c.vx[i], c.vy[i]) / sp.baseSpeed);
  let burn = sp.burn * metabolicCost(c, i) * (0.55 + 0.7 * moving) * (adult ? 1 : 0.6);
  if (c.action[i] === Action.Hunt) burn *= 1.3;
  if (c.gest[i] > 0) burn *= 1.35;
  const phase = seasonPhase(ctx.tick);
  if (c.species[i] !== HUMAN && c.species[i] !== 2) {
    // winter costs more, most of all for the young and the old; autumn surplus is laid down as fat and burned when food fails
    if (phase < 0.15 || phase > 0.92) burn *= !adult || c.age[i] > sp.maxAge * 0.75 ? 1.4 : 1.15;
    if (phase > 0.6 && phase < 0.9 && c.energy[i] > 0.6) c.fat[i] = Math.min(1, c.fat[i] + 0.0016);
    if (c.energy[i] < 0.25 && c.fat[i] > 0) { const use = Math.min(c.fat[i], burn); c.fat[i] -= use * 0.6; c.energy[i] += use; }
  }
  c.energy[i] -= burn;
  if (sp.smallFood > 0) { const cover = Math.min(1, ctx.world.plant[cellOf(ctx, i)] / 0.3); const effort = c.energy[i] < 0.35 ? 5.5 : 1; // with no rabbits a fox hunts voles, beetles and fruit all night: enough to scrape by, not to breed (Lloyd 1980)
    c.energy[i] = Math.min(1, c.energy[i] + sp.smallFood * effort * (0.4 + 0.6 * cover)); } // omnivory: rodents, insects, fruit
  const temp = ctx.world.temperature[cellOf(ctx, i)] + 0.22 * ctx.warm - 0.11; // seasonal offset computed once per tick
  c.water[i] -= 0.0035 * (0.8 + 0.6 * moving) * (0.8 + 0.5 * Math.max(0, temp - 0.4));
  c.age[i] += 1;
  let cause = -1;
  if (c.energy[i] <= 0) { c.energy[i] = 0; c.health[i] -= 0.004; cause = CAUSE_STARVE; }
  else if (c.energy[i] > 0.45 && c.health[i] < 1) c.health[i] = Math.min(1, c.health[i] + 0.0006);
  if (c.water[i] <= 0) { c.water[i] = 0; c.health[i] -= 0.008; cause = CAUSE_THIRST; }
  if (c.age[i] > sp.maxAge * lifespanMult(c, i)) { c.health[i] -= 0.003; cause = CAUSE_OLD; }
  // virulence like myxomatosis/RHD: roughly half of infected animals die within days; resistant ones survive more often
  if (c.getFlag(i, FLAG_INFECTED)) { c.health[i] -= (0.003 + 0.004 * (1 - trait(c, i, Gene.DiseaseResist))) * (adult ? 1 : 1.6) * sp.diseaseLethality; if (cause < 0) cause = CAUSE_DISEASE; } // young immune systems are weaker
  if (!adult && temp < 0.4 && c.species[i] !== HUMAN) c.health[i] -= 0.012 * (0.4 - temp); // small bodies lose heat fast; people have fire and each other
  if (adult && ctx.rng.next() < sp.adultHazard) { die(ctx, i, CAUSE_WILD); return; } // unmodelled predators take a share of adults too
  if (!adult && ctx.rng.next() < sp.juvenileHazard * (1 - 0.6 * Math.min(1, c.age[i] / sp.adultAge)) * (1 - 0.4 * Math.min(1, ctx.world.plant[cellOf(ctx, i)] / 0.5))) { die(ctx, i, CAUSE_WILD); return; } // unmodelled predators and accidents; cover hides the young
  if (c.health[i] < 0.6) c.setFlag(i, FLAG_HURT, true); else c.setFlag(i, FLAG_HURT, false);
  if (c.health[i] <= 0) die(ctx, i, cause < 0 ? CAUSE_OTHER : cause);
}

/** Juveniles are fed by their mother (parentIdA) when she is close, until adulthood. */
export function juvenileFeed(ctx: SimContext, i: number): void {
  const c = ctx.c, sp = SPECIES[c.species[i]];
  if (c.age[i] >= sp.adultAge || c.parentIdA[i] === 0) return;
  // while the young lie hidden the mother comes back to nurse them; fox fathers bring food as well
  const n = ctx.hash.query(c.x[i], c.y[i], c.age[i] < sp.hideFor ? 24 : 3, ctx.scratch);
  for (let k = 0; k < n; k++) {
    const m = ctx.scratch[k];
    if ((c.id[m] === c.parentIdA[i] || (c.species[i] === 3 && c.id[m] === c.parentIdB[i])) && c.alive[m] && c.energy[m] > 0.35) {
      const give = Math.min(0.04, 1 - c.energy[i], c.energy[m] - 0.3);
      if (give > 0) { c.energy[i] += give; c.energy[m] -= give * 1.2; c.water[i] = Math.min(1, c.water[i] + 0.02); }
      return;
    }
  }
}

/** Red foxes hold territories of roughly 1-2 km2 and usually only one vixen in each raises a litter (Macdonald 1983). */
const FOX_TERRITORY = 50; // cells of 20 m: dens about 1 km apart
function territoryTaken(ctx: SimContext, f: number): boolean {
  const c = ctx.c, den = (j: number): [number, number] => c.homeX[j] >= 0 ? [c.homeX[j], c.homeY[j]] : [c.x[j], c.y[j]], [fx, fy] = den(f);
  for (let j = 0; j < c.high; j++) {
    if (j === f || !c.alive[j] || c.species[j] !== FOX || c.sex[j] !== 0 || c.gest[j] === 0) continue; // pregnant, or still raising this year's kits
    const [jx, jy] = den(j);
    if ((jx - fx) ** 2 + (jy - fy) ** 2 < FOX_TERRITORY ** 2) return true;
  }
  return false;
}
/** Mating attempt between two creatures that have met. Returns true if a pregnancy began. */
export function tryMate(ctx: SimContext, a: number, b: number): boolean {
  const c = ctx.c; if (!c.alive[a] || !c.alive[b] || c.species[a] !== c.species[b] || c.sex[a] === c.sex[b]) return false;
  const f = c.sex[a] === 0 ? a : b, m = f === a ? b : a, sp = SPECIES[c.species[f]];
  if (c.gest[f] !== 0 || c.gest[m] < 0 || c.age[f] < sp.adultAge || c.age[m] < sp.adultAge) return false;
  if (c.species[f] === 2 && c.leaveAt[f]) return false; // visiting lions raise their families elsewhere
  if (!inBreedingWindow(sp.breeding, seasonPhase(ctx.tick))) return false; // breeding seasons
  if (kinship(c, f, m, ctx.anc) >= 0.25) return false;
  if (c.species[f] === FOX && territoryTaken(ctx, f)) return false;
  c.gest[m] = -96; c.energy[m] -= 0.03;
  if (ctx.rng.next() > 0.85 * fertilityMult(c, f)) return false;
  c.gest[f] = sp.gestation * (0.9 + 0.2 * ctx.rng.next());
  c.mate[f] = c.id[m]; c.setFlag(f, FLAG_PREGNANT, true);
  c.sire.copyWithin(f * G2, f * G2, f * G2); // no-op keeps typing simple
  for (let k = 0; k < G2; k++) c.sire[f * G2 + k] = c.genes[m * G2 + k];
  c.energy[f] -= 0.03;
  return true;
}

/** Gestation countdown and birth. */
export function stepGestation(ctx: SimContext, i: number): void {
  const c = ctx.c;
  if (c.gest[i] < 0) { c.gest[i] += 1; return; }
  if (c.gest[i] === 0) return;
  c.gest[i] -= 1;
  if (c.energy[i] < 0.15 && ctx.rng.next() < 0.003) { c.gest[i] = -300; c.setFlag(i, FLAG_PREGNANT, false); return; }
  if (c.gest[i] > 0) return;
  const sp = SPECIES[c.species[i]];
  const crowd = ctx.hash.query(c.x[i], c.y[i], 4, ctx.scratch);
  const density = Math.max(0.25, 1 - crowd / (c.species[i] === 0 ? 40 : 22));
  const base = sp.litter[0] + ctx.rng.next() * (sp.litter[1] - sp.litter[0] + 1);
  let n = Math.floor(base * fertilityMult(c, i) * density * (0.5 + c.energy[i]));
  n = Math.max(c.energy[i] > 0.25 ? 1 : 0, Math.min(sp.litter[1] + 1, n));
  for (let k = 0; k < n; k++) {
    const ch = spawnCreature(ctx, c.species[i], c.x[i] + (ctx.rng.next() - 0.5), c.y[i] + (ctx.rng.next() - 0.5), false);
    if (ch < 0) break;
    inheritFrom(c, ch, c.genes, i * G2, c.sire, i * G2, ctx.rng, ctx.params.mutation);
    inheritLessons(ctx, ch, i);
    if (c.homeX[i] >= 0) { c.homeX[ch] = c.homeX[i]; c.homeY[ch] = c.homeY[i]; } // born into its mother's warren or range
    c.parentIdA[ch] = c.id[i]; c.parentIdB[ch] = c.mate[i]; ctx.anc.record(c.id[ch], c.id[i], c.mate[i]);
    c.energy[ch] = 0.7; c.water[ch] = 0.8; ctx.stats.births++;
    ctx.mem.share(i, ch, 0.9); // young learn their mother's known places
    ctx.events.push(ctx.tick, EventKind.Birth, c.species[i], c.id[ch], 0, c.x[ch], c.y[ch]);
  }
  c.energy[i] -= 0.06 * Math.max(1, n); c.gest[i] = -Math.round(sp.gestation * (c.species[i] === 2 ? 4 : c.species[i] === 1 ? 0.5 : c.species[i] === 3 ? 1.5 : 0.25)); // postpartum recovery: lions ~2 y between litters (cubs dependent), deer ~1 y cycle, rabbits breed again almost at once
  c.setFlag(i, FLAG_PREGNANT, false);
}

/** Infected creatures try to infect close neighbours; density drives spread, resistance and immunity limit it. */
export function diseaseStep(ctx: SimContext, i: number): void {
  const c = ctx.c; if (!ctx.params.diseaseOn || !c.getFlag(i, FLAG_INFECTED)) return;
  if (ctx.rng.next() < 0.005 * (0.5 + trait(c, i, Gene.DiseaseResist))) { c.setFlag(i, FLAG_INFECTED, false); c.setFlag(i, FLAG_IMMUNE, true); return; }
  const n = ctx.hash.query(c.x[i], c.y[i], SPECIES[c.species[i]].contactRange, ctx.scratch);
  for (let k = 0; k < n; k++) {
    const j = ctx.scratch[k]; if (j === i || !c.alive[j] || c.species[j] !== c.species[i] || c.getFlag(j, FLAG_INFECTED) || c.getFlag(j, FLAG_IMMUNE)) continue;
    if (ctx.rng.next() < ctx.params.transmissibility * (1 - 0.8 * trait(c, j, Gene.DiseaseResist))) c.setFlag(j, FLAG_INFECTED, true);
  }
}
/** Rare spontaneous outbreaks in crowded places; immunity wears off. Call every 96 ticks. */
export function outbreakCheck(ctx: SimContext): void {
  const c = ctx.c; if (!ctx.params.diseaseOn || c.count === 0) return;
  for (let s = 0; s < 6; s++) {
    const i = ctx.rng.int(c.high); if (!c.alive[i]) continue;
    if (c.getFlag(i, FLAG_IMMUNE) && ctx.rng.next() < 0.1) c.setFlag(i, FLAG_IMMUNE, false);
    if (c.getFlag(i, FLAG_INFECTED) || c.getFlag(i, FLAG_IMMUNE)) continue;
    const near = ctx.hash.query(c.x[i], c.y[i], 3, ctx.scratch);
    if (near >= 9 && ctx.rng.next() < 0.015) { c.setFlag(i, FLAG_INFECTED, true); ctx.events.push(ctx.tick, EventKind.Outbreak, c.species[i], c.id[i], 0, c.x[i], c.y[i]); }
  }
}
/** A species that vanished may, after a delay, be re-seeded by a logged immigrant group from off the map. */
export function immigrationCheck(ctx: SimContext): void {
  for (let sp = 0; sp < SPECIES.length; sp++) {
    if (sp === HUMAN || !ctx.params.autoImmigration || ctx.pop[sp] > 0 || ctx.extinctAt[sp] < 0 || ctx.tick - ctx.extinctAt[sp] < ctx.params.immigrationDelay) continue;
    if (ctx.rng.next() > 0.05) continue;
    const w = ctx.world; let placed = 0;
    for (let tries = 0; tries < 200 && placed < 3; tries++) {
      const edge = ctx.rng.int(4), t = ctx.rng.next();
      const x = edge === 0 ? 1 : edge === 1 ? w.w - 2 : t * (w.w - 1), y = edge === 2 ? 1 : edge === 3 ? w.h - 2 : t * (w.h - 1);
      const cell = w.idx(Math.floor(x), Math.floor(y)); if (w.isWater(cell)) continue;
      if (spawnCreature(ctx, sp, x, y) >= 0) placed++;
    }
    if (placed) ctx.events.push(ctx.tick, EventKind.Migration, sp, placed, 0, w.w / 2, w.h / 2);
  }
}
