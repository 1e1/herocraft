/**
 * REG-1 — captures de référence en mode « temps figé » ([SPEC-RND-006]) et leur comparaison.
 *
 * Usage (racine du dépôt) :
 *   npx vite-node tools/probes/a1-shaders-reference.ts capture [--chrome <chemin>] [--etat actuel]
 *   npx vite-node tools/probes/a1-shaders-reference.ts compare [--chrome <chemin>] [--etat actuel] [--seuil 2] [--max-pct 0.01]
 * `capture` (ré)écrit les références : 6 graines × (vue de jeu, vue entière), jeu réel (`index.html`) ouvert avec
 * `?seed=<graine>&fige=1&toon=<état>`, interface HTML masquée, 1920×1080, PNG. État par défaut : le rendu par défaut
 * du jeu (`DEFAULT_BOARD_SHADING`, `toon-eau` depuis le 22/12/2026), références dans `reference/<état>/`.
 * `compare` refait les captures et les compare aux références : un pixel compte comme différent si un canal
 * s'écarte de plus de `--seuil` (défaut 2) ; échec (code 1) si plus de `--max-pct` % des pixels (défaut 0,01 %)
 * diffèrent sur une image. Les écarts exacts (seuil 0) sont toujours rapportés. Images des écarts : $TMPDIR.
 * Références **allégées** (le dépôt est public, chaque régénération pèse dans l'historique) : capture 1920×1080 réduite
 * par 3 (moyenne 3×3) en 640×360, PNG RGB filtré (Paeth), ≈ 1,8 Mo pour les 12 images ; la comparaison réduit de même
 * la capture du moment (un écart de plus de 2 niveaux sur la moyenne d'un bloc 3×3 = 18 niveaux sur un seul pixel).
 * `--pleine` : pleine résolution, PNG RGBA.
 * Rendu logiciel (SwiftShader) : les références valent pour ce rendu ; sur une autre machine ou un autre Chromium,
 * refaire `capture` avant de comparer.
 * `--sans-fige` (mutation, pour vérifier que le témoin mord) : captures sans le temps figé.
 * A1S_PORT : port de Vite (défaut 5193).
 */
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { DEFAULT_CHROME, openGame, setView, startChrome, startVite } from './a1-shaders-cdp';
import { decodePng, diffImages, encodePng, encodePngCompact, downscale } from './png';
import { DEFAULT_BOARD_SHADING } from '../../src/renderer/board/board-plugin';

const repo = resolve('.');
const arg = (name: string) => { const i = process.argv.indexOf(name); return i > 0 ? process.argv[i + 1] : undefined; };
const cmd = process.argv[2];
const CHROME = arg('--chrome') ?? DEFAULT_CHROME;
const PORT = Number(process.env.A1S_PORT ?? 5193);
const STATE = arg('--etat') ?? DEFAULT_BOARD_SHADING;
const THRESHOLD = Number(arg('--seuil') ?? 2);
const MAX_PCT = Number(arg('--max-pct') ?? 0.01);
export const REFERENCE_SEEDS = ['s1', 's3', 's7', 's10', 's21', 's42'];
const VIEWS = [['suivi', 'jeu'], ['reperage', 'entiere']] as const;
const refDir = join(repo, 'tools/probes/reports/a1-shaders/reference', STATE);
const FULL = process.argv.includes('--pleine');

if (cmd !== 'capture' && cmd !== 'compare') { console.error('usage : capture | compare'); process.exit(2); }
mkdirSync(refDir, { recursive: true });
const tmp = mkdtempSync(join(tmpdir(), 'a1s-ref-'));
const server = await startVite(repo, PORT);
const b = await startChrome(CHROME, PORT + 4160, 1920, 1080);
let failures = 0;
const rows: string[] = [];
try {
  for (const seed of REFERENCE_SEEDS) {
    await openGame(b, `http://127.0.0.1:${PORT}`, `seed=${seed}${process.argv.includes('--sans-fige') ? '' : '&fige=1'}&toon=${STATE}`);
    for (const [view, name] of VIEWS) {
      await setView(b, view);
      const raw = await b.shoot();
      const img = FULL ? raw.img : downscale(raw.img, 3);
      const shot = { png: FULL ? raw.png : encodePngCompact(img), img };
      const file = join(refDir, `${seed}-${name}.png`);
      if (cmd === 'capture') { writeFileSync(file, shot.png); rows.push(`${seed} ${name} : écrite (${shot.png.length} octets)`); continue; }
      if (!existsSync(file)) { failures++; rows.push(`${seed} ${name} : RÉFÉRENCE ABSENTE`); continue; }
      const ref = decodePng(new Uint8Array(readFileSync(file)));
      const exact = diffImages(ref, shot.img, 0);
      const d = diffImages(ref, shot.img, THRESHOLD);
      const pct = (d.differing / d.total) * 100;
      const ok = pct <= MAX_PCT;
      if (!ok) failures++;
      if (exact.differing) writeFileSync(join(tmp, `ecart-${seed}-${name}.png`), encodePng(exact.diff));
      rows.push(`${seed} ${name} : ${ok ? 'ok' : 'ÉCHEC'} — ${exact.differing} pixels différents (écart max ${exact.maxDelta}), ${d.differing} au-delà du seuil ${THRESHOLD} (${pct.toFixed(4)} %)`);
    }
  }
  if (b.pageErrors.length) rows.push(`erreurs de page : ${b.pageErrors.slice(0, 5).join(' | ')}`);
} catch (e) {
  console.error(e);
  failures++;
} finally {
  b.close();
  await server.close();
}
console.log(rows.join('\n'));
if (cmd === 'compare') console.log(failures ? `REG-1 : ${failures} échec(s) ; écarts dans ${tmp}` : `REG-1 : ${REFERENCE_SEEDS.length * VIEWS.length} images conformes`);
process.exit(failures ? 1 : 0);
