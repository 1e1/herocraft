/**
 * [SPEC-SND-005] Lien entre l'état d'atmosphère et le son (jalon A6, partie cœur). PUR.
 *
 * - `ambianceMix(état, t)` : fonction de l'état (12 octets, `[SPEC-ATM-001]`) et du temps écoulé sur la carte
 *   (rafales, `gustFactor`) ; rend les gains par genre et le choix des variantes (jour / nuit, mouillé). La pluie fait
 *   monter son lit et baisser les grillons, le vent module feuillages, roseaux, toiles et lit de vent, la nuit change
 *   la faune (oiseaux → chouette, lit de jour → lit de nuit), la neige et la brume étouffent.
 * - `emitterVoice(émetteur, écoute, mix)` : son et gain d'un émetteur pour une écoute (cible de la caméra).
 * - `scatterEvents(émetteurs, mix, flux, t0, t1)` : tirage des ponctuels (oiseaux, poissons, tonnerre). Seul endroit
 *   qui tire au hasard ; il exige un flux `ambiance` (DET-2).
 */
import { gustFactor, hourOf, precipitationKind, rampAt, WEATHER } from '../atmosphere';
import type { AtmosphereState } from '../atmosphere';
import { RandomStream, requireStream } from '../math/streams';
import { EmitterKind, Pt, SoundEmitter, distanceFalloff, nearestPoint } from './emitters';
import type { SoundId } from './sounds';

export interface AmbianceMix {
  /** Part de nuit, 0 (jour) à 1 (pleine nuit), rampe horaire du cœur (`rampAt(h).night`). */
  night: number;
  /** Pluie 0..1 (0 sans pluie ; la neige n'est pas de la pluie). */
  rain: number;
  /** Neige 0..1. */
  snow: number;
  /** Vent effectif 0..1 à l'instant `t` (force × rafale). */
  wind: number;
  /** Étouffement 0..1 (brume, neige) : à traduire côté client en passe-bas. */
  muffle: number;
  /** Multiplicateur de gain par genre d'émetteur. */
  kindGain: Record<EmitterKind, number>;
  /** Cadence des ponctuels, par genre (1 = nominale, 0 = aucun). */
  scatterRate: Partial<Record<EmitterKind, number>>;
  /** Tonnerre : un coup en moyenne toutes les `thunderEvery` s (Infinity hors orage). */
  thunderEvery: number;
}

const clamp01 = (v: number) => Math.max(0, Math.min(1, v));

export function ambianceMix(s: AtmosphereState, t = 0): AmbianceMix {
  const night = clamp01(rampAt(hourOf(s)).night);
  const pk = precipitationKind(s);
  const p = s.precipitation / 255;
  const rain = pk === 'rain' ? p : 0;
  const snow = pk === 'snow' ? p : 0;
  const wind = clamp01((s.windForce / 255) * gustFactor(s, t));
  const fog = s.fogDensity / 255;
  const muffle = clamp01(0.3 * fog + 0.5 * snow);
  const damp = 1 - 0.35 * muffle;
  const kindGain: Record<EmitterKind, number> = {
    // lit de biome : la pluie couvre les grillons (lit de nuit) davantage que le lit de jour
    bed: damp * (1 - (0.4 + 0.4 * night) * rain) * (1 - 0.3 * wind * night),
    wind: 0.15 + 0.85 * wind,
    rain: rain > 0 ? 0.4 + 0.6 * rain : 0,
    river: damp * (1 + 0.3 * rain),
    rapids: damp * (1 + 0.2 * rain),
    mouth: damp * (1 + 0.3 * rain),
    lake: damp * (1 + 0.2 * rain) * (0.7 + 0.3 * wind),
    lava: damp * (1 - 0.2 * rain),
    fire: damp * (1 - 0.3 * rain),
    brazier: damp * (1 - 0.3 * rain),
    torch: damp * (1 - 0.3 * rain),
    lantern: damp * (0.6 + 0.4 * wind),
    cloth: damp * clamp01((wind - 0.1) / 0.6),
    well: damp,
    shrine: damp,
    reeds: damp * (0.2 + 0.8 * wind),
    leaves: damp * (0.15 + 0.85 * wind),
    grove: damp * (1 - 0.7 * rain) * (1 - 0.5 * snow),
    cataclysm: damp
  };
  const scatterRate: Partial<Record<EmitterKind, number>> = {
    grove: (1 - 0.8 * rain) * (1 - 0.6 * snow) * (night > 0.5 ? 0.35 : 1), // chouette plus rare que les oiseaux
    lake: (1 - night * 0.5) * (1 - 0.5 * rain) * (1 - snow)
  };
  const thunderEvery = s.weather === WEATHER.STORM ? 40 - 25 * p : Infinity;
  return { night, rain, snow, wind, muffle, kindGain, scatterRate, thunderEvery };
}

/** Variante de son d'un émetteur selon l'état : lit de nuit, chouette la nuit. */
export function emitterSound(e: Pick<SoundEmitter, 'kind' | 'sound'>, mix: Pick<AmbianceMix, 'night'>): SoundId {
  if (e.kind === 'bed' && mix.night >= 0.5) return e.sound.replace(/\.day$/, '.night');
  if (e.kind === 'grove' && mix.night >= 0.5) return 'evt.owl';
  return e.sound;
}

export interface EmitterVoice { sound: SoundId; gain: number; at: Pt | null; distance: number }

/** Son et gain d'un émetteur pour une écoute en `at` (cible de la caméra, coordonnées de tuile). */
export function emitterVoice(e: SoundEmitter, at: Pt, mix: AmbianceMix): EmitterVoice {
  const { d, p } = nearestPoint(e, at);
  const gain = e.level * mix.kindGain[e.kind] * distanceFalloff(d, e.radius);
  return { sound: emitterSound(e, mix), gain: Math.min(1, gain), at: p, distance: d };
}

// ---------------------------------------------------------------------------------------------------------
// Ponctuels

/** Intervalles (s) entre deux ponctuels d'un même émetteur à cadence nominale, et durée de l'événement. */
export const SCATTER_TIMING: Readonly<Partial<Record<EmitterKind, { min: number; max: number; dur: number }>>> = Object.freeze({
  grove: { min: 4, max: 15, dur: 2 },
  lake: { min: 8, max: 25, dur: 0.6 }
});

export interface ScatterEvent {
  t: number;
  /** Émetteur source (`thunder` : aucun, lit global). */
  emitterId: string | null;
  sound: SoundId;
  dur: number;
  /** Écart de hauteur en demi-tons et de gain en dB, tirés (variation contre la répétition, chapitre 11, § e). */
  pitch: number;
  gainDb: number;
  /** Variante de la banque (0..variants−1, le client tire sans remise à partir de ce nombre). */
  variant: number;
}

/**
 * Tirage des ponctuels (oiseaux, poissons, tonnerre), à appeler par fenêtres successives [t0, t1[ (par exemple à
 * chaque mise à jour de la politique de voix). Tire dans `stream`, qui doit être un flux d'ambiance
 * (`requireStream`) : la simulation n'est jamais décalée. Une même suite d'appels sur un même flux donne les mêmes
 * événements. Processus de renouvellement par émetteur : intervalle uniforme dans [min, max] divisé par la cadence.
 */
export class ScatterScheduler {
  private readonly next = new Map<string, number>();
  private readonly stream: RandomStream;

  constructor(stream: RandomStream) {
    this.stream = requireStream(stream, 'ambiance');
  }

  private draw(out: ScatterEvent[], t: number, emitterId: string | null, sound: SoundId, dur: number): void {
    const r = this.stream;
    out.push({ t, emitterId, sound, dur, pitch: r.next() * 2 - 1, gainDb: (r.next() * 2 - 1) * 2, variant: Math.floor(r.next() * 6) });
  }

  /** Événements de [t0, t1[ pour les émetteurs donnés (en pratique : ceux qui sont audibles), triés par date. */
  events(emitters: readonly SoundEmitter[], mix: AmbianceMix, t0: number, t1: number): ScatterEvent[] {
    const out: ScatterEvent[] = [];
    for (const e of emitters) {
      const timing = SCATTER_TIMING[e.kind];
      const rate = mix.scatterRate[e.kind] ?? 0;
      if (!timing || rate <= 0) continue;
      let t = this.next.get(e.id);
      if (t === undefined || t < t0) t = t0 + (this.stream.next() * timing.max) / rate; // entrée dans l'écoute
      while (t < t1) {
        this.draw(out, t, e.id, e.kind === 'lake' ? 'evt.fish' : emitterSound(e, mix), timing.dur);
        t += (timing.min + this.stream.next() * (timing.max - timing.min)) / rate;
      }
      this.next.set(e.id, t);
    }
    if (Number.isFinite(mix.thunderEvery)) {
      let t = this.next.get('thunder');
      if (t === undefined || t < t0) t = t0 + this.stream.next() * mix.thunderEvery;
      while (t < t1) { this.draw(out, t, null, 'evt.thunder', 5); t += mix.thunderEvery * (0.5 + this.stream.next()); }
      this.next.set('thunder', t);
    }
    return out.sort((a, b) => a.t - b.t || (a.emitterId ?? '').localeCompare(b.emitterId ?? ''));
  }
}
