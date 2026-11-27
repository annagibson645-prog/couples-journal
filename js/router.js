// Moves between the journal screens. Takes its dependencies so it can be tested
// without a browser. Every rail button comes through navigate().
//   today / lookback / save / notes: screen controllers { show(door), clear() }; today and notes also leave()
//   demo: sample mode. The rail's Sign out key only goes back to the front page (nothing is wiped);
//   signOut() itself stays the wipe, which "Reset sample data" uses.
//   sheet: the shared send dialog; its text is wiped on sign-out and whenever the person moves to another screen
//   rails: shared rails to wipe on sign-out; showGate(title, text, who, signOut)
const UNSYNCED = 'Some of your writing has not been saved online yet. Signing out now will discard it. Sign out anyway?';
const NOT_WIPED = "Close the journal's other tabs, then sign out again.";

export function createRouter({ demo = false, data, today, lookback, save, notes = { show() {}, leave() {}, clear() {} }, course = { show() {}, leave() {}, clear() {} }, sheet = { clear() {} }, rails = [], showScreen, showGate, confirm = (text) => globalThis.confirm(text) }) {
  // Sign out: wait for a pending draft to be written, THEN wipe, so the write
  // cannot land after (and undo) the wipe.
  async function signOut() {
    try { await today.leave(); } catch (e) { /* a draft must never block sign-out */ }
    try { await course.leave(); } catch (e) { /* a tick must never block sign-out */ }
    course.clear();
    today.clear();
    lookback.clear();
    save.clear();
    notes.clear(); // also drops its live listener
    sheet.clear();
    for (const r of rails) r.clear();
    let result;
    try {
      result = await data.signOut();
      // Writing that never reached the server is only thrown away if the person says so.
      if (result && result.unsynced && !result.wiped) {
        if (!confirm(UNSYNCED)) { showScreen('front'); return; } // still signed in
        result = await data.signOut({ force: true });
      }
    } catch (e) {
      showScreen('front');
      throw e;
    }
    if (result && result.wiped === false) showGate('Sign-out needs one more step.', NOT_WIPED, undefined, true);
    else showScreen('front');
  }

  function navigate(name) {
    if (name === 'signout' && !demo) return signOut();
    if (name === 'signout') name = 'front';
    today.leave(); // saves a draft that was still waiting
    notes.leave(); // stops listening for notes
    course.leave(); // saves a tick that was still waiting
    sheet.clear(); // no half-written message survives a change of screen
    if (name === 'front') { showScreen('front'); return undefined; } // still signed in
    const session = data.currentSession();
    if (!session) { showScreen('front'); return undefined; }
    if (name === 'today') return today.show(session.door);
    if (name === 'lookback') return lookback.show(session.door);
    if (name === 'save') return save.show(session.door);
    if (name === 'notes') return notes.show(session.door);
    if (name === 'course') return course.show(session.door);
    return undefined;
  }

  return { navigate, signOut };
}
