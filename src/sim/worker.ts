/// <reference lib="webworker" />
import { Sim } from './sim';
import { EventKind } from './events';
import { lessons } from './learning';
import { SPECIES } from './species';
import { SPEEDS } from '../render/clock';
import { FromMain, ToMain, SNAP_STRIDE } from './protocol';
import { serialize, deserialize, SaveError } from '../persist/save';

const post = (m: ToMain, transfer: Transferable[] = []) => (self as unknown as Worker).postMessage(m, transfer);
let sim: Sim | null = null; let tps = SPEEDS[0].tps; let paused = false; let capacity = 20000;
let pool: Float32Array[] = [];
let lastSnap = 0, lastFields = 0, lastEvents = 0, last = performance.now(), debt = 0, achieved = 0, windowTicks = 0, windowStart = performance.now();

function sendInit() {
  if (!sim) return; const w = sim.world;
  post({ type: 'init', w: w.w, h: w.h, elevation: w.elevation.slice(), water: w.water.slice(), seed: sim.seed });
  sendFields();
}
function sendFields() { if (!sim) return; post({ type: 'fields', plant: sim.world.plant.slice(), fertility: sim.world.fertility.slice(), flora: sim.floraView() }); }
function sendSnap() {
  if (!sim) return; const buf = pool.pop(); if (!buf) return;
  const snap = sim.snapshot(buf); snap.achievedSpeed = achieved;
  post({ type: 'snap', snap }, [snap.data.buffer]);
}
function sendEvents() {
  if (!sim) return; const ev = sim.events.toArray(); post({ type: 'events', events: [...ev.filter(e => e.kind >= EventKind.HumanBirth).slice(-30), ...ev.filter(e => e.kind < EventKind.HumanBirth).slice(-60)], history: sim.history.samples.slice(-400), lessons: lessons(sim.ctx, SPECIES.length) });
}
function handle(m: FromMain) {
  try {
    switch (m.type) {
      case 'start': capacity = m.capacity; sim = new Sim(m.seed, { w: m.w, h: m.h, capacity: m.capacity }); pool = [0, 1, 2].map(() => new Float32Array(capacity * SNAP_STRIDE)); sendInit(); break;
      case 'speed': tps = m.value; debt = 0; break;
      case 'pause': paused = m.value; break;
      case 'step': if (sim) { sim.step(1); sendSnap(); } break;
      case 'recycle': pool.push(m.buffer); break;
      case 'spawn': case 'cull': case 'band': sim?.applyCommand(m); break;
      case 'pick': if (sim) { const id = sim.pick(m.x, m.y, m.r); post({ type: 'picked', info: id > 0 ? sim.inspect(id) : null }); } break;
      case 'inspect': if (sim) post({ type: 'picked', info: sim.inspect(m.id) }); break;
      case 'save': if (sim) { const data = serialize(sim); post({ type: 'saved', data }, [data]); } break;
      case 'load': { const s = deserialize(m.data); sim = s; capacity = s.creatures.capacity; pool = [0, 1, 2].map(() => new Float32Array(capacity * SNAP_STRIDE)); sendInit(); sendEvents(); break; }
    }
  } catch (e) { post({ type: 'error', message: e instanceof SaveError ? e.message : 'Something went wrong: ' + (e as Error).message }); }
}
self.onmessage = (e: MessageEvent<FromMain>) => handle(e.data);

function loop() {
  try {
    const now = performance.now(), dt = Math.min(250, now - last); last = now;
    if (sim && !paused) {
      debt = Math.min(debt + (tps * dt) / 1000, tps * 0.25 + 1);
      const t0 = performance.now(); let ran = 0;
      while (debt >= 1 && performance.now() - t0 < 12) { sim.step(1); debt -= 1; ran++; }
      windowTicks += ran;
    }
    if (now - windowStart > 1000) { achieved = windowTicks / ((now - windowStart) / 1000); windowTicks = 0; windowStart = now; }
    if (sim && now - lastSnap > 50) { lastSnap = now; sendSnap(); }
    if (sim && now - lastFields > 2000) { lastFields = now; sendFields(); }
    if (sim && now - lastEvents > 1000) { lastEvents = now; sendEvents(); }
  } catch (e) {
    // never let one bad tick kill the loop silently: pause and tell the page
    paused = true; post({ type: 'error', message: 'The simulation hit an error and was paused: ' + (e as Error).message });
  }
  setTimeout(loop, paused ? 50 : 4);
}
loop();
