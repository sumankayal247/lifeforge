/** Trees and shrubs: individual plants that sprout, grow, fruit, seed, get browsed and die. At most one per cell. */
import { SimContext } from './context';
import { World } from './world';
import { Rng } from './rng';
import { fbm } from './noise';
import { TICKS_PER_YEAR as Y, growthSeason, seasonPhase } from './plants';
import { wetness } from './environment';
import { RABBIT, DEER } from './species';

export const SHRUB = 0, PINE = 1, OAK = 2;
/** years to full size, lifespan in years, and how much neighbouring canopy a seedling tolerates (pines need light, oaks take part shade) */
const KINDS = [
  { grow: 2.5, life: 35, shade: 6, seed: 0.1 },
  { grow: 7, life: 160, shade: 3, seed: 0.06 },
  { grow: 11, life: 260, shade: 6, seed: 0.05 },
];
const MAX = 16000;
/** a plant this big or bigger counts as cover for the cells around it */
const COVER_SIZE = 0.35;

export class Flora {
  id = new Uint32Array(MAX); kind = new Uint8Array(MAX); dead = new Uint8Array(MAX);
  cell = new Int32Array(MAX); age = new Uint32Array(MAX);
  size = new Float32Array(MAX); fruit = new Float32Array(MAX);
  free = new Int32Array(MAX);
  /** firewood lying under a living tree, or left in a dead one, in days of campfire */ wood = new Float32Array(MAX);
  /** which disease the plant has (0 none) and for how many visits */ sick = new Uint8Array(MAX); sickFor = new Uint16Array(MAX);
  /** [0] next id, [1] high-water slot, [2] free count */ meta = new Uint32Array([1, 0, 0]);
  /** derived: slot + 1 of the plant in each cell, and how many cover-sized plants touch each cell */
  at: Int32Array; cover: Uint8Array;
  constructor(cells: number) { this.at = new Int32Array(cells); this.cover = new Uint8Array(cells); }
}
export const FLORA_FIELDS = ['id', 'kind', 'dead', 'cell', 'age', 'size', 'fruit', 'free', 'meta'] as const;
export const FLORA_FIELDS_V14 = ['sick', 'sickFor'] as const;
export const FLORA_FIELDS_V15 = ['wood'] as const;

export const BEETLE = 1, WILT = 2, ROT = 3;
/** One visit is four days. `lasts` is visits from infection to death; `reach` in cells of 20 m; `spread` is the chance per try, three tries a visit. */
const DISEASES = [
  { hosts: [] as number[], lasts: 0, reach: 0, spread: 0, arrives: 0, minSize: 0 },
  // bark beetles: fly a hundred metres or more and kill within weeks to months; outbreaks ride on drought (Wermelinger 2004)
  { hosts: [PINE], lasts: 15, reach: 6, spread: 0.22, arrives: 0.00002, minSize: 0.6 },
  // oak wilt: moves through root grafts between oaks 15-30 m apart and kills in weeks to a year or so (Juzwik et al. 2008)
  { hosts: [OAK], lasts: 28, reach: 1.5, spread: 0.035, arrives: 0.00001, minSize: 0.35 },
  // Armillaria root rot: creeps about a metre a year and takes years to kill (Shaw & Kile 1991)
  { hosts: [PINE, OAK], lasts: 150, reach: 1.5, spread: 0.0025, arrives: 0.000012, minSize: 0.5 },
];
function killTree(f: Flora, w: World, s: number): void {
  if (f.dead[s]) return;
  if (gives(f, s)) shadeCells(f, w, f.cell[s], -1);
  f.dead[s] = 1; f.age[s] = 0; f.fruit[s] = 0; f.sick[s] = 0; f.sickFor[s] = 0; f.wood[s] += f.size[s] * 6;
}
/** Cut a tree down and take it away whole: no stump, and its nutrients leave with it. */
export function fell(f: Flora, w: World, s: number): void {
  remove(f, w, s); w.nutrients[f.cell[s]] -= 0.1;
}
/** One four-day visit of disease to one living plant: catch something new, or worsen and pass it on. */
export function diseaseVisit(f: Flora, w: World, s: number, wet: number, phase: number, rng: Rng): void {
  const dry = wet < 0.3;
  if (!f.sick[s]) {
    for (let d = BEETLE; d <= ROT; d++) {
      const D = DISEASES[d];
      if (D.hosts.includes(f.kind[s]) && f.size[s] >= D.minSize && rng.next() < D.arrives * (dry ? (d === WILT ? 1 : 12) : 1)) { f.sick[s] = d; f.sickFor[s] = 0; return; }
    }
    return;
  }
  const d = f.sick[s], D = DISEASES[d];
  if (++f.sickFor[s] >= D.lasts) { killTree(f, w, s); return; }
  if (d === BEETLE && (phase < 0.2 || phase > 0.8)) return; // too cold to fly
  // a watered pine drowns beetles in resin; a thirsty one cannot
  const p = D.spread * (d === BEETLE && !dry ? 0.15 : 1), x = f.cell[s] % w.w, y = (f.cell[s] / w.w) | 0;
  for (let n = 0; n < 3; n++) {
    if (rng.next() >= p) continue;
    const tx = x + Math.round((rng.next() * 2 - 1) * D.reach), ty = y + Math.round((rng.next() * 2 - 1) * D.reach);
    if (!w.inBounds(tx, ty)) continue;
    const t = f.at[w.idx(tx, ty)] - 1;
    if (t < 0 || f.dead[t] || f.sick[t] || !D.hosts.includes(f.kind[t]) || f.size[t] < D.minSize) continue;
    f.sick[t] = d; f.sickFor[t] = 0;
  }
}

function shadeCells(f: Flora, w: World, cell: number, d: number): void {
  const x = cell % w.w, y = (cell / w.w) | 0;
  for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (w.inBounds(x + dx, y + dy)) f.cover[w.idx(x + dx, y + dy)] += d;
}
const gives = (f: Flora, s: number) => !f.dead[s] && f.size[s] >= COVER_SIZE;
/** Change a plant's size, keeping the cover grid exact. */
function resize(f: Flora, w: World, s: number, size: number): void {
  const before = gives(f, s); f.size[s] = size; const after = gives(f, s);
  if (before !== after) shadeCells(f, w, f.cell[s], after ? 1 : -1);
}
/** Put a plant in a cell. Returns its slot, or -1 if the cell is water, taken, or there is no room. */
export function plantAt(f: Flora, w: World, kind: number, x: number, y: number, size: number): number {
  if (!w.inBounds(x, y)) return -1;
  const cell = w.idx(x, y);
  if (w.water[cell] > 0.5 || f.at[cell]) return -1;
  let s: number;
  if (f.meta[2] > 0) s = f.free[--f.meta[2]];
  else if (f.meta[1] < MAX) s = f.meta[1]++;
  else return -1;
  f.id[s] = f.meta[0]++; f.kind[s] = kind; f.dead[s] = 0; f.cell[s] = cell; f.age[s] = 0; f.fruit[s] = 0; f.size[s] = 0; f.sick[s] = 0; f.sickFor[s] = 0; f.wood[s] = 0;
  f.at[cell] = s + 1;
  resize(f, w, s, size);
  return s;
}
function remove(f: Flora, w: World, s: number): void {
  resize(f, w, s, 0);
  w.nutrients[f.cell[s]] += 0.1;
  f.at[f.cell[s]] = 0; f.id[s] = 0; f.dead[s] = 0; f.fruit[s] = 0; f.sick[s] = 0; f.sickFor[s] = 0; f.wood[s] = 0; f.free[f.meta[2]++] = s;
}
/** Rebuild the per-cell index and cover grid from the plants themselves (after loading a save). */
export function reindex(f: Flora, w: World): void {
  f.at.fill(0); f.cover.fill(0);
  for (let s = 0; s < f.meta[1]; s++) if (f.id[s]) { f.at[f.cell[s]] = s + 1; if (gives(f, s)) shadeCells(f, w, f.cell[s], 1); }
}

/** Woods for a new (or older, treeless) world: patchy, with mixed ages so they do not all mature and die together. */
export function initFlora(f: Flora, w: World, seed: number): void {
  const rng = new Rng(seed).fork(606);
  for (let y = 0; y < w.h; y++) for (let x = 0; x < w.w; x++) {
    const cell = w.idx(x, y);
    if (w.water[cell] > 0.5 || w.soil[cell] < 0.08) continue;
    const wood = fbm(seed + 3131, x * 0.035, y * 0.035, 3), wet = w.moisture[cell], high = w.elevation[cell];
    const trees = Math.max(0, wood - 0.45) * 1.7 * (0.4 + wet);
    const roll = rng.next();
    if (roll < trees) plantAt(f, w, high > 0.58 || wet < 0.45 ? PINE : OAK, x, y, 0.15 + rng.next() * 0.85);
    else if (roll < trees + 0.035 + 0.05 * wet) plantAt(f, w, SHRUB, x, y, 0.2 + rng.next() * 0.8);
    else continue;
    const s = f.at[cell] - 1; if (s >= 0) f.age[s] = Math.floor(rng.next() * KINDS[f.kind[s]].life * 0.6 * Y);
  }
}

/** Oaks crop heavily only every few years, and all of them in the same year (masting). */
export function mastYear(seed: number, year: number): boolean {
  return new Rng(seed * 31 + year * 7 + 5).next() < 0.28;
}

/** One day in the life of the woods. Each plant is visited every fourth day. */
export function floraTick(ctx: SimContext): void {
  const f = ctx.flora, w = ctx.world, day = Math.floor(ctx.tick / 24), dt = 4 * 24;
  const rng = new Rng(ctx.seed * 7919 + day), sickRng = new Rng(ctx.seed * 104729 + day);
  const season = growthSeason(ctx.tick), wet = wetness(ctx.seed, ctx.tick), phase = seasonPhase(ctx.tick), mast = mastYear(ctx.seed, Math.floor(ctx.tick / Y));
  const high = f.meta[1];
  for (let s = day & 3; s < high; s += 4) {
    if (!f.id[s]) continue;
    const k = KINDS[f.kind[s]], cell = f.cell[s];
    f.age[s] += dt;
    if (f.dead[s]) { if (f.age[s] > 0.8 * Y || w.water[cell] > 0.5) remove(f, w, s); continue; }
    const size = f.size[s], soil = 0.35 + w.fertility[cell];
    if (size < 1) resize(f, w, s, Math.min(1, size + (dt / (k.grow * Y)) * season * (0.3 + 1.1 * wet) * soil * 1.6));
    // fruit ripens from midsummer, falls or is eaten by winter
    if (f.kind[s] !== PINE && size > 0.55 && phase > 0.45 && phase < 0.82) f.fruit[s] = Math.min(1, f.fruit[s] + 0.14 * (f.kind[s] === OAK && !mast ? 0.12 : 1));
    else f.fruit[s] *= 0.55;
    // death: old age, or a small plant losing to drought
    if (f.age[s] > k.life * Y * (0.8 + 0.4 * rng.next()) || (size < 0.2 && wet < 0.15 && rng.next() < 0.08)) {
      if (size < COVER_SIZE) remove(f, w, s); else { resize(f, w, s, size); killTree(f, w, s); }
      continue;
    }
    if (f.kind[s] !== SHRUB && size > 0.45) f.wood[s] = Math.min(2 * size, f.wood[s] + 0.03 * size); // grown trees shed branches
    if (f.kind[s] !== SHRUB) { diseaseVisit(f, w, s, wet, phase, sickRng); if (f.dead[s]) continue; }
    // seed: nearly all lands close by, a little is carried off by birds and animals
    if (size > 0.6 && rng.next() < k.seed * (0.4 + wet)) {
      const far = rng.next() < 0.08, r = far ? 8 + rng.next() * 25 : 1 + rng.next() * 2.2, a = rng.next() * Math.PI * 2;
      const x = Math.floor((cell % w.w) + 0.5 + Math.cos(a) * r), y = Math.floor(((cell / w.w) | 0) + 0.5 + Math.sin(a) * r);
      if (w.inBounds(x, y)) { const t = w.idx(x, y); if (w.soil[t] > 0.05 && f.cover[t] <= k.shade) plantAt(f, w, f.kind[s], x, y, 0.03); }
    }
  }
}

/** How tall a plant can be and still be eaten: deer reach about 1.8 m, rabbits about half a metre. */
const REACH = [0.12, 0.5, 0, 0, 0];
/** A herbivore feeding in this cell takes a bite out of any young plant there. Returns the food gained. */
export function browse(ctx: SimContext, species: number, cell: number): number {
  if (species !== DEER && species !== RABBIT) return 0;
  const f = ctx.flora, s = f.at[cell] - 1;
  if (s < 0 || f.dead[s] || f.size[s] > REACH[species]) return 0;
  const left = f.size[s] - 0.012;
  if (left <= 0.01) remove(f, ctx.world, s); else resize(f, ctx.world, s, left);
  return species === DEER ? 0.02 : 0.012;
}

/** Take ripe fruit from the plant in this cell, up to `want`. */
export function pick(ctx: SimContext, cell: number, want: number): number {
  const f = ctx.flora, s = f.at[cell] - 1;
  if (s < 0 || f.dead[s] || f.fruit[s] <= 0.02) return 0;
  const got = Math.min(f.fruit[s], want); f.fruit[s] -= got; return got;
}
