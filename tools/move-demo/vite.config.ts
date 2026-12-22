// MAQUETTE mouvement — page de démonstration (hors application).
// Lancement (racine du dépôt) : npx vite --config tools/move-demo/vite.config.ts  → http://localhost:5178/
// `public/` du dépôt est servi tel quel (kit sous /kit/) ; le chevalier animé est tools/move-demo/knight-anim.glb.
// MOVE_PORT change le port ; le cache de Vite est propre au port.
import { defineConfig } from 'vite';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import { realpathSync } from 'node:fs';
import { tmpdir } from 'node:os';

const here = fileURLToPath(new URL('.', import.meta.url));
const repoRoot = resolve(here, '../..');
const port = Number(process.env.MOVE_PORT ?? 5178);

export default defineConfig({
  root: here,
  publicDir: resolve(repoRoot, 'public'),
  cacheDir: resolve(tmpdir(), `move-demo-vite-${port}`),
  server: { port, strictPort: true, fs: { allow: [repoRoot, realpathSync(resolve(repoRoot, 'node_modules'))] } },
});
