import { Sim } from '../src/sim/sim';
const seed = Number(process.argv[2] ?? 1), years = Number(process.argv[3] ?? 5), size = Number(process.argv[4] ?? 64);
const s = new Sim(seed, { w: size, h: size, capacity: 8000 });
const t0 = Date.now();
const out: string[] = [];
for (let y = 0; y < years * 4; y++) { s.step(720); out.push(`y${(y / 4).toFixed(2)} pop=${s.populations().join('/')} plant=${(s.world.plant.reduce((a, b) => a + b, 0)).toFixed(0)} nut=${(s.world.nutrients.reduce((a, b) => a + b, 0)).toFixed(0)}`); }
console.log(out.join('\n')); console.log('ms', Date.now() - t0, 'ticks/s', Math.round(years * 2880 / ((Date.now() - t0) / 1000)));
