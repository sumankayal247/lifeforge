import { Camera } from './render/camera';
import { Renderer } from './render/renderer';
import { SPECIES, HUMAN } from './sim/species';
import { ToMain, Snapshot, CreatureInfo, FromMain } from './sim/protocol';
import { SimEvent, EventKind } from './sim/events';
import { drawGraph, Sample } from './ui/graphs';
import { renderInspector } from './ui/inspector';
import { describe, when } from './ui/narrative';
import { putSave, getSave, clearSave, backupSave } from './persist/idb';
import { TICKS_PER_YEAR } from './sim/plants';
import { TickClock, SPEEDS, DEFAULT_SPEED } from './render/clock';
import { TABS, FeedLog } from './ui/feed';
const clock = new TickClock();
function setSpeed() { clock.setRate(SPEEDS[speed].tps); send({ type: 'speed', value: SPEEDS[speed].tps }); }

const canvas = document.getElementById('view') as HTMLCanvasElement, hud = document.getElementById('hud')!, graph = document.getElementById('graph') as HTMLCanvasElement;
const inspectEl = document.getElementById('inspect')!, feed = document.getElementById('feed')!;
const cam = new Camera(window.innerWidth, window.innerHeight), renderer = new Renderer(canvas);
const worker = new Worker(new URL('./sim/worker.ts', import.meta.url), { type: 'module' });
const send = (m: FromMain, t: Transferable[] = []) => worker.postMessage(m, t);
let snap: Snapshot | null = null, worldW = 256, worldH = 256, speed = DEFAULT_SPEED, paused = false, selected: CreatureInfo | null = null;
let follow = false, director = false, directorUntil = 0, history: Sample[] = [], events: SimEvent[] = [], seed = 1, message = '', lastSaveAt = performance.now(), fps = 0;


function resize() { const d = Math.min(2, window.devicePixelRatio || 1); canvas.width = Math.floor(window.innerWidth * d); canvas.height = Math.floor(window.innerHeight * d); cam.resize(canvas.width, canvas.height); }
window.addEventListener('resize', resize); resize();

function startWorld(s: number) { seed = s; selected = null; renderer.selected = 0; send({ type: 'start', seed: s, w: 256, h: 256, capacity: 20000 }); }
worker.onmessage = (e: MessageEvent<ToMain>) => {
  const m = e.data;
  if (m.type === 'init') { booting = false; feedOpened = false; events = []; snap = null; feedLog.clear(0); clock.reset(); renderer.reset(); setSpeed(); worldW = m.w; worldH = m.h; renderer.setWorld(m.w, m.h, m.elevation, m.water); cam.minZoom = 0.5; cam.fit(m.w, m.h); seed = m.seed; }
  else if (m.type === 'snap') { snap = m.snap; renderer.pushSnapshot(m.snap, clock.onSnapshot(m.snap.tick, performance.now())); send({ type: 'recycle', buffer: m.snap.data }, [m.snap.data.buffer]); }
  else if (m.type === 'fields') { renderer.setFields(m.plant, m.fertility, snap?.season ?? 0.5); renderer.setFlora(m.flora); }
  else if (m.type === 'picked') { if (meeting && m.info?.id !== meeting) return; meeting = 0; selected = m.info; renderer.selected = m.info?.id ?? 0; renderInspector(inspectEl, selected); }
  else if (m.type === 'events') { events = m.events; history = m.history; drawGraph(graph, history); renderFeed(); renderLearned(m.lessons); }
  else if (m.type === 'saved') { lastSaveAt = performance.now(); if (pendingExport) { download(m.data); pendingExport = false; } else putSave(m.data).catch(() => {}); }
  else if (m.type === 'error') { message = m.message; setTimeout(() => (message = ''), 12000); if (booting) { booting = false; message = 'Your previous world could not be opened, so a new one was started. The old save was kept. (' + m.message + ')'; backupSave().catch(() => {}).finally(() => startWorld(1)); } }
};
let pendingExport = false, booting = true, meeting = 0, bandAskedAt = 0;
function download(data: ArrayBuffer) { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([data])); a.download = `lifeforge-${seed}.lfrg`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); }

function renderLearned(ls: import('./sim/learning').Lesson[]) {
  const rows = ls.filter(l => l.species !== HUMAN && l.animals > 0).map(l => `<tr><td style="color:${SPECIES[l.species].color}">${SPECIES[l.species].name}</td><td style="text-align:right">${l.wary >= 0 ? '+' : ''}${Math.round(l.wary * 100)}</td><td style="text-align:right">${l.cover >= 0 ? '+' : ''}${Math.round(l.cover * 100)}</td><td style="text-align:right">${l.generation.toFixed(1)}</td></tr>`).join('');
  document.getElementById('learned')!.innerHTML = rows ? `<div style="margin-top:6px;opacity:.7">What they have learned</div><table style="width:100%;font-size:11px;border-collapse:collapse"><tr style="opacity:.6"><td></td><td style="text-align:right">wariness</td><td style="text-align:right">likes cover</td><td style="text-align:right">generation</td></tr>${rows}</table>` : '';
}
// Event log. The tab bar is built once; each tab is a live view that starts empty when opened or cleared.
feed.innerHTML = `<div id="feed-tabs" style="display:flex;flex-wrap:wrap;gap:3px;margin:8px 0 4px">${TABS.map(t => `<button data-tab="${t}" style="padding:1px 6px;font-size:11px">${t}</button>`).join('')}<button id="feed-clear" style="padding:1px 6px;font-size:11px;margin-left:auto">Clear</button></div><div id="feed-list" style="max-height:38vh;overflow-y:auto;overscroll-behavior:contain"></div>`;
const feedList = document.getElementById('feed-list')!, tabBtns = Array.from(feed.querySelectorAll<HTMLButtonElement>('button[data-tab]'));
const feedLog = new FeedLog();
const nowTick = () => snap?.tick ?? 0;
tabBtns.forEach(b => b.addEventListener('click', () => { feedLog.open(b.dataset.tab!, nowTick()); renderFeed(); feedList.scrollTop = 0; b.blur(); }));
document.getElementById('feed-clear')!.addEventListener('click', ev => { feedLog.clear(nowTick()); renderFeed(); (ev.currentTarget as HTMLElement).blur(); });
feedList.addEventListener('click', ev => {
  const row = (ev.target as HTMLElement).closest<HTMLElement>('div[data-k]'), e = row && feedLog.items[Number(row.dataset.k)];
  if (e && (e.x || e.y)) { cam.x = e.x; cam.y = e.y; cam.cancelZoom(); cam.zoom = Math.max(cam.zoom, 8); follow = false; }
});
let feedOpened = false, feedHtml = '';
function renderFeed() {
  tabBtns.forEach(b => { const on = b.dataset.tab === feedLog.tab; b.style.background = on ? '#3f8a5c' : ''; b.style.borderColor = on ? '#8fe0ab' : ''; });
  if (!feedOpened && snap) { feedOpened = true; feedLog.clear(snap.tick); }
  feedLog.add(events);
  const html = feedLog.items.length
    ? feedLog.items.map((e, k) => `<div data-k="${k}"${e.kind >= EventKind.HumanBirth ? ' style="color:#f8a5c0"' : ''}>${describe(e, worldW, worldH)}</div>`).join('')
    : '<div style="opacity:.6;cursor:default">Nothing yet. New events will appear here.</div>';
  if (html === feedHtml) return;
  // new rows arrive at the top: if you have scrolled down to read, stay where you were
  const at = feedList.scrollTop, before = feedList.scrollHeight;
  feedList.innerHTML = feedHtml = html;
  if (at > 4) feedList.scrollTop = at + (feedList.scrollHeight - before);
}
renderFeed();
// ---- input ----
let dragging = false, lx = 0, ly = 0, moved = 0;
canvas.addEventListener('pointerdown', e => { dragging = true; lx = e.clientX; ly = e.clientY; moved = 0; canvas.setPointerCapture(e.pointerId); });
canvas.addEventListener('pointermove', e => { if (!dragging) return; const d = canvas.width / window.innerWidth; const dx = (e.clientX - lx) * d, dy = (e.clientY - ly) * d; moved += Math.abs(dx) + Math.abs(dy); cam.x -= dx / cam.zoom; cam.y -= dy / cam.zoom; lx = e.clientX; ly = e.clientY; if (moved > 4) { follow = false; director = false; } });
canvas.addEventListener('pointerup', e => { dragging = false; if (moved < 5) { const d = canvas.width / window.innerWidth; const p = cam.screenToWorld(e.clientX * d, e.clientY * d); send({ type: 'pick', x: p.x, y: p.y, r: Math.max(1.5, 14 / cam.zoom) }); } });
canvas.addEventListener('wheel', e => { e.preventDefault(); const d = canvas.width / window.innerWidth; cam.zoomToward(e.clientX * d, e.clientY * d, Math.exp(-e.deltaY * 0.0015)); }, { passive: false });
window.addEventListener('keydown', e => {
  if ((e.target as HTMLElement).tagName === 'INPUT') return;
  if (e.key === ' ') { paused = !paused; send({ type: 'pause', value: paused }); e.preventDefault(); }
  else if (e.key >= '1' && e.key <= String(SPEEDS.length)) { speed = Number(e.key) - 1; setSpeed(); }
  else if (e.key === 'f' || e.key === 'F') follow = !follow && !!selected;
  else if (e.key === 'c' || e.key === 'C') { director = !director; directorUntil = 0; }
  else if (e.key === '.') send({ type: 'step' });
  else if (e.key === 'Home') cam.fit(worldW, worldH);
});
// ---- HUD: buttons are built once (static listeners); only the stats text updates ----
hud.innerHTML = `<div id="h-top"></div><div id="h-stats"></div><div id="h-btns"><button id="b-pause">Pause</button> <button id="b-save">Export</button> <label class="b"><input id="f-imp" type="file" style="display:none" accept=".lfrg">Import</label> <button id="b-new">New world</button> <button id="b-meet">Meet someone</button></div><div id="h-speeds" style="display:flex;flex-wrap:wrap;gap:3px;margin:5px 0">${SPEEDS.map((v, k) => `<button data-speed="${k}" title="${v.hint}">${v.label}</button>`).join('')}</div><span style="opacity:.65;font-size:11px">drag pan · wheel zoom · click inspect · F follow · C director · space pause · 1-8 speed · . step</span><div id="h-msg" style="color:#f99"></div>`;
const q = (id: string) => document.getElementById(id)!;
q('b-pause').addEventListener('click', () => { paused = !paused; send({ type: 'pause', value: paused }); });
const speedBtns = Array.from(hud.querySelectorAll<HTMLButtonElement>('button[data-speed]'));
speedBtns.forEach(b => b.addEventListener('click', () => { speed = Number(b.dataset.speed); setSpeed(); b.blur(); }));
let shownSpeed = -1;
q('b-save').addEventListener('click', () => { pendingExport = true; send({ type: 'save' }); });
q('b-new').addEventListener('click', () => { clearSave().finally(() => startWorld(Math.floor(Math.random() * 1e6) + 1)); });
q('f-imp').addEventListener('change', async ev => { const f = (ev.target as HTMLInputElement).files?.[0]; if (f) { const data = await f.arrayBuffer(); send({ type: 'load', data }, [data]); (ev.target as HTMLInputElement).value = ''; } });
let meetIndex = 0;
q('b-meet').addEventListener('click', () => {
  const ids = renderer.idsOf(HUMAN);
  if (!ids.length) { if (performance.now() - bandAskedAt < 4000) return; bandAskedAt = performance.now(); send({ type: 'band' }); message = 'A band of people is arriving…'; setTimeout(() => (message = ''), 4000); return; }
  const id = ids[meetIndex++ % ids.length]; selected = { id } as CreatureInfo; renderer.selected = id;
  meeting = id; send({ type: 'inspect', id }); follow = true; director = false; cam.cancelZoom(); cam.zoom = Math.max(cam.zoom, 26);
  const p = renderer.position(id); if (p) { cam.x = p.x; cam.y = p.y; }
});
let lastTop = '', lastStats = '', lastMsg = '';
function updateHud() {
  const s = snap; const top = `<b>LIFEFORGE</b> ${s ? when(s.tick) : ''} · day ${s ? Math.floor((s.tick % TICKS_PER_YEAR) / 24) + 1 : '-'}`;
  const pops = s ? s.populations.map((p, i) => `<span style="color:${SPECIES[i].color}">${SPECIES[i].name} ${p}</span>`).join(' · ') : 'starting…';
  const stats = `${pops}<br><b>${SPEEDS[speed].label}</b> · ${SPEEDS[speed].hint}${s && !paused && s.achievedSpeed > 0 && s.achievedSpeed < SPEEDS[speed].tps * 0.8 ? ` (your computer is managing ${Math.round(s.achievedSpeed)} hours/s)` : ''} ${paused ? '· PAUSED' : ''} · ${fps.toFixed(0)} fps${director ? ' · director' : ''}${follow ? ' · following' : ''}`;
  if (top !== lastTop) { lastTop = top; q('h-top').innerHTML = top; }
  if (stats !== lastStats) { lastStats = stats; q('h-stats').innerHTML = stats; }
  if (message !== lastMsg) { lastMsg = message; q('h-msg').textContent = message; }
  q('b-pause').textContent = paused ? 'Resume' : 'Pause';
  if (shownSpeed !== speed) { shownSpeed = speed; speedBtns.forEach((b, k) => { b.style.background = k === speed ? '#3f8a5c' : ''; b.style.borderColor = k === speed ? '#8fe0ab' : ''; }); }
  q('b-meet').textContent = s && !s.populations[HUMAN] ? 'Add people' : 'Meet someone';
}
// ---- director: glide to the most important recent event ----
function directorTick(now: number) {
  if (!director || now < directorUntil) return;
  const recent = events.filter(e => e.tick > (snap?.tick ?? 0) - 960 && (e.x || e.y)); if (!recent.length) { directorUntil = now + 2000; return; }
  const best = recent.reduce((a, b) => (b.importance > a.importance ? b : a)); cam.x += (best.x - cam.x) * 0.0; cam.y += 0; (cam as any)._goal = { x: best.x, y: best.y }; directorUntil = now + 9000;
}
function frame(now: number) {
  const dt = now - ((frame as any).t || now - 16);
  fps = fps * 0.9 + (1000 / Math.max(1, dt)) * 0.1; (frame as any).t = now;
  cam.update(dt);
  directorTick(now); const goal = (cam as any)._goal as { x: number; y: number } | undefined;
  if (director && goal) { cam.x += (goal.x - cam.x) * 0.04; cam.y += (goal.y - cam.y) * 0.04; cam.zoom += (14 - cam.zoom) * 0.02; }
  if (follow && selected) { const p = renderer.position(selected.id); if (p) { cam.x += (p.x - cam.x) * 0.15; cam.y += (p.y - cam.y) * 0.15; } else follow = false; }
  if (snap) renderer.draw(snap, cam, clock.alpha(now));
  updateHud(); requestAnimationFrame(frame);
}
setInterval(() => { if (selected) send({ type: 'inspect', id: selected.id }); }, 500);
setInterval(() => { send({ type: 'save' }); }, 60000);
document.addEventListener('visibilitychange', () => { if (document.hidden) send({ type: 'save' }); });
// ---- boot: resume the autosave if there is one ----
(async () => {
  try { const saved = await getSave(); if (saved) { send({ type: 'load', data: saved }, [saved]); } else startWorld(1); } catch { startWorld(1); }
  requestAnimationFrame(frame);
})();
void lastSaveAt;
