/** Procedural tree and shrub sprites, drawn once per look and cached: kind x season x fruit x a few shapes. */
export const TREE_BOX = 200, TREE_GROUND = 188;
/** width of the sprite box in world cells when fully grown (shrub, pine, oak) */
export const TREE_CELLS = [3, 8.5, 8];
type G = CanvasRenderingContext2D;

/** How solid a plant is drawn at a given zoom: canopies thin out as you close in, so you can see into a wood. */
export function canopyAlpha(kind: number, zoom: number): number {
  const t = Math.max(0, Math.min(1, (zoom - 14) / 18)), f = t * t * (3 - 2 * t);
  return 1 - f * (kind === 0 ? 0.55 : 0.82);
}

export class TreeAtlas {
  private cache = new Map<string, HTMLCanvasElement>();
  get(kind: number, dead: boolean, season: number, fruit: boolean, variant: number, sick = false): HTMLCanvasElement {
    const s = season < 0.18 || season >= 0.9 ? 0 : season < 0.42 ? 1 : season < 0.7 ? 2 : 3; // winter, spring, summer, autumn
    const key = `${kind}${dead ? 'd' : ''}${s}${fruit ? 'f' : ''}${sick ? 's' : ''}${variant}`;
    let c = this.cache.get(key);
    if (!c) {
      c = document.createElement('canvas'); c.width = TREE_BOX; c.height = TREE_BOX;
      const g = c.getContext('2d')!; g.lineJoin = 'round'; g.lineCap = 'round';
      draw(g, kind, dead, s, fruit, variant);
      if (sick) { g.globalCompositeOperation = 'source-atop'; g.fillStyle = 'rgba(205,160,35,.5)'; g.fillRect(0, 0, TREE_BOX, TREE_BOX); g.globalCompositeOperation = 'source-over'; }
      this.cache.set(key, c);
    }
    return c;
  }
}

function draw(g: G, kind: number, dead: boolean, season: number, fruit: boolean, variant: number): void {
  let seed = kind * 97 + variant * 31 + 7;
  const rnd = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
  const cx = TREE_BOX / 2, G0 = TREE_GROUND;
  g.fillStyle = 'rgba(0,0,0,.28)'; g.beginPath(); g.ellipse(cx + 12, G0, kind === 0 ? 62 : 70, 11, 0, 0, 7); g.fill();
  const branch = (x: number, y: number, a: number, len: number, w: number, depth: number) => {
    const ex = x + Math.cos(a) * len, ey = y + Math.sin(a) * len;
    g.lineWidth = w; g.beginPath(); g.moveTo(x, y); g.lineTo(ex, ey); g.stroke();
    if (depth > 0) for (let k = -1; k <= 1; k += 2) branch(ex, ey, a + k * (0.35 + rnd() * 0.35), len * (0.62 + rnd() * 0.15), w * 0.65, depth - 1);
  };
  const clump = (x: number, y: number, r: number, cols: string[]) => {
    for (let k = 0; k < 3; k++) { g.fillStyle = cols[k]; g.beginPath(); g.ellipse(x - k * r * 0.18, y - k * r * 0.22, r * (1 - k * 0.22), r * (0.82 - k * 0.2), 0, 0, 7); g.fill(); }
  };
  if (dead) {
    g.strokeStyle = '#8c867a'; branch(cx, G0, -Math.PI / 2, kind === 0 ? 34 : 58, kind === 0 ? 5 : 10, 3); return;
  }
  if (kind === 1) { // pine: evergreen, tiered
    g.fillStyle = '#5b3f27'; g.fillRect(cx - 6, G0 - 50, 12, 50);
    for (let k = 0; k < 6; k++) {
      const y = G0 - 34 - k * 24, w = 76 - k * 11 + rnd() * 8;
      g.fillStyle = k % 2 ? '#1e4d2c' : '#25592f';
      g.beginPath(); g.moveTo(cx - w, y); g.quadraticCurveTo(cx - w * 0.3, y - 10, cx, y - 46); g.quadraticCurveTo(cx + w * 0.3, y - 10, cx + w, y); g.quadraticCurveTo(cx, y + 12, cx - w, y); g.fill();
      g.fillStyle = season === 0 ? 'rgba(240,246,250,.75)' : 'rgba(120,170,100,.28)';
      g.beginPath(); g.moveTo(cx - w * 0.55, y - 14); g.quadraticCurveTo(cx - w * 0.2, y - 22, cx, y - 46); g.quadraticCurveTo(cx - w * 0.05, y - 14, cx - w * 0.55, y - 14); g.fill();
    }
    return;
  }
  const leaf = [
    null,
    ['#4f8a2b', '#6fab3b', '#98cf5c'],
    ['#2f641d', '#47862a', '#6aa93e'],
    ['#8a4a14', '#c2751f', '#e3a53a'],
  ][season];
  if (kind === 2) { // oak: bare in winter, turns in autumn
    g.strokeStyle = '#4e3725'; branch(cx, G0, -Math.PI / 2, 62, 16, leaf ? 2 : 4);
    if (!leaf) return;
    for (let k = 0; k < 11; k++) { const a = rnd() * Math.PI * 2, d = rnd() * 52; clump(cx + Math.cos(a) * d * 1.2, 72 + Math.sin(a) * d * 0.72, 30 + rnd() * 16, leaf); }
    if (fruit) { g.fillStyle = '#c9a227'; for (let k = 0; k < 26; k++) { g.beginPath(); g.ellipse(cx - 70 + rnd() * 140, 30 + rnd() * 90, 3.4, 4.6, 0, 0, 7); g.fill(); } }
    return;
  }
  // berry shrub
  g.strokeStyle = '#5a4630';
  for (let k = 0; k < 6; k++) branch(cx - 30 + k * 12, G0, -Math.PI / 2 + (k - 2.5) * 0.22, 40 + rnd() * 25, 4, leaf ? 0 : 2);
  if (!leaf) return;
  for (let k = 0; k < 9; k++) clump(cx - 70 + rnd() * 140, G0 - 34 - rnd() * 66, 30 + rnd() * 16, leaf);
  if (fruit) for (let k = 0; k < 38; k++) { g.fillStyle = rnd() < 0.7 ? '#b81f3a' : '#6b1f6e'; g.beginPath(); g.arc(cx - 82 + rnd() * 164, G0 - 20 - rnd() * 100, 4.6, 0, 7); g.fill(); }
}
