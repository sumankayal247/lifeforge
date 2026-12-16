import { test, expect } from 'vitest';
import { World } from '../src/sim/world';
import { Rng } from '../src/sim/rng';
import { Flora, plantAt, reindex, diseaseVisit, BEETLE, WILT, ROT, SHRUB, PINE, OAK } from '../src/sim/flora';
import { Sim } from '../src/sim/sim';
import { serialize, deserialize } from '../src/persist/save';

function grove(kind: number, side = 12, gap = 1) {
  const w = new World(96, 96), f = new Flora(96 * 96);
  for (let y = 0; y < side; y++) for (let x = 0; x < side; x++) plantAt(f, w, kind, 20 + x * gap, 20 + y * gap, 1);
  return { w, f, rng: new Rng(3) };
}
type G = ReturnType<typeof grove>;
const summer = 0.5, dry = 0.1, wet = 0.8;
function visits(g: G, n: number, rain: number, phase = summer) {
  for (let v = 0; v < n; v++) for (let s = 0; s < g.f.meta[1]; s++) if (g.f.id[s] && !g.f.dead[s]) diseaseVisit(g.f, g.w, s, rain, phase, g.rng);
}
const touched = (g: G) => { let n = 0; for (let s = 0; s < g.f.meta[1]; s++) if (g.f.id[s] && (g.f.sick[s] || g.f.dead[s])) n++; return n; };
function infect(g: G, what: number, s = 0) { g.f.sick[s] = what; g.f.sickFor[s] = 0; }

test('bark beetles tear through pines in a drought', () => {
  const g = grove(PINE); infect(g, BEETLE); visits(g, 40, dry);
  expect(touched(g)).toBeGreaterThan(60);
});
test('the same beetles get much less far in a wet summer', () => {
  const a = grove(PINE), b = grove(PINE); infect(a, BEETLE); infect(b, BEETLE); visits(a, 14, dry); visits(b, 14, wet);
  expect(touched(b)).toBeLessThan(touched(a) / 2);
});
test('beetles do not fly in winter', () => {
  const g = grove(PINE, 6); infect(g, BEETLE); g.rng.next = () => 0.001; visits(g, 3, dry, 0.02);
  expect(touched(g)).toBe(1);
});
test('oak wilt passes between oaks whose roots touch', () => {
  const g = grove(OAK, 6); infect(g, WILT); visits(g, 28, wet);
  expect(touched(g)).toBeGreaterThan(3);
});
test('oaks standing well apart do not pass wilt on', () => {
  const g = grove(OAK, 6, 6); infect(g, WILT); g.rng.next = () => 0.001 + 0.0; 
  const rng = new Rng(9); g.rng.next = () => 0.01 + rng.next() * 0.99; visits(g, 28, wet);
  expect(touched(g)).toBe(1);
});
test('each disease keeps to its host', () => {
  for (const [what, kind] of [[BEETLE, OAK], [WILT, PINE], [ROT, SHRUB]] as const) {
    const g = grove(kind, 6); g.f.kind[0] = what === WILT ? OAK : PINE; infect(g, what); visits(g, 12, dry);
    expect(touched(g), `disease ${what} into kind ${kind}`).toBe(1);
  }
});
test('a beetle-struck pine is dead within a season, a root-rotted one takes years', () => {
  const a = grove(PINE, 1), b = grove(PINE, 1); infect(a, BEETLE); infect(b, ROT); visits(a, 20, dry); visits(b, 20, wet);
  expect(a.f.dead[0]).toBe(1); expect(b.f.dead[0]).toBe(0);
  visits(b, 200, wet);
  expect(b.f.dead[0]).toBe(1);
});
test('a tree killed by disease stops counting as cover, exactly once', () => {
  const g = grove(PINE, 4); infect(g, BEETLE); visits(g, 60, dry);
  const live = Array.from(g.f.cover); reindex(g.f, g.w);
  expect(Array.from(g.f.cover)).toEqual(live);
});
test('a new seedling in a reused slot is healthy', () => {
  const g = grove(PINE, 1); infect(g, BEETLE);
  g.f.id[0] = 0; g.f.at[g.f.cell[0]] = 0; g.f.free[g.f.meta[2]++] = 0;
  const s = plantAt(g.f, g.w, PINE, 50, 50, 0.1);
  expect(s).toBe(0); expect(g.f.sick[s]).toBe(0);
});
test('sickness survives a save and reload', () => {
  const sim = new Sim(7, { w: 96, h: 96, capacity: 1500 }), f = (sim as any).ctx.flora;
  f.sick[0] = ROT; f.sickFor[0] = 44;
  const s = serialize(sim), back = deserialize(s), g = (back as any).ctx.flora;
  expect(g.sick[0]).toBe(ROT); expect(g.sickFor[0]).toBe(44);
});
