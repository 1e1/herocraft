/**
 * [SPEC-ATM-004] Rampes horaires (chapitre 10, § f) : couleur du soleil, lumière ambiante, couleur de la brume, gain
 * des lumières de la carte, et propension de l'heure à la brume. Interpolation linéaire entre des heures clés, sur un
 * cercle de 24 h. Pas de fonction trigonométrique : mêmes nombres sous Node et dans le navigateur du téléviseur.
 *
 * Contrainte de compatibilité : à midi, ciel clair, les bandes du toon retombent exactement sur celles du rendu
 * validé (1,00 / 0,72 / 0,45, kit 0,60) et le gain de la carte de lumière sur 1,0.
 * Les valeurs hors de midi sont des réglages de départ, à juger sur capture (L5 saturation ≤ 0,35 ; L6 nuit ≥ 60 %
 * du jour vérifiés par les témoins).
 */
export type RGB = [number, number, number];

interface Key {
  h: number;
  sun: RGB;
  ambient: RGB;
  fog: RGB;
  lightGain: number;
  /** Propension de l'heure à la brume, 0..1 (aube forte, nuit moyenne, après-midi nulle). */
  mist: number;
  /** Part de nuit de l'heure, 0..1 (1 en pleine nuit) : poids des réglages d'accentuation de la nuit (`ACCENT`). */
  night: number;
}

const NIGHT: Omit<Key, 'h'> = { sun: [0.24, 0.27, 0.34], ambient: [0.34, 0.38, 0.5], fog: [0.34, 0.38, 0.48], lightGain: 2.2, mist: 0.55, night: 1 };

/** Heures clés, croissantes, dans [0, 24). La rampe boucle de la dernière à la première. */
export const HOUR_KEYS: readonly Key[] = [
  { h: 0, ...NIGHT },
  { h: 4.5, ...NIGHT, mist: 0.75 },
  { h: 6, sun: [0.5, 0.42, 0.35], ambient: [0.42, 0.4, 0.44], fog: [0.9, 0.84, 0.78], lightGain: 1.5, mist: 1, night: 0.3 },
  { h: 7.5, sun: [0.55, 0.52, 0.48], ambient: [0.44, 0.44, 0.46], fog: [0.84, 0.84, 0.84], lightGain: 1.15, mist: 0.6, night: 0 },
  { h: 10, sun: [0.55, 0.55, 0.55], ambient: [0.45, 0.45, 0.45], fog: [0.8, 0.83, 0.86], lightGain: 1, mist: 0.15, night: 0 },
  { h: 14, sun: [0.55, 0.55, 0.55], ambient: [0.45, 0.45, 0.45], fog: [0.8, 0.83, 0.86], lightGain: 1, mist: 0, night: 0 },
  { h: 16.5, sun: [0.55, 0.53, 0.49], ambient: [0.45, 0.44, 0.45], fog: [0.84, 0.82, 0.8], lightGain: 1.1, mist: 0.05, night: 0 },
  { h: 18, sun: [0.52, 0.41, 0.35], ambient: [0.42, 0.39, 0.43], fog: [0.88, 0.8, 0.74], lightGain: 1.5, mist: 0.25, night: 0.15 },
  { h: 19.5, sun: [0.3, 0.31, 0.38], ambient: [0.36, 0.38, 0.48], fog: [0.46, 0.5, 0.6], lightGain: 1.8, mist: 0.4, night: 0.7 },
  { h: 21.5, ...NIGHT }
];

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const lerp3 = (a: RGB, b: RGB, t: number): RGB => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];

/** Valeurs de la rampe à l'heure `h` (décimale, ramenée dans [0, 24)). */
export function rampAt(h: number): Omit<Key, 'h'> {
  const x = ((h % 24) + 24) % 24;
  let i = HOUR_KEYS.length - 1;
  while (i > 0 && HOUR_KEYS[i].h > x) i--;
  const a = HOUR_KEYS[i];
  const b = HOUR_KEYS[(i + 1) % HOUR_KEYS.length];
  const span = (b.h - a.h + 24) % 24 || 24;
  const t = ((x - a.h + 24) % 24) / span;
  return {
    sun: lerp3(a.sun, b.sun, t),
    ambient: lerp3(a.ambient, b.ambient, t),
    fog: lerp3(a.fog, b.fog, t),
    lightGain: lerp(a.lightGain, b.lightGain, t),
    mist: lerp(a.mist, b.mist, t),
    night: lerp(a.night, b.night, t)
  };
}

/** Luminance relative (coefficients de la formule WCAG, appliqués aux niveaux du toon). */
export const luminance = (c: RGB) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];

/** Saturation HSV. */
export function saturation(c: RGB): number {
  const mx = Math.max(c[0], c[1], c[2]);
  const mn = Math.min(c[0], c[1], c[2]);
  return mx <= 0 ? 0 : (mx - mn) / mx;
}
