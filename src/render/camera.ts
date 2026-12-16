/** World coordinates are cells; (x,y) is the world point at the screen centre; zoom is pixels per cell. */
export class Camera {
  x = 128; y = 128; zoom = 3; minZoom = 1.2; maxZoom = 110;
  private target = 0; private ax = 0; private ay = 0;
  constructor(public width: number, public height: number) {}
  /** Ask for a zoom change; update() eases toward it, keeping the point under (sx,sy) fixed. */
  zoomToward(sx: number, sy: number, factor: number): void {
    if (!Number.isFinite(factor) || factor <= 0) return;
    this.target = Math.max(this.minZoom, Math.min(this.maxZoom, (this.target || this.zoom) * factor));
    this.ax = sx; this.ay = sy;
  }
  cancelZoom(): void { this.target = 0; }
  update(dtMs: number): void {
    if (!this.target) return;
    const k = 1 - Math.exp(-Math.min(dtMs, 100) / 70);
    const next = this.zoom * Math.pow(this.target / this.zoom, k);
    this.zoomAt(this.ax, this.ay, next / this.zoom);
    if (Math.abs(this.zoom / this.target - 1) < 1e-4) { this.zoomAt(this.ax, this.ay, this.target / this.zoom); this.target = 0; }
  }
  resize(w: number, h: number): void { this.width = Math.max(0, w); this.height = Math.max(0, h); }
  screenToWorld(sx: number, sy: number): { x: number; y: number } {
    return { x: this.x + (sx - this.width / 2) / this.zoom, y: this.y + (sy - this.height / 2) / this.zoom };
  }
  worldToScreen(wx: number, wy: number): { x: number; y: number } {
    return { x: (wx - this.x) * this.zoom + this.width / 2, y: (wy - this.y) * this.zoom + this.height / 2 };
  }
  zoomAt(sx: number, sy: number, factor: number): void {
    const before = this.screenToWorld(sx, sy);
    const z = Math.max(this.minZoom, Math.min(this.maxZoom, this.zoom * (Number.isFinite(factor) && factor > 0 ? factor : 1)));
    this.zoom = z;
    const after = this.screenToWorld(sx, sy);
    this.x += before.x - after.x; this.y += before.y - after.y;
  }
  /** fit the whole world on screen */
  fit(worldW: number, worldH: number): void {
    this.target = 0;
    this.x = worldW / 2; this.y = worldH / 2;
    const z = Math.min(this.width / worldW, this.height / worldH);
    this.zoom = Math.max(this.minZoom, Number.isFinite(z) && z > 0 ? z : this.minZoom);
    this.minZoom = Math.min(this.minZoom, this.zoom);
  }
  visible(worldW: number, worldH: number): { x0: number; y0: number; x1: number; y1: number } {
    const a = this.screenToWorld(0, 0), b = this.screenToWorld(this.width, this.height);
    return { x0: Math.max(0, Math.floor(a.x)), y0: Math.max(0, Math.floor(a.y)), x1: Math.min(worldW, Math.ceil(b.x)), y1: Math.min(worldH, Math.ceil(b.y)) };
  }
}
