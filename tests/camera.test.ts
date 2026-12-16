import { test, expect } from 'vitest';
import { Camera } from '../src/render/camera';

test('screen/world round trip', () => {
  const cam = new Camera(800, 600); cam.x = 40; cam.y = 33; cam.zoom = 7.5;
  const w = cam.screenToWorld(123, 456); const s = cam.worldToScreen(w.x, w.y);
  expect(s.x).toBeCloseTo(123, 4); expect(s.y).toBeCloseTo(456, 4);
});
test('zoomAt keeps the world point under the cursor fixed', () => {
  const cam = new Camera(800, 600); cam.zoom = 4; cam.x = 50; cam.y = 50;
  const before = cam.screenToWorld(200, 150); cam.zoomAt(200, 150, 1.7);
  const after = cam.screenToWorld(200, 150);
  expect(after.x).toBeCloseTo(before.x, 4); expect(after.y).toBeCloseTo(before.y, 4);
});
test('zoom clamps to min and max', () => {
  const cam = new Camera(800, 600); for (let i = 0; i < 100; i++) cam.zoomAt(400, 300, 2);
  expect(cam.zoom).toBeLessThanOrEqual(cam.maxZoom);
  for (let i = 0; i < 200; i++) cam.zoomAt(400, 300, 0.5);
  expect(cam.zoom).toBeGreaterThanOrEqual(cam.minZoom);
});
test('zero-size viewport does not throw or give NaN', () => {
  const cam = new Camera(0, 0); const v = cam.visible(256, 256);
  for (const n of [v.x0, v.y0, v.x1, v.y1]) expect(Number.isFinite(n)).toBe(true);
  cam.zoomAt(0, 0, 2); expect(Number.isFinite(cam.zoom)).toBe(true);
  cam.resize(0, 0); expect(Number.isFinite(cam.screenToWorld(5, 5).x)).toBe(true);
});
test('visible rect is clamped to the world', () => {
  const cam = new Camera(800, 600); cam.x = 0; cam.y = 0; cam.zoom = 1;
  const v = cam.visible(256, 256); expect(v.x0).toBe(0); expect(v.y0).toBe(0); expect(v.x1).toBeLessThanOrEqual(256);
});

test('smooth zoom eases to the target and keeps the point under the cursor fixed', () => {
  const cam = new Camera(800, 600); cam.zoom = 4; cam.x = 50; cam.y = 50;
  const before = cam.screenToWorld(200, 150);
  cam.zoomToward(200, 150, 3);
  cam.update(16);
  expect(cam.zoom).toBeGreaterThan(4); expect(cam.zoom).toBeLessThan(12);
  let at = cam.screenToWorld(200, 150);
  expect(at.x).toBeCloseTo(before.x, 4); expect(at.y).toBeCloseTo(before.y, 4);
  for (let i = 0; i < 120; i++) cam.update(16);
  expect(cam.zoom).toBeCloseTo(12, 3);
  at = cam.screenToWorld(200, 150);
  expect(at.x).toBeCloseTo(before.x, 3); expect(at.y).toBeCloseTo(before.y, 3);
});
test('smooth zoom target clamps, and fit() cancels a zoom in progress', () => {
  const cam = new Camera(800, 600);
  cam.zoomToward(400, 300, 1e9);
  for (let i = 0; i < 300; i++) cam.update(16);
  expect(cam.zoom).toBeCloseTo(cam.maxZoom, 3);
  cam.zoomToward(400, 300, 1e-9); cam.fit(256, 256);
  const z = cam.zoom; cam.update(16);
  expect(cam.zoom).toBe(z);
});

import { canopyAlpha } from '../src/render/trees';
test('tree canopies are solid from afar and fade as you zoom into a wood', () => {
  expect(canopyAlpha(2, 8)).toBe(1);
  expect(canopyAlpha(2, 23)).toBeLessThan(0.75);
  expect(canopyAlpha(2, 40)).toBeLessThan(0.25);
  expect(canopyAlpha(0, 40)).toBeGreaterThan(canopyAlpha(2, 40));
});
