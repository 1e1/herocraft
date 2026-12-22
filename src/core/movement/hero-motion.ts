/**
 * [SPEC-MOV-001] Déplacement continu du héros le long d'un chemin d'ancres 2×2 (pur, piloté image par image).
 *
 * - `go(path)` : chemin de l'A* depuis `anchor` (héros à l'arrêt) ou depuis `nextAnchor()` (héros en route).
 *   En route, le héros finit d'abord le pas en cours jusqu'à la prochaine ancre : ni téléportation, ni
 *   demi-tour instantané (le cap tourne au plus à `turnRate`), ni arrêt (la vitesse courante est gardée).
 * - `anchor` : position LOGIQUE en tuiles = dernière ancre entière atteinte (point de départ du chemin suivant).
 * - `update(dt)` : avance le temps et renvoie l'échantillon courant (position fractionnaire, cap, vitesse…).
 */
import { DEFAULT_PARAMS, MovementParams, Pt, Sample, SimResult, Terrain, sampleAt, simulatePath } from './movement-model';

/** Pas d'intégration du modèle (s). */
export const MOTION_DT = 1 / 120;

export class HeroMotion {
  /** Dernière ancre entière atteinte (logique de jeu). */
  anchor: Pt;
  /** Position affichée (ancre fractionnaire). */
  pos: Pt;
  /** Cap en radians (convention grille : 0 = +x, π/2 = +y, vers la caméra canonique). */
  heading: number;
  /** Vitesse instantanée (tuiles/s). */
  v = 0;
  /** Distance totale parcourue (tuiles) : phase des animations. */
  distance = 0;
  private sim: SimResult | null = null;
  private path: Pt[] = [];
  private cum: number[] = [];
  private t = 0;
  private sBase = 0;
  private last: Sample | null = null;

  constructor(start: Pt, private terrain: Terrain, readonly params: MovementParams = DEFAULT_PARAMS, heading = Math.PI / 2) {
    this.anchor = { x: start.x, y: start.y };
    this.pos = { ...this.anchor };
    this.heading = heading;
  }

  get moving(): boolean { return this.sim !== null; }
  /** Dernier échantillon (facteurs appliqués, type de sol) ; null à l'arrêt. */
  get sample(): Sample | null { return this.last; }

  /** Place le héros sans transition (nouvelle carte, évacuation), face à la caméra canonique par défaut. */
  teleport(p: Pt, terrain?: Terrain, heading = Math.PI / 2): void {
    if (terrain) this.terrain = terrain;
    this.sim = null; this.last = null; this.v = 0; this.heading = heading;
    this.anchor = { x: p.x, y: p.y };
    this.pos = { ...this.anchor };
  }

  /** Change le terrain lu (mode terrasses / organique) sans bouger le héros. */
  setTerrain(terrain: Terrain): void { this.terrain = terrain; }

  /** Ancre d'où partir pour un nouveau chemin : la prochaine ancre du chemin en cours, sinon `anchor`. */
  nextAnchor(): Pt {
    if (!this.sim) return { ...this.anchor };
    const s = this.last?.s ?? 0;
    for (let i = 1; i < this.path.length; i++) if (this.cum[i] > s + 1e-9) return { ...this.path[i] };
    return { ...this.path[this.path.length - 1] };
  }

  /**
   * Suit `path` (ancres entières, premier élément = `nextAnchor()`). En route, la position courante est ajoutée
   * en tête : le héros rejoint d'abord cette ancre sans s'arrêter.
   */
  go(path: Pt[]): void {
    if (path.length === 0) return;
    const full = Math.hypot(path[0].x - this.pos.x, path[0].y - this.pos.y) > 1e-6 ? [{ ...this.pos }, ...path] : path.map(p => ({ ...p }));
    if (full.length < 2) { this.anchor = { ...path[path.length - 1] }; return; }
    this.sBase = this.distance;
    this.path = full;
    this.cum = [0];
    for (let i = 1; i < full.length; i++) this.cum.push(this.cum[i - 1] + Math.hypot(full[i].x - full[i - 1].x, full[i].y - full[i - 1].y));
    this.sim = simulatePath(full, this.terrain, this.params, MOTION_DT, this.heading, this.v);
    this.t = 0;
  }

  /** Avance de `dt` secondes. */
  update(dt: number): Sample | null {
    if (!this.sim) { this.v = 0; this.last = null; return null; }
    this.t += dt;
    const s = sampleAt(this.sim, this.t);
    this.last = s;
    this.pos = { x: s.x, y: s.y };
    this.heading = s.heading;
    this.v = s.v;
    this.distance = this.sBase + s.s;
    // dernière ancre entière atteinte
    for (let i = this.path.length - 1; i >= 0; i--) {
      if (this.cum[i] <= s.s + 1e-9) {
        const p = this.path[i];
        if (Number.isInteger(p.x) && Number.isInteger(p.y)) this.anchor = { x: p.x, y: p.y };
        break;
      }
    }
    if (this.t >= this.sim.duration) {
      const end = this.path[this.path.length - 1];
      this.anchor = { x: end.x, y: end.y };
      this.pos = { ...this.anchor };
      this.distance = this.sBase + this.sim.length;
      this.sim = null; this.v = 0;
    }
    return s;
  }
}
