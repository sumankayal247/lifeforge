/** Follow individual creatures from birth to death and summarise how each species actually lives. */
import { Sim } from '../src/sim/sim';
import { SPECIES } from '../src/sim/species';
import { ACTION_NAMES, Action } from '../src/sim/actions';
import { TICKS_PER_YEAR as Y } from '../src/sim/plants';
import { isDark } from '../src/sim/environment';
import { nameOf } from '../src/sim/names';
const seed = Number(process.argv[2]), years = Number(process.argv[3]), size = Number(process.argv[4]);
const s = new Sim(seed, { w: size, h: size, capacity: 3500 });
const ctx = s.ctx, c = ctx.c, w = ctx.world;
const CAUSE = ['old age', 'starved', 'thirst', 'predator', 'illness', 'other'];
interface Life { sp: number; id: number; born: boolean; sex: number; t0: number; age0: number; h: number; day: number[]; night: number[]; hd: number; hn: number; still: number; run: number; longest: number; longestAct: number; dist: number; minX: number; maxX: number; minY: number; maxY: number; x: number; y: number; switches: number; last: number; lowWater: number; lowFood: number; near: number; nearN: number; alone: number; litters: number; firstBirth: number; preg: boolean; births: number[]; end?: string; endAge?: number; endGrass?: number; endFresh?: number; endAct?: number; diary: string[]; endE?: number; endW?: number }
const live = new Map<number, Life>(), done: Life[] = [], taken = [0, 0, 0, 0, 0], QUOTA = [220, 160, 80, 40, 120];
const startPop = s.populations();
// record the real cause at the moment of death: the slot can be reused by a newborn in the same tick
const causeOf = new Map<number, number>(), origKill = c.kill.bind(c);
c.kill = (i: number, cause: number) => { if (c.alive[i]) causeOf.set(c.id[i], cause); origKill(i, cause); };
const series: string[] = [];
const t0 = Date.now();
for (let t = 1; t <= years * Y; t++) {
  const slots = new Map<number, number>();
  for (let i = 0; i < c.high; i++) if (c.alive[i]) {
    const id = c.id[i], sp = c.species[i]; slots.set(id, i);
    if (!live.has(id) && taken[sp] < QUOTA[sp]) {
      const born = c.age[i] < 3 && t > 1;
      if (born || (t === 1 && (sp === 2 || sp === 3 || sp === 4))) {
        taken[sp]++;
        live.set(id, { sp, id, born, sex: c.sex[i], t0: t, age0: c.age[i], h: 0, day: new Array(20).fill(0), night: new Array(20).fill(0), hd: 0, hn: 0, still: 0, run: 0, longest: 0, longestAct: 0, dist: 0, minX: c.x[i], maxX: c.x[i], minY: c.y[i], maxY: c.y[i], x: c.x[i], y: c.y[i], switches: 0, last: c.action[i], lowWater: 0, lowFood: 0, near: 0, nearN: 0, alone: 0, litters: 0, firstBirth: -1, preg: false, births: [], diary: [] });
      }
    }
  }
  const snap: [Life, number, number, number, number, number][] = [];
  for (const [id, L] of live) {
    const i = slots.get(id); if (i === undefined) continue;
    const a = c.action[i], x = c.x[i], y = c.y[i], d = Math.hypot(x - L.x, y - L.y);
    L.h++; if (isDark(ctx.tick)) { L.night[a]++; L.hn++; } else { L.day[a]++; L.hd++; }
    if (d < 0.05) { L.still++; L.run++; if (a !== Action.Rest && a !== Action.Carried && L.run > L.longest) { L.longest = L.run; L.longestAct = a; } } else L.run = 0;
    L.dist += d; L.x = x; L.y = y;
    L.minX = Math.min(L.minX, x); L.maxX = Math.max(L.maxX, x); L.minY = Math.min(L.minY, y); L.maxY = Math.max(L.maxY, y);
    if (a !== L.last) { L.switches++; L.last = a; if (L.diary.length < 400) L.diary.push(`${(c.age[i] / 24).toFixed(0)}d ${ACTION_NAMES[a]}`); }
    if (c.water[i] < 0.15) L.lowWater++; if (c.energy[i] < 0.15) L.lowFood++;
    if (L.h % 12 === 0) { const n = ctx.hash.query(x, y, 10, ctx.scratch); let k = 0; for (let q = 0; q < n; q++) { const j = ctx.scratch[q]; if (j !== i && c.alive[j] && c.species[j] === L.sp) k++; } L.near += k; L.nearN++; if (k === 0) L.alone++; }
    const p = c.gest[i] > 0;
    if (L.preg && !p && c.gest[i] <= 0) { L.litters++; L.births.push(c.age[i]); if (L.firstBirth < 0) L.firstBirth = c.age[i]; }
    L.preg = p;
    snap.push([L, i, x, y, c.energy[i], c.water[i]]);
  }
  s.step(1);
  for (const [L, i, x, y, e, wt] of snap) if (!c.alive[i] || c.id[i] !== L.id) {
    L.end = CAUSE[causeOf.get(L.id) ?? 5] ?? 'other'; L.endAge = L.age0 + L.h; L.endE = e; L.endW = wt; L.endAct = L.last;
    const cell = w.idx(Math.floor(x), Math.floor(y)); L.endGrass = w.plant[cell]; L.endFresh = w.freshDist[cell];
    live.delete(L.id); done.push(L);
  }
  if (t % Y === 0) series.push(`y${t / Y}: ${s.populations().join('/')}`);
}
for (const L of live.values()) done.push(L);
const med = (v: number[]) => { if (!v.length) return NaN; const q = [...v].sort((a, b) => a - b); return q[q.length >> 1]; };
const pct = (a: number, b: number) => b ? Math.round((100 * a) / b) + '%' : 'n/a';
console.log(`seed ${seed}, ${size}x${size} cells (${((size * 0.02) ** 2).toFixed(0)} km2), ${years} sim years (120-day years), ${Math.round((Date.now() - t0) / 1000)}s. populations rabbit/deer/lion/fox/human: start ${startPop.join('/')} | ${series.join(' | ')}`);
console.log(`all predator strikes on animals: ${ctx.stats.attacks}, kills: ${ctx.stats.kills} (${pct(ctx.stats.kills, ctx.stats.attacks)} of strikes; includes human spear throws)`);
for (let sp = 0; sp < 5; sp++) {
  const all = done.filter(L => L.sp === sp && L.h > 0);
  console.log(`\n===== ${SPECIES[sp].name.toUpperCase()}: followed ${all.length} (${all.filter(L => L.born).length} from birth, ${all.filter(L => !L.born).length} founding adults), ${all.filter(L => L.end).length} seen to die`);
  if (!all.length) continue;
  const born = all.filter(L => L.born), dead = born.filter(L => L.end), adultAge = SPECIES[sp].adultAge;
  const resolved = born.filter(L => L.end || L.age0 + L.h >= adultAge);
  const reached = resolved.filter(L => (L.endAge ?? L.age0 + L.h) >= adultAge).length;
  console.log(`born-in-sim: reached adulthood ${pct(reached, resolved.length)} of ${resolved.length} resolved (adult at ${(adultAge / Y).toFixed(1)}y). median age at death ${(med(dead.map(L => L.endAge!)) / 24).toFixed(0)} days (${(med(dead.map(L => L.endAge!)) / Y).toFixed(2)}y)`);
  const d = all.filter(L => L.end), causes: Record<string, number> = {};
  for (const L of d) causes[L.end!] = (causes[L.end!] ?? 0) + 1;
  console.log('causes of death: ' + Object.entries(causes).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${pct(v, d.length)}`).join(', '));
  const st = d.filter(L => L.end === 'starved'), th = d.filter(L => L.end === 'thirst');
  if (st.length && (sp === 0 || sp === 1)) console.log(`  starved: ${pct(st.filter(L => (L.endGrass ?? 0) > 0.2).length, st.length)} had plenty of grass under them at death`);
  if (th.length) console.log(`  died of thirst: ${pct(th.filter(L => L.endFresh === 65535).length, th.length)} died on land with NO walkable route to any fresh water; ${pct(th.filter(L => L.endFresh! < 10).length, th.length)} died within 200 m of fresh water`);
  const sum = (f: (L: Life) => number) => all.reduce((a, L) => a + f(L), 0);
  const budget = (k: 'day' | 'night', hk: 'hd' | 'hn') => { const tot = sum(L => L[hk]); return ACTION_NAMES.map((n, a) => [n, sum(L => L[k][a]) / Math.max(1, tot)] as const).filter(([, v]) => v >= 0.01).sort((a, b) => b[1] - a[1]).map(([n, v]) => `${n} ${Math.round(100 * v)}%`).join(', '); };
  console.log('time budget, day:   ' + budget('day', 'hd'));
  console.log('time budget, night: ' + budget('night', 'hn'));
  const hours = sum(L => L.h), days = hours / 24;
  console.log(`motionless ${pct(sum(L => L.still), hours)} of all hours. action changes per day ${(sum(L => L.switches) / days).toFixed(1)}. hours with water <15%: ${pct(sum(L => L.lowWater), hours)}, with energy <15%: ${pct(sum(L => L.lowFood), hours)}`);
  const long = all.filter(L => L.longest >= 48);
  const la: Record<string, number> = {}; for (const L of long) la[ACTION_NAMES[L.longestAct]] = (la[ACTION_NAMES[L.longestAct]] ?? 0) + 1;
  console.log(`motionless for 2+ days straight while NOT resting: ${pct(long.length, all.length)} of individuals ${JSON.stringify(la)}; worst ${(Math.max(...all.map(L => L.longest)) / 24).toFixed(1)} days`);
  const lived = all.filter(L => L.h >= 240);
  console.log(`movement: ${((sum(L => L.dist) / days) * 20 / 1000).toFixed(2)} km/day. lifetime range (bounding box, lived 10+ days): median ${med(lived.map(L => (L.maxX - L.minX) * (L.maxY - L.minY) * 0.0004)).toFixed(2)} km2`);
  console.log(`social: average same-species within 200 m: ${(sum(L => L.near) / Math.max(1, sum(L => L.nearN))).toFixed(1)}; completely alone ${pct(sum(L => L.alone), sum(L => L.nearN))} of the time`);
  const mums = all.filter(L => L.litters > 0), gaps: number[] = [];
  for (const L of mums) for (let k = 1; k < L.births.length; k++) gaps.push(L.births[k] - L.births[k - 1]);
  console.log(`breeding: ${mums.length} of ${all.filter(L => L.sex === 0).length} followed females gave birth. median age at first birth seen ${(med(mums.filter(L => L.born).map(L => L.firstBirth)) / Y).toFixed(2)}y. median gap between births ${(med(gaps) / 24).toFixed(0)} days (n=${gaps.length})`);
  const bio = [...dead].sort((a, b) => a.endAge! - b.endAge!)[dead.length >> 1];
  if (bio) { const runs = bio.diary; const pick = runs.length <= 26 ? runs : [...runs.slice(0, 13), '...', ...runs.slice(-13)];
    console.log(`one typical life (${sp === 4 ? nameOf(bio.id, bio.sex) : '#' + bio.id}, ${bio.sex ? 'male' : 'female'}, died of ${bio.end} at ${(bio.endAge! / 24).toFixed(0)} days, last: energy ${bio.endE!.toFixed(2)} water ${bio.endW!.toFixed(2)}): ${pick.join(' > ')}`); }
}
