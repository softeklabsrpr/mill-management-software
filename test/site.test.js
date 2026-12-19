// The site itself: no custom CSS (stock Tabler + AG Grid's default theme), the offline file list is
// complete, the version lives in one place, and nothing loads from another site.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { shellFiles, render } from '../scripts/precache.js';

const read = (f) => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
const appFiles = ['index.html', ...readdirSync(new URL('../js', import.meta.url)).map((f) => `js/${f}`)];

test('no custom CSS in the app files', () => {
  for (const f of appFiles) {
    const src = read(f);
    for (const bad of [/<style\b/i, /\bstyle\s*=/i, /\.style\b/, /['"]style['"]/, /cssText/, /insertRule/, /adoptedStyleSheets/]) {
      assert.doesNotMatch(src, bad, `${f} matches ${bad}`);
    }
  }
});

test('the only stylesheets are the vendored Tabler ones; every script is from this site', () => {
  const html = read('index.html');
  const links = [...html.matchAll(/<link[^>]*rel="stylesheet"[^>]*href="([^"]+)"/g)].map((m) => m[1]);
  assert.deepEqual(links, ['vendor/tabler/tabler.min.css', 'vendor/tabler-icons/tabler-icons.min.css']);
  for (const [, src] of html.matchAll(/<script[^>]*src="([^"]+)"/g)) {
    assert.doesNotMatch(src, /^(https?:)?\/\//, src);
    assert.ok(existsSync(new URL(`../${src}`, import.meta.url)), src);
  }
  for (const f of appFiles) assert.doesNotMatch(read(f), /https?:\/\/(?!www\.w3\.org)/, `${f} names a remote URL`);
});

test('precache.js lists every app file (run `npm run precache` if this fails)', () => {
  assert.equal(read('precache.js'), render(shellFiles()));
});

test('precache list never includes CSV files', () => {
  assert.equal(shellFiles().some((f) => /\.csv$/i.test(f)), false);
});

test('APP_VERSION is defined once, in js/version.js, and matches package.json', () => {
  const m = read('js/version.js').match(/self\.APP_VERSION = '(\d+\.\d+\.\d+)';/);
  assert.ok(m);
  assert.equal(m[1], JSON.parse(read('package.json')).version);
  for (const f of ['sw.js', 'js/app.js', 'index.html']) assert.doesNotMatch(read(f), /APP_VERSION\s*=\s*['"]/);
});

test('the service worker keeps v1\'s address and cache prefix, so v1 pages are offered the update', () => {
  const sw = read('sw.js');
  assert.match(sw, /const CACHE = `mill-v\$\{self\.APP_VERSION\}`/);
  assert.match(sw, /\.csv\$\/i\.test\(url\.pathname\)\) return/);
  assert.match(read('js/pwa.js'), /register\('sw\.js', \{ scope: '\.\/'/);
});
