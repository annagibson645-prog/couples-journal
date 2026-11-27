import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createDemoAdapter } from '../js/data/demo.js';
import { createFirebaseAdapter } from '../js/data/firebase.js';
import { createToday } from '../js/screens/today.js';
import { createCourse } from '../js/screens/course.js';
import { fullBackup } from '../js/lib/backup.js';
import { watchSync, WAITING } from '../js/lib/sync.js';
import { dayKey } from '../js/lib/days.js';
import { createFakeFirebase } from './helpers/fake-firebase.js';
import { makeDom, makeLookbackDom, El } from './helpers/fake-dom.js';

const tick = (ms = 10) => new Promise((r) => setTimeout(r, ms));
class MemoryStorage {
  constructor() { this.m = new Map(); }
  get length() { return this.m.size; }
  key(i) { return [...this.m.keys()][i] ?? null; }
  getItem(k) { return this.m.has(k) ? this.m.get(k) : null; }
  setItem(k, v) { this.m.set(k, String(v)); }
  removeItem(k) { this.m.delete(k); }
}
async function signedIn() {
  const data = createDemoAdapter(new MemoryStorage());
  await data.signIn('hers');
  return data;
}

test('a half-written entry is still there after signing out and in again', async () => {
  const fake = createFakeFirebase();
  const data = createFirebaseAdapter({ sdk: fake.sdk, config: {} });
  await data.signIn('hers', fake.credentials.hers);
  await data.saveDraft('half a thought');
  await data.signOut();
  await data.signIn('hers', fake.credentials.hers);
  assert.equal(await data.getDraft(), 'half a thought');
  assert.equal(await data.whenSynced(5), true);
});

test('a moon tapped while the mood cannot be read changes nothing; later it keeps the saved words', async () => {
  const demo = await signedIn();
  const day = dayKey(new Date());
  await demo.saveMood(day, 3, 'keep these words');
  let broken = true;
  const data = { ...demo, getMoods: async () => { if (broken) throw new Error('offline'); return demo.getMoods(); } };
  const doc = makeDom();
  const today = createToday({ data, document: doc, showScreen() {} });
  await today.show('hers');
  doc.byId['td-moons'].children[7].click();
  await tick();
  assert.deepEqual((await demo.getMoods())[day], { score: 3, note: 'keep these words' });
  assert.match(doc.byId['td-error'].textContent, /nothing was changed/);
  broken = false;
  doc.byId['td-moons'].children[7].click();
  await tick();
  assert.deepEqual((await demo.getMoods())[day], { score: 8, note: 'keep these words' });
});

test('a course screen left open does not undo ticks made on another device', async () => {
  const data = await signedIn();
  const doc = makeLookbackDom();
  for (const id of ['cr-title', 'cr-dates', 'cr-intro', 'cr-stats', 'cr-legend', 'cr-error', 'cr-retry', 'cr-strip', 'cr-panel', 'cr-save']) { doc.byId[id] = new El(doc, 'x'); doc.byId[id].root = true; }
  const item = (id) => ({ id, k: 'book', l: id, u: '', n: '', o: false });
  const course = { title: 't', dates: 'd', intro: 'i', start: '2026-11-30', ritual: '2026-12-14', end: '2026-12-16', legend: [], kinds: {}, groups: [['Read', ['book']]],
    weeks: [{ n: 1, id: 'W1', d: 'd', t: 't', tr: 's', unit: 'u', focus: 'f', qs: [], items: [item('a'), item('b')] }] };
  const screen = createCourse({ data, course, document: doc, showScreen() {}, debounceMs: 1 });
  await screen.show('hers');
  await data.saveCourse({ checked: { a: true }, min: { W1: 30 }, quiz: {}, essay: {} }); // the other device
  const find = (id, key) => doc.byId[id].find((c) => c.dataset.key === key)[0];
  find('cr-strip', 'week-0').click();
  const box = find('cr-panel', 'tick-b');
  box.checked = true;
  box.dispatch('change');
  find('cr-panel', 'add-15').click();
  await tick(30);
  assert.deepEqual(await data.getCourse(), { checked: { a: true, b: true }, min: { W1: 45 }, quiz: {}, essay: {} });
});

test('the full backup holds everything, and fails rather than leave a part out', async () => {
  const data = await signedIn();
  await data.addEntry('an entry');
  await data.saveDraft('unsent');
  await data.addNote('a note');
  const all = await fullBackup(data, 'hers', new Date());
  assert.ok(all.entries.some((e) => e.text === 'an entry'));
  assert.ok(all.notes.some((n) => n.text === 'a note'));
  assert.equal(all.draft, 'unsent');
  assert.ok(all.moods && all.course);
  await assert.rejects(fullBackup({ ...data, getCourse: async () => { throw new Error('x'); } }, 'hers', new Date()));
});

test('writing that is not online yet is said so, then marked saved when it arrives', async () => {
  const lines = [];
  const answers = [false, true];
  await watchSync({ whenSynced: async () => answers.shift() }, (t) => lines.push(t), 'Saved');
  assert.deepEqual(lines, [WAITING, 'Saved']);
  lines.length = 0;
  await watchSync({ whenSynced: async () => true }, (t) => lines.push(t), 'Saved');
  assert.deepEqual(lines, []);
});
