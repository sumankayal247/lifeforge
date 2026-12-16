import { World } from './world';

export const TICKS_PER_DAY = 24;
export const DAYS_PER_YEAR = 120;
export const TICKS_PER_YEAR = TICKS_PER_DAY * DAYS_PER_YEAR;
/** Plants (and the rest of the slow fields) update every PLANT_STRIDE ticks with dt = PLANT_STRIDE. */
export const PLANT_STRIDE = 8;

export function seasonPhase(tick: number): number { return (tick % TICKS_PER_YEAR) / TICKS_PER_YEAR; }
/** 0 at winter (phase 0), 1 at midsummer (phase 0.5). */
export function growthSeason(tick: number): number { return 0.15 + 0.85 * (0.5 - 0.5 * Math.cos(2 * Math.PI * seasonPhase(tick))); }
export function temperatureAt(world: World, i: number, tick: number): number {
  return world.temperature[i] + 0.22 * (0.5 - 0.5 * Math.cos(2 * Math.PI * seasonPhase(tick))) - 0.11;
}
/** 0..1, wetter in spring and autumn */
export function rainfall(tick: number): number { return 0.5 + 0.5 * Math.sin(4 * Math.PI * seasonPhase(tick) + 0.8); }

const GROWTH = 0.03;         // per tick logistic rate at full season
const SPREAD = 0.0006;       // fraction of biomass diffusing to neighbours per tick
const SENESCE = 0.00012;     // fraction of biomass that dies back to nutrients per tick
const SEED = 0.002;          // minimum biomass that regrows from seed bank
const FERT_RECOVER = 0.00004; // soil recovery per tick (slow: environmental memory)
const GRAZE_STRESS = 0.12;   // biomass below this when grazed counts as overgrazing
const GRAZE_DAMAGE = 0.9;    // fertility loss per unit of biomass removed under stress (scaled)

/** Capacity of a cell for plant biomass. */
export function capacity(world: World, i: number): number { return 1.8 * world.fertility[i] * (0.4 + 0.6 * world.moisture[i]); }

/** One slow-field step. Conserves plant + nutrients exactly (growth moves nutrients into plants, senescence moves back). */
export function growPlants(world: World, tick: number, dt: number = PLANT_STRIDE, wet = 0.6): void {
  const { w, h, plant, nutrients, fertility, soil } = world;
  const season = growthSeason(tick) * (0.15 + 1.4 * wet); // rain decides how much grass there is
  const n = w * h;
  for (let i = 0; i < n; i++) {
    if (world.water[i] > 0.5) { plant[i] = 0; continue; }
    // soil memory: slow recovery toward its long-term quality
    if (fertility[i] < soil[i]) fertility[i] = Math.min(soil[i], fertility[i] + FERT_RECOVER * dt); // before the bare-ground check: desert has to be able to heal
    const K = capacity(world, i);
    if (K <= 0.0001) continue;
    const p = plant[i];
    const temp = temperatureAt(world, i, tick);
    const tf = Math.max(0, 1 - Math.abs(temp - 0.6) * 1.6);
    let g = GROWTH * dt * season * tf * (p + SEED * K) * (1 - p / K);
    if (g < 0) g = 0;
    if (g > nutrients[i]) g = nutrients[i];
    plant[i] = p + g; nutrients[i] -= g;
    const dead = plant[i] * SENESCE * dt;
    plant[i] -= dead; nutrients[i] += dead;
  }
  // diffusion of biomass (mass-conserving, 4-neighbour)
  const k = SPREAD * dt * 0.25;
  const delta = new Float32Array(n);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x; if (world.water[i] > 0.5) continue;
    const p = plant[i]; if (p <= 0) continue;
    if (x + 1 < w && world.water[i + 1] < 0.5) { const f = (p - plant[i + 1]) * k; delta[i] -= f; delta[i + 1] += f; }
    if (y + 1 < h && world.water[i + w] < 0.5) { const f = (p - plant[i + w]) * k; delta[i] -= f; delta[i + w] += f; }
  }
  for (let i = 0; i < n; i++) { const v = plant[i] + delta[i]; plant[i] = v < 0 ? 0 : v; }
}

/** Remove up to `amount` biomass from cell i; returns what was actually removed. Overgrazing damages fertility. */
export function graze(world: World, i: number, amount: number): number {
  const p = world.plant[i];
  const removed = Math.max(0, Math.min(amount, p));
  if (removed <= 0) return 0;
  world.plant[i] = p - removed;
  if (world.plant[i] < GRAZE_STRESS * Math.max(0.05, capacity(world, i) + 0.2)) {
    world.fertility[i] = Math.max(0, world.fertility[i] - removed * GRAZE_DAMAGE * 0.05);
  }
  return removed;
}

/** Slow external input (rock weathering and rain-borne minerals), balances nutrients that leave via metabolism. */
export function weather(world: World, tick: number, dt: number = PLANT_STRIDE): void {
  const r = 0.00002 * dt * (0.5 + rainfall(tick));
  for (let i = 0; i < world.w * world.h; i++) if (world.water[i] < 0.5) world.nutrients[i] += world.soil[i] * r;
}

/** Decay of scent and trampling fields. */
export function decayFields(world: World, dt: number): void {
  const dk = Math.exp(-dt / 600), wk = Math.exp(-dt / 4000);
  const ck = Math.exp(-dt / 240);
  for (let i = 0; i < world.w * world.h; i++) { world.danger[i] *= dk; world.wear[i] *= wk; world.carcass[i] *= ck; }
}
