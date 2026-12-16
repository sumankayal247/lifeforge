import { test, expect } from 'vitest';
import { EventKind as K, SimEvent } from '../src/sim/events';
import { TABS, inTab, recentForFeed } from '../src/ui/feed';

const ev = (tick: number, kind: K): SimEvent => ({ tick, kind, species: 0, a: 0, b: 0, x: 0, y: 0, importance: 1, count: 1 });
const kindsIn = (tab: string) => Object.values(K).filter((k): k is K => typeof k === 'number' && inTab(tab, ev(0, k))).map(k => K[k]).sort();

test('each tab shows the right kinds of event', () => {
  expect(TABS).toEqual(['All', 'People', 'Deaths', 'Births', 'Major']);
  expect(kindsIn('People')).toEqual(['CampFounded', 'CampMoved', 'Couple', 'Garden', 'HumanBirth', 'HumanDeath', 'Newcomer']);
  expect(kindsIn('Deaths')).toEqual(['Death', 'HumanDeath']);
  expect(kindsIn('Births')).toEqual(['Birth', 'HumanBirth']);
  expect(kindsIn('Major')).toEqual(['CampFounded', 'CampMoved', 'Drought', 'Extinction', 'Famine', 'Garden', 'Migration', 'Newcomer', 'Outbreak']);
  expect(kindsIn('All').length).toBe(Object.values(K).filter(k => typeof k === 'number').length);
});
test('a flood of rabbit deaths does not push the rare events out of their tabs', () => {
  const all = [ev(1, K.Extinction), ev(2, K.HumanBirth), ev(3, K.Birth), ...Array.from({ length: 5000 }, (_, n) => ev(10 + n, K.Death))];
  const sent = recentForFeed(all);
  for (const t of TABS) expect(sent.some(e => inTab(t, e)), t).toBe(true);
  expect(sent.length).toBeLessThan(400);
  expect(sent.map(e => e.tick)).toEqual([...sent.map(e => e.tick)].sort((a, b) => a - b));
});

import { FeedLog } from '../src/ui/feed';
test('a tab shows only what happens after it was opened', () => {
  const log = new FeedLog();
  log.open('All', 100);
  log.add([ev(40, K.Death), ev(100, K.Birth), ev(130, K.Death)]);
  expect(log.items.map(e => e.tick)).toEqual([130]);
});
test('switching tabs starts fresh, including when coming back', () => {
  const log = new FeedLog();
  log.open('All', 0); log.add([ev(10, K.Death)]);
  log.open('Births', 50); expect(log.items).toEqual([]);
  log.add([ev(10, K.Death), ev(60, K.Birth), ev(70, K.Death)]);
  expect(log.items.map(e => e.kind)).toEqual([K.Birth]);
  log.open('All', 90); expect(log.items).toEqual([]);
});
test('clear empties the tab and only newer events come in', () => {
  const log = new FeedLog();
  log.open('Deaths', 0); log.add([ev(10, K.Death)]);
  log.clear(20);
  log.add([ev(10, K.Death), ev(30, K.Death)]);
  expect(log.items.map(e => e.tick)).toEqual([30]);
});
test('the same event arriving again is not listed twice, but its count updates', () => {
  const log = new FeedLog();
  log.open('All', 0); log.add([ev(10, K.Death)]); log.add([{ ...ev(10, K.Death), count: 7 }]);
  expect(log.items.length).toBe(1); expect(log.items[0].count).toBe(7);
});
test('newest first, and the list cannot grow without limit', () => {
  const log = new FeedLog();
  log.open('All', 0); log.add(Array.from({ length: 900 }, (_, n) => ev(n + 1, K.Extinction)));
  expect(log.items.length).toBeLessThanOrEqual(400); expect(log.items[0].tick).toBe(900);
});
