/** Bakes the whole (small) world into one offscreen image: hillshade, water with shore foam, vegetation colour from live plant biomass and season. */
export class TerrainCache {
  readonly canvas: HTMLCanvasElement | OffscreenCanvas; private ctx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;
  private img: ImageData; lastKey = '';
  constructor(readonly w: number, readonly h: number, private elevation: Float32Array, private water: Float32Array) {
    this.canvas = typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(w, h) : Object.assign(document.createElement('canvas'), { width: w, height: h });
    this.ctx = this.canvas.getContext('2d') as CanvasRenderingContext2D; this.img = this.ctx.createImageData(w, h);
  }
  /** season: 0..1 of the year (0 winter, 0.5 midsummer). plant/fertility optional live fields. */
  bake(season: number, plant?: Float32Array, fertility?: Float32Array): void {
    const { w, h, elevation: e, water: wt } = this, d = this.img.data;
    const warm = 0.5 - 0.5 * Math.cos(2 * Math.PI * season); // 0 winter .. 1 summer
    const autumn = Math.max(0, Math.sin(2 * Math.PI * (season - 0.55)) * 1.2) * (season > 0.55 && season < 0.95 ? 1 : 0);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = y * w + x, o = i * 4;
      const ex = e[y * w + Math.min(w - 1, x + 1)] - e[y * w + Math.max(0, x - 1)], ey = e[Math.min(h - 1, y + 1) * w + x] - e[Math.max(0, y - 1) * w + x];
      const shade = Math.max(-0.35, Math.min(0.35, (-ex - ey) * 5.5));
      let r: number, g: number, b: number;
      if (wt[i] > 0.5) {
        let shore = false;
        for (const [dx, dy] of [[1,0],[-1,0],[0,1],[0,-1]]) { const nx = x + dx, ny = y + dy; if (nx >= 0 && ny >= 0 && nx < w && ny < h && wt[ny * w + nx] < 0.5) shore = true; }
        const depth = Math.max(0, Math.min(1, (0.35 - e[i]) * 3));
        r = 30 + 20 * (1 - depth); g = 90 + 45 * (1 - depth); b = 150 + 40 * (1 - depth);
        if (shore) { r += 70; g += 60; b += 40; }
      } else {
        const elev = e[i], lush = plant ? Math.min(1, plant[i] / 0.55) : 0.6, fert = fertility ? fertility[i] : 0.5;
        if (elev > 0.78) { const k = Math.min(1, (elev - 0.78) * 6); r = 120 + 110 * k * (1 - warm * 0.5); g = 118 + 110 * k * (1 - warm * 0.5); b = 112 + 115 * k * (1 - warm * 0.5); }
        else {
          const dry = 1 - Math.min(1, fert * 1.4);
          r = 150 * dry + 70 * (1 - lush) + 40 * (1 - dry) * (1 - lush); g = 130 * dry + 150 * lush * (0.55 + 0.45 * warm) + 40; b = 70 * dry + 55 * lush;
          r += 55 * autumn * lush; g -= 25 * autumn * lush; // autumn browning
          if (warm < 0.35) { const f = (0.35 - warm) / 0.35 * 0.45; r += (215 - r) * f; g += (220 - g) * f; b += (225 - b) * f; } // winter frost
          if (elev < 0.3) { r += 40; g += 28; b += 5; } // beach
        }
      }
      const k = 1 + shade;
      d[o] = Math.max(0, Math.min(255, r * k)); d[o + 1] = Math.max(0, Math.min(255, g * k)); d[o + 2] = Math.max(0, Math.min(255, b * k)); d[o + 3] = 255;
    }
    this.ctx.putImageData(this.img, 0, 0);
  }
}
