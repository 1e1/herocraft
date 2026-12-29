/**
 * HERO CRAFT — Workbench & Visual Testbed
 * Interface interactive Lil-GUI : Topologie fonctionnelle HeroQuest, Salles & POIs,
 * Couloirs variés, Multi-Fluides (Eau & Lave), Construction dynamique et Pathfinding 2x2.
 */
import GUI from 'lil-gui';
import { MapGenerator } from './core/generator/map-generator';
import { AStarPathfinder } from './core/navigation/pathfinding';
import { BuildingSystem } from './core/construction/building-system';
import { WorldGraph } from './core/generator/world-graph';
import { DioramaScene } from './renderer/diorama-scene';
import { DisplayMode } from './renderer/terrain-mesh';
import { DEBUG_FREE_CAMERA_DEFAULT } from './renderer/camera';
import { DEFAULT_SURFACE_OPTIONS, DEFAULT_TERRACE_STEPS, SurfaceOptions, surfaceY } from './core/terrain/surface';
import { BiomeType, CataclysmType, GeneratedMap, StructureType } from './core/types';
import { BOARD_PRESETS, DEFAULT_BOARD } from './core/generator/board';
import { HeroMotion } from './core/movement/hero-motion';
import { terrainOf } from './core/movement/terrain';
import { BOARD_SHADING_MODES, BoardShadingMode, DEFAULT_BOARD_SHADING } from './renderer/board/board-plugin';
import { HERO_DISPLAY_HEIGHT } from './core/movement/gait';
import { AtmosphereChoice, RainVariant, accentFromUrl, atmosphereFromUrl, rainVariantFromUrl } from './renderer/board/atmosphere-render';
import type { AccentLevel } from './core/atmosphere';

/**
 * Paramètres d'URL (tous facultatifs) :
 * - `seed` : graine de la première carte ;
 * - `relief` : `terrasses` ou `organique` (défaut, [SPEC-RND-004]) ;
 * - `toon` : [SPEC-RND-005] rendu du plateau. Absent : le rendu par défaut (`DEFAULT_BOARD_SHADING`, `5` ou
 *   `toon-eau` : toon à 3 bandes + ombres et lumière + sol net [SPEC-TEX-002] + surface de l'eau et de la lave
 *   [SPEC-WAT-003]). `0` ou `actuel` : l'ancien rendu (couleurs de sommet, éclairage de Babylon), pour comparer.
 *   États intermédiaires : `1` toon à 3 bandes, `2` toon + cartes du plateau (occlusion, ombres, lumière),
 *   `controle` (2 + masque de chemin en couleur), `3` ou `toon-sol` (2 + sol net), `4` ou `toon-sol-biomes` (3,
 *   couleur du biome dominant, variante écartée) ;
 * - `atmo` : [SPEC-RND-007] atmosphère affichée (maquette A4, en attente de validation) : `midi` (défaut, rendu validé
 *   inchangé), `pluie`, `brume`, `nuit` (états de référence du cœur, bornés par le masque de lisibilité de la carte) ou
 *   `carte` (état dérivé de la carte, comportement visé par le plan) ; exploration : `aube`, `crepuscule`, `orage`, `neige` ;
 * - `accent` : [SPEC-ATM-007] niveau d'accentuation de l'atmosphère, `actuel` (défaut), `franc` ou `fort` ;
 * - `pluie` : variante de la pluie sans gouttes, `averses` (défaut) ou `voile` ;
 * - `fige=1` : [SPEC-RND-006] temps figé (captures de référence) ;
 * - `mesure=1` : chronométrage de la compilation des shaders (sondes).
 */
const urlParams = new URLSearchParams(location.search);
function shadingFromUrl(v: string | null): BoardShadingMode {
  if (v === '0') return 'actuel';
  if (v === '1') return 'toon';
  if (v === '2') return 'toon-cartes';
  if (v === '3') return 'toon-sol';
  if (v === '4') return 'toon-sol-biomes';
  if (v === '5') return 'toon-eau';
  return BOARD_SHADING_MODES.includes(v as BoardShadingMode) ? (v as BoardShadingMode) : DEFAULT_BOARD_SHADING;
}

// État global du workbench
const state = {
  seed: urlParams.get('seed') || 'zelda-heroquest-crater-42',
  chunkX: 0,
  chunkY: 0,
  cataclysmChoice: 'RANDOM',
  // [SPEC-RND-004] relief organique par défaut (décision du 22/12/2026) ; `?relief=terrasses` pour l'autre mode
  terraceMode: urlParams.get('relief') === 'terrasses' ? true : urlParams.get('relief') === 'organique' ? false : DEFAULT_SURFACE_OPTIONS.terraceMode,
  terraceSteps: DEFAULT_TERRACE_STEPS,
  biomePreset: '4_BIOMES',
  waterLevel: 0.22,
  thermalPasses: 8,
  hydraulicDrops: BOARD_PRESETS[DEFAULT_BOARD].hydraulicDroplets, // défaut du plateau (5333 sur 72×40 : 3000 × 2880 / 1620)
  roughness: 1.0,
  treeDensity: 0.12,
  displayMode: 'BOTW_DIORAMA' as DisplayMode,
  debugFreeCamera: DEBUG_FREE_CAMERA_DEFAULT,
  /** [SPEC-RND-005] Rendu du plateau : nouveau rendu par défaut (validé le 22/12/2026), l'ancien pour comparer. */
  shading: shadingFromUrl(urlParams.get('toon')),
  /** [SPEC-RND-007] Atmosphère (maquette A4) : midi clair par défaut tant que le propriétaire n'a pas validé. */
  atmosphere: atmosphereFromUrl(urlParams.get('atmo')),
  accent: accentFromUrl(urlParams.get('accent')),
  rainVariant: rainVariantFromUrl(urlParams.get('pluie')),
  // Interaction & Construction [SPEC-BLD-003]
  actionMode: 'HERO_MOVE' as 'HERO_MOVE' | 'BUILD_MODE',
  selectedStructure: 'STRUCTURE_CAMP' as StructureType,
  holdProgress: 0,
  isHolding: false,
  // Actions
  randomSeed: () => {
    state.seed = `seed-${Math.floor(Math.random() * 1000000)}`;
    guiControllers.seed.updateDisplay();
    regenerate();
  },
  // [SPEC-SYS-001] Vue de repérage (plateau entier) ↔ vue de suivi ; aussi sur la touche V.
  toggleOverview: () => {
    dioramaScene.toggleOverview();
  },
  nextChunkEast: () => {
    evacuateToNextMap('EAST');
  },
  prevChunkWest: () => {
    evacuateToNextMap('WEST');
  }
};

let currentMap: GeneratedMap;
// Remplacé par `currentMap.heroSpawn` dès la première génération (aucune taille de plateau supposée).
// [SPEC-MOV-001] Position LOGIQUE du héros : dernière ancre 2×2 entière atteinte (tenue par `heroMotion`).
let heroPos = { x: 0, y: 0 };
let isHeroMoving = false;
/** [SPEC-MOV-001] Déplacement continu du héros, avancé à chaque image (voir plus bas). */
let heroMotion: HeroMotion | null = null;

/** Mode et paliers courants : seule source transmise au terrain et aux objets. */
function surfaceOptions(): SurfaceOptions {
  return { terraceMode: state.terraceMode, terraceSteps: state.terraceSteps };
}

// Initialisation de la scène Babylon.js
const canvas = document.getElementById('renderCanvas') as HTMLCanvasElement;
// [SPEC-SYS-001] Caméra du jeu : vue de suivi à angle fixe, vue de repérage à la demande (touche V).
const dioramaScene = new DioramaScene(canvas, { followCamera: true });
// Options de l'URL, avant la première image : temps figé, rendu du plateau (maquette A1), mesure des shaders.
dioramaScene.configure({ frozenTime: urlParams.get('fige') === '1', shading: state.shading, measureShaders: urlParams.get('mesure') === '1', atmosphere: state.atmosphere, accent: state.accent, rain: state.rainVariant });

function getActiveBiomesFromPreset(preset: string): BiomeType[] {
  switch (preset) {
    case 'PLAINS_ONLY': return ['PLAINS'];
    case 'FOREST_ONLY': return ['FOREST'];
    case 'HIGHLANDS_ONLY': return ['HIGHLANDS'];
    case 'SWAMP_ONLY': return ['SWAMP'];
    case 'PLAINS_HIGHLANDS': return ['PLAINS', 'HIGHLANDS'];
    case 'FOREST_SWAMP': return ['FOREST', 'SWAMP'];
    case '4_BIOMES':
    default:
      return ['PLAINS', 'FOREST', 'HIGHLANDS', 'SWAMP'];
  }
}

function getSelectedCataclysm(): CataclysmType | undefined {
  if (state.cataclysmChoice === 'RANDOM') return undefined;
  return state.cataclysmChoice as CataclysmType;
}

// Fonction de régénération complète
function regenerate(): void {
  const activeBiomes = getActiveBiomesFromPreset(state.biomePreset);

  currentMap = MapGenerator.generate({
    seed: state.seed,
    chunkX: state.chunkX,
    chunkY: state.chunkY,
    cataclysm: getSelectedCataclysm(),
    activeBiomes,
    waterLevel: state.waterLevel,
    thermalErosionPasses: state.thermalPasses,
    hydraulicDroplets: state.hydraulicDrops,
    roughness: state.roughness,
    treeDensity: state.treeDensity,
    // l'habillage mesure le dénivelé dans le mode de relief : la carte est générée pour le mode affiché
    terraceMode: state.terraceMode,
    terraceSteps: state.terraceSteps
  });

  heroPos = { ...currentMap.heroSpawn };
  state.holdProgress = 0;
  state.isHolding = false;

  // Mise à jour de la scène 3D
  dioramaScene.loadMap(currentMap, state.displayMode, surfaceOptions());
  placeHeroAt(heroPos);

  // Mise à jour HUD
  const hudGrid = document.getElementById('hud-grid');
  if (hudGrid) hudGrid.innerText = `${currentMap.width} × ${currentMap.height} (${currentMap.width * currentMap.height} cases)`;
  const hudGen = document.getElementById('hud-gen-time');
  if (hudGen) {
    const cataName = currentMap.cataclysm.type !== 'NONE' ? ` [${currentMap.cataclysm.type}]` : '';
    hudGen.innerText = `${currentMap.generationDurationMs.toFixed(1)} ms${cataName}`;
  }
}

// [SPEC-TRN-003] Évacuation continue vers la carte suivante
function evacuateToNextMap(direction: 'EAST' | 'WEST'): void {
  const oldExitY = heroPos.y;
  const oldElevations = currentMap.tiles.map(row => direction === 'EAST' ? row[currentMap.width - 1].elevation : row[0].elevation);
  const oldBiome = currentMap.tiles[Math.min(currentMap.height - 1, oldExitY)][direction === 'EAST' ? currentMap.width - 1 : 0].biome;

  if (direction === 'EAST') {
    state.chunkX += 1;
  } else {
    state.chunkX -= 1;
  }
  guiControllers.chunkX.updateDisplay();

  // Régénère la nouvelle carte
  regenerate();

  // Raccordement géologique de bordure [SPEC-TRN-002]
  const borderToStitch = direction === 'EAST' ? 'WEST' : 'EAST';
  WorldGraph.stitchBorder(
    currentMap.tiles.map(row => row.map(t => t.elevation)),
    borderToStitch,
    {
      elevations: oldElevations,
      dominantBiome: oldBiome
    }
  );

  // Transfert du héros à la bordure correspondante [SPEC-TRN-003]
  heroPos = {
    x: direction === 'EAST' ? 2 : currentMap.width - 3,
    y: Math.max(1, Math.min(currentMap.height - 2, oldExitY))
  };

  placeHeroAt(heroPos);

  const hudPath = document.getElementById('hud-path-time');
  if (hudPath) {
    hudPath.innerText = `Évacuation réussie ! Entrée en (${heroPos.x}, ${heroPos.y})`;
    hudPath.style.color = '#38bdf8';
  }
}

// Configuration de Lil-GUI
const gui = new GUI({ title: '🕹️ HERO CRAFT — Contrôles' });
gui.domElement.style.width = '330px';

// Dossier 1 : Mode d'Action & Gameplay
const fAction = gui.addFolder('1. Mode de Jeu & Construction');
fAction.add(state, 'actionMode', {
  '🧭 Déplacement Héros 2x2': 'HERO_MOVE',
  '🔨 Mode Construction & Défense': 'BUILD_MODE'
}).name('Action au Clic').onChange(() => {
  if (state.actionMode === 'HERO_MOVE') {
    dioramaScene.getBuildingRenderer().hideGhost();
  }
});

fAction.add(state, 'selectedStructure', {
  '🏕️ Campement Fortifié (3x3)': 'STRUCTURE_CAMP',
  '🛶 Cale & Pirogue Côtière (2x4)': 'STRUCTURE_PIROGUE',
  '🎈 Aéronef d\'Évasion (4x4)': 'STRUCTURE_AIRSHIP',
  '🪵 Palissade Défensive (1x1)': 'STRUCTURE_PALISADE'
}).name('Bâtiment à Poser');

fAction.add(state, 'nextChunkEast').name('🚀 Évacuation vers l\'Est');

// Dossier 2 : Graine & Continuité
const fGen = gui.addFolder('2. Graine & Monde');
const guiControllers = {
  seed: fGen.add(state, 'seed').name('Graine (Seed)').listen().onFinishChange(regenerate),
  chunkX: fGen.add(state, 'chunkX', -20, 20, 1).name('Secteur Macro X').listen().onChange(regenerate),
  chunkY: fGen.add(state, 'chunkY', -20, 20, 1).name('Secteur Macro Y').listen().onChange(regenerate)
};
fGen.add(state, 'randomSeed').name('🎲 Nouvelle Graine');

// Dossier 3 : Géologie & Cataclysmes
const fGeo = gui.addFolder('3. Géologie & Cataclysmes');
fGeo.add(state, 'cataclysmChoice', {
  '🎲 Aléatoire': 'RANDOM',
  '☄️ Cratère de Météorite': 'CRATER',
  '🌋 Cône Volcanique': 'VOLCANO',
  '⚡ Faille & Canyon (Rift)': 'RIFT',
  '🏞️ Relief Naturel (Sans)': 'NONE'
}).name('Événement Rare').onChange(regenerate);

// [SPEC-RND-004] Changer de relief régénère la carte : l'habillage (dénivelé sous les poses) dépend du mode.
fGeo.add(state, 'terraceMode').name('Terrasses Warcraft III').onChange(regenerate);
fGeo.add(state, 'terraceSteps', 4, 12, 1).name('Paliers Terrasses').onChange(regenerate);

// Dossier 4 : Biomes & Climat
const fBio = gui.addFolder('4. Biomes & Climat');
fBio.add(state, 'biomePreset', {
  'Tous les 4 Biomes': '4_BIOMES',
  '1 Biome : Plaines Zelda BotW': 'PLAINS_ONLY',
  '1 Biome : Forêt d\'Automne': 'FOREST_ONLY',
  '1 Biome : Hauts-Plateaux Warcraft': 'HIGHLANDS_ONLY',
  '1 Biome : Marais Mystique': 'SWAMP_ONLY',
  '2 Biomes : Plaines & Hauts-Plateaux': 'PLAINS_HIGHLANDS',
  '2 Biomes : Forêt & Marais': 'FOREST_SWAMP'
}).name('Sélection Biomes').onChange(regenerate);

// Dossier 5 : Érosion & Relief
const fPhys = gui.addFolder('5. Érosion & Relief');
fPhys.add(state, 'waterLevel', 0.12, 0.38, 0.01).name('Niveau de l\'eau').onChange(regenerate);
fPhys.add(state, 'thermalPasses', 0, 15, 1).name('Érosion Thermique').onChange(regenerate);
fPhys.add(state, 'hydraulicDrops', 0, 6000, 500).name('Pluie Hydraulique').onChange(regenerate);
fPhys.add(state, 'roughness', 0.5, 1.8, 0.1).name('Rugosité Relief').onChange(regenerate);
fPhys.add(state, 'treeDensity', 0.02, 0.25, 0.01).name('Densité Arbres').onChange(regenerate);

// Dossier 6 : Calques de Débogage & Rendu
const fView = gui.addFolder('6. Calques de Rendu');
fView.add(state, 'displayMode', {
  '🎨 3D Diorama Zelda BotW': 'BOTW_DIORAMA',
  '🏰 Salles & Couloirs HeroQuest': 'HEROQUEST_ROOMS',
  '🪨 Lithologie & Dureté Roches': 'LITHOLOGY',
  '🗺️ Topologie Heightmap': 'HEIGHTMAP',
  '🌿 Découpage Biomes': 'BIOMES',
  '⛰️ Pentes & Falaises': 'SLOPES',
  '🚶 NavGrid Franchissable': 'WALKABLE',
  '🛡️ Clearance 2x2 Héros': 'CLEARANCE'
}).name('Mode de Vue').onChange(() => {
  dioramaScene.loadMap(currentMap, state.displayMode, surfaceOptions());
});
fView.add(state, 'toggleOverview').name('🗺️ Vue de repérage ↔ suivi (V)');
fView.add(state, 'shading', {
  'Défaut : toon + ombres + sol net + eau et lave': 'toon-eau',
  'Ancien rendu (couleurs de sommet)': 'actuel',
  'Toon 3 bandes seul': 'toon',
  'Toon + ombres et lumière': 'toon-cartes',
  'Toon + ombres + sol net, sans surface d\'eau': 'toon-sol',
  'Toon + ombres + sol net, biomes nets (variante écartée)': 'toon-sol-biomes',
  'Contrôle : masque de chemin': 'controle'
}).name('🎨 Éclairage du plateau').onChange((mode: BoardShadingMode) => {
  dioramaScene.setShadingMode(mode);
});
fView.add(state, 'atmosphere', {
  'Défaut : midi clair': 'midi',
  'Pluie (lumière, nuages, brume ; sans précipitations)': 'pluie',
  'Brume': 'brume',
  'Nuit': 'nuit',
  'Aube (exploration)': 'aube',
  'Crépuscule (exploration)': 'crepuscule',
  'Orage (exploration)': 'orage',
  'Neige (exploration)': 'neige',
  'État dérivé de la carte': 'carte'
}).name('Atmosphère (maquette A4)').onChange((choice: AtmosphereChoice) => {
  dioramaScene.setAtmosphere(choice);
});
fView.add(state, 'accent', { 'Actuel (première maquette)': 'actuel', 'Franc': 'franc', 'Fort': 'fort' }).name('Accentuation (maquette)').onChange((level: AccentLevel) => {
  dioramaScene.setAccent(level);
});
fView.add(state, 'rainVariant', { 'Averses localisées': 'averses', 'Voile doux': 'voile' }).name('Pluie : variante').onChange((v: RainVariant) => {
  dioramaScene.setRainVariant(v);
});
fView.add(state, 'debugFreeCamera').name('🐞 Caméra libre (débogage)').onChange((enabled: boolean) => {
  dioramaScene.setFreeCamera(enabled);
});

// [SPEC-SYS-001] Touche V : vue de repérage (plateau entier) ↔ vue de suivi
window.addEventListener('keydown', (evt) => {
  if (evt.repeat || evt.ctrlKey || evt.metaKey || evt.altKey) return;
  if (evt.target instanceof HTMLInputElement || evt.target instanceof HTMLSelectElement) return;
  if (evt.key === 'v' || evt.key === 'V') state.toggleOverview();
});

// Gestion du survol de souris pour le curseur fantôme en mode construction
canvas.addEventListener('pointermove', (evt) => {
  if (state.actionMode !== 'BUILD_MODE') return;

  const coord = dioramaScene.pickGridCoordinates(evt.clientX, evt.clientY);
  if (!coord) {
    dioramaScene.getBuildingRenderer().hideGhost();
    return;
  }

  const validation = BuildingSystem.canBuild(state.selectedStructure, coord.x, coord.y, currentMap);
  dioramaScene.getBuildingRenderer().updateGhost(
    state.selectedStructure,
    coord.x,
    coord.y,
    validation.valid,
    currentMap
  );

  const hudPath = document.getElementById('hud-path-time');
  if (hudPath) {
    if (validation.valid) {
      hudPath.innerText = `Constructible en (${coord.x}, ${coord.y})`;
      hudPath.style.color = '#7ee787';
    } else {
      hudPath.innerText = `Bloqué : ${validation.reason ?? 'Emplacement invalide'}`;
      hudPath.style.color = '#f85149';
    }
  }
});

// Gestion du clic (Navigation A* OU Pose de bâtiment)
canvas.addEventListener('pointerdown', (evt) => {
  if (evt.button !== 0) return;

  const clickedCoord = dioramaScene.pickGridCoordinates(evt.clientX, evt.clientY);
  if (!clickedCoord) return;

  // CAS A : Mode Construction [SPEC-BLD-003]
  if (state.actionMode === 'BUILD_MODE') {
    const placed = BuildingSystem.placeBuilding(state.selectedStructure, clickedCoord.x, clickedCoord.y, currentMap);
    if (placed) {
      dioramaScene.getBuildingRenderer().renderBuilding(placed, currentMap);
      // la pose peut changer tile.prop (palissade) : le semis se met à jour, sans rien recréer
      dioramaScene.refreshProps();
      // [SPEC-RND-005] cartes du plateau (occlusion, ombres) recalculées dans le rectangle de la pose
      dioramaScene.placementsChanged({ x0: placed.x, y0: placed.y, x1: placed.x + placed.width - 1, y1: placed.y + placed.height - 1 });

      const hudPath = document.getElementById('hud-path-time');
      if (hudPath) {
        hudPath.innerText = `Bâtiment érigé ! NavGrid recalculée instantanément.`;
        hudPath.style.color = '#7ee787';
      }

      // Si le bâtiment est un campement ou un véhicule d'évacuation, déclenche la jauge de défense
      if (placed.type !== 'STRUCTURE_PALISADE') {
        state.isHolding = true;
        state.holdProgress = 0;
        const progressTimer = setInterval(() => {
          state.holdProgress += 10;
          if (hudPath) {
            hudPath.innerText = `Tenir la position : ${state.holdProgress}% achevé...`;
            hudPath.style.color = '#fbbf24';
          }
          if (state.holdProgress >= 100) {
            clearInterval(progressTimer);
            if (hudPath) {
              hudPath.innerText = `Chantier achevé ! Évacuation déverrouillée vers l'Est !`;
              hudPath.style.color = '#38bdf8';
            }
          }
        }, 300);
      }
    }
    return;
  }

  // CAS B : Mode Déplacement Héros 2x2 (Pathfinding A*) [SPEC-MOV-001]
  // En route, un nouveau clic replanifie depuis la prochaine ancre du chemin en cours : le héros finit son pas
  // sans s'arrêter ni se téléporter, puis tourne (au plus à 360°/s) vers le nouveau chemin.
  if (!heroMotion) return;
  const start = heroMotion.nextAnchor();

  const clearance = currentMap.tiles.map(row => row.map(t => t.clearance));
  const elevation = currentMap.tiles.map(row => row.map(t => t.elevation));
  const shallowWater = currentMap.tiles.map(row => row.map(t => t.isShallowWater));

  const pathResult = AStarPathfinder.findPath(
    start.x,
    start.y,
    clickedCoord.x,
    clickedCoord.y,
    clearance,
    elevation,
    shallowWater,
    2
  );

  const hudPath = document.getElementById('hud-path-time');
  if (hudPath) {
    if (pathResult.found) {
      hudPath.innerText = `${pathResult.durationMs.toFixed(2)} ms (${pathResult.path.length} pas)`;
      hudPath.style.color = '#7ee787';
    } else {
      hudPath.innerText = 'Bloqué (Aucun chemin 2x2)';
      hudPath.style.color = '#f85149';
    }
  }

  if (pathResult.found && (pathResult.path.length > 1 || heroMotion.moving)) {
    dioramaScene.getPropsRenderer().renderPathRibbon(pathResult.path, currentMap);
    heroMotion.go(pathResult.path);
    isHeroMoving = heroMotion.moving;
  }
});

/** Replace le héros sans transition (nouvelle carte, évacuation) : déplacement arrêté, repos immédiat. */
function placeHeroAt(p: { x: number; y: number }): void {
  const terrain = terrainOf(currentMap, surfaceOptions());
  if (heroMotion) heroMotion.teleport(p, terrain);
  else heroMotion = new HeroMotion(p, terrain);
  heroPos = { ...heroMotion.anchor };
  isHeroMoving = false;
  const props = dioramaScene.getPropsRenderer();
  props.resetHeroAnimation();
  props.placeHero(heroMotion.pos.x, heroMotion.pos.y, heroMotion.heading, currentMap);
}

// [SPEC-MOV-001] Déplacement continu, image par image, AVANT la caméra de suivi (même image, pas de retard).
dioramaScene.getScene().onBeforeRenderObservable.add(() => {
  if (!heroMotion || !currentMap) return;
  // [SPEC-RND-006] pas fixe en temps figé, sinon temps mesuré borné à 0,1 s
  const dt = dioramaScene.frameDt();
  heroMotion.update(dt);
  heroPos = { ...heroMotion.anchor };
  isHeroMoving = heroMotion.moving;
  const props = dioramaScene.getPropsRenderer();
  // à chaque image, même à l'arrêt : un rechargement de la scène (mode de vue, terrasses) replace le héros au spawn
  props.placeHero(heroMotion.pos.x, heroMotion.pos.y, heroMotion.heading, currentMap);
  props.animateHero(dioramaScene.animationDt(heroMotion.moving), heroMotion.v, heroMotion.distance);
}, undefined, true);

// Première génération au chargement
regenerate();

// Accès en lecture seule pour les sondes de navigateur (`tools/probes/integration-large-capture.ts`) ; sans effet sur le jeu.
(window as unknown as { __herocraft?: unknown }).__herocraft = {
  hero: () => ({ ...heroPos }),
  moving: () => isHeroMoving,
  /** [SPEC-MOV-001] Position affichée (ancre fractionnaire), cap (radians), vitesse et distance parcourue. */
  motion: () => (heroMotion ? { pos: { ...heroMotion.pos }, heading: heroMotion.heading, v: heroMotion.v, distance: heroMotion.distance, next: heroMotion.nextAnchor(), sample: heroMotion.sample } : null),
  map: () => ({ width: currentMap.width, height: currentMap.height, seed: currentMap.seed, clearance: currentMap.tiles.map(r => r.map(t => t.clearance)) }),
  /** Cote de pose de chaque ancre 2×2 (`baseY[y][x]`, terrain courant) et type de sol majoritaire. */
  terrain: () => {
    const t = terrainOf(currentMap, surfaceOptions());
    const rows = (f: (x: number, y: number) => unknown) => Array.from({ length: currentMap.height - 1 }, (_, y) => Array.from({ length: currentMap.width - 1 }, (_, x) => f(x, y)));
    return { baseY: rows((x, y) => +t.baseY(x, y).toFixed(4)), ground: rows((x, y) => t.kinds(x, y).join(',')) };
  },
  /** Hauteur (unités monde) du pied le plus bas du personnage au-dessus du sol sous lui ; null sans personnage. */
  feet: () => {
    const ch = dioramaScene.getPropsRenderer().getHeroCharacter();
    if (!ch) return null;
    const contact = (side: string) => {
      const pts = [`foot.${side}`, `toes.${side}`].map(n => ch.skeleton.bones.find(b => b.name === n)?.getTransformNode()?.getAbsolutePosition()).filter(p => !!p);
      if (!pts.length) return null;
      const p = pts.reduce((a, b) => (a!.y <= b!.y ? a : b))!;
      return { x: p.x, z: p.z, gap: p.y - surfaceY(currentMap, p.x, p.z, surfaceOptions()) };
    };
    const l = contact('l'), r = contact('r');
    if (!l || !r) return null;
    const low = l.gap <= r.gap ? l : r;
    return { gap: low.gap, side: low === l ? 'l' : 'r', x: low.x, z: low.z };
  },
  camera: () => dioramaScene.probeCamera(),
  /** [SPEC-RND-005] Rendu du plateau : état, textures par matériau, mémoire, compilation ; et bascule. */
  shading: () => dioramaScene.probeShading(),
  setShading: (mode: BoardShadingMode) => { state.shading = mode; dioramaScene.setShadingMode(mode); },
  /** [SPEC-RND-007] Atmosphère affichée (maquette A4) et son relevé (état borné, lisibilité du cœur). */
  setAtmosphere: (choice: AtmosphereChoice) => { state.atmosphere = choice; dioramaScene.setAtmosphere(choice); return dioramaScene.probeShading().atmosphere; },
  atmosphere: () => dioramaScene.probeShading().atmosphere,
  /** [SPEC-ATM-007] Niveau d'accentuation et variante de pluie (maquette). */
  setAccent: (level: AccentLevel) => { state.accent = level; dioramaScene.setAccent(level); return dioramaScene.probeShading().atmosphere; },
  setRain: (v: RainVariant) => { state.rainVariant = v; dioramaScene.setRainVariant(v); return dioramaScene.probeShading().atmosphere; },
  /** Octet B de `overlay` (chemin et lisibilité) au centre de chaque tuile, ou null sans cartes calculées. */
  boardPath: () => {
    const m = dioramaScene.getBoardShading().getMaps();
    if (!m) return null;
    const k = m.width / currentMap.width;
    return Array.from({ length: currentMap.height }, (_, y) => Array.from({ length: currentMap.width }, (_, x) => m.overlay[((y * k + k / 2) * m.width + x * k + k / 2) * 4 + 2]));
  },
  gridToScreen: (x: number, y: number) => dioramaScene.gridToScreen(x, y),
  /** Tuile vue au point (pixels du canvas) : lancer de rayon sur la scène (mesures sur captures). */
  pickTile: (sx: number, sy: number) => dioramaScene.pickGridCoordinates(sx, sy),
  /** [SPEC-TEX-002] Nature du sol par tuile : 0 praticable, 1 falaise, 2 fluide ; +4 si une pièce ou un prop l'occupe. */
  groundKinds: () => currentMap.tiles.map(r => r.map(t => (t.isWater || t.fluid !== 'NONE' ? 2 : t.isCliff ? 1 : 0) + (!t.walkable && !t.isCliff && !(t.isWater || t.fluid !== 'NONE') ? 4 : 0))),
  /** Biome dominant par tuile (choix des gros plans des maquettes). */
  tileBiomes: () => currentMap.tiles.map(r => r.map(t => t.biome)),
  /** Gros plan des maquettes : caméra sur la tuile (x, y) à `radius` unités ; `null` rend la main au suivi. */
  closeUp: (x: number, y: number, radius: number | null) => dioramaScene.probeCloseUp(x, y, radius),
  /** Mesure du sol seul : masque tout sauf le terrain (vrai) ou réaffiche (faux). */
  groundOnly: (on: boolean, keepFluid = false) => dioramaScene.probeGroundOnly(on, keepFluid),
  /** [SPEC-WAT-003] Fluide par tuile : 0 sec, 1 gué, 2 eau profonde, 3 lave ; +4 tuile de rivière. */
  fluidKinds: () => currentMap.tiles.map(r => r.map(t => (t.fluid === 'LAVA' ? 3 : t.isWater ? (t.isShallowWater ? 1 : 2) : 0) + (t.isRiver ? 4 : 0))),
  hud: () => document.getElementById('hud-path-time')?.innerText ?? '',
  /** Sondes des finitions du rendu : réglages du sol net (comparaison des limites de terrain), sans effet sinon. */
  setSol: (partial: Record<string, number>) => { Object.assign(dioramaScene.getBoardShading().params.sol, partial); return { ...dioramaScene.getBoardShading().params.sol }; },
  /** Sondes : gain de la lumière ajoutée (`boardLight` : lave et pièces lumineuses), pour comparer allumé / éteint. */
  setLightGain: (g: number) => { dioramaScene.getBoardShading().params.lightGain = g; return g; },
  /** Taille affichée du héros pour une capture (mise à l'échelle du personnage, l'empreinte ne change pas). */
  /** Témoin de nuit : retire le héros de l'image (personnage, ombre, flaque et anneau). */
  hideHero: (on: boolean) => { dioramaScene.probeHideHero(on); return on; },
  heroScale: (h: number) => { const ch = dioramaScene.getPropsRenderer().getHeroCharacter(); if (!ch) return false; ch.root.scaling.setAll(h / HERO_DISPLAY_HEIGHT); return true; },
  /** Replace le héros sur l'ancre 2×2 (x, y), sans transition (captures). */
  placeHero: (x: number, y: number) => { placeHeroAt({ x, y }); return { ...heroPos }; },
  /** Poses de l'habillage (identifiant de pièce, coin nord-ouest, rotation). */
  placements: () => currentMap.placements.map(p => ({ id: p.pieceId, x: p.x, y: p.y, rot: p.rot }))
};
