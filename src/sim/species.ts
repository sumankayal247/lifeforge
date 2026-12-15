import { TICKS_PER_YEAR as Y } from './plants';

export const RABBIT = 0, DEER = 1, LION = 2, FOX = 3;
export type SpeciesId = 0 | 1 | 2 | 3;

export interface SpeciesDef {
  name: string;
  diet: 'herbivore' | 'carnivore';
  /** cells per tick at full gene speed 0.5 (gene scales 0.7..1.3) */
  baseSpeed: number;
  /** perception radius in cells (gene scales 0.7..1.3) */
  baseSense: number;
  /** ticks */ maxAge: number; adultAge: number; gestation: number;
  litter: [number, number];
  /** body mass in nutrient units returned to soil on death */ mass: number;
  /** energy drained per tick at metabolism gene 0.5 */ burn: number;
  /** plant biomass eaten per tick while grazing (herbivores) */ bite: number;
  /** energy gained per unit of plant biomass eaten */ food: number;
  /** water gained per unit of forage eaten (moisture in green plants; rabbits get most water this way) */ forageWater: number;
  flees: SpeciesId[]; hunts: SpeciesId[];
  /** conception window as a fraction of the year (0 = midwinter, 0.5 = midsummer); if start > end it wraps over the new year; null = breeds all year */ breeding: [number, number] | null;
  /** energy per tick from small foods that are not simulated (rodents, insects, fruit); omnivores only */ smallFood: number;
  geneCount: number;
  color: string; size: number;
}

export const GENE_COUNT = 12;
export function inBreedingWindow(win: [number, number] | null, phase: number): boolean { return !win || (win[0] <= win[1] ? phase >= win[0] && phase <= win[1] : phase >= win[0] || phase <= win[1]); }

export const SPECIES: SpeciesDef[] = [
  // Real facts: wild rabbits mature at ~4-6 months, gestate ~31 days (0.085 y), litters of 3-6, live 1-3 y in the wild (up to ~9 in captivity).
  { name: 'Rabbit', diet: 'herbivore', baseSpeed: 1.3, baseSense: 6, maxAge: 6 * Y, adultAge: 0.4 * Y, gestation: 0.085 * Y,
    litter: [3, 6], mass: 0.05, burn: 0.012, bite: 0.0035, food: 12, forageWater: 6, flees: [LION, FOX], hunts: [], breeding: [0.15, 0.85], smallFood: 0, geneCount: GENE_COUNT, color: '#d9c6a5', size: 0.55 },
// Deer: breed at ~1.5 y, gestate ~200 days (0.55 y), usually 1 fawn (twins in good condition), live 10-15 y.
  { name: 'Deer', diet: 'herbivore', baseSpeed: 1.8, baseSense: 9, maxAge: 13 * Y, adultAge: 1.5 * Y, gestation: 0.55 * Y,
    litter: [1, 2], mass: 0.3, burn: 0.0085, bite: 0.007, food: 12, forageWater: 2.5, flees: [LION], hunts: [], breeding: [0.55, 0.75], smallFood: 0, geneCount: GENE_COUNT, color: '#a8744a', size: 0.9 },
// Lion: females breed from ~3-4 y, gestate ~110 days (0.3 y), litters of 2-4, a new litter only every ~2 y; live 10-15 y; hunt medium and large prey, rarely small.
  { name: 'Lion', diet: 'carnivore', baseSpeed: 2.4, baseSense: 12, maxAge: 15 * Y, adultAge: 3 * Y, gestation: 0.3 * Y,
    litter: [2, 4], mass: 0.5, burn: 0.003, bite: 0, food: 0, forageWater: 0, flees: [], hunts: [RABBIT, DEER], breeding: null, smallFood: 0, geneCount: GENE_COUNT, color: '#e0b04a', size: 1.2 },
  // Red fox: pairs mate Dec-Feb (about 2-3 months, window wraps over midwinter); small food (rodents, insects, fruit) is roughly a third of the diet. Matures at ~10 months, gestates ~52 days (0.14 y), 4-6 kits, lives 3-6 y in the wild; hunts rabbits and rodents, avoids lions.
  { name: 'Fox', diet: 'carnivore', baseSpeed: 1.9, baseSense: 10, maxAge: 8 * Y, adultAge: 0.8 * Y, gestation: 0.14 * Y,
    litter: [3, 5], mass: 0.12, burn: 0.0035, bite: 0, food: 0, forageWater: 0, flees: [LION], hunts: [RABBIT], breeding: [0.95, 0.2], smallFood: 0.0009, geneCount: GENE_COUNT, color: '#c8602a', size: 0.7 },
];
