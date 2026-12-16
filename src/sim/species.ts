import { TICKS_PER_YEAR as Y } from './plants';

export const RABBIT = 0, DEER = 1, LION = 2, FOX = 3, HUMAN = 4;
export type SpeciesId = 0 | 1 | 2 | 3 | 4;

export interface SpeciesDef {
  name: string;
  diet: 'herbivore' | 'carnivore' | 'omnivore';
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
  /** per-tick death chance of juveniles from predators and accidents that are NOT simulated (raptors, stoats, cats, snakes, hyenas, floods); fades with maturity and plant cover */ juvenileHazard: number;
  /** per-tick death chance of ADULTS from unmodelled predators (stoats, cats, raptors, dogs) and accidents */ adultHazard: number;
  /** multiplies disease damage (RHD and myxomatosis kill most infected rabbits) */ diseaseLethality: number;
  /** distance over which an infected animal can pass the disease on (rabbits share warrens and fleas) */ contactRange: number;
  /** share of stamina spent by one tick of flat-out movement. Lions are spent fastest; people are the endurance outlier (Bramble & Lieberman 2004) */ sprintCost: number;
  /** ticks a newborn lies hidden before it goes about (real weeks scaled to the 120-day year): fawns lie up for weeks, rabbit kits are sealed in the nest ~3 weeks, fox kits stay underground ~4, lion cubs are hidden 6-8 */ hideFor: number;
  /** energy per tick from small foods that are not simulated (rodents, insects, fruit); omnivores only */ smallFood: number;
  geneCount: number;
  color: string; size: number;
}

export const GENE_COUNT = 12;
export function inBreedingWindow(win: [number, number] | null, phase: number): boolean { return !win || (win[0] <= win[1] ? phase >= win[0] && phase <= win[1] : phase >= win[0] || phase <= win[1]); }

export const SPECIES: SpeciesDef[] = [
  // Real facts: myxomatosis killed ~99% of UK rabbits in 1953-55 and RHD cut Doñana's by 60%+; ~75-90% of kits die before 3 months (stoats, ferrets, cats, foxes, raptors, drowning); adult rabbits average about a year of life. Only ~10-30% of wild rabbit kits reach breeding age (hawks, owls, stoats, cats, snakes, cold, disease); wild rabbits mature at ~4-6 months, gestate ~31 days (0.085 y), litters of 3-6, live 1-3 y in the wild (up to ~9 in captivity).
  { name: 'Rabbit', diet: 'herbivore', baseSpeed: 1.3, baseSense: 6, maxAge: 6 * Y, adultAge: 0.4 * Y, gestation: 0.085 * Y,
    litter: [3, 6], mass: 0.05, burn: 0.012, bite: 0.0035, food: 12, forageWater: 6, flees: [LION, FOX, HUMAN], hunts: [], breeding: [0.15, 0.85], smallFood: 0, juvenileHazard: 0.0022, adultHazard: 0.00015, diseaseLethality: 1.6, contactRange: 3.5, sprintCost: 0.22, hideFor: 168, geneCount: GENE_COUNT, color: '#d9c6a5', size: 0.55 },
// Deer: roughly 35-50% of fawns die in year one (coyotes, bears, cold); breed at ~1.5 y, gestate ~200 days (0.55 y), usually 1 fawn (twins in good condition), live 10-15 y.
  { name: 'Deer', diet: 'herbivore', baseSpeed: 1.8, baseSense: 9, maxAge: 13 * Y, adultAge: 1.5 * Y, gestation: 0.55 * Y,
    litter: [1, 2], mass: 0.3, burn: 0.0085, bite: 0.007, food: 12, forageWater: 2.5, flees: [LION, HUMAN], hunts: [], breeding: [0.55, 0.75], smallFood: 0, juvenileHazard: 0.0001, adultHazard: 0.00003, diseaseLethality: 1, contactRange: 2.2, sprintCost: 0.18, hideFor: 168, geneCount: GENE_COUNT, color: '#a8744a', size: 0.9 },
// Lion: ~60% of cubs die before adulthood (starvation, hyenas, infanticide by incoming males); females breed from ~3-4 y, gestate ~110 days (0.3 y), litters of 2-4, a new litter only every ~2 y; live 10-15 y; hunt medium and large prey, rarely small.
  { name: 'Lion', diet: 'carnivore', baseSpeed: 2.4, baseSense: 12, maxAge: 15 * Y, adultAge: 3 * Y, gestation: 0.3 * Y,
    litter: [2, 4], mass: 0.5, burn: 0.003, bite: 0, food: 0, forageWater: 0, flees: [], hunts: [RABBIT, DEER, HUMAN], breeding: null, smallFood: 0, juvenileHazard: 0.00006, adultHazard: 0, diseaseLethality: 1, contactRange: 2.2, sprintCost: 0.34, hideFor: 360, geneCount: GENE_COUNT, color: '#e0b04a', size: 1.2 },
  // Red fox: pairs mate Dec-Feb (about 2-3 months, window wraps over midwinter); small food (rodents, insects, fruit) is roughly a third of the diet. Matures at ~10 months, gestates ~52 days (0.14 y), 4-6 kits, lives 3-6 y in the wild; hunts rabbits and rodents, avoids lions.
  { name: 'Fox', diet: 'carnivore', baseSpeed: 1.9, baseSense: 10, maxAge: 8 * Y, adultAge: 0.8 * Y, gestation: 0.14 * Y,
    litter: [3, 5], mass: 0.12, burn: 0.0035, bite: 0, food: 0, forageWater: 0, flees: [LION], hunts: [RABBIT], breeding: [0.95, 0.2], smallFood: 0.0009, juvenileHazard: 0.0002, adultHazard: 0.00005, diseaseLethality: 1, contactRange: 2.2, sprintCost: 0.2, hideFor: 216, geneCount: GENE_COUNT, color: '#c8602a', size: 0.7 },
  // Human foragers: ~9 months gestation, single births, mature at ~15, modal adult death in the late 60s (Gurven & Kaplan 2007). Behaviour lives in humans.ts.
  { name: 'Human', diet: 'omnivore', baseSpeed: 1.7, baseSense: 10, maxAge: 76 * Y, adultAge: 15 * Y, gestation: 0.75 * Y,
    litter: [1, 1], mass: 0.4, burn: 0.0022, bite: 0, food: 0, forageWater: 0, flees: [LION], hunts: [DEER, RABBIT], breeding: null, smallFood: 0, juvenileHazard: 0.000022, adultHazard: 0.000004, diseaseLethality: 0.7, contactRange: 2.2, sprintCost: 0.05, hideFor: 0, geneCount: GENE_COUNT, color: '#f06292', size: 1.0 },
];
