import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, existsSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { buildHosting, liveConfigSource } from '../scripts/build-hosting.mjs';
import { isRealConfig } from '../js/data/index.js';

const SETTINGS = { apiKey: 'k', authDomain: 'p.firebaseapp.com', projectId: 'p', storageBucket: 'p.app', messagingSenderId: '1', appId: 'a', measurementId: 'G-X' };

test('the hosted copy is in firebase mode with real settings and no analytics id', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'dist-'));
  try {
    const out = buildHosting(SETTINGS, join(dir, 'dist'));
    const load = (p) => import(pathToFileURL(resolve(out, p)).href);
    const { firebaseConfig } = await load('js/firebase-config.js');
    assert.equal(isRealConfig(firebaseConfig), true);
    assert.equal('measurementId' in firebaseConfig, false);
    assert.match(readFileSync(resolve(out, 'js/config.js'), 'utf8'), /export const MODE = 'firebase';/);
    for (const p of ['index.html', 'css/app.css', 'js/boot.js', 'js/data/firebase.js', 'icons/icon-180.png', 'manifest.webmanifest']) assert.ok(existsSync(resolve(out, p)), p);
    assert.equal(existsSync(resolve(out, 'js/data/contract.md')), false);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('missing settings stop the build', () => {
  assert.throws(() => liveConfigSource({ ...SETTINGS, appId: '' }), /appId/);
});

test('the committed site stays in sample mode', () => {
  assert.match(readFileSync(new URL('../js/config.js', import.meta.url), 'utf8'), /export const MODE = 'demo';/);
});
