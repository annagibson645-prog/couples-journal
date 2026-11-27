// Pure helpers for the course tracker. No DOM, no storage.
export const emptyProgress = () => ({ checked: {}, min: {}, quiz: {}, essay: {} });
export const ESSAY_STATES = ['Not started', 'Submitted', 'Revised'];

const isMap = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
function pick(src, ok) {
  const out = {};
  if (isMap(src)) for (const [k, v] of Object.entries(src)) if (ok(v)) out[k] = v;
  return out;
}
// Whatever was stored, a well-formed progress object (a copy).
export function normalizeProgress(p) {
  return {
    checked: pick(p && p.checked, (v) => v === true),
    min: pick(p && p.min, (v) => Number.isFinite(v) && v >= 0),
    quiz: pick(p && p.quiz, (v) => Number.isFinite(v) && v >= 0 && v <= 100),
    essay: pick(p && p.essay, (v) => ESSAY_STATES.includes(v)),
  };
}

const day = (key) => { const [y, m, d] = key.split('-').map(Number); return new Date(y, m - 1, d); };
const midnight = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate());

// The number (1-based) of the week we are in (0 before the start); the last week from the ritual date on.
export function nowWeek(course, now) {
  const t = midnight(now);
  const last = course.weeks.length;
  if (t >= day(course.ritual)) return last;
  if (t < day(course.start)) return 0;
  const w = Math.floor(Math.round((t - day(course.start)) / 86400000) / 7) + 1;
  return Math.min(Math.max(w, 1), last - 1);
}
export function daysLeft(course, now) {
  return Math.max(0, Math.round((day(course.end) - midnight(now)) / 86400000));
}
export const required = (week) => week.items.filter((x) => !x.o);
export const doneCount = (week, p) => required(week).filter((x) => p.checked[x.id]).length;
export function totals(course, p) {
  let items = 0; let done = 0; let weeks = 0; let minutes = 0;
  for (const w of course.weeks) {
    const r = required(w).length;
    const d = doneCount(w, p);
    items += r; done += d; if (d === r) weeks += 1;
    minutes += p.min[w.id] || 0;
  }
  return { items, done, weeks, hours: (minutes / 60).toFixed(1) };
}
