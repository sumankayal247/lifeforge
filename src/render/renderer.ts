import { Camera } from './camera';
import { TerrainCache } from './terrainCache';
import { SpriteAtlas, Anim, FRAMES, RATE, BOX, GROUND, MID } from './sprites';
import { SPECIES } from '../sim/species';
import { Snapshot, SNAP_STRIDE } from '../sim/protocol';
import { Action } from '../sim/actions';

/** Draw layer, kept behind one small interface so a WebGL2 instanced renderer can replace it later. */
/** width of the sprite box in world cells, per species (rabbit, deer, lion, fox) */
const SPRITE_CELLS = [2.1, 4.7, 5.1, 3.4];

export class Renderer {
  private g: CanvasRenderingContext2D; private terrain: TerrainCache | null = null; private atlas: SpriteAtlas;
  private worldW = 256; private worldH = 256; private prev = new Map<number, number>(); private prevData: Float32Array = new Float32Array(0); private prevCount = 0;
  private lastSeasonBin = -1; plant?: Float32Array; fert?: Float32Array; selected = 0; maxSprites = 3000; frameMs = 0;
  constructor(private canvas: HTMLCanvasElement) { this.g = canvas.getContext('2d')!; this.atlas = new SpriteAtlas(); }
  setWorld(w: number, h: number, elevation: Float32Array, water: Float32Array): void {
    this.worldW = w; this.worldH = h; this.terrain = new TerrainCache(w, h, elevation, water); this.lastSeasonBin = -1; this.terrain.bake(0.5);
  }
  setFields(plant: Float32Array, fert: Float32Array, season: number): void { this.plant = plant; this.fert = fert; this.terrain?.bake(season, plant, fert); this.lastSeasonBin = Math.floor(season * 24); }
  /** remember the previous snapshot so positions can be interpolated between 20 Hz updates */
  pushSnapshot(snap: Snapshot): void {
    // copy into renderer-owned buffers so the worker's transferred buffer can be recycled immediately
    const need = snap.count * SNAP_STRIDE; const swap = this.prevData;
    this.prevData = this.cur ?? new Float32Array(0); this.prevCount = this.curCount;
    const buf = swap.length >= need ? swap : new Float32Array(Math.max(need, swap.length * 2, 1024));
    buf.set(snap.data.subarray(0, need)); this.cur = buf; this.curCount = snap.count;
    this.prev.clear(); for (let k = 0; k < this.prevCount; k++) this.prev.set(this.prevData[k * SNAP_STRIDE], k);
  }
  private cur: Float32Array | null = null; private curCount = 0;
  /** nearest drawn creature id to a world point (for clicking) */
  pickLocal(x: number, y: number, r: number): number { const d = this.cur; if (!d) return 0; let best = 0, bd = r * r; for (let k = 0; k < this.curCount; k++) { const o = k * SNAP_STRIDE, dd = (d[o + 1] - x) ** 2 + (d[o + 2] - y) ** 2; if (dd < bd) { bd = dd; best = d[o]; } } return best; }
  position(id: number): { x: number; y: number } | null { const d = this.cur; if (!d) return null; for (let k = 0; k < this.curCount; k++) if (d[k * SNAP_STRIDE] === id) return { x: d[k * SNAP_STRIDE + 1], y: d[k * SNAP_STRIDE + 2] }; return null; }
  draw(snap: Snapshot, cam: Camera, alpha: number): void {
    const t0 = performance.now(); const g = this.g, cv = this.canvas;
    if (cv.width === 0 || cv.height === 0) return;
    g.setTransform(1, 0, 0, 1, 0, 0); g.fillStyle = '#0b1410'; g.fillRect(0, 0, cv.width, cv.height);
    if (this.terrain) {
      const a = cam.worldToScreen(0, 0); g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high';
      g.drawImage(this.terrain.canvas as CanvasImageSource, a.x, a.y, this.worldW * cam.zoom, this.worldH * cam.zoom);
    }
    const data = this.cur ?? snap.data, n = this.cur ? this.curCount : snap.count; const vis = cam.visible(this.worldW, this.worldH);
    const sprites = cam.zoom >= 6, margin = sprites ? 4 : 2, t = performance.now() / 1000;
    const near: { o: number; x: number; y: number; moving: boolean }[] = [];
    let ring: { x: number; y: number; r: number } | null = null;
    for (let k = 0; k < n; k++) {
      const o = k * SNAP_STRIDE; const id = data[o]; let x = data[o + 1], y = data[o + 2], moving = false;
      const pk = this.prev.get(id);
      if (pk !== undefined) {
        const po = pk * SNAP_STRIDE, dx = x - this.prevData[po + 1], dy = y - this.prevData[po + 2];
        moving = dx * dx + dy * dy > 0.0004;
        if (alpha < 1 && Math.abs(dx) < 4 && Math.abs(dy) < 4) { x = this.prevData[po + 1] + dx * alpha; y = this.prevData[po + 2] + dy * alpha; }
      }
      if (x < vis.x0 - margin || x > vis.x1 + margin || y < vis.y0 - margin || y > vis.y1 + margin) continue;
      const sp = data[o + 4], def = SPECIES[sp];
      const juvenile = data[o + 7] < def.adultAge / def.maxAge;
      const s = cam.worldToScreen(x, y);
      if (sprites && near.length < this.maxSprites) near.push({ o, x: s.x, y: s.y, moving });
      else {
        const px = Math.max(1.6, def.size * cam.zoom * (juvenile ? 0.7 : 1) * 0.9); g.fillStyle = def.color;
        g.fillRect(s.x - px / 2, s.y - px / 2, px, px);
      }
      if (id === this.selected) ring = { x: s.x, y: s.y, r: Math.max(8, SPRITE_CELLS[sp] * cam.zoom * (juvenile ? 0.21 : 0.32)) };
    }
    if (ring) { g.strokeStyle = '#fff'; g.lineWidth = 2; g.beginPath(); g.ellipse(ring.x, ring.y, ring.r, ring.r * 0.4, 0, 0, 7); g.stroke(); }
    near.sort((p, q) => p.y - q.y); // animals lower on screen stand in front
    for (const e of near) {
      const o = e.o, id = data[o], sp = data[o + 4], act = data[o + 5], raw = data[o + 6], def = SPECIES[sp];
      const ageShare = data[o + 7] / (def.adultAge / def.maxAge), young = ageShare < 1;
      const anim: Anim = e.moving ? (act === Action.Flee || act === Action.Hunt ? 'run' : 'walk')
        : act === Action.Rest ? 'rest' : act === Action.Graze || act === Action.Drink ? 'eat' : 'stand';
      const frames = FRAMES[anim], frame = Math.floor((t * RATE[anim] + id * 0.618) * frames) % frames;
      const size = SPRITE_CELLS[sp] * cam.zoom * (young ? 0.5 + 0.35 * ageShare : 1), k = size / BOX;
      g.save(); g.translate(e.x, e.y);
      if (Math.cos(data[o + 3]) < 0) g.scale(-1, 1);
      g.drawImage(this.atlas.get(sp, (raw & 64) !== 0, young, anim, frame), -MID * k, -GROUND * k, size, size);
      g.restore();
      if (raw & 8) { g.strokeStyle = 'rgba(155,227,106,.85)'; g.lineWidth = 1.5; g.beginPath(); g.ellipse(e.x, e.y, size * 0.28, size * 0.08, 0, 0, 7); g.stroke(); }
      if (raw & 2) { g.fillStyle = '#e04646'; g.beginPath(); g.arc(e.x, e.y - size * 0.7, Math.max(1.5, size * 0.022), 0, 7); g.fill(); }
    }
    this.weather(snap, cam);
    this.frameMs = performance.now() - t0;
  }
  /** day/night overlay, rain streaks from the real rainfall value, vignette when zoomed out */
  private weather(snap: Snapshot, cam: Camera): void {
    const g = this.g, w = this.canvas.width, h = this.canvas.height;
    const sun = Math.sin((snap.dayFraction - 0.25) * Math.PI * 2) * 0.5 + 0.5; const night = Math.max(0, 0.55 - sun * 1.1);
    if (night > 0.01) { g.fillStyle = `rgba(8,14,48,${(night * 0.55).toFixed(3)})`; g.fillRect(0, 0, w, h); }
    if (snap.rain > 0.8) {
      const n = Math.floor((snap.rain - 0.8) * 1500); g.strokeStyle = 'rgba(200,220,255,0.35)'; g.lineWidth = 1; g.beginPath();
      const t = performance.now() / 16; for (let k = 0; k < n; k++) { const x = ((k * 97 + t * 3) % w), y = ((k * 53 + t * 11) % h); g.moveTo(x, y); g.lineTo(x - 3, y + 9); }
      g.stroke();
    }
    if (cam.zoom < 6) { const gr = g.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.45, w / 2, h / 2, Math.max(w, h) * 0.75); gr.addColorStop(0, 'rgba(0,0,0,0)'); gr.addColorStop(1, 'rgba(0,0,0,0.35)'); g.fillStyle = gr; g.fillRect(0, 0, w, h); }
  }
  seasonBin(): number { return this.lastSeasonBin; }
}
