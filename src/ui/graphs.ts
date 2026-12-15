import { SPECIES } from '../sim/species';
export interface Sample { tick: number; pop: number[] }
/** Rolling population graph (log-ish scale so rabbits and lions share a chart). Handles empty, single-point and all-zero series. */
export function drawGraph(cv: HTMLCanvasElement, hist: Sample[]): void {
  const g = cv.getContext('2d')!, w = cv.width, h = cv.height; g.clearRect(0, 0, w, h); g.fillStyle = '#06100c'; g.fillRect(0, 0, w, h);
  if (hist.length < 2) { g.fillStyle = '#6a8'; g.font = '11px sans-serif'; g.fillText('collecting history…', 8, h / 2); return; }
  let mx = 1; for (const s of hist) for (const v of s.pop) mx = Math.max(mx, v);
  const sc = (v: number) => (Math.log1p(v) / Math.log1p(mx)) * (h - 14);
  for (let sp = 0; sp < SPECIES.length; sp++) {
    g.strokeStyle = SPECIES[sp].color; g.lineWidth = 1.5; g.beginPath();
    hist.forEach((s, k) => { const x = (k / (hist.length - 1)) * (w - 2) + 1, y = h - 4 - sc(s.pop[sp] ?? 0); k ? g.lineTo(x, y) : g.moveTo(x, y); }); g.stroke();
  }
  g.fillStyle = '#7a9'; g.font = '10px sans-serif'; g.fillText('max ' + mx, 4, 10);
}
