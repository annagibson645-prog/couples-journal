// Makes dist/, the copy of the site that goes to Firebase Hosting: the same files with
// MODE switched to 'firebase' and the project's web settings filled in. The settings come
// from firebase.local.json, which is not committed; the committed site stays in sample mode.
//   node scripts/build-hosting.mjs
import { readFileSync, writeFileSync, rmSync, mkdirSync, cpSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const KEYS = ['apiKey', 'authDomain', 'projectId', 'storageBucket', 'messagingSenderId', 'appId'];

export function liveConfigSource(settings) {
  const out = { enabled: true };
  // Only these keys are copied: measurementId is left out on purpose (no analytics).
  for (const k of KEYS) {
    const v = settings && settings[k];
    if (typeof v !== 'string' || !v || v.startsWith('PLACEHOLDER')) throw new Error(`firebase.local.json is missing a real "${k}".`);
    out[k] = v;
  }
  return `// Written by scripts/build-hosting.mjs.\nexport const firebaseConfig = ${JSON.stringify(out, null, 2)};\n`;
}

export function liveModeSource(src) {
  const next = src.replace("export const MODE = 'demo';", "export const MODE = 'firebase';");
  if (next === src) throw new Error("js/config.js no longer has the line: export const MODE = 'demo';");
  return next;
}

export function buildHosting(settings, out = resolve(ROOT, 'dist')) {
  const config = liveConfigSource(settings); // check everything before touching dist/
  const mode = liveModeSource(readFileSync(resolve(ROOT, 'js/config.js'), 'utf8'));
  rmSync(out, { recursive: true, force: true });
  mkdirSync(resolve(out, 'css'), { recursive: true });
  cpSync(resolve(ROOT, 'index.html'), resolve(out, 'index.html'));
  cpSync(resolve(ROOT, 'css/app.css'), resolve(out, 'css/app.css'));
  cpSync(resolve(ROOT, 'icons'), resolve(out, 'icons'), { recursive: true });
  cpSync(resolve(ROOT, 'manifest.webmanifest'), resolve(out, 'manifest.webmanifest'));
  cpSync(resolve(ROOT, 'js'), resolve(out, 'js'), { recursive: true, filter: (p) => !p.endsWith('.md') });
  writeFileSync(resolve(out, 'js/config.js'), mode);
  writeFileSync(resolve(out, 'js/firebase-config.js'), config);
  return out;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const settings = JSON.parse(readFileSync(resolve(ROOT, 'firebase.local.json'), 'utf8'));
  console.log(`built ${buildHosting(settings)}`);
}
