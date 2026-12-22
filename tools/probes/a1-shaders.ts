/**
 * Sondes du jalon A1, voie de shader (rapport : tools/probes/reports/a1-shaders/rapport.md).
 *
 * Usage (racine du dépôt) : npx vite-node tools/probes/a1-shaders.ts <commande> [--chrome <chemin>]
 *   derisque   essai de dérisquage : greffon CUSTOMUSERLIGHTING (P1) contre greffon BEFORE_FOG (P2), mesuré
 *   controle   orientation des cartes à l'écran (masque de chemin, nord en haut, pas de miroir)
 *   maquette   2 graines × (vue de jeu, vue entière) × 3 états, côte à côte, 1920×1080
 *   budget     draw calls, textures par matériau, mémoire, compilation des shaders, 6 graines × 3 états
 *   eteint     option éteinte = rendu d'avant : capture du dépôt à HEAD (copie dans $TMPDIR) contre l'arbre
 *              de travail, et option allumée puis éteinte contre jamais allumée (`--bascule <mode>`, défaut
 *              toon-cartes ; `--sortie <dossier>` : rapport ailleurs que dans eteint/)
 * Les captures de référence (REG-1) ont leur propre script : tools/probes/a1-shaders-reference.ts.
 * A1S_PORT (variable d'environnement) : port de Vite, défaut 5193 ; le port de débogage de Chromium en dérive.
 */
import { execSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { DEFAULT_CHROME, HIDE_UI_JS, SET_SEED_JS, composeJpeg, installVirtualClock, openGame, setView, sleep, startChrome, startVite, type Browser } from './a1-shaders-cdp';
import { diffImages, encodePng, pixel, type Image } from './png';

const repo = resolve('.');
const out = join(repo, 'tools/probes/reports/a1-shaders');
const arg = (name: string) => { const i = process.argv.indexOf(name); return i > 0 ? process.argv[i + 1] : undefined; };
const CHROME = arg('--chrome') ?? DEFAULT_CHROME;
const PORT = Number(process.env.A1S_PORT ?? 5193);
const cmd = process.argv[2];
const W = 1920, H = 1080;
const write = (rel: string, data: Uint8Array | string) => { const p = join(out, rel); mkdirSync(join(p, '..'), { recursive: true }); writeFileSync(p, data); };
const r2 = (v: number) => Math.round(v * 100) / 100;

async function derisque(b: Browser, base: string) {
  const seed = arg('--seed') ?? 's1';
  await b.navigate(`${base}/a1-derisk.html?seed=${seed}`);
  for (let i = 0; i < 600; i++) { await sleep(200); const v = await b.evalJs<{ ready?: boolean; error?: string } | null>('window.__derisk ? { ready: !!__derisk.ready, error: __derisk.error } : null'); if (v?.error) throw new Error(v.error); if (v?.ready) break; }
  const VARIANTS = ['actuel', 'p1', 'p1-lumieres', 'p2', 'p2-lumieres', 'p2-albedo', 'p2-cartes'];
  const shots: Record<string, Image> = {};
  const info: Record<string, unknown> = {};
  for (const v of VARIANTS) {
    info[v] = await b.evalJs(`__derisk.setVariant(${JSON.stringify(v)})`);
    await sleep(500);
    const s = await b.shoot();
    shots[v] = s.img;
    write(`derisque/${v}.png`, s.png);
  }
  const samples = await b.evalJs<{ sphere: { x: number; y: number; r: number }; faces: { instance: number; face: number; x: number; y: number; ndl: number; level: number; expected: number[] }[]; tiles: { tx: number; ty: number; x: number; y: number; color: number[] }[] }>('__derisk.samples()');

  // 1. Niveaux sur la sphère blanche (disque intérieur, 92 % du rayon)
  const sphereLevels = (img: Image) => {
    const { x, y, r } = samples.sphere; const hist = new Map<string, number>(); let n = 0;
    for (let py = Math.floor(y - r); py <= y + r; py++) for (let px = Math.floor(x - r); px <= x + r; px++) {
      if ((px - x) ** 2 + (py - y) ** 2 > (r * 0.92) ** 2) continue;
      const k = pixel(img, px, py).join(','); hist.set(k, (hist.get(k) ?? 0) + 1); n++;
    }
    const top = [...hist.entries()].sort((a, c) => c[1] - a[1]);
    const major = top.filter(([, c]) => c / n >= 0.005);
    return { pixels: n, distinctColors: hist.size, levelsOver05pct: major.length, coverageOfMajor: r2(major.reduce((s, [, c]) => s + c, 0) / n * 100), top: major.slice(0, 12).map(([k, c]) => ({ rgb: k, pct: r2(c / n * 100) })) };
  };
  // 2. Faces des boîtes en thin instances : pixel contre albédo × bande attendue
  const faceCheck = (img: Image) => samples.faces.map(f => {
    const px = pixel(img, f.x, f.y); const exp = f.expected.map(v => Math.round(v * 255));
    return { instance: f.instance, face: f.face, ndl: r2(f.ndl), level: f.level, expected: exp, got: px, maxErr: Math.max(...px.map((v, i) => Math.abs(v - exp[i]))) };
  });
  // 3. Dessus de tuiles dégagés : couleur de sommet × 1,00 (bande haute)
  const tileCheck = (img: Image) => {
    const errs = samples.tiles.map(t => { const px = pixel(img, t.x, t.y); return Math.max(...px.map((v, i) => Math.abs(v - Math.round(t.color[i] * 255)))); });
    return { samples: errs.length, within3: errs.filter(e => e <= 3).length, pctWithin3: r2(errs.filter(e => e <= 3).length / Math.max(1, errs.length) * 100) };
  };
  // 4. Rapport pixel par pixel à l'albédo (p2-albedo) : un des trois niveaux ?
  const ratioCheck = (img: Image) => {
    const alb = shots['p2-albedo']; const bg = shots['actuel'];
    let n = 0, ok = 0; const hist = new Map<number, number>();
    for (let i = 0; i < img.data.length; i += 4) {
      const a = Math.max(alb.data[i], alb.data[i + 1], alb.data[i + 2]);
      if (a < 60) continue;
      if (alb.data[i] === bg.data[i] && alb.data[i + 1] === bg.data[i + 1] && alb.data[i + 2] === bg.data[i + 2] && a < 30) continue;
      const c = alb.data[i] >= alb.data[i + 1] && alb.data[i] >= alb.data[i + 2] ? 0 : alb.data[i + 1] >= alb.data[i + 2] ? 1 : 2;
      const r = img.data[i + c] / alb.data[i + c];
      n++; hist.set(Math.round(r * 50) / 50, (hist.get(Math.round(r * 50) / 50) ?? 0) + 1);
      if ([1, 0.72, 0.45].some(l => Math.abs(r - l) <= 3 / a + 0.01)) ok++;
    }
    return { pixels: n, onALevel: ok, pct: r2(ok / Math.max(1, n) * 100), ratioHistogramTop: [...hist.entries()].sort((x, y) => y[1] - x[1]).slice(0, 8).map(([r, c]) => ({ ratio: r, pct: r2(c / n * 100) })) };
  };

  const res: Record<string, unknown> = { seed, viewport: `${W}x${H}`, variants: info };
  const metrics: Record<string, unknown> = {};
  for (const v of VARIANTS) {
    const faces = faceCheck(shots[v]);
    metrics[v] = { sphere: sphereLevels(shots[v]), faces: { samples: faces.length, maxErr: Math.max(...faces.map(f => f.maxErr)), within2: faces.filter(f => f.maxErr <= 2).length, detail: faces }, tiles: tileCheck(shots[v]), ratio: v.startsWith('p2') || v.startsWith('p1') || v === 'actuel' ? ratioCheck(shots[v]) : null };
  }
  const independence = {
    p2_vs_p2Lumieres: (({ differing, maxDelta }) => ({ differing, maxDelta }))(diffImages(shots['p2'], shots['p2-lumieres'])),
    p1_vs_p1Lumieres: (({ differing, maxDelta }) => ({ differing, maxDelta }))(diffImages(shots['p1'], shots['p1-lumieres'])),
    actuel_vs_p2: (({ differing, maxDelta }) => ({ differing, maxDelta }))(diffImages(shots['actuel'], shots['p2']))
  };
  res.metrics = metrics;
  res.independence = independence;
  res.pageErrors = b.pageErrors.slice(0, 40);
  write('derisque/derisque.json', JSON.stringify(res, null, 1) + '\n');
  const pick = (v: string) => metrics[v] as { sphere: ReturnType<typeof sphereLevels>; faces: { samples: number; maxErr: number; within2: number }; tiles: ReturnType<typeof tileCheck>; ratio: ReturnType<typeof ratioCheck> };
  const L = ['| variante | draw calls | niveaux sur la sphère (≥ 0,5 % des pixels) | couverture de ces niveaux | faces des thin instances à ±2 de albédo × bande | dessus de tuiles à ±3 de la couleur de sommet | pixels au rapport 1 / 0,72 / 0,45 de l\'albédo | prête en (ms) |', '|---|---:|---:|---:|---:|---:|---:|---:|'];
  for (const v of VARIANTS) {
    const m = pick(v); const i = info[v] as { drawCalls: number; readyMs: number };
    L.push(`| ${v} | ${i.drawCalls} | ${m.sphere.levelsOver05pct} | ${m.sphere.coverageOfMajor} % | ${m.faces.within2} / ${m.faces.samples} (écart max ${m.faces.maxErr}) | ${m.tiles.within3} / ${m.tiles.samples} | ${m.ratio ? m.ratio.pct + ' %' : '–'} | ${Math.round(i.readyMs)} |`);
  }
  L.push('', `Indépendance vis-à-vis des lumières de Babylon (hémisphérique ×2,35, soleil ×0,21) : P2 ${independence.p2_vs_p2Lumieres.differing} pixels différents ; P1 ${independence.p1_vs_p1Lumieres.differing} pixels différents (écart max ${independence.p1_vs_p1Lumieres.maxDelta}).`);
  L.push('', 'Niveaux principaux sur la sphère blanche :', '');
  for (const v of ['actuel', 'p1', 'p2']) L.push(`- ${v} : ${pick(v).sphere.top.map(t => `(${t.rgb}) ${t.pct} %`).join(' ; ')}`);
  L.push('', `Erreurs ou avertissements de la page : ${b.pageErrors.length ? b.pageErrors.slice(0, 10).map(e => '`' + e.slice(0, 200) + '`').join(' ; ') : 'aucun'}.`);
  write('derisque/derisque.md', L.join('\n') + '\n');
  console.log(L.join('\n'));
}


type View = 'suivi' | 'reperage';
const VIEW_NAME: Record<View, string> = { suivi: 'jeu', reperage: 'entiere' };

/** Contrôle d'orientation : masque de chemin (`overlay.B`) peint en magenta par le shader, comparé aux tuiles. */
async function controle(b: Browser, base: string) {
  const seeds = (arg('--seeds') ?? 's1,s7').split(',');
  const res: Record<string, unknown> = {};
  const L: string[] = ['| graine | vue | tuiles échantillonnées | accord (identité) | accord si miroir est-ouest | accord si nord et sud inversés | accord si les deux | tuiles de chemin ou clés retrouvées (identité ; miroir EO ; NS ; les deux) |', '|---|---|---:|---:|---:|---:|---:|---|'];
  let worst = 100;
  for (const seed of seeds) {
    await openGame(b, base, `seed=${seed}&toon=controle&fige=1`);
    const map = await b.evalJs<{ width: number; height: number }>('(({ width, height }) => ({ width, height }))(__herocraft.map())');
    const path = await b.evalJs<number[][]>('__herocraft.boardPath()');
    for (const view of ['suivi', 'reperage'] as View[]) {
      await setView(b, view);
      const shot = await b.shoot();
      write(`controle/${seed}-${VIEW_NAME[view]}.jpg`, await b.shootJpeg(88));
      // classe attendue d'une tuile : 2 point clé (255), 1 chemin (≥ 170), 0 libre loin du chemin (0), -1 ignorée
      const cls = (x: number, y: number) => { const v = path[y]?.[x]; return v === undefined ? -1 : v === 255 ? 2 : v >= 170 ? 1 : v === 0 ? 0 : -1; };
      const seen = (px: number[]) => (px[0] > 190 && px[1] < 80 && px[2] > 190 ? 1 : px[0] < 60 && px[1] > 200 && px[2] > 200 ? 2 : 0);
      const pts = await b.evalJs<{ x: number; y: number; sx: number; sy: number }[]>(`(() => { const out = []; for (let y = 0; y < ${map.height}; y++) for (let x = 0; x < ${map.width}; x++) { const p = __herocraft.gridToScreen(x, y); if (p) out.push({ x, y, sx: p.x, sy: p.y }); } return out; })()`);
      const hyp = { identite: (x: number, y: number) => cls(x, y), miroirEO: (x: number, y: number) => cls(map.width - 1 - x, y), nordSud: (x: number, y: number) => cls(x, map.height - 1 - y), lesDeux: (x: number, y: number) => cls(map.width - 1 - x, map.height - 1 - y) };
      const score: Record<string, number> = {};
      const recall: Record<string, number> = {};
      let n = 0;
      const counts = { chemin: 0, cle: 0, libre: 0 };
      for (const [name, f] of Object.entries(hyp)) {
        let ok = 0, m = 0, pOk = 0, pN = 0;
        for (const p of pts) {
          const e = f(p.x, p.y); if (e < 0) continue;
          const hit = seen(pixel(shot.img, p.sx, p.sy)) === e;
          m++; if (hit) ok++;
          if (e >= 1) { pN++; if (hit) pOk++; }
          if (name === 'identite') { if (e === 1) counts.chemin++; else if (e === 2) counts.cle++; else counts.libre++; }
        }
        score[name] = r2(ok / Math.max(1, m) * 100); if (name === 'identite') n = m;
        recall[name] = r2(pOk / Math.max(1, pN) * 100);
      }
      worst = Math.min(worst, score.identite);
      res[`${seed}-${VIEW_NAME[view]}`] = { tiles: n, counts, score, recall };
      L.push(`| ${seed} | ${VIEW_NAME[view]} | ${n} (chemin ${counts.chemin}, clés ${counts.cle}, libres ${counts.libre}) | ${score.identite} % | ${score.miroirEO} % | ${score.nordSud} % | ${score.lesDeux} % | ${recall.identite} % ; ${recall.miroirEO} % ; ${recall.nordSud} % ; ${recall.lesDeux} % |`);
    }
  }
  write('controle/controle.json', JSON.stringify({ res, pageErrors: b.pageErrors.slice(0, 20) }, null, 1) + '\n');
  write('controle/controle.md', L.join('\n') + '\n');
  console.log(L.join('\n'));
  if (worst < 90) throw new Error(`accord d'orientation insuffisant : ${worst} %`);
}

const STATES: { key: string; mode: string; label: string }[] = [
  { key: 'a-actuel', mode: 'actuel', label: '(a) rendu actuel' },
  { key: 'b-toon', mode: 'toon', label: '(b) toon à 3 bandes' },
  { key: 'c-toon-cartes', mode: 'toon-cartes', label: '(c) toon + occlusion, ombres, lumière' }
];

async function setShading(b: Browser, mode: string) {
  await b.evalJs(`__herocraft.setShading(${JSON.stringify(mode)})`);
  await sleep(300);
  for (let i = 0; i < 300; i++) { const r = await b.evalJs<{ scene: boolean; boardTextures: boolean }>('__herocraft.shading().ready'); if (r.scene && r.boardTextures) break; await sleep(100); }
  await sleep(800);
}

/** Maquette : 2 graines × 2 vues × 3 états, cadrage identique (temps figé), plus l'image côte à côte. */
async function maquette(b: Browser, base: string) {
  const seeds = (arg('--seeds') ?? 's1,s7').split(',');
  for (const seed of seeds) {
    await openGame(b, base, `seed=${seed}&fige=1&toon=actuel`);
    const shots: Record<string, Uint8Array> = {};
    const cams: Record<string, unknown> = {};
    // a d'abord (jamais allumé), puis b, puis c ; deux vues pour chaque état
    for (const st of STATES) {
      if (st.mode !== 'actuel') await setShading(b, st.mode);
      for (const view of ['suivi', 'reperage'] as View[]) {
        await setView(b, view);
        const k = `${VIEW_NAME[view]}-${st.key}`;
        shots[k] = (await b.shoot()).png;
        cams[k] = await b.evalJs('__herocraft.camera()');
        write(`maquette/${seed}-${k}.jpg`, await b.shootJpeg(90));
        // détail ×2 du centre de l'écran (bandes, ombres, coutures), même cadrage pour les trois états
        const z = await b.send('Page.captureScreenshot', { format: 'jpeg', quality: 90, clip: { x: 640, y: 380, width: 640, height: 360, scale: 2 } });
        write(`maquette/zoom/${seed}-${k}-zoom.jpg`, new Uint8Array(Buffer.from(z.result.data, 'base64')));
      }
    }
    for (const view of ['jeu', 'entiere']) {
      const jpg = await composeJpeg(b, STATES.map(st => shots[`${view}-${st.key}`]), STATES.map(st => `${seed} · ${view === 'jeu' ? 'vue de jeu' : 'vue entière'} · ${st.label}`));
      write(`maquette/${seed}-${view}-cote-a-cote.jpg`, jpg);
    }
    write(`maquette/${seed}-cameras.json`, JSON.stringify(cams, null, 1) + '\n');
    console.log(`${seed} : maquette écrite`);
  }
  if (b.pageErrors.length) console.log('erreurs de page :', b.pageErrors.slice(0, 10));
}

/** Budgets : draw calls, textures par matériau, mémoire ajoutée, compilation des shaders ; 6 graines × 3 états. */
async function budget(b: Browser, base: string) {
  const seeds = (arg('--seeds') ?? 's1,s3,s7,s10,s21,s42').split(',');
  const rows: Record<string, unknown>[] = [];
  for (const seed of seeds) for (const st of STATES) {
    const t0 = Date.now();
    await openGame(b, base, `seed=${seed}&fige=1&mesure=1&toon=${st.mode}`, 500);
    const loadMs = Date.now() - t0;
    await b.evalJs('__herocraft.camera()'); // compteur de draw calls créé ici
    await sleep(800);
    const row: Record<string, unknown> = { seed, state: st.key, loadMs };
    for (const view of ['suivi', 'reperage'] as View[]) {
      await setView(b, view, 800);
      const cam = await b.evalJs<{ drawCalls: number; activeMeshes: number }>('__herocraft.camera()');
      row[`drawCalls_${VIEW_NAME[view]}`] = cam.drawCalls;
      row[`activeMeshes_${VIEW_NAME[view]}`] = cam.activeMeshes;
    }
    row.shading = await b.evalJs('__herocraft.shading()');
    rows.push(row);
    const sh = row.shading as { shaderCompileMs: number; shaderCompileCount: number; boardTextureBytes: number };
    console.log(`${seed} ${st.key} : ${row.drawCalls_jeu} / ${row.drawCalls_entiere} draw calls, ${sh.shaderCompileCount} programmes en ${Math.round(sh.shaderCompileMs)} ms, ${sh.boardTextureBytes} o de cartes`);
  }
  write('budget/budget.json', JSON.stringify({ viewport: `${W}x${H}`, rows, pageErrors: b.pageErrors.slice(0, 20) }, null, 1) + '\n');
  // tableau de synthèse
  const L: string[] = ['| état | draw calls, vue de jeu (min–max) | draw calls, vue entière (min–max) | textures par matériau (terrain ; kit) | mémoire de textures ajoutée | programmes compilés | compilation (ms, moyenne) | cartes calculées (ms, moyenne) |', '|---|---:|---:|---|---:|---:|---:|---:|'];
  for (const st of STATES) {
    const rs = rows.filter(r => r.state === st.key) as any[];
    const mm = (k: string) => `${Math.min(...rs.map(r => r[k]))}–${Math.max(...rs.map(r => r[k]))}`;
    const mats = rs[0].shading.materials as { name: string; textures: string[] }[];
    const t = (n: string) => mats.find(m => m.name === n)?.textures.length ?? '–';
    const avg = (f: (r: any) => number) => Math.round(rs.reduce((a, r) => a + f(r), 0) / rs.length);
    L.push(`| ${st.label} | ${mm('drawCalls_jeu')} | ${mm('drawCalls_entiere')} | ${t('terrain_mat')} ; ${t('kit_atlas')} | ${(rs[0].shading.boardTextureBytes / 1024).toFixed(0)} Kio | ${avg(r => r.shading.shaderCompileCount)} | ${avg(r => r.shading.shaderCompileMs)} | ${avg(r => r.shading.boardMapsMs)} |`);
  }
  write('budget/budget.md', L.join('\n') + '\n');
  console.log(L.join('\n'));
}

/** Lance l'arbre `root` (Vite sur `port`) et capture, sous horloge virtuelle, les vues de jeu et entière par graine. */
async function captureVirtual(b: Browser, base: string, seeds: string[], tag: string): Promise<Record<string, Image>> {
  const outImgs: Record<string, Image> = {};
  for (const seed of seeds) {
    // l'ancien rendu est demandé explicitement (`toon=actuel`) : depuis le 22/12/2026 le défaut est le nouveau rendu
    await b.navigate(`${base}/?toon=actuel`);
    let up = false;
    for (let i = 0; i < 300 && !up; i++) { await sleep(200); up = await b.evalJs<boolean>('typeof window.__herocraft === "object" && !!window.__vclock'); }
    if (!up) throw new Error(`${tag} ${seed} : page sans __herocraft ou sans horloge virtuelle (${JSON.stringify(await b.evalJs('[typeof window.__herocraft, typeof window.__vclock]'))})`);
    if (seed !== 'defaut' && !(await b.evalJs<boolean>(SET_SEED_JS(seed)))) throw new Error('champ de graine introuvable');
    // 300 images au pas de 1/60 s, entrecoupées d'attentes murales (chargements du kit et du personnage)
    let hero = false;
    for (let f = 0; f < 300; f++) { await b.evalJs('__vclock.step(1)'); await sleep(60); if (f % 10 === 0) hero = await b.evalJs<boolean>('__herocraft.feet() !== null'); }
    if (!hero) throw new Error(`${tag} ${seed} : personnage non chargé`);
    await b.evalJs(HIDE_UI_JS); await b.evalJs('__vclock.step(1)');
    outImgs[`${seed}-jeu`] = (await b.shoot()).img;
    await b.key('v', 'KeyV', 86);
    for (let f = 0; f < 240; f++) { await b.evalJs('__vclock.step(1)'); if (f % 20 === 0) await sleep(30); }
    outImgs[`${seed}-entiere`] = (await b.shoot()).img;
    console.log(`${tag} ${seed} : capturé`);
  }
  return outImgs;
}

/** Option éteinte = rendu d'avant (dépôt à HEAD contre arbre de travail) ; allumée puis éteinte = jamais allumée. */
async function eteint(b: Browser, base: string) {
  const E = arg('--sortie') ?? 'eteint';
  const seeds = (arg('--seeds') ?? 'defaut,s1,s7').split(',');
  const res: Record<string, unknown> = {};
  const L: string[] = ['| comparaison | graine | vue | pixels différents | écart max |', '|---|---|---|---:|---:|'];
  let bad = 0;
  // 1. HEAD contre arbre de travail, horloge virtuelle, sans paramètre d'URL (le jeu par défaut)
  const head = mkdtempSync(join(tmpdir(), 'a1s-head-'));
  execSync(`git archive HEAD | tar -x -C "${head}"`, { cwd: repo });
  symlinkSync(join(repo, 'node_modules'), join(head, 'node_modules'));
  const headRev = execSync('git rev-parse --short HEAD', { cwd: repo }).toString().trim();
  const headServer = await startVite(head, PORT + 1);
  const clock = await installVirtualClock(b);
  try {
    const before = await captureVirtual(b, `http://127.0.0.1:${PORT + 1}`, seeds, `HEAD ${headRev}`);
    const after = await captureVirtual(b, base, seeds, 'arbre de travail');
    for (const k of Object.keys(before)) {
      const d = diffImages(before[k], after[k]);
      res[`head-${k}`] = { differing: d.differing, maxDelta: d.maxDelta, bbox: d.bbox };
      if (d.differing) { bad++; write(`${E}/diff-head-${k}.png`, encodePng(d.diff)); }
      const [seed, view] = k.split('-');
      L.push(`| HEAD ${headRev} contre arbre de travail, option éteinte | ${seed} | ${view} | ${d.differing} | ${d.maxDelta} |`);
    }
    if (E === 'eteint') write('eteint/head-s1-jeu.png', encodePng(before['s1-jeu'] ?? Object.values(before)[0]));
  } finally {
    await b.send('Page.removeScriptToEvaluateOnNewDocument', { identifier: clock });
    await headServer.close();
  }
  // 2. Allumée puis éteinte contre jamais allumée (temps figé)
  for (const seed of seeds.filter(s => s !== 'defaut')) {
    await openGame(b, base, `seed=${seed}&fige=1&toon=actuel`);
    const never: Record<string, Image> = {};
    for (const view of ['suivi', 'reperage'] as View[]) { await setView(b, view); never[view] = (await b.shoot()).img; }
    await setShading(b, arg('--bascule') ?? 'toon-cartes'); // `--bascule toon-sol` : sol net (A2)
    await setShading(b, 'actuel');
    for (const view of ['suivi', 'reperage'] as View[]) {
      await setView(b, view);
      const d = diffImages(never[view], (await b.shoot()).img);
      res[`bascule-${seed}-${VIEW_NAME[view]}`] = { differing: d.differing, maxDelta: d.maxDelta };
      if (d.differing) { bad++; write(`${E}/diff-bascule-${seed}-${VIEW_NAME[view]}.png`, encodePng(d.diff)); }
      L.push(`| allumée (${arg('--bascule') ?? 'toon-cartes'}) puis éteinte, contre jamais allumée | ${seed} | ${VIEW_NAME[view]} | ${d.differing} | ${d.maxDelta} |`);
    }
  }
  write(`${E}/eteint.json`, JSON.stringify({ head: headRev, res, pageErrors: b.pageErrors.slice(0, 20) }, null, 1) + '\n');
  write(`${E}/eteint.md`, L.join('\n') + '\n');
  console.log(L.join('\n'));
  if (bad) throw new Error(`${bad} comparaison(s) avec des pixels différents`);
}

async function main() {
  mkdirSync(out, { recursive: true });
  const server = await startVite(repo, PORT, { '/a1-derisk.html': '/tools/probes/a1-shaders-derisk-page.ts' });
  const b = await startChrome(CHROME, PORT + 4160, W, H);
  const base = `http://127.0.0.1:${PORT}`;
  let code = 0;
  try {
    if (cmd === 'derisque') await derisque(b, base);
    else if (cmd === 'controle') await controle(b, base);
    else if (cmd === 'maquette') await maquette(b, base);
    else if (cmd === 'budget') await budget(b, base);
    else if (cmd === 'eteint') await eteint(b, base);
    else throw new Error(`commande inconnue : ${cmd}`);
  } catch (e) {
    console.error(e);
    code = 1;
  } finally {
    b.close();
    await server.close();
  }
  process.exit(code);
}

await main();
