import { RABBIT, DEER, LION, FOX, HUMAN } from '../sim/species';

/**
 * Procedural side-view animal sprites (facing +x): a small 2-bone leg rig, species-specific anatomy and fur.
 * Frames are drawn on first use and cached, so the per-frame cost is one drawImage.
 */
export type Anim = 'stand' | 'walk' | 'run' | 'eat' | 'rest';
export const FRAMES: Record<Anim, number> = { stand: 4, walk: 8, run: 8, eat: 4, rest: 4 };
/** cycles per second */
export const RATE: Record<Anim, number> = { stand: 0.35, walk: 1.2, run: 2.2, eat: 0.8, rest: 0.25 };

/** logical drawing box; feet stand on GROUND, the animal is centred on MID */
export const BOX = 340, GROUND = 290, MID = 176;
const PX = 224; // baked resolution

type G = CanvasRenderingContext2D;
interface Coat { fur: string; dark: string; light: string; belly: string; leg: string; sock: string }
interface Build {
  len: number; depth: number; leg: number; legW: number; coat: Coat;
  head: [number, number]; eat: [number, number]; rest: [number, number]; neckW: number;
}

const COATS: Coat[] = [
  { fur: '#8d7860', dark: '#5b4b3a', light: '#b5a288', belly: '#e2d8c6', leg: '#7d6a54', sock: '#a8967c' },
  { fur: '#9c6b3f', dark: '#5e3d21', light: '#c28f5d', belly: '#e6d3b0', leg: '#825632', sock: '#3b2a1b' },
  { fur: '#c89853', dark: '#8a622c', light: '#e6bf7d', belly: '#efdcb4', leg: '#b78746', sock: '#c89853' },
  { fur: '#c4591f', dark: '#7e3310', light: '#e58a45', belly: '#f4eee2', leg: '#a94a18', sock: '#241a16' },
];
const KIT_COAT: Coat = { fur: '#8a6a52', dark: '#4f3b2d', light: '#ab8a6e', belly: '#d8cbb8', leg: '#6d5341', sock: '#2b211c' };

function build(sp: number, young: boolean): Build {
  const coat = sp === FOX && young ? KIT_COAT : COATS[sp];
  if (sp === DEER) return { coat, len: 104, depth: young ? 36 : 42, leg: young ? 82 : 78, legW: young ? 6.5 : 8, neckW: 25, head: [78, -68], eat: [88, 74], rest: [70, -58] };
  if (sp === LION) return { coat, len: 118, depth: 48, leg: 58, legW: young ? 16 : 15, neckW: 37, head: [76, -28], eat: [88, 36], rest: [78, -30] };
  return { coat, len: 92, depth: 32, leg: young ? 38 : 45, legW: 7.5, neckW: 24, head: [66, -28], eat: [78, 34], rest: [63, -26] };
}

export class SpriteAtlas {
  private cache = new Map<string, HTMLCanvasElement>();
  /** any finished frame of the same animal, shown while the exact frame waits for its turn to be drawn */
  private fallback = new Map<string, HTMLCanvasElement>();
  private spent = 0;
  /** drawing new frames is capped per displayed frame, so zooming in never freezes */
  static BUDGET_MS = 4;
  newFrame(): void { this.spent = 0; }
  /** Draw the common frames ahead of time, a few milliseconds at a go. */
  prewarm(): void {
    const jobs: [number, boolean, boolean, Anim, number][] = [];
    for (const anim of ['stand', 'walk', 'eat', 'rest', 'run'] as Anim[]) for (const sp of [RABBIT, DEER, FOX, LION]) for (const male of sp === DEER || sp === LION ? [false, true] : [false])
      for (let f = 0; f < FRAMES[anim]; f++) jobs.push([sp, male, false, anim, f]);
    let i = 0;
    const work = () => {
      const t0 = performance.now();
      while (i < jobs.length && performance.now() - t0 < 6) { this.spent = 0; this.get(...jobs[i++]); }
      if (i < jobs.length) setTimeout(work, 30);
    };
    setTimeout(work, 300);
  }
  get(species: number, male: boolean, young: boolean, anim: Anim, frame: number, tool = 0, look = 0): HTMLCanvasElement | null {
    // deer (antlers), lions (mane) and people look different by sex
    const m = male && (species === HUMAN || (!young && (species === DEER || species === LION)));
    const skin = species === HUMAN ? look % SKINS.length : 0;
    const base = `${species}${m ? 'm' : 'f'}${young ? 'y' : 'a'}.${tool}.${skin}`, key = `${base}${anim}${frame}`;
    let c = this.cache.get(key);
    if (c) return c;
    if (this.spent > SpriteAtlas.BUDGET_MS) return this.fallback.get(base) ?? null;
    const t0 = performance.now();
    c = bake(species, m, young, anim, frame / FRAMES[anim], tool, SKINS[skin]);
    this.spent += performance.now() - t0;
    this.cache.set(key, c); this.fallback.set(base, c);
    return c;
  }
}

function bake(sp: number, male: boolean, young: boolean, anim: Anim, t: number, tool: number, skin: string): HTMLCanvasElement {
  const cv = document.createElement('canvas'); cv.width = PX; cv.height = PX;
  const g = cv.getContext('2d')!;
  g.scale(PX / BOX, PX / BOX); g.lineJoin = 'round'; g.lineCap = 'round';
  shadow(g, sp === RABBIT || sp === HUMAN ? 64 : sp === FOX ? 82 : 98);
  if (sp === HUMAN) human(g, male, young, anim, t, tool, skin);
  else if (sp === RABBIT) rabbit(g, young, anim, t);
  else quadruped(g, sp, male, young, anim, t);
  return cv;
}

function shadow(g: G, w: number): void {
  g.save(); g.translate(MID, GROUND + 2); g.scale(1, 0.16);
  const gr = g.createRadialGradient(0, 0, 0, 0, 0, w);
  gr.addColorStop(0, 'rgba(0,0,0,.42)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = gr; g.beginPath(); g.arc(0, 0, w, 0, 7); g.fill(); g.restore();
}
function oval(g: G, x: number, y: number, rx: number, ry: number, rot = 0): void {
  g.beginPath(); g.ellipse(x, y, rx, ry, rot, 0, Math.PI * 2);
}
/** short deterministic hair strokes inside the current path */
function fur(g: G, x0: number, y0: number, w: number, h: number, c: Coat, n: number): void {
  g.save(); g.clip(); g.lineWidth = 0.9;
  let s = 1234567;
  const rnd = () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
  for (let k = 0; k < n; k++) {
    const x = x0 + rnd() * w, y = y0 + rnd() * h, l = 3 + rnd() * 5, a = Math.PI + (rnd() - 0.3) * 0.8;
    g.strokeStyle = rnd() < 0.5 ? c.dark : c.light; g.globalAlpha = 0.22 + rnd() * 0.25;
    g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke();
  }
  g.restore();
}
function coatFill(g: G, c: Coat, top: number, bottom: number): CanvasGradient {
  const gr = g.createLinearGradient(0, top, 0, bottom);
  gr.addColorStop(0, c.dark); gr.addColorStop(0.22, c.fur); gr.addColorStop(0.7, c.light); gr.addColorStop(1, c.belly);
  return gr;
}
function eye(g: G, x: number, y: number, r: number, iris: string, slit = false): void {
  g.fillStyle = iris; oval(g, x, y, r, r * 0.85); g.fill();
  g.fillStyle = '#0c0907'; oval(g, x, y, slit ? r * 0.3 : r * 0.62, r * 0.7); g.fill();
  g.fillStyle = 'rgba(255,255,255,.9)'; oval(g, x + r * 0.3, y - r * 0.32, r * 0.24, r * 0.24); g.fill();
}

/** Two-bone leg from hip to foot; `bend` picks which way the middle joint points. */
function leg(g: G, hx: number, hy: number, fx: number, fy: number, len: number, w: number, bend: number, col: string, sock: string, hoof: boolean): void {
  const a = len * 0.52, b = len * 0.52;
  let dx = fx - hx, dy = fy - hy, d = Math.hypot(dx, dy);
  if (d > a + b - 0.5) { const s = (a + b - 0.5) / d; dx *= s; dy *= s; d = a + b - 0.5; fx = hx + dx; fy = hy + dy; }
  const along = (a * a - b * b + d * d) / (2 * d), off = Math.sqrt(Math.max(0, a * a - along * along)) * bend;
  const kx = hx + (dx / d) * along - (dy / d) * off, ky = hy + (dy / d) * along + (dx / d) * off;
  g.strokeStyle = col; g.lineWidth = w * 1.5; g.beginPath(); g.moveTo(hx, hy); g.lineTo(kx, ky); g.stroke();
  g.lineWidth = w; g.beginPath(); g.moveTo(kx, ky); g.lineTo(fx, fy - w * 0.4); g.stroke();
  if (sock !== col) {
    g.strokeStyle = sock; g.lineWidth = w;
    const s = hoof ? 0.86 : 0.35;
    g.beginPath(); g.moveTo(kx + (fx - kx) * s, ky + (fy - ky) * s); g.lineTo(fx, fy - w * 0.4); g.stroke();
  }
  g.fillStyle = sock;
  if (hoof) { g.beginPath(); g.moveTo(fx - w * 0.5, fy - w); g.lineTo(fx + w * 0.55, fy - w); g.lineTo(fx + w * 0.95, fy); g.lineTo(fx - w * 0.55, fy); g.fill(); }
  else { oval(g, fx + w * 0.35, fy - w * 0.38, w * 0.95, w * 0.48); g.fill(); }
}

function quadruped(g: G, sp: number, male: boolean, young: boolean, anim: Anim, t: number): void {
  const b = build(sp, young), c = b.coat, hoof = sp === DEER;
  const TAU = Math.PI * 2, rest = anim === 'rest', run = anim === 'run', moving = run || anim === 'walk';
  const breathe = Math.sin(t * TAU) * (rest ? 1.6 : 0.8);
  const bob = run ? Math.sin(t * TAU) * 6 : anim === 'walk' ? Math.sin(t * TAU * 2) * 1.6 : 0;
  const cx = MID - 14, cy = rest ? GROUND - b.depth * 0.5 : GROUND - b.leg - b.depth * 0.28 + bob;
  const pitch = run ? Math.sin(t * TAU + 1) * 0.07 : 0;
  const L = b.len / 2, D = b.depth / 2;
  const rot = (x: number, y: number): [number, number] => [cx + x * Math.cos(pitch) - y * Math.sin(pitch), cy + x * Math.sin(pitch) + y * Math.cos(pitch)];
  const stride = run ? b.leg * 0.55 : anim === 'walk' ? b.leg * 0.27 : 0, lift = run ? b.leg * 0.34 : b.leg * 0.15;
  const phases = run ? [0.08, 0.55, 0, 0.47] : [0, 0.25, 0.5, 0.75]; // far hind, far fore, near hind, near fore
  const drawLeg = (i: number) => {
    const fore = i % 2 === 1, far = i < 2;
    const [hx, hy] = rot((fore ? L * 0.7 : -L * 0.72) + (far ? 5 : 0), D * 0.35);
    const p = (t + phases[i]) * TAU;
    const fx = hx + (moving ? Math.cos(p) * stride : fore ? 2 : -4);
    const fy = GROUND - (far ? 3 : 0) - (moving ? Math.max(0, Math.sin(p)) * lift : 0);
    leg(g, hx, hy, fx, fy, GROUND - hy + (hoof ? 5 : 3), b.legW * (fore ? 0.92 : 1), fore ? (hoof ? -0.35 : -0.55) : 1, far ? c.dark : c.leg, far && sp !== FOX ? c.dark : c.sock, hoof);
  };
  if (!rest) { drawLeg(0); drawLeg(1); }

  tail(g, sp, c, ...rot(-L * 0.96, -D * 0.35), t, run, rest);

  // torso
  g.save(); g.translate(cx, cy); g.rotate(pitch);
  g.beginPath();
  g.moveTo(-L, -D * 0.45);
  g.bezierCurveTo(-L * 0.55, -D * 1.2, -L * 0.1, -D * 0.78, L * 0.35, -D * 0.88);
  g.bezierCurveTo(L * 0.75, -D * 1.18, L * 1.08, -D * 0.7, L * 1.06, D * 0.05);
  g.bezierCurveTo(L * 1.04, D * 0.95 + breathe, L * 0.55, D * 1.12 + breathe, L * 0.2, D * 0.95 + breathe);
  g.bezierCurveTo(-L * 0.25, D * 0.62 + breathe, -L * 0.6, D * 0.75, -L * 0.9, D * 0.55);
  g.bezierCurveTo(-L * 1.14, D * 0.3, -L * 1.14, -D * 0.15, -L, -D * 0.45);
  g.fillStyle = coatFill(g, c, -D, D * 1.1); g.fill();
  fur(g, -L * 1.1, -D * 1.1, L * 2.2, D * 2.2, c, 260);
  g.save(); g.clip();
  // haunch and shoulder muscle shading
  g.strokeStyle = c.dark; g.globalAlpha = 0.28; g.lineWidth = 3;
  g.beginPath(); g.arc(-L * 0.68, D * 0.2, D * 0.85, -1.9, 0.5); g.stroke();
  g.beginPath(); g.arc(L * 0.66, D * 0.25, D * 0.78, -2.3, -0.5); g.stroke();
  g.globalAlpha = 1;
  if (sp === DEER && young) { // fawn spots
    g.fillStyle = 'rgba(255,248,232,.9)';
    for (let k = 0; k < 22; k++) { oval(g, -L * 0.85 + ((k * 37) % 100) / 100 * L * 1.65, -D * 0.78 + ((k * 61) % 100) / 100 * D * 0.95, 2.6, 2); g.fill(); }
  }
  if (sp === LION && young) { // cubs are rosetted
    g.fillStyle = c.dark; g.globalAlpha = 0.3;
    for (let k = 0; k < 18; k++) { oval(g, -L * 0.8 + ((k * 43) % 100) / 100 * L * 1.6, -D * 0.6 + ((k * 67) % 100) / 100 * D * 1.1, 4, 3); g.fill(); }
    g.globalAlpha = 1;
  }
  g.restore();
  g.restore();

  if (rest) { // folded legs
    g.fillStyle = c.leg;
    oval(g, cx - L * 0.55, GROUND - b.legW * 0.75, L * 0.42, b.legW * 0.85, -0.08); g.fill();
    g.fillStyle = hoof ? c.sock : c.fur;
    oval(g, cx + L * (hoof ? 0.75 : 1.2), GROUND - b.legW * 0.55, L * (hoof ? 0.28 : 0.44), b.legW * 0.6); g.fill();
  } else { drawLeg(2); drawLeg(3); }

  // head position: blends between the pose target and small idle / gait motion
  let [ox, oy] = anim === 'eat' ? b.eat : rest ? b.rest : b.head;
  if (anim === 'eat') { oy = GROUND - cy - (sp === DEER ? 50 : sp === LION ? 46 : 43) + Math.sin(t * TAU) * 4; }
  else if (run) { ox += 8; oy += sp === DEER ? 18 : 8; }
  else { oy += Math.sin(t * TAU * (moving ? 2 : 1)) * (moving ? 2 : 1.2); }
  const hx = cx + ox, hy = cy + oy;
  const hr = anim === 'eat' ? 1.0 : run ? 0.12 : 0.28; // head pitch (nose-down)
  const [sx, sy] = rot(L * 0.72, -D * 0.25);
  const nl = Math.hypot(hx - sx, hy - sy) || 1, nx = -(hy - sy) / nl, ny = (hx - sx) / nl, w0 = b.neckW * 0.78, w1 = b.neckW * 0.42;
  g.beginPath();
  g.moveTo(sx + nx * w0, sy + ny * w0);
  g.quadraticCurveTo((sx + hx) / 2 + nx * w0 * 0.55, (sy + hy) / 2 + ny * w0 * 0.55, hx + nx * w1, hy + ny * w1);
  g.lineTo(hx - nx * w1, hy - ny * w1);
  g.quadraticCurveTo((sx + hx) / 2 - nx * w0 * 0.7, (sy + hy) / 2 - ny * w0 * 0.7, sx - nx * w0, sy - ny * w0);
  g.closePath();
  g.fillStyle = c.fur; g.fill(); fur(g, Math.min(sx, hx) - 25, Math.min(sy, hy) - 25, Math.abs(hx - sx) + 50, Math.abs(hy - sy) + 50, c, 70);
  if (sp === FOX) { // white throat and bib
    g.strokeStyle = c.belly; g.lineWidth = b.neckW * 0.42;
    g.beginPath(); g.moveTo(hx + nx * w1 * 0.7, hy + ny * w1 * 0.7); g.quadraticCurveTo((sx + hx) / 2 + nx * w0 * 0.45, (sy + hy) / 2 + ny * w0 * 0.45, sx + nx * w0 * 0.55 + 8, sy + ny * w0 * 0.55 + 8); g.stroke();
  }
  g.save(); g.translate(hx, hy); g.rotate(hr);
  const flick = Math.sin(t * TAU) * 0.08;
  if (sp === DEER) deerHead(g, c, male, young, flick);
  else if (sp === LION) lionHead(g, c, male, young, rest);
  else foxHead(g, c, young, flick);
  g.restore();
}

function tail(g: G, sp: number, c: Coat, x: number, y: number, t: number, run: boolean, rest: boolean): void {
  const sway = Math.sin(t * Math.PI * 2);
  g.save(); g.translate(x, y);
  if (sp === DEER) {
    g.rotate(run ? -1.0 : 0.55 + sway * 0.08);
    g.fillStyle = c.fur; oval(g, -10, 0, 15, 6.5); g.fill();
    g.fillStyle = '#fbf7ee'; oval(g, -11, 3, 12, 4); g.fill();
  } else if (sp === LION) {
    const ex = run ? -76 : rest ? -52 : -48, ey = run ? 2 : rest ? 26 : 56 + sway * 5;
    g.strokeStyle = c.fur; g.lineWidth = 6.5;
    g.beginPath(); g.moveTo(4, 0); g.quadraticCurveTo(ex * 0.75, ey * 0.2, ex, ey); g.stroke();
    g.fillStyle = '#3f2a15'; oval(g, ex, ey + 2, 11, 7, run ? 0 : 1.1); g.fill();
  } else {
    g.rotate(run ? 0.02 : rest ? -0.35 : -0.42 + sway * 0.07);
    g.beginPath();
    g.moveTo(4, -5); g.bezierCurveTo(-30, -26, -72, -22, -96, 0); g.bezierCurveTo(-72, 22, -28, 22, 4, 7); g.closePath();
    g.fillStyle = coatFill(g, c, -20, 20); g.fill(); fur(g, -96, -22, 100, 44, c, 130);
    g.save(); g.clip(); g.fillStyle = '#fbf7ee'; oval(g, -94, 0, 24, 24); g.fill(); g.restore();
  }
  g.restore();
}

function deerHead(g: G, c: Coat, male: boolean, young: boolean, flick: number): void {
  const s = young ? 0.92 : 1; g.scale(s, s);
  const ear = (x: number, rot: number, col: string) => {
    g.save(); g.translate(x, -12); g.rotate(rot);
    g.fillStyle = col; oval(g, 0, -17, 7.5, 19); g.fill();
    g.fillStyle = '#d8b595'; oval(g, 1, -16, 4, 13); g.fill(); g.restore();
  };
  const antler = (x: number, col: string) => {
    g.strokeStyle = col; g.lineWidth = 3.6;
    g.beginPath(); g.moveTo(x, -13); g.bezierCurveTo(x - 20, -46, x - 6, -74, x + 16, -84);
    g.moveTo(x - 8, -34); g.quadraticCurveTo(x + 8, -42, x + 22, -38);
    g.moveTo(x - 10, -53); g.quadraticCurveTo(x + 6, -63, x + 23, -61);
    g.moveTo(x - 3, -71); g.quadraticCurveTo(x - 12, -84, x - 9, -93); g.stroke();
  };
  if (male) antler(9, '#8c7a5c');
  ear(1, -0.15 + flick, c.dark);
  g.beginPath();
  g.moveTo(-16, -8); g.bezierCurveTo(-4, -22, 16, -19, 30, -8);
  g.bezierCurveTo(46, -2, 58, 2, 58, 11); g.bezierCurveTo(58, 22, 44, 23, 26, 19);
  g.bezierCurveTo(6, 23, -12, 17, -17, 7); g.closePath();
  g.fillStyle = coatFill(g, c, -20, 24); g.fill(); fur(g, -17, -20, 75, 42, c, 60);
  g.fillStyle = c.belly; oval(g, 40, 17, 14, 4.5); g.fill();
  g.fillStyle = '#17110d'; oval(g, 55, 8, 6, 5.5); g.fill();
  eye(g, 13, -4, 4.6, '#3b2414');
  if (male) antler(0, '#cdbb95');
  ear(-9, -0.75 - flick, c.fur);
}

function lionHead(g: G, c: Coat, male: boolean, young: boolean, rest: boolean): void {
  if (male) {
    g.save();
    const gr = g.createRadialGradient(-6, 0, 12, -10, 6, 66);
    gr.addColorStop(0, '#9b6a2c'); gr.addColorStop(0.55, '#6e4318'); gr.addColorStop(1, '#3b230c');
    g.fillStyle = gr; g.beginPath();
    for (let k = 0; k <= 36; k++) {
      const a = (k / 36) * Math.PI * 2, r = 56 + (k % 2 ? 9 : 0) + (Math.sin(a) > 0 ? 8 : 0);
      g.lineTo(-10 + Math.cos(a) * r * 0.92, 5 + Math.sin(a) * r);
    }
    g.closePath(); g.fill();
    fur(g, -68, -58, 116, 132, { ...c, dark: '#2c1906', light: '#c18a3c' }, 240);
    g.restore();
  }
  const s = young ? 1.06 : 1; g.scale(s, s);
  const ear = (x: number, y: number, col: string) => {
    g.fillStyle = col; oval(g, x, y, 11, 12); g.fill();
    g.fillStyle = '#4a2f1a'; oval(g, x + 1, y + 1, 6, 7); g.fill();
  };
  ear(12, -30, c.dark);
  g.beginPath();
  g.moveTo(-22, -16); g.bezierCurveTo(-10, -34, 20, -33, 34, -18);
  g.bezierCurveTo(52, -13, 62, -4, 61, 10); g.bezierCurveTo(60, 28, 42, 33, 24, 28);
  g.bezierCurveTo(0, 33, -22, 22, -26, 4); g.closePath();
  g.fillStyle = coatFill(g, c, -32, 32); g.fill(); fur(g, -26, -32, 88, 64, c, 100);
  g.fillStyle = c.belly; oval(g, 45, 15, 19, 14); g.fill();
  g.fillStyle = '#3a211c'; g.beginPath(); g.moveTo(49, -5); g.lineTo(63, -3); g.lineTo(57, 8); g.closePath(); g.fill();
  g.strokeStyle = '#3a211c'; g.lineWidth = 2; g.beginPath(); g.moveTo(57, 8); g.lineTo(54, 18); g.quadraticCurveTo(43, 25, 31, 17); g.stroke();
  g.strokeStyle = 'rgba(255,255,255,.75)'; g.lineWidth = 0.9;
  for (let k = -1; k <= 1; k++) { g.beginPath(); g.moveTo(47, 12 + k * 4); g.quadraticCurveTo(66, 9 + k * 9, 82, 12 + k * 14); g.stroke(); }
  if (rest) { g.strokeStyle = '#3a2410'; g.lineWidth = 2.2; g.beginPath(); g.moveTo(18, -7); g.quadraticCurveTo(25, -3, 32, -7); g.stroke(); }
  else eye(g, 25, -8, 5.6, '#d99a1e');
  ear(-12, -28, c.fur);
}

function foxHead(g: G, c: Coat, young: boolean, flick: number): void {
  const s = young ? 1.04 : 1, nose = young ? 46 : 57; g.scale(s, s);
  const ear = (x: number, rot: number, col: string) => {
    g.save(); g.translate(x, -14); g.rotate(rot);
    g.fillStyle = col; g.beginPath(); g.moveTo(-12, 3); g.quadraticCurveTo(-7, -25, 1, -36); g.quadraticCurveTo(10, -22, 13, 3); g.closePath(); g.fill();
    g.fillStyle = '#ead9c4'; g.beginPath(); g.moveTo(-6, 1); g.quadraticCurveTo(-3, -16, 1, -25); g.quadraticCurveTo(6, -14, 7, 1); g.closePath(); g.fill();
    g.fillStyle = c.sock; g.beginPath(); g.moveTo(-4, -26); g.lineTo(1, -36); g.lineTo(6, -26); g.closePath(); g.fill(); g.restore();
  };
  ear(10, 0.12 + flick, c.dark);
  g.beginPath();
  g.moveTo(-18, -9); g.bezierCurveTo(-5, -23, 15, -20, 26, -9);
  g.lineTo(nose, 4); g.bezierCurveTo(nose + 3, 10, nose - 1, 14, nose - 7, 14);
  g.bezierCurveTo(26, 22, -6, 25, -19, 9); g.closePath();
  g.fillStyle = coatFill(g, c, -21, 22); g.fill(); fur(g, -19, -20, 76, 42, c, 70);
  g.save(); g.clip(); g.fillStyle = c.belly;
  g.beginPath(); g.moveTo(-20, 8); g.quadraticCurveTo(12, 1, nose + 4, 8); g.lineTo(nose + 4, 30); g.lineTo(-20, 30); g.closePath(); g.fill(); g.restore();
  g.fillStyle = '#0f0b09'; oval(g, nose, 6, 5.2, 4.6); g.fill();
  eye(g, 15, -5, 4.3, '#e2a228', true);
  ear(-8, -0.22 - flick, c.fur);
}

function rabbit(g: G, young: boolean, anim: Anim, t: number): void {
  const c = COATS[RABBIT], TAU = Math.PI * 2;
  const moving = anim === 'walk' || anim === 'run', rest = anim === 'rest', eat = anim === 'eat';
  const air = moving ? Math.max(0, Math.sin(t * TAU)) : 0, run = anim === 'run';
  const lift = air * (run ? 54 : 28), stretch = 1 + air * (run ? 0.28 : 0.14);
  const breathe = moving ? 0 : Math.sin(t * TAU) * 1.3;
  g.save(); g.translate(MID - 8, GROUND - lift);
  if (young) g.scale(0.92, 0.92);
  g.rotate(moving ? -Math.cos(t * TAU) * (run ? 0.2 : 0.12) : 0);
  // far hind foot and far fore leg
  g.fillStyle = c.dark;
  oval(g, -20 - air * 34, -6 + air * 8, 34, 8, -air * 0.55); g.fill();
  leg(g, 38 * stretch, -40, 46 + air * 30, -2 - air * 12, 42, 10, -0.3, c.dark, c.dark, false);
  // body
  g.beginPath();
  g.moveTo(-58 * stretch, -38);
  g.bezierCurveTo(-64 * stretch, -98 / stretch, 8, -104 / stretch, 40 * stretch, -76);
  g.bezierCurveTo(70 * stretch, -62, 66 * stretch, -20, 38 * stretch, -16 + breathe);
  g.bezierCurveTo(8, -2 + breathe, -30, -2, -48 * stretch, -10);
  g.bezierCurveTo(-62 * stretch, -16, -64 * stretch, -26, -58 * stretch, -38);
  g.fillStyle = coatFill(g, c, -95, 0); g.fill(); fur(g, -66 * stretch, -100, 136 * stretch, 100, c, 230);
  // tail
  g.fillStyle = '#fbf8f1'; oval(g, -65 * stretch, -40, 17, 16); g.fill();
  // haunch
  g.beginPath(); g.ellipse(-26 - air * 18, -40, 39, 36, -0.3 - air * 0.5, 0, TAU);
  g.fillStyle = coatFill(g, c, -78, 0); g.fill(); fur(g, -66, -78, 82, 76, c, 110);
  g.fillStyle = c.leg;
  oval(g, 2 - air * 62, -7 + air * 4, 41, 10, -air * 0.7); g.fill();
  leg(g, 31 * stretch, -37, 34 + air * 38, -1 - air * 16, 39, 11, -0.3, c.leg, c.sock, false);
  // head
  const hx = (eat ? 72 : 60) * stretch, hy = eat ? -37 + Math.sin(t * TAU) * 3 : rest ? -74 : -92;
  g.save(); g.translate(hx, hy); g.rotate(eat ? 0.75 : run ? 0.2 : 0.1);
  const earRot = run ? -1.25 : rest ? -0.95 : eat ? -0.95 : -0.28;
  const ear = (x: number, rot: number, col: string) => {
    g.save(); g.translate(x, -22); g.rotate(rot);
    g.fillStyle = col; oval(g, 0, -40, 13, young ? 38 : 46); g.fill();
    g.fillStyle = '#dcaa9e'; oval(g, 1, -39, 6.5, young ? 28 : 35); g.fill(); g.restore();
  };
  ear(8, earRot + 0.2, c.dark);
  g.beginPath();
  g.moveTo(-28, -18); g.bezierCurveTo(-12, -40, 26, -34, 44, -12);
  g.bezierCurveTo(56, 2, 52, 22, 32, 26); g.bezierCurveTo(4, 35, -28, 24, -33, 2); g.closePath();
  g.fillStyle = coatFill(g, c, -36, 30); g.fill(); fur(g, -33, -36, 86, 66, c, 90);
  g.fillStyle = c.belly; oval(g, 30, 17, 21, 12); g.fill();
  g.fillStyle = '#c9807a'; oval(g, 49, 0, 6, 5 + Math.sin(t * TAU * 3) * 1.2); g.fill();
  if (rest && t > 0.55) { g.strokeStyle = '#2a1d14'; g.lineWidth = 2.6; g.beginPath(); g.moveTo(8, -7); g.quadraticCurveTo(17, -2, 26, -7); g.stroke(); }
  else eye(g, 17, -9, 8, '#2b1a10');
  g.strokeStyle = 'rgba(255,255,255,.8)'; g.lineWidth = 1;
  for (let k = -1; k <= 1; k++) { g.beginPath(); g.moveTo(40, 9 + k * 4); g.quadraticCurveTo(58, 8 + k * 10, 76, 12 + k * 16); g.stroke(); }
  ear(-10, earRot - 0.08, c.fur);
  g.restore();
  g.restore();
}

const SKINS = ['#8d5a3b', '#a9714b', '#6f432b', '#c08a62'];
/** A person, side view. tool: 0 nothing, 1 a bundle of food on the back, 2 a hunting spear. */
function human(g: G, male: boolean, young: boolean, anim: Anim, t: number, tool: number, skin: string): void {
  const TAU = Math.PI * 2, run = anim === 'run', moving = run || anim === 'walk', sit = anim === 'rest', work = anim === 'eat';
  const hair = '#191210', hide = male ? '#8a6a43' : '#a4572f', hideDark = male ? '#5f472b' : '#713b1f';
  const s = young ? 0.92 : 1, legL = young ? 78 : 96, torso = young ? 66 : 76, headR = young ? 27 : 23;
  const bob = moving ? Math.abs(Math.sin(t * TAU)) * (run ? 9 : 3) : Math.sin(t * TAU) * 0.8;
  const hipX = MID - (work ? 28 : 6), hipY = sit ? GROUND - 30 : GROUND - legL - bob + (work ? 14 : 0);
  const lean = run ? 0.38 : work ? 1.15 + Math.sin(t * TAU) * 0.12 : sit ? 0.12 : moving ? 0.1 : 0;
  const shX = hipX + Math.sin(lean) * torso * s, shY = hipY - Math.cos(lean) * torso * s;
  const limb = (x: number, y: number, fx: number, fy: number, len: number, w: number, bend: number, col: string) => {
    const a = len * 0.52;
    let dx = fx - x, dy = fy - y, d = Math.hypot(dx, dy) || 1;
    if (d > 2 * a - 0.5) { const q = (2 * a - 0.5) / d; dx *= q; dy *= q; d = 2 * a - 0.5; fx = x + dx; fy = y + dy; }
    const off = Math.sqrt(Math.max(0, a * a - (d * d) / 4)) * bend;
    const kx = x + dx / 2 - (dy / d) * off, ky = y + dy / 2 + (dx / d) * off;
    g.strokeStyle = col; g.lineWidth = w * 1.25; g.beginPath(); g.moveTo(x, y); g.lineTo(kx, ky); g.stroke();
    g.lineWidth = w; g.beginPath(); g.moveTo(kx, ky); g.lineTo(fx, fy); g.stroke();
    return [fx, fy] as const;
  };
  const stride = run ? 62 : moving ? 34 : 0, lift = run ? 44 : 18;
  const leg = (p: number, col: string) => {
    let fx: number, fy: number;
    if (sit) { fx = hipX + 74 + p * 16; fy = GROUND - 4; }
    else if (moving) { const a = (t + p * 0.5) * TAU; fx = hipX + Math.cos(a) * stride; fy = GROUND - Math.max(0, Math.sin(a)) * lift; }
    else { fx = hipX + (p ? 14 : -10); fy = GROUND; }
    const [x, y] = limb(hipX, hipY, fx, fy, legL, 17, sit ? -0.9 : -0.35, col);
    g.fillStyle = col; oval(g, x + 11, y - 5, 19, 8); g.fill();
  };
  const arm = (p: number, col: string) => {
    const L = (young ? 66 : 82);
    let hx: number, hy: number;
    if (work) { hx = shX + 22 + p * 14 + Math.sin(t * TAU + p * 2) * 10; hy = GROUND - 14 - p * 8; }
    else if (sit) { hx = shX + 56; hy = shY + 58; }
    else if (moving) { const a = (t + p * 0.5 + 0.5) * TAU; hx = shX + Math.cos(a) * (run ? 54 : 30); hy = shY + L - 12 - (run ? 30 : 6) + Math.sin(a) * 10; }
    else if (tool === 2 && p === 1) { hx = shX + 40; hy = shY + 30; }
    else { hx = shX + (p ? 12 : -8); hy = shY + L - 6; }
    const [x, y] = limb(shX, shY + 10, hx, hy, L, 13, work ? -0.2 : 0.35, col);
    g.fillStyle = col; oval(g, x, y, 9, 9); g.fill();
    return [x, y] as const;
  };
  leg(0, shade(skin, -0.25));
  arm(0, shade(skin, -0.25));
  if (tool === 1) { // bundle on the back
    g.save(); g.translate(shX - 38, shY + 30); g.rotate(lean);
    g.fillStyle = '#b08d57'; oval(g, 0, 0, 34, 42); g.fill();
    g.strokeStyle = '#6b5130'; g.lineWidth = 4; g.beginPath(); g.moveTo(-28, -10); g.lineTo(32, 12); g.stroke();
    g.fillStyle = '#7e3f5d'; oval(g, -6, -38, 9, 9); g.fill(); oval(g, 10, -36, 8, 8); g.fill();
    g.fillStyle = '#4f7a35'; oval(g, 0, -48, 16, 8, -0.4); g.fill();
    g.restore();
  }
  // torso and clothing
  g.save(); g.translate(hipX, hipY); g.rotate(lean); g.scale(s, s);
  g.fillStyle = skin; g.beginPath(); g.roundRect(-23, -torso, 48, torso + 8, 20); g.fill();
  g.beginPath();
  if (male) { g.moveTo(-27, -20); g.lineTo(28, -20); g.lineTo(34, 30); g.lineTo(-31, 28); }
  else { g.moveTo(-24, -torso + 14); g.lineTo(27, -torso + 26); g.lineTo(37, 42); g.lineTo(-34, 39); }
  g.closePath(); g.fillStyle = hide; g.fill();
  fur(g, -36, -torso, 74, torso + 44, { fur: hide, dark: hideDark, light: '#d0a46c', belly: hide, leg: hide, sock: hide }, 90);
  g.restore();
  leg(1, skin);
  // head
  g.save(); g.translate(shX + Math.sin(lean) * 34 + 4, shY - Math.cos(lean) * 34); g.rotate(lean * 0.55); g.scale(s, s);
  if (!male) { g.fillStyle = hair; oval(g, -14, 8, 27, 36, 0.25); g.fill(); }
  g.fillStyle = skin; oval(g, 0, 0, headR, headR * 1.12); g.fill();
  oval(g, headR - 1, 5, 8, 7); g.fill(); // nose
  g.fillStyle = hair; g.beginPath(); g.ellipse(-3, -7, headR + 3, headR * 0.95, -0.15, Math.PI * 0.82, Math.PI * 1.93); g.closePath(); g.fill();
  if (male && !young) { g.globalAlpha = 0.75; g.beginPath(); g.ellipse(5, 17, 19, 12, 0, 0, Math.PI); g.fill(); g.globalAlpha = 1; }
  g.fillStyle = shade(skin, -0.18); oval(g, -6, 4, 6, 9); g.fill(); // ear
  if (sit && t > 0.6) { g.strokeStyle = '#120c09'; g.lineWidth = 2.5; g.beginPath(); g.moveTo(7, -2); g.quadraticCurveTo(12, 2, 17, -2); g.stroke(); }
  else eye(g, 12, -3, 4.2, '#2a1a10');
  g.strokeStyle = '#3a1f17'; g.lineWidth = 2.2; g.beginPath(); g.moveTo(9, 15); g.quadraticCurveTo(15, 18, 20, 13); g.stroke();
  g.restore();
  const [ax, ay] = arm(1, skin);
  if (tool === 2) {
    g.save(); g.translate(ax, ay); g.rotate(run ? -0.15 : -1.15);
    g.strokeStyle = '#7a5a33'; g.lineWidth = 6; g.beginPath(); g.moveTo(-95, 0); g.lineTo(118, 0); g.stroke();
    g.fillStyle = '#9aa0a3'; g.beginPath(); g.moveTo(114, -11); g.lineTo(156, 0); g.lineTo(114, 11); g.closePath(); g.fill();
    g.restore();
  }
}
function shade(hex: string, f: number): string {
  const n = parseInt(hex.slice(1), 16), ch = (v: number) => Math.round(v + (f > 0 ? (255 - v) * f : v * f));
  return '#' + ((1 << 24) | (ch((n >> 16) & 255) << 16) | (ch((n >> 8) & 255) << 8) | ch(n & 255)).toString(16).slice(1);
}
