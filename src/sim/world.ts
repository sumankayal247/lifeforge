export class World {
  readonly w: number; readonly h: number;
  elevation: Float32Array; moisture: Float32Array; temperature: Float32Array; fertility: Float32Array;
  plant: Float32Array; nutrients: Float32Array; water: Float32Array;
  /** kill-site scent, decays; creatures avoid it (landscape of fear) */
  danger: Float32Array;
  /** trampling; paths emerge */
  wear: Float32Array;
  /** long-term soil quality; fertility falls below it when overgrazed and recovers slowly */
  soil: Float32Array;
  /** fresh meat energy lying on a cell; decays fast, scavengeable */
  carcass: Float32Array;
  /** wild food people can eat, its long-term ceiling, and seeds dropped around camps */
  forage: Float32Array; forageCap: Float32Array; midden: Float32Array;
  /** 1 where the water is sea water; derived from elevation and water, not stored in saves */
  salt: Uint8Array;
  /** walking distance in cells to the nearest fresh water, 65535 if unknown or unreachable; derived, not stored */
  freshDist: Uint16Array;
  constructor(w: number, h: number) {
    this.w = w; this.h = h; const n = w * h;
    this.elevation = new Float32Array(n); this.moisture = new Float32Array(n); this.temperature = new Float32Array(n);
    this.fertility = new Float32Array(n); this.plant = new Float32Array(n); this.nutrients = new Float32Array(n);
    this.water = new Float32Array(n); this.danger = new Float32Array(n); this.wear = new Float32Array(n); this.soil = new Float32Array(n); this.carcass = new Float32Array(n); this.forage = new Float32Array(n); this.forageCap = new Float32Array(n); this.midden = new Float32Array(n); this.salt = new Uint8Array(n); this.freshDist = new Uint16Array(n).fill(65535);
  }
  idx(x: number, y: number): number { return y * this.w + x; }
  inBounds(x: number, y: number): boolean { return x >= 0 && y >= 0 && x < this.w && y < this.h; }
  /** water > 0.5 is open water (sea, lake, river) */
  isWater(i: number): boolean { return this.water[i] > 0.5; }
  clampX(x: number): number { return x < 0 ? 0 : x > this.w - 0.001 ? this.w - 0.001 : x; }
  clampY(y: number): number { return y < 0 ? 0 : y > this.h - 0.001 ? this.h - 0.001 : y; }
}
