import { SimEvent, EventKind } from '../sim/events';
import { SPECIES } from '../sim/species';
import { TICKS_PER_YEAR } from '../sim/plants';
import { nameOf } from '../sim/names';
const HOW = ['died of old age', 'starved', 'died of thirst', 'was lost to a predator or an accident', 'died of illness', 'died', 'was lost to an accident or a wild animal nobody saw'];

const CAUSE = ['died of old age', 'starved', 'died of thirst', 'was killed by a predator', 'died of disease', 'died', 'was lost to the wild'];
const CAUSE_PL = ['died of old age', 'starved', 'died of thirst', 'were killed by predators', 'died of disease', 'died', 'were lost to the wild'];
const SEASONS = ['winter', 'spring', 'summer', 'autumn'];
export function when(tick: number): string { const y = Math.floor(tick / TICKS_PER_YEAR) + 1, p = (tick % TICKS_PER_YEAR) / TICKS_PER_YEAR; return `year ${y}, ${SEASONS[Math.floor(((p + 0.125) % 1) * 4)]}`; }
export function region(x: number, y: number, w: number, h: number): string {
  const ns = y < h / 3 ? 'north' : y > (2 * h) / 3 ? 'south' : '', ew = x < w / 3 ? 'west' : x > (2 * w) / 3 ? 'east' : '';
  return ns || ew ? [ns, ew].filter(Boolean).join('-') : 'centre';
}
/** Turns a recorded simulation event into a sentence. Everything quoted comes from the event itself. */
export function describe(e: SimEvent, w: number, h: number): string {
  const name = SPECIES[e.species]?.name.toLowerCase() ?? 'creature', pl = name + (e.count === 1 ? '' : 's'), where = region(e.x, e.y, w, h), t = when(e.tick);
  switch (e.kind) {
    case EventKind.Birth: return `${e.count} ${name} ${e.count === 1 ? 'was' : 'were'} born in the ${where} (${t})`;
    case EventKind.Death: return `${e.count} ${pl} ${e.count === 1 ? CAUSE[e.b] : CAUSE_PL[e.b]} in the ${where} (${t})`;
    case EventKind.Extinction: return `The last ${name} died: extinct (${t})`;
    case EventKind.Famine: return `Famine among the ${name}s in the ${where} (${t})`;
    case EventKind.Outbreak: return `A disease outbreak began among the ${name}s in the ${where} (${t})`;
    case EventKind.Migration: return e.b === 1 ? `The ${name}s have moved on (${t})` : `${e.a === 1 ? `A ${name}` : `${e.a} ${name}s`} wandered in from the ${where} (${t})`;
    case EventKind.HumanBirth: return `${nameOf(e.b, 0)} had a baby (${t})`;
    case EventKind.HumanDeath: { const age = e.b >> 4; return `${nameOf(e.a, (e.b >> 3) & 1)} ${HOW[e.b & 7]}, ${age < 1 ? 'in their first year' : 'aged ' + age} (${t})`; }
    case EventKind.Couple: return `${nameOf(e.a, 0)} and ${nameOf(e.b, 1)} became a couple (${t})`;
    case EventKind.CampFounded: return `${e.b} people left to make a new camp in the ${where} (${t})`;
    case EventKind.CampMoved: return `The food ran thin: a camp of ${e.b} moved to the ${where} (${t})`;
    case EventKind.Newcomer: return `${nameOf(e.a, e.b)} walked in from another band in the ${where}, looking for a partner (${t})`;
    case EventKind.Garden: return `A garden has grown from seeds dropped around a camp in the ${where} (${t})`;
    default: return `Event (${t})`;
  }
}
