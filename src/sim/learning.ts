/**
 * Reinforcement learning, the way animals do it. Each animal carries two learned values:
 *   wary      how early it runs from a predator that is only walking about
 *   coverLove how much it prefers to feed under cover rather than in the open
 * Surviving an attack, or seeing one of its own kind killed, pushes them one way; running for nothing while hungry
 * pushes back. Young start with much of what their mother learned, so lessons outlive the animals that paid for them.
 */
import { SimContext } from './context';
import { HUMAN } from './species';
import { trait, Gene } from './genetics';

/** how strongly one experience changes behaviour; partly heritable */
function rate(ctx: SimContext, i: number): number { return 0.12 + 0.28 * trait(ctx.c, i, Gene.Habitat); }
const clamp = (v: number) => (v < -1 ? -1 : v > 1 ? 1 : v);
function inOpen(ctx: SimContext, i: number): boolean {
  const c = ctx.c, cell = ctx.world.idx(Math.floor(c.x[i]), Math.floor(c.y[i]));
  return ctx.flora.cover[cell] === 0;
}
function nudge(ctx: SimContext, i: number, wary: number, cover: number): void {
  const c = ctx.c, r = rate(ctx, i);
  // diminishing returns toward the limits, so repeated lessons never overshoot
  c.wary[i] = clamp(c.wary[i] + r * wary * (wary > 0 ? 1 - c.wary[i] : 1 + c.wary[i]));
  c.coverLove[i] = clamp(c.coverLove[i] + r * cover * (cover > 0 ? 1 - c.coverLove[i] : 1 + c.coverLove[i]));
}

/** Call for the prey when a real strike at it has just failed. */
export function survivedAttack(ctx: SimContext, i: number): void {
  if (!ctx.params.learning || ctx.c.species[i] === HUMAN) return;
  nudge(ctx, i, 0.7, inOpen(ctx, i) ? 0.6 : -0.6);
}
/** Call just before a predator's kill is carried out: everyone of the victim's kind who is close enough saw it happen. */
export function witnessKill(ctx: SimContext, victim: number): void {
  const c = ctx.c, sp = c.species[victim];
  if (!ctx.params.learning || sp === HUMAN) return;
  const open = inOpen(ctx, victim) ? 1 : -1, n = ctx.hash.query(c.x[victim], c.y[victim], 10, ctx.scratch2);
  for (let k = 0, seen = 0; k < n && seen < 24; k++) {
    const j = ctx.scratch2[k];
    if (j === victim || !c.alive[j] || c.species[j] !== sp) continue;
    nudge(ctx, j, 0.35, 0.3 * open); seen++;
  }
}
/** It ran, it was hungry, and nothing had been coming for it. */
export function falseAlarm(ctx: SimContext, i: number): void {
  if (!ctx.params.learning || ctx.c.species[i] === HUMAN) return;
  nudge(ctx, i, -0.12, 0);
}
/** One day of forgetting. */
export function forgetting(ctx: SimContext, i: number): void {
  ctx.c.wary[i] *= 0.988; ctx.c.coverLove[i] *= 0.988;
}
/** A newborn takes on much of its mother's outlook. */
export function inheritLessons(ctx: SimContext, child: number, mother: number): void {
  const c = ctx.c;
  c.gen[child] = Math.min(65535, c.gen[mother] + 1);
  if (!ctx.params.learning) return;
  c.wary[child] = c.wary[mother] * 0.65; c.coverLove[child] = c.coverLove[mother] * 0.65;
}

export interface Lesson { species: number; animals: number; wary: number; cover: number; generation: number }
/** What each species has learned so far, for display. */
export function lessons(ctx: SimContext, speciesCount: number): Lesson[] {
  const c = ctx.c, out: Lesson[] = [];
  for (let s = 0; s < speciesCount; s++) out.push({ species: s, animals: 0, wary: 0, cover: 0, generation: 0 });
  for (let i = 0; i < c.high; i++) if (c.alive[i]) {
    const l = out[c.species[i]]; l.animals++; l.wary += c.wary[i]; l.cover += c.coverLove[i]; l.generation += c.gen[i];
  }
  for (const l of out) if (l.animals) { l.wary /= l.animals; l.cover /= l.animals; l.generation /= l.animals; }
  return out;
}
