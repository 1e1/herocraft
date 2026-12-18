// H0 — page d'essai autonome (jetable). Lancement : npx vite --config tools/spikes/h0/vite.config.ts
import { defineConfig } from 'vite';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';

const here = fileURLToPath(new URL('.', import.meta.url));
const repoRoot = resolve(here, '../../..');

export default defineConfig({
  root: here,
  server: {
    port: 5174,
    strictPort: true,
    fs: { allow: [repoRoot] }, // src/** importé en lecture seule
  },
});
