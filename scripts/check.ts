/** usage: check.ts save <file> writes a world in the current format; check.ts load <file...> proves old saves still open and run */
import { readFileSync, writeFileSync } from 'node:fs';
import { Sim } from '../src/sim/sim';
import { serialize, deserialize } from '../src/persist/save';
const [mode, ...files] = process.argv.slice(2);
if (mode === 'save') { const s = new Sim(5, { w: 128, h: 128, capacity: 5000 }); s.step(600); writeFileSync(files[0], new Uint8Array(serialize(s))); console.log('saved', s.populations().join('/')); }
else for (const f of files) { const b = readFileSync(f); const s = deserialize(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer); const before = s.populations().join('/'); s.step(300); console.log(f.split('/').pop(), 'loads:', before, '-> runs:', s.populations().join('/')); }
