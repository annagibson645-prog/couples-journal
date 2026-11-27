import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRail, SECTIONS } from '../js/screens/rail.js';
import { makeLookbackDom } from './helpers/fake-dom.js';

function setup(current, members, demo = false) {
  const doc = makeLookbackDom();
  const host = doc.createElement('aside');
  const clicks = [];
  const rail = createRail({ host, current, demo, onNavigate: (k) => clicks.push(k), document: doc });
  const data = { getMembers: async () => members };
  const nav = () => host.find((c) => c.tag === 'nav')[0];
  return { host, rail, clicks, data, nav };
}

test('the live rail: sections then sign out in the menu, with the current one marked', () => {
  const { nav } = setup('lookback');
  const buttons = nav().children;
  assert.deepEqual(buttons.map((b) => b.textContent), SECTIONS.map((s) => s.label));
  assert.deepEqual(buttons.map((b) => b.tag), Array(5).fill('button'));
  assert.deepEqual(buttons.map((b) => b.type), Array(5).fill('button'));
  assert.deepEqual(buttons.map((b) => b.getAttribute('aria-current')), [null, 'page', null, null, null]);
});

test('the back arrow comes first on the rail, above the sigil and the menu, and goes to the doors', () => {
  const { host, clicks } = setup('today');
  const buttons = host.find((c) => c.tag === 'button');
  assert.equal(buttons[0].className, 'rail-back');
  assert.equal(buttons[0].getAttribute('aria-label'), 'Back to the three doors');
  const inner = host.children[0];
  assert.ok(inner.children.indexOf(buttons[0]) < inner.children.findIndex((c) => c.className === 'rail-sigil'));
  buttons[0].click();
  assert.deepEqual(clicks, ['front']);
});

test('other sections navigate (sign out too); the current one does nothing', () => {
  const { nav, clicks } = setup('today');
  const [today, lookback, notes, save, signout] = nav().children;
  today.click(); lookback.click(); notes.click(); save.click(); signout.click();
  assert.deepEqual(clicks, ['lookback', 'notes', 'save', 'signout']);
});

test('show() puts in the plain label, then the real name; clear() wipes it', async () => {
  const { host, rail, data } = setup('today', { names: { hers: 'Maya', his: 'Sam' } });
  const name = () => host.byClass('rail-name').length ? host.byClass('rail-name')[0] : host.find((c) => c.className.includes('rail-name'))[0];
  const p = rail.show('his', data);
  assert.equal(name().textContent, 'His');
  await p;
  assert.equal(name().textContent, 'Sam');
  rail.clear();
  assert.equal(name().textContent, '');
});

test('a failed name lookup leaves the plain label', async () => {
  const { host, rail } = setup('today');
  await rail.show('hers', { getMembers: async () => { throw new Error('x'); } });
  assert.equal(host.find((c) => c.className.includes('rail-name'))[0].textContent, 'Hers');
});

test('the Notes rail: the back arrow, then sign out only', () => {
  const { host, clicks } = setup('notes');
  const buttons = host.find((c) => c.tag === 'button');
  assert.deepEqual(buttons.map((b) => b.textContent), ['← Back', 'My journal', 'Sign out']);
  buttons[0].click(); buttons[1].click(); buttons[2].click();
  assert.deepEqual(clicks, ['front', 'today', 'signout']);
});

test('the Notes rail shows Shared · Both, the name Notes and its line, whoever is signed in', async () => {
  const { host, rail, data } = setup('notes', { names: { hers: 'Maya', his: 'Sam' } });
  await rail.show('notes', data);
  const text = (cls) => host.find((c) => c.className.split(' ').includes(cls))[0].textContent;
  assert.equal(text('kicker'), 'Shared · Both');
  assert.equal(text('rail-name'), 'Notes');
  assert.equal(text('rail-tag'), 'Little letters for the two of us. Only the two of you can read them.');
  rail.clear();
  assert.equal(text('rail-name'), '');
});

test('sample mode: no Sign out; the back arrow still routes through signout on journal screens', () => {
  const { host, nav, clicks } = setup('today', null, true);
  assert.deepEqual(nav().children.map((b) => b.textContent), ['Today', 'Look back', 'Notes', 'Save your journal']);
  host.find((c) => c.className === 'rail-back')[0].click();
  assert.deepEqual(clicks, ['signout']);
});

test('sample mode: the Notes rail has only the back arrow', () => {
  const { host, clicks } = setup('notes', null, true);
  const buttons = host.find((c) => c.tag === 'button');
  assert.deepEqual(buttons.map((b) => b.textContent), ['← Back', 'My journal']);
  buttons[0].click();
  assert.deepEqual(clicks, ['front']);
});
