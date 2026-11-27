import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createDemoAdapter } from '../js/data/demo.js';
import { createFirebaseAdapter } from '../js/data/firebase.js';
import { createFakeFirebase } from './helpers/fake-firebase.js';

class MemoryStorage {
  constructor() { this.m = new Map(); }
  get length() { return this.m.size; }
  key(i) { return [...this.m.keys()][i] ?? null; }
  getItem(k) { return this.m.has(k) ? this.m.get(k) : null; }
  setItem(k, v) { this.m.set(k, String(v)); }
  removeItem(k) { this.m.delete(k); }
}
const targets = {
  async demo() { return { data: createDemoAdapter(new MemoryStorage()), creds: {} }; },
  async firebase() {
    const fake = createFakeFirebase();
    return { data: createFirebaseAdapter({ sdk: fake.sdk, config: {} }), creds: fake.credentials };
  },
};
const read = (data) => new Promise((resolve) => { let stop; stop = data.listenNotes((n) => { resolve(n); Promise.resolve().then(() => stop && stop()); }); });

for (const [name, make] of Object.entries(targets)) {
  test(`${name}: the author can change a note's words; the other person cannot`, async () => {
    const { data, creds } = await make();
    await data.signIn('hers', creds.hers);
    const id = await data.addNote('first');
    const before = (await read(data)).find((n) => n.id === id);
    await data.updateNote(id, 'second');
    assert.deepEqual((await read(data)).find((n) => n.id === id), { ...before, text: 'second', edited: true });
    await assert.rejects(data.updateNote(id, '  '));
    await assert.rejects(data.updateNote('nope', 'x'));
    await data.signIn('his', creds.his);
    await assert.rejects(data.updateNote(id, 'mine now'), /your own notes/);
  });
}
