import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createDemoAdapter } from '../js/data/demo.js';
import { createFirebaseAdapter } from '../js/data/firebase.js';
import { createToday } from '../js/screens/today.js';
import { makeDom, El } from './helpers/fake-dom.js';

const tick = () => new Promise((r) => setTimeout(r, 0));
class MemoryStorage {
  constructor() { this.m = new Map(); }
  get length() { return this.m.size; }
  key(i) { return [...this.m.keys()][i] ?? null; }
  getItem(k) { return this.m.has(k) ? this.m.get(k) : null; }
  setItem(k, v) { this.m.set(k, String(v)); }
  removeItem(k) { this.m.delete(k); }
}

async function setup() {
  const data = createDemoAdapter(new MemoryStorage());
  await data.signIn('hers');
  const doc = makeDom();
  doc.byId['td-mood-clear'] = new El(doc, 'button');
  doc.byId['td-mood-clear'].root = true;
  const today = createToday({ data, document: doc, showScreen() {} });
  return { data, doc, today, $: (id) => doc.byId[id] };
}
const button = ($, text) => $('td-list').find((c) => c.tag === 'button' && c.textContent === text)[0];

test('editing an entry changes the words and keeps its day and time', async () => {
  const { data, today, $ } = await setup();
  const id = await data.addEntry('first words', new Date(2020, 0, 2, 9));
  await today.show('hers');
  const before = (await data.listEntries()).find((e) => e.id === id);
  $('td-list').find((c) => c.tag === 'button' && c.getAttribute('aria-label')?.startsWith('Edit') && c.parent.parent === $('td-list').children.at(-1))[0].click();
  const box = $('td-list').find((c) => c.tag === 'textarea')[0];
  assert.equal(box.value, 'first words');
  box.value = 'better words';
  box.dispatch('input');
  button($, 'Save changes').click();
  await tick(); await tick();
  assert.deepEqual((await data.listEntries()).find((e) => e.id === id), { ...before, text: 'better words' });
  assert.equal($('td-list').find((c) => c.tag === 'textarea').length, 0);
});

test('blank or unknown edits are refused', async () => {
  const { data } = await setup();
  const id = await data.addEntry('words');
  await assert.rejects(data.updateEntry(id, '  '));
  await assert.rejects(data.updateEntry('nope', 'x'));
});

test('Clear mood removes today\'s mood and hides itself', async () => {
  const { data, today, $ } = await setup();
  await today.show('hers');
  $('td-moons').children[3].click();
  await tick();
  assert.equal($('td-mood-clear').hidden, false);
  $('td-mood-clear').click();
  await tick();
  assert.equal($('td-mood-clear').hidden, true);
  const { dayKey } = await import('../js/lib/days.js');
  assert.equal((await data.getMoods())[dayKey(new Date())], undefined);
});

test('the live adapter offers both and refuses them when signed out', async () => {
  const a = createFirebaseAdapter({ sdk: {}, config: {} });
  await assert.rejects(a.updateEntry('x', 'y'), /Not signed in/);
  await assert.rejects(a.deleteMood('2026-01-01'), /Not signed in/);
});
