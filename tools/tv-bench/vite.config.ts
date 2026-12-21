// A0 — page d'essai sur téléviseur (hors application).
// Construction (racine du dépôt) : npx vite build --config tools/tv-bench/vite.config.ts  → tools/tv-bench/dist/
// Développement : npx vite --config tools/tv-bench/vite.config.ts  → http://localhost:5190/
//
// Cible : Chromium 69 (Tizen 2020, webOS 5 = Chromium 68 non garanti). La syntaxe est abaissée par esbuild ;
// le paquet est un script classique unique (IIFE, imports dynamiques inlinés) : pas de module ES, donc
// utilisable aussi depuis file:// (application empaquetée). `public/` du dépôt (kit, personnage) est copié tel quel.
import { defineConfig, type Plugin } from 'vite';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import { realpathSync } from 'node:fs';
import { tmpdir } from 'node:os';

const here = fileURLToPath(new URL('.', import.meta.url));
const repoRoot = resolve(here, '../..');
const port = Number(process.env.TV_BENCH_PORT ?? 5190);
const TARGET = 'chrome69';

/** Remplace la balise de module par un script classique différé (le paquet est une IIFE). */
const classicScript = (): Plugin => ({
  name: 'tv-bench-classic-script',
  apply: 'build',
  transformIndexHtml: {
    order: 'post',
    handler: html => html.replace(/<script type="module" crossorigin src="([^"]+)"><\/script>/, '<script defer src="$1"></script>')
  }
});

export default defineConfig({
  root: here,
  base: './',
  publicDir: resolve(repoRoot, 'public'),
  cacheDir: resolve(tmpdir(), `tv-bench-vite-${port}`),
  plugins: [classicScript()],
  esbuild: { target: TARGET },
  build: {
    outDir: resolve(here, 'dist'),
    emptyOutDir: true,
    target: TARGET,
    cssTarget: TARGET,
    modulePreload: false,
    assetsInlineLimit: 0,
    chunkSizeWarningLimit: 8000,
    rollupOptions: {
      output: { format: 'iife', inlineDynamicImports: true, entryFileNames: 'assets/tv-bench.js' }
    }
  },
  server: { port, strictPort: true, host: true, fs: { allow: [repoRoot, realpathSync(resolve(repoRoot, 'node_modules'))] } }
});
