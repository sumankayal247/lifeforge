import { Sim } from '../src/sim/sim';
import { EventKind } from '../src/sim/events';
const s = new Sim(1, { w: 64, h: 64, capacity: 8000 }); s.step(6500);
const e = s.events.toArray(); const k: Record<string, number> = {}; for (const x of e) k[EventKind[x.kind]] = (k[EventKind[x.kind]] ?? 0) + x.count; console.log(JSON.stringify(k));
let inf = 0; const c = s.creatures; for (let i = 0; i < c.high; i++) if (c.alive[i] && (c.flags[i] & 8)) inf++; console.log('infected now', inf);
