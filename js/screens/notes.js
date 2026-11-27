// Notes screen: little letters between the two of them, drawn as a thread of light: a
// glowing line down the feed, a pill for each day, a dot for each note, and the composer
// pinned below. Oldest at the top and newest at the bottom, like a conversation. The signed-in
// person's own notes sit on the right (with Edit and Delete); the other person's on the left.
// Every piece of user text goes in with textContent.
import { NOTE_MAX, formatNoteTime, countLabel, checkNote, isOwn, authorOf, oldestFirst, dayLabel, dayKey } from '../lib/notes.js';
import { sourceLabel } from '../lib/send.js';
import { makeEl, messageOf } from './shared.js';
import { createDictation } from './dictation.js';
import { watchSync } from '../lib/sync.js';

const LABEL = { hers: 'Hers', his: 'His' };
const EMPTY_FEED = 'No notes yet. Leave the first one.';
const EMPTY_TEXT = 'Write a few words first, then leave the note.';
const TOO_LONG = 'A note can be up to 2,000 characters. Please make this one a little shorter.';
const NEAR_BOTTOM = 40; // px from the end that still counts as "at the newest"

// deps: { data, showScreen, rail?, document?, win?, now?, demo?, beforeSwitch? }
// `demo` (sample mode) adds the viewer switch: one button that signs in as the other person.
// `beforeSwitch` is awaited first so the app can save and wipe what the person leaving typed.
// `rail` is the shared left rail (js/screens/rail.js). Navigation lives in the rail
// and the router; the router calls leave() on the way out and clear() on sign-out.
export function createNotes({ data, showScreen, rail = { show() {} }, document: doc = globalThis.document, win = globalThis, now = () => new Date(), demo = false, beforeSwitch = async () => {} }) {
  const el = makeEl(doc);
  const $ = (id) => doc.getElementById(id);
  let viewer = 'hers';
  let names = { hers: LABEL.hers, his: LABEL.his };
  let token = 0;            // bumps on show/leave/clear so late replies are ignored
  let unsubscribe = null;
  let list = [];            // notes, oldest first
  let known = null;         // ids already drawn; null until the first delivery
  let confirming = null;    // id of the note showing "Delete this note?"
  let editing = null;       // { id, text } while one of my notes is being edited
  let buttons = new Map();  // `${id}:${kind}` -> the button, to place focus after a redraw
  let dictation = { finish: () => Promise.resolve(), clear() {} }; // replaced below when the page has the Dictate button

  // --- status --------------------------------------------------------------
  function setError(msg) {
    const e = $('nt-error');
    e.textContent = msg || '';
    e.hidden = !msg;
  }
  function announce(msg) { $('nt-live').textContent = msg || ''; }

  function updateCount() {
    const label = countLabel($('nt-text').value);
    $('nt-count').textContent = label;
    $('nt-count').hidden = !label;
  }

  // --- scrolling -----------------------------------------------------------
  function atBottom() {
    const f = $('nt-feed');
    if (typeof f.scrollHeight !== 'number' || typeof f.scrollTop !== 'number') return true;
    return f.scrollHeight - f.scrollTop - (f.clientHeight || 0) <= NEAR_BOTTOM;
  }
  function scrollToNewest() {
    const f = $('nt-feed');
    if (typeof f.scrollHeight === 'number') f.scrollTop = f.scrollHeight;
    $('nt-new').hidden = true;
  }

  // --- drawing the feed ----------------------------------------------------
  // A redraw throws away the button that had focus, so remember which one it was.
  function focusedKey() {
    const a = doc.activeElement;
    return a && a.dataset && a.dataset.noteId ? `${a.dataset.noteId}:${a.dataset.kind}` : null;
  }

  // `focusKey` ('id:kind') names the freshly drawn button to focus; by default the
  // one that already had focus keeps it. The reader's scroll position is kept.
  function render(focusKey = focusedKey()) {
    const feed = $('nt-feed');
    const top = feed.scrollTop;
    const ul = $('nt-list');
    ul.replaceChildren();
    buttons = new Map();
    if (confirming && !list.some((n) => n.id === confirming)) confirming = null;
    if (editing && !list.some((n) => n.id === editing.id)) editing = null;
    $('nt-empty').hidden = list.length > 0;
    const nowMs = now().getTime();
    let lastDay = null;
    for (const n of list) {
      const day = dayKey(n.createdAt);
      if (day && day !== lastDay) {
        const sep = el('li', 'nt-sep', dayLabel(n.createdAt, nowMs));
        sep.setAttribute('role', 'presentation'); // a day label, not a note: not counted as a list item
        ul.appendChild(sep);
      }
      if (day) lastDay = day;
      const own = isOwn(n, viewer);
      const by = authorOf(n);
      const when = formatNoteTime(n.createdAt, nowMs);
      const li = el('li', `nt-note ${own ? 'nt-own' : 'nt-other'}${by ? ` nt-by-${by}` : ''}`);
      const dot = el('span', 'nt-dot');
      dot.setAttribute('aria-hidden', 'true');
      const card = el('div', 'nt-card');
      const meta = el('div', 'nt-meta');
      meta.append(el('span', 'nt-who', by ? names[by] : ''), el('span', 'nt-when', when));
      // Words copied in from a journal entry carry a small label naming whose journal (the author's, not the viewer's).
      if (n.source === 'entry' && by) meta.appendChild(el('span', 'nt-from', sourceLabel(by)));
      if (n.edited) meta.appendChild(el('span', 'nt-edited', 'edited'));
      const open = own && editing && editing.id === n.id;
      if (own && !open) {
        if (confirming === n.id) {
          meta.appendChild(el('span', 'nt-confirm-q', 'Delete this note?'));
          const yes = action(n.id, 'yes', 'Yes, delete', 'td-link td-danger', () => removeNote(n.id, yes));
          const keep = action(n.id, 'keep', 'Keep it', 'td-link', () => { confirming = null; render(`${n.id}:delete`); });
          meta.append(yes, keep);
        } else {
          const edit = action(n.id, 'edit', 'Edit', 'td-link', () => { confirming = null; editing = { id: n.id, text: n.text }; render(`${n.id}:box`); });
          edit.setAttribute('aria-label', `Edit your note from ${when}`);
          meta.appendChild(edit);
          const del = action(n.id, 'delete', 'Delete', 'td-link', () => { confirming = n.id; render(`${n.id}:yes`); });
          del.setAttribute('aria-label', `Delete your note from ${when}`);
          meta.appendChild(del);
        }
      }
      card.append(meta);
      if (open) card.append(...editor(n.id));
      else card.append(el('p', 'nt-text', n.text));
      li.append(dot, card);
      ul.appendChild(li);
    }
    if (typeof top === 'number') feed.scrollTop = top;
    const target = focusKey && buttons.get(focusKey);
    if (target) target.focus();
  }

  // The open edit box. What is typed lives in `editing`, so a note arriving meanwhile cannot lose it.
  function editor(id) {
    const box = el('textarea', 'td-field nt-edit');
    box.setAttribute('aria-label', 'Edit your note');
    box.setAttribute('maxlength', String(NOTE_MAX));
    box.value = editing.text;
    box.dataset.noteId = id;
    box.dataset.kind = 'box';
    box.addEventListener('input', () => { editing.text = box.value; setError(''); });
    buttons.set(`${id}:box`, box);
    const row = el('div', 'nt-edit-actions');
    const save = action(id, 'save', 'Save changes', 'td-send', () => saveEdit(id, save));
    const cancel = action(id, 'cancel', 'Cancel', 'td-link', () => { editing = null; setError(''); render(`${id}:edit`); });
    row.append(save, cancel);
    return [box, row];
  }

  async function saveEdit(id, btn) {
    const tk = token;
    const raw = editing.text;
    setError('');
    announce('');
    const check = checkNote(raw);
    if (!check.ok) { setError(check.reason === 'long' ? TOO_LONG : EMPTY_TEXT); return; }
    btn.disabled = true;
    try {
      await data.updateNote(id, raw.trim());
      if (tk !== token) return;
      editing = null;
      announce('Note changed');
      render(`${id}:edit`);
    } catch (err) {
      if (tk !== token) return;
      btn.disabled = false;
      setError(messageOf(err, 'Could not change that note.'));
    }
  }

  function action(id, kind, label, cls, onClick) {
    const b = el('button', cls, label);
    b.type = 'button';
    b.dataset.noteId = id;
    b.dataset.kind = kind;
    b.addEventListener('click', onClick);
    buttons.set(`${id}:${kind}`, b);
    return b;
  }

  // A delivery from the adapter (first load, a note from the other person, a delete).
  function onNotes(raw) {
    const wasAtBottom = atBottom();
    const next = oldestFirst(Array.isArray(raw) ? raw : []);
    const fresh = known === null ? [] : next.filter((n) => !known.has(n.id));
    const first = known === null;
    known = new Set(next.map((n) => n.id));
    list = next;
    render();
    if (first || wasAtBottom && fresh.length || fresh.some((n) => isOwn(n, viewer))) scrollToNewest();
    else if (fresh.length) $('nt-new').hidden = false;
  }

  // --- actions -------------------------------------------------------------
  let sending = false;      // a note is on its way: ignore a second press
  async function send() {
    if (sending) return;
    const box = $('nt-text');
    const before = token;
    sending = true;
    // Dictation stops gently first, so the last words heard are in the box before it is read.
    await dictation.finish();
    if (before !== token) return; // the screen was left or wiped meanwhile (teardown reset `sending`)
    const raw = box.value;
    setError('');
    announce('');
    const check = checkNote(raw);
    if (!check.ok) {
      sending = false;
      setError(check.reason === 'long' ? TOO_LONG : EMPTY_TEXT);
      box.focus();
      return;
    }
    const tk = token;
    const btn = $('nt-send');
    btn.disabled = true;
    sending = true;
    try {
      await data.addNote(raw.trim());
      if (tk !== token) return;
      box.value = '';
      updateCount();
      scrollToNewest();
      announce('Note left');
      watchSync(data, announce, 'Note left', () => tk === token);
    } catch (err) {
      // The words stay in the box so nothing typed is lost.
      if (tk === token) setError(messageOf(err, 'Could not leave your note. Please try again.'));
    }
    sending = false;
    if (tk === token) {
      btn.disabled = false;
      box.focus();
    }
  }

  async function removeNote(id, btn) {
    const tk = token;
    // The neighbouring note of mine that takes this one's place for focus.
    const mine = list.filter((n) => isOwn(n, viewer));
    const at = mine.findIndex((n) => n.id === id);
    const neighbour = mine[at + 1] || mine[at - 1] || null;
    btn.disabled = true;
    setError('');
    announce('');
    try {
      await data.deleteNote(id);
      if (tk !== token) return;
      confirming = null;
      announce('Note deleted');
      const del = neighbour && buttons.get(`${neighbour.id}:delete`);
      if (del) del.focus(); else $('nt-text').focus();
    } catch (err) {
      if (tk !== token) return;
      btn.disabled = false;
      btn.focus();
      setError(messageOf(err, 'Could not delete that note.'));
    }
  }

  // Stop listening and ignore anything still on its way.
  function teardown() {
    token += 1;
    dictation.clear(); // the microphone never outlives the screen, a viewer switch or a sign-out
    sending = false;
    const stop = unsubscribe;
    unsubscribe = null;
    if (stop) { try { stop(); } catch (e) { /* already stopped */ } }
  }

  function resetView() {
    list = [];
    known = null;
    confirming = null;
    editing = null;
    buttons = new Map();
    names = { hers: LABEL.hers, his: LABEL.his };
    $('nt-list').replaceChildren();
    $('nt-empty').hidden = true;
    $('nt-text').value = '';
    updateCount();
    $('nt-send').disabled = false;
    $('nt-new').hidden = true;
    setError('');
    announce('');
  }

  // --- wiring --------------------------------------------------------------
  $('nt-text').setAttribute('maxlength', String(NOTE_MAX));
  $('nt-empty').textContent = EMPTY_FEED;
  $('nt-new').textContent = 'New note';
  $('nt-send').addEventListener('click', send);
  $('nt-text').addEventListener('input', () => { updateCount(); setError(''); });
  // Dictation (speech to text): the button exists only in the page markup; it never starts by itself.
  if ($('nt-dictate')) {
    dictation = createDictation({
      win, area: $('nt-text'), button: $('nt-dictate'), previewEl: $('nt-dc-hear'), statusEl: $('nt-dc-status'), alertEl: $('nt-dc-alert'),
      notice: $('nt-dc-notice'), startBtn: $('nt-dc-start'), noBtn: $('nt-dc-no'), maxLength: NOTE_MAX,
    });
  }
  $('nt-text').addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); if (!e.repeat) send(); }
  });
  $('nt-new').addEventListener('click', scrollToNewest);
  $('nt-feed').addEventListener('scroll', () => { if (atBottom()) $('nt-new').hidden = true; });

  // --- viewer switch (sample mode) -----------------------------------------
  function updateSwitch() {
    const sw = $('nt-switch');
    if (!sw) return;
    sw.hidden = !demo;
    const other = viewer === 'his' ? 'hers' : 'his';
    sw.textContent = `Seen from ${LABEL[viewer]}. Switch to ${LABEL[other]}`;
  }

  // Listen for notes as the current viewer, then look up the names.
  async function subscribe(tk) {
    try {
      const stop = data.listenNotes((notes) => { if (tk === token) onNotes(notes); });
      if (tk === token) unsubscribe = stop; else stop();
    } catch (err) {
      setError(messageOf(err, 'Could not open the notes.'));
      return;
    }
    try {
      const members = await data.getMembers();
      if (tk !== token) return;
      for (const k of ['hers', 'his']) {
        const n = members && members.names && members.names[k];
        if (typeof n === 'string' && n) names[k] = n;
      }
      render();
    } catch (e) { /* the plain labels stand */ }
  }

  let switching = false;
  async function switchViewer() {
    if (!demo) return;
    if (switching) return;
    switching = true;
    dictation.clear(); // the microphone goes off before anything is awaited
    const tk = token;
    const next = viewer === 'his' ? 'hers' : 'his';
    try {
      setError('');
      await beforeSwitch(); // the person leaving: draft saved, typed text wiped
      if (tk !== token) return;
      await data.signIn(next); // never signOut: that would wipe the sample data
      if (tk !== token) return;
      teardown(); // one listener at a time
      resetView(); // typed text never crosses over
      viewer = next;
      updateSwitch();
      const mine = token;
      const done = subscribe(mine);
      announce(`Now seen from ${LABEL[next]}`);
      $('nt-switch').focus();
      await done;
    } catch (err) {
      if (tk === token) setError(messageOf(err, 'Could not switch. Please try again.'));
    } finally {
      switching = false;
    }
  }
  if ($('nt-switch')) { $('nt-switch').type = 'button'; $('nt-switch').addEventListener('click', switchViewer); }

  return {
    async show(door) {
      viewer = door === 'his' ? 'his' : 'hers';
      teardown();
      resetView();
      switching = false;
      const tk = token;
      rail.show('notes', data);
      updateSwitch();
      showScreen('notes', 'notes');
      $('nt-title').focus();
      await subscribe(tk);
    },
    // The app calls this before moving to another screen.
    leave: teardown,
    // Sign-out on a shared device: stop listening and wipe everything shown or typed.
    clear() {
      teardown();
      resetView();
    },
  };
}
