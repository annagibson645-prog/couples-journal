// The left rail every journal screen shares: the person's sigil, their name
// and the section navigation. One component, so Today, Look back and the later
// screens cannot drift apart.
import { makeEl } from './shared.js';

export const SECTIONS = [
  { key: 'today', label: 'Today' },
  { key: 'lookback', label: 'Look back' },
  { key: 'notes', label: 'Notes' },
  { key: 'save', label: 'Save your journal' },
  { key: 'signout', label: 'Sign out' },
];
const LABEL = { hers: 'Hers', his: 'His' };
const NOTES_LINE = 'Little letters for the two of us. Only the two of you can read them.';

// host: the <aside class="rail"> to fill. current: the section this screen is.
// onNavigate(key) is called for any other section, including 'signout'.
// current 'notes' is the shared Notes variant: violet sigil, a line about Notes,
// only 'My journal' and 'signout'. Every variant has the back arrow at the top.
// demo (sample mode): there is no one to sign out, so there is no "Sign out" button.
export function createRail({ host, current, onNavigate, demo = false, courseTitle = null, document: doc = globalThis.document }) {
  const el = makeEl(doc);
  const inner = el('div', 'rail-in');
  const sigil = el('div', 'rail-sigil');
  const name = el('p', 'name rail-name', '');
  const isNotes = current === 'notes';
  const nav = el('nav', 'rail-nav');
  nav.setAttribute('aria-label', isNotes ? 'Notes' : 'Sections');
  // The back arrow sits at the very top of every journal screen. In sample mode the journal
  // screens route it through 'signout' (which only returns to the doors there).
  const back = el('button', 'rail-back', '← Back');
  back.type = 'button';
  back.dataset.nav = demo && !isNotes ? 'signout' : 'front';
  back.setAttribute('aria-label', 'Back to the three doors');
  back.addEventListener('click', (e) => {
    if (e && e.preventDefault) e.preventDefault();
    onNavigate(back.dataset.nav);
  });
  inner.append(el('div', 'glow'), back, sigil, el('span', 'kicker', isNotes ? 'Shared · Both' : 'Journal · Private'), name);
  if (isNotes) inner.appendChild(el('p', 'rail-tag', NOTES_LINE));
  inner.appendChild(nav);
  // Sign out stays in the menu; sample mode has nobody to sign out.
  const links = (isNotes ? [{ key: 'today', label: 'My journal' }, { key: 'signout', label: 'Sign out' }] : SECTIONS)
    .filter((s) => !(demo && s.key === 'signout'));
  // The shared course, when there is one, sits just after Notes on every screen.
  if (courseTitle) links.splice(isNotes ? 1 : links.findIndex((s) => s.key === 'notes') + 1, 0, { key: 'course', label: courseTitle });
  for (const s of links) {
    const b = el('button', '', s.label);
    b.type = 'button';
    b.dataset.nav = s.key;
    if (s.key === current) b.setAttribute('aria-current', 'page');
    b.addEventListener('click', (e) => {
      if (e && e.preventDefault) e.preventDefault();
      if (s.key !== current) onNavigate(s.key);
    });
    nav.appendChild(b);
  }
  host.replaceChildren(inner);

  let token = 0;
  return {
    // Show this person's sigil and name. The name is their own if the journal
    // has one; the plain label stands otherwise or while it loads.
    async show(who, data) {
      const door = isNotes ? 'notes' : who === 'his' ? 'his' : 'hers';
      const t = ++token;
      const src = doc.querySelector(`.col-${door} .sigil`);
      sigil.replaceChildren();
      if (src) sigil.appendChild(src.cloneNode(true));
      if (isNotes) { name.textContent = 'Notes'; return; }
      name.textContent = LABEL[door];
      try {
        const members = await data.getMembers();
        const n = members && members.names && members.names[door];
        if (t === token && typeof n === 'string' && n) name.textContent = n;
      } catch (e) { /* the default label stands */ }
    },
    // Wipe the person's name and sigil (sign-out on a shared device).
    clear() {
      token += 1;
      sigil.replaceChildren();
      name.textContent = '';
    },
  };
}
