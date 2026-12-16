import { readFileSync } from 'node:fs';
import { Sim } from '../src/sim/sim';
import { deserialize } from '../src/persist/save';
import { EventKind } from '../src/sim/events';
import { HUMAN } from '../src/sim/species';
const v2 = readFileSync(process.argv[2]);
const old = deserialize(v2.buffer.slice(v2.byteOffset, v2.byteOffset + v2.byteLength) as ArrayBuffer);
console.log('v2 save loads:', old.populations().join('/'), 'tick', old.tick);
old.step(200); console.log('and runs:', old.populations().join('/'));
const years = Number(process.argv[3]);
const s = new Sim(7, { w: 256, h: 256, capacity: 6000 });
s.applyCommand({ type: 'cull', species: 0 }); // people-focused run: skip the thousands of rabbits so it finishes quickly
const born = new Set<number>(), seen: Record<string, number> = {}; let infantDeaths = 0, childDeaths = 0, deaths = 0, last = 0;
const causes: Record<string, number> = {}; const t0 = Date.now();
for (let q = 1; q <= years * 4; q++) {
  s.step(720);
  for (const e of s.events.toArray()) {
    if (e.tick <= last || e.kind < EventKind.HumanBirth) continue;
    seen[EventKind[e.kind]] = (seen[EventKind[e.kind]] ?? 0) + 1;
    if (e.kind === EventKind.HumanBirth) born.add(e.a);
    if (e.kind === EventKind.HumanDeath) {
      deaths++; const cause = ['old age', 'starved', 'thirst', 'predator/accident', 'illness', 'other'][e.b & 7], age = e.b >> 4;
      causes[cause] = (causes[cause] ?? 0) + 1;
      if (born.has(e.a)) { if (age < 1) infantDeaths++; if (age < 15) childDeaths++; }
    }
  }
  last = s.tick;
  if (q % 8 === 0) { const k = s.ctx.camps; let camps = 0, food = 0; for (let j = 0; j < k.id.length; j++) if (k.id[j] && k.residents[j]) { camps++; food += k.store[j]; }
    console.log(`year ${q / 4}: people ${s.populations()[HUMAN]}  camps ${camps}  stored food ${food.toFixed(0)}  deer ${s.populations()[1]}`); }
}
console.log(JSON.stringify(seen), JSON.stringify(causes));
console.log(`born in run ${born.size}; died in year one ${infantDeaths} (${(100 * infantDeaths / Math.max(1, born.size)).toFixed(0)}%); deaths under 15 so far ${childDeaths}; ${((Date.now() - t0) / 1000).toFixed(0)}s`);
