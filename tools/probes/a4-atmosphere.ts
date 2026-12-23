/**
 * Sonde du jalon A4, partie cœur : état d'atmosphère ([SPEC-ATM-001…006], `src/core/atmosphere/`).
 *
 * Usage (racine du dépôt) :
 *   npx vite-node tools/probes/a4-atmosphere.ts [mesure] [--n 200]
 *   npx vite-node tools/probes/a4-atmosphere.ts reference
 *
 * `mesure` : sur s0…s(n−1), secteur (0, 0), carte générée par défaut (relief continu) : temps de calcul, répartition
 * des états (heure × météo), effet du masque de lisibilité, LIS-1 et LIS-2 sur l'état dérivé et sur les quatre états
 * de référence, NAV-1, exposition au vent, portes ; transitions sur 5 000 paires de secteurs voisins (parts de biomes
 * adverses) et sur une marche réelle de 20 cartes ; rampes (L5, L6). Code de sortie 1 si un invariant tombe.
 * Écrit tools/probes/reports/a4-atmosphere/rapport.md.
 *
 * `reference` : recherche des secteurs qui donnent les quatre états de référence (`reference.ts`).
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { MapGenerator } from '../../src/core/generator/map-generator';
import { computeBoardMaps } from '../../src/core/board';
import { PRNG } from '../../src/core/math/prng';
import {
  AtmosphereState,
  HOUR_KEYS,
  LIS_LIMITS,
  REFERENCE_ATMOSPHERES,
  REFERENCE_NAMES,
  STEP,
  TRANSITION_LIMITS,
  WEATHER,
  WEATHER_NAMES,
  Weather,
  atmosphereContext,
  atmosphereForMap,
  atmosphereParams,
  boundAtmosphere,
  checkAtmosphere,
  deriveAtmosphere,
  encodeAtmosphere,
  hourGap,
  hourOf,
  legibilityBoard,
  luminance,
  rampAt,
  saturation,
  transitionViolations,
  windDirGap,
  windExposure
} from '../../src/core/atmosphere';
import type { BiomeType, GeneratedMap } from '../../src/core/types';
import { fmt, pct, stat } from './ambiance-common';

const OUT = 'tools/probes/reports/a4-atmosphere';
const arg = (name: string) => { const i = process.argv.indexOf(name); return i > 0 ? process.argv[i + 1] : undefined; };
const MODE = process.argv[2] && !process.argv[2].startsWith('--') ? process.argv[2] : 'mesure';
const N = Number(arg('--n') ?? 200);
const NEUTRAL: Record<BiomeType, number> = { PLAINS: 0.4, FOREST: 0.3, HIGHLANDS: 0.2, SWAMP: 0.1 };

function period(s: AtmosphereState): string {
  const h = hourOf(s);
  if (h >= 20.5 || h < 5) return 'nuit';
  if (h < 8) return 'aube';
  if (h < 17) return 'jour';
  return 'crépuscule';
}
const PERIODS = ['aube', 'jour', 'crépuscule', 'nuit'];
const WEATHERS = [0, 1, 2, 3, 4, 5] as Weather[];

function mapChecksum(m: GeneratedMap): number {
  const text = JSON.stringify(m, (k, v) => (k === 'generationDurationMs' || k === 'durationMs' ? 0 : v));
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619) >>> 0;
  return h;
}

function reference(): void {
  const want: Record<string, (s: AtmosphereState) => boolean> = {
    midi: s => s.hour >= 46 && s.hour <= 50 && s.weather === WEATHER.CLEAR && s.cloudCover < 60,
    pluie: s => s.weather === WEATHER.RAIN && hourOf(s) >= 9 && hourOf(s) <= 17,
    brume: s => s.weather === WEATHER.FOG && hourOf(s) >= 6 && hourOf(s) <= 17,
    nuit: s => (hourOf(s) >= 22 || hourOf(s) <= 3) && (s.weather === WEATHER.CLEAR || s.weather === WEATHER.CLOUDY)
  };
  const score: Record<string, (s: AtmosphereState) => number> = {
    midi: s => -s.cloudCover,
    pluie: s => s.precipitation,
    brume: s => s.fogDensity,
    nuit: s => -Math.abs(((s.hour + 48) % 96) - 48)
  };
  for (const name of REFERENCE_NAMES) {
    const cands = Array.from({ length: 200 }, (_, i) => `s${i}`)
      .map(seed => ({ seed, s: deriveAtmosphere({ seed, chunkX: 0, chunkY: 0, biomes: NEUTRAL }) }))
      .filter(c => want[name](c.s))
      .sort((a, b) => score[name](b.s) - score[name](a.s));
    for (const { seed } of cands) {
      const s = deriveAtmosphere(atmosphereContext(MapGenerator.generate({ seed })));
      if (!want[name](s)) continue;
      console.log(`${name} ${seed} [${Array.from(encodeAtmosphere(s)).join(', ')}] ${WEATHER_NAMES[s.weather]} ${hourOf(s)} h`);
      break;
    }
  }
}

function mesure(): number {
  const L: string[] = [];
  const failures: string[] = [];
  const seeds = Array.from({ length: N }, (_, i) => `s${i}`);
  const t = { derive: 0, board: 0, bound: 0, params: 0, boardMaps: 0 };
  const raws: AtmosphereState[] = [];
  const states: AtmosphereState[] = [];
  const lis = { skeleton: [] as number[], key: [] as number[], hero: [] as number[] };
  const refLis: Record<string, { skeleton: number[]; key: number[]; rawFail: number; changed: number }> = {};
  for (const r of REFERENCE_NAMES) refLis[r] = { skeleton: [], key: [], rawFail: 0, changed: 0 };
  const boundFactor: number[] = [];
  let boundChanged = 0;
  let precipCut = 0;
  const exposed: number[] = [];
  const doors: number[] = [];
  let navBroken = 0;

  for (const [k, seed] of seeds.entries()) {
    if (k % 20 === 0) process.stderr.write(`${seed}…\n`);
    const map = MapGenerator.generate({ seed });
    const before = mapChecksum(map);
    let t0 = performance.now();
    const maps = computeBoardMaps(map);
    t.boardMaps += performance.now() - t0;
    t0 = performance.now();
    const raw = deriveAtmosphere(atmosphereContext(map));
    t.derive += performance.now() - t0;
    t0 = performance.now();
    const board = legibilityBoard(map, maps);
    t.board += performance.now() - t0;
    t0 = performance.now();
    const state = boundAtmosphere(raw, board);
    t.bound += performance.now() - t0;
    t0 = performance.now();
    for (let r = 0; r < 100; r++) atmosphereParams(state, board.relief);
    t.params += (performance.now() - t0) / 100;
    const rep = checkAtmosphere(state, board);
    raws.push(raw);
    states.push(state);
    lis.skeleton.push(rep.skeletonMax);
    lis.key.push(rep.keyMax);
    lis.hero.push(rep.heroMax);
    if (!rep.lis1 || !rep.lis2) failures.push(`${seed} : état dérivé hors LIS (${rep.skeletonMax.toFixed(3)} / ${rep.keyMax.toFixed(3)})`);
    if (state !== raw) {
      boundChanged++;
      const f = raw.fogDensity > 0 ? state.fogDensity / raw.fogDensity : raw.cloudCover > 0 ? state.cloudCover / raw.cloudCover : 1;
      boundFactor.push(f);
      if (state.precipitation < raw.precipitation) precipCut++;
    }
    for (const r of REFERENCE_NAMES) {
      const refRaw = REFERENCE_ATMOSPHERES[r];
      const rawRep = checkAtmosphere(refRaw, board);
      if (!rawRep.lis1 || !rawRep.lis2) refLis[r].rawFail++;
      const b = boundAtmosphere(refRaw, board);
      if (b !== refRaw) refLis[r].changed++;
      const rr = checkAtmosphere(b, board);
      refLis[r].skeleton.push(rr.skeletonMax);
      refLis[r].key.push(rr.keyMax);
      if (!rr.lis1 || !rr.lis2) failures.push(`${seed} × ${r} : hors LIS après le masque`);
    }
    const ex = windExposure(map, state);
    exposed.push(ex.filter(v => v >= 128).length / ex.length);
    doors.push(board.doors.length);
    if (mapChecksum(map) !== before) navBroken++;
  }
  if (navBroken > 0) failures.push(`NAV-1 : ${navBroken} cartes modifiées`);

  // --- Transitions : paires de secteurs voisins, parts de biomes adverses (un biome pur, puis un autre)
  const PURE: Record<BiomeType, number>[] = (['PLAINS', 'FOREST', 'HIGHLANDS', 'SWAMP'] as BiomeType[]).map(b => ({ PLAINS: 0, FOREST: 0, HIGHLANDS: 0, SWAMP: 0, [b]: 1 }));
  const pairMax: Record<string, number> = { heure: 0, ventDir: 0, cloudCover: 0, precipitation: 0, fogDensity: 0, windForce: 0 };
  const pairAll: Record<string, number[]> = { heure: [], cloudCover: [], precipitation: [], fogDensity: [] };
  let pairViolations = 0;
  const rng = new PRNG('a4-paires');
  for (let i = 0; i < 5000; i++) {
    const seed = `w${rng.rangeInt(0, 99)}`;
    const X = rng.rangeInt(-20, 20);
    const Y = rng.rangeInt(-20, 20);
    const d = STEP[rng.pick(['EAST', 'WEST', 'NORTH', 'SOUTH'] as const)];
    const a = deriveAtmosphere({ seed, chunkX: X, chunkY: Y, biomes: rng.pick(PURE) });
    const b = deriveAtmosphere({ seed, chunkX: X + d[0], chunkY: Y + d[1], biomes: rng.pick(PURE) });
    const g = { heure: hourGap(a, b), ventDir: windDirGap(a, b), cloudCover: Math.abs(a.cloudCover - b.cloudCover), precipitation: Math.abs(a.precipitation - b.precipitation), fogDensity: Math.abs(a.fogDensity - b.fogDensity), windForce: Math.abs(a.windForce - b.windForce) };
    for (const [key, v] of Object.entries(g)) pairMax[key] = Math.max(pairMax[key], v);
    for (const key of Object.keys(pairAll)) pairAll[key].push(g[key as keyof typeof g]);
    if (transitionViolations(a, b).length > 0) pairViolations++;
  }
  if (pairViolations > 0) failures.push(`transitions : ${pairViolations} paires hors plafonds`);

  // --- Marche réelle de 20 cartes depuis s0 (0, 0)
  const walk: { X: number; Y: number; raw: AtmosphereState; state: AtmosphereState }[] = [];
  const wr = new PRNG('a4-marche');
  let X = 0;
  let Y = 0;
  for (let i = 0; i < 20; i++) {
    const m = MapGenerator.generate({ seed: 's0', chunkX: X, chunkY: Y });
    const a = atmosphereForMap(m);
    walk.push({ X, Y, raw: a.raw, state: a.state });
    const d = STEP[wr.pick(['EAST', 'EAST', 'NORTH', 'SOUTH'] as const)];
    X += d[0];
    Y += d[1];
  }
  let walkViolations = 0;
  for (let i = 1; i < walk.length; i++) if (transitionViolations(walk[i - 1].raw, walk[i].raw).length > 0) walkViolations++;
  if (walkViolations > 0) failures.push(`marche : ${walkViolations} pas hors plafonds`);

  // --- Rampes : L5 (saturation ≤ 0,35) et L6 (bande haute la nuit ≥ 60 % de midi)
  let maxSat = 0;
  for (let q = 0; q < 96; q++) {
    const r = rampAt(q / 4);
    maxSat = Math.max(maxSat, saturation(r.sun), saturation(r.ambient), saturation(r.fog));
  }
  const noonHi = luminance(atmosphereParams(REFERENCE_ATMOSPHERES.midi).toonHi);
  let minNightRatio = Infinity;
  for (let q = 0; q < 96; q++) {
    const s = { ...REFERENCE_ATMOSPHERES.nuit, hour: q };
    minNightRatio = Math.min(minNightRatio, luminance(atmosphereParams(s).toonHi) / noonHi);
  }
  if (maxSat > 0.35) failures.push(`L5 : saturation ${maxSat.toFixed(3)}`);
  if (minNightRatio < 0.6) failures.push(`L6 : ${minNightRatio.toFixed(3)}`);

  // --- Rapport
  const ms = (v: number) => `${fmt(v / N, 3)} ms`;
  L.push('# Sonde A4 — état d’atmosphère (cœur)', '');
  L.push(`> Rédigé par la sonde \`tools/probes/a4-atmosphere.ts\` (rejouable : \`npx vite-node tools/probes/a4-atmosphere.ts mesure --n ${N}\`), s0…s${N - 1}, secteur (0, 0), carte par défaut (relief continu, 72×40). Mesures de temps sous Node, machine partagée avec un autre agent : ordres de grandeur.`, '');
  L.push('## Temps de calcul, par carte', '');
  L.push('| étape | moyenne |', '|---|---:|');
  L.push(`| dérivation de l’état (\`deriveAtmosphere\`) | ${ms(t.derive)} |`);
  L.push(`| masque et cotes de la lisibilité (\`legibilityBoard\`, 46 080 texels) | ${ms(t.board)} |`);
  L.push(`| masque appliqué à l’état (\`boundAtmosphere\`) | ${ms(t.bound)} |`);
  L.push(`| paramètres de rendu (\`atmosphereParams\`) | ${fmt((t.params / N) * 1000, 2)} µs |`);
  L.push(`| pour comparer : cartes de plateau (\`computeBoardMaps\`) | ${ms(t.boardMaps)} |`, '');

  L.push('## Répartition des états (état transmis, après le masque)', '');
  L.push(`| | ${WEATHERS.map(w => WEATHER_NAMES[w]).join(' | ')} | total |`, `|---|${WEATHERS.map(() => '---:').join('|')}|---:|`);
  for (const p of PERIODS) {
    const row = WEATHERS.map(w => states.filter(s => period(s) === p && s.weather === w).length);
    L.push(`| ${p} | ${row.join(' | ')} | ${row.reduce((a, b) => a + b, 0)} |`);
  }
  const col = WEATHERS.map(w => states.filter(s => s.weather === w).length);
  L.push(`| **total** | ${col.join(' | ')} | ${N} |`, '');
  L.push(`Périodes : nuit 20 h 30 – 5 h, aube 5 h – 8 h, jour 8 h – 17 h, crépuscule 17 h – 20 h 30. Heures : ${fmt(stat(states.map(hourOf)).median, 2)} h en médiane ; les ${N} heures couvrent ${new Set(states.map(s => Math.floor(hourOf(s)))).size} heures pleines sur 24.`, '');
  L.push(`Le masque ne change jamais l’étiquette : l’état brut et l’état transmis ont la même météo sur ${states.filter((s, i) => s.weather === raws[i].weather).length} / ${N} cartes.`, '');

  L.push('## Masque de lisibilité (l’atmosphère cède devant le jeu)', '');
  L.push(`- État dérivé réduit par le masque sur **${boundChanged} / ${N}** cartes ; facteur appliqué à la brume et aux nuages : ${boundFactor.length ? `médiane ${fmt(stat(boundFactor).median, 2)}, minimum ${fmt(Math.min(...boundFactor), 2)}` : '—'} ; précipitations écrêtées sur ${precipCut} cartes.`);
  L.push(`- Opacité maximale au-dessus du squelette (LIS-1, seuil ${fmt(LIS_LIMITS.skeleton, 2)}) : médiane ${fmt(stat(lis.skeleton).median, 3)}, max ${fmt(stat(lis.skeleton).max, 3)}.`);
  L.push(`- Au-dessus d’un point clé (LIS-2, seuil ${fmt(LIS_LIMITS.key, 2)}) : médiane ${fmt(stat(lis.key).median, 3)}, max ${fmt(stat(lis.key).max, 3)} ; au-dessus d’un héros (précipitations seules) : max ${fmt(stat(lis.hero).max, 3)}.`);
  L.push(`- Portes proposées (embouchures de couloir sur le squelette, abords des poteaux de porte) : ${fmt(stat(doors).mean)} tuiles par carte (de ${Math.min(...doors)} à ${Math.max(...doors)}).`, '');
  L.push('| état de référence | brut hors LIS (cartes) | réduit par le masque | squelette max après | point clé max après |', '|---|---:|---:|---:|---:|');
  for (const r of REFERENCE_NAMES) {
    const x = refLis[r];
    L.push(`| ${r} | ${x.rawFail} / ${N} | ${x.changed} / ${N} | ${fmt(stat(x.skeleton).max, 3)} | ${fmt(stat(x.key).max, 3)} |`);
  }
  L.push('');

  L.push('## Transitions d’une carte à la voisine', '');
  L.push(`5 000 paires de secteurs voisins (graines w0…w99, secteurs de −20 à 20), parts de biomes **adverses** (chaque carte d’un seul biome, tiré au hasard) : ${pairViolations} paire hors plafonds.`, '');
  L.push('| grandeur | plafond | max observé | médiane | p95 |', '|---|---:|---:|---:|---:|');
  L.push(`| heure (h) | ${TRANSITION_LIMITS.hour} | ${fmt(pairMax.heure, 2)} | ${fmt(stat(pairAll.heure).median, 2)} | ${fmt(stat(pairAll.heure).p95, 2)} |`);
  L.push(`| direction du vent (crans de 1/256) | ${TRANSITION_LIMITS.windDir} | ${pairMax.ventDir} | — | — |`);
  for (const f of ['cloudCover', 'precipitation', 'fogDensity'] as const) L.push(`| ${f} (octets) | ${TRANSITION_LIMITS[f]} | ${pairMax[f]} | ${stat(pairAll[f]).median} | ${stat(pairAll[f]).p95} |`);
  L.push(`| windForce (octets) | ${TRANSITION_LIMITS.windForce} | ${pairMax.windForce} | — | — |`, '');
  L.push(`Marche réelle de 20 cartes depuis s0 (0, 0), cartes générées (vers l’est deux fois sur quatre) : ${walkViolations} pas hors plafonds.`, '');
  L.push('| pas | secteur | heure | météo brute | brume brute → transmise | nuages brut → transmis | pluie |', '|---:|---|---:|---|---:|---:|---:|');
  walk.forEach((w, i) => L.push(`| ${i} | (${w.X}, ${w.Y}) | ${fmt(hourOf(w.raw), 2)} | ${WEATHER_NAMES[w.raw.weather]} | ${w.raw.fogDensity} → ${w.state.fogDensity} | ${w.raw.cloudCover} → ${w.state.cloudCover} | ${w.state.precipitation} |`));
  L.push('');

  L.push('## Vent et rampes', '');
  L.push(`- Tuiles exposées au vent (exposition ≥ 128/255), direction de l’état : ${pct(stat(exposed).mean)} en moyenne (de ${pct(Math.min(...exposed))} à ${pct(Math.max(...exposed))}). La sonde d’émetteurs (vent d’ouest fixe, autre définition) en comptait 33 %.`);
  L.push(`- L5 : saturation maximale des rampes (soleil, ambiante, brume) sur 96 quarts d’heure : ${fmt(maxSat, 3)} (seuil 0,35).`);
  L.push(`- L6 : luminance de la bande haute, ciel clair, à toute heure / midi : ${fmt(minNightRatio, 3)} au plus bas (seuil 0,60).`);
  L.push(`- Heures clés des rampes : ${HOUR_KEYS.map(k => fmt(k.h, 1)).join(', ')} h.`, '');

  L.push('## Verdict', '');
  L.push(failures.length === 0 ? 'Tous les invariants vérifiés ici tiennent (LIS-1, LIS-2, NAV-1, transitions, L5, L6).' : `**${failures.length} échec(s)** :\n\n${failures.map(f => `- ${f}`).join('\n')}`);
  mkdirSync(OUT, { recursive: true });
  writeFileSync(`${OUT}/rapport.md`, `${L.join('\n')}\n`);
  console.log(L.join('\n'));
  return failures.length === 0 ? 0 : 1;
}

if (MODE === 'reference') reference();
else process.exitCode = mesure();
