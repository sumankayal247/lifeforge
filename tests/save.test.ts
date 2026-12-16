import { test, expect } from 'vitest';
import { Sim } from '../src/sim/sim';
import { serialize, deserialize, SaveError } from '../src/persist/save';

const small = { w: 64, h: 64, capacity: 4000 };
test('round trip: loaded sim continues exactly like the original', () => {
  const a = new Sim(3, small); a.step(900);
  const buf = serialize(a); const b = deserialize(buf);
  expect(b.stateHash()).toBe(a.stateHash());
  a.step(500); b.step(500);
  expect(b.stateHash()).toBe(a.stateHash()); expect(b.populations()).toEqual(a.populations());
}, 60000);
test('bad inputs throw SaveError and never return a partial sim', () => {
  const good = serialize(new Sim(1, small));
  const cases: Record<string, ArrayBuffer> = {
    empty: new ArrayBuffer(0),
    wrongMagic: (() => { const b = good.slice(0); new DataView(b).setUint32(0, 1234, true); return b; })(),
    version99: (() => { const b = good.slice(0); new DataView(b).setUint32(4, 99, true); return b; })(),
    truncated: good.slice(0, Math.floor(good.byteLength / 2)),
    headerCut: good.slice(0, 20),
  };
  for (const [name, buf] of Object.entries(cases)) { expect(() => deserialize(buf), name).toThrow(SaveError); }
});

test('inconsistent headers are rejected, not trusted', () => {
  const good = serialize(new Sim(1, small));
  const patch = (fn: (h: any) => void): ArrayBuffer => { const dv = new DataView(good); const hl = dv.getUint32(8, true); const h = JSON.parse(new TextDecoder().decode(new Uint8Array(good, 12, hl))); fn(h); const hb = new TextEncoder().encode(JSON.stringify(h)); const oldEnd = (12 + hl + 3) & ~3, newEnd = (12 + hb.length + 3) & ~3; const out = new ArrayBuffer(newEnd + good.byteLength - oldEnd); new Uint8Array(out).set(new Uint8Array(good, 0, 12)); new DataView(out).setUint32(8, hb.length, true); new Uint8Array(out, 12, hb.length).set(hb); new Uint8Array(out, newEnd).set(new Uint8Array(good, oldEnd)); return out; };
  expect(() => deserialize(patch(h => { h.high = h.capacity + 5; }))).toThrow(SaveError);
  expect(() => deserialize(patch(h => { h.count = h.high + 1; }))).toThrow(SaveError);
  expect(() => deserialize(patch(h => { h.nextId = 1; }))).toThrow(SaveError);
  expect(() => deserialize(patch(h => { h.tick = -4; }))).toThrow(SaveError);
});
