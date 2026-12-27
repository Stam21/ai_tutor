import { copyFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

const at = (p: string) => fileURLToPath(new URL(p, import.meta.url));
// stands in for every uploaded picture: an <img> address does not go through the mock API
const graph = `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 200"><rect width="320" height="200" fill="#fff"/><path d="M160 10V190M20 170H300" stroke="#50567c" stroke-width="2"/><path d="M80 18Q160 322 240 18" fill="none" stroke="#2b3fe0" stroke-width="4"/></svg>')}`;
let base = '/'; // set with --base, e.g. /ai_tutor/ on GitHub Pages

export default defineConfig({
  root: at('.'),
  publicDir: at('../public'),
  define: {
    'process.env.API_URL': '""',
    'process.env.E2E_FIXTURES': 'undefined',
    'process.env.CONTACT_EMAIL': '"help@example.com"',
  },
  resolve: {
    alias: [
      { find: /^next\/(link|navigation|headers)$/, replacement: at('./next.tsx') },
      { find: /^@colyseus\/sdk$/, replacement: at('./colyseus.ts') },
      { find: /^@\//, replacement: at('../') },
    ],
  },
  build: {
    target: 'esnext', // native async functions: main.tsx tells server pages apart by them
    outDir: at('./dist'),
    emptyOutDir: true,
    chunkSizeWarningLimit: 2000,
    // Every client component starts with 'use client', which means nothing in a browser build.
    rolldownOptions: { checks: { moduleLevelDirective: false } },
  },
  plugins: [
    {
      name: 'preview-paths',
      enforce: 'pre',
      configResolved: (c) => void (base = c.base),
      // window.location cannot be patched at run time, so app code gets a base-aware assign and font path here.
      transform(code, id) {
        if (!id.startsWith(at('../app/')) || !/\.tsx?$/.test(id)) return;
        return code
          .replaceAll('window.location.assign(', 'window.__previewAssign(')
          .replaceAll('`/api/media/${encodeURIComponent(id)}`', JSON.stringify(graph))
          .replaceAll("'/mathlive-fonts'", `'${base}mathlive-fonts'`);
      },
    },
    {
      name: 'spa-fallback',
      // GitHub Pages serves 404.html for unknown paths, which makes deep links and reloads work.
      closeBundle: () => copyFileSync(at('./dist/index.html'), at('./dist/404.html')),
    },
  ],
});
