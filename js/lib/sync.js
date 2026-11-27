// After a save: says plainly when the words have not reached the internet yet, and says so again
// once they have. `show(text)` writes the line; `current()` is false once the person has moved on.
export const WAITING = 'Not online yet. Keep this page open until it syncs.';
const LONG_MS = 10 * 60 * 1000;

export async function watchSync(data, show, done, current = () => true) {
  if (!data.whenSynced) return;
  try {
    if (await data.whenSynced(1500)) return;
    if (!current()) return;
    show(WAITING);
    if (await data.whenSynced(LONG_MS) && current()) show(done);
  } catch (e) { /* the saved line stands */ }
}
