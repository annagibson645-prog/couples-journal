// The shared course tracker: stats, a strip of week moons, the open week's checklist and a
// logbook. Each person's ticks are their own. Every week starts closed. All text goes in with textContent.
import { moonPath } from '../lib/sigil.js';
import { emptyProgress, normalizeProgress, nowWeek, daysLeft, required, doneCount, totals, ESSAY_STATES } from '../lib/course.js';
import { makeEl, messageOf } from './shared.js';
import { watchSync } from '../lib/sync.js';

const SVG_NS = 'http://www.w3.org/2000/svg';
const OPEN_FAILED = 'Could not open your course progress.';
const SAVE_FAILED = 'Not saved yet. Check your connection, then tick or change something to try again.';

// deps: { data, course, showScreen, rail?, document?, now?, debounceMs? }
export function createCourse({ data, course, showScreen, rail = { show() {} }, document: doc = globalThis.document, now = () => new Date(), debounceMs = 600 }) {
  const el = makeEl(doc);
  const $ = (id) => doc.getElementById(id);
  let progress = emptyProgress();
  let loaded = false;   // nothing can be changed (or saved over) until the stored progress has arrived
  let open = -1;        // every week starts closed
  let token = 0;
  let timer = null;     // pending save
  let nodes = new Map(); // key -> control, to keep focus across a redraw
  let pending = [];      // changes not yet written, as functions applied to a progress object
  let writing = Promise.resolve();

  function say(text) { $('cr-save').textContent = text; }

  // Re-reads the stored copy and applies only what changed here, so a screen left open on one
  // device cannot undo ticks made on another.
  function write() {
    const t = token;
    say('Saving…');
    const run = writing.then(async () => {
      if (t !== token || !pending.length) return;
      const batch = pending.slice();
      try {
        const latest = normalizeProgress(await data.getCourse());
        for (const change of batch) change(latest);
        if (t !== token) return;
        await data.saveCourse(latest);
        if (t !== token) return;
        pending = pending.slice(batch.length);
        for (const change of pending) change(latest);
        progress = latest;
        draw();
        say('Saved to your account');
        watchSync(data, say, 'Saved to your account', () => t === token);
      } catch (e) {
        if (t === token) say(SAVE_FAILED);
      }
    });
    writing = run;
    return run;
  }
  function flush() {
    if (timer === null) return writing;
    clearTimeout(timer);
    timer = null;
    return write();
  }
  function changed(change) {
    change(progress);
    pending.push(change);
    if (timer !== null) clearTimeout(timer);
    say('Saving…');
    timer = setTimeout(() => { timer = null; write(); }, debounceMs);
    draw();
  }
  // Coming back to the page: show what another device saved meanwhile.
  async function refresh() {
    if (!loaded || pending.length) return;
    const t = token;
    try {
      const latest = normalizeProgress(await data.getCourse());
      if (t !== token || pending.length) return;
      progress = latest;
      draw();
    } catch (e) { /* what is on screen stands */ }
  }

  function moon(fraction) {
    const svg = doc.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('viewBox', '0 0 38 38');
    svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('class', 'cr-moon');
    const ring = doc.createElementNS(SVG_NS, 'circle');
    for (const [k, v] of [['cx', 19], ['cy', 19], ['r', 17], ['fill', 'none'], ['stroke', 'currentColor'], ['stroke-opacity', '.55']]) ring.setAttribute(k, v);
    svg.appendChild(ring);
    if (fraction > 0) {
      const lit = doc.createElementNS(SVG_NS, 'path');
      lit.setAttribute('d', moonPath(Math.min(1, fraction)));
      lit.setAttribute('fill', 'currentColor');
      svg.appendChild(lit);
    }
    return svg;
  }
  const keep = (key, node) => { node.dataset.key = key; nodes.set(key, node); return node; };
  function button(key, cls, label, onClick) {
    const b = el('button', cls, label);
    b.type = 'button';
    b.addEventListener('click', onClick);
    return keep(key, b);
  }
  const weekName = (w, i) => (i === course.weeks.length - 1 ? 'Ritual' : `Week ${w.n}`);

  function stats() {
    const t = totals(course, progress);
    return [[`${t.done} / ${t.items}`, 'items done'], [`${t.weeks} / ${course.weeks.length}`, 'weeks complete'], [t.hours, 'hours logged'], [String(daysLeft(course, now())), 'days to go']]
      .map(([big, small]) => { const s = el('div', 'cr-stat'); s.append(el('b', '', big), el('span', '', small)); return s; });
  }

  function strip() {
    const current = nowWeek(course, now());
    return course.weeks.map((w, i) => {
      const r = required(w).length;
      const d = doneCount(w, progress);
      const b = button(`week-${i}`, `cr-week cr-${w.tr}`, '', () => { open = open === i ? -1 : i; draw(`week-${i}`); });
      b.setAttribute('aria-pressed', String(open === i));
      b.append(moon(r ? d / r : 0), el('span', 'cr-wt', `${weekName(w, i)}${w.n === current ? ', now' : ''}`), el('span', 'cr-wn', w.t), el('span', 'cr-wc', `${d} of ${r}`));
      return b;
    });
  }

  function row(x) {
    const done = !!progress.checked[x.id];
    const line = el('div', `cr-row${done ? ' cr-done' : ''}`);
    const label = el('label', 'cr-chk');
    const box = keep(`tick-${x.id}`, el('input', ''));
    box.type = 'checkbox';
    box.checked = done;
    box.setAttribute('aria-label', `Done: ${x.l}`);
    box.addEventListener('change', () => {
      const on = box.checked;
      changed((s) => { if (on) s.checked[x.id] = true; else delete s.checked[x.id]; });
    });
    label.appendChild(box);
    const body = el('div', 'cr-body');
    const title = el('div', 'cr-title');
    if (/^https:\/\//.test(x.u || '')) {
      const a = el('a', '', x.l);
      a.setAttribute('href', x.u);
      a.setAttribute('target', '_blank');
      a.setAttribute('rel', 'noopener noreferrer');
      title.appendChild(a);
    } else title.textContent = x.l;
    const meta = el('div', 'cr-meta');
    meta.appendChild(el('span', 'cr-kind', course.kinds[x.k] || x.k));
    if (x.o) meta.appendChild(el('span', 'cr-tag', 'optional'));
    if (x.f) meta.appendChild(el('span', 'cr-tag', 'check link'));
    if (x.n) meta.appendChild(el('span', '', x.n));
    body.append(title, meta);
    line.append(label, body);
    return line;
  }

  function logbook(w) {
    const side = el('div', `cr-log cr-${w.tr}`);
    const mins = progress.min[w.id] || 0;
    side.append(el('h3', 'cr-h3', 'Logbook'),
      el('p', 'cr-lab', 'Done this week'), el('p', 'cr-big', `${doneCount(w, progress)} of ${required(w).length}`),
      el('p', 'cr-lab', 'Time logged'), el('p', 'cr-big', `${Math.floor(mins / 60)}h ${String(mins % 60).padStart(2, '0')}m`));
    const btns = el('div', 'cr-btns');
    for (const n of [15, 30, 60, -15]) {
      const b = button(`add-${n}`, 'cr-add', n > 0 ? `+${n}` : '−15', () => changed((s) => { s.min[w.id] = Math.max(0, (s.min[w.id] || 0) + n); }));
      b.setAttribute('aria-label', n > 0 ? `Add ${n} minutes` : 'Subtract 15 minutes');
      btns.appendChild(b);
    }
    side.appendChild(btns);
    if (w.items.some((x) => x.k === 'quiz')) {
      const lab = el('label', 'cr-lab', 'Quiz score (%)');
      const input = keep('quiz', el('input', 'td-field'));
      input.type = 'number';
      input.setAttribute('min', '0');
      input.setAttribute('max', '100');
      input.setAttribute('inputmode', 'numeric');
      input.value = progress.quiz[w.id] === undefined ? '' : String(progress.quiz[w.id]);
      input.addEventListener('change', () => {
        const v = String(input.value).trim() === '' ? NaN : Number(input.value);
        changed((s) => { if (Number.isFinite(v)) s.quiz[w.id] = Math.min(100, Math.max(0, v)); else delete s.quiz[w.id]; });
      });
      lab.appendChild(input);
      side.appendChild(lab);
    }
    if (w.items.some((x) => x.k === 'essay')) {
      const lab = el('label', 'cr-lab', 'Essay');
      const sel = keep('essay', el('select', 'td-field'));
      for (const s of ESSAY_STATES) { const o = el('option', '', s); o.value = s; sel.appendChild(o); }
      sel.value = progress.essay[w.id] || ESSAY_STATES[0];
      sel.addEventListener('change', () => { const v = sel.value; changed((s) => { s.essay[w.id] = v; }); });
      lab.appendChild(sel);
      side.appendChild(lab);
    }
    side.appendChild(el('p', 'cr-lab', 'These ticks and hours are yours alone.'));
    return side;
  }

  function panel() {
    if (open < 0) return [el('p', 'cr-lab', 'Choose a week above to open it.')];
    const w = course.weeks[open];
    const card = el('div', `cr-card cr-${w.tr}`);
    card.append(el('p', 'cr-lab', `${weekName(w, open)} · ${w.d} · ${w.unit}`), el('h2', 'cr-h2', w.t), el('p', 'cr-focus', w.focus));
    for (const [name, kinds] of course.groups) {
      const items = w.items.filter((x) => kinds.includes(x.k));
      if (!items.length) continue;
      card.appendChild(el('h3', 'cr-h3', name));
      for (const x of items) card.appendChild(row(x));
    }
    card.appendChild(el('h3', 'cr-h3', 'Questions to hold'));
    const qs = el('ul', 'cr-qs');
    for (const q of w.qs) qs.appendChild(el('li', '', q));
    card.appendChild(qs);
    return [card, logbook(w)];
  }

  function draw(focusKey) {
    if (!loaded) return;
    const active = doc.activeElement;
    const key = focusKey || (active && active.dataset && active.dataset.key);
    nodes = new Map();
    $('cr-stats').replaceChildren(...stats());
    $('cr-strip').replaceChildren(...strip());
    $('cr-panel').replaceChildren(...panel());
    const target = key && nodes.get(key);
    if (target) target.focus();
  }

  function setError(msg) {
    const e = $('cr-error');
    e.textContent = msg || '';
    e.hidden = !msg;
    $('cr-retry').hidden = !msg;
  }

  function reset() {
    token += 1;
    if (timer !== null) { clearTimeout(timer); timer = null; }
    progress = emptyProgress();
    loaded = false;
    open = -1;
    nodes = new Map();
    pending = [];
    writing = Promise.resolve();
    for (const id of ['cr-stats', 'cr-strip', 'cr-panel']) $(id).replaceChildren();
    say('');
    setError('');
  }

  async function load() {
    const t = token;
    setError('');
    say('Opening…');
    try {
      const stored = await data.getCourse();
      if (t !== token) return;
      progress = normalizeProgress(stored);
      loaded = true;
      say('');
      draw();
    } catch (err) {
      if (t !== token) return;
      say('');
      setError(messageOf(err, OPEN_FAILED));
    }
  }

  $('cr-retry').addEventListener('click', load);
  globalThis.addEventListener?.('pagehide', flush);
  doc.addEventListener?.('visibilitychange', () => { if (doc.visibilityState === 'visible') refresh(); else flush(); });

  return {
    async show(door) {
      const who = door === 'his' ? 'his' : 'hers';
      await flush();
      reset();
      $('cr-title').textContent = course.title;
      $('cr-dates').textContent = course.dates;
      $('cr-intro').textContent = course.intro;
      $('cr-legend').replaceChildren(...course.legend.map(([tr, name]) => el('span', `cr-key cr-${tr}`, name)));
      rail.show(who, data);
      showScreen('course', who);
      $('cr-title').focus();
      await load();
    },
    leave: flush,
    clear: reset,
  };
}
