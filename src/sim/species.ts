import { TICKS_PER_YEAR as Y } from './plants';

export const RABBIT = 0, DEER = 1, LION = 2;
export type SpeciesId = 0 | 1 | 2;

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
  flees: SpeciesId[]; hunts: SpeciesId[];
  geneCount: number;
  color: string; size: number;
}

export const GENE_COUNT = 12;

export const SPECIES: SpeciesDef[] = [
  { name: 'Rabbit', diet: 'herbivore', baseSpeed: 0.16, baseSense: 6, maxAge: 4 * Y, adultAge: 0.35 * Y, gestation: 0.07 * Y,
    litter: [2, 5], mass: 0.05, burn: 0.012, bite: 0.0035, food: 8, flees: [LION], hunts: [], geneCount: GENE_COUNT, color: '#d9c6a5', size: 0.55 },
  { name: 'Deer', diet: 'herbivore', baseSpeed: 0.22, baseSense: 9, maxAge: 10 * Y, adultAge: 1.2 * Y, gestation: 0.3 * Y,
    litter: [1, 2], mass: 0.3, burn: 0.0085, bite: 0.007, food: 8, flees: [LION], hunts: [], geneCount: GENE_COUNT, color: '#a8744a', size: 0.9 },
  { name: 'Lion', diet: 'carnivore', baseSpeed: 0.3, baseSense: 12, maxAge: 14 * Y, adultAge: 2 * Y, gestation: 0.25 * Y,
    litter: [1, 3], mass: 0.5, burn: 0.0045, bite: 0, food: 0, flees: [], hunts: [RABBIT, DEER], geneCount: GENE_COUNT, color: '#e0b04a', size: 1.2 },
];
