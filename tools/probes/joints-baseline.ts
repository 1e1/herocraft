/**
 * SONDE DE MESURE (pas un test pass/fail) — jointures objets/relief et objets/objets.
 * Ligne de base pour le futur générateur d'architecture.
 *
 * Exécution : npx vite-node tools/probes/joints-baseline.ts
 * N'importe que src/core/** ; les formules du renderer sont recopiées avec leur ligne d'origine.
 */
import { MapGenerator } from '../../src/core/generator/map-generator';
import { BuildingSystem } from '../../src/core/construction/building-system';
import { NavigationAnalyzer } from '../../src/core/navigation/clearance';
import { ReachabilityGuard } from '../../src/core/navigation/reachability';
import { GeneratedMap, MAP_CONFIG, PropType, RoomPOIType, TileData } from '../../src/core/types';
import { TERRACE_HEIGHT_SCALE } from '../../src/core/terrain/surface';
/** Amplitude du rendu copié (ligne de base figée, avant le relief continu) : 3,8, celle que gardent les terrasses. */
const HEIGHT_SCALE = TERRACE_HEIGHT_SCALE;

const T0 = performance.now();
const SEEDS = Array.from({ length: 200 }, (_, i) => `s${i}`);

// ---------------------------------------------------------------- Constantes renderer
// copié de src/renderer/diorama-scene.ts:102 (heightScale terrain = 3,8 à l époque)
const TERRAIN_HS = HEIGHT_SCALE;
// copié de src/renderer/props-mesh.ts:41 (renderProps(mapData) appelé sans heightScale -> 3.5, diorama-scene.ts:110)
const PROPS_HS = 3.5;
// copié de src/renderer/props-mesh.ts:241 (renderHeroPawn, heightScale par défaut 3.5)
const PAWN_HS = 3.5;
// copié de src/renderer/building-renderer.ts:105 et :61 (renderBuilding / updateGhost, HEIGHT_SCALE)
const BUILDING_HS = HEIGHT_SCALE;
// copié de src/main.ts:22 (state.terraceSteps = 8 ; défaut de diorama-scene.ts:85 = 7)
const TERRACE_STEPS = 8;

// copié de src/renderer/terrain-mesh.ts:53-64
function meshElevation(rawElev: number, terraceMode: boolean): number {
  if (!terraceMode) return rawElev * TERRAIN_HS;
  const stepVal = Math.floor(rawElev * TERRACE_STEPS) / TERRACE_STEPS;
  const frac = rawElev * TERRACE_STEPS - Math.floor(rawElev * TERRACE_STEPS);
  const smoothFrac = frac * frac * (3 - 2 * frac);
  const blended = stepVal + (smoothFrac * 0.25) / TERRACE_STEPS;
  return blended * TERRAIN_HS;
}

// copié de src/renderer/terrain-mesh.ts:179-182 (sommet de grille = centre de tuile)
function vertexY(map: GeneratedMap, x: number, y: number, terrace: boolean): number {
  const t = map.tiles[Math.max(0, Math.min(map.height - 1, y))][Math.max(0, Math.min(map.width - 1, x))];
  if (t.isWater && !t.isShallowWater) return meshElevation(MAP_CONFIG.WATER_LEVEL, terrace) * 0.95;
  return meshElevation(t.elevation, terrace);
}

// Surface interpolée ; triangulation copiée de src/renderer/terrain-mesh.ts:193-202 (i0,i2,i1) / (i1,i2,i3)
function surfaceY(map: GeneratedMap, fx: number, fy: number, terrace: boolean): number {
  const x = Math.min(map.width - 2, Math.max(0, Math.floor(fx)));
  const y = Math.min(map.height - 2, Math.max(0, Math.floor(fy)));
  const u = fx - x, v = fy - y;
  const h0 = vertexY(map, x, y, terrace), h1 = vertexY(map, x + 1, y, terrace);
  const h2 = vertexY(map, x, y + 1, terrace), h3 = vertexY(map, x + 1, y + 1, terrace);
  if (u + v <= 1) return h0 + (h1 - h0) * u + (h2 - h0) * v;
  return h3 + (h2 - h3) * (1 - u) + (h1 - h3) * (1 - v);
}

// Demi-hauteur du gabarit : les meshes Babylon (Cylinder/Box/Polyhedron) ont leur pivot au CENTRE.
// copié de src/renderer/props-mesh.ts:67-152 et :167-205 (échelles déterministes par tuile).
// BOULDER / ORE : polyèdre type 1 (octaèdre) — demi-hauteur ≈ size, APPROXIMATION.
function propHalfHeight(p: PropType, x: number, y: number): number {
  switch (p) {
    case 'TREE_DECIDUOUS': return 0.3 * (0.8 + ((x * 7 + y * 13) % 5) * 0.1);
    case 'TREE_AUTUMN': return 0.3 * (0.85 + ((x * 3 + y * 11) % 4) * 0.1);
    case 'TREE_PINE': return 0.25 * (0.75 + ((x * 5 + y * 17) % 6) * 0.1);
    case 'BOULDER': return 0.35 * 0.8 * (0.7 + ((x * 9 + y * 23) % 5) * 0.15);
    case 'RUIN_COLUMN': return 0.5;
    case 'BARREL': return 0.25;
    case 'CRATE': return 0.21;
    case 'TREASURE_CHEST': return 0.2;
    case 'RUNIC_ALTAR': return 0.25;
    case 'MONSTER_TOTEM': return 0.6;
    case 'MONSTER_BARRICADE': return 0.3;
    case 'ORE_VEIN_IRON': case 'ORE_VEIN_GOLD': return 0.38;
    case 'CAMP_FIRE_SITE': return 0.15;
    default: return 0;
  }
}

// ---------------------------------------------------------------- Utilitaires stats
function q(sorted: number[], p: number): number { return sorted.length ? sorted[Math.floor(p * (sorted.length - 1))] : NaN; }
function st(arr: number[]) {
  const s = [...arr].sort((a, b) => a - b);
  const mean = s.reduce((a, b) => a + b, 0) / (s.length || 1);
  return { n: s.length, mean, min: s[0] ?? NaN, p5: q(s, 0.05), p95: q(s, 0.95), max: s[s.length - 1] ?? NaN };
}
const f = (v: number, d = 3) => (Number.isFinite(v) ? v.toFixed(d) : '—');
const pc = (a: number, b: number) => (b ? `${((100 * a) / b).toFixed(1)} %` : '—');
function table(head: string[], rows: (string | number)[][]): string {
  return [`| ${head.join(' | ')} |`, `|${head.map(() => '---').join('|')}|`, ...rows.map(r => `| ${r.join(' | ')} |`)].join('\n');
}
const out: string[] = [];
const say = (s = '') => out.push(s);

// ---------------------------------------------------------------- Génération
const maps: GeneratedMap[] = [];
let terraceIdentical = 0;
for (const seed of SEEDS) {
  const m = MapGenerator.generate({ seed });
  const mt = MapGenerator.generate({ seed, terraceMode: true });
  const strip = (g: GeneratedMap) => JSON.stringify({ ...g, generationDurationMs: 0 });
  if (strip(m) === strip(mt)) terraceIdentical++;
  maps.push(m);
}
const tGen = performance.now() - T0;

const isSolid = (p: PropType | null) => NavigationAnalyzer.isSolidObstacle(p);
const RENDERED = (p: PropType | null): p is PropType => !!p && p !== 'FLOWER_CLUSTER' && p !== 'REEDS';

say('# Sonde jointures — ligne de base');
say();
say(`Graines s0…s199. \`terraceMode: true\` passé au générateur : carte strictement identique (hors durée) pour **${terraceIdentical}/200** graines — l'option n'est lue que par le renderer, donc le « mode terrasses » n'influe que sur R1 (et R2 via \`stepLevel\`).`);
say();

// ================================================================ R1
type Gap = { gaps: number[]; float: number; buried: number; mapsHit: Set<string>; worst: { g: number; where: string } };
const newGap = (): Gap => ({ gaps: [], float: 0, buried: 0, mapsHit: new Set(), worst: { g: 0, where: '' } });
function addGap(acc: Gap, g: number, seed: string, where: string) {
  acc.gaps.push(g);
  if (g > 0.05) acc.float++;
  if (g < -0.05) acc.buried++;
  if (Math.abs(g) > 0.05) acc.mapsHit.add(seed);
  if (Math.abs(g) > Math.abs(acc.worst.g)) acc.worst = { g, where: `${seed} ${where}` };
}
const R1: Record<string, Gap> = {};
const gapOf = (k: string) => (R1[k] ??= newGap());

for (const m of maps) {
  for (const terrace of [false, true]) {
    const mode = terrace ? 'terrasses' : 'organique';
    for (let y = 0; y < m.height; y++) for (let x = 0; x < m.width; x++) {
      const p = m.tiles[y][x].prop;
      if (!RENDERED(p)) continue;
      // copié de src/renderer/props-mesh.ts:163 (posY = elevation * heightScale, pivot au centre du mesh)
      const pivot = m.tiles[y][x].elevation * PROPS_HS;
      const surf = vertexY(m, x, y, terrace);
      addGap(gapOf(`${mode}|props — pivot`), pivot - surf, m.seed, `(${x},${y}) ${p}`);
      addGap(gapOf(`${mode}|props — base du mesh (≈)`), pivot - propHalfHeight(p, x, y) - surf, m.seed, `(${x},${y}) ${p}`);
    }
    // Objectif : disque CAMP_FIRE_SITE (props-mesh.ts:205, h 0.3, Ø1.8) au centre de l'empreinte 3x3
    const o = m.objective;
    const cx = o.x + 1, cy = o.y + 1;
    const diskBottom = m.tiles[cy][cx].elevation * PROPS_HS - 0.15;
    let worstDisk = 0, worstPlate = 0;
    for (let k = 0; k < 9; k++) {
      // Disque : centre + 8 points à r=0,9
      const ang = (k * Math.PI) / 4;
      const px = k === 8 ? cx : cx + 0.9 * Math.cos(ang), py = k === 8 ? cy : cy + 0.9 * Math.sin(ang);
      const gd = diskBottom - surfaceY(m, px, py, terrace);
      if (Math.abs(gd) > Math.abs(worstDisk)) worstDisk = gd;
      // Plateau 3x3 (empreinte du chantier) au niveau du disque
      const gp = diskBottom - vertexY(m, o.x + (k % 3), o.y + Math.floor(k / 3), terrace);
      if (Math.abs(gp) > Math.abs(worstPlate)) worstPlate = gp;
    }
    addGap(gapOf(`${mode}|objectif — disque Ø1,8 (pire point)`), worstDisk, m.seed, `obj (${o.x},${o.y})`);
    addGap(gapOf(`${mode}|objectif — plateau 3x3 (pire sommet)`), worstPlate, m.seed, `obj (${o.x},${o.y})`);
    // Pion héros : copié de src/renderer/props-mesh.ts:252-303 (moyenne 4 tuiles * 3.5 + 0.12, cylindre h 0.25 centré)
    const { x: hx, y: hy } = m.heroSpawn;
    const avg = (m.tiles[hy][hx].elevation + m.tiles[hy][hx + 1].elevation + m.tiles[hy + 1][hx].elevation + m.tiles[hy + 1][hx + 1].elevation) / 4;
    const pawnBottom = avg * PAWN_HS + 0.12 - 0.125;
    let wp = 0;
    for (const [px, py] of [[hx, hy], [hx + 1, hy], [hx, hy + 1], [hx + 1, hy + 1], [hx + 0.5, hy + 0.5]]) {
      const g = pawnBottom - surfaceY(m, px, py, terrace);
      if (Math.abs(g) > Math.abs(wp)) wp = g;
    }
    addGap(gapOf(`${mode}|pion héros au spawn (pire point)`), wp, m.seed, `spawn (${hx},${hy})`);
  }
}

// ================================================================ O3 (exécutée ici car R1 mesure aussi les bâtiments posés)
type O3Row = { seed: string; camp: string; palisades: number; side: string; issues: string[]; overlapObj: boolean; onFire: boolean; reachBefore: boolean; reachAfter: boolean; nonSolidUnder: number };
const o3: O3Row[] = [];
for (const seed of SEEDS.slice(0, 50)) {
  const m = MapGenerator.generate({ seed });
  const o = m.objective;
  const approaches = ReachabilityGuard.objectiveApproaches(o, 2, m.width, m.height);
  const clr = () => m.tiles.map(r => r.map(t => t.clearance));
  const reachBefore = ReachabilityGuard.isReachable(clr(), m.heroSpawn, approaches);
  const occupied = new Set<string>();
  const issues: string[] = [];
  const check = (label: string) => {
    const walk = m.tiles.map(r => r.map(t => t.walkable));
    const viaCurrent = NavigationAnalyzer.computeClearanceField(walk);
    // Recalcul complet depuis les drapeaux de tuile + occupation des bâtiments (tenue par la sonde)
    const fullWalk = m.tiles.map(r => r.map((t: TileData) =>
      !t.isCliff && t.fluid !== 'LAVA' && !(t.isWater && !t.isShallowWater) && !isSolid(t.prop) && !occupied.has(`${t.x},${t.y}`)));
    const viaFull = NavigationAnalyzer.computeClearanceField(fullWalk);
    let dClr = 0, dWalk = 0, dFull = 0, dBuild = 0;
    for (let y = 0; y < m.height; y++) for (let x = 0; x < m.width; x++) {
      const t = m.tiles[y][x];
      if (t.clearance !== viaCurrent[y][x]) dClr++;
      if (t.walkable !== fullWalk[y][x]) dWalk++;
      if (t.clearance !== viaFull[y][x]) dFull++;
      if (occupied.has(`${x},${y}`) && t.buildable) dBuild++;
    }
    if (dClr) issues.push(`${label}: ${dClr} clearance ≠ recalcul(walkable courant)`);
    if (dWalk) issues.push(`${label}: ${dWalk} walkable ≠ recalcul complet`);
    if (dFull) issues.push(`${label}: ${dFull} clearance ≠ recalcul complet`);
    if (dBuild) issues.push(`${label}: ${dBuild} tuiles occupées encore buildable`);
  };
  check('carte générée');
  // Ancrage CAMP valide le plus proche du centre de l'objectif
  const cands: [number, number, number][] = [];
  for (let y = 0; y < m.height; y++) for (let x = 0; x < m.width; x++) cands.push([Math.hypot(x + 1 - (o.x + 1), y + 1 - (o.y + 1)), x, y]);
  cands.sort((a, b) => a[0] - b[0] || a[2] - b[2] || a[1] - b[1]);
  const c = cands.find(([, x, y]) => BuildingSystem.canBuild('STRUCTURE_CAMP', x, y, m).valid);
  if (!c) { o3.push({ seed, camp: 'aucun ancrage', palisades: 0, side: '—', issues, overlapObj: false, onFire: false, reachBefore, reachAfter: reachBefore, nonSolidUnder: 0 }); continue; }
  const [, bx, by] = c;
  // R1 bâtiment posé : copié de src/renderer/building-renderer.ts:111-117 (Y = élévation de la tuile ORIGINE * HEIGHT_SCALE, base des tentes à 0)
  // et fantôme : building-renderer.ts:73-83 (moyenne * HEIGHT_SCALE + 0.15, boîte h 0.6 centrée -> base = moy*HEIGHT_SCALE - 0.15)
  let sum = 0;
  for (let dy = 0; dy < 3; dy++) for (let dx = 0; dx < 3; dx++) sum += m.tiles[by + dy][bx + dx].elevation;
  for (const terrace of [false, true]) {
    const mode = terrace ? 'terrasses' : 'organique';
    let wb = 0, wg = 0;
    for (let k = 0; k < 9; k++) {
      const s = vertexY(m, bx + (k % 3), by + Math.floor(k / 3), terrace);
      const gb = m.tiles[by][bx].elevation * BUILDING_HS - s;
      const gg = (sum / 9) * BUILDING_HS - 0.15 - s;
      if (Math.abs(gb) > Math.abs(wb)) wb = gb;
      if (Math.abs(gg) > Math.abs(wg)) wg = gg;
    }
    addGap(gapOf(`${mode}|STRUCTURE_CAMP posé, O3 (pire sommet 3x3)`), wb, seed, `camp (${bx},${by})`);
    addGap(gapOf(`${mode}|fantôme de pose CAMP, O3 (pire sommet 3x3)`), wg, seed, `camp (${bx},${by})`);
  }
  let nonSolidUnder = 0, onFire = false;
  for (let dy = 0; dy < 3; dy++) for (let dx = 0; dx < 3; dx++) {
    const p = m.tiles[by + dy][bx + dx].prop;
    if (p === 'CAMP_FIRE_SITE') onFire = true;
    else if (p) nonSolidUnder++;
  }
  const overlapObj = bx < o.x + 3 && bx + 3 > o.x && by < o.y + 3 && by + 3 > o.y;
  BuildingSystem.placeBuilding('STRUCTURE_CAMP', bx, by, m);
  for (let dy = 0; dy < 3; dy++) for (let dx = 0; dx < 3; dx++) occupied.add(`${bx + dx},${by + dy}`);
  check('après CAMP');
  // Ligne de 4 palissades adjacentes : E, O, S, N (premier côté entièrement valide, sinon le meilleur)
  const sides: Record<string, [number, number][]> = {
    E: [0, 1, 2, 3].map(i => [bx + 3, by + i]), O: [0, 1, 2, 3].map(i => [bx - 1, by + i]),
    S: [0, 1, 2, 3].map(i => [bx + i, by + 3]), N: [0, 1, 2, 3].map(i => [bx + i, by - 1])
  };
  let best = 'E', bestN = -1;
  for (const [k, pts] of Object.entries(sides)) {
    const n = pts.filter(([x, y]) => BuildingSystem.canBuild('STRUCTURE_PALISADE', x, y, m).valid).length;
    if (n > bestN) { best = k; bestN = n; }
    if (n === 4) break;
  }
  let placed = 0;
  for (const [x, y] of sides[best]) {
    if (BuildingSystem.placeBuilding('STRUCTURE_PALISADE', x, y, m)) { placed++; occupied.add(`${x},${y}`); check(`après palissade ${placed}`); }
  }
  for (const [x, y] of sides[best]) if (occupied.has(`${x},${y}`)) {
    for (const terrace of [false, true]) {
      // copié de building-renderer.ts:117+188 (pieux posés à elevation*HEIGHT_SCALE, base des pieux à 0)
      addGap(gapOf(`${terrace ? 'terrasses' : 'organique'}|STRUCTURE_PALISADE posée, O3`), m.tiles[y][x].elevation * BUILDING_HS - vertexY(m, x, y, terrace), seed, `pal (${x},${y})`);
    }
  }
  const reachAfter = ReachabilityGuard.isReachable(clr(), m.heroSpawn, approaches);
  o3.push({ seed, camp: `(${bx},${by}) d=${c[0].toFixed(1)}`, palisades: placed, side: best, issues, overlapObj, onFire, reachBefore, reachAfter, nonSolidUnder });
}

say('## R — Jointures avec le relief');
say();
say('### R1. Écart vertical renderer `Y_objet − Y_surface_terrain` (unités monde)');
say();
say(`Formules recopiées : terrain \`elev×${TERRAIN_HS}\` (terrasses : paliers lissés, ${TERRACE_STEPS} paliers = valeur de main.ts ; eau profonde = \`niveau_eau×0,95\`), props \`elev×${PROPS_HS}\` (heightScale par défaut, non transmis par diorama-scene), pion \`moy4×${PAWN_HS}+0,12\`, bâtiment \`elev(origine)×${BUILDING_HS}\`. « pivot » = position du mesh (centre géométrique pour Babylon) ; « base » = pivot − demi-hauteur du gabarit (approx. pour rochers/filons). Flottant > +0,05, enterré < −0,05. « % cartes » = cartes avec ≥ 1 cas hors tolérance.`);
say();
{
  const rows: (string | number)[][] = [];
  for (const [k, g] of Object.entries(R1).sort()) {
    const [mode, label] = k.split('|');
    const s = st(g.gaps);
    const nMaps = label.includes('O3') ? 50 : 200;
    rows.push([mode, label, s.n, f(s.mean), f(s.min), f(s.p5), f(s.p95), f(s.max), pc(g.float, s.n), pc(g.buried, s.n), pc(g.mapsHit.size, nMaps), `${f(g.worst.g)} @ ${g.worst.where}`]);
  }
  say(table(['mode', 'objet', 'n', 'moy', 'min', 'p5', 'p95', 'max', '% flottants', '% enterrés', '% cartes', 'pire cas'], rows));
}
say();

// ================================================================ R2
const FOOTPRINTS: [number, number][] = [[1, 1], [2, 2], [3, 3], [2, 4], [4, 4], [5, 5], [6, 4]];
say('### R2. Relief sous empreinte, par salle (`map.rooms`)');
say();
say('Ancrage = empreinte entièrement dans la salle, `walkable` et sèche (`fluid = NONE`). Dénivelé interne = `max(elev) − min(elev)`. Colonne « props dégagés » : même calcul en ignorant les props solides (ce que pourrait faire un générateur d\'architecture). Terrasses : `stepLevel = floor(elev×8)` du générateur, qui coïncide avec les paliers renderer à 8 pas.');
say();
{
  const rows: (string | number)[][] = [];
  for (const [w, h] of FOOTPRINTS) {
    let rooms = 0, withAnchor = 0, le05 = 0, le08 = 0, le15 = 0, le08free = 0, anchors = 0, multiStep = 0, roomsSingleStep = 0;
    const deltas: number[] = [], bestDelta: number[] = [];
    for (const m of maps) for (const room of m.rooms) {
      rooms++;
      let best = Infinity, bestFree = Infinity, hasSingle = false, n = 0;
      for (let y = 0; y + h <= m.height; y++) for (let x = 0; x + w <= m.width; x++) {
        let ok = true, okFree = true, mn = Infinity, mx = -Infinity, smin = 99, smax = -1;
        for (let dy = 0; dy < h && okFree; dy++) for (let dx = 0; dx < w; dx++) {
          const t = m.tiles[y + dy][x + dx];
          if (t.roomId !== room.id || t.fluid !== 'NONE' || t.isCliff) { okFree = false; ok = false; break; }
          if (!t.walkable) ok = false;
          mn = Math.min(mn, t.elevation); mx = Math.max(mx, t.elevation);
          smin = Math.min(smin, t.stepLevel); smax = Math.max(smax, t.stepLevel);
        }
        if (!okFree) continue;
        bestFree = Math.min(bestFree, mx - mn);
        if (!ok) continue;
        n++; anchors++; deltas.push(mx - mn);
        best = Math.min(best, mx - mn);
        if (smax > smin) multiStep++; else hasSingle = true;
      }
      if (n > 0) { withAnchor++; bestDelta.push(best); }
      if (best <= 0.05) le05++;
      if (best <= 0.08) le08++;
      if (best <= 0.15) le15++;
      if (bestFree <= 0.08) le08free++;
      if (hasSingle) roomsSingleStep++;
    }
    const sd = st(deltas), sb = st(bestDelta);
    rows.push([`${w}x${h}`, f(anchors / rooms, 1), pc(withAnchor, rooms), pc(le05, rooms), pc(le08, rooms), pc(le15, rooms), pc(le08free, rooms),
      `${f(sd.mean)} / ${f(sd.p95)} / ${f(sd.max)}`, `${f(sb.mean)} / ${f(sb.p95)} / ${f(sb.max)}`, pc(multiStep, anchors), pc(roomsSingleStep, rooms)]);
  }
  say(table(['empreinte', 'ancrages/salle', '% salles ≥1 ancrage', '≤0,05', '≤0,08', '≤0,15', '≤0,08 props dégagés', 'dénivelé ancrages moy/p95/max', 'meilleur ancrage/salle moy/p95/max', 'terrasses : % ancrages ≥2 stepLevel', 'terrasses : % salles ≥1 ancrage mono-palier'], rows));
  say();
  say(`(${maps.reduce((a, m) => a + m.rooms.length, 0)} salles au total sur 200 cartes ; seuils CAMP du BuildingSystem = 0,09, AIRSHIP = 0,08.)`);
}
say();

// ================================================================ R3
say('### R3. Mauvais support actuel des props');
say();
{
  const byType: Record<string, { n: number; cliff: number; fluid: number; slope: number; any: number; maps: Set<string> }> = {};
  const tot = { n: 0, cliff: 0, fluid: 0, slope: 0, any: 0, maps: new Set<string>() };
  for (const m of maps) for (const row of m.tiles) for (const t of row) {
    if (!t.prop) continue;
    const b = (byType[t.prop] ??= { n: 0, cliff: 0, fluid: 0, slope: 0, any: 0, maps: new Set() });
    const cl = t.isCliff, fl = t.fluid !== 'NONE', sl = t.slope > 0.12;
    for (const acc of [b, tot]) {
      acc.n++; if (cl) acc.cliff++; if (fl) acc.fluid++; if (sl) acc.slope++;
      if (cl || fl || sl) { acc.any++; acc.maps.add(m.seed); }
    }
  }
  const rows = Object.entries(byType).sort((a, b) => b[1].n - a[1].n).map(([k, b]) =>
    [k, b.n, pc(b.cliff, b.n), pc(b.fluid, b.n), pc(b.slope, b.n), pc(b.any, b.n), pc(b.maps.size, 200)]);
  rows.push(['**TOTAL**', tot.n, pc(tot.cliff, tot.n), pc(tot.fluid, tot.n), pc(tot.slope, tot.n), pc(tot.any, tot.n), pc(tot.maps.size, 200)]);
  say(table(['prop', 'n', 'sur falaise', 'dans eau/lave', 'slope > 0,12', 'au moins un', '% cartes'], rows));
  say();
  say('NB : REEDS dans l\'eau peu profonde est voulu par le générateur ; `isCliff` est remis à faux sur les rampes taillées (11b) alors que `slope` y reste élevé.');
}
say();

// ================================================================ O1
const POI_PROPS: PropType[] = ['TREASURE_CHEST', 'RUNIC_ALTAR', 'MONSTER_BARRICADE', 'MONSTER_TOTEM', 'BARREL', 'CRATE', 'CAMP_FIRE_SITE', 'RUIN_COLUMN'];
// Attendu d'après src/core/generator/props.ts:34-63 et map-generator.ts:166
const EXPECTED_POI: Record<string, RoomPOIType[]> = {
  TREASURE_CHEST: ['ROOM_TREASURE_VAULT'], RUNIC_ALTAR: ['ROOM_ANCIENT_SANCTUARY'],
  MONSTER_BARRICADE: ['ROOM_MONSTER_LAIR'], MONSTER_TOTEM: ['ROOM_MONSTER_LAIR'],
  BARREL: ['ROOM_TREASURE_VAULT', 'ROOM_MONSTER_LAIR'], CRATE: ['ROOM_TREASURE_VAULT'],
  CAMP_FIRE_SITE: ['ROOM_WORKSHOP_CAMP'], RUIN_COLUMN: ['ROOM_TREASURE_VAULT', 'ROOM_ANCIENT_SANCTUARY']
};
say('## O — Jointures entre objets');
say();
say('### O1. Chevauchements');
say();
{
  const objProps: Record<string, number> = {}; let objMaps = 0, objSolidMaps = 0, objTotal = 0;
  const spProps: Record<string, number> = {}; let spMaps = 0, spTotal = 0;
  for (const m of maps) {
    const o = m.objective; let any = false, solid = false;
    for (let dy = 0; dy < 3; dy++) for (let dx = 0; dx < 3; dx++) {
      const p = m.tiles[o.y + dy][o.x + dx].prop;
      if (!p || (dx === 1 && dy === 1 && p === 'CAMP_FIRE_SITE')) continue;
      objProps[p] = (objProps[p] ?? 0) + 1; objTotal++; any = true; if (isSolid(p)) solid = true;
    }
    if (any) objMaps++; if (solid) objSolidMaps++;
    const { x: hx, y: hy } = m.heroSpawn; let anyS = false;
    for (let dy = 0; dy < 2; dy++) for (let dx = 0; dx < 2; dx++) {
      const p = m.tiles[hy + dy][hx + dx].prop;
      if (!p) continue; spProps[p] = (spProps[p] ?? 0) + 1; spTotal++; anyS = true;
    }
    if (anyS) spMaps++;
  }
  const fmt = (r: Record<string, number>) => Object.entries(r).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k}×${v}`).join(', ') || '—';
  say(table(['empreinte', 'props (total)', '% cartes', 'dont solides (% cartes)', 'détail'], [
    ['objectif 3x3 (hors feu central)', objTotal, pc(objMaps, 200), pc(objSolidMaps, 200), fmt(objProps)],
    ['spawn héros 2x2', spTotal, pc(spMaps, 200), '—', fmt(spProps)]
  ]));
  say();
  const rows: (string | number)[][] = [];
  for (const p of POI_PROPS) {
    let n = 0, outside = 0, wrong = 0; const mapsOut = new Set<string>(), mapsWrong = new Set<string>();
    for (const m of maps) for (const row of m.tiles) for (const t of row) {
      if (t.prop !== p) continue; n++;
      if (t.roomId === undefined) { outside++; mapsOut.add(m.seed); continue; }
      const room = m.rooms.find(r => r.id === t.roomId)!;
      if (!EXPECTED_POI[p].includes(room.poi)) { wrong++; mapsWrong.add(m.seed); }
    }
    rows.push([p, n, `${outside} (${pc(outside, n)})`, pc(mapsOut.size, 200), `${wrong} (${pc(wrong, n)})`, pc(mapsWrong.size, 200), EXPECTED_POI[p].join(', ')]);
  }
  say(table(['prop POI', 'n', 'hors salle', '% cartes', 'salle non conforme', '% cartes', 'salle(s) attendue(s)'], rows));
  say();
  say('NB : BARREL, CRATE et RUIN_COLUMN sont AUSSI semés au hasard hors salles par `props.ts` (étape 2) : leurs « hors salle / non conforme » mesurent ce bruit, pas un bug.');
}
say();

// ================================================================ O2
say('### O2. Cohérence d\'aménagement');
say();
{
  // Props thématiques attendus (props.ts:34-63) : présents ou écrasés ?
  const themed: Record<string, [number, number, PropType][]> = {
    ROOM_TREASURE_VAULT: [[0, 0, 'TREASURE_CHEST'], [-1, 0, 'BARREL'], [1, 0, 'CRATE'], [0, -1, 'RUIN_COLUMN'], [0, 1, 'RUIN_COLUMN']],
    ROOM_MONSTER_LAIR: [[0, 0, 'MONSTER_TOTEM'], [-2, 0, 'MONSTER_BARRICADE'], [2, 0, 'MONSTER_BARRICADE'], [-1, -1, 'BARREL']],
    ROOM_ANCIENT_SANCTUARY: [[0, 0, 'RUNIC_ALTAR'], [-2, 0, 'RUIN_COLUMN'], [2, 0, 'RUIN_COLUMN'], [0, -2, 'RUIN_COLUMN'], [0, 2, 'RUIN_COLUMN']],
    ROOM_CATACLYSM_EPICENTER: [[-1, 0, 'ORE_VEIN_IRON'], [1, 0, 'ORE_VEIN_GOLD']],
    ROOM_AMBUSH_GLADE: [[-1, 0, 'ORE_VEIN_IRON'], [1, 0, 'ORE_VEIN_GOLD']]
  };
  const per: Record<string, { rooms: number; poi: number; disp: number[]; exp: number; missing: number; area: number; flat: number }> = {};
  for (const m of maps) for (const room of m.rooms) {
    const b = (per[room.poi] ??= { rooms: 0, poi: 0, disp: [], exp: 0, missing: 0, area: 0, flat: 0 });
    b.rooms++;
    for (const row of m.tiles) for (const t of row) {
      if (t.roomId !== room.id) continue;
      b.area++;
      if (t.prop && POI_PROPS.includes(t.prop)) {
        b.poi++;
        b.disp.push(Math.hypot((t.x - room.centerX) / room.radiusX, (t.y - room.centerY) / room.radiusY));
      }
    }
    for (const [dx, dy, p] of themed[room.poi] ?? []) {
      b.exp++;
      if (m.tiles[room.centerY + dy]?.[room.centerX + dx]?.prop !== p) b.missing++;
    }
  }
  say(table(['poi de salle', 'salles', 'tuiles/salle', 'props POI/salle', 'dispersion moy (dist. elliptique normalisée, 0=centre, 1=bord)', 'p95', 'props thématiques attendus', 'manquants/écrasés'],
    Object.entries(per).map(([k, b]) => { const s = st(b.disp); return [k, b.rooms, f(b.area / b.rooms, 1), f(b.poi / b.rooms, 2), f(s.mean, 2), f(s.p95, 2), b.exp, `${b.missing} (${pc(b.missing, b.exp)})`]; })));
  say();
  // Amas de props solides (4-voisinage)
  const clusterStats = (pred: (p: PropType | null) => boolean) => {
    let total = 0, isolated = 0; const sizes: number[] = [];
    for (const m of maps) {
      const seen = new Set<number>();
      for (let y = 0; y < m.height; y++) for (let x = 0; x < m.width; x++) {
        if (!pred(m.tiles[y][x].prop) || seen.has(y * m.width + x)) continue;
        let size = 0; const stack = [[x, y]]; seen.add(y * m.width + x);
        while (stack.length) {
          const [cx, cy] = stack.pop()!; size++;
          for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
            const nx = cx + dx, ny = cy + dy;
            if (nx < 0 || ny < 0 || nx >= m.width || ny >= m.height) continue;
            const k = ny * m.width + nx;
            if (seen.has(k) || !pred(m.tiles[ny][nx].prop)) continue;
            seen.add(k); stack.push([nx, ny]);
          }
        }
        total += size; sizes.push(size); if (size === 1) isolated++;
      }
    }
    const s = st(sizes);
    return [f(total / 200, 1), pc(isolated, total), f(s.mean, 2), s.p95, s.max];
  };
  const TREES = new Set<PropType | null>(['TREE_DECIDUOUS', 'TREE_PINE', 'TREE_AUTUMN']);
  say(table(['famille (4-voisinage)', 'props/carte', '% isolés (amas de 1)', 'taille moy. amas', 'p95', 'max'], [
    ['tous props solides', ...clusterStats(isSolid)],
    ['arbres', ...clusterStats(p => TREES.has(p))],
    ['solides non-arbres', ...clusterStats(p => isSolid(p) && !TREES.has(p))]
  ]));
  say();
  // Barricades
  let segs = 0, tiles = 0, plugs = 0, inRoom = 0, inLair = 0; const lens: number[] = [];
  for (const m of maps) {
    const seen = new Set<number>();
    const blocked = (x: number, y: number) => x < 0 || y < 0 || x >= m.width || y >= m.height || !m.tiles[y][x].walkable;
    const open = (x: number, y: number) => !blocked(x, y);
    for (let y = 0; y < m.height; y++) for (let x = 0; x < m.width; x++) {
      if (m.tiles[y][x].prop !== 'MONSTER_BARRICADE' || seen.has(y * m.width + x)) continue;
      const comp: [number, number][] = []; const stack = [[x, y]]; seen.add(y * m.width + x);
      while (stack.length) {
        const [cx, cy] = stack.pop()!; comp.push([cx, cy]);
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const nx = cx + dx, ny = cy + dy;
          if (nx < 0 || ny < 0 || nx >= m.width || ny >= m.height) continue;
          if (seen.has(ny * m.width + nx) || m.tiles[ny][nx].prop !== 'MONSTER_BARRICADE') continue;
          seen.add(ny * m.width + nx); stack.push([nx, ny]);
        }
      }
      segs++; tiles += comp.length; lens.push(comp.length);
      const xs = comp.map(c => c[0]), ys = comp.map(c => c[1]);
      const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
      // « Ferme un passage » : extrémités du segment appuyées sur de l'infranchissable ET côtés perpendiculaires ouverts
      const horiz = y0 === y1 && blocked(x0 - 1, y0) && blocked(x1 + 1, y0) && comp.every(([cx, cy]) => open(cx, cy - 1) && open(cx, cy + 1));
      const vert = x0 === x1 && blocked(x0, y0 - 1) && blocked(x0, y1 + 1) && comp.every(([cx, cy]) => open(cx - 1, cy) && open(cx + 1, cy));
      if (horiz || vert) plugs++;
      const rid = m.tiles[y][x].roomId;
      if (rid !== undefined) { inRoom++; if (m.rooms.find(r => r.id === rid)!.poi === 'ROOM_MONSTER_LAIR') inLair++; }
    }
  }
  const sl = st(lens);
  say(table(['barricades', 'valeur'], [
    ['tuiles / carte', f(tiles / 200, 2)],
    ['segments (4-voisinage) / carte', f(segs / 200, 2)],
    ['longueur moy. / p95 / max des segments', `${f(sl.mean, 2)} / ${sl.p95} / ${sl.max}`],
    ['% segments qui ferment un passage (bouts sur infranchissable, côtés ouverts)', pc(plugs, segs)],
    ['% segments dans une salle / dans la tanière', `${pc(inRoom, segs)} / ${pc(inLair, segs)}`]
  ]));
  say();
  say('Placement d\'origine (props.ts:46-51) : 2 tuiles isolées à `centre ± 2` en x, indépendamment du relief et des accès.');
}
say();

// ================================================================ O3
say('### O3. Bâtiments joueurs (50 graines, `BuildingSystem.placeBuilding`)');
say();
{
  const camps = o3.filter(r => r.camp !== 'aucun ancrage');
  const full = o3.filter(r => r.palisades === 4).length;
  const withIssues = o3.filter(r => r.issues.length);
  say(table(['mesure', 'valeur'], [
    ['cartes avec un ancrage CAMP valide', `${camps.length}/50`],
    ['CAMP chevauchant l\'empreinte 3x3 de l\'objectif', `${camps.filter(r => r.overlapObj).length}/${camps.length}`],
    ['CAMP posé SUR le feu de camp objectif (CAMP_FIRE_SITE)', `${camps.filter(r => r.onFire).length}/${camps.length}`],
    ['CAMP posé sur des props non solides (fleurs, roseaux…) — tuiles', `${camps.reduce((a, r) => a + r.nonSolidUnder, 0)} sur ${camps.filter(r => r.nonSolidUnder).length} cartes`],
    ['lignes de 4 palissades complètes', `${full}/${camps.length}`],
    ['palissades posées (total)', `${o3.reduce((a, r) => a + r.palisades, 0)}`],
    ['côtés retenus E/O/S/N', ['E', 'O', 'S', 'N'].map(s => camps.filter(r => r.side === s).length).join(' / ')],
    ['spawn→objectif atteignable avant / après pose', `${o3.filter(r => r.reachBefore).length} / ${o3.filter(r => r.reachAfter).length}`],
    ['cartes avec incohérence clearance/walkable/buildable', `${withIssues.length}/50`]
  ]));
  say();
  if (withIssues.length) {
    say(table(['graine', 'camp', 'incohérences'], withIssues.slice(0, 15).map(r => [r.seed, r.camp, r.issues.join(' ; ')])));
    if (withIssues.length > 15) say(`… ${withIssues.length - 15} autres cartes.`);
  } else {
    say('Aucune incohérence : clearance mutée = recalcul depuis `walkable` courant = recalcul complet (drapeaux de tuile + occupation des bâtiments).');
  }
  const cut = o3.filter(r => r.reachBefore && !r.reachAfter);
  if (cut.length) { say(); say(`Pose ayant coupé l'accès spawn→objectif : ${cut.map(r => `${r.seed} ${r.camp}`).join(', ')}.`); }
}
say();
say(`_Durée : génération ${(tGen / 1000).toFixed(1)} s, total ${((performance.now() - T0) / 1000).toFixed(1)} s._`);

console.log(out.join('\n'));
process.exit(0);
