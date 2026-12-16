/** Light, weather and salt water: the parts of the world that push back. */
import { World } from './world';
import { valueNoise2D } from './noise';

/** How well each species sees in the dark, relative to daylight (rabbit, deer, lion, fox, human). Cats hunt by night; people are nearly blind. */
const NIGHT_VISION = [0.7, 0.8, 1, 0.9, 0.25];
/** A lunar month of 29.5 days is about 10 days of our 120-day year. */
const MOON_DAYS = 10;

/** Share of daylight sight available to a species at this hour, including moonlight. Tick 0 is midnight at new moon. */
export function vision(species: number, tick: number): number {
  const clock = (tick % 24) / 24;
  const day = Math.max(0, Math.min(1, (0.5 - Math.abs(clock - 0.53) - 0.11) / 0.1)); // 1 by day, 0 by night, short twilights
  const moon = 0.5 - 0.5 * Math.cos((2 * Math.PI * tick) / (24 * MOON_DAYS));
  const night = NIGHT_VISION[species] + (1 - NIGHT_VISION[species]) * 0.35 * moon;
  return night + (1 - night) * day;
}
export function isDark(tick: number): boolean {
  const clock = (tick % 24) / 24;
  return clock < 0.2 || clock > 0.88;
}

/** How wet the land is, 0 (drought) to 1 (lush). Spells last weeks, and some whole years are dry. Depends only on seed and time. */
export function wetness(seed: number, tick: number): number {
  const day = tick / 24;
  const spell = valueNoise2D(seed + 911, day / 16, 0.5), year = valueNoise2D(seed + 1877, day / 120, 7.5);
  return Math.max(0, Math.min(1, ((spell * 0.65 + year * 0.35) - 0.5) * 2.3 + 0.55));
}

/**
 * Salt water is the sea: water at or below sea level that is connected to the edge of the map.
 * Rivers reach the sea too, but they lie above sea level, so they stay fresh.
 */
export function markSalt(w: World, seaLevel: number): void {
  w.salt.fill(0);
  const q: number[] = [], sea = (i: number) => w.water[i] > 0.5 && w.elevation[i] <= seaLevel;
  const add = (i: number) => { if (!w.salt[i] && sea(i)) { w.salt[i] = 1; q.push(i); } };
  for (let x = 0; x < w.w; x++) { add(x); add((w.h - 1) * w.w + x); }
  for (let y = 0; y < w.h; y++) { add(y * w.w); add(y * w.w + w.w - 1); }
  for (let k = 0; k < q.length; k++) {
    const i = q[k], x = i % w.w, y = (i / w.w) | 0;
    if (x > 0) add(i - 1);
    if (x < w.w - 1) add(i + 1);
    if (y > 0) add(i - w.w);
    if (y < w.h - 1) add(i + w.w);
  }
  markFresh(w);
}
/** How far it is, on foot, from every cell to water an animal can drink. */
function markFresh(w: World): void {
  const d = w.freshDist, q = new Int32Array(w.w * w.h);
  d.fill(65535);
  let head = 0, tail = 0;
  for (let i = 0; i < d.length; i++) if (w.water[i] > 0.5 && !w.salt[i]) { d[i] = 0; q[tail++] = i; }
  while (head < tail) {
    const i = q[head++], x = i % w.w, y = (i / w.w) | 0, nd = d[i] + 1;
    const add = (j: number) => { if (d[j] === 65535 && w.water[j] <= 0.5) { d[j] = nd; q[tail++] = j; } };
    if (x > 0) add(i - 1);
    if (x < w.w - 1) add(i + 1);
    if (y > 0) add(i - w.w);
    if (y < w.h - 1) add(i + w.w);
  }
}
/** Sea level of generated terrain: the same elevation quantile the terrain generator floods to. */
export function seaLevelOf(w: World): number {
  const sorted = Float32Array.from(w.elevation).sort();
  return sorted[Math.floor(sorted.length * 0.24)];
}
