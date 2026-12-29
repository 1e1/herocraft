/**
 * [SPEC-SND-001] Catalogue des sons LOGIQUES que le cœur référence (jalon A6 du plan d'ambiance).
 *
 * Un identifiant nomme un son, jamais un fichier : le client audio (à venir) associe chaque identifiant à un
 * échantillon ou à une synthèse, et le registre de provenance (SND-4, D7) à une source à licence admise.
 * Ce tableau est la « liste de courses » : ce que chaque son doit être (boucle ou événement, durée indicative,
 * caractère) et son rang de couverture (1 : sans lui une carte sur deux sonne faux ; 3 : finition).
 * Le rang 1 est confirmé par la sonde `tools/probes/a6-emetteurs.ts` (part des cartes qui l'utilisent).
 */

export type SoundMode = 'loop' | 'event';

export interface SoundSpec {
  /** Identifiant logique, `<famille>.<nom>[.<variante>]`. */
  id: string;
  mode: SoundMode;
  /** Durée indicative du fichier (boucle) ou de l'événement, en secondes. */
  seconds: [number, number];
  /** Ce que le son doit évoquer, et comment il sera joué. */
  character: string;
  /** Rang de couverture : 1 indispensable, 2 fréquent, 3 finition. */
  coverage: 1 | 2 | 3;
  /** Faisable par synthèse de bruit filtré (chapitre 11, § e) : rien à trouver. */
  synth?: boolean;
  /** Nombre de variantes à tirer sans remise (événements). */
  variants?: number;
}

const S = (id: string, mode: SoundMode, seconds: [number, number], coverage: 1 | 2 | 3, character: string, extra: Partial<SoundSpec> = {}): SoundSpec =>
  Object.freeze({ id, mode, seconds, coverage, character, ...extra });

/** Catalogue complet, dans l'ordre de couverture puis de famille. */
export const SOUND_CATALOG: readonly SoundSpec[] = Object.freeze([
  // --- rang 1 : sans eux, une carte sur deux sonne faux (lits, eau, feu, vent, pluie, oiseaux, trois banques de pas)
  S('bed.plains.day', 'loop', [40, 60], 1, 'prairie de jour : herbe agitée, insectes diffus, oiseaux très lointains ; sans motif reconnaissable'),
  S('bed.plains.night', 'loop', [30, 45], 1, 'prairie de nuit : grillons en nappe, quelques criquets ; c’est ce lit que la pluie fait baisser'),
  S('bed.wind', 'loop', [2, 4], 1, 'vent : bruit blanc passe-bande 300–900 Hz, fréquence et gain suivant les rafales', { synth: true }),
  S('bed.rain', 'loop', [2, 4], 1, 'pluie : bruit filtré et impulsions de gouttes, intensité pilotée par l’état', { synth: true }),
  S('loop.river', 'loop', [7, 12], 1, 'rivière peu profonde : ruissellement sur galets, régulier, sans gros bouillon'),
  S('loop.lake', 'loop', [8, 12], 1, 'rive de lac : clapotis lent contre la berge, très doux'),
  S('loop.fire', 'loop', [7, 10], 1, 'feu de camp : crépitements, souffle grave ; Farnell « Fire » possible en synthèse'),
  S('step.grass', 'event', [0.15, 0.3], 1, 'pas sur herbe (course légère), feutré', { variants: 6 }),
  S('step.dirt', 'event', [0.15, 0.3], 1, 'pas sur terre battue, sec', { variants: 6 }),
  S('step.stone', 'event', [0.15, 0.3], 1, 'pas sur roche et dallage, net, un peu de grain', { variants: 6 }),
  S('bed.highlands.day', 'loop', [40, 60], 1, 'hauts plateaux de jour : air ouvert, vent léger dans la roche, rapace lointain'),
  S('bed.highlands.night', 'loop', [30, 45], 1, 'hauts plateaux de nuit : quasi-silence, souffle, insecte isolé'),
  S('evt.birds', 'event', [1, 3], 1, 'oiseaux d’un bosquet, de jour : courtes phrases, 4 à 15 s entre deux', { variants: 6 }),
  // --- rang 2 : fréquents ou caractéristiques
  S('bed.forest.day', 'loop', [40, 60], 2, 'sous-bois de jour : feuillage, pic lointain, mésanges diffuses'),
  S('bed.forest.night', 'loop', [30, 45], 2, 'sous-bois de nuit : craquements rares, insectes, chouette très lointaine'),
  S('loop.rapids', 'loop', [7, 10], 2, 'rapides : eau vive qui bouillonne, plus large et plus aiguë que la rivière'),
  S('loop.mouth', 'loop', [7, 10], 2, 'embouchure : rivière qui se jette dans un lac ou une autre rivière, remous'),
  S('loop.lava', 'loop', [7, 10], 2, 'lave : bouillonnement épais, cloques, souffle chaud grave'),
  S('loop.leaves', 'loop', [8, 12], 2, 'lisière : feuillage brassé par le vent ; gain suivant la force du vent'),
  S('loop.reeds', 'loop', [6, 9], 2, 'roseaux froissés par le vent, sec et aigu'),
  S('evt.owl', 'event', [1, 2.5], 2, 'chouette ou hibou, de nuit, rare', { variants: 3 }),
  S('step.splash', 'event', [0.2, 0.4], 2, 'pas dans un gué : éclaboussure', { variants: 6 }),
  S('step.grass.wet', 'event', [0.15, 0.3], 2, 'pas sur herbe mouillée (pluie)', { variants: 4 }),
  S('step.stone.wet', 'event', [0.15, 0.3], 2, 'pas sur roche mouillée (pluie)', { variants: 4 }),
  S('loop.cloth', 'loop', [6, 9], 2, 'toile de tente et bannières qui claquent ; gain nul par temps calme'),
  S('loop.shrine', 'loop', [10, 15], 2, 'sanctuaire, autel, stèle : bourdon grave et calme, carillon rare'),
  // --- rang 3 : finitions, cas rares
  S('bed.swamp.day', 'loop', [30, 45], 3, 'marais de jour : grenouilles éparses, bourdonnement, bulles'),
  S('bed.swamp.night', 'loop', [30, 45], 3, 'marais de nuit : chœur de grenouilles'),
  S('step.leaves', 'event', [0.15, 0.3], 3, 'pas sur humus de forêt : feuilles, brindille parfois', { variants: 6 }),
  S('step.gravel', 'event', [0.15, 0.3], 3, 'pas sur sable et galets de rive', { variants: 6 }),
  S('loop.brazier', 'loop', [6, 9], 3, 'brasero au sommet d’un mât de porte : petit feu, plus aigu que le feu de camp'),
  S('loop.torch', 'loop', [5, 8], 3, 'torche : flamme qui souffle, peu de crépitement'),
  S('loop.lantern', 'loop', [6, 9], 3, 'lanterne : grésillement très faible, grincement de potence au vent'),
  S('loop.well', 'loop', [8, 12], 3, 'puits : gouttes qui résonnent, poulie au vent'),
  S('loop.cataclysm.crater', 'loop', [10, 15], 3, 'cratère d’impact : vibration sourde, tintements de verre'),
  S('loop.cataclysm.volcano', 'loop', [10, 15], 3, 'volcan : grondement grave continu'),
  S('loop.cataclysm.rift', 'loop', [10, 15], 3, 'faille : vent qui siffle dans une gorge, éboulis lointains'),
  S('evt.fish', 'event', [0.3, 0.8], 3, 'poisson qui saute dans un lac : petit « plop »', { variants: 4 }),
  S('evt.thunder', 'event', [3, 8], 3, 'tonnerre d’orage, lointain à proche', { variants: 4 }),
  S('step.mud', 'event', [0.2, 0.35], 3, 'pas dans la vase ou la boue', { variants: 4 }),
  S('step.cinder', 'event', [0.15, 0.3], 3, 'pas sur scories et basalte : craquant, vitreux', { variants: 4 }),
  S('step.glass', 'event', [0.15, 0.3], 3, 'pas sur verre d’impact : tintement mat', { variants: 4 }),
  S('step.wood', 'event', [0.15, 0.3], 3, 'pas sur pont ou quai en bois', { variants: 4 }),
  S('step.snow', 'event', [0.2, 0.35], 3, 'pas dans la neige : crissement', { variants: 4 })
]);

export type SoundId = string;

const BY_ID = new Map(SOUND_CATALOG.map(s => [s.id, s]));
export const soundSpec = (id: SoundId): SoundSpec | undefined => BY_ID.get(id);
export const isKnownSound = (id: SoundId): boolean => BY_ID.has(id);
