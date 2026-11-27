// Makes the phone's back button (or swipe) move back one screen instead of leaving the journal.
// Only screen names go into the browser history, never anything written.
//   go(name): show that screen again (the app routes it, so a signed-out person lands on the front page)
const PASSING = ['signin', 'gate']; // never worth coming back to: the next screen takes their place

export function createHistory({ win = globalThis, go }) {
  const hist = win.history;
  if (!hist || !hist.pushState || !win.addEventListener) return { record() {} };
  let returning = false;
  win.addEventListener('popstate', async (e) => {
    returning = true;
    try { await go((e.state && e.state.screen) || 'front'); } finally { returning = false; }
  });
  return {
    record(name) {
      let current = hist.state && hist.state.screen;
      if (!current) { hist.replaceState({ screen: 'front' }, ''); current = 'front'; }
      if (current === name) return;
      if (returning || PASSING.includes(current)) hist.replaceState({ screen: name }, '');
      else hist.pushState({ screen: name }, '');
    },
  };
}
