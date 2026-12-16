import { Sim } from '../sim/sim';
import { World } from '../sim/world';
import { SimEvent } from '../sim/events';
import { BODY_FIELDS } from '../sim/bodies';
import { markSalt, seaLevelOf } from '../sim/environment';
import { FLORA_FIELDS, FLORA_FIELDS_V14, FLORA_FIELDS_V15, reindex, initFlora } from '../sim/flora';
import { SPECIES } from '../sim/species';
import { HUMAN_FIELDS, HUMAN_FIELDS_V15, CAMP_FIELDS, CAMP_FIELDS_V15, initForage } from '../sim/humans';

export class SaveError extends Error { constructor(msg: string) { super(msg); this.name = 'SaveError'; } }
const MAGIC = 0x4752464c; // 'LFRG' little endian
const CREATURE_FIELDS_V10 = ['anchorX', 'anchorY', 'anchorAt'] as const;
const CREATURE_FIELDS_V11 = ['wary', 'coverLove', 'gen'] as const;
const VERSION = 15; // 15 wood; 14 tree diseases; 13 newcomers; 12 visiting lions; 11 learning; 10 stuck detector; 3 people, camps, wild food; 4 stamina and pauses; 5 alarm calls; 6 bodies and grief; 7 homes and carers; 8 winter fat; 9 trees and shrubs
const CREATURE_FIELDS_V8 = ['fat'] as const;
const CREATURE_FIELDS_V7 = ['homeX', 'homeY'] as const;
const CREATURE_FIELDS_V6 = ['bodySlot', 'bodyId'] as const;
const CREATURE_FIELDS_V5 = ['alarmDue', 'alarmX', 'alarmY', 'alarmHops', 'alarmCool'] as const;
/** per-creature arrays introduced after version 3; older saves keep the fresh defaults */
const CREATURE_FIELDS_V4 = ['stamina', 'pause'] as const;
const OLDEST_READABLE = 2; // version 2 worlds (animals only) still load
type TA = Float32Array | Uint8Array | Uint16Array | Int32Array | Uint32Array | Int8Array;
const WORLD_FIELDS = ['elevation','moisture','temperature','fertility','plant','nutrients','water','danger','wear','soil','carcass'] as const;
const WORLD_FIELDS_V3 = ['forage','forageCap','midden'] as const;
const CREATURE_FIELDS = ['alive','species','tier','action','flags','sex','id','parentIdA','parentIdB','x','y','vx','vy','heading','energy','water','health','age','gest','mate','tx','ty','targetSlot','targetId','nextDecide','cause','dispUntil','genes','sire'] as const;
const CTORS: Record<string, new (b: ArrayBufferLike, o: number, l: number) => TA> = { f32: Float32Array, u8: Uint8Array, u16: Uint16Array, i32: Int32Array, u32: Uint32Array, i8: Int8Array };
const kindOf = (a: TA): string => a instanceof Float32Array ? 'f32' : a instanceof Uint8Array ? 'u8' : a instanceof Uint16Array ? 'u16' : a instanceof Int32Array ? 'i32' : a instanceof Uint32Array ? 'u32' : 'i8';

export function serialize(sim: Sim): ArrayBuffer {
  const ctx = sim.ctx, c = ctx.c, w = ctx.world;
  const blobs: { name: string; arr: TA }[] = [];
  for (const f of WORLD_FIELDS) blobs.push({ name: 'w.' + f, arr: (w as unknown as Record<string, TA>)[f] });
  for (const f of CREATURE_FIELDS) blobs.push({ name: 'c.' + f, arr: (c as unknown as Record<string, TA>)[f] });
  for (const f of CREATURE_FIELDS_V4) blobs.push({ name: 'c.' + f, arr: c[f] });
  for (const f of CREATURE_FIELDS_V5) blobs.push({ name: 'c.' + f, arr: c[f] });
  for (const f of CREATURE_FIELDS_V6) blobs.push({ name: 'c.' + f, arr: c[f] });
  for (const f of BODY_FIELDS) blobs.push({ name: 'b.' + f, arr: ctx.bodies[f] });
  for (const f of CREATURE_FIELDS_V7) blobs.push({ name: 'c.' + f, arr: c[f] });
  for (const f of CREATURE_FIELDS_V8) blobs.push({ name: 'c.' + f, arr: c[f] });
  for (const f of FLORA_FIELDS) blobs.push({ name: 'f.' + f, arr: ctx.flora[f] });
  for (const f of FLORA_FIELDS_V14) blobs.push({ name: 'f.' + f, arr: ctx.flora[f] });
  for (const f of FLORA_FIELDS_V15) blobs.push({ name: 'f.' + f, arr: ctx.flora[f] });
  for (const f of HUMAN_FIELDS_V15) blobs.push({ name: 'h.' + f, arr: ctx.humans[f] });
  for (const f of CAMP_FIELDS_V15) blobs.push({ name: 'k.' + f, arr: ctx.camps[f] });
  for (const f of CREATURE_FIELDS_V10) blobs.push({ name: 'c.' + f, arr: c[f] });
  for (const f of CREATURE_FIELDS_V11) blobs.push({ name: 'c.' + f, arr: c[f] as TA });
  blobs.push({ name: 'c.leaveAt', arr: c.leaveAt });
  for (const f of WORLD_FIELDS_V3) blobs.push({ name: 'w.' + f, arr: w[f] });
  for (const f of HUMAN_FIELDS) blobs.push({ name: 'h.' + f, arr: ctx.humans[f] });
  for (const f of CAMP_FIELDS) blobs.push({ name: 'k.' + f, arr: ctx.camps[f] });
  blobs.push({ name: 'c.free', arr: Int32Array.from(c.freeList()) });
  ctx.mem.buffers().forEach((b, k) => blobs.push({ name: 'm.' + k, arr: b as TA }));
  ctx.anc.exportBuffers().forEach((b, k) => blobs.push({ name: 'a.' + k, arr: b }));
  const header = {
    seed: sim.seed, nextVisit: ctx.nextVisit, w: w.w, h: w.h, capacity: c.capacity, tick: ctx.tick, rng: ctx.rng.getState(), spare: ctx.rng.getSpare(),
    count: c.count, high: c.high, nextId: c.nextId, pop: Array.from(ctx.pop), everLived: Array.from(ctx.everLived), extinctAt: Array.from(ctx.extinctAt),
    starveCount: Array.from(ctx.starveCount), starveWindow: Array.from(ctx.starveWindow), stats: ctx.stats, params: ctx.params,
    events: ctx.events.toArray(), history: sim.history.samples, memSlots: ctx.mem.slots,
    blobs: [] as { name: string; kind: string; length: number; offset: number }[],
  };
  let off = 0; const pad = (n: number) => (n + 3) & ~3;
  for (const b of blobs) { header.blobs.push({ name: b.name, kind: kindOf(b.arr), length: b.arr.length, offset: off }); off = pad(off + b.arr.byteLength); }
  const hb = new TextEncoder().encode(JSON.stringify(header)); const headerEnd = pad(12 + hb.length);
  const out = new ArrayBuffer(headerEnd + off); const dv = new DataView(out);
  dv.setUint32(0, MAGIC, true); dv.setUint32(4, VERSION, true); dv.setUint32(8, hb.length, true);
  new Uint8Array(out, 12, hb.length).set(hb);
  const u8 = new Uint8Array(out);
  header.blobs.forEach((bl, k) => u8.set(new Uint8Array(blobs[k].arr.buffer, blobs[k].arr.byteOffset, blobs[k].arr.byteLength), headerEnd + bl.offset));
  return out;
}

export function deserialize(buf: ArrayBuffer): Sim {
  if (!(buf instanceof ArrayBuffer) || buf.byteLength < 12) throw new SaveError('This file is empty or too short to be a LIFEFORGE save.');
  const dv = new DataView(buf);
  if (dv.getUint32(0, true) !== MAGIC) throw new SaveError('This is not a LIFEFORGE save file.');
  const ver = dv.getUint32(4, true); if (ver < OLDEST_READABLE || ver > VERSION) throw new SaveError(`This save is version ${ver}; this build reads version ${VERSION}.`);
  const hl = dv.getUint32(8, true); if (12 + hl > buf.byteLength) throw new SaveError('The save file is cut off (header incomplete).');
  let h: any;
  try { h = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 12, hl))); } catch { throw new SaveError('The save header is damaged.'); }
  const headerEnd = (12 + hl + 3) & ~3;
  const get = new Map<string, TA>();
  for (const bl of h.blobs as { name: string; kind: string; length: number; offset: number }[]) {
    const C = CTORS[bl.kind]; if (!C) throw new SaveError('Unknown data type in save.');
    const start = headerEnd + bl.offset, bytes = bl.length * (C as any).BYTES_PER_ELEMENT;
    if (start + bytes > buf.byteLength) throw new SaveError('The save file is cut off (data incomplete).');
    get.set(bl.name, new C(buf.slice(start, start + bytes), 0, bl.length));
  }
  const need = (n: string) => { const a = get.get(n); if (!a) throw new SaveError('The save is missing data: ' + n); return a; };
  const int = (v: unknown, lo: number, hi: number) => Number.isInteger(v) && (v as number) >= lo && (v as number) <= hi;
  if (!int(h.w, 1, 4096) || !int(h.h, 1, 4096) || !int(h.capacity, 1, 1_000_000)) throw new SaveError('The save header has invalid sizes.');
  if (!int(h.high, 0, h.capacity) || !int(h.count, 0, h.high) || !int(h.nextId, 1, 4294967295) || !Number.isFinite(h.tick) || h.tick < 0) throw new SaveError('The save header is inconsistent (counts or time are out of range).');
  const world = new World(h.w, h.h);
  for (const f of WORLD_FIELDS) { const a = need('w.' + f) as Float32Array; if (a.length !== h.w * h.h) throw new SaveError('World data size does not match.'); (world as any)[f] = a; }
  const sim = new Sim(h.seed, { w: h.w, h: h.h, capacity: h.capacity }, world);
  const ctx = sim.ctx, c = ctx.c;
  if (ver >= 3) {
    const fill = (name: string, dst: TA) => { const a = need(name); if (a.length !== dst.length) throw new SaveError('Data size does not match: ' + name); (dst as any).set(a); };
    for (const f of WORLD_FIELDS_V3) fill('w.' + f, world[f]);
    for (const f of HUMAN_FIELDS) { if (ver < 6 && (f === 'griefSlot' || f === 'griefId' || f === 'griefUntil')) continue; if (ver < 7 && (f === 'carerSlot' || f === 'carerId')) continue; if (ver < 13 && f === 'joinUntil') continue; fill('h.' + f, ctx.humans[f]); }
    if (ver >= 6) { for (const f of BODY_FIELDS) fill('b.' + f, ctx.bodies[f]); for (const f of CREATURE_FIELDS_V6) fill('c.' + f, c[f]); }
    for (const f of CAMP_FIELDS) { if ((ver < 13 && f === 'joinAt') || (ver < 5 && (f === 'wx' || f === 'wy') && !get.has('k.' + f))) continue; fill('k.' + f, ctx.camps[f]); }
  } else initForage(world, h.seed);
  markSalt(world, seaLevelOf(world)); ctx.seed = h.seed;
  if (ver >= 9) {
    for (const f of FLORA_FIELDS) { const a = need('f.' + f), dst = ctx.flora[f]; if (a.length !== dst.length) throw new SaveError('Tree data size does not match.'); dst.set(a as any); }
    if (ver >= 14) for (const f of FLORA_FIELDS_V14) { const a = need('f.' + f), dst = ctx.flora[f]; if (a.length !== dst.length) throw new SaveError('Tree data size does not match.'); dst.set(a as any); }
    const take = (name: string, dst: TA) => { const a = need(name); if (a.length !== dst.length) throw new SaveError('Data size does not match: ' + name); (dst as any).set(a); };
    if (ver >= 15) {
      for (const f of FLORA_FIELDS_V15) take('f.' + f, ctx.flora[f]);
      for (const f of HUMAN_FIELDS_V15) take('h.' + f, ctx.humans[f]);
      for (const f of CAMP_FIELDS_V15) take('k.' + f, ctx.camps[f]);
    } else ctx.camps.wood.fill(8); // people in older worlds were already keeping a fire
    const fl = ctx.flora;
    for (let s = 0; s < fl.meta[1]; s++) if (fl.id[s] && !(fl.cell[s] >= 0 && fl.cell[s] < h.w * h.h)) throw new SaveError('The save has a tree outside the map.');
    reindex(fl, world);
  } else initFlora(ctx.flora, world, h.seed); // worlds from before there were trees get their woods now
  if (ver >= 10) for (const f of CREATURE_FIELDS_V10) { const a = need('c.' + f); if (a.length !== c[f].length) throw new SaveError('Creature data size does not match.'); c[f].set(a as any); }
  if (ver >= 11) for (const f of CREATURE_FIELDS_V11) { const a = need('c.' + f); if (a.length !== c[f].length) throw new SaveError('Creature data size does not match.'); c[f].set(a as any); }
  if (ver >= 8) for (const f of CREATURE_FIELDS_V8) { const a = need('c.' + f); if (a.length !== c[f].length) throw new SaveError('Creature data size does not match.'); c[f].set(a as any); }
  if (ver >= 7) for (const f of CREATURE_FIELDS_V7) { const a = need('c.' + f); if (a.length !== c[f].length) throw new SaveError('Creature data size does not match.'); c[f].set(a as any); }
  if (ver >= 5) for (const f of CREATURE_FIELDS_V5) { const a = need('c.' + f); if (a.length !== c[f].length) throw new SaveError('Creature data size does not match.'); c[f].set(a as any); }
  if (ver >= 4) for (const f of CREATURE_FIELDS_V4) { const a = need('c.' + f); if (a.length !== c[f].length) throw new SaveError('Creature data size does not match.'); c[f].set(a as any); }
  for (const f of CREATURE_FIELDS) { const a = need('c.' + f); const dst = (c as any)[f] as TA; if (a.length !== dst.length) throw new SaveError('Creature data size does not match.'); (dst as any).set(a); }
  const free = Array.from(need('c.free') as Int32Array); let live = 0, maxId = 0;
  for (let i = 0; i < h.high; i++) if (c.alive[i]) { live++; if (c.species[i] >= SPECIES.length) throw new SaveError('The save contains an unknown species.'); maxId = Math.max(maxId, c.id[i]); }
  for (let i = h.high; i < c.capacity; i++) if (c.alive[i]) throw new SaveError('The save has creatures beyond its recorded range.');
  if (live !== h.count) throw new SaveError('The creature count in the save does not match its data.');
  if (h.nextId <= maxId) throw new SaveError('The save would reuse creature ids.');
  const seen = new Set<number>(); for (const f of free) { if (!int(f, 0, h.high - 1) || c.alive[f] || seen.has(f)) throw new SaveError('The save has a damaged free-slot list.'); seen.add(f); }
  c.count = h.count; c.high = h.high; c.nextId = h.nextId; c.setFreeList(free);
  const mb = ctx.mem.buffers(); mb.forEach((dst, k) => { const a = need('m.' + k); if (a.length !== dst.length) throw new SaveError('Memory data size does not match.'); (dst as any).set(a); });
  ctx.anc.importBuffers([0, 1, 2].map(k => need('a.' + k) as Uint32Array));
  if (ver >= 12) { const a = need('c.leaveAt'); if (a.length !== c.leaveAt.length) throw new SaveError('Creature data size does not match.'); c.leaveAt.set(a as Uint32Array); ctx.nextVisit = h.nextVisit ?? 0; }
  else { // lions from an older world become visitors and will wander off in their own time
    for (let i = 0; i < h.high; i++) if (c.alive[i] && c.species[i] === 2) { c.leaveAt[i] = h.tick + 240 + (c.id[i] % 480); c.gest[i] = 0; }
    ctx.nextVisit = 0;
  }
  ctx.tick = h.tick; ctx.rng.setState(h.rng); ctx.rng.setSpare(h.spare ?? null);
  ctx.pop.fill(0); for (let i = 0; i < c.high; i++) if (c.alive[i]) ctx.pop[c.species[i]]++; // recomputed, not trusted
  void h.pop; ctx.everLived.set(h.everLived); ctx.extinctAt.set(h.extinctAt); ctx.starveCount.set(h.starveCount); ctx.starveWindow.set(h.starveWindow);
  Object.assign(ctx.stats, h.stats); Object.assign(ctx.params, h.params);
  ctx.events.restore(h.events as SimEvent[]); sim.history.samples = h.history ?? [];
  return sim;
}
