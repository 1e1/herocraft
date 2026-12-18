// H4 — page de démonstration du kit (hors application).
// Lancement : HEROCRAFT_ASSET_CACHE=<cache des packs> npx vite --config tools/kit/demo/vite.config.ts
// `public/` du dépôt est servi tel quel (le kit est donc sous /kit/) ; le cache des packs n'est lu
// que pour le personnage (mesure K8), via /@fs/.
import { defineConfig } from 'vite';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import { realpathSync } from 'node:fs';

const here = fileURLToPath(new URL('.', import.meta.url));
const repoRoot = resolve(here, '../../..');
const cache = resolve(process.env.HEROCRAFT_ASSET_CACHE ?? resolve(repoRoot, 'tools/spikes/h0/.cache'));

export default defineConfig({
  root: here,
  publicDir: resolve(repoRoot, 'public'),
  define: { __ASSET_CACHE__: JSON.stringify(cache) },
  server: { port: 5175, strictPort: true, fs: { allow: [repoRoot, realpathSync(resolve(repoRoot, 'node_modules')), cache] } },
});
