/**
 * People: foragers who share food at a camp, form couples, raise children and move when the land is used up.
 * Per-person state lives beside the creature store, indexed by slot and valid only while `owner == creature id`.
 */
import { SimContext, spawnCreature } from './context';
import { SPECIES, HUMAN, RABBIT, DEER, LION, GENE_COUNT } from './species';
import { Action } from './actions';
import { EventKind } from './events';
import { World } from './world';
import { fbm } from './noise';
import { Rng } from './rng';
import { TICKS_PER_YEAR as Y, growthSeason } from './plants';
import { inheritFrom, fertilityMult, senseMult } from './genetics';
import { move, travel, waterNear, separate, updateStamina } from './behaviors';
import { die, metabolize, diseaseStep, cellOf, CAUSE_DISEASE, CAUSE_PREDATION } from './lifecycle';
import { findWater, moistureScent } from './ai';
import { FLAG_PREGNANT, FLAG_INFECTED } from './creatures';
import { MEM_WATER } from './memory';
import { raiseAlarm, takeAlarm } from './social';
import { nearestBody, bodyOf } from './bodies';
import { vision } from './environment';
import { pick } from './flora';
import { unstick } from './pathing';
import { findWood, chop, huntBonus, gatherBonus, coldWithoutFire, WOOD_LOAD } from './wood';

const G2 = GENE_COUNT * 2;
export const CARRY_MAX = 0.6;
/** food in an adult rabbit, in human energy units (a person burns about 0.053 a day) */
const RABBIT_FOOD = 0.03, RABBIT_BODY = 0.35; // RABBIT_BODY: an adult rabbit's meat in bodies.ts units
/** ~3 years of nursing suppresses ovulation (birth intervals: !Kung ~4 y, Hadza 3.4 y, Ache 3.1 y). */
const NURSING = 2.5 * Y;
/** Extra per-tick risk in the first year; with the background hazard it aims near the ~27% infant mortality of foragers (Volk & Atkinson 2013). */
const INFANT_HAZARD = 0.00007;

export enum Trait { Curiosity, Caution, Generosity, Industry, Sociability }
export const TRAIT_NAMES = ['curiosity', 'caution', 'generosity', 'industry', 'sociability'];

export enum Reason {
  Idle, Flee, Thirsty, EatPack, EatStore, GoEat, Mother, HaulFull, Court, Night, Hunt, Gather, Build, Explore, Starving,
  Talk, Defend, Rescue, Butcher, Mourn, Carried, Learn, Helpless, Party, Pair, Midday, Evening, Arriving, Firewood, Poles, HaulWood,
}
export const REASONS = [
  'taking it easy', 'running from a lion', 'thirsty, going to water', 'hungry, eating what they carry', 'hungry, eating from the camp store',
  'hungry, walking home to eat', 'too young to be alone, staying by their mother', 'pack is full, carrying food home', 'looking for their partner',
  'settling down for the night', 'the camp needs meat, stalking prey', 'the camp needs food, gathering', 'working on the shelters',
  'curious, looking around', 'hungry and the store is empty, searching for food',
  'sitting and talking', 'standing with the others against a lion', 'a lion is after one of their family', 'cutting up a kill to carry home', 'someone they love has died', 'being carried', 'out with the grown-ups, learning to gather', 'a baby with nobody to nurse them', 'out gathering with the other women', 'hunting as a pair', 'resting through the heat of the day', 'heading home before dark', 'from another band, coming to join this camp', 'the fire needs feeding, collecting wood', 'cutting poles for shelters and spears', 'carrying wood home',
];

export class Humans {
  owner: Uint32Array; partnerSlot: Int32Array; partnerId: Uint32Array;
  /** mother, father, then the four grandparents (ids). Kept here because the shared ancestry ring is recycled. */ kin: Uint32Array;
  /** father's own parents, held during a pregnancy */ sireKin: Uint32Array;
  campSlot: Int32Array; campId: Uint32Array;
  carry: Float32Array; skill: Float32Array;
  wood: Float32Array; poles: Float32Array;
  nurseSlot: Int32Array; nurseId: Uint32Array; nurseUntil: Uint32Array;
  traits: Uint8Array; reason: Uint8Array;
  /** body of someone being mourned (slot + body id) and until when */
  griefSlot: Int32Array; griefId: Uint32Array; griefUntil: Uint32Array;
  /** for someone who walked in from another band: the tick they are settled enough to pair up; 0 otherwise */ joinUntil: Uint32Array;
  /** who looks after this child right now (slot + creature id) */
  carerSlot: Int32Array; carerId: Uint32Array;
  constructor(n: number) {
    this.owner = new Uint32Array(n); this.partnerSlot = new Int32Array(n); this.partnerId = new Uint32Array(n);
    this.kin = new Uint32Array(n * 6); this.sireKin = new Uint32Array(n * 2);
    this.campSlot = new Int32Array(n); this.campId = new Uint32Array(n);
    this.carry = new Float32Array(n); this.skill = new Float32Array(n); this.wood = new Float32Array(n); this.poles = new Float32Array(n);
    this.nurseSlot = new Int32Array(n); this.nurseId = new Uint32Array(n); this.nurseUntil = new Uint32Array(n);
    this.traits = new Uint8Array(n * 5); this.reason = new Uint8Array(n);
    this.griefSlot = new Int32Array(n).fill(-1); this.griefId = new Uint32Array(n); this.griefUntil = new Uint32Array(n);
    this.carerSlot = new Int32Array(n).fill(-1); this.carerId = new Uint32Array(n); this.joinUntil = new Uint32Array(n);
  }
}
export const HUMAN_FIELDS = ['owner', 'partnerSlot', 'partnerId', 'kin', 'sireKin', 'campSlot', 'campId', 'carry', 'skill', 'nurseSlot', 'nurseId', 'nurseUntil', 'traits', 'reason', 'griefSlot', 'griefId', 'griefUntil', 'carerSlot', 'carerId', 'joinUntil'] as const;

export const HUMAN_FIELDS_V15 = ['wood', 'poles'] as const;

export const MAX_CAMPS = 160;
export class Camps {
  id = new Uint32Array(MAX_CAMPS);
  x = new Float32Array(MAX_CAMPS); y = new Float32Array(MAX_CAMPS);
  store = new Float32Array(MAX_CAMPS); hut = new Float32Array(MAX_CAMPS);
  residents = new Uint32Array(MAX_CAMPS); settledAt = new Uint32Array(MAX_CAMPS);
  garden = new Uint8Array(MAX_CAMPS);
  /** days of firewood on the pile, poles stacked, and how well supplied with spears and digging sticks (0-1) */
  wood = new Float32Array(MAX_CAMPS); poles = new Float32Array(MAX_CAMPS); tools = new Float32Array(MAX_CAMPS);
  /** earliest tick another outsider may come to this camp */ joinAt = new Uint32Array(MAX_CAMPS);
  /** the waterhole everyone at the camp knows (-1 if there is none) */
  wx = new Float32Array(MAX_CAMPS).fill(-1); wy = new Float32Array(MAX_CAMPS).fill(-1);
  /** [0] = next camp id */ meta = new Uint32Array([1]);
}
export const CAMP_FIELDS = ['id', 'x', 'y', 'store', 'hut', 'residents', 'settledAt', 'garden', 'wx', 'wy', 'joinAt', 'meta'] as const;
export const CAMP_FIELDS_V15 = ['wood', 'poles', 'tools'] as const;

/** Edible wild food (tubers, nuts, berries): patchy, and separate from the grass that deer and rabbits eat. */
export function initForage(world: World, seed: number): void {
  for (let y = 0; y < world.h; y++) for (let x = 0; x < world.w; x++) {
    const i = world.idx(x, y);
    if (world.water[i] > 0.5) continue;
    const p = fbm(seed + 4242, x * 0.06, y * 0.06, 3);
    world.forageCap[i] = Math.min(2, (0.25 + world.soil[i]) * p * p * 3.2);
    world.forage[i] = world.forageCap[i] * 0.7;
  }
}
/** Regrowth toward a seasonal ceiling. Seeds dropped around camps (midden) raise the ceiling: that is where gardens come from. */
export function growForage(world: World, tick: number, dt: number, wet = 0.6): void {
  const season = growthSeason(tick) * (0.55 + 0.75 * wet), decay = Math.exp(-dt / (4 * Y));
  for (let i = 0; i < world.forage.length; i++) {
    if (world.water[i] > 0.5) continue;
    const m = world.midden[i];
    if (m > 0) world.midden[i] = m * decay;
    const cap = (world.forageCap[i] + m) * (0.35 + 0.65 * season), f = world.forage[i];
    world.forage[i] = f + (cap - f) * (f < cap ? 0.0005 : 0.0002) * dt;
  }
}

export function foundCamp(ctx: SimContext, x: number, y: number): number {
  const k = ctx.camps, w = ctx.world;
  for (let s = 0; s < MAX_CAMPS; s++) if (k.id[s] === 0) {
    k.id[s] = k.meta[0]++; k.x[s] = w.clampX(x); k.y[s] = w.clampY(y);
    k.store[s] = 0; k.hut[s] = 0; k.residents[s] = 0; k.settledAt[s] = ctx.tick; k.garden[s] = 0; k.joinAt[s] = 0; k.wood[s] = 0; k.poles[s] = 0; k.tools[s] = 0;
    findWaterhole(ctx, s);
    return s;
  }
  return -1;
}
/** Nearest water to a camp, searched in growing rings. */
function findWaterhole(ctx: SimContext, s: number): void {
  const k = ctx.camps, w = ctx.world, cx = Math.floor(k.x[s]), cy = Math.floor(k.y[s]);
  k.wx[s] = -1; k.wy[s] = -1;
  let best = Infinity;
  for (let r = 0; r < Math.max(w.w, w.h) && r * r <= best; r++) {
    for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx += (Math.abs(dy) === r ? 1 : 2 * r) || 1) {
      const x = cx + dx, y = cy + dy, d = dx * dx + dy * dy;
      if (d < best && w.inBounds(x, y) && w.water[w.idx(x, y)] > 0.5 && !w.salt[w.idx(x, y)]) { best = d; k.wx[s] = x + 0.5; k.wy[s] = y + 0.5; }
    }
  }
}

export function spawnHuman(ctx: SimContext, x: number, y: number, age: number, sex: number, camp: number): number {
  const i = spawnCreature(ctx, HUMAN, x, y, false);
  if (i < 0) return -1;
  const c = ctx.c, h = ctx.humans;
  c.age[i] = age; c.sex[i] = sex; h.wood[i] = 0; h.poles[i] = 0;
  h.owner[i] = c.id[i]; h.partnerSlot[i] = -1; h.partnerId[i] = 0;
  h.kin.fill(0, i * 6, i * 6 + 6); h.sireKin.fill(0, i * 2, i * 2 + 2);
  h.campSlot[i] = camp; h.campId[i] = camp >= 0 ? ctx.camps.id[camp] : 0;
  h.carry[i] = 0; h.skill[i] = Math.min(1, age / Y / 35);
  h.nurseSlot[i] = -1; h.nurseId[i] = 0; h.nurseUntil[i] = 0; h.reason[i] = 0;
  h.griefSlot[i] = -1; h.griefId[i] = 0; h.griefUntil[i] = 0; h.carerSlot[i] = -1; h.carerId[i] = 0; h.joinUntil[i] = 0;
  for (let t = 0; t < 5; t++) h.traits[i * 5 + t] = Math.max(0, Math.min(255, Math.round(128 + ctx.rng.gauss() * 55)));
  if (camp >= 0) ctx.camps.residents[camp]++;
  return i;
}

/** A founding band with a real age pyramid: couples, their children, elders, and pregnancies already under way. */
export function foundBand(ctx: SimContext, rng: Rng): void {
  const w = ctx.world;
  let bx = -1, by = -1, best = -1;
  for (let tries = 0; tries < 500; tries++) {
    const x = rng.range(4, w.w - 4), y = rng.range(4, w.h - 4);
    if (w.isWater(w.idx(Math.floor(x), Math.floor(y)))) continue;
    const s = siteValue(ctx, x, y);
    if (s > best) { best = s; bx = x; by = y; }
  }
  if (bx < 0) return;
  const k = foundCamp(ctx, bx, by);
  if (k < 0) return;
  ctx.camps.store[k] = 20; ctx.camps.hut[k] = 0.35;
  const h = ctx.humans, c = ctx.c;
  const at = (age: number, sex: number) => {
    let x = bx, y = by;
    for (let t = 0; t < 12; t++) {
      const px = bx + rng.gauss() * 3, py = by + rng.gauss() * 3;
      if (px > 0 && py > 0 && px < w.w && py < w.h && !w.isWater(w.idx(Math.floor(px), Math.floor(py)))) { x = px; y = py; break; }
    }
    return spawnHuman(ctx, x, y, age * Y, sex, k);
  };
  // about twenty people in five or so households: 3 under five, 5 children, 8 working-age adults, an older couple and two elders
  const families: { mum: number; kids: number[]; expecting: boolean }[] = [
    { mum: 20, kids: [1], expecting: false },
    { mum: 26, kids: [3, 6], expecting: false },
    { mum: 31, kids: [8, 11], expecting: true },
    { mum: 38, kids: [4, 9, 13], expecting: true },
    { mum: 50, kids: [], expecting: false },
  ];
  for (const fam of families) {
    const f = at(fam.mum + rng.next() * 0.8, 0), m = at(fam.mum + 3 + rng.next() * 0.8, 1);
    if (f < 0 || m < 0) return;
    pairUp(ctx, f, m);
    for (const base of fam.kids) {
      const age = base + rng.next() * 0.8, kid = at(age, rng.next() < 0.5 ? 0 : 1);
      if (kid < 0) return;
      h.kin[kid * 6] = c.id[f]; h.kin[kid * 6 + 1] = c.id[m];
      if (age < NURSING / Y) { h.nurseSlot[f] = kid; h.nurseId[f] = c.id[kid]; h.nurseUntil[f] = Math.round((NURSING / Y - age) * Y); }
    }
    if (fam.expecting && h.nurseId[f] === 0) {
      c.gest[f] = rng.range(0.05, 0.6) * Y; c.mate[f] = c.id[m]; c.setFlag(f, FLAG_PREGNANT, true);
      c.sire.set(c.genes.subarray(m * G2, m * G2 + G2), f * G2);
    }
  }
  at(63 + rng.next() * 3, 0); at(66 + rng.next() * 3, 1);
}

function pairUp(ctx: SimContext, a: number, b: number): void {
  const h = ctx.humans, c = ctx.c;
  // a couple lives together; forager residence is flexible, so either may be the one who moves (Hill et al. 2011)
  const ca = campOf(ctx, a), cb = campOf(ctx, b);
  if (ca !== cb) {
    const [mover, to] = cb < 0 || (ca >= 0 && ctx.rng.next() < 0.5) ? [b, ca] : [a, cb];
    if (to >= 0) { h.campSlot[mover] = to; h.campId[mover] = ctx.camps.id[to]; }
  }
  h.partnerSlot[a] = b; h.partnerId[a] = c.id[b]; h.partnerSlot[b] = a; h.partnerId[b] = c.id[a];
}
export function partnerOf(ctx: SimContext, i: number): number {
  return ctx.humans.partnerId[i] ? ctx.c.resolve(ctx.humans.partnerSlot[i], ctx.humans.partnerId[i]) : -1;
}
export function campOf(ctx: SimContext, i: number): number {
  const s = ctx.humans.campSlot[i];
  return s >= 0 && ctx.camps.id[s] !== 0 && ctx.camps.id[s] === ctx.humans.campId[i] ? s : -1;
}

/** Parent, child, sibling, half-sibling, grandparent or first cousin. */
export function areKin(ctx: SimContext, a: number, b: number): boolean {
  const k = ctx.humans.kin, c = ctx.c;
  for (let p = -1; p < 6; p++) {
    const x = p < 0 ? c.id[a] : k[a * 6 + p];
    if (!x) continue;
    for (let q = -1; q < 6; q++) if (x === (q < 0 ? c.id[b] : k[b * 6 + q])) return true;
  }
  return false;
}

/** Try to begin a pregnancy between a woman and a man. */
export function conceive(ctx: SimContext, a: number, b: number): boolean {
  const c = ctx.c, h = ctx.humans;
  if (!c.alive[a] || !c.alive[b] || c.species[a] !== HUMAN || c.species[b] !== HUMAN || c.sex[a] === c.sex[b]) return false;
  const f = c.sex[a] === 0 ? a : b, m = f === a ? b : a;
  const fy = c.age[f] / Y;
  if (fy < 16 || fy > 45 || c.age[m] < 16 * Y || c.gest[f] !== 0 || c.energy[f] < 0.45) return false;
  if (h.nurseId[f] && ctx.tick < h.nurseUntil[f] && c.resolve(h.nurseSlot[f], h.nurseId[f]) >= 0) return false;
  if (areKin(ctx, f, m)) return false;
  if (ctx.tick < h.joinUntil[f] || ctx.tick < h.joinUntil[m]) return false; // still a guest
  const pf = partnerOf(ctx, f), pm = partnerOf(ctx, m);
  if ((pf >= 0 && pf !== m) || (pm >= 0 && pm !== f)) return false;
  if (pf < 0) { pairUp(ctx, f, m); ctx.events.push(ctx.tick, EventKind.Couple, HUMAN, c.id[f], c.id[m], c.x[f], c.y[f], 4); }
  if (ctx.rng.next() > 0.2 * fertilityMult(c, f)) return false;
  c.gest[f] = 0.75 * Y * (0.96 + 0.08 * ctx.rng.next()); // ~9 months
  c.mate[f] = c.id[m]; c.setFlag(f, FLAG_PREGNANT, true);
  c.sire.set(c.genes.subarray(m * G2, m * G2 + G2), f * G2);
  h.sireKin[f * 2] = h.kin[m * 6]; h.sireKin[f * 2 + 1] = h.kin[m * 6 + 1];
  return true;
}

export function stepHumanGestation(ctx: SimContext, i: number): void {
  const c = ctx.c, h = ctx.humans;
  if (c.gest[i] <= 0) { c.gest[i] = 0; return; }
  c.gest[i] -= 1;
  if (c.gest[i] > 0) return;
  c.gest[i] = 0; c.setFlag(i, FLAG_PREGNANT, false);
  const kid = spawnHuman(ctx, c.x[i], c.y[i], 0, ctx.rng.next() < 0.5 ? 0 : 1, campOf(ctx, i));
  if (kid < 0) return;
  inheritFrom(c, kid, c.genes, i * G2, c.sire, i * G2, ctx.rng, ctx.params.mutation);
  c.parentIdA[kid] = c.id[i]; c.parentIdB[kid] = c.mate[i]; ctx.anc.record(c.id[kid], c.id[i], c.mate[i]);
  h.kin.set([c.id[i], c.mate[i], h.kin[i * 6], h.kin[i * 6 + 1], h.sireKin[i * 2], h.sireKin[i * 2 + 1]], kid * 6);
  for (let t = 0; t < 5; t++) { // temperament is partly inherited
    h.traits[kid * 5 + t] = Math.round(0.5 * h.traits[kid * 5 + t] + 0.5 * h.traits[i * 5 + t]);
  }
  h.nurseSlot[i] = kid; h.nurseId[i] = c.id[kid]; h.nurseUntil[i] = Math.round(ctx.tick + NURSING);
  c.energy[i] = Math.max(0.1, c.energy[i] - 0.15);
  ctx.stats.births++;
  ctx.events.push(ctx.tick, EventKind.HumanBirth, HUMAN, c.id[kid], c.id[i], c.x[i], c.y[i], 7);
}

/** A woman who could say yes: of age, not pregnant, not nursing. */
function mayConceive(ctx: SimContext, f: number): boolean {
  const c = ctx.c, h = ctx.humans, y = c.age[f] / Y;
  if (y < 16 || y > 45 || c.gest[f] !== 0) return false;
  return !(h.nurseId[f] && ctx.tick < h.nurseUntil[f] && c.resolve(h.nurseSlot[f], h.nurseId[f]) >= 0);
}

const WEANED = 2.5 * Y;
function carerOf(ctx: SimContext, i: number): number {
  return ctx.humans.carerId[i] ? ctx.c.resolve(ctx.humans.carerSlot[i], ctx.humans.carerId[i]) : -1;
}
/**
 * Who looks after a child: mother, then father, then a grandparent, then any grown relative at the camp.
 * A baby that still needs milk can only be taken by a woman who is nursing (Sear & Mace 2008).
 */
function findCarer(ctx: SimContext, i: number): number {
  const c = ctx.c, h = ctx.humans, baby = c.age[i] < WEANED, camp = campOf(ctx, i);
  let best = -1, rank = 99, milk = -1;
  for (let j = 0; j < c.high; j++) {
    if (j === i || !c.alive[j] || c.species[j] !== HUMAN || c.age[j] < 15 * Y) continue;
    const id = c.id[j];
    if (baby) {
      if (id === h.kin[i * 6]) return j;
      if (milk < 0 && c.sex[j] === 0 && h.nurseId[j] && ctx.tick < h.nurseUntil[j] && campOf(ctx, j) === camp) milk = j;
      continue;
    }
    let r = 99;
    if (id === h.kin[i * 6]) r = 0;
    else if (id === h.kin[i * 6 + 1]) r = 1;
    else if (id === h.kin[i * 6 + 2] || id === h.kin[i * 6 + 3] || id === h.kin[i * 6 + 4] || id === h.kin[i * 6 + 5]) r = 2;
    else if (campOf(ctx, j) === camp && areKin(ctx, i, j)) r = 3;
    if (r < rank) { rank = r; best = j; }
  }
  return baby ? milk : best;
}
/** Babies ride on whoever carries them. Called once per tick, after everyone has moved. */
export function syncCarried(ctx: SimContext): void {
  const c = ctx.c;
  for (let i = 0; i < c.high; i++) {
    if (!c.alive[i] || c.species[i] !== HUMAN || c.action[i] !== Action.Carried) continue;
    const j = carerOf(ctx, i);
    if (j < 0) { c.action[i] = Action.Rest; continue; }
    c.x[i] = c.x[j]; c.y[i] = c.y[j]; c.heading[i] = c.heading[j]; c.vx[i] = 0; c.vy[i] = 0;
  }
}

/** Three or more adults close together: lions back off. */
export function groupDefended(ctx: SimContext, i: number): boolean {
  const c = ctx.c, n = ctx.hash.query(c.x[i], c.y[i], 4, ctx.scratch2);
  let adults = 0;
  for (let k = 0; k < n; k++) {
    const j = ctx.scratch2[k];
    if (c.alive[j] && c.species[j] === HUMAN && c.age[j] >= 15 * Y && ++adults >= 3) return true;
  }
  return false;
}

/** Foraging return: rises from childhood to a peak in mid-life, improves with skill, declines in old age. */
function ability(ctx: SimContext, i: number): number {
  const y = ctx.c.age[i] / Y;
  const age = Math.min(1, Math.max(0.05, (y - 4) / 15)) * (y > 55 ? Math.max(0.35, 1 - (y - 55) / 35) : 1);
  return age * (0.55 + 0.45 * ctx.humans.skill[i]);
}

function findNear(ctx: SimContext, i: number, range: number, ok: (j: number) => boolean): number {
  const c = ctx.c, n = ctx.hash.query(c.x[i], c.y[i], range, ctx.scratch);
  let best = -1, bd = Infinity;
  for (let k = 0; k < n; k++) {
    const j = ctx.scratch[k];
    if (j === i || !c.alive[j] || !ok(j)) continue;
    const d = (c.x[j] - c.x[i]) ** 2 + (c.y[j] - c.y[i]) ** 2;
    if (d < bd) { bd = d; best = j; }
  }
  return best;
}
function bestForage(ctx: SimContext, i: number, reach: number): { x: number; y: number; v: number } {
  const c = ctx.c, w = ctx.world, own = cellOf(ctx, i);
  let bx = c.x[i], by = c.y[i], bv = w.forage[own] - 0.6 * w.danger[own];
  const rot = ctx.rng.next() * Math.PI;
  for (let r = 1.5; r <= reach; r += r < 9 ? 1.5 : 3.5) for (let k = 0; k < 8; k++) {
    const x = c.x[i] + Math.cos(rot + k * 0.785) * r, y = c.y[i] + Math.sin(rot + k * 0.785) * r;
    if (x < 0 || y < 0 || x >= w.w || y >= w.h) continue;
    const j = w.idx(Math.floor(x), Math.floor(y));
    if (w.water[j] > 0.5) continue;
    const fs = ctx.flora.at[j] - 1;
    const v = w.forage[j] + (fs >= 0 ? ctx.flora.fruit[fs] * 1.4 : 0) - 0.6 * w.danger[j] - 0.006 * r;
    if (v > bv) { bv = v; bx = x; by = y; }
  }
  return { x: bx, y: by, v: bv };
}

export function decideHuman(ctx: SimContext, i: number): Action {
  ctx.stats.decisions++;
  const c = ctx.c, h = ctx.humans, camp = campOf(ctx, i);
  const years = c.age[i] / Y, hunger = 1 - c.energy[i], thirst = 1 - c.water[i];
  const sense = SPECIES[HUMAN].baseSense * senseMult(c, i) * (years < 12 ? 0.75 : 1);
  const sight = vision(HUMAN, ctx.tick);
  const caution = h.traits[i * 5 + Trait.Caution] / 255, curiosity = h.traits[i * 5 + Trait.Curiosity] / 255, industry = h.traits[i * 5 + Trait.Industry] / 255;
  const cx = camp >= 0 ? ctx.camps.x[camp] : c.x[i], cy = camp >= 0 ? ctx.camps.y[camp] : c.y[i];
  const toCamp = Math.hypot(cx - c.x[i], cy - c.y[i]);
  c.targetSlot[i] = -1; c.targetId[i] = 0;
  const go = (a: Action, why: Reason, x: number, y: number, slot = -1, wait = 6 + (c.id[i] % 6)): Action => {
    c.action[i] = a; c.tx[i] = x; c.ty[i] = y; h.reason[i] = why;
    if (slot >= 0) { c.targetSlot[i] = slot; c.targetId[i] = c.id[slot]; }
    c.nextDecide[i] = ctx.tick + wait;
    return a;
  };

  const lion = findNear(ctx, i, sense * (0.6 + 0.7 * caution) * sight, j => c.species[j] === LION);
  if (lion >= 0) {
    if (ctx.tick >= c.alarmCool[i]) raiseAlarm(ctx, i, c.x[lion], c.y[lion], 1); // shout
    const prey = c.action[lion] === Action.Hunt ? c.resolve(c.targetSlot[lion], c.targetId[lion]) : -1;
    const kinInDanger = prey >= 0 && prey !== i && c.species[prey] === HUMAN && areKin(ctx, i, prey);
    const fit = years >= 15 && years < 60 && c.health[i] > 0.5;
    if (fit && kinInDanger) return go(Action.Defend, Reason.Rescue, c.x[lion], c.y[lion], lion, 3);
    if (fit && groupDefended(ctx, i)) return go(Action.Defend, Reason.Defend, c.x[lion], c.y[lion], lion, 3);
    const t = h.traits[i * 5 + Trait.Caution];
    h.traits[i * 5 + Trait.Caution] = Math.min(255, t + 1); // frights make people more careful
    return go(Action.Flee, Reason.Flee, c.x[lion], c.y[lion], lion, 3);
  }
  if (thirst < 0.6 && hunger < 0.6 && years >= 7) {
    const body = grieving(ctx, i);
    if (body >= 0) return go(Action.Mourn, Reason.Mourn, ctx.bodies.x[body], ctx.bodies.y[body], -1, 8);
  }
  if (thirst > 0.35) {
    const hole = camp >= 0 && ctx.camps.wx[camp] >= 0 ? { x: ctx.camps.wx[camp], y: ctx.camps.wy[camp] } : null;
    const wt = findWater(ctx, i, sense * 1.5) ?? ctx.mem.recall(i, MEM_WATER) ?? hole ?? moistureScent(ctx, i, sense);
    return go(Action.Drink, Reason.Thirsty, wt.x, wt.y);
  }
  if (hunger > 0.4) {
    if (h.carry[i] > 0.02) return go(Action.Graze, Reason.EatPack, c.x[i], c.y[i]);
    if (camp >= 0 && ctx.camps.store[camp] > 0.05) return toCamp < 4 ? go(Action.Graze, Reason.EatStore, cx, cy) : go(Action.Haul, Reason.GoEat, cx, cy);
  }
  if (years < 7) {
    const carer = carerOf(ctx, i) >= 0 ? carerOf(ctx, i) : findNear(ctx, i, 40, j => c.id[j] === h.kin[i * 6]);
    if (carer >= 0) return go(Action.Wander, Reason.Mother, c.x[carer], c.y[carer], -1, 4);
    return go(Action.Wander, Reason.Idle, cx, cy);
  }
  if (years < 15 && hunger < 0.6 && h.carry[i] < CARRY_MAX * 0.6) {
    const teacher = findNear(ctx, i, 25, j => c.species[j] === HUMAN && c.action[j] === Action.Gather && c.age[j] >= 16 * Y);
    if (teacher >= 0) return go(Action.Gather, Reason.Learn, c.tx[teacher] + (c.id[i] % 3) - 1, c.ty[teacher]);
  }
  if (h.carry[i] >= CARRY_MAX * 0.9 && camp >= 0) return go(Action.Haul, Reason.HaulFull, cx, cy);
  if ((h.wood[i] >= WOOD_LOAD * 0.8 || h.poles[i] >= 1) && camp >= 0) return go(Action.Haul, Reason.HaulWood, cx, cy);
  if (years >= 16 && c.gest[i] === 0 && c.energy[i] > 0.6 && (c.sex[i] === 1 || (years <= 45 && !(h.nurseId[i] && ctx.tick < h.nurseUntil[i] && c.resolve(h.nurseSlot[i], h.nurseId[i]) >= 0)))) {
    let mate = partnerOf(ctx, i);
    if (mate >= 0 && c.sex[i] === 1 && !mayConceive(ctx, mate)) mate = -2;
    if (ctx.tick < h.joinUntil[i]) mate = -2;
    if (mate === -1) mate = findNear(ctx, i, 45, j => c.species[j] === HUMAN && c.sex[j] !== c.sex[i] && c.age[j] >= 16 * Y && ctx.tick >= h.joinUntil[j] && (c.sex[i] === 0 || mayConceive(ctx, j)) && partnerOf(ctx, j) < 0 && Math.abs(c.age[j] - c.age[i]) < 15 * Y && !areKin(ctx, i, j));
    if (mate >= 0 && c.gest[mate] === 0 && ctx.rng.next() < 0.12) return go(Action.Mate, Reason.Court, c.x[mate], c.y[mate], mate, 20);
  }
  const hour = ctx.tick % 24, clock = hour / 24, night = hour >= 21 || hour < 5;
  if (hour >= 18 && hour < 21 && toCamp > 9 && camp >= 0 && hunger < 0.65) return go(Action.Haul, ctx.tick < h.joinUntil[i] ? Reason.Arriving : Reason.Evening, cx, cy);
  if (ctx.tick < h.joinUntil[i] && toCamp > 15 && camp >= 0) return go(Action.Haul, Reason.Arriving, cx, cy);
  // night is for sleeping: get back to camp and stay there unless hunger or thirst is serious
  if (night && thirst < 0.6 && hunger < 0.65) return toCamp > 9 && camp >= 0 ? go(Action.Haul, Reason.Night, cx, cy) : go(Action.Rest, Reason.Night, cx, cy, -1, 6);
  // talk: a little during the day, a lot in the evening by the fire (Wiessner 2014)
  if (years >= 7 && c.energy[i] > 0.45 && toCamp < 12) {
    const evening = clock > 0.78 && clock < 0.97, keen = 0.3 + h.traits[i * 5 + Trait.Sociability] / 255;
    if (ctx.rng.next() < (evening ? 0.55 : night ? 0.04 : 0.04) * keen) {
      const friend = findNear(ctx, i, 6, j => c.species[j] === HUMAN && c.age[j] >= 7 * Y && c.action[j] !== Action.Flee && c.action[j] !== Action.Defend);
      if (friend >= 0) return go(Action.Talk, Reason.Talk, c.x[friend], c.y[friend], friend, 5);
    }
  }

  const people = camp >= 0 ? Math.max(1, ctx.camps.residents[camp]) : 1;
  const perHead = camp >= 0 ? ctx.camps.store[camp] / people : 0;
  if (hour >= 11 && hour < 15 && perHead >= 2.5 && hunger < 0.5 && camp >= 0 && years >= 15) {
    return toCamp > 9 ? go(Action.Haul, Reason.Midday, cx, cy) : go(Action.Rest, Reason.Midday, cx, cy, -1, 4);
  }
  if (camp >= 0 && hour >= 6 && hour < 17 && years >= 10 && hunger < 0.55 && perHead >= 1) {
    // fuel before anything that can wait; poles once the fire is safe
    const fuel = ctx.camps.wood[camp], poles = ctx.camps.poles[camp];
    const want = fuel < 3 ? Reason.Firewood : perHead < 2.5 ? -1 : fuel < 12 ? Reason.Firewood : poles < 4 && years >= 15 ? Reason.Poles : -1;
    if (want >= 0) {
      const cell = findWood(ctx.flora, ctx.world, c.x[i], c.y[i], want === Reason.Poles);
      if (cell >= 0) return go(Action.Chop, want as Reason, (cell % ctx.world.w) + 0.5, ((cell / ctx.world.w) | 0) + 0.5, -1, 10);
    }
  }
  if (perHead < 2.5 && hour >= 6 && hour < 18 && years >= 14 && h.carry[i] < CARRY_MAX * 0.5) {
    // a kill within a day's walk gets butchered and carried home before anything else
    const b = nearestBody(ctx, c.x[i], c.y[i], 45, k => ctx.bodies.species[k] === DEER && ctx.bodies.meat[k] > 0.3 && ctx.bodies.age[k] < 120 && canWalkTo(ctx, i, ctx.bodies.x[k], ctx.bodies.y[k]));
    if (b >= 0) { c.bodySlot[i] = b; c.bodyId[i] = ctx.bodies.id[b]; return go(Action.Butcher, Reason.Butcher, ctx.bodies.x[b], ctx.bodies.y[b], -1, 10); }
  }
  if (perHead < 4 || hunger > 0.4) {
    if (years >= 15 && (c.sex[i] === 1 || h.traits[i * 5 + Trait.Curiosity] > 215) && perHead < 2.5) {
      // men hunt in pairs: if another man from camp is already after something, go with him
      const mate = findNear(ctx, i, 35, j => c.species[j] === HUMAN && c.sex[j] === 1 && c.action[j] === Action.Hunt && campOf(ctx, j) === camp);
      if (mate >= 0) {
        const game = c.resolve(c.targetSlot[mate], c.targetId[mate]);
        if (game >= 0 && c.action[game] !== Action.Underground) return go(Action.Hunt, Reason.Pair, c.x[game], c.y[game], game, 10);
      }
      const prey = findNear(ctx, i, sense * 1.6, j => (c.species[j] === DEER || c.species[j] === RABBIT) && c.action[j] !== Action.Underground);
      if (prey >= 0) return go(Action.Hunt, Reason.Hunt, c.x[prey], c.y[prey], prey, 10);
    }
    if (c.sex[i] === 0 && years >= 15 && hunger < 0.6) {
      // women gather in parties: follow whichever woman from camp set out first
      let lead = -1;
      const n = ctx.hash.query(c.x[i], c.y[i], 45, ctx.scratch);
      for (let q = 0; q < n; q++) {
        const j = ctx.scratch[q];
        if (c.alive[j] && c.species[j] === HUMAN && c.sex[j] === 0 && c.age[j] >= 15 * Y && c.action[j] === Action.Gather && campOf(ctx, j) === camp && (lead < 0 || c.id[j] < c.id[lead])) lead = j;
      }
      if (lead >= 0 && lead !== i && c.id[lead] < c.id[i]) {
        const id = c.id[i];
        return go(Action.Gather, Reason.Party, w_clampX(ctx, c.tx[lead] + (id % 5) - 2), w_clampY(ctx, c.ty[lead] + ((id >> 2) % 5) - 2));
      }
    }
    const f = bestForage(ctx, i, sense * (1.5 + curiosity));
    if (f.v > 0.03) return go(Action.Gather, hunger > 0.7 ? Reason.Starving : Reason.Gather, f.x, f.y);
    const a = ctx.rng.next() * Math.PI * 2;
    return go(Action.Wander, Reason.Starving, c.x[i] + Math.cos(a) * 25, c.y[i] + Math.sin(a) * 25, -1, 16);
  }
  if (camp >= 0 && ctx.camps.hut[camp] < 3 && ctx.camps.poles[camp] > 0.2 && years >= 14 && industry > 0.45 && ctx.rng.next() < 0.5) return toCamp < 4 ? go(Action.Build, Reason.Build, cx, cy, -1, 14) : go(Action.Haul, Reason.Build, cx, cy);
  if (ctx.rng.next() < curiosity * 0.6) {
    const a = ctx.rng.next() * Math.PI * 2, r = 6 + curiosity * 22;
    return go(Action.Wander, Reason.Explore, cx + Math.cos(a) * r, cy + Math.sin(a) * r, -1, 18);
  }
  return go(Action.Rest, Reason.Idle, c.x[i], c.y[i]);
}

function kill(ctx: SimContext, i: number, prey: number): void {
  const c = ctx.c, h = ctx.humans, sp = c.species[prey], id = c.id[prey], x = c.x[prey], y = c.y[prey];
  die(ctx, prey, CAUSE_PREDATION); // a deer lies where it fell; the meat still has to be butchered and carried home
  h.skill[i] = Math.min(1, h.skill[i] + 0.02);
  if (sp !== RABBIT) return;
  // a rabbit is picked up whole: about 1 kg of meat, ~1400 kcal, a bit over half of one person's day
  const b = nearestBody(ctx, x, y, 0.5, k => ctx.bodies.who[k] === id);
  if (b < 0) return;
  const meat = RABBIT_FOOD * ctx.bodies.full[b] / RABBIT_BODY;
  if (h.carry[i] + meat > CARRY_MAX) return; // no room in the pack
  h.carry[i] += meat; ctx.bodies.id[b] = 0; ctx.bodies.meat[b] = 0;
}

/** The body of a partner or close relative who died recently and not too far away, or -1. */
function grieving(ctx: SimContext, i: number): number {
  const h = ctx.humans, b = bodyOf(ctx, h.griefSlot[i], h.griefId[i]);
  return b >= 0 && ctx.tick < h.griefUntil[i] && canWalkTo(ctx, i, ctx.bodies.x[b], ctx.bodies.y[b]) ? b : -1;
}
/** No water in the way on a straight walk. */
function canWalkTo(ctx: SimContext, i: number, x: number, y: number): boolean {
  const c = ctx.c, w = ctx.world, steps = Math.ceil(Math.hypot(x - c.x[i], y - c.y[i]));
  for (let s = 1; s < steps; s++) {
    const px = Math.floor(c.x[i] + ((x - c.x[i]) * s) / steps), py = Math.floor(c.y[i] + ((y - c.y[i]) * s) / steps);
    if (w.water[w.idx(px, py)] > 0.5) return false;
  }
  return true;
}
/** Tell the living that someone has died: partner, parents, children and siblings within reach will mourn. */
export function mournFor(ctx: SimContext, dead: number, body: number): void {
  const c = ctx.c, h = ctx.humans, id = c.id[dead];
  for (let j = 0; j < c.high; j++) {
    if (j === dead || !c.alive[j] || c.species[j] !== HUMAN || c.age[j] < 7 * Y) continue;
    const mine = h.kin[dead * 6], theirs = h.kin[j * 6];
    const close = h.partnerId[j] === id || h.kin[j * 6] === id || h.kin[j * 6 + 1] === id || h.kin[dead * 6] === c.id[j] || h.kin[dead * 6 + 1] === c.id[j] || (mine !== 0 && mine === theirs);
    if (!close || Math.abs(c.x[j] - c.x[dead]) + Math.abs(c.y[j] - c.y[dead]) > 140) continue;
    h.griefSlot[j] = body; h.griefId[j] = ctx.bodies.id[body]; h.griefUntil[j] = ctx.tick + 72;
    c.nextDecide[j] = ctx.tick;
  }
}

export function actHuman(ctx: SimContext, i: number): void {
  const c = ctx.c, h = ctx.humans, w = ctx.world, camp = campOf(ctx, i);
  const a = c.action[i] as Action;
  const slot = c.targetSlot[i] >= 0 ? c.resolve(c.targetSlot[i], c.targetId[i]) : -1;
  const d = Math.hypot(c.tx[i] - c.x[i], c.ty[i] - c.y[i]);
  updateStamina(ctx, i, a === Action.Flee || (a === Action.Hunt && slot >= 0));
  switch (a) {
    case Action.Flee:
      move(ctx, i, slot >= 0 ? c.x[slot] : c.tx[i], slot >= 0 ? c.y[slot] : c.ty[i], 1.35, true);
      break;
    case Action.Defend:
      // close up to spear range and hold there, shouting
      if (slot < 0) { c.nextDecide[i] = ctx.tick; c.vx[i] = c.vy[i] = 0; }
      else if (Math.hypot(c.x[slot] - c.x[i], c.y[slot] - c.y[i]) > 3) move(ctx, i, c.x[slot], c.y[slot], 0.9);
      else { c.vx[i] = c.vy[i] = 0; c.heading[i] = Math.atan2(c.y[slot] - c.y[i], c.x[slot] - c.x[i]); c.nextDecide[slot] = Math.min(c.nextDecide[slot], ctx.tick + 1); }
      break;
    case Action.Talk: {
      if (slot < 0) { c.nextDecide[i] = ctx.tick; c.vx[i] = c.vy[i] = 0; break; }
      if (Math.hypot(c.x[slot] - c.x[i], c.y[slot] - c.y[i]) > 1.6) { move(ctx, i, c.x[slot], c.y[slot], 0.5); break; }
      c.vx[i] = c.vy[i] = 0; c.heading[i] = c.x[slot] < c.x[i] ? Math.PI : 0;
      ctx.mem.share(i, slot, 0.8); ctx.mem.share(slot, i, 0.8); // news travels both ways
      break;
    }
    case Action.Drink:
      if (waterNear(ctx, c.x[i], c.y[i], 1.6)) { c.water[i] = Math.min(1, c.water[i] + 0.12); if (c.water[i] >= 1) c.nextDecide[i] = ctx.tick; ctx.mem.remember(i, MEM_WATER, c.x[i], c.y[i], 1); c.vx[i] = c.vy[i] = 0; }
      else travel(ctx, i, c.tx[i], c.ty[i], 0.9);
      break;
    case Action.Graze: {
      c.vx[i] = c.vy[i] = 0;
      const want = Math.min(0.05, 1 - c.energy[i]);
      if (h.carry[i] > 0) { const got = Math.min(want, h.carry[i]); h.carry[i] -= got; c.energy[i] += got; }
      else if (camp >= 0 && ctx.camps.store[camp] > 0 && Math.hypot(ctx.camps.x[camp] - c.x[i], ctx.camps.y[camp] - c.y[i]) < 5) {
        const got = Math.min(want, ctx.camps.store[camp]); ctx.camps.store[camp] -= got; c.energy[i] += got;
        // seeds and pips are dropped around camp
        const x = Math.floor(w.clampX(ctx.camps.x[camp] + ctx.rng.gauss() * 4)), y = Math.floor(w.clampY(ctx.camps.y[camp] + ctx.rng.gauss() * 4)), cell = w.idx(x, y);
        if (w.water[cell] < 0.5) w.midden[cell] = Math.min(1.5, w.midden[cell] + got * 0.5);
      } else c.nextDecide[i] = ctx.tick;
      if (c.energy[i] > 0.97) c.nextDecide[i] = ctx.tick;
      break;
    }
    case Action.Gather: {
      if (d > 0.9) { travel(ctx, i, c.tx[i], c.ty[i], 0.7); break; }
      c.vx[i] = c.vy[i] = 0;
      const cell = cellOf(ctx, i);
      const berries = pick(ctx, cell, Math.min(0.06 * ability(ctx, i), CARRY_MAX - h.carry[i])), tool = gatherBonus(ctx, i);
      h.carry[i] += berries;
      const got = Math.min(w.forage[cell], 0.035 * ability(ctx, i) * tool, CARRY_MAX - h.carry[i]);
      // working next to someone who knows what they are doing is how foraging is learned
      const taught = c.age[i] < 15 * Y && findNear(ctx, i, 4, j => c.species[j] === HUMAN && c.action[j] === Action.Gather && h.skill[j] > h.skill[i] + 0.2) >= 0;
      if (got > 0) { w.forage[cell] -= got; h.carry[i] += got; h.skill[i] = Math.min(1, h.skill[i] + (taught ? 0.0009 : 0.00015)); }
      if ((got < 0.002 && berries < 0.002) || h.carry[i] >= CARRY_MAX * 0.95) c.nextDecide[i] = ctx.tick;
      break;
    }
    case Action.Hunt: {
      if (slot < 0) { c.nextDecide[i] = ctx.tick; break; }
      const dist = Math.hypot(c.x[slot] - c.x[i], c.y[slot] - c.y[i]);
      if (dist > 5) { move(ctx, i, c.x[slot], c.y[slot], 1.1); break; }
      c.vx[i] = c.vy[i] = 0;
      if ((ctx.tick + c.id[i]) % 5 === 0) { // a throw or a shot; most miss (Hadza hunters come home empty most days)
        ctx.stats.attacks++;
        const p = (c.species[slot] === DEER ? 0.035 : 0.07) * (0.5 + h.skill[i]) * ability(ctx, i) * huntBonus(ctx, i);
        if (ctx.rng.next() < p) { ctx.stats.kills++; kill(ctx, i, slot); c.nextDecide[i] = ctx.tick; }
        else c.nextDecide[slot] = ctx.tick;
      }
      break;
    }
    case Action.Haul: {
      if (d > 2) { travel(ctx, i, c.tx[i], c.ty[i], 0.9); break; }
      c.vx[i] = c.vy[i] = 0;
      if (camp >= 0 && h.carry[i] > 0) {
        const keep = c.energy[i] < 0.5 ? Math.min(h.carry[i], 0.5 - c.energy[i]) : 0;
        c.energy[i] += keep; ctx.camps.store[camp] += h.carry[i] - keep; h.carry[i] = 0;
      }
      if (camp >= 0) { ctx.camps.wood[camp] += h.wood[i]; ctx.camps.poles[camp] += h.poles[i]; h.wood[i] = 0; h.poles[i] = 0; }
      c.nextDecide[i] = ctx.tick;
      break;
    }
    case Action.Chop: {
      if (d > 0.9) { travel(ctx, i, c.tx[i], c.ty[i], 0.8); break; }
      c.vx[i] = c.vy[i] = 0;
      if (!chop(ctx, i, w.idx(Math.floor(c.tx[i]), Math.floor(c.ty[i])), h.reason[i] === Reason.Poles)) c.nextDecide[i] = ctx.tick;
      break;
    }
    case Action.Build: {
      c.vx[i] = c.vy[i] = 0;
      if (camp < 0 || ctx.camps.poles[camp] <= 0) { c.nextDecide[i] = ctx.tick; break; }
      const work = 0.0012 * ability(ctx, i);
      ctx.camps.hut[camp] = Math.min(3, ctx.camps.hut[camp] + work); ctx.camps.poles[camp] = Math.max(0, ctx.camps.poles[camp] - work * 4);
      break;
    }
    case Action.Mate: {
      if (slot < 0) { c.nextDecide[i] = ctx.tick; break; }
      const dist = Math.hypot(c.x[slot] - c.x[i], c.y[slot] - c.y[i]);
      if (dist < 1.5) { conceive(ctx, i, slot); c.vx[i] = c.vy[i] = 0; c.action[i] = Action.Rest; c.nextDecide[i] = ctx.tick + 12; }
      else move(ctx, i, c.x[slot], c.y[slot], 0.8);
      break;
    }
    case Action.Butcher: {
      const b = bodyOf(ctx, c.bodySlot[i], c.bodyId[i]);
      if (b < 0 || ctx.bodies.meat[b] <= 0.02 || h.carry[i] >= CARRY_MAX * 0.95) { c.nextDecide[i] = ctx.tick; c.vx[i] = c.vy[i] = 0; break; }
      if (Math.hypot(ctx.bodies.x[b] - c.x[i], ctx.bodies.y[b] - c.y[i]) > 1.3) { move(ctx, i, ctx.bodies.x[b], ctx.bodies.y[b], 0.9); break; }
      c.vx[i] = c.vy[i] = 0;
      const cut = Math.min(ctx.bodies.meat[b], 0.22, CARRY_MAX - h.carry[i]);
      ctx.bodies.meat[b] -= cut; h.carry[i] += cut;
      break;
    }
    case Action.Mourn: {
      const b = bodyOf(ctx, h.griefSlot[i], h.griefId[i]);
      if (b < 0) { c.nextDecide[i] = ctx.tick; c.vx[i] = c.vy[i] = 0; break; }
      if (Math.hypot(ctx.bodies.x[b] - c.x[i], ctx.bodies.y[b] - c.y[i]) > 1.8) { move(ctx, i, ctx.bodies.x[b], ctx.bodies.y[b], 0.6); break; }
      c.vx[i] = c.vy[i] = 0;
      // sit with them; after some hours of company the grave is dug (forager burials are usually same-day: Woodburn 1982)
      if (!ctx.bodies.buried[b] && h.griefUntil[i] - ctx.tick < 62) ctx.bodies.buried[b] = 1;
      if (ctx.bodies.buried[b] && h.griefUntil[i] - ctx.tick < 48) { h.griefUntil[i] = 0; c.nextDecide[i] = ctx.tick; }
      break;
    }
    case Action.Rest:
      c.vx[i] = c.vy[i] = 0;
      if (c.energy[i] > 0.3) c.health[i] = Math.min(1, c.health[i] + 0.0004);
      break;
    default: // Wander
      if (d > 0.8) travel(ctx, i, c.tx[i], c.ty[i], h.reason[i] === Reason.Mother ? 1 : 0.5);
      else { c.vx[i] = c.vy[i] = 0; c.nextDecide[i] = Math.min(c.nextDecide[i], ctx.tick + 2); }
  }
}

/** One tick for one person. */
export function stepHuman(ctx: SimContext, i: number): void {
  const c = ctx.c, h = ctx.humans, years = c.age[i] / Y;
  if (years < 12) {
    let carer = carerOf(ctx, i);
    if (carer < 0 && (h.carerId[i] === 0 || ((ctx.tick + c.id[i]) % 12) === 0)) {
      carer = findCarer(ctx, i);
      h.carerSlot[i] = carer; h.carerId[i] = carer >= 0 ? c.id[carer] : 0;
    }
    if (c.age[i] < WEANED) { // a baby does nothing alone: it is carried and nursed, or it lies where it is
      if (c.age[i] < Y && ctx.rng.next() < INFANT_HAZARD) { die(ctx, i, CAUSE_DISEASE); return; }
      c.vx[i] = 0; c.vy[i] = 0; c.alarmDue[i] = 0; c.targetSlot[i] = -1; c.targetId[i] = 0;
      if (carer >= 0) {
        c.action[i] = Action.Carried; h.reason[i] = Reason.Carried;
        c.x[i] = c.x[carer]; c.y[i] = c.y[carer];
        if ((c.energy[i] < 0.8 || c.water[i] < 0.8) && c.energy[carer] > 0.25) {
          c.energy[i] = Math.min(1, c.energy[i] + 0.006); c.energy[carer] -= 0.004; c.water[i] = Math.min(1, c.water[i] + 0.03);
        }
      } else { c.action[i] = Action.Rest; h.reason[i] = Reason.Helpless; }
      metabolize(ctx, i);
      if (c.alive[i] && c.getFlag(i, FLAG_INFECTED) && ((ctx.tick + c.id[i]) & 3) === 0) diseaseStep(ctx, i);
      return;
    }
    // weaned children are fed from their carer's pack, and drink when the carer drinks
    if (carer >= 0 && Math.abs(c.x[carer] - c.x[i]) + Math.abs(c.y[carer] - c.y[i]) < 9) {
      if (c.energy[i] < 0.6 && h.carry[carer] > 0.01) { const give = Math.min(0.03, h.carry[carer]); h.carry[carer] -= give; c.energy[i] += give; }
      if (c.action[carer] === Action.Drink && c.vx[carer] === 0 && c.vy[carer] === 0) c.water[i] = Math.min(1, c.water[i] + 0.06);
    }
  }
  if (takeAlarm(ctx, i) && c.action[i] !== Action.Flee && c.action[i] !== Action.Defend) {
    // heard a shout: look up now, and if the lion is not in sight yet, head for it or away from it
    if (decideHuman(ctx, i) !== Action.Flee && c.action[i] !== Action.Defend) {
      const grown = c.age[i] >= 15 * Y;
      c.action[i] = grown ? Action.Wander : Action.Flee; c.targetSlot[i] = -1; c.targetId[i] = 0;
      c.tx[i] = c.alarmX[i]; c.ty[i] = c.alarmY[i]; c.nextDecide[i] = ctx.tick + 3;
    }
  } else if (ctx.tick >= c.nextDecide[i]) decideHuman(ctx, i);
  unstick(ctx, i);
  actHuman(ctx, i);
  coldWithoutFire(ctx, i);
  if (((ctx.tick + c.id[i]) & 3) === 0) separate(ctx, i);
  metabolize(ctx, i);
  if (!c.alive[i]) return;
  if (c.getFlag(i, FLAG_INFECTED) && ((ctx.tick + c.id[i]) & 3) === 0) diseaseStep(ctx, i);
  if (c.gest[i] !== 0) stepHumanGestation(ctx, i);
  if (((ctx.tick + c.id[i]) & 63) === 0) ctx.mem.decay(i);
}

/** How good a place is to live: wild food within a day's walk, and fresh water nearby. */
function siteValue(ctx: SimContext, x: number, y: number): number {
  const w = ctx.world;
  let food = 0, water = false;
  for (let dy = -18; dy <= 18; dy += 3) for (let dx = -18; dx <= 18; dx += 3) {
    const px = Math.floor(x + dx), py = Math.floor(y + dy);
    if (!w.inBounds(px, py)) continue;
    const j = w.idx(px, py);
    if (w.water[j] > 0.5) { if (!w.salt[j] && dx * dx + dy * dy < 200) water = true; } else food += w.forage[j];
  }
  return water ? food : food * 0.15;
}

/** Couples share a key, and children under 15 take their living mother's, so a split never divides a household. */
function householdKey(ctx: SimContext, i: number): number {
  const c = ctx.c, h = ctx.humans;
  let who = i;
  if (c.age[i] < 15 * Y && h.kin[i * 6]) {
    for (let j = 0; j < c.high; j++) if (c.alive[j] && c.id[j] === h.kin[i * 6]) { who = j; break; }
  }
  const p = partnerOf(ctx, who);
  return p >= 0 ? Math.min(c.id[who], c.id[p]) : c.id[who];
}

/** Every few days: count who lives where, let exhausted camps move, let big camps split, let empty ones fall down. */
export function campTick(ctx: SimContext): void {
  const c = ctx.c, h = ctx.humans, k = ctx.camps, w = ctx.world;
  k.residents.fill(0);
  for (let i = 0; i < c.high; i++) if (c.alive[i] && c.species[i] === HUMAN) {
    let s = campOf(ctx, i);
    if (s < 0) {
      s = foundCamp(ctx, c.x[i], c.y[i]);
      if (s < 0) continue;
      h.campSlot[i] = s; h.campId[i] = k.id[s];
    }
    k.residents[s]++;
  }
  for (let s = 0; s < MAX_CAMPS; s++) {
    if (!k.id[s]) continue;
    const n = k.residents[s];
    if (n === 0) { // abandoned: shelters rot away
      k.store[s] *= 0.9; k.hut[s] -= 0.02;
      if (k.hut[s] <= 0) k.id[s] = 0;
      continue;
    }
    k.store[s] = Math.min(k.store[s] * 0.995, 40 + 15 * n);
    if (!k.garden[s]) {
      let seeds = 0;
      for (let dy = -6; dy <= 6; dy++) for (let dx = -6; dx <= 6; dx++) { const px = Math.floor(k.x[s]) + dx, py = Math.floor(k.y[s]) + dy; if (w.inBounds(px, py)) seeds += w.midden[w.idx(px, py)]; }
      if (seeds > 25) { k.garden[s] = 1; ctx.events.push(ctx.tick, EventKind.Garden, HUMAN, k.id[s], n, k.x[s], k.y[s], 9); }
    }
    if (ctx.tick - k.settledAt[s] < 720) continue;
    const poor = k.store[s] / n < 1.5, crowded = n > 40;
    if (!poor && !crowded) continue;
    const here = siteValue(ctx, k.x[s], k.y[s]);
    let bx = -1, by = -1, best = -1;
    for (let t = 0; t < 40; t++) {
      const a = ctx.rng.next() * Math.PI * 2, r = ctx.rng.range(40, 150), x = k.x[s] + Math.cos(a) * r, y = k.y[s] + Math.sin(a) * r;
      if (x < 2 || y < 2 || x >= w.w - 2 || y >= w.h - 2 || w.isWater(w.idx(Math.floor(x), Math.floor(y)))) continue;
      const v = siteValue(ctx, x, y);
      if (v > best) { best = v; bx = x; by = y; }
    }
    if (bx < 0) continue;
    if (crowded) {
      // families stay together: people follow their mother, partners follow each other
      const leaving: number[] = [];
      for (let i = 0; i < c.high; i++) if (c.alive[i] && c.species[i] === HUMAN && campOf(ctx, i) === s) {
        const key = householdKey(ctx, i);
        if (Math.imul(key, 2654435761) >>> 31) leaving.push(i);
      }
      if (leaving.length < 5 || leaving.length > n - 5) continue;
      const ns = foundCamp(ctx, bx, by);
      if (ns < 0) continue;
      for (const i of leaving) { h.campSlot[i] = ns; h.campId[i] = k.id[ns]; }
      k.residents[ns] = leaving.length; k.residents[s] -= leaving.length;
      k.store[ns] = k.store[s] / 2; k.store[s] /= 2;
      k.wood[ns] = k.wood[s] / 2; k.wood[s] /= 2; k.poles[ns] = k.poles[s] / 2; k.poles[s] /= 2; k.tools[ns] = k.tools[s]; k.settledAt[s] = ctx.tick;
      ctx.events.push(ctx.tick, EventKind.CampFounded, HUMAN, k.id[ns], leaving.length, bx, by, 9);
    } else if (best > here * 1.6 + 5) {
      // leave the old shelters standing as a ruin, and move
      const ox = k.x[s], oy = k.y[s], oh = k.hut[s];
      k.x[s] = bx; k.y[s] = by; k.hut[s] = 0; k.wood[s] = Math.min(k.wood[s], 3); // only an armful or two comes with them k.garden[s] = 0; k.settledAt[s] = ctx.tick; findWaterhole(ctx, s);
      let free = 0; for (let q = 0; q < MAX_CAMPS; q++) if (!k.id[q]) free++;
      if (oh > 0.3 && free > 20) { const ruin = foundCamp(ctx, ox, oy); if (ruin >= 0) k.hut[ruin] = oh; }
      for (let i = 0; i < c.high; i++) if (c.alive[i] && c.species[i] === HUMAN && campOf(ctx, i) === s) c.nextDecide[i] = ctx.tick;
      ctx.events.push(ctx.tick, EventKind.CampMoved, HUMAN, k.id[s], n, bx, by, 8);
    }
  }
}

const w_clampX = (ctx: SimContext, x: number) => ctx.world.clampX(x), w_clampY = (ctx: SimContext, y: number) => ctx.world.clampY(y);

/**
 * Bands are not closed. When someone at a camp is grown, single and has nobody unrelated they could marry, a young
 * adult from another band may walk in. Occasional, at most one a year to a camp, and never to a band that has died out.
 * Checked every ten days.
 */
export function newcomerTick(ctx: SimContext): void {
  const c = ctx.c, h = ctx.humans, k = ctx.camps, w = ctx.world;
  if (ctx.pop[HUMAN] < 1) return;
  for (let s = 0; s < MAX_CAMPS; s++) {
    if (!k.id[s] || ctx.tick < k.joinAt[s]) continue;
    let need = -1;
    for (let i = 0; i < c.high && need < 0; i++) {
      if (!c.alive[i] || c.species[i] !== HUMAN || campOf(ctx, i) !== s || partnerOf(ctx, i) >= 0) continue;
      const y = c.age[i] / Y;
      if (y < 17 || y > (c.sex[i] === 0 ? 38 : 50)) continue;
      let someone = false;
      for (let j = 0; j < c.high && !someone; j++) {
        if (j === i || !c.alive[j] || c.species[j] !== HUMAN || c.sex[j] === c.sex[i] || partnerOf(ctx, j) >= 0) continue;
        const jy = c.age[j] / Y;
        if (jy >= 15 && jy <= (c.sex[j] === 0 ? 45 : 60) && Math.abs(jy - y) < 15 && !areKin(ctx, i, j)) someone = true;
      }
      if (!someone) need = i;
    }
    if (need < 0 || ctx.rng.next() > 0.12) continue;
    let ex = -1, ey = -1, best = Infinity;
    for (let tries = 0; tries < 120; tries++) {
      const side = ctx.rng.int(4), t = ctx.rng.next(), inset = 3 + ctx.rng.next() * 10;
      const x = side === 0 ? inset : side === 1 ? w.w - 1 - inset : t * (w.w - 1), y = side === 2 ? inset : side === 3 ? w.h - 1 - inset : t * (w.h - 1);
      const cell = w.idx(Math.floor(x), Math.floor(y));
      if (w.water[cell] > 0.5 || w.freshDist[cell] === 65535) continue;
      const d = (x - k.x[s]) ** 2 + (y - k.y[s]) ** 2; // they come by the shortest way
      if (d < best) { best = d; ex = x; ey = y; }
    }
    if (ex < 0) continue;
    const sex = c.sex[need] === 0 ? 1 : 0, age = Math.max(16, Math.min(c.age[need] / Y + ctx.rng.range(-4, 4), 25 + (c.age[need] / Y > 30 ? 10 : 0)));
    const i = spawnHuman(ctx, ex, ey, age * Y, sex, s);
    if (i < 0) continue;
    h.carry[i] = CARRY_MAX * 0.8;
    h.joinUntil[i] = ctx.tick + 24 * (10 + ctx.rng.int(21)); // a guest for ten to thirty days first
    k.joinAt[s] = ctx.tick + 120 * 24;
    ctx.events.push(ctx.tick, EventKind.Newcomer, HUMAN, c.id[i], sex, ex, ey, 9);
  }
}
