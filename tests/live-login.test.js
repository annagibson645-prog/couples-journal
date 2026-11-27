import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSignIn } from '../js/screens/signin.js';
import { createRouter } from '../js/router.js';
import { PRIVACY_STATEMENT, SHARED_DEVICE_NOTE } from '../js/config.js';
import { El } from './helpers/fake-dom.js';

const tick = () => new Promise((r) => setTimeout(r, 0));

function signinDom() {
  const doc = { activeElement: null, byId: {} };
  doc.createElement = (t) => new El(doc, t);
  doc.getElementById = (id) => doc.byId[id] || null;
  doc.querySelector = () => null;
  for (const id of ['si-sigil', 'si-name', 'si-submit', 'si-label', 'si-help', 'si-email', 'si-password', 'si-error', 'si-forgot-note', 'si-switch', 'si-form', 'si-forgot', 'si-back', 'si-privacy']) {
    doc.byId[id] = new El(doc, 'x'); doc.byId[id].root = true;
  }
  return doc;
}
function live(data, demo = false) {
  const doc = signinDom();
  const signedIn = [];
  const s = createSignIn({ data, demo, document: doc, showScreen() {}, onSignedIn: (...a) => signedIn.push(a), onBack() {} });
  s.show('hers', null);
  return { doc, signedIn, $: (id) => doc.byId[id] };
}

test('live sign-in sends the typed credentials, then forgets the password', async () => {
  const got = [];
  const { $, signedIn } = live({ signIn: async (...a) => { got.push(a); } });
  assert.equal($('si-email').disabled, false);
  $('si-email').value = 'a@example.com';
  $('si-password').value = 'pw';
  $('si-form').dispatch('submit');
  await tick();
  assert.deepEqual(got, [['hers', { email: 'a@example.com', password: 'pw' }]]);
  assert.equal($('si-password').value, '');
  assert.deepEqual(signedIn, [['hers', null]]);
});

test('live sign-in shows the adapter\'s plain message', async () => {
  const { $ } = live({ signIn: async () => { throw new Error('Too many tries. Please wait a few minutes and try again.'); } });
  $('si-form').dispatch('submit');
  await tick();
  assert.equal($('si-error').textContent, 'Too many tries. Please wait a few minutes and try again.');
  assert.equal($('si-error').hidden, false);
});

test('live sign-in shows the privacy statement; sample mode does not', () => {
  const real = live({});
  assert.equal(real.$('si-privacy').hidden, false);
  assert.equal(real.$('si-privacy').textContent, `${PRIVACY_STATEMENT} ${SHARED_DEVICE_NOTE}`);
  assert.equal(live({}, true).$('si-privacy').hidden, true);
});

test('forgot password sends a reset email and does not say whether the account exists', async () => {
  const got = [];
  const { $ } = live({ sendPasswordReset: async (e) => { got.push(e); } });
  $('si-email').value = 'a@example.com';
  $('si-forgot').dispatch('click');
  await tick();
  assert.deepEqual(got, ['a@example.com']);
  assert.match($('si-forgot-note').textContent, /^If that email belongs to this journal/);
});

test('forgot password shows the adapter\'s message on failure', async () => {
  const { $ } = live({ sendPasswordReset: async () => { throw new Error('Enter your email address first.'); } });
  $('si-forgot').dispatch('click');
  await tick();
  assert.equal($('si-forgot-note').textContent, 'Enter your email address first.');
});

function routerWith(results, answer) {
  const calls = { signOut: [], screens: [], gates: [], asked: 0 };
  let session = { door: 'hers' };
  const data = {
    currentSession: () => session,
    signOut: async (o) => { calls.signOut.push(o); const r = results.shift(); if (!(r.unsynced && !r.wiped)) session = null; return r; },
  };
  const none = { show() {}, leave() {}, clear() {} };
  const router = createRouter({ data, today: none, lookback: none, save: none, showScreen: (n) => calls.screens.push(n), showGate: (...a) => calls.gates.push(a), confirm: () => { calls.asked += 1; return answer; } });
  return { router, calls };
}

test('unsynced writing: saying no keeps the person signed in and discards nothing', async () => {
  const { router, calls } = routerWith([{ wiped: false, unsynced: true }], false);
  await router.signOut();
  assert.equal(calls.asked, 1);
  assert.deepEqual(calls.signOut, [undefined]);
  assert.deepEqual(calls.screens, ['front']);
});

test('unsynced writing: saying yes forces the sign-out', async () => {
  const { router, calls } = routerWith([{ wiped: false, unsynced: true }, { wiped: true, unsynced: true }], true);
  await router.signOut();
  assert.deepEqual(calls.signOut, [undefined, { force: true }]);
  assert.deepEqual(calls.screens, ['front']);
  assert.equal(calls.gates.length, 0);
});

test('a device copy that could not be cleared is reported', async () => {
  const { router, calls } = routerWith([{ wiped: false, unsynced: false }], true);
  await router.signOut();
  assert.equal(calls.asked, 0);
  assert.match(calls.gates[0][1], /Close the journal's other tabs/);
});

test('a clean sign-out asks nothing and goes to the front page', async () => {
  const { router, calls } = routerWith([{ wiped: true, unsynced: false }], true);
  await router.signOut({ type: 'click' }); // a click event passed by a button is ignored
  assert.deepEqual(calls.signOut, [undefined]);
  assert.deepEqual(calls.screens, ['front']);
});
