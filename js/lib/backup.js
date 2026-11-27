// Everything the signed-in person can read, in one object: their moods, entries, unsent draft and
// course ticks, plus the shared notes. A part that cannot be read fails the whole backup, so a file
// that looks complete always is.
const NOTES_WAIT_MS = 10000;

function notesOnce(data) {
  return new Promise((resolve, reject) => {
    let stop = null;
    let done = false;
    const finish = (settle, value) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      Promise.resolve().then(() => { if (stop) stop(); });
      settle(value);
    };
    const timer = setTimeout(() => finish(reject, new Error('The notes did not load.')), NOTES_WAIT_MS);
    try { stop = data.listenNotes((n) => finish(resolve, n), (e) => finish(reject, e)); } catch (e) { finish(reject, e); }
  });
}

export async function fullBackup(data, who, date) {
  const [moods, entries, draft, course, notes] = await Promise.all([data.getMoods(), data.listEntries(), data.getDraft(), data.getCourse(), notesOnce(data)]);
  return { app: 'our-journal', version: 1, savedAt: date.toISOString(), journal: who, moods, entries, draft, course, notes };
}
