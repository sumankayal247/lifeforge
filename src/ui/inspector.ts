import { CreatureInfo } from '../sim/protocol';
import { SPECIES } from '../sim/species';
import { ACTION_NAMES } from '../sim/actions';
import { TICKS_PER_YEAR } from '../sim/plants';
import { TRAIT_NAMES } from '../sim/humans';
const GENES = ['speed', 'senses', 'endurance', 'metabolism', 'fertility', 'lifespan', 'disease resist', 'boldness', 'social', 'vigilance', 'patience', 'habitat'];
const MEM = ['food', 'water', 'danger'];
const bar = (v: number, col: string) => `<span style="display:inline-block;width:44px;height:6px;background:#1b2b22;border-radius:3px;vertical-align:middle"><span style="display:block;width:${Math.round(Math.max(0, Math.min(1, v)) * 100)}%;height:6px;background:${col};border-radius:3px"></span></span>`;
export function renderInspector(el: HTMLElement, i: CreatureInfo | null): void {
  if (!i) { el.innerHTML = '<div style="opacity:.6;padding:4px 0">Click a creature to inspect it. F follows it.</div>'; return; }
  const sp = SPECIES[i.species];
  if (i.person) {
    const p = i.person;
    el.innerHTML = `<div style="margin:6px 0 2px"><b style="color:${sp.color};font-size:15px">${p.name}</b> ${i.sex === 0 ? '♀' : '♂'} · ${Math.floor(i.age / TICKS_PER_YEAR)} years old${i.pregnant ? ' · expecting' : ''}${i.infected ? ' · ill' : ''}</div>
    <div style="font-style:italic;margin:3px 0">${p.why}</div>
    <div>energy ${bar(i.energy, '#e0b04a')} water ${bar(i.water, '#4aa3e0')} health ${bar(i.health, '#6ac26a')}</div>
    <div style="opacity:.85;margin-top:3px">${p.partner ? 'partner: ' + p.partner : 'no partner'} · ${p.children} living ${p.children === 1 ? 'child' : 'children'}</div>
    <div style="opacity:.85">${p.camp ? `camp of ${p.camp.people}, ${p.camp.food.toFixed(0)} food stored, ${p.camp.wood < 0.5 ? 'no firewood' : Math.round(p.camp.wood) + ' days of firewood'}` : 'no camp'}</div>
    <details open style="margin-top:3px"><summary>temperament</summary>${p.traits.map((v, k) => `<div style="font-size:11px">${TRAIT_NAMES[k]} ${bar(v, '#f06292')}</div>`).join('')}</details>`;
    return;
  }
  el.innerHTML = `<div style="margin:6px 0 2px"><b style="color:${sp.color}">${sp.name} #${i.id}</b> ${i.sex === 0 ? '♀' : '♂'} · ${(i.age / TICKS_PER_YEAR).toFixed(1)} y ${i.adult ? '' : '(juvenile)'} · ${ACTION_NAMES[i.action]}${i.pregnant ? ' · pregnant' : ''}${i.infected ? ' · sick' : ''}</div>
  <div>energy ${bar(i.energy, '#e0b04a')} water ${bar(i.water, '#4aa3e0')} health ${bar(i.health, '#6ac26a')}</div>
  <div style="margin-top:3px">${describeLessons(i.wary ?? 0, i.cover ?? 0)} · generation ${i.generation ?? 0}</div>
  <div style="opacity:.85;margin-top:3px">parents ${i.parentIds[0] ? '#' + i.parentIds[0] + ' & #' + i.parentIds[1] : 'founder'}</div>
  <details open style="margin-top:3px"><summary>genes</summary>${i.genes.map((v, k) => `<div style="font-size:11px">${GENES[k]} ${bar(v, '#9b8cff')}</div>`).join('')}</details>
  <details style="margin-top:3px"><summary>memory (${i.memory.length})</summary>${i.memory.map(m => `<div style="font-size:11px">${MEM[m.kind]} at ${m.x.toFixed(0)},${m.y.toFixed(0)} ${bar(m.w, '#caa')}</div>`).join('') || '<div style="font-size:11px;opacity:.6">nothing yet</div>'}</details>`;
}

function describeLessons(wary: number, cover: number): string {
  const w = wary > 0.45 ? 'very wary' : wary > 0.15 ? 'wary' : wary < -0.15 ? 'bold' : 'nothing learned about predators yet';
  const c = cover > 0.2 ? ', keeps to the trees' : cover < -0.2 ? ', prefers open ground' : '';
  return 'learned: ' + w + c;
}
