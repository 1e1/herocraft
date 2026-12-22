/**
 * MAQUETTE mouvement — sonde « vitesse naturelle des animations » (sans moteur, le GLB est lu comme une donnée).
 *
 * Usage (racine du dépôt) : npx vite-node tools/move-demo/probe-animations.ts [--src <dossier des GLB KayKit>] [--out <dossier>]
 * Défaut des sources : tools/spikes/h0/.cache/adventurers/.../Characters/gltf (lien local ignoré par git).
 * Écrit animations.json et animations.md dans tools/probes/reports/explo-mouvement/.
 *
 * Méthode : cinématique directe du squelette à 240 Hz ; pour chaque pied, point de contact = le plus bas
 * de la cheville (`foot.*`) et des orteils (`toes.*`) ; appui = contact à moins de ε du plus bas du cycle ;
 * vitesse sans glissement = pente (moindres carrés) de la position avant du contact par rapport au bassin,
 * pendant l'appui. Échelle : le personnage à la pose de repos est ramené à 2,5 tuiles (comme le jeu).
 * Incertitude : écart entre ε = 1, 2 et 3 % de la hauteur du modèle et entre pied gauche et droit.
 */
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { parseGlb, Rig, posOf } from './gltf-data';
import { GAIT_REFERENCE_HEIGHT } from '../../src/core/movement/gait';

const arg = (n: string) => { const i = process.argv.indexOf(n); return i > 0 ? process.argv[i + 1] : undefined; };
const SRC = resolve(arg('--src') ?? 'tools/spikes/h0/.cache/adventurers/addons/kaykit_character_pack_adventures/Characters/gltf');
const OUT = resolve(arg('--out') ?? 'tools/probes/reports/explo-mouvement');
mkdirSync(OUT, { recursive: true });

/** Taille de mesure des vitesses naturelles (`GAIT_REFERENCE_HEIGHT`, 2,5) ; le jeu les met à l'échelle de sa taille. */
export const HERO_DISPLAY_HEIGHT = GAIT_REFERENCE_HEIGHT;
/** Mêmes maillages retirés que tools/characters/build-knight.mjs (la boîte de repos doit être la même). */
const DROP = /^(1H_Sword_Offhand|Badge_Shield|Rectangle_Shield|Spike_Shield|2H_Sword)$/;
const ANIMS = ['Walking_A', 'Walking_B', 'Walking_C', 'Running_A', 'Running_B', 'Walking_Backwards'];
const HZ = 240;
const EPS = [0.01, 0.02, 0.03];

interface FootResult { eps: number; foot: 'l' | 'r'; speed: number; stanceShare: number; samples: number }

function analyse(rig: Rig, anim: string, height: number) {
  const T = rig.duration(anim);
  const n = Math.round(T * HZ);
  const hips = rig.node('hips');
  const tracks = { l: [] as { t: number; y: number; z: number }[], r: [] as { t: number; y: number; z: number }[] };
  let hipsMin = Infinity, hipsMax = -Infinity, hipsDrift = 0;
  const W0 = rig.worldAt(anim, 0);
  for (let i = 0; i < n; i++) {
    const t = (i / n) * T;
    const W = rig.worldAt(anim, t);
    const h = posOf(W, hips);
    hipsMin = Math.min(hipsMin, h[1]); hipsMax = Math.max(hipsMax, h[1]);
    hipsDrift = Math.max(hipsDrift, Math.hypot(h[0] - posOf(W0, hips)[0], h[2] - posOf(W0, hips)[2]));
    for (const s of ['l', 'r'] as const) {
      const f = posOf(W, rig.node(`foot.${s}`)), o = posOf(W, rig.node(`toes.${s}`));
      const c = f[1] <= o[1] ? f : o;
      tracks[s].push({ t, y: c[1], z: c[2] - h[2] });
    }
  }
  const results: FootResult[] = [];
  for (const eps of EPS) for (const s of ['l', 'r'] as const) {
    const tr = tracks[s];
    const yMin = Math.min(...tr.map(p => p.y));
    // plus longue suite circulaire d'échantillons en appui
    const inS = tr.map(p => p.y <= yMin + eps * height);
    let best: number[] = [];
    for (let start = 0; start < n; start++) {
      if (!inS[start] || inS[(start - 1 + n) % n]) continue;
      const run: number[] = [];
      for (let k = 0; k < n && inS[(start + k) % n]; k++) run.push(start + k);
      if (run.length > best.length) best = run;
    }
    if (best.length === 0 && inS.every(Boolean)) best = Array.from({ length: n }, (_, i) => i);
    const pts = best.map(i => ({ t: i * (T / n), z: tr[i % n].z }));
    // le temps continue au-delà du bouclage : i * T/n avec i > n est correct (z périodique)
    const mt = pts.reduce((a, p) => a + p.t, 0) / pts.length, mz = pts.reduce((a, p) => a + p.z, 0) / pts.length;
    const slope = pts.reduce((a, p) => a + (p.t - mt) * (p.z - mz), 0) / Math.max(1e-12, pts.reduce((a, p) => a + (p.t - mt) ** 2, 0));
    results.push({ eps, foot: s, speed: -slope, stanceShare: best.length / n, samples: best.length });
  }
  return { duration: T, results, hipsBob: hipsMax - hipsMin, hipsDrift, footMin: Math.min(...tracks.l.map(p => p.y), ...tracks.r.map(p => p.y)) };
}

function character(file: string) {
  const g = parseGlb(readFileSync(file));
  const rig = new Rig(g);
  const b = rig.bounds(rig.worldAt('Idle', 0), DROP);
  const height = b.max[1] - b.min[1];
  return { g, rig, height, baseY: b.min[1] };
}

const knight = character(join(SRC, 'Knight.glb'));
const k = HERO_DISPLAY_HEIGHT / knight.height; // unités modèle → tuiles
const rows = ANIMS.map(anim => {
  const a = analyse(knight.rig, anim, knight.height);
  const sp = a.results.map(r => r.speed * k);
  const ref = a.results.filter(r => r.eps === 0.02).map(r => r.speed * k);
  const mid = ref.reduce((x, y) => x + y, 0) / ref.length;
  return {
    anim, duration: a.duration, tilesPerS: mid, min: Math.min(...sp), max: Math.max(...sp),
    heightsPerS: mid / HERO_DISPLAY_HEIGHT, strideTiles: mid * a.duration,
    stanceShare: a.results.filter(r => r.eps === 0.02).map(r => r.stanceShare),
    hipsBobTiles: a.hipsBob * k, hipsDriftTiles: a.hipsDrift * k, footBelowIdleBase: (knight.baseY - a.footMin) * k,
    detail: a.results.map(r => ({ ...r, speed: r.speed * k }))
  };
});

// Les trois autres personnages du pack : même squelette ? mêmes animations ?
const others = ['Barbarian', 'Mage', 'Rogue', 'Rogue_Hooded'].filter(n => existsSync(join(SRC, `${n}.glb`))).map(name => {
  const c = character(join(SRC, `${name}.glb`));
  const kj = knight.g.json, cj = c.g.json;
  const joints = (j: any) => (j.skins[0].joints as number[]).map(i => j.nodes[i].name);
  const sameJoints = JSON.stringify(joints(kj)) === JSON.stringify(joints(cj));
  const restSame = (joints(kj) as string[]).every(nm => {
    const a = kj.nodes.find((x: any) => x.name === nm), b = cj.nodes.find((x: any) => x.name === nm);
    return JSON.stringify([a.translation, a.rotation, a.scale].map(v => v?.map((x: number) => x.toFixed(4)))) === JSON.stringify([b.translation, b.rotation, b.scale].map(v => v?.map((x: number) => x.toFixed(4))));
  });
  const names = (j: any) => (j.animations as any[]).map(a => a.name).sort();
  const sameAnimNames = JSON.stringify(names(kj)) === JSON.stringify(names(cj));
  const walk = analyse(c.rig, 'Walking_A', c.height).results.filter(r => r.eps === 0.02);
  const run = analyse(c.rig, 'Running_A', c.height).results.filter(r => r.eps === 0.02);
  const kc = HERO_DISPLAY_HEIGHT / c.height;
  return {
    name, joints: joints(cj).length, sameJoints, sameRestPose: restSame, animations: cj.animations.length, sameAnimNames,
    modelHeight: c.height, walkA: walk.reduce((a, r) => a + r.speed, 0) / walk.length * kc, runA: run.reduce((a, r) => a + r.speed, 0) / run.length * kc
  };
});

const f2 = (x: number) => x.toFixed(2);
const md = [
  '# Vitesse naturelle des animations du chevalier (KayKit Adventurers)', '',
  'Généré par `npx vite-node tools/move-demo/probe-animations.ts`.', '',
  `Hauteur du modèle à la pose de repos (Idle, image 0, mêmes maillages que l'asset du jeu) : ${knight.height.toFixed(4)} unités ; affiché à ${HERO_DISPLAY_HEIGHT} tuiles, soit 1 unité = ${k.toFixed(4)} tuile.`, '',
  'Méthode : cinématique directe à 240 Hz ; contact = le plus bas de la cheville et des orteils ; appui = contact à moins de ε du plus bas du cycle ; vitesse = pente de la position avant du contact par rapport au bassin pendant l\'appui (moindres carrés). Valeur retenue : ε = 2 % de la hauteur, moyenne des deux pieds ; fourchette : ε = 1 à 3 %, chaque pied.', '',
  '| animation | cycle (s) | vitesse sans glissement (tuiles/s) | fourchette | hauteurs de héros/s | foulée par cycle (tuiles) | part d\'appui (g / d) | rebond du bassin (tuiles) |',
  '|---|---|---|---|---|---|---|---|',
  ...rows.map(r => `| ${r.anim} | ${f2(r.duration)} | **${f2(r.tilesPerS)}** | ${f2(r.min)}–${f2(r.max)} | ${f2(r.heightsPerS)} | ${f2(r.strideTiles)} | ${r.stanceShare.map(s => Math.round(s * 100) + ' %').join(' / ')} | ${f2(r.hipsBobTiles)} |`), '',
  `Bassin : déplacement horizontal maximal pendant le cycle ${f2(Math.max(...rows.map(r => r.hipsDriftTiles)))} tuile (animations sur place, sans mouvement de racine). Pied le plus bas sous la base de repos : ${f2(Math.max(...rows.map(r => r.footBelowIdleBase)))} tuile au pire (négatif = au-dessus).`, '',
  '## Les autres personnages du pack', '',
  '| personnage | os | même liste d\'os | même pose de liaison | animations | mêmes noms | Walking_A (t/s) | Running_A (t/s) |', '|---|---|---|---|---|---|---|---|',
  ...others.map(o => `| ${o.name} | ${o.joints} | ${o.sameJoints ? 'oui' : 'non'} | ${o.sameRestPose ? 'oui' : 'non'} | ${o.animations} | ${o.sameAnimNames ? 'oui' : 'non'} | ${f2(o.walkA)} | ${f2(o.runA)} |`), ''
].join('\n');
writeFileSync(join(OUT, 'animations.md'), md);
writeFileSync(join(OUT, 'animations.json'), JSON.stringify({ modelHeight: knight.height, unitToTiles: k, rows, others }, null, 1) + '\n');
console.log(md);
