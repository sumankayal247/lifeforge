import { hashSeed } from './rng';
function lattice(seed: number, ix: number, iy: number): number {
  let h = (hashSeed(seed) ^ Math.imul(ix, 374761393) ^ Math.imul(iy, 668265263)) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177); h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}
const smooth = (t: number) => t * t * (3 - 2 * t);
export function valueNoise2D(seed: number, x: number, y: number): number {
  const x0 = Math.floor(x), y0 = Math.floor(y), fx = smooth(x - x0), fy = smooth(y - y0);
  const a = lattice(seed, x0, y0), b = lattice(seed, x0 + 1, y0), c = lattice(seed, x0, y0 + 1), d = lattice(seed, x0 + 1, y0 + 1);
  return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
}
export function fbm(seed: number, x: number, y: number, octaves: number): number {
  let amp = 0.5, f = 1, sum = 0, norm = 0;
  for (let o = 0; o < octaves; o++) { sum += amp * valueNoise2D(seed + o * 101, x * f, y * f); norm += amp; amp *= 0.5; f *= 2; }
  return sum / norm;
}
