import { SPECIES } from '../sim/species';
/** Procedural animal sprites drawn once into small canvases (facing +x). Each species has stand, graze and rest poses. */
export type Pose = 0 | 1 | 2; // stand, graze (head down), rest (lying)
export class SpriteAtlas {
  private sheets: HTMLCanvasElement[][] = []; readonly px = 48;
  constructor() { for (let s = 0; s < SPECIES.length; s++) this.sheets.push([0, 1, 2].map(p => this.draw(s, p as Pose))); }
  get(species: number, pose: Pose): HTMLCanvasElement { return this.sheets[species][pose]; }
  private draw(sp: number, pose: Pose): HTMLCanvasElement {
    const c = document.createElement('canvas'); c.width = this.px; c.height = this.px; const g = c.getContext('2d')!;
    const col = SPECIES[sp].color, dark = shade(col, -0.35), light = shade(col, 0.25);
    g.translate(this.px / 2, this.px / 2); g.lineJoin = 'round'; g.lineCap = 'round';
    const rest = pose === 2, graze = pose === 1;
    const legs = (n: number, len: number, w: number, bodyW: number) => { g.strokeStyle = dark; g.lineWidth = w; for (let k = 0; k < n; k++) { const x = -bodyW + (2 * bodyW * k) / (n - 1); g.beginPath(); g.moveTo(x, 0); g.lineTo(x + (rest ? 0 : (k % 2 ? 1 : -1)), rest ? 2 : len); g.stroke(); } };
    if (sp === 0) { // rabbit
      legs(2, 5, 1.6, 6); g.fillStyle = col; ell(g, -1, rest ? 3 : 0, 9, 6.5); g.fill();
      g.fillStyle = light; ell(g, 8, graze ? 3 : -1, 5, 4.2); g.fill();
      g.fillStyle = col; ell(g, 6, graze ? -2 : -7, 1.8, 6); g.fill(); ell(g, 9, graze ? -2 : -7, 1.8, 6); g.fill();
      g.fillStyle = '#fff'; g.beginPath(); g.arc(-10, rest ? 2 : 0, 2.6, 0, 7); g.fill(); g.fillStyle = '#222'; g.beginPath(); g.arc(11, graze ? 2 : -2, 0.9, 0, 7); g.fill();
    } else if (sp === 1) { // deer
      legs(4, 11, 1.6, 8); g.fillStyle = col; ell(g, 0, rest ? 4 : -1, 12, 6); g.fill(); g.fillStyle = light; ell(g, 0, rest ? 6 : 2, 9, 2.6); g.fill();
      const hy = graze ? 6 : -9; g.strokeStyle = col; g.lineWidth = 3.6; g.beginPath(); g.moveTo(10, -3); g.lineTo(15, hy); g.stroke();
      g.fillStyle = col; ell(g, 17, hy, 4.4, 2.8); g.fill(); g.strokeStyle = dark; g.lineWidth = 1; g.beginPath(); g.moveTo(15, hy - 2); g.lineTo(13, hy - 7); g.moveTo(17, hy - 2); g.lineTo(18, hy - 8); g.stroke();
      g.fillStyle = '#fff'; g.beginPath(); g.arc(-12, -2, 1.6, 0, 7); g.fill();
    } else if (sp === 2) { // lion
      legs(4, 10, 2.4, 8); g.fillStyle = col; ell(g, -1, rest ? 4 : -1, 14, 7); g.fill();
      g.strokeStyle = col; g.lineWidth = 2.2; g.beginPath(); g.moveTo(-14, -2); g.quadraticCurveTo(-20, -8, -18, -14); g.stroke(); g.fillStyle = dark; g.beginPath(); g.arc(-18, -14, 2.2, 0, 7); g.fill();
      g.fillStyle = dark; g.beginPath(); g.arc(11, -2, 7.5, 0, 7); g.fill(); g.fillStyle = col; g.beginPath(); g.arc(13, -1, 5.5, 0, 7); g.fill();
      g.fillStyle = '#222'; g.beginPath(); g.arc(16, -2, 1, 0, 7); g.fill();
    } else { // fox
      legs(4, 8, 1.6, 6); g.fillStyle = col; ell(g, -1, rest ? 3 : 0, 9.5, 5); g.fill();
      g.fillStyle = col; g.beginPath(); g.moveTo(8, -3); g.lineTo(16, 1); g.lineTo(8, 4); g.closePath(); g.fill(); g.beginPath(); g.moveTo(8, -3); g.lineTo(9, -9); g.lineTo(12, -4); g.fill();
      g.fillStyle = col; ell(g, -14, -1, 7, 3); g.fill(); g.fillStyle = '#fff'; ell(g, -19, -1, 2.6, 2.4); g.fill();
      g.fillStyle = '#222'; g.beginPath(); g.arc(14, 0.5, 0.9, 0, 7); g.fill();
    }
    return c;
  }
}
function ell(g: CanvasRenderingContext2D, x: number, y: number, rx: number, ry: number) { g.beginPath(); g.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2); }
function shade(hex: string, f: number): string {
  const n = parseInt(hex.slice(1), 16); const ch = (v: number) => Math.max(0, Math.min(255, Math.round(v + (f > 0 ? (255 - v) * f : v * f))));
  return `rgb(${ch((n >> 16) & 255)},${ch((n >> 8) & 255)},${ch(n & 255)})`;
}
