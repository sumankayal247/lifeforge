/** World coordinates are cells; (x,y) is the world point at the screen centre; zoom is pixels per cell. */
export class Camera {
  x = 128; y = 128; zoom = 3; minZoom = 1.2; maxZoom = 110;
  constructor(public width: number, public height: number) {}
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
