import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createCourse } from '../js/screens/course.js';
import { createRail } from '../js/screens/rail.js';
import { nowWeek, daysLeft, totals, normalizeProgress, emptyProgress } from '../js/lib/course.js';
import { createDemoAdapter } from '../js/data/demo.js';
import { createFirebaseAdapter } from '../js/data/firebase.js';
import { createFakeFirebase } from './helpers/fake-firebase.js';
import { El, makeLookbackDom } from './helpers/fake-dom.js';
import { COURSE } from '../js/course-data.js';

const item = (id, k = 'book', extra = {}) => ({ id, k, l: `Item ${id}`, u: '', n: '', o: false, f: false, ...extra });
const course = {
  title: 'Test course', dates: 'd', intro: 'i', start: '2026-11-09', ritual: '2026-11-23', end: '2026-11-26',
  legend: [['s', 'S']], kinds: { book: 'Book', quiz: 'Quiz', essay: 'Essay' }, groups: [['Read', ['book']], ['Test', ['quiz', 'essay']]],
  weeks: [1, 2, 3].map((n) => ({ n, id: `W${n}`, d: 'd', t: `Title ${n}`, tr: 's', unit: 'u', focus: 'f', qs: ['q'],
    items: [item(`W${n}-0`), item(`W${n}-1`, 'quiz'), item(`W${n}-2`, 'essay'), item(`W${n}-3`, 'book', { o: true, u: 'javascript:alert(1)' })] })),
};
const tick = (ms = 5) => new Promise((r) => setTimeout(r, ms));
class MemoryStorage {
  constructor() { this.m = new Map(); }
  get length() { return this.m.size; }
  key(i) { return [...this.m.keys()][i] ?? null; }
  getItem(k) { return this.m.has(k) ? this.m.get(k) : null; }
  setItem(k, v) { this.m.set(k, String(v)); }
  removeItem(k) { this.m.delete(k); }
}
function setup(data) {
  const doc = makeLookbackDom();
  for (const id of ['cr-title', 'cr-dates', 'cr-intro', 'cr-stats', 'cr-legend', 'cr-error', 'cr-retry', 'cr-strip', 'cr-panel', 'cr-save']) { doc.byId[id] = new El(doc, 'x'); doc.byId[id].root = true; }
  const screen = createCourse({ data, course, document: doc, showScreen() {}, now: () => new Date(2026, 10, 18), debounceMs: 1 });
  return { screen, $: (id) => doc.byId[id] };
}
const find = ($, id, key) => $(id).find((c) => c.dataset.key === key)[0];

test('the committed repository holds no course content', () => assert.equal(COURSE, null));

test('weeks, days left and totals', () => {
  assert.equal(nowWeek(course, new Date(2026, 10, 1)), 0);
  assert.equal(nowWeek(course, new Date(2026, 10, 9)), 1);
  assert.equal(nowWeek(course, new Date(2026, 10, 18)), 2);
  assert.equal(nowWeek(course, new Date(2026, 10, 23)), 3);
  assert.equal(daysLeft(course, new Date(2026, 10, 25)), 1);
  assert.deepEqual(totals(course, normalizeProgress({ checked: { 'W1-0': true, 'W1-1': true, 'W1-2': true, 'W1-3': true }, min: { W1: 90 } })), { items: 9, done: 3, weeks: 1, hours: '1.5' });
  assert.deepEqual(normalizeProgress({ checked: { a: 'yes' }, quiz: { a: 500 }, essay: { a: 'x' } }), emptyProgress());
});

test('every week starts closed; ticks, time, quiz and essay are saved; unsafe links are plain text', async () => {
  const data = createDemoAdapter(new MemoryStorage());
  await data.signIn('hers');
  const { screen, $ } = setup(data);
  await screen.show('hers');
  assert.match($('cr-panel').textContent, /Choose a week/);
  find($, 'cr-strip', 'week-1').click();
  assert.equal($('cr-panel').find((c) => c.tag === 'a').length, 0);
  const box = find($, 'cr-panel', 'tick-W2-0');
  box.checked = true;
  box.dispatch('change');
  find($, 'cr-panel', 'add-30').click();
  const quiz = find($, 'cr-panel', 'quiz');
  quiz.value = '80';
  quiz.dispatch('change');
  const essay = find($, 'cr-panel', 'essay');
  essay.value = 'Submitted';
  essay.dispatch('change');
  await tick(20);
  assert.deepEqual(await data.getCourse(), { checked: { 'W2-0': true }, min: { W2: 30 }, quiz: { W2: 80 }, essay: { W2: 'Submitted' } });
  assert.match($('cr-save').textContent, /Saved/);
  await data.signIn('his');
  assert.deepEqual(await data.getCourse(), emptyProgress());
});

test('if progress cannot be opened nothing can be changed or saved over it', async () => {
  let saves = 0;
  const { screen, $ } = setup({ getCourse: async () => { throw new Error('offline'); }, saveCourse: async () => { saves += 1; }, getMembers: async () => null });
  await screen.show('hers');
  assert.equal($('cr-strip').children.length, 0);
  assert.equal($('cr-retry').hidden, false);
  await screen.leave();
  assert.equal(saves, 0);
});

test('leaving saves a waiting tick; clear wipes the screen', async () => {
  const saved = [];
  const { screen, $ } = setup({ getCourse: async () => emptyProgress(), saveCourse: async (p) => { saved.push(p); } });
  await screen.show('his');
  find($, 'cr-strip', 'week-0').click();
  find($, 'cr-panel', 'add-15').click();
  await screen.leave();
  assert.deepEqual(saved.at(-1).min, { W1: 15 });
  screen.clear();
  assert.equal($('cr-panel').children.length, 0);
});

test('the live adapter keeps each person\'s progress separately', async () => {
  const fake = createFakeFirebase();
  const data = createFirebaseAdapter({ sdk: fake.sdk, config: {} });
  await data.signIn('hers', fake.credentials.hers);
  await data.saveCourse({ ...emptyProgress(), checked: { 'W1-0': true } });
  assert.deepEqual((await data.getCourse()).checked, { 'W1-0': true });
  await data.signIn('his', fake.credentials.his);
  assert.deepEqual(await data.getCourse(), emptyProgress());
});

test('both journals and Notes show the course link only when there is a course', () => {
  const doc = makeLookbackDom();
  const labels = (current, courseTitle) => { const host = doc.createElement('aside'); createRail({ host, current, courseTitle, onNavigate() {}, document: doc }); return host.find((c) => c.tag === 'nav')[0].children.map((b) => b.textContent); };
  assert.equal(labels('today', 'Test course')[3], 'Test course');
  assert.equal(labels('notes', 'Test course')[1], 'Test course');
  assert.equal(labels('today', null).includes('Test course'), false);
});
