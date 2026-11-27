// Sign-in screen. The sigil is cloned from the front-page column so the markup
// and CSS live in one place. All text is set with textContent.
import { PRIVACY_STATEMENT, SHARED_DEVICE_NOTE } from '../config.js';

const LABEL = { hers: 'Hers', his: 'His' };
const RESET_SENT = 'If that email belongs to this journal, a reset link is on its way. Check spam too.';

// deps: { data, demo: boolean, showScreen, onSignedIn(door, returnTo), onBack() }
export function createSignIn({ data, demo, showScreen, onSignedIn, onBack, document: doc = globalThis.document }) {
  const $ = (id) => doc.getElementById(id);
  let who = 'hers';
  let returnTo = null;

  function setSigil(w) {
    const src = doc.querySelector(`.col-${w} .sigil`);
    const host = $('si-sigil');
    host.replaceChildren();
    if (src) host.appendChild(src.cloneNode(true));
  }

  // Show password: off every time the screen is drawn.
  function reveal(on) {
    $('si-password').type = on ? 'text' : 'password';
    const b = $('si-show');
    if (!b) return;
    b.textContent = on ? 'Hide password' : 'Show password';
    b.setAttribute('aria-pressed', String(on));
  }

  function setError(msg) {
    const el = $('si-error');
    el.textContent = msg || '';
    el.hidden = !msg;
  }

  function render() {
    setSigil(who);
    $('si-name').textContent = LABEL[who];
    $('si-submit').textContent = `Open ${LABEL[who]}`;
    $('si-label').textContent = demo ? 'Sample sign-in' : 'Sign in';
    $('si-help').textContent = demo
      ? 'Sample mode: no email or password is needed. One click opens the sample journal.'
      : 'Sign in with your own email and password.';
    for (const id of ['si-email', 'si-password']) {
      const input = $(id);
      input.disabled = demo;
      input.value = '';
    }
    $('si-forgot-note').hidden = true;
    reveal(false);
    if ($('si-show')) $('si-show').hidden = demo;
    $('si-privacy').textContent = demo ? '' : `${PRIVACY_STATEMENT} ${SHARED_DEVICE_NOTE}`;
    $('si-privacy').hidden = demo;
    $('si-switch').hidden = !(returnTo === 'notes' && who === 'hers');
    setError('');
    showScreen('signin', who);
    // Inputs are disabled in sample mode, so land on the heading.
    $('si-name').focus();
  }

  $('si-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    setError('');
    const credentials = demo ? undefined : { email: $('si-email').value, password: $('si-password').value };
    const btn = $('si-submit');
    btn.disabled = true;
    try {
      await data.signIn(who, credentials);
      $('si-password').value = '';
      reveal(false);
      onSignedIn(who, returnTo);
    } catch (err) {
      // The live adapter only throws plain sentences meant for people.
      setError(demo ? 'Could not open the sample journal.' : (err && err.message) || 'That email and password did not work. Please try again.');
    } finally {
      btn.disabled = false;
    }
  });

  $('si-show')?.addEventListener('click', (e) => {
    e.preventDefault();
    reveal($('si-password').type !== 'text');
  });

  $('si-forgot').addEventListener('click', async (e) => {
    e.preventDefault();
    const note = $('si-forgot-note');
    const say = (text) => { note.textContent = text; note.hidden = false; };
    if (demo) { say('Nothing to reset in sample mode.'); return; }
    say('Sending…');
    try {
      await data.sendPasswordReset($('si-email').value);
      say(RESET_SENT);
    } catch (err) {
      say((err && err.message) || 'Something went wrong. Please try again.');
    }
  });

  $('si-switch').addEventListener('click', (e) => {
    e.preventDefault();
    who = 'his';
    render();
  });

  $('si-back').addEventListener('click', (e) => {
    e.preventDefault();
    onBack();
  });

  return {
    // door: 'hers' | 'his'; back: the door to return to after sign-in (or null).
    show(door, back) {
      who = door === 'his' ? 'his' : 'hers';
      returnTo = back || null;
      render();
    },
  };
}
