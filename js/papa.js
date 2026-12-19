// PapaParse (D-025), from vendor/papaparse. On the page it is loaded as a classic script before the
// modules (window.Papa). Under Node (tests, scripts) the same vendored file is run as CommonJS.
async function forNode() {
  const { readFileSync } = await import('node:fs');
  const module = { exports: {} };
  new Function('module', 'exports', readFileSync(new URL('../vendor/papaparse/papaparse.min.js', import.meta.url), 'utf8'))(module, module.exports);
  return module.exports;
}
const Papa = globalThis.Papa || (await forNode());
export default Papa;
