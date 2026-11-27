// Demo adapter: implements the data interface (see contract.md) over
// localStorage. Not secure and not private: sample mode only.
import { normalizeProgress } from '../lib/course.js';
import { cloneData } from '../lib/clone.js';
import { dayKey } from '../lib/days.js';
import { isValidScore } from '../lib/moodlogic.js';
import { buildSeed } from './sample-seed.js';

const PREFIX = 'journal-demo:';
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
const MEMBERS = { names: { hers: 'Hers', his: 'His' }, doors: { hers: 'demo-hers', his: 'demo-his' } };

const SAVE_FAILED = 'Could not save on this device (storage may be full or blocked).';

// Minimal in-memory stand-in with the localStorage methods this adapter uses.
class MemoryStore {
  constructor() { this.m = new Map(); }
  get length() { return this.m.size; }
  key(i) { return [...this.m.keys()][i] ?? null; }
  getItem(k) { return this.m.has(k) ? this.m.get(k) : null; }
  setItem(k, v) { this.m.set(k, String(v)); }
  removeItem(k) { this.m.delete(k); }
}

// Real localStorage if it works; otherwise memory for this visit. Never throws.
function resolveStorage(given) {
  if (given) return given;
  try {
    const s = globalThis.localStorage;
    s.getItem(PREFIX + 'probe');
    return s;
  } catch (e) {
    return new MemoryStore();
  }
}

export function createDemoAdapter(given) {
  let storage = resolveStorage(given);
  let session = null;
  // In-memory copy of the signed-in person's journal data; cleared on signOut.
  let cache = null; // { moods, entries }
  const noteListeners = new Set();
  // Drafts that could not be written to storage live here for this visit.
  const memDrafts = {};

  const read = (key) => {
    try { return JSON.parse(storage.getItem(PREFIX + key)); } catch (e) { return null; }
  };
  // A failed write (quota, blocked) becomes a friendly error; callers commit
  // to the in-memory cache only after write() succeeds.
  const write = (key, value) => {
    try { storage.setItem(PREFIX + key, JSON.stringify(value)); } catch (e) { throw new Error(SAVE_FAILED); }
  };

  function seedIfNeeded() {
    if (read('seeded')) return;
    const seed = buildSeed(new Date());
    try {
      write('hers', seed.hers);
      write('his', seed.his);
      write('notes', seed.notes);
      write('seeded', true);
    } catch (e) {
      // Can't persist here: keep the sample data in memory for this visit.
      storage = new MemoryStore();
      write('hers', seed.hers);
      write('his', seed.his);
      write('notes', seed.notes);
      write('seeded', true);
    }
  }

  function requireSession() {
    if (!session) throw new Error('Not signed in.');
    return session;
  }
  const mine = () => {
    const s = requireSession();
    if (!cache) cache = read(s.door) || { moods: {}, entries: [] };
    return cache;
  };
  // Write the next state first; only then does it become the cache.
  const commit = (next) => { write(requireSession().door, next); cache = next; };
  const readNotes = () => (read('notes') || []).slice().sort((a, b) => b.createdAt - a.createdAt);
  const newId = (p) => `${p}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
  const emitNotes = () => { for (const cb of noteListeners) cb(readNotes()); };

  return {
    // Nothing to restore in sample mode: ready at once.
    async ready() {},

    async signIn(door) {
      // Notes has no login of its own: callers pick hers or his.
      if (door !== 'hers' && door !== 'his') throw new Error('Sign in as hers or his.');
      seedIfNeeded();
      session = { uid: MEMBERS.doors[door], door };
      cache = null;
      return session;
    },

    // Demo choice: sign-out also resets the sample data (every journal-demo: key),
    // so nothing typed in sample mode lingers on the device.
    async signOut() {
      session = null;
      cache = null;
      noteListeners.clear();
      for (const k of Object.keys(memDrafts)) delete memDrafts[k];
      // Best effort: a blocked or failing store must not stop sign-out finishing.
      try {
        const doomed = [];
        for (let i = 0; i < storage.length; i++) {
          const k = storage.key(i);
          if (k && k.startsWith(PREFIX)) doomed.push(k);
        }
        for (const k of doomed) {
          try { storage.removeItem(k); } catch (e) {
            // A draft must not stay readable: overwrite its text, best effort.
            if (k.startsWith(PREFIX + 'draft:')) { try { storage.setItem(k, JSON.stringify('')); } catch (e2) { /* nothing more to do */ } }
          }
        }
      } catch (e) { /* storage unreadable: nothing more to clear */ }
      return { wiped: true, unsynced: false }; // nothing is ever unsynced in sample mode; `force` is ignored
    },

    currentSession() { return session; },

    // Sample data never leaves the device, so there is nothing to wait for.
    async whenSynced() { return true; },

    async getMembers() { return cloneData(MEMBERS); },

    async saveMood(day, score, note) {
      if (typeof day !== 'string' || !DAY_RE.test(day)) throw new Error('Invalid day.');
      if (!isValidScore(score)) throw new Error('Mood must be a whole number from 1 to 10.');
      const m = mine();
      commit({ ...m, moods: { ...m.moods, [day]: note ? { score, note: String(note) } : { score } } });
    },

    async getMoods() { return cloneData(mine().moods); },

    async addEntry(text, now = new Date()) {
      if (typeof text !== 'string' || !text.trim()) throw new Error('Write something first.');
      const m = mine();
      const id = newId('e');
      commit({ ...m, entries: [...m.entries, { id, day: dayKey(now), text, createdAt: now.getTime() }] });
      return id;
    },

    async listEntries() {
      return cloneData(mine().entries).sort((a, b) => b.createdAt - a.createdAt);
    },

    // The unsent writing box, one per person. Never throws on a storage
    // problem: the draft is kept in memory for this visit instead.
    async saveDraft(text) {
      const s = requireSession();
      const key = 'draft:' + s.door;
      const value = typeof text === 'string' ? text : '';
      try {
        if (value) storage.setItem(PREFIX + key, JSON.stringify(value));
        else storage.removeItem(PREFIX + key);
        delete memDrafts[s.door];
      } catch (e) {
        if (!value) {
          // Removal failed: blank the stored text instead, so the old draft can
          // never come back. If even that fails, remember "no draft" in memory.
          try { storage.setItem(PREFIX + key, JSON.stringify('')); delete memDrafts[s.door]; } catch (e2) { memDrafts[s.door] = ''; }
        } else memDrafts[s.door] = value;
      }
    },

    async getDraft() {
      const s = requireSession();
      if (typeof memDrafts[s.door] === 'string') return memDrafts[s.door];
      const v = read('draft:' + s.door);
      return typeof v === 'string' ? v : '';
    },

    // Changes the words only; the day and time stay as first written.
    async updateEntry(id, text) {
      if (typeof text !== 'string' || !text.trim()) throw new Error('Write something first.');
      const m = mine();
      if (!m.entries.some((e) => e.id === id)) throw new Error('That entry is no longer there.');
      commit({ ...m, entries: m.entries.map((e) => (e.id === id ? { ...e, text } : e)) });
    },

    async deleteMood(day) {
      const m = mine();
      const moods = { ...m.moods };
      delete moods[day];
      commit({ ...m, moods });
    },

    async deleteEntry(id) {
      const m = mine();
      commit({ ...m, entries: m.entries.filter((e) => e.id !== id) });
    },

    async addNote(text, opts) {
      const s = requireSession();
      if (typeof text !== 'string' || !text.trim()) throw new Error('Write something first.');
      const id = newId('n');
      write('notes', [...(read('notes') || []), { id, authorDoor: s.door, text, createdAt: Date.now(), ...(opts && opts.source === 'entry' ? { source: 'entry' } : {}) }]);
      emitNotes();
      return id;
    },

    // `onError` is accepted for the shared interface; local storage has nothing to fail asynchronously.
    listenNotes(cb, onError) {
      requireSession();
      noteListeners.add(cb);
      cb(readNotes());
      return () => { noteListeners.delete(cb); };
    },

    async updateNote(id, text) {
      const s = requireSession();
      if (typeof text !== 'string' || !text.trim()) throw new Error('Write something first.');
      const all = read('notes') || [];
      const target = all.find((n) => n.id === id);
      if (!target) throw new Error('That note is no longer there.');
      if (target.authorDoor !== s.door) throw new Error('You can only change your own notes.');
      write('notes', all.map((n) => (n.id === id ? { ...n, text, edited: true } : n)));
      emitNotes();
    },

    // This person's own ticks, hours, quiz scores and essay states.
    async getCourse() { return normalizeProgress(read('course:' + requireSession().door)); },
    async saveCourse(progress) { write('course:' + requireSession().door, normalizeProgress(progress)); },

    async deleteNote(id) {
      const s = requireSession();
      const all = read('notes') || [];
      const target = all.find((n) => n.id === id);
      // Defence in depth: the screen only offers Delete on your own notes.
      if (target && target.authorDoor !== s.door) throw new Error('You can only delete your own notes.');
      write('notes', all.filter((n) => n.id !== id));
      emitNotes();
    },
  };
}
