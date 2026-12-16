import { test, expect } from 'vitest';
import { generateTerrain } from '../src/sim/terrain';

const fields = ['elevation','moisture','temperature','fertility','plant','nutrients','water','danger','wear'] as const;

test('deterministic', () => {
  const a = generateTerrain(11, 128, 128), b = generateTerrain(11, 128, 128);
  expect(Buffer.from(a.elevation.buffer).equals(Buffer.from(b.elevation.buffer))).toBe(true);
  expect(Buffer.from(a.fertility.buffer).equals(Buffer.from(b.fertility.buffer))).toBe(true);
});
test('no NaN or Infinity for odd seeds', () => {
  for (const s of [0, -5, 123456789]) {
    const w = generateTerrain(s, 128, 128);
    for (const f of fields) for (let i = 0; i < w.w * w.h; i++) expect(Number.isFinite(w[f][i])).toBe(true);
  }
}, 60000);
test('water share 15-40% at 256x256 for seeds 1..5', () => {
  for (let s = 1; s <= 5; s++) {
    const w = generateTerrain(s, 256, 256);
    let n = 0; for (let i = 0; i < w.w * w.h; i++) if (w.isWater(i)) n++;
    const share = n / (w.w * w.h);
    expect(share).toBeGreaterThan(0.15); expect(share).toBeLessThan(0.4);
  }
});
test('fertility 0 on water and within [0,1]', () => {
  const w = generateTerrain(3, 128, 128);
  for (let i = 0; i < w.w * w.h; i++) {
    expect(w.fertility[i]).toBeGreaterThanOrEqual(0); expect(w.fertility[i]).toBeLessThanOrEqual(1);
    if (w.isWater(i)) expect(w.fertility[i]).toBe(0);
  }
});
test('land is mostly connected: largest land region holds most land', () => {
  const w = generateTerrain(2, 128, 128);
  const seen = new Uint8Array(w.w * w.h); let best = 0, total = 0;
  for (let s = 0; s < w.w * w.h; s++) {
    if (w.isWater(s)) continue; total++;
    if (seen[s]) continue;
    let n = 0; const st = [s]; seen[s] = 1;
    while (st.length) { const i = st.pop()!; n++; const x = i % w.w, y = (i / w.w) | 0;
      for (const [dx, dy] of [[1,0],[-1,0],[0,1],[0,-1]]) { const nx = x + dx, ny = y + dy; if (!w.inBounds(nx, ny)) continue; const j = w.idx(nx, ny); if (!seen[j] && !w.isWater(j)) { seen[j] = 1; st.push(j); } } }
    best = Math.max(best, n);
  }
  expect(best / total).toBeGreaterThan(0.6);
});
