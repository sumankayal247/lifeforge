import { Sim } from '../src/sim/sim';
import { FOX } from '../src/sim/species';
const s = new Sim(7, { w: 256, h: 256, capacity: 20000 }); s.step(240);
const c = s.creatures; const st = s.ctx.stats; const a0 = st.attacks, k0 = st.kills;
const foxes: number[] = []; for (let i = 0; i < c.high; i++) if (c.alive[i] && c.species[i] === FOX) foxes.push(i);
console.log('foxes', foxes.length);
let H = 0, hasTarget = 0, near = 0, dsum = 0;
for (let t = 0; t < 240; t++) { s.step(1); }
console.log('attacks', st.attacks - a0, 'kills', st.kills - k0);
for (const i of foxes) if (c.alive[i] && c.action[i] === 4) { H++; const sl = c.resolve(c.targetSlot[i], c.targetId[i]); if (sl >= 0) { hasTarget++; const d = Math.hypot(c.x[sl] - c.x[i], c.y[sl] - c.y[i]); dsum += d; if (d < 3) near++; } }
console.log('hunting', H, 'with live target', hasTarget, 'avg dist', (dsum / Math.max(1, hasTarget)).toFixed(1), 'within 3', near);
for (const i of foxes.slice(0, 6)) if (c.alive[i]) console.log('fox', c.id[i], 'act', c.action[i], 'E', c.energy[i].toFixed(2), 'pos', c.x[i].toFixed(0), c.y[i].toFixed(0), 'tgt', c.tx[i].toFixed(0), c.ty[i].toFixed(0), 'slot', c.targetSlot[i], 'v', Math.hypot(c.vx[i], c.vy[i]).toFixed(2));
