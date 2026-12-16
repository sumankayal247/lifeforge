import { test, expect, vi } from 'vitest';
import { Camera } from '../src/render/camera';

test('drawing between a reset and the first new snapshot draws nothing instead of crashing', async () => {
  const g: any = new Proxy({}, { get: (_t, k) => (k === 'createRadialGradient' ? () => ({ addColorStop() {} }) : () => {}), set: () => true });
  vi.stubGlobal('document', { createElement: () => ({ getContext: () => g, width: 0, height: 0 }) });
  const { Renderer } = await import('../src/render/renderer');
  const r = new Renderer({ getContext: () => g, width: 800, height: 600 } as any);
  r.reset();
  // the previous snapshot's buffer has been transferred back to the worker, so it is empty while its count is not
  const stale = { tick: 5, achievedSpeed: 0, data: new Float32Array(0), count: 100, camps: [], bodies: [], populations: [], season: 0.5, rain: 0, dayFraction: 0.5 };
  expect(() => r.draw(stale as any, new Camera(800, 600), 1)).not.toThrow();
});
