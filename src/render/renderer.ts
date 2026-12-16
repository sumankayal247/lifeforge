import { Camera } from './camera';
import { TerrainCache } from './terrainCache';
import { SpriteAtlas, Anim, FRAMES, RATE, BOX, GROUND, MID } from './sprites';
import { SPECIES, HUMAN } from '../sim/species';
import { Snapshot, SNAP_STRIDE, CAMP_STRIDE } from '../sim/protocol';
import { Action } from '../sim/actions';
import { Seating, campClearing } from './seating';
import { TreeAtlas, TREE_CELLS, TREE_BOX, TREE_GROUND, canopyAlpha } from './trees';

/** Draw layer, kept behind one small interface so a WebGL2 instanced renderer can replace it later. */
/** width of the sprite box in world cells, per species (rabbit, deer, lion, fox) */
const SPRITE_CELLS = [2.1, 4.7, 5.1, 3.4, 4.0];
/** below this many pixels of sprite box an animal is drawn as a dot: the detail would not be visible anyway */
const MIN_SPRITE_PX = 30;
/** ground covered by one full gait cycle, in cells, so the legs match the speed over the ground */
const STRIDE_CELLS = [0.8, 1.6, 1.8, 1.2, 1.1];
interface Look { x: number; y: number; face: number; phase: number; seen: number }

export class Renderer {
  private g: CanvasRenderingContext2D; private terrain: TerrainCache | null = null; private atlas: SpriteAtlas;
  private worldW = 256; private worldH = 256; private prev = new Map<number, number>(); private prevData: Float32Array = new Float32Array(0); private prevCount = 0;
  private lastSeasonBin = -1; private looks = new Map<number, Look>(); private frameNo = 0; private lastDraw = 0;
  private seating = new Seating();
  private trees = new TreeAtlas(); private flora: Float32Array = new Float32Array(0);
  setFlora(f: Float32Array): void { this.flora = f; }
  /** forget all motion history (new world or loaded save) */
  reset(): void { this.looks.clear(); this.prev.clear(); this.cur = null; this.curCount = 0; this.prevCount = 0; } plant?: Float32Array; fert?: Float32Array; selected = 0; maxSprites = 3000; frameMs = 0;
  constructor(private canvas: HTMLCanvasElement) { this.g = canvas.getContext('2d')!; this.atlas = new SpriteAtlas(); this.atlas.prewarm(); }
  setWorld(w: number, h: number, elevation: Float32Array, water: Float32Array): void {
    this.worldW = w; this.worldH = h; this.terrain = new TerrainCache(w, h, elevation, water); this.lastSeasonBin = -1; this.terrain.bake(0.5);
  }
  setFields(plant: Float32Array, fert: Float32Array, season: number): void { this.plant = plant; this.fert = fert; this.terrain?.bake(season, plant, fert); this.lastSeasonBin = Math.floor(season * 24); }
  /** remember the previous snapshot so positions can be interpolated between 20 Hz updates */
  pushSnapshot(snap: Snapshot, newTick: boolean): void {
    // copy into renderer-owned buffers so the worker's transferred buffer can be recycled immediately
    const need = snap.count * SNAP_STRIDE;
    if (!newTick && this.cur) { // same tick again (spawn, cull, or just a repeat): replace in place, keep the previous tick
      if (this.cur.length < need) this.cur = new Float32Array(need * 2);
      this.cur.set(snap.data.subarray(0, need)); this.curCount = snap.count; return;
    }
    const swap = this.prevData;
    this.prevData = this.cur ?? new Float32Array(0); this.prevCount = this.curCount;
    const buf = swap.length >= need ? swap : new Float32Array(Math.max(need, swap.length * 2, 1024));
    buf.set(snap.data.subarray(0, need)); this.cur = buf; this.curCount = snap.count;
    this.prev.clear(); for (let k = 0; k < this.prevCount; k++) this.prev.set(this.prevData[k * SNAP_STRIDE], k);
  }
  private cur: Float32Array | null = null; private curCount = 0;
  /** nearest drawn creature id to a world point (for clicking) */
  pickLocal(x: number, y: number, r: number): number { const d = this.cur; if (!d) return 0; let best = 0, bd = r * r; for (let k = 0; k < this.curCount; k++) { const o = k * SNAP_STRIDE, seat = this.seating.at.get(d[o]), dd = ((seat?.x ?? d[o + 1]) - x) ** 2 + ((seat?.y ?? d[o + 2]) - y) ** 2; if (dd < bd) { bd = dd; best = d[o]; } } return best; }
  idsOf(species: number): number[] { const d = this.cur, out: number[] = []; if (d) for (let k = 0; k < this.curCount; k++) if (d[k * SNAP_STRIDE + 4] === species) out.push(d[k * SNAP_STRIDE]); return out; }
  position(id: number): { x: number; y: number } | null { const d = this.cur; if (!d) return null; for (let k = 0; k < this.curCount; k++) if (d[k * SNAP_STRIDE] === id) return { x: d[k * SNAP_STRIDE + 1], y: d[k * SNAP_STRIDE + 2] }; return null; }
  draw(snap: Snapshot, cam: Camera, alpha: number): void {
    const t0 = performance.now(); const g = this.g, cv = this.canvas;
    if (cv.width === 0 || cv.height === 0) return;
    g.setTransform(1, 0, 0, 1, 0, 0); g.fillStyle = '#0b1410'; g.fillRect(0, 0, cv.width, cv.height);
    if (this.terrain) {
      // only the visible part of the terrain is scaled; drawing the whole map at high zoom is very slow
      const v = cam.visible(this.worldW, this.worldH), x0 = Math.max(0, v.x0 - 1), y0 = Math.max(0, v.y0 - 1), x1 = Math.min(this.worldW, v.x1 + 1), y1 = Math.min(this.worldH, v.y1 + 1);
      if (x1 > x0 && y1 > y0) {
        const a = cam.worldToScreen(x0, y0); g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'low';
        g.drawImage(this.terrain.canvas as CanvasImageSource, x0, y0, x1 - x0, y1 - y0, a.x, a.y, (x1 - x0) * cam.zoom, (y1 - y0) * cam.zoom);
      }
    }
    // until a snapshot has been copied in there is nothing safe to draw: snap.data belongs to the worker again
    const data = this.cur ?? new Float32Array(0), n = this.cur ? this.curCount : 0; const vis = cam.visible(this.worldW, this.worldH);
    const margin = cam.zoom >= 6 ? 4 : 2, t = performance.now() / 1000;
    this.atlas.newFrame();
    const near: { o: number; x: number; y: number; look: Look; moving: boolean; speed: number }[] = [];
    const nowMs = performance.now(), dt = Math.min(100, nowMs - this.lastDraw || 16); this.lastDraw = nowMs; this.frameNo++;
    const follow = 1 - Math.exp(-dt / 140);
    let ring: { x: number; y: number; r: number } | null = null;
    this.seating.update(data, n, snap.camps ?? []);
    for (let k = 0; k < n; k++) {
      const o = k * SNAP_STRIDE; const id = data[o]; let x = data[o + 1], y = data[o + 2], moving = false;
      const pk = this.prev.get(id);
      if (pk !== undefined) {
        const po = pk * SNAP_STRIDE, dx = x - this.prevData[po + 1], dy = y - this.prevData[po + 2];
        moving = dx * dx + dy * dy > 0.0004;
        if (alpha < 1 && Math.abs(dx) < 12 && Math.abs(dy) < 12) { x = this.prevData[po + 1] + dx * alpha; y = this.prevData[po + 2] + dy * alpha; }
      }
      if (x < vis.x0 - margin || x > vis.x1 + margin || y < vis.y0 - margin || y > vis.y1 + margin) continue;
      const sp = data[o + 4], def = SPECIES[sp];
      if (data[o + 5] === Action.Underground) { // out of sight: only the hole shows
        if (cam.zoom >= 6) { const h = cam.worldToScreen(x, y), r = cam.zoom * (sp === 3 ? 0.55 : 0.38); g.fillStyle = 'rgba(120,96,64,.85)'; g.beginPath(); g.ellipse(h.x, h.y, r * 1.5, r * 0.75, 0, 0, 7); g.fill(); g.fillStyle = '#1b130b'; g.beginPath(); g.ellipse(h.x, h.y, r, r * 0.45, 0, 0, 7); g.fill(); }
        continue;
      }
      const juvenile = data[o + 7] < def.adultAge / def.maxAge;
      const seat = sp === HUMAN && SPRITE_CELLS[sp] * cam.zoom >= MIN_SPRITE_PX ? this.seating.at.get(id) : undefined;
      if (seat) { x = seat.x; y = seat.y; }
      const s = cam.worldToScreen(x, y);
      if (SPRITE_CELLS[sp] * cam.zoom >= MIN_SPRITE_PX && (sp === HUMAN || near.length < this.maxSprites)) {
        let L = this.looks.get(id);
        if (!L) { L = { x, y, face: Math.cos(data[o + 3]) < 0 ? -1 : 1, phase: (id * 0.618) % 1, seen: 0 }; this.looks.set(id, L); }
        let mx = (x - L.x) * follow, my = (y - L.y) * follow;
        if (Math.abs(x - L.x) > 14 || Math.abs(y - L.y) > 14) { L.x = x; L.y = y; mx = my = 0; } else { L.x += mx; L.y += my; }
        const step = Math.hypot(mx, my), speed = (step / dt) * 1000; // cells per second on screen
        if (Math.abs(mx) > step * 0.3 && speed > 0.01) L.face = mx < 0 ? -1 : 1; // only turn round for real sideways travel
        L.phase += Math.min(step / STRIDE_CELLS[sp], (dt / 1000) * 3.5);
        if (seat) { // walk to the seat, then sit facing the fire
          moving = Math.hypot(x - L.x, y - L.y) > 0.25;
          if (!moving && Math.abs(seat.fireX - x) > 0.3) L.face = seat.fireX < x ? -1 : 1;
        }
        L.seen = this.frameNo;
        const p = cam.worldToScreen(L.x, L.y);
        near.push({ o, x: p.x, y: p.y, look: L, moving: moving && speed > 0.012, speed });
      }
      else if (sp === HUMAN) { // people stay easy to find from far away
        const r = Math.max(2.6, cam.zoom * 0.55); g.fillStyle = def.color; g.strokeStyle = '#fff'; g.lineWidth = 1;
        g.beginPath(); g.arc(s.x, s.y, r, 0, 7); g.fill(); g.stroke();
      } else {
        const px = Math.max(1.6, def.size * cam.zoom * (juvenile ? 0.7 : 1) * 0.9); g.fillStyle = def.color;
        g.fillRect(s.x - px / 2, s.y - px / 2, px, px);
      }
      if (id === this.selected) ring = { x: s.x, y: s.y, r: Math.max(8, SPRITE_CELLS[sp] * cam.zoom * (juvenile ? 0.21 : 0.32)) };
    }
    this.drawBodies(snap, cam);
    this.drawCamps(snap, cam, t);
    if (ring) { g.strokeStyle = '#fff'; g.lineWidth = 2; g.beginPath(); g.ellipse(ring.x, ring.y, ring.r, ring.r * 0.4, 0, 0, 7); g.stroke(); }
    near.sort((p, q) => (data[p.o + 5] === Action.Carried ? 1 : 0) - (data[q.o + 5] === Action.Carried ? 1 : 0) || p.y - q.y);
    // trees and shrubs: dots from far away, sprites up close, interleaved with the animals so things pass behind trunks
    const fl = this.flora, woods: number[] = [];
    const treeSprites = cam.zoom >= 5.5;
    for (let q = 0; q < fl.length; q += 5) {
      const x = fl[q] + 0.5, y = fl[q + 1] + 0.7;
      if (x < vis.x0 - 5 || x > vis.x1 + 5 || y < vis.y0 - 2 || y > vis.y1 + 8) continue;
      if (treeSprites) { if (woods.length < 2500) woods.push(q); }
      else {
        const kind = fl[q + 2] & 3, sz = (kind === 0 ? 0.7 : 1.3) * (0.4 + fl[q + 3]) * cam.zoom, p = cam.worldToScreen(x, y);
        g.fillStyle = fl[q + 2] & 4 ? '#6f6a5c' : fl[q + 2] & 8 ? '#9a8a2e' : kind === 0 ? '#4d7a2c' : kind === 1 ? '#1f4a2b' : '#335f22';
        g.fillRect(p.x - sz / 2, p.y - sz / 2, sz, sz);
      }
    }
    woods.sort((a, b) => fl[a + 1] - fl[b + 1]);
    let wi = 0;
    const treesUpTo = (screenY: number) => {
      for (; wi < woods.length; wi++) {
        const q = woods[wi], p = cam.worldToScreen(fl[q] + 0.5, fl[q + 1] + 0.7);
        if (p.y > screenY) break;
        const kind = fl[q + 2] & 3, grown = 0.22 + 0.78 * fl[q + 3], size = TREE_CELLS[kind] * grown * cam.zoom, k = size / TREE_BOX;
        const img = this.trees.get(kind, (fl[q + 2] & 4) !== 0, snap.season, fl[q + 4] > 0.15, (fl[q] * 7 + fl[q + 1] * 13) % 3, (fl[q + 2] & 8) !== 0);
        const sway = Math.sin(t * 1.3 + fl[q] * 0.7 + fl[q + 1]) * 0.018;
        g.setTransform(1, 0, sway, 1, p.x, p.y);
        g.globalAlpha = canopyAlpha(kind, cam.zoom) * campClearing(snap.camps, fl[q] + 0.5, fl[q + 1] + 0.7);
        g.drawImage(img, -(TREE_BOX / 2) * k, -TREE_GROUND * k, size, size);
      }
      g.globalAlpha = 1; g.setTransform(1, 0, 0, 1, 0, 0);
    };
    for (const e of near) {
      treesUpTo(e.y);
      const o = e.o, id = data[o], sp = data[o + 4], act = data[o + 5], raw = data[o + 6], def = SPECIES[sp];
      const ageShare = data[o + 7] / (def.adultAge / def.maxAge), young = ageShare < 1;
      const anim: Anim = e.moving ? (act === Action.Flee || act === Action.Hunt ? 'run' : 'walk')
        : act === Action.Rest || act === Action.Mourn || act === Action.Carried ? 'rest' : act === Action.Graze || act === Action.Drink || act === Action.Gather || act === Action.Build || act === Action.Feed || act === Action.Butcher || act === Action.Chop ? 'eat' : 'stand';
      const tool = sp !== HUMAN ? 0 : act === Action.Hunt || act === Action.Defend ? 2 : raw & 128 && anim !== 'rest' ? 1 : 0;
      const frames = FRAMES[anim], cycle = anim === 'walk' || anim === 'run' ? e.look.phase : t * RATE[anim] + id * 0.618;
      const frame = Math.floor(cycle * frames) % frames;
      const carried = act === Action.Carried;
      const size = SPRITE_CELLS[sp] * cam.zoom * (carried ? 0.3 : young ? 0.5 + 0.35 * ageShare : 1), k = size / BOX;
      if (carried) { e.y -= SPRITE_CELLS[sp] * cam.zoom * 0.3; e.x -= SPRITE_CELLS[sp] * cam.zoom * 0.075 * e.look.face; } // riding on an adult's back
      const img = this.atlas.get(sp, (raw & 64) !== 0, young, anim, frame, tool, id);
      if (!img) { g.fillStyle = def.color; g.beginPath(); g.arc(e.x, e.y, Math.max(2, size * 0.08), 0, 7); g.fill(); continue; }
      const crouch = act === Action.Stalk ? 0.72 : 1; // belly to the ground
      if (e.look.face < 0 || crouch !== 1) {
        g.setTransform(e.look.face, 0, 0, crouch, e.x, e.y);
        g.drawImage(img, -MID * k, -GROUND * k, size, size);
        g.setTransform(1, 0, 0, 1, 0, 0);
      } else g.drawImage(img, e.x - MID * k, e.y - GROUND * k, size, size);
      if (act === Action.Talk && (t * 0.45 + id * 0.37) % 2 < 1.2) this.bubble(e.x + size * 0.13 * e.look.face, e.y - size * 0.72, size * 0.11, '…');
      else if ((act === Action.Flee || act === Action.Defend || act === Action.Watch) && size > 45) this.bubble(e.x, e.y - size * (sp === HUMAN ? 0.78 : 0.62), size * 0.075, act === Action.Watch ? '?' : '!');
      if (raw & 256 && !carried) { // a bundle of sticks over the shoulder
        g.strokeStyle = '#6a4526'; g.lineWidth = Math.max(1, size * 0.025); g.beginPath();
        for (let q = 0; q < 3; q++) { g.moveTo(e.x - size * 0.2, e.y - size * (0.5 + q * 0.03)); g.lineTo(e.x + size * 0.2, e.y - size * (0.62 + q * 0.03)); }
        g.stroke();
      }
      if (raw & 8) { g.strokeStyle = 'rgba(155,227,106,.85)'; g.lineWidth = 1.5; g.beginPath(); g.ellipse(e.x, e.y, size * 0.28, size * 0.08, 0, 0, 7); g.stroke(); }
      if (raw & 2) { g.fillStyle = '#e04646'; g.beginPath(); g.arc(e.x, e.y - size * 0.7, Math.max(1.5, size * 0.022), 0, 7); g.fill(); }
    }
    treesUpTo(Infinity);
    if (this.frameNo % 90 === 0) for (const [id, L] of this.looks) if (this.frameNo - L.seen > 90) this.looks.delete(id);
    this.weather(snap, cam);
    this.frameMs = performance.now() - t0;
  }
  /** the dead: whole at first, then picked to the ribs, then bones; buried people get a mound and stones */
  private drawBodies(snap: Snapshot, cam: Camera): void {
    const g = this.g, b = snap.bodies, z = cam.zoom;
    if (!b || z < 6) return;
    for (let k = 0; k < b.length; k += 6) {
      const sp = b[k + 2], meat = b[k + 3], age = b[k + 4], buried = b[k + 5], p = cam.worldToScreen(b[k], b[k + 1]);
      const size = SPRITE_CELLS[sp] * z;
      if (p.x < -size || p.y < -size || p.x > this.canvas.width + size || p.y > this.canvas.height + size) continue;
      if (buried) {
        g.fillStyle = '#7a6044'; g.beginPath(); g.ellipse(p.x, p.y, size * 0.26, size * 0.1, 0, Math.PI, 0); g.fill();
        g.fillStyle = '#a7a39a';
        for (let q = 0; q < 5; q++) { g.beginPath(); g.ellipse(p.x + (q - 2) * size * 0.095, p.y - size * (0.02 + 0.055 * (2 - Math.abs(q - 2)) / 2), size * 0.04, size * 0.028, 0, 0, 7); g.fill(); }
        continue;
      }
      const fresh = sp === HUMAN ? age < 240 : meat > 0.45 && age < 240;
      if (fresh) {
        const img = this.atlas.get(sp, false, false, 'rest', 0);
        if (!img) continue;
        const s = size / BOX;
        g.save(); g.translate(p.x, p.y); g.scale(1, 0.62); g.globalAlpha = 0.92;
        g.drawImage(img, -MID * s, -GROUND * s, size, size);
        g.globalCompositeOperation = 'multiply'; g.restore();
        if (sp !== HUMAN) { g.fillStyle = `rgba(150,20,15,${0.25 + 0.5 * (1 - meat)})`; g.beginPath(); g.ellipse(p.x, p.y, size * 0.2, size * 0.06, 0, 0, 7); g.fill(); }
      } else {
        const bare = meat < 0.12 || age > 600, w = size * 0.3;
        if (!bare) { g.fillStyle = 'rgba(140,30,25,.8)'; g.beginPath(); g.ellipse(p.x, p.y - w * 0.12, w * 0.75, w * 0.3, 0, 0, 7); g.fill(); }
        g.strokeStyle = bare ? '#e9e4d4' : '#dccfb8'; g.lineWidth = Math.max(1, size * 0.018);
        g.beginPath(); g.moveTo(p.x - w * 0.7, p.y); g.lineTo(p.x + w * 0.6, p.y);
        for (let q = 0; q < 5; q++) { const x = p.x - w * 0.45 + q * w * 0.22; g.moveTo(x, p.y); g.quadraticCurveTo(x + w * 0.05, p.y - w * 0.55, x + w * 0.2, p.y - w * 0.08); }
        g.stroke();
        g.fillStyle = g.strokeStyle; g.beginPath(); g.ellipse(p.x + w * 0.82, p.y - w * 0.08, w * 0.22, w * 0.15, 0.2, 0, 7); g.fill();
      }
    }
  }
  private bubble(x: number, y: number, r: number, text: string): void {
    const g = this.g;
    g.fillStyle = 'rgba(255,255,255,.93)'; g.beginPath(); g.ellipse(x, y, r * 1.35, r, 0, 0, 7); g.fill();
    g.beginPath(); g.moveTo(x - r * 0.3, y + r * 0.8); g.lineTo(x, y + r * 1.55); g.lineTo(x + r * 0.4, y + r * 0.8); g.fill();
    g.fillStyle = text === '!' ? '#c22' : '#333'; g.font = `bold ${Math.round(r * 1.5)}px system-ui`; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(text, x, y - (text === '…' ? r * 0.3 : 0));
  }
  /** shelters, campfires and gardens; abandoned camps stay as grey ruins until they rot */
  private drawCamps(snap: Snapshot, cam: Camera, t: number): void {
    const g = this.g, c = snap.camps, z = cam.zoom;
    if (!c) return;
    for (let k = 0; k < c.length; k += CAMP_STRIDE) {
      const hut = c[k + 2], people = c[k + 3], garden = c[k + 4], p = cam.worldToScreen(c[k], c[k + 1]);
      if (p.x < -15 * z || p.y < -15 * z || p.x > this.canvas.width + 15 * z || p.y > this.canvas.height + 15 * z) continue;
      if (z < 6) {
        const r = Math.max(5, z * 3);
        g.strokeStyle = people ? 'rgba(255,190,90,.95)' : 'rgba(190,190,190,.6)'; g.lineWidth = 1.5;
        g.beginPath(); g.arc(p.x, p.y, r, 0, 7); g.stroke();
        if (people) { g.fillStyle = 'rgba(255,160,50,.22)'; g.fill(); }
        continue;
      }
      if (garden) for (let n = 0; n < 40; n++) {
        const a = n * 2.399, r = (2.2 + Math.sqrt(n) * 0.85) * z, x = p.x + Math.cos(a) * r, y = p.y + Math.sin(a) * r * 0.7;
        g.fillStyle = n % 3 ? '#3f7d2a' : '#d9a62e'; g.beginPath(); g.ellipse(x, y, z * 0.3, z * 0.42, 0, 0, 7); g.fill();
      }
      const huts = Math.min(6, 1 + Math.floor(hut * 2));
      if (hut > 0.02) for (let n = 0; n < huts; n++) {
        const a = -2.6 + n * 1.12, x = p.x + Math.cos(a) * 4.6 * z, y = p.y + Math.sin(a) * 3.2 * z, w = 1.7 * z, hh = 2.3 * z * (0.55 + 0.45 * Math.min(1, hut));
        g.fillStyle = 'rgba(0,0,0,.25)'; g.beginPath(); g.ellipse(x, y, w * 1.15, w * 0.3, 0, 0, 7); g.fill();
        g.fillStyle = people ? '#b89455' : '#8d8a7e';
        g.beginPath(); g.moveTo(x - w, y); g.quadraticCurveTo(x - w * 0.75, y - hh * 0.85, x, y - hh); g.quadraticCurveTo(x + w * 0.75, y - hh * 0.85, x + w, y); g.closePath(); g.fill();
        g.strokeStyle = people ? '#80602c' : '#605d54'; g.lineWidth = Math.max(0.6, z * 0.07);
        for (let q = -3; q <= 3; q++) { g.beginPath(); g.moveTo(x, y - hh); g.quadraticCurveTo(x + q * w * 0.24, y - hh * 0.55, x + q * w * 0.32, y); g.stroke(); }
        g.fillStyle = '#241a10'; g.beginPath(); g.ellipse(x, y, w * 0.34, hh * 0.42, 0, Math.PI, 0); g.fill();
      }
      const wood = c[k + 5];
      if (people && wood > 0.5) { // the woodpile, off to one side
        const logs = Math.min(15, Math.ceil(wood));
        for (let n = 0, row = 0, left = logs; left > 0; row++) {
          const wide = Math.max(1, 5 - row), here = Math.min(wide, left);
          for (let q = 0; q < here; q++, n++) {
            const x = p.x - 7.2 * z + (q + row * 0.5) * 0.42 * z, y = p.y + 2.6 * z - row * 0.34 * z;
            g.fillStyle = n % 2 ? '#7a5230' : '#6a4526'; g.beginPath(); g.arc(x, y, 0.22 * z, 0, 7); g.fill();
            g.fillStyle = '#c9a06a'; g.beginPath(); g.arc(x, y, 0.12 * z, 0, 7); g.fill();
          }
          left -= here;
        }
      }
      if (people && wood <= 0) { // no wood: ash and cold logs
        g.fillStyle = 'rgba(70,70,70,.55)'; g.beginPath(); g.ellipse(p.x, p.y, z, z * 0.45, 0, 0, 7); g.fill();
        g.strokeStyle = '#2b2b2b'; g.lineWidth = z * 0.2; g.beginPath(); g.moveTo(p.x - z * 0.7, p.y + z * 0.1); g.lineTo(p.x + z * 0.7, p.y - z * 0.15); g.stroke();
      }
      if (people && wood > 0) { // campfire
        const fl = 1 + 0.12 * Math.sin(t * 9 + k) + 0.08 * Math.sin(t * 17);
        const gl = g.createRadialGradient(p.x, p.y, 0, p.x, p.y, 6 * z);
        gl.addColorStop(0, 'rgba(255,170,60,.45)'); gl.addColorStop(1, 'rgba(255,170,60,0)');
        g.fillStyle = gl; g.beginPath(); g.arc(p.x, p.y, 6 * z, 0, 7); g.fill();
        g.strokeStyle = '#4a3320'; g.lineWidth = z * 0.22; g.lineCap = 'round';
        g.beginPath(); g.moveTo(p.x - z * 0.8, p.y + z * 0.15); g.lineTo(p.x + z * 0.8, p.y - z * 0.2); g.moveTo(p.x - z * 0.7, p.y - z * 0.25); g.lineTo(p.x + z * 0.75, p.y + z * 0.2); g.stroke();
        for (const [col, sc] of [['#ff6a1a', 1], ['#ffb52e', 0.68], ['#fff0a0', 0.38]] as const) {
          const hh = 1.7 * z * sc * fl, w = 0.6 * z * sc;
          g.fillStyle = col; g.beginPath(); g.moveTo(p.x - w, p.y); g.quadraticCurveTo(p.x - w, p.y - hh * 0.5, p.x + Math.sin(t * 6) * w * 0.3, p.y - hh); g.quadraticCurveTo(p.x + w, p.y - hh * 0.5, p.x + w, p.y); g.closePath(); g.fill();
        }
      }
    }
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
