import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHistory } from '../js/lib/history.js';

function fakeWindow() {
  const stack = [null];
  let at = 0;
  const listeners = [];
  const win = {
    history: {
      get state() { return stack[at]; },
      pushState(s) { stack.splice(at + 1, stack.length, s); at += 1; },
      replaceState(s) { stack[at] = s; },
    },
    addEventListener: (_t, f) => listeners.push(f),
  };
  const back = async () => { at -= 1; for (const f of listeners) await f({ state: stack[at] }); };
  return { win, back, names: () => stack.map((s) => s && s.screen), at: () => at };
}

test('back walks one screen at a time, and sign-in is not a place to return to', async () => {
  const w = fakeWindow();
  const went = [];
  let trail;
  trail = createHistory({ win: w.win, go: async (n) => { went.push(n); trail.record(n); } });
  for (const n of ['front', 'signin', 'today', 'lookback']) trail.record(n);
  assert.deepEqual(w.names(), ['front', 'today', 'lookback']);
  await w.back();
  await w.back();
  assert.deepEqual(went, ['today', 'front']);
  assert.equal(w.at(), 0);
});

test('a back step that lands elsewhere (signed out) replaces the entry, so back never loops', async () => {
  const w = fakeWindow();
  let trail;
  trail = createHistory({ win: w.win, go: async () => trail.record('front') });
  for (const n of ['front', 'today', 'lookback']) trail.record(n);
  await w.back();
  assert.equal(w.at(), 1);
  await w.back();
  assert.equal(w.at(), 0);
});

test('without browser history nothing happens', () => {
  createHistory({ win: {}, go() {} }).record('today');
});
