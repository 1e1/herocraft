/**
 * Sonde du jalon A6, partie cœur : émetteurs sonores, politique de voix, pas selon le sol (`src/core/ambiance/`).
 *
 * Usage (racine du dépôt) : npx vite-node tools/probes/a6-emetteurs.ts [--n 200]
 *
 * Sur s0…s(n−1), secteur (0, 0), carte par défaut (72×40, relief continu, lacs) et état d'atmosphère dérivé :
 * - émetteurs par carte avant regroupement (tuiles et poses qui sonnent) et après, par genre ; SND-1 ; NAV-1 ;
 * - usage de chaque son logique (part des cartes) ;
 * - trajet type départ → objectif → sortie est, au modèle de déplacement, écoute = centre du héros : sources audibles,
 *   part coupée à 8, 16 et 32 voix, bascules de voix par minute (pompage) avec et sans hystérésis, SND-2 ;
 * - matières sous les pas (tuiles du squelette et pas réels du trajet) et banques qui couvrent 80 % et 95 % ;
 * - temps de calcul.
 * Écrit tools/probes/reports/a6-emetteurs/rapport.md. Code de sortie 1 si SND-1, SND-2 ou NAV-1 tombe.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { MapGenerator } from '../../src/core/generator/map-generator';
import { atmosphereContext, deriveAtmosphere, WEATHER_NAMES } from '../../src/core/atmosphere';
import { ambianceStream } from '../../src/core/math/streams';
import { RESERVED } from '../../src/core/navigation/nav-skeleton';
import {
  EmitterKind, FOOT_MATERIALS, FootMaterial, GameplayCue, KIND_RULES, MATERIAL_BANK, SOUND_CATALOG, VoicePolicy, VoiceRequest, VoiceTier,
  ambianceMix, checkEmitters, emitterSound, emitterVoice, footGround, mapEmitters, routeTrack, simulateWalk, voiceOptions
} from '../../src/core/ambiance';
import { GEN_VERSION } from '../../src/core/types';
import type { GeneratedMap } from '../../src/core/types';
import { fmt, pct, stat } from './ambiance-common';

const OUT = 'tools/probes/reports/a6-emetteurs';
const arg = (name: string) => { const i = process.argv.indexOf(name); return i > 0 ? process.argv[i + 1] : undefined; };
const N = Number(arg('--n') ?? 200);
const SEEDS = Array.from({ length: N }, (_, i) => `s${i}`);
const TIERS: VoiceTier[] = [8, 16, 32];
const KINDS = Object.keys(KIND_RULES) as EmitterKind[];
const now = () => performance.now();
const fnv = (text: string) => { let h = 0x811c9dc5; for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619) >>> 0; return h >>> 0; };
const navPrint = (m: GeneratedMap) => fnv(JSON.stringify([m.tiles, m.placements, m.dressingOccupancy, m.reserved]));
/** Bruitages de jeu simulés : un toutes les 3 s (0,6 s), et une rafale de 4 à t = 10 s. */
const cues = (duration: number): GameplayCue[] => {
  const c: GameplayCue[] = [];
  for (let t = 1.5; t < duration; t += 3) c.push({ t, dur: 0.6, priority: 5 });
  for (let k = 0; k < 4; k++) c.push({ t: 10 + 0.05 * k, dur: 0.8, priority: 4 + k });
  return c;
};

let failures = 0;
const genMs: number[] = [], emitMs: number[] = [], groundMs: number[] = [];
const rawTotal: number[] = [], grouped: number[] = [], localised: number[] = [], beds: number[] = [];
const perKindRaw: Record<string, number[]> = {}, perKind: Record<string, number[]> = {};
for (const k of KINDS) { perKindRaw[k] = []; perKind[k] = []; }
const soundUse = new Map<string, number>();
const pathMat = new Map<FootMaterial, number>(); let pathTiles = 0;
const stepMat = new Map<FootMaterial, number>(); let stepsTotal = 0;
interface Variant { name: string; tier: VoiceTier; scale: number; hyst: boolean; borrow: boolean }
const VARIANTS: Variant[] = [];
for (const scale of [1, 2]) {
  for (const tier of TIERS) VARIANTS.push({ name: `${tier} voix, rayons ×${scale}`, tier, scale, hyst: true, borrow: false });
  for (const tier of [8, 16] as VoiceTier[]) VARIANTS.push({ name: `${tier} voix, rayons ×${scale}, sans hystérésis ni durée minimale`, tier, scale, hyst: false, borrow: false });
  for (const tier of [8, 16] as VoiceTier[]) VARIANTS.push({ name: `${tier} voix, rayons ×${scale}, ambiance empruntant les places du jeu`, tier, scale, hyst: true, borrow: true });
}
const variants = VARIANTS.map(v => v.name);
const walk: Record<string, { audible: number[]; cut: number[]; cutGain: number[]; switches: number[]; pump: number[]; maxV: number[]; late: number; cues: number; viol: number; dur: number[] }> = {};
for (const v of variants) walk[v] = { audible: [], cut: [], cutGain: [], switches: [], pump: [], maxV: [], late: 0, cues: 0, viol: 0, dur: [] };
const weatherCount = new Map<string, number>();
let snd1Errors = 0, nav1 = 0, noRoute = 0, detFail = 0;
const updateUs: number[] = [];
const examples: string[] = [];

for (const seed of SEEDS) {
  let t0 = now();
  const m = MapGenerator.generate({ seed });
  genMs.push(now() - t0);
  const state = deriveAtmosphere(atmosphereContext(m));
  weatherCount.set(WEATHER_NAMES[state.weather], (weatherCount.get(WEATHER_NAMES[state.weather]) ?? 0) + 1);
  const before = navPrint(m);
  t0 = now();
  const list = mapEmitters(m, { atmosphere: state });
  emitMs.push(now() - t0);
  const list2 = mapEmitters(m, { atmosphere: state, radiusScale: 2 });
  if (JSON.stringify(mapEmitters(m, { atmosphere: state })) !== JSON.stringify(list)) detFail++;
  const errs = checkEmitters(m, list);
  snd1Errors += errs.length;
  if (errs.length && examples.length < 5) examples.push(`${seed} : ${errs[0]}`);
  // comptes
  const rawLoc = KINDS.filter(k => KIND_RULES[k].layer !== 'bed').reduce((s, k) => s + list.raw[k], 0);
  rawTotal.push(rawLoc);
  const loc = list.emitters.filter(e => e.layer !== 'bed').length;
  localised.push(loc);
  beds.push(list.emitters.length - loc);
  grouped.push(list.emitters.length);
  for (const k of KINDS) { perKindRaw[k].push(list.raw[k]); perKind[k].push(list.emitters.filter(e => e.kind === k).length); }
  const used = new Set<string>();
  for (const e of list.emitters) { used.add(e.sound); used.add(emitterSound(e, { night: 1 })); if (e.kind === 'lake') used.add('evt.fish'); }
  // pas : tuiles du squelette
  t0 = now();
  const ground = footGround(m);
  groundMs.push(now() - t0);
  for (let y = 0; y < m.height; y++) for (let x = 0; x < m.width; x++) {
    if (!(m.reserved[y][x] & RESERVED.PATH)) continue;
    const mat = ground.tileMaterial[y * m.width + x];
    pathMat.set(mat, (pathMat.get(mat) ?? 0) + 1); pathTiles++;
  }
  // trajet type
  const track = routeTrack(m, 0.1);
  if (!track) { noRoute++; } else {
    const dur = track[track.length - 1].t;
    for (const V of VARIANTS) {
      const v = V.name;
      const policy = { borrow: V.borrow, ...(V.hyst ? {} : { hysteresis: 0, minHold: 0 }) };
      const r = simulateWalk(V.scale === 1 ? list : list2, track, { tier: V.tier, policy, state, stream: ambianceStream(`${seed}:son`), ground, gameplay: cues(dur) });
      const w = walk[v];
      w.audible.push(r.audibleMean); w.cut.push(r.cutShare); w.cutGain.push(r.cutGainShare); w.switches.push(r.switchesPerMinute); w.pump.push(r.policySwitchesPerMinute);
      w.maxV.push(r.maxVoices); w.late += r.gameplayLate; w.cues += r.gameplayTotal; w.viol += r.violations.length; w.dur.push(dur);
      if (r.violations.length && examples.length < 5) examples.push(`${seed} / ${v} : ${r.violations[0]}`);
      if (v === variants[1]) for (const [mat, n] of Object.entries(r.materials)) { stepMat.set(mat as FootMaterial, (stepMat.get(mat as FootMaterial) ?? 0) + n!); stepsTotal += n!; }
    }
    // coût d'une mise à jour (demandes + politique), palier 16
    const pol = new VoicePolicy(voiceOptions(16));
    const mix = ambianceMix(state, 0);
    const tA = now();
    let n = 0;
    for (let i = 0; i < track.length; i += 5, n++) {
      const at = { x: track[i].x + 0.5, y: track[i].y + 0.5 };
      const reqs: VoiceRequest[] = [];
      for (const e of list.emitters) { if (e.layer === 'scatter') continue; const vv = emitterVoice(e, at, mix); if (vv.gain > 0) reqs.push({ key: e.id, cls: 'ambiance', priority: e.priority, gain: vv.gain, sound: vv.sound }); }
      pol.update(track[i].t, reqs);
    }
    updateUs.push(((now() - tA) * 1000) / Math.max(1, n));
  }
  for (const e of list.emitters) if (e.kind === 'bed') used.add(e.sound.replace(/\.day$/, '.night'));
  for (const s of used) soundUse.set(s, (soundUse.get(s) ?? 0) + 1);
  if (navPrint(m) !== before) nav1++;
}

// banques de pas
function banks(counts: Map<FootMaterial, number>, total: number) {
  const byBank = new Map<string, number>();
  for (const [mat, n] of counts) byBank.set(MATERIAL_BANK[mat], (byBank.get(MATERIAL_BANK[mat]) ?? 0) + n);
  const sorted = [...byBank].sort((a, b) => b[1] - a[1]);
  let acc = 0, n80 = 0, n95 = 0;
  for (let i = 0; i < sorted.length; i++) { acc += sorted[i][1]; if (!n80 && acc / total >= 0.8) n80 = i + 1; if (!n95 && acc / total >= 0.95) n95 = i + 1; }
  return { sorted, n80, n95 };
}

const L: string[] = [];
const S = (xs: number[], d = 1) => { const s = stat(xs); return `${fmt(s.mean, d)} | ${fmt(s.median, d)} | ${fmt(s.p95, d)} | ${fmt(s.max, d)}`; };
L.push('# Sonde A6 — émetteurs sonores, politique de voix, pas selon le sol', '');
L.push(`> Rejouable : \`npx vite-node tools/probes/a6-emetteurs.ts --n ${N}\`. Cœur pur sous Node ; graines s0…s${N - 1}, secteur (0, 0), carte par défaut (72×40, relief continu, lacs, \`GEN_VERSION\` ${GEN_VERSION}), état d'atmosphère dérivé de chaque carte (${[...weatherCount].map(([w, n]) => `${w} ${n}`).join(', ')}). Rien n'a été écouté : ces chiffres disent combien de sources se disputent les voix, pas si le résultat sonne bien.`, '');
L.push('## Invariants', '');
L.push(`| témoin | résultat |`, '|---|---|');
L.push(`| SND-1 : références valides (\`checkEmitters\`) | ${snd1Errors === 0 ? 'vert' : `**${snd1Errors} erreurs**`} |`);
L.push(`| SND-1 : liste identique au second calcul | ${detFail === 0 ? 'vert' : `**${detFail} cartes différentes**`} |`);
for (const v of variants) L.push(`| SND-2 : trajet, ${v} (\`checkVoiceFrame\` à chaque mise à jour) | ${walk[v].viol === 0 ? 'vert' : `**${walk[v].viol} violations**`} ; voix au plus ${stat(walk[v].maxV).max} |`);
L.push(`| NAV-1 : tuiles, poses, occupation, réservations inchangées | ${nav1 === 0 ? 'vert' : `**${nav1} cartes modifiées**`} |`);
if (examples.length) L.push('', 'Exemples : ' + examples.join(' ; '));
if (snd1Errors || detFail || nav1 || variants.some(v => walk[v].viol)) failures++;

L.push('', '## Émetteurs par carte', '');
L.push('« Brut » : tuiles et poses qui sonnent (une tuile de rivière, un arbre de bosquet, une tuile de lisière, une pose de feu…) ; « regroupé » : émetteurs rendus par `mapEmitters`, donc voix possibles.', '');
L.push('| grandeur | moyenne | médiane | p95 | max |', '|---|---:|---:|---:|---:|');
L.push(`| sources brutes localisées | ${S(rawTotal)} |`);
L.push(`| émetteurs localisés après regroupement (boucles et ponctuels) | ${S(localised)} |`);
L.push(`| lits globaux (biomes, vent, pluie) | ${S(beds)} |`);
L.push(`| total des émetteurs | ${S(grouped)} |`);
L.push('', '| genre | couche | priorité | rayon (tuiles) | brut : moy. | brut : max | regroupé : moy. | regroupé : p95 | regroupé : max | cartes sans |', '|---|---|---:|---:|---:|---:|---:|---:|---:|---:|');
for (const k of KINDS) {
  const a = stat(perKindRaw[k]), b = stat(perKind[k]), r = KIND_RULES[k];
  L.push(`| ${k} | ${r.layer} | ${r.priority} | ${Number.isFinite(r.radius) ? r.radius : 'global'} | ${r.layer === 'bed' ? '—' : fmt(a.mean)} | ${r.layer === 'bed' ? '—' : fmt(a.max)} | ${fmt(b.mean)} | ${fmt(b.p95)} | ${fmt(b.max)} | ${pct(b.zero, 0)} |`);
}
L.push('', 'Comparaison avec la mesure du plan (54×30, sans lacs, regroupement glouton de rayon 3) : 34,6 sources ponctuelles en moyenne, 60 au plus. Ici le regroupement suit les objets (une voix par tronçon de rivière de 12 tuiles, par lac, par nappe de lave, par roselière, par bosquet, par lisière, par groupe de pièces) et le vent est un lit.');

L.push('', '## Trajet type : départ → objectif → sortie est', '');
L.push(`Écoute = centre du héros (la cible de la caméra le suit), mise à jour toutes les 0,1 s ; ponctuels tirés dans le flux d'ambiance ; pas du héros à la cadence de son allure ; bruitages de jeu simulés (un de 0,6 s toutes les 3 s, et 4 simultanés à t = 10 s). ${noRoute ? `${noRoute} cartes sans trajet complet, écartées. ` : ''}Durée du trajet : ${S(walk[variants[0]].dur)} s (moy. | méd. | p95 | max).`, '');
L.push('« Audibles » : demandes d\'ambiance de gain ≥ 0,02 à l\'écoute. « Coupées » : audibles sans voix, moyenne sur le temps ; « gain perdu » : part du gain audible sans voix. « Bascules » : démarrages et sorties de voix de lits et de boucles par minute (les ponctuels, qui démarrent et s\'arrêtent par nature, n\'y sont pas), entrées et sorties de portée comprises. « Pompage » : celles que décide la politique alors que la source reste audible (éviction d\'une source audible, retour d\'une source évincée). Rayons ×2 : `radiusScale: 2`, l\'écoute porte deux fois plus loin (la vue de jeu fait environ 40 × 23 tuiles).', '');
L.push('| variante | audibles (moy.) | coupées : moy. | coupées : p95 | gain perdu : moy. | bascules/min : moy. | pompage/min : moy. | pompage/min : p95 | voix au plus | bruitages sans voix immédiate |', '|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|');
for (const v of variants) {
  const w = walk[v];
  L.push(`| ${v} | ${fmt(stat(w.audible).mean)} | ${pct(stat(w.cut).mean)} | ${pct(stat(w.cut).p95)} | ${pct(stat(w.cutGain).mean)} | ${fmt(stat(w.switches).mean)} | ${fmt(stat(w.pump).mean)} | ${fmt(stat(w.pump).p95)} | ${stat(w.maxV).max} | ${w.late} / ${w.cues} |`);
}

L.push('', '## Matières sous les pas', '');
const pm = banks(pathMat, pathTiles), sm = banks(stepMat, stepsTotal);
L.push('| matière | banque | tuiles du squelette | pas réels du trajet type |', '|---|---|---:|---:|');
for (const mat of FOOT_MATERIALS) L.push(`| ${mat} | \`${MATERIAL_BANK[mat]}\` | ${pct((pathMat.get(mat) ?? 0) / pathTiles)} | ${pct((stepMat.get(mat) ?? 0) / Math.max(1, stepsTotal))} |`);
L.push('', `Banques par ordre de fréquence (squelette) : ${pm.sorted.map(([b, n]) => `\`${b}\` ${pct(n / pathTiles)}`).join(', ')}.`);
L.push(`Banques par ordre de fréquence (pas réels, ${stepsTotal} pas) : ${sm.sorted.map(([b, n]) => `\`${b}\` ${pct(n / stepsTotal)}`).join(', ')}.`);
L.push('', `**Banques qui couvrent 80 % des cas : ${pm.n80} sur le squelette, ${sm.n80} sur les pas réels ; 95 % : ${pm.n95} et ${sm.n95}.** Par temps sec ; la pluie ajoute les variantes mouillées (\`step.grass.wet\`, \`step.stone.wet\`, terre → \`step.mud\`), la neige \`step.snow\`.`);
L.push('', 'Comparaison avec le plan (sondé sur 54×30 avec une table de sols présumés) : terre 32 %, roche 28 %, herbe 20 %. Ici la matière est la couche de sol que peint le terrain (`tileLayerWeights`), dominante sur les 4 tuiles de l\'empreinte.');

L.push('', '## Catalogue des sons à trouver (liste de courses)', '');
L.push('Source : `SOUND_CATALOG` (`src/core/ambiance/sounds.ts`), classé par rang de couverture. « Usage » : part des cartes dont un émetteur référence le son (lits : jour et nuit comptés ensemble) ; pour les pas, part des pas réels du trajet type, par temps sec. « Synthèse » : bruit filtré, rien à trouver. Aucun fichier n\'est livré ni téléchargé ici (D7 : Freesound CC0 et synthèse, chaque téléchargement soumis à accord ; registre de provenance SND-4).', '');
L.push('| rang | son | mode | durée (s) | variantes | caractère | usage |', '|---:|---|---|---|---:|---|---:|');
const stepShare = new Map<string, number>();
for (const [mat, n] of stepMat) stepShare.set(MATERIAL_BANK[mat], (stepShare.get(MATERIAL_BANK[mat]) ?? 0) + n / Math.max(1, stepsTotal));
for (const c of SOUND_CATALOG) {
  const use = c.id.startsWith('step.') ? (stepShare.has(c.id) ? `${pct(stepShare.get(c.id)!)} des pas` : 'variante de temps') : `${pct((soundUse.get(c.id) ?? 0) / N, 0)} des cartes`;
  L.push(`| ${c.coverage} | \`${c.id}\` | ${c.mode === 'loop' ? 'boucle' : 'événement'}${c.synth ? ' (synthèse)' : ''} | ${fmt(c.seconds[0])} à ${fmt(c.seconds[1])} | ${c.variants ?? '—'} | ${c.character} | ${use} |`);
}
const byRank = [1, 2, 3].map(r => SOUND_CATALOG.filter(c => c.coverage === r && !c.synth).length);
L.push('', `À trouver (hors synthèse) : ${byRank[0]} sons de rang 1, ${byRank[1]} de rang 2, ${byRank[2]} de rang 3 ; ${SOUND_CATALOG.length} identifiants en tout. Les bruitages de jeu (actions, interface) ne sont pas dans ce catalogue : ils viendront avec la boucle de jeu.`);

// Lecture : plus petit palier qui coupe moins de 5 % des sources audibles, par rayon
L.push('', '## Lecture', '');
for (const scale of [1, 2]) {
  const ok = TIERS.find(t => stat(walk[`${t} voix, rayons ×${scale}`].cut).mean <= 0.05);
  L.push(`- Rayons ×${scale} : ${ok ? `**${ok} voix** est le plus petit palier qui coupe moins de 5 % des sources audibles (${pct(stat(walk[`${ok} voix, rayons ×${scale}`].cut).mean)}, pompage ${fmt(stat(walk[`${ok} voix, rayons ×${scale}`].pump).mean)}/min)` : 'aucun palier ne coupe moins de 5 %'}.`);
}
L.push(`- Places du jeu réservées contre empruntées, 8 voix, rayons ×1 : coupées ${pct(stat(walk['8 voix, rayons ×1'].cut).mean)} contre ${pct(stat(walk['8 voix, rayons ×1, ambiance empruntant les places du jeu'].cut).mean)}, mais pompage ${fmt(stat(walk['8 voix, rayons ×1'].pump).mean)} contre ${fmt(stat(walk['8 voix, rayons ×1, ambiance empruntant les places du jeu'].pump).mean)} par minute : emprunter fait basculer l\'ambiance à chaque pas.`);
L.push(`- Hystérésis et durée minimale, 16 voix, rayons ×2 : pompage ${fmt(stat(walk['16 voix, rayons ×2'].pump).mean)}/min contre ${fmt(stat(walk['16 voix, rayons ×2, sans hystérésis ni durée minimale'].pump).mean)} sans. Elles n\'agissent qu\'entre sources de même priorité ; le reste du pompage vient de l\'ordre strict des priorités (SND-2) quand l\'écoute se déplace.`);
L.push('', '## Temps de calcul (Node, machine partagée)', '');
L.push('| étape | moyenne | médiane | p95 | max |', '|---|---:|---:|---:|---:|');
L.push(`| génération de la carte (ms) | ${S(genMs)} |`);
L.push(`| \`mapEmitters\` (ms) | ${S(emitMs, 2)} |`);
L.push(`| \`footGround\` (ms) | ${S(groundMs, 2)} |`);
L.push(`| une mise à jour : gains de tous les émetteurs + politique, palier 16 (µs) | ${S(updateUs)} |`);

mkdirSync(OUT, { recursive: true });
writeFileSync(`${OUT}/rapport.md`, L.join('\n') + '\n');
console.log(L.join('\n'));
process.exit(failures ? 1 : 0);
