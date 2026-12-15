import { Sim } from '../src/sim/sim';
const years = Number(process.argv[2] ?? 12), size = Number(process.argv[3] ?? 96), seeds = Number(process.argv[4] ?? 6);
for (let seed = 1; seed <= seeds; seed++) {
  const s = new Sim(seed, { w: size, h: size, capacity: 20000 }); const mn = [1e9, 1e9, 1e9, 1e9], mx = [0, 0, 0, 0]; let alive3 = true; const t0 = Date.now();
  for (let q = 0; q < years * 8; q++) { s.step(360); const p = s.populations(); p.forEach((v, i) => { if (q > 8) mn[i] = Math.min(mn[i], v); mx[i] = Math.max(mx[i], v); }); }
  const p = s.populations(); alive3 = p.every(v => v > 0);
  console.log(`seed ${seed} final ${p.join('/')} min ${mn.join('/')} max ${mx.join('/')} all3 ${alive3} ${((Date.now() - t0) / 1000).toFixed(1)}s`);
}
