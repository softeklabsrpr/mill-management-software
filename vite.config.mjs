// Vite builds the React screens (src/renderer) into dist/, a static site for GitHub Pages.
// After the build, sw.js is written from src/renderer/sw-template.js with the version and the list
// of built files, so the app works offline and knows when a new version is out.
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8'));

function serviceWorker() {
  return {
    name: 'service-worker',
    apply: 'build',
    generateBundle(_opts, bundle) {
      const files = ['./', './index.html', './manifest.webmanifest', './icon.svg', ...Object.keys(bundle).filter((f) => f !== 'index.html').map((f) => './' + f)];
      const sw = readFileSync(new URL('./src/renderer/sw-template.js', import.meta.url), 'utf8')
        .replace('__VERSION__', pkg.version)
        .replace('__FILES__', JSON.stringify(files));
      this.emitFile({ type: 'asset', fileName: 'sw.js', source: sw });
    },
  };
}

export default defineConfig({
  root: fileURLToPath(new URL('./src/renderer', import.meta.url)),
  // GitHub Pages serves the site at https://softeklabsrpr.github.io/mill-management-software/
  base: '/mill-management-software/',
  define: { __APP_VERSION__: JSON.stringify(pkg.version) },
  plugins: [react(), serviceWorker()],
  build: {
    outDir: fileURLToPath(new URL('./dist', import.meta.url)),
    emptyOutDir: true,
    chunkSizeWarningLimit: 4000,
  },
  test: {
    root: fileURLToPath(new URL('.', import.meta.url)),
    environment: 'jsdom',
    include: ['test/**/*.test.jsx'],
    setupFiles: ['test/ui/setup.js'],
  },
});
